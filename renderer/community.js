// =====================================================================
// Cuenta y Comunidad
// =====================================================================
// - Botón de cuenta (arriba a la derecha): sin sesión, la página Entrar;
//   con ella, Ajustes › Cuenta.
// - Sección Comunidad: chat por canales, reportes (bugs, sugerencias y
//   dudas), amigos y perfiles (social.js) y logros. Se cambia con la rueda.
// - Puntuaciones: se ponen en la página del juego (Reseñas, con comentario
//   opcional); en Juegos pasados se ve tu nota en la portada.
// - Foto de perfil: se encuadra aquí y se sube recortada.
// Todo pasa por main.js (cloud.js), que habla con la API.
//
// Usa de index.html: openModal, confirmDialog, icon, escapeHtml,
// showNotification, showSection, loadLibrary y Swal.
(() => {
  "use strict";

  const api = (action, ...args) => window.electronAPI.cloud(action, ...args).catch(() => ({ ok: false, error: "No se puede conectar con el servidor." }));
  const esc = (s) => escapeHtml(String(s ?? ""));
  let me = null; // usuario con sesión
  let cloudStatus = {};

  const CHANNELS = [
    { id: "general", name: "General", desc: "De todo un poco" },
    { id: "juegos", name: "Juegos", desc: "Qué estás jugando" },
    { id: "pokepark", name: "PokéPark", desc: "Tus Pokémon, evoluciones y legendarios" },
    { id: "ayuda", name: "Ayuda", desc: "Dudas rápidas sobre la app" },
  ];
  const TYPES = {
    bug: { name: "Bug", plural: "Bugs" },
    suggestion: { name: "Sugerencia", plural: "Sugerencias" },
    question: { name: "Duda", plural: "Dudas" },
  };
  const STATUS = {
    bug: { open: "Abierto", solved: "Solucionado" },
    suggestion: { open: "Pendiente", accepted: "Aceptada", rejected: "Desechada" },
    question: { open: "Abierta", solved: "Resuelta" },
  };

  // ------------------------------------------------------------ Utilidades
  // Sin foto, la inicial sobre uno de estos seis colores (siempre el mismo
  // para la misma persona).
  const COLORES = ["#E0A93B", "#6FA8DC", "#E58FB1", "#7DC08A", "#C7B8F0", "#F08A5D"];
  function color(name) {
    let h = 0;
    for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 9973;
    return COLORES[h % COLORES.length];
  }

  // Foto de perfil (si la persona tiene) o su inicial sobre un color propio.
  // user: { id, avatarV }. La inicial queda debajo por si la foto no carga.
  let apiUrl = null;
  const avatarUrl = (u) => (apiUrl && u?.id && u?.avatarV ? `${apiUrl}?r=avatar&u=${encodeURIComponent(u.id)}&v=${encodeURIComponent(u.avatarV)}` : null);
  function avatar(name, cls = "", user = null) {
    const url = avatarUrl(user);
    return `<span class="cm-avatar ${cls}${url ? " has-img" : ""}" style="--c:${color(name)}"><i>${esc(String(name).charAt(0).toUpperCase())}</i>${
      url ? `<img src="${esc(url)}" alt="" loading="lazy" onerror="this.parentNode.classList.remove('has-img');this.remove()">` : ""
    }</span>`;
  }

  const adminBadge = () => `<span class="cm-admin">Admin</span>`;

  function when(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const today = new Date();
    const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    if (d.toDateString() === today.toDateString()) return hm;
    const y = new Date(today);
    y.setDate(today.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return `ayer ${hm}`;
    return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)} ${hm}`;
  }

  function ago(iso) {
    if (!iso) return "nunca";
    const s = Math.max(0, (Date.now() - new Date(iso.replace(" ", "T")).getTime()) / 1000);
    if (s < 60) return "ahora mismo";
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
    return `hace ${Math.round(s / 86400)} días`;
  }

  // Saltos de línea y enlaces https (se abren en el navegador).
  function linkify(text) {
    return esc(text)
      .replace(/https:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (url) => `<a href="${url}" target="_blank" rel="noreferrer">${url}</a>`)
      .replace(/\n/g, "<br>");
  }

  // Pide sesión: abre el login y devuelve false si no hay usuario.
  function needLogin(why) {
    if (me) return true;
    openAuth("login", why);
    return false;
  }

  // ------------------------------------------------------------ Cuenta
  function renderAccountBtn() {
    const btn = document.getElementById("accountBtn");
    if (!btn) return;
    btn.classList.toggle("is-in", !!me);
    btn.textContent = me ? me.username : "Entrar";
    btn.title = me ? (cloudStatus.pending ? "Tu cuenta: quedan cambios por subir" : "Tu cuenta") : "Inicia sesión o crea una cuenta";
  }

  // Entrar, crear cuenta y recuperar la contraseña: un solo formulario que
  // cambia de paso. Va en su página (openAuth) y en Ajustes › Cuenta.
  // onDone(res) al entrar bien.
  const PASOS = {
    login: { titulo: "Entrar", boton: "Entrar", espera: "Entrando…" },
    register: { titulo: "Crear cuenta", boton: "Crear cuenta", espera: "Creando la cuenta…" },
    forgot: { titulo: "Recuperar la contraseña", boton: "Enviar código", espera: "Enviando…" },
    code: { titulo: "Contraseña nueva", boton: "Cambiar y entrar", espera: "Cambiando…" },
  };

  function bindAuth(box, { mode = "login", why = "", onDone, autofocus = true, conTitulo = true } = {}) {
    let paso = mode;
    let usuario = "";
    let enviadoA = "";
    const wrap = document.createElement("form");
    wrap.className = "en-form";
    wrap.noValidate = true;
    box.replaceChildren(wrap);

    const campo = (name, texto, tipo = "text", mas = "") => `<label class="en-campo"><span>${texto}</span><input type="${tipo}" name="${name}" ${mas}></label>`;
    const pinta = (foco = true) => {
      const p = PASOS[paso];
      const nota = {
        login: why,
        register: why,
        forgot: "Escribe tu usuario o el correo de tu cuenta. Si tiene un correo confirmado, te llegará un código.",
        code: `${enviadoA ? `Te hemos mandado un código a ${esc(enviadoA)}.` : "Si la cuenta tiene un correo confirmado, te habrá llegado un código."} Caduca en 30 minutos.`,
      }[paso];
      const campos = {
        login: campo("user", "Usuario", "text", `maxlength="20" autocomplete="username" spellcheck="false"`) + campo("pass", "Contraseña", "password", `maxlength="200" autocomplete="current-password"`),
        register:
          campo("user", "Usuario", "text", `maxlength="20" autocomplete="username" spellcheck="false" placeholder="De 3 a 20 caracteres"`) +
          campo("pass", "Contraseña", "password", `maxlength="200" autocomplete="new-password" placeholder="8 o más"`) +
          campo("pass2", "Repite la contraseña", "password", `maxlength="200" autocomplete="new-password"`),
        forgot: campo("user", "Usuario o correo", "text", `spellcheck="false"`),
        code:
          campo("code", "Código", "text", `inputmode="numeric" maxlength="6" autocomplete="one-time-code"`) +
          campo("pass", "Contraseña nueva", "password", `maxlength="200" autocomplete="new-password" placeholder="8 o más"`) +
          campo("pass2", "Repítela", "password", `maxlength="200" autocomplete="new-password"`),
      }[paso];
      const otro = { login: ["register", "Crear cuenta"], register: ["login", "Ya tengo cuenta"], forgot: ["login", "Volver"], code: ["forgot", "Pedir otro código"] }[paso];
      wrap.innerHTML = `
        ${conTitulo || paso !== mode ? `<h1>${p.titulo}</h1>` : ""}
        ${nota ? `<p class="en-nota">${nota}</p>` : ""}
        ${campos}
        <p class="en-error" role="alert"></p>
        <div class="o-acc">
          <button type="submit" class="sl-btn sl-btn-primary o-jugar">${p.boton}</button>
          <button type="button" class="o-link" data-paso="${otro[0]}">${otro[1]}</button>
        </div>
        ${paso === "login" ? `<button type="button" class="en-pie" data-paso="forgot">¿Has olvidado la contraseña?</button>` : ""}
        ${paso === "register" ? `<p class="en-pie">Al crear la cuenta aceptas la <button type="button" class="en-pie" data-privacy>política de privacidad</button>.</p>` : ""}`;
      if (wrap.user) wrap.user.value = usuario;
      if (foco) (wrap.user && !usuario ? wrap.user : wrap.code || wrap.pass || wrap.user).focus();
    };
    pinta(autofocus);

    wrap.addEventListener("click", (e) => {
      if (e.target.closest("[data-privacy]")) return window.electronAPI.openPrivacidad().then((ok) => ok || showNotification("La web vuelve en unos días."));
      const b = e.target.closest("[data-paso]");
      if (!b) return;
      if (wrap.user) usuario = wrap.user.value.trim();
      paso = b.dataset.paso;
      pinta();
    });

    wrap.addEventListener("submit", async (e) => {
      e.preventDefault();
      const boton = wrap.querySelector("[type=submit]");
      const err = wrap.querySelector(".en-error");
      const aviso = (m) => {
        err.textContent = m;
        boton.disabled = false;
        boton.textContent = PASOS[paso].boton;
      };
      if (wrap.user) usuario = wrap.user.value.trim();
      const pass = wrap.pass?.value;
      if (wrap.user && !usuario) return aviso(paso === "forgot" ? "Escribe tu usuario o tu correo." : "Escribe tu usuario.");
      if (wrap.pass && !pass) return aviso("Escribe la contraseña.");
      if (wrap.pass2 && pass !== wrap.pass2.value) return aviso("Las contraseñas no coinciden.");
      err.textContent = "";
      boton.disabled = true;
      boton.textContent = PASOS[paso].espera;
      const res =
        paso === "forgot" ? await api("forgot", usuario) : paso === "code" ? await api("resetPassword", usuario, wrap.code.value.trim(), pass) : await api(paso, usuario, pass);
      if (!wrap.isConnected) return;
      if (!res.ok) return aviso(res.error);
      if (paso === "forgot") {
        enviadoA = res.sentTo || "";
        paso = "code";
        return pinta();
      }
      showNotification(
        paso === "register" ? `¡Bienvenido, ${res.user.username}! Tu cuenta está lista.` : paso === "code" ? `Contraseña cambiada. Hola de nuevo, ${res.user.username}.` : `Hola de nuevo, ${res.user.username}.`
      );
      onDone?.(res);
    });
  }

  // La página Entrar. Al terminar (o con Esc) se vuelve a donde se estaba.
  let volver = null;
  function openAuth(mode = "login", why = "") {
    if (Swal.isVisible()) Swal.close();
    if (getActiveSectionId() !== "entrar") volver = vueltaAqui();
    showSection("entrar");
    const box = document.getElementById("enRoot");
    box.innerHTML = `<div class="en o"><div class="en-ojo">${window.Rueda.ojoSvg()}</div><div></div></div>`;
    bindAuth(box.querySelector(".en > :last-child"), { mode, why, onDone: () => cierraAuth() });
  }
  function cierraAuth() {
    const v = volver;
    volver = null;
    document.getElementById("enRoot").innerHTML = "";
    if (v) v();
    else showSection("home");
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.defaultPrevented && getActiveSectionId() === "entrar" && !Swal.isVisible()) cierraAuth();
  });

  // Ajustes › Cuenta con la sesión iniciada
  function profileHtml() {
    const list = window.Achievements?.list() || [];
    const got = list.filter((a) => a.unlockedAt).length;
    return `
      <div class="cu-yo">
        <button type="button" class="cu-foto" data-p="photo" title="${me.avatarV ? "Cambiar la foto" : "Poner una foto"}">${avatar(me.username, "is-xl", me)}</button>
        <div>
          <h2>${esc(me.username)}${me.admin ? adminBadge() : ""}</h2>
          <p class="o-gris">Miembro desde ${me.createdAt ? new Date(me.createdAt).toLocaleDateString("es-ES", { month: "long", year: "numeric" }) : "hoy"}</p>
        </div>
      </div>
      <div class="o-acc">
        <button type="button" class="o-link" data-p="my-profile">Ver mi perfil</button>
        <button type="button" class="o-link" data-p="photo">${me.avatarV ? "Cambiar foto" : "Poner foto"}</button>
        ${me.avatarV ? `<button type="button" class="o-link" data-p="photo-off">Quitar foto</button>` : ""}
        <button type="button" class="o-link" data-p="logout">Cerrar sesión</button>
      </div>
      <div class="aj-lista">
        ${ajFila("Logros", `${got} de ${list.length}`, `<button type="button" class="o-link" data-p="ach">Ver logros</button>`)}
        ${ajFila("Sincronización", `<span class="cm-sync-text">${syncText()}</span>`, `<button type="button" class="o-link" data-p="sync">Sincronizar ahora</button>`)}
        ${window.Social?.accountExtrasHtml(me) || ""}
      </div>`;
  }
  const syncText = () => (cloudStatus.pending ? "Quedan cambios por subir" : `Al día, ${ago(cloudStatus.lastSync)}`);

  // Botones del perfil. La confirmación de cerrar sesión es otro modal:
  // al acabar se llama a "back" para volver a donde se estaba (Ajustes).
  function bindProfile(box, back) {
    box.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-p]");
      if (!b) return;
      if (["password", "email", "email-verify", "email-off", "privacy", "privacy-policy", "my-profile", "export", "delete"].includes(b.dataset.p)) {
        const changed = await window.Social?.handleAccountAction(b.dataset.p, b, box);
        if (!changed) return;
        if (b.dataset.p === "delete") return back?.();
        const r = await api("refreshMe");
        if (r.ok) me = r.user;
        if (box.isConnected && me) box.innerHTML = profileHtml();
        return;
      }
      if (b.dataset.p === "photo" || b.dataset.p === "photo-off") {
        const changed = b.dataset.p === "photo" ? await pickAvatar() : await removeAvatar();
        if (changed && box.isConnected) {
          box.innerHTML = profileHtml();
        }
        return;
      }
      if (b.dataset.p === "sync") {
        b.disabled = true;
        const res = await api("syncNow");
        b.disabled = false;
        box.querySelector(".cm-sync-text").textContent = res.ok ? `Al día, ${ago(res.lastSync)}` : res.error;
      } else if (b.dataset.p === "ach") {
        openCommunity("achievements");
      } else if (b.dataset.p === "logout") {
        const ok = await confirmDialog({
          title: "¿Cerrar sesión?",
          text: "Tus datos se quedan en este PC y en tu cuenta.",
          confirmText: "Cerrar sesión",
        });
        if (ok) {
          await api("logout");
          showNotification("Sesión cerrada.");
        }
        back?.();
      }
    });
  }

  // ------------------------------------------------------------ Foto de perfil
  // Se elige una imagen, se encuadra en un círculo (arrastrar y zoom) y se
  // sube ya recortada a 256 px. Así pesa poco y sale igual en todas partes.
  const AVATAR_PX = 256;

  function pickFile() {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/png,image/jpeg,image/webp,image/gif,image/avif";
      input.onchange = () => resolve(input.files?.[0] || null);
      input.click();
    });
  }

  function avatarError(res) {
    if (res.code === "not_found" || res.code === "http_404") return "El servidor todavía no admite fotos de perfil. Hay que actualizar la API.";
    return res.error;
  }

  async function pickAvatar() {
    if (!me) return false;
    const file = await pickFile();
    if (!file) return false;
    if (file.size > 25 * 1024 * 1024) {
      showNotification("Esa imagen es demasiado grande (máximo 25 MB).", "error");
      return false;
    }
    let bmp;
    try {
      bmp = await createImageBitmap(file);
    } catch {
      showNotification("No se ha podido abrir esa imagen.", "error");
      return false;
    }
    const data = await cropAvatar(bmp);
    bmp.close?.();
    if (!data) return false;
    const res = await api("setAvatar", data);
    if (!res.ok) {
      showNotification(avatarError(res), "error");
      return false;
    }
    me = { ...me, avatarV: res.avatarV };
    renderAccountBtn();
    showNotification("Foto de perfil actualizada.");
    return true;
  }

  async function removeAvatar() {
    const ok = await confirmDialog({ title: "¿Quitar tu foto de perfil?", text: "Volverá a salir tu inicial.", confirmText: "Quitar" });
    if (!ok) return false;
    const res = await api("setAvatar", null);
    if (!res.ok) {
      showNotification(avatarError(res), "error");
      return false;
    }
    me = { ...me, avatarV: null };
    renderAccountBtn();
    return true;
  }

  // Encuadre: la imagen cubre el círculo como mínimo; se arrastra y se
  // acerca con la rueda o la barra. Devuelve la data URL o null.
  function cropAvatar(bmp) {
    const VIEW = 260;
    const base = Math.max(VIEW / bmp.width, VIEW / bmp.height);
    const st = { zoom: 1, x: 0, y: 0 };
    let canvas;
    const clamp = () => {
      const s = base * st.zoom;
      const maxX = Math.max(0, (bmp.width * s - VIEW) / 2);
      const maxY = Math.max(0, (bmp.height * s - VIEW) / 2);
      st.x = Math.max(-maxX, Math.min(maxX, st.x));
      st.y = Math.max(-maxY, Math.min(maxY, st.y));
    };
    const draw = (ctx, size) => {
      const k = size / VIEW;
      const s = base * st.zoom * k;
      ctx.clearRect(0, 0, size, size);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp, size / 2 - (bmp.width * s) / 2 + st.x * k, size / 2 - (bmp.height * s) / 2 + st.y * k, bmp.width * s, bmp.height * s);
    };
    const paint = () => {
      clamp();
      draw(canvas.getContext("2d"), canvas.width);
    };
    return openModal({
      title: "Foto de perfil",
      width: 420,
      html: `
        <div class="cm-crop o">
          <div class="cm-crop-stage"><canvas width="${VIEW * 2}" height="${VIEW * 2}"></canvas></div>
          <label class="cm-crop-zoom"><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"></label>
          <p class="cm-crop-hint">Arrastra para encuadrar y usa la rueda para acercar.</p>
        </div>`,
      showCancelButton: true,
      confirmButtonText: "Guardar foto",
      cancelButtonText: "Cancelar",
      didOpen: (popup) => {
        canvas = popup.querySelector("canvas");
        const range = popup.querySelector("input[type=range]");
        paint();
        let drag = null;
        canvas.addEventListener("pointerdown", (e) => {
          drag = { x: e.clientX, y: e.clientY, sx: st.x, sy: st.y };
          canvas.setPointerCapture(e.pointerId);
        });
        canvas.addEventListener("pointermove", (e) => {
          if (!drag) return;
          st.x = drag.sx + (e.clientX - drag.x);
          st.y = drag.sy + (e.clientY - drag.y);
          paint();
        });
        canvas.addEventListener("pointerup", () => (drag = null));
        canvas.addEventListener(
          "wheel",
          (e) => {
            e.preventDefault();
            st.zoom = Math.max(1, Math.min(4, st.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)));
            range.value = String(st.zoom);
            paint();
          },
          { passive: false }
        );
        range.addEventListener("input", () => {
          st.zoom = Number(range.value);
          paint();
        });
      },
      preConfirm: () => {
        const out = document.createElement("canvas");
        out.width = out.height = AVATAR_PX;
        draw(out.getContext("2d"), AVATAR_PX);
        let url = out.toDataURL("image/webp", 0.88);
        if (!url.startsWith("data:image/webp")) url = out.toDataURL("image/jpeg", 0.9);
        return url;
      },
    }).then((r) => (r.isConfirmed ? r.value : null));
  }

  // El menú de arriba, con tu nombre: Ajustes › Cuenta
  const openProfile = () => (me ? openSettings("account") : openAuth());

  // Página "Cuenta" de Ajustes: el perfil o, sin sesión, el formulario.
  function renderAccount(box, back) {
    if (me) {
      box.innerHTML = profileHtml();
      bindProfile(box, back);
    } else {
      bindAuth(box, { autofocus: false, conTitulo: false, onDone: () => back?.() });
    }
  }

  // ------------------------------------------------------------ Comunidad
  let root = null;
  let visible = false;
  let tab = "chat";
  let body = null; // la página que se está viendo
  const TABS = [
    ["chat", "Chat"],
    ["reports", "Reportes"],
    ["friends", "Amigos"],
    ["achievements", "Logros"],
  ];

  function openCommunity(t) {
    if (t) tab = t;
    if (visible) switchTab(tab);
    else showSection("community");
  }

  window.Rueda.registra("community", () => ({
    items: TABS.map(([id, label]) => {
      const n = id === "friends" ? window.Social?.solicitudes() : 0;
      return n ? { id, html: `${label}<i class="nav-count">${n}</i>` } : { id, label };
    }),
    on: tab,
    repite: true, // pulsar la elegida vuelve a su principio (de un perfil a Amigos)
    onPick: (id, misma) => {
      if (misma && id === "friends") window.Social?.cierraPerfil();
      if (misma && id === "reports") rep.view = null;
      switchTab(id);
    },
  }));

  function switchTab(t) {
    tab = t;
    stopChat();
    root.innerHTML = `<div class="o-pag o cm-${t}"></div>`;
    body = root.firstElementChild;
    if (t === "chat") renderChat();
    else if (t === "reports") renderReports();
    else if (t === "friends") window.Social?.renderFriendsTab(body);
    else renderAchievements();
    window.Rueda.pinta();
  }

  // Barra con el título de la página y, a la derecha, lo que se le diga
  const cab = (titulo, nota = "", herr = "") => `<header class="o-cab"><h1>${titulo}${nota ? `<small>${nota}</small>` : ""}</h1>${herr ? `<span class="o-herr">${herr}</span>` : ""}</header>`;

  // ------------------------------------------------------------ Chat
  let channel = "general";
  const chatState = new Map(); // canal -> { list, lastId }
  let chatTimer = null;
  let chatBusy = false;

  function stopChat() {
    clearInterval(chatTimer);
    chatTimer = null;
  }

  function renderChat() {
    body.innerHTML = `
      ${cab("Chat")}
      <div class="ch">
        <div class="o-tabs" role="tablist">${CHANNELS.map((c) => `<button type="button" role="tab" data-ch="${c.id}" title="${esc(c.desc)}">${esc(c.name)}</button>`).join("")}</div>
        <div class="ch-mensajes"></div>
        <div class="ch-escribe"></div>
      </div>
      <aside class="ch-amigos"></aside>`;
    body.querySelector(".o-tabs").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ch]");
      if (b) selectChannel(b.dataset.ch);
    });
    body.querySelector(".ch-mensajes").addEventListener("click", async (e) => {
      const del = e.target.closest("[data-del]");
      if (!del) return;
      const res = await api("deleteChat", Number(del.dataset.del));
      if (!res.ok) return showNotification(res.error, "error");
      const st = chatState.get(channel);
      if (st) st.list = st.list.filter((m) => m.id !== Number(del.dataset.del));
      paintMessages(false);
    });
    window.Social?.pintaConectados(body.querySelector(".ch-amigos"));
    selectChannel(channel);
  }

  function renderComposer() {
    const box = root.querySelector(".ch-escribe");
    if (!box) return;
    if (!me) {
      box.innerHTML = `<button type="button" class="o-link" data-login>Entrar para escribir</button>`;
      box.querySelector("[data-login]").onclick = () => openAuth("login", "Entra para escribir en el chat.");
      return;
    }
    box.innerHTML = `
      <textarea class="cm-input" rows="1" maxlength="500" placeholder="Escribe en ${esc(CHANNELS.find((c) => c.id === channel)?.name || channel)}"></textarea>
      <button type="button" class="ch-enviar">Enviar</button>`;
    const input = box.querySelector(".cm-input");
    const send = async () => {
      const text = input.value.trim();
      if (!text || chatBusy) return;
      chatBusy = true;
      const res = await api("sendChat", channel, text);
      chatBusy = false;
      if (!res.ok) return showNotification(res.error, "error");
      input.value = "";
      input.style.height = "";
      window.Achievements?.track("chat");
      pollChat(true);
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    });
    input.addEventListener("input", () => {
      input.style.height = "";
      input.style.height = `${Math.min(140, input.scrollHeight)}px`;
    });
    box.querySelector(".ch-enviar").onclick = send;
  }

  function selectChannel(id) {
    channel = id;
    body.querySelectorAll("[data-ch]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.ch === id);
      b.setAttribute("aria-selected", b.dataset.ch === id);
    });
    renderComposer();
    paintMessages(true);
    pollChat(true);
    stopChat();
    chatTimer = setInterval(() => pollChat(false), 3000);
  }

  async function pollChat(stick) {
    const ch = channel;
    const st = chatState.get(ch) || { list: [], lastId: 0 };
    const res = await api("chat", ch, st.lastId);
    if (!res.ok || ch !== channel) return;
    const gone = new Set(res.deleted || []);
    const before = st.list.length;
    st.list = [...st.list.filter((m) => !gone.has(m.id)), ...res.messages.filter((m) => !st.list.some((x) => x.id === m.id))].slice(-300);
    st.lastId = Math.max(st.lastId, ...st.list.map((m) => m.id), 0);
    chatState.set(ch, st);
    if (st.list.length !== before || gone.size) paintMessages(stick);
    else if (!root.querySelector(".ch-msg, .ch-nada")) paintMessages(stick);
  }

  function paintMessages(forceBottom) {
    const box = root?.querySelector(".ch-mensajes");
    if (!box) return;
    const st = chatState.get(channel);
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    if (!st || !st.list.length) {
      box.innerHTML = `<p class="ch-nada">${st ? "Aún no hay mensajes. ¡Rompe el hielo!" : "Cargando…"}</p>`;
      return;
    }
    let prev = null;
    box.innerHTML = st.list
      .map((m) => {
        // Mensajes seguidos de la misma persona (menos de 5 min) van juntos.
        const grouped = prev && prev.author === m.author && new Date(m.createdAt) - new Date(prev.createdAt) < 5 * 60 * 1000;
        prev = m;
        const canDelete = me && (me.username === m.author || me.admin);
        return `
          <div class="ch-msg${grouped ? " is-junto" : ""}">
            ${grouped ? "" : avatar(m.author, "", { id: m.authorId, avatarV: m.avatarV })}
            <div>
              ${grouped ? "" : `<p><b data-profile="${esc(m.author)}">${esc(m.author)}</b>${m.admin ? adminBadge() : ""}<time>${when(m.createdAt)}</time></p>`}
              <p class="ch-texto"${grouped ? ` title="${when(m.createdAt)}"` : ""}>${linkify(m.body)}</p>
            </div>
            ${canDelete ? `<button type="button" class="o-link ch-borra" data-del="${m.id}">Borrar</button>` : ""}
          </div>`;
      })
      .join("");
    if (forceBottom || nearBottom) box.scrollTop = box.scrollHeight;
  }

  // ------------------------------------------------------------ Reportes
  const rep = { type: "", state: "", view: null, seq: 0 };

  const vuelveAReportes = `<button type="button" class="o-link" data-volver>Volver a los reportes</button>`;
  const cierraReporte = () => {
    rep.view = null;
    renderReports();
  };

  async function renderReports() {
    if (rep.view === "nuevo") return renderNewReport();
    if (rep.view) return renderReportDetail(rep.view);
    body.innerHTML = `
      ${cab("Reportes")}
      <div class="re-barra">
        <div class="o-tabs">
          <button type="button" data-type="">Todos</button>
          ${Object.entries(TYPES).map(([k, t]) => `<button type="button" data-type="${k}">${t.plural}</button>`).join("")}
        </div>
        <select class="o-elige" aria-label="Estado">
          <option value="">Cualquier estado</option>
          <option value="open">Abiertos</option>
          <option value="closed">Cerrados</option>
        </select>
        <button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-nuevo>Nuevo reporte</button>
      </div>
      <div class="re-lista"><p class="o-gris">Cargando…</p></div>`;
    body.querySelectorAll("[data-type]").forEach((b) => b.classList.toggle("is-on", b.dataset.type === rep.type));
    const estado = body.querySelector("select");
    estado.value = rep.state;
    body.querySelector(".o-tabs").addEventListener("click", (e) => {
      const b = e.target.closest("[data-type]");
      if (!b) return;
      rep.type = b.dataset.type;
      renderReports();
    });
    estado.addEventListener("change", () => {
      rep.state = estado.value;
      renderReports();
    });
    body.querySelector("[data-nuevo]").addEventListener("click", () => {
      if (!needLogin("Para enviar un reporte necesitas una cuenta.")) return;
      rep.view = "nuevo";
      renderReports();
    });

    const seq = ++rep.seq;
    const res = await api("reports", rep.type ? { type: rep.type } : {});
    const lista = body.querySelector(".re-lista");
    if (!lista || seq !== rep.seq) return;
    if (!res.ok) return (lista.innerHTML = `<p class="o-gris">${esc(res.error)}</p>`);
    const items = res.reports.filter((r) => !rep.state || (rep.state === "open" ? r.status === "open" : r.status !== "open"));
    lista.innerHTML = items.length
      ? items
          .map(
            (r) => `
          <button type="button" class="re-fila" data-id="${r.id}" title="De ${esc(r.author)}, ${when(r.createdAt)}">
            <span>${TYPES[r.type].name}</span>
            <b>${esc(r.title)}</b>
            <span class="${r.status === "open" ? "" : "is-hecho"}">${STATUS[r.type][r.status]}</span>
            <span${r.adminReplied ? ` class="is-hecho" title="Ha respondido el administrador"` : ""}>${r.replies ? `${r.replies} ${r.replies === 1 ? "respuesta" : "respuestas"}` : "Sin respuestas"}</span>
          </button>`
          )
          .join("")
      : `<p class="o-gris">No hay reportes de este tipo.</p>`;
    lista.addEventListener("click", (e) => {
      const b = e.target.closest("[data-id]");
      if (!b) return;
      rep.view = Number(b.dataset.id);
      renderReports();
    });
  }

  function renderNewReport() {
    let type = rep.type || "bug";
    const pista = { bug: "Qué hacías y qué pasó.", suggestion: "Qué echas en falta.", question: "Qué quieres saber." };
    body.innerHTML = `
      ${cab("Nuevo reporte", "", vuelveAReportes)}
      <form class="en-form re-nuevo" novalidate>
        <div class="o-tabs">${Object.entries(TYPES).map(([k, t]) => `<button type="button" data-t="${k}">${t.name}</button>`).join("")}</div>
        <label class="en-campo"><span>Título</span><input type="text" name="titulo" maxlength="120"></label>
        <label class="en-campo"><span>Descripción</span><textarea name="texto" rows="6" maxlength="5000"></textarea></label>
        <p class="en-error" role="alert"></p>
        <div class="o-acc"><button type="submit" class="sl-btn sl-btn-primary o-jugar is-media">Enviar</button></div>
      </form>`;
    const form = body.querySelector("form");
    const pon = (t) => {
      type = t;
      form.querySelectorAll("[data-t]").forEach((b) => b.classList.toggle("is-on", b.dataset.t === t));
      form.texto.placeholder = pista[t];
    };
    pon(type);
    form.titulo.focus();
    body.querySelector("[data-volver]").onclick = cierraReporte;
    form.addEventListener("click", (e) => {
      const b = e.target.closest("[data-t]");
      if (b) pon(b.dataset.t);
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const boton = form.querySelector("[type=submit]");
      boton.disabled = true;
      const res = await api("createReport", { type, title: form.titulo.value, body: form.texto.value, appVersion: window.appVersion || "" });
      if (!form.isConnected) return;
      if (!res.ok) {
        boton.disabled = false;
        form.querySelector(".en-error").textContent = res.error;
        return;
      }
      window.Achievements?.track("reports");
      showNotification("Reporte enviado. ¡Gracias!");
      rep.view = res.id;
      renderReports();
    });
  }

  async function renderReportDetail(id) {
    body.innerHTML = `${cab("Reporte", "", vuelveAReportes)}<p class="o-gris">Cargando…</p>`;
    body.querySelector("[data-volver]").onclick = cierraReporte;
    const res = await api("report", id);
    if (rep.view !== id || tab !== "reports" || !visible) return;
    if (!res.ok) {
      body.querySelector("p").textContent = res.error;
      return;
    }
    const r = res.report;
    // Las respuestas del administrador van primero.
    const replies = [...r.replies.filter((x) => x.admin), ...r.replies.filter((x) => !x.admin)];
    const adminActions = !me?.admin
      ? []
      : {
          bug: r.status === "solved" ? [["open", "Reabrir"]] : [["solved", "Marcar como solucionado"]],
          suggestion: r.status === "open" ? [["accepted", "Aceptar"], ["rejected", "Desechar"]] : [["open", "Volver a pendiente"]],
          question: r.status === "solved" ? [["open", "Reabrir"]] : [["solved", "Marcar como resuelta"]],
        }[r.type];
    const msg = (x, extra = "") => `
      <div class="ch-msg">
        ${avatar(x.author)}
        <div>
          <p><b data-profile="${esc(x.author)}">${esc(x.author)}</b>${x.admin || x.authorAdmin ? adminBadge() : ""}<time>${when(x.createdAt)}${extra}</time></p>
          <p class="ch-texto">${linkify(x.body)}</p>
        </div>
      </div>`;

    body.innerHTML = `
      ${cab(TYPES[r.type].name, STATUS[r.type][r.status], vuelveAReportes)}
      <div class="re-hilo">
        <h2>${esc(r.title)}</h2>
        ${msg(r, r.appVersion ? `, con la ${esc(r.appVersion)}` : "")}
        ${adminActions.length ? `<div class="o-acc">${adminActions.map(([st, label]) => `<button type="button" class="o-link" data-status="${st}">${label}</button>`).join("")}</div>` : ""}
        <h3>${replies.length ? `${replies.length} ${replies.length === 1 ? "respuesta" : "respuestas"}` : "Sin respuestas todavía"}</h3>
        ${replies.map((x) => msg(x)).join("")}
        <div class="ch-escribe">${
          me
            ? `<textarea class="cm-input" rows="1" maxlength="5000" placeholder="${r.type === "question" ? "Responde a esta duda" : "Añade un comentario"}"></textarea><button type="button" class="ch-enviar">Responder</button>`
            : `<button type="button" class="o-link" data-login>Entrar para responder</button>`
        }</div>
      </div>`;

    body.querySelector("[data-volver]").onclick = cierraReporte;
    body.querySelector("[data-login]")?.addEventListener("click", () => openAuth("login", "Para responder necesitas una cuenta."));
    body.querySelectorAll("[data-status]").forEach((b) =>
      b.addEventListener("click", async () => {
        b.disabled = true;
        const out = await api("setReportStatus", r.id, b.dataset.status);
        if (!out.ok) {
          b.disabled = false;
          return showNotification(out.error, "error");
        }
        showNotification(`Marcado como «${STATUS[r.type][b.dataset.status]}».`);
        renderReportDetail(r.id);
      })
    );
    const input = body.querySelector(".cm-input");
    input?.addEventListener("input", () => {
      input.style.height = "";
      input.style.height = `${input.scrollHeight}px`;
    });
    body.querySelector(".ch-enviar")?.addEventListener("click", async (e) => {
      const text = input.value.trim();
      if (text.length < 2) return;
      const boton = e.currentTarget;
      boton.disabled = true;
      const out = await api("replyReport", r.id, text);
      if (!out.ok) {
        boton.disabled = false;
        return showNotification(out.error, "error");
      }
      if (r.type === "question" && r.author !== me.username) window.Achievements?.track("answers");
      renderReportDetail(r.id);
    });
  }

  // ------------------------------------------------------------ Logros
  // Cada logro es un disco: macizo si está conseguido y, si no, un aro que
  // se va llenando. Al pasar por encima, arriba sale cómo se consigue.
  function insigniaHtml(a, tester) {
    const q = a.max > 1 ? Math.min(1, a.cur / a.max) : 0;
    const L = 2 * Math.PI * 46;
    const hecho = !!a.unlockedAt;
    return `
      <${tester ? "button type=\"button\"" : "div"} class="logro-uno${hecho ? " is-hecho" : ""}" data-ach="${a.id}" tabindex="0">
        <span class="logro-disco">
          <svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="46"/>${!hecho && q ? `<circle class="logro-va" cx="52" cy="52" r="46" stroke-dasharray="${q * L} ${L}" transform="rotate(-90 52 52)"/>` : ""}</svg>
          ${icon(a.icon)}
        </span>
        <b>${esc(a.name)}</b>
        <small>${hecho ? "Conseguido" : a.max > 1 ? `${a.cur} de ${a.max}` : a.done && !me ? "Entra para tenerlo" : "Pendiente"}</small>
      </${tester ? "button" : "div"}>`;
  }

  function renderAchievements() {
    const A = window.Achievements;
    if (!A) return;
    const scroll = body.querySelector(".logros")?.scrollTop || 0;
    const list = A.list();
    const got = list.filter((a) => a.unlockedAt).length;
    const tester = A.isTester();
    body.innerHTML = `
      ${cab(`${got} de ${list.length} logros`, " ", me ? "" : `<button type="button" class="o-link" data-login>Entra para conseguirlos</button>`)}
      <div class="logros">
        ${A.CATEGORIES.map((c) => {
          const items = list.filter((a) => a.cat === c.id);
          return `<h2>${esc(c.name)}<small>${items.filter((a) => a.unlockedAt).length} de ${items.length}</small></h2><div class="logro-grupo">${items.map((a) => insigniaHtml(a, tester)).join("")}</div>`;
        }).join("")}
      </div>`;
    body.querySelector(".logros").scrollTop = scroll;
    const nota = body.querySelector(".o-cab small");
    const cuenta = (e) => {
      const a = list.find((x) => x.id === e.target.closest("[data-ach]")?.dataset.ach);
      nota.textContent = a ? `${a.desc}${a.unlockedAt ? ` Conseguido el ${new Date(a.unlockedAt).toLocaleDateString("es-ES")}.` : ""}` : " ";
    };
    const lo = body.querySelector(".logros");
    lo.addEventListener("mouseover", cuenta);
    lo.addEventListener("focusin", cuenta);
    lo.addEventListener("mouseleave", cuenta);
    body.querySelector("[data-login]")?.addEventListener("click", () => openAuth("register"));
    // Testers: pulsar un logro lo da o lo quita
    if (tester)
      lo.addEventListener("click", async (e) => {
        const a = A.list().find((x) => x.id === e.target.closest("[data-ach]")?.dataset.ach);
        if (!a) return;
        await A.setUnlocked(a.id, !a.unlockedAt);
        renderAchievements();
      });
  }

  // ------------------------------------------------------------ Puntuaciones
  // Media de la comunidad (1-5) para la ficha del juego, por id de IGDB.
  // id -> { r: { avg, count } | null, at }. Las medias valen 5 min; "sin
  // puntuaciones" solo 30 s, para que se vea enseguida la primera nota.
  const avgCache = new Map();
  const fresh = (e) => e && Date.now() - e.at < (e.r ? 5 * 60 * 1000 : 30 * 1000);

  async function avgOf(igdbId) {
    const id = Number(igdbId);
    if (!(id > 0)) return null;
    if (!fresh(avgCache.get(id))) {
      const res = await api("ratingsAvg", [id]);
      if (!res.ok) return null;
      avgCache.set(id, { r: res.ratings[id] || null, at: Date.now() });
    }
    return avgCache.get(id).r;
  }

  // Juegos pasados: tu nota (1-5 estrellas). La media de la gente no sale.
  // Las notas van por el id de IGDB: los importados (Steam/Epic/GOG/carpeta)
  // tienen otro id y se usa el igdbId que main.js busca y guarda.
  let myRatings = new Map(); // id de IGDB -> nota

  const isImported = (g) => !!(g.installDir || g.steamAppId || g.epicAppName || g.gogGameId || g.gogProductId || Number(g.id) < 0);
  function ratingKey(localId) {
    const g = (typeof completedGamesCache !== "undefined" ? completedGamesCache : []).find((x) => Number(x.id) === localId);
    if (!g) return localId > 0 ? localId : null;
    return g.igdbId || (!isImported(g) && localId > 0 ? localId : null);
  }
  const myRatingOf = (localId) => myRatings.get(ratingKey(localId)) || 0;

  // Juegos de la biblioteca: tu nota en una esquina de la portada (se pone
  // y se cambia en la página del juego, en Reseñas).
  function decorateCompleted() {
    const grid = document.getElementById("libraryList");
    if (!grid) return;
    for (const card of grid.querySelectorAll(".game-card[data-game-id]")) {
      const score = myRatingOf(Number(card.dataset.gameId));
      let badge = card.querySelector(".card-rating");
      if (!score) {
        badge?.remove();
        continue;
      }
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "card-rating";
        badge.title = "Tu nota";
        card.querySelector(".card-cover")?.appendChild(badge);
      }
      const html = `${icon("star")}${score}`;
      if (badge.innerHTML !== html) badge.innerHTML = html;
    }
  }

  async function loadMyRatings() {
    myRatings = new Map();
    if (me) {
      const res = await api("ratingsMine");
      if (res.ok) myRatings = new Map(Object.entries(res.ratings).map(([k, v]) => [Number(k), v]));
    }
    decorateCompleted();
  }

  // La página del juego guarda una nota nueva: que se vea ya en la tarjeta.
  function noteRated(igdbId, score) {
    if (!(igdbId > 0)) return;
    if (score) myRatings.set(igdbId, score);
    else myRatings.delete(igdbId);
    avgCache.delete(igdbId);
    window.Achievements?.trackMax("ratings", myRatings.size);
    decorateCompleted();
  }

  // ------------------------------------------------------------ Init
  function applyStatus(s) {
    cloudStatus = s || {};
    if ("apiUrl" in cloudStatus) apiUrl = cloudStatus.apiUrl;
    const prev = me?.id;
    me = cloudStatus.user || null;
    renderAccountBtn();
    if ((me?.id || null) !== (prev || null)) {
      loadMyRatings();
      if (visible) switchTab(tab);
    }
  }

  async function init() {
    root = document.getElementById("cmRoot");
    document.getElementById("accountBtn")?.addEventListener("click", openProfile);
    window.Achievements?.onChange(() => {
      if (visible && tab === "achievements") renderAchievements();
    });

    window.electronAPI.onCloudStatus(applyStatus);
    window.electronAPI.onCloudData(async (what) => {
      if (what?.library) await loadLibrary();
      if (what?.pokepark) await window.PokePark?.reload();
      showNotification("Tus datos se han sincronizado con tu cuenta.");
    });
    applyStatus((await api("status")) || {});
    // Con sesión, se refresca el usuario por si cambió (p. ej. ahora es admin).
    if (me) api("refreshMe").then((r) => r.ok && applyStatus({ ...cloudStatus, user: r.user }));

    // Las tarjetas se repintan a menudo: se decoran cuando aparecen.
    const watch = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      let queued = false;
      new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          fn();
        });
      }).observe(el, { childList: true, subtree: true });
      fn();
    };
    watch("libraryList", decorateCompleted);
  }

  window.Community = {
    setVisible(on) {
      visible = on;
      if (on) return switchTab(tab);
      stopChat();
      window.Social?.cierraPerfil();
    },
    get tab() {
      return tab;
    },
    cab,

    openAuth,
    openProfile,
    renderAccount,
    openCommunity,
    openUserProfile: (u) => window.Social?.openUserProfile(u),
    friendsNow: () => window.Social?.friendsNow() || [],
    avgOf,
    avatar,
    noteRated,
    myRating: (igdbId) => myRatings.get(Number(igdbId)) || 0,
    user: () => me,
    needLogin,
  };

  init();
})();
