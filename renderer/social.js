// =====================================================================
// Amigos, perfiles y opciones de la cuenta (desde la 4.1)
// =====================================================================
// - Amigos: lista con quién está conectado y a qué juega, solicitudes
//   (página Amigos de Comunidad) y, al lado del chat, quién está jugando.
// - Presencia: cada minuto (y al abrir o cerrar un juego o cambiar de
//   canción) se manda a qué juegas y qué escuchas en Spotify (4.3.3, se
//   puede quitar en Ajustes › Spotify); solo lo ven tus amigos.
// - Perfil público de cualquiera (clic en su nombre en el chat, las
//   reseñas o los amigos): horas, más jugados, pasados y reseñas.
// - Cuenta: correo para recuperar la contraseña, perfil privado, descargar
//   tus datos y borrar la cuenta (Ajustes › Cuenta).
// Todo pasa por cloud.js (main) y la API (social.php y account.php).
(() => {
  "use strict";

  const api = (action, ...args) => window.electronAPI.cloud(action, ...args).catch(() => ({ ok: false, error: "No se puede conectar con el servidor." }));
  const esc = (s) => escapeHtml(String(s ?? ""));
  const avatar = (name, cls, u) => window.Community?.avatar(name, cls, u) || "";
  const me = () => window.Community?.user?.() || null;
  const fmtH = (h) => (h >= 10 ? `${Math.round(h).toLocaleString("es-ES")} h` : `${String(h).replace(".", ",")} h`);

  let data = { friends: [], incoming: [], outgoing: [] };

  // Lo que hace un amigo, en una línea: jugar va antes que escuchar.
  const statusText = (f) =>
    f.playing ? `Jugando a ${f.playing.name}` : f.listening ? `Escuchando ${f.listening.name}${f.listening.artists ? `, de ${f.listening.artists}` : ""}` : f.online ? "En línea" : "";
  let pollTimer = 0;

  // ------------------------------------------------------------ Amigos
  async function refreshFriends() {
    if (!me()) {
      data = { friends: [], incoming: [], outgoing: [] };
      paintSide();
      return data;
    }
    const res = await api("friends");
    if (res.ok) data = { friends: res.friends || [], incoming: res.incoming || [], outgoing: res.outgoing || [] };
    paintSide();
    window.Home?.refreshFriends?.();
    // Sin tocar lo que se esté escribiendo ni el perfil que se esté viendo
    if (tabBody?.isConnected && !perfil && !buscando) renderFriendsTab(tabBody);
    pintaConectados(document.querySelector(".ch-amigos"));
    if (getActiveSectionId() === "community") window.Rueda?.pinta();
    return data;
  }

  // Menú de arriba: el contador de solicitudes
  function paintSide() {
    const badge = document.getElementById("navCommunityCount");
    if (badge) badge.textContent = data.incoming.length ? String(data.incoming.length) : "";
  }

  // El juego de alguien, como lo espera Arte. Si también lo tienes tú, con
  // su imagen y su logotipo de Steam.
  function juegoDe(f) {
    const { igdbId, name, cover } = f.playing;
    const mio = igdbId && [...libraryGamesCache, ...completedGamesCache].find((g) => Number(window.Arte.igdbIdDe(g)) === Number(igdbId));
    return { id: `amigo-${igdbId || name}`, igdbId, name, coverUrl: cover || "", steamAppId: mio?.steamAppId };
  }

  // "Juega desde hace 40 minutos"
  function desde(iso) {
    const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (m < 60) return `desde hace ${m} ${m === 1 ? "minuto" : "minutos"}`;
    const h = Math.round(m / 60);
    return `desde hace ${h} ${h === 1 ? "hora" : "horas"}`;
  }

  // Un amigo jugando: el arte de su juego a sangre, con su nombre encima
  const escena = (f, grande) => `
    <button type="button" class="am-escena" data-profile="${esc(f.username)}">
      <img data-ancho="${esc(juegoDe(f).id)}" alt="">
      ${grande ? `<span class="am-juego" data-logo="${esc(juegoDe(f).id)}">${esc(f.playing.name)}</span>` : ""}
      <span class="am-quien"><b>${esc(f.username)}</b>${grande ? `Juega ${f.playing.since ? desde(f.playing.since) : "ahora"}` : `Jugando a ${esc(f.playing.name)}`}</span>
    </button>`;

  // Al lado del chat: los amigos que están jugando (o, si no, conectados)
  function pintaConectados(box) {
    if (!box) return;
    const dentro = data.friends.filter((f) => f.online);
    const jugando = dentro.filter((f) => f.playing).slice(0, 3);
    const resto = dentro.filter((f) => !jugando.includes(f)).slice(0, jugando.length ? 3 : 8);
    const clave = JSON.stringify([jugando, resto]);
    if (box.dataset.clave === clave) return;
    box.dataset.clave = clave;
    box.hidden = !dentro.length;
    box.innerHTML = `<h2>Amigos conectados</h2>${resto.map((f) => persona(f)).join("")}${jugando.map((f) => escena(f)).join("")}`;
    window.Arte.rellena(box, jugando.map(juegoDe));
  }

  const persona = (f, acciones = "", texto = statusText(f)) => `
    <div class="am-fila">
      <button type="button" data-profile="${esc(f.username)}">${avatar(f.username, "", f)}<span><b>${esc(f.username)}</b><small title="${esc(texto)}">${esc(texto)}</small></span></button>
      ${acciones}
    </div>`;

  let tabBody = null;
  let perfil = null; // { username, volver } mientras se mira el de alguien
  let buscando = null; // "add" o "ver": se está escribiendo un nombre

  function renderFriendsTab(body) {
    tabBody = body;
    if (perfil) return pintaPerfil(body);
    const cab = window.Community.cab;
    if (!me()) {
      body.innerHTML = `${cab("Amigos")}<div class="o-nada"><p>Entra en tu cuenta para tener amigos.</p><button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-login>Entrar</button></div>`;
      return;
    }
    const jugando = data.friends.filter((f) => f.online && f.playing);
    const escenas = jugando.slice(0, 4);
    const dentro = data.friends.filter((f) => f.online && !f.playing);
    const fuera = data.friends.filter((f) => !f.online);
    const cuenta = [
      jugando.length && `${jugando.length} jugando`,
      dentro.length && `${dentro.length} ${dentro.length === 1 ? "conectado" : "conectados"}`,
      fuera.length && `${fuera.length} ${fuera.length === 1 ? "desconectado" : "desconectados"}`,
    ].filter(Boolean);
    const link = (k, u, t) => `<button type="button" class="o-link" data-${k}="${esc(u)}">${t}</button>`;
    const filas = [
      ...data.incoming.map((f) => persona(f, link("accept", f.username, "Aceptar") + link("reject", f.username, "Rechazar"), "Quiere ser tu amigo")),
      ...jugando.slice(4).map((f) => persona(f)),
      ...dentro.map((f) => persona(f)),
      ...fuera.map((f) => persona(f, "", f.lastSeen ? relTime(f.lastSeen) : "Desconectado")),
      ...data.outgoing.map((f) => persona(f, link("cancel", f.username, "Cancelar"), "Solicitud enviada")),
    ];
    body.innerHTML = `
      ${cab("Amigos", cuenta.join(", "))}
      <div class="am">
        ${escenas.length ? `<div class="am-escenas">${escenas.map((f) => escena(f, true)).join("")}</div>` : ""}
        ${filas.length ? `<div class="am-filas">${filas.join("")}</div>` : escenas.length ? "" : `<p class="am-nadie">Añade a alguien por su nombre de usuario: verás cuándo está conectado y a qué juega.</p>`}
        <div class="am-pie"></div>
      </div>`;
    window.Arte.rellena(body, escenas.map(juegoDe));
    pintaPie();
  }

  // Abajo: dos acciones que piden un nombre
  function pintaPie() {
    const pie = tabBody?.querySelector(".am-pie");
    if (!pie) return;
    if (!buscando) {
      pie.innerHTML = `<div class="o-acc"><button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-pide="add">Añadir amigo</button><button type="button" class="o-link" data-pide="ver">Ver el perfil de alguien</button></div>`;
      return;
    }
    pie.innerHTML = `
      <form class="am-busca">
        <div class="o-busca"><input type="text" name="u" maxlength="20" placeholder="Nombre de usuario" spellcheck="false" autocomplete="off"></div>
        <button type="submit" class="sl-btn sl-btn-primary o-jugar is-media">${buscando === "add" ? "Enviar solicitud" : "Ver perfil"}</button>
        <button type="button" class="o-link" data-pide="">Cancelar</button>
      </form>`;
    pie.querySelector("input").focus();
    pie.scrollIntoView({ block: "nearest" });
  }

  function relTime(iso) {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 3600) return `Hace ${Math.max(1, Math.round(s / 60))} min`;
    if (s < 86400) return `Hace ${Math.round(s / 3600)} h`;
    const d = Math.round(s / 86400);
    return d === 1 ? "Ayer" : `Hace ${d} días`;
  }

  async function friendAction(kind, username) {
    const res =
      kind === "add"
        ? await api("friendRequest", username)
        : kind === "accept" || kind === "reject"
          ? await api("friendRespond", username, kind === "accept")
          : await api("friendRemove", username);
    if (!res.ok) {
      showNotification(res.error, "error");
      return null;
    }
    if (kind === "add") showNotification(res.status === "friends" ? `Ahora eres amigo de ${username}.` : `Solicitud enviada a ${username}.`);
    if (kind === "accept") showNotification(`Ahora eres amigo de ${username}.`);
    await refreshFriends();
    return res;
  }

  // Clics en la página Amigos y en cualquier nombre de la app
  document.addEventListener("click", async (e) => {
    const prof = e.target.closest("[data-profile]");
    if (prof) {
      e.preventDefault();
      return openUserProfile(prof.dataset.profile);
    }
    if (!tabBody?.contains(e.target)) return;
    if (e.target.closest("[data-login]")) return window.Community?.openAuth();
    const pide = e.target.closest("[data-pide]");
    if (pide) {
      buscando = pide.dataset.pide || null;
      return pintaPie();
    }
    for (const k of ["accept", "reject", "cancel"]) {
      const b = e.target.closest(`[data-${k}]`);
      if (b) {
        b.disabled = true;
        return friendAction(k === "cancel" ? "remove" : k, b.dataset[k]);
      }
    }
  });
  document.addEventListener("submit", async (e) => {
    const form = e.target.closest(".am-busca");
    if (!form) return;
    e.preventDefault();
    const name = form.u.value.trim();
    if (!name) return;
    if (buscando === "ver") return openUserProfile(name);
    if (await friendAction("add", name)) {
      buscando = null;
      renderFriendsTab(tabBody);
    }
  });

  // ------------------------------------------------------------ Presencia
  let lastPresence = "";
  function currentPlaying() {
    for (const id of playingNow) {
      const g = [...libraryGamesCache, ...completedGamesCache].find((x) => String(x.id) === String(id));
      if (!g) continue;
      const cover = coverOf(g);
      const imported = !!(g.installDir || g.steamAppId || g.epicAppName || g.gogGameId || g.gogProductId || Number(g.id) < 0);
      return { name: g.name, cover: /^https:\/\//.test(cover) ? cover : null, igdbId: g.igdbId || (!imported && Number(g.id) > 0 ? Number(g.id) : null) };
    }
    return null;
  }
  async function sendPresence(force) {
    if (!me()) return;
    const p = currentPlaying();
    const l = window.SpotifyUI?.nowListening?.() || null;
    const key = JSON.stringify([p, l]);
    if (!force && key === lastPresence) return;
    lastPresence = key;
    await api("presence", p, l);
  }

  function startPolling() {
    clearInterval(pollTimer);
    if (!me()) return;
    const tick = () => {
      lastPresence = "";
      sendPresence(true);
      refreshFriends();
    };
    tick();
    pollTimer = setInterval(tick, 60 * 1000);
  }

  // ------------------------------------------------------------ Perfil público
  // Es una página de Comunidad › Amigos, con el arte del juego al que está
  // jugando (o del que más ha jugado) detrás. "Volver" deja donde se estaba.
  function openUserProfile(username) {
    if (!username) return;
    if (Swal.isVisible()) Swal.close();
    const enComunidad = getActiveSectionId() === "community";
    const antes = perfil?.volver;
    const tab = window.Community.tab;
    const vuelta = enComunidad ? () => window.Community.openCommunity(tab) : vueltaAqui();
    buscando = null;
    if (!enComunidad) showSection("community");
    perfil = { username, volver: antes || vuelta };
    window.Community.openCommunity("friends");
  }
  function cierraPerfil() {
    perfil = null;
    buscando = null;
  }

  const portadas = (list) =>
    `<div class="pe-portadas">${list
      .map(
        (g) =>
          `<div title="${esc(g.name)}">${g.platinum ? `<span class="card-sello">Platino</span>` : ""}<img src="${esc(g.cover || noCoverSvg(g.name))}" alt="" loading="lazy"><b>${esc(g.name)}</b><small>${g.hours ? fmtH(g.hours) : ""}</small></div>`
      )
      .join("")}</div>`;

  async function pintaPerfil(body) {
    const mio = perfil;
    const cab = (extra = "") => `<div class="pe-volver"><button type="button" class="o-link" data-volver>Volver</button></div>${extra}`;
    const vuelve = () => {
      const v = perfil?.volver;
      cierraPerfil();
      v ? v() : renderFriendsTab(body);
    };
    body.innerHTML = cab(`<p class="o-gris">Cargando…</p>`);
    body.onclick = (e) => e.target.closest("[data-volver]") && vuelve();
    const res = await api("profile", mio.username);
    if (perfil !== mio || !body.isConnected) return;
    if (!res.ok) {
      body.querySelector("p").textContent = res.error || "No se ha encontrado ese perfil.";
      return;
    }
    const p = res.profile;
    const rel = p.relation;
    const s = p.stats || {};
    const since = p.createdAt ? new Date(p.createdAt).toLocaleDateString("es-ES", { month: "long", year: "numeric" }) : "";
    const estado = p.playing ? `Jugando a ${p.playing.name}${p.playing.since ? ` ${desde(p.playing.since)}` : ""}` : p.online ? "En línea" : since ? `Miembro desde ${since}` : "";
    const boton = (k, t) => `<button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-up="${k}">${t}</button>`;
    const link = (k, t) => `<button type="button" class="o-link" data-up="${k}">${t}</button>`;
    const acciones =
      rel === "self"
        ? link("account", "Editar mi cuenta")
        : !me()
          ? ""
          : rel === "friends"
            ? `${boton("trade", "Intercambiar Pokémon")}${link("remove", "Quitar de amigos")}`
            : rel === "pending_out"
              ? `<span class="o-gris">Solicitud enviada</span>${link("remove", "Cancelar")}`
              : rel === "pending_in"
                ? `${boton("accept", "Aceptar solicitud")}${link("reject", "Rechazar")}`
                : boton("add", "Añadir amigo");
    const datos = [
      [fmtH(s.hours || 0), "jugadas"],
      [s.library ?? 0, "en la biblioteca"],
      [s.completed ?? 0, s.completed === 1 ? "pasado" : "pasados"],
      [s.platinum ?? 0, s.platinum === 1 ? "platino" : "platinos"],
      [p.friends ?? 0, p.friends === 1 ? "amigo" : "amigos"],
    ];
    const estrellas = (n) => {
      const k = Math.max(0, Math.min(5, Number(n) || 0));
      return `<span class="pe-nota" title="${k} de 5">${"★".repeat(k)}<i>${"★".repeat(5 - k)}</i></span>`;
    };
    const vacio = !p.topGames?.length && !p.recentCompleted?.length && !p.reviews?.length && !p.team?.length;
    const juego = p.playing || (p.topGames?.[0]?.igdbId ? p.topGames[0] : null);

    body.innerHTML = cab(`
      <div class="pe">
        ${juego ? `<div class="pe-fondo"><img data-ancho="amigo-${esc(juego.igdbId || juego.name)}" alt=""></div>` : ""}
        <div class="pe-quien">${avatar(p.username, "is-xl", p)}<div><h1>${esc(p.username)}${p.admin ? `<span class="cm-admin">Admin</span>` : ""}</h1><p>${esc(estado)}</p>${
          p.listening ? `<p class="pe-musica">Escuchando ${p.listening.url ? `<button type="button" class="o-link" data-url="${esc(p.listening.url)}">${esc(p.listening.name)}</button>` : esc(p.listening.name)}${p.listening.artists ? ` de ${esc(p.listening.artists)}` : ""}</p>` : ""
        }</div></div>
        ${acciones ? `<div class="o-acc">${acciones}</div>` : ""}
        ${
          p.hidden
            ? `<p class="pe-privado">Este perfil es privado: solo sus amigos ven sus juegos y estadísticas.</p>`
            : `
          <p class="pe-datos">${datos.map(([n, t]) => `<span><b>${n}</b> ${t}</span>`).join("")}</p>
          ${p.team?.length ? `<h2>${rel === "self" ? "Tu" : "Su"} equipo del PokéPark</h2><div class="pk-seis">${window.PokePark?.equipoHtml(p.team) || ""}</div>` : ""}
          ${p.topGames?.length ? `<h2>Lo más jugado</h2>${portadas(p.topGames)}` : ""}
          ${p.recentCompleted?.length ? `<h2>Últimos pasados</h2>${portadas(p.recentCompleted)}` : ""}
          ${
            p.reviews?.length
              ? `<h2>Reseñas</h2><div class="pe-resenas">${p.reviews
                  .map((r) => `<div><b>${esc(r.name || "Juego quitado de la biblioteca")}</b>${estrellas(r.score)}<p>${esc(r.comment || "")}</p></div>`)
                  .join("")}</div>`
              : ""
          }
          ${vacio ? `<p class="pe-privado">Todavía no hay nada que enseñar.</p>` : ""}`
        }
      </div>`);
    if (juego) window.Arte.rellena(body, [juegoDe({ playing: juego })]);
    body.querySelector("[data-url]")?.addEventListener("click", (e) => window.electronAPI.openExternal(e.currentTarget.dataset.url));
    body.querySelector(".pe > .o-acc")?.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-up]");
      if (!b) return;
      const kind = b.dataset.up;
      if (kind === "account") return openSettings("account");
      if (kind === "trade") {
        showSection("pokepark");
        return window.PokePark?.open("trades", p.username);
      }
      if (kind === "remove" && rel === "friends") {
        const ok = await confirmDialog({ title: `¿Quitar a ${p.username} de tus amigos?`, confirmText: "Quitar", danger: true });
        if (!ok) return;
      }
      b.disabled = true;
      await friendAction(kind, p.username);
      if (perfil === mio && body.isConnected) pintaPerfil(body);
    });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || !perfil || Swal.isVisible() || getActiveSectionId() !== "community") return;
    tabBody?.querySelector("[data-volver]")?.click();
  });

  // ------------------------------------------------------------ Cuenta: correo, privacidad y datos
  // Lo pinta community.js dentro de su página de la cuenta.
  // Filas de la página Cuenta: correo, privacidad y tus datos.
  function accountExtrasHtml(u) {
    const btn = (p, label) => `<button type="button" class="o-link" data-p="${p}">${label}</button>`;
    const email = u.emailVerified
      ? ajFila("Correo", esc(u.email), btn("email", "Cambiar") + btn("email-off", "Quitar"))
      : u.emailPending
        ? ajFila("Confirma tu correo", `Te hemos mandado un código a ${esc(u.emailPending)}.`, `${btn("email", "Reenviar")}<input type="text" class="ac-code" inputmode="numeric" maxlength="6" placeholder="Código">${btn("email-verify", "Confirmar")}`)
        : ajFila("Correo", "Sin él, si olvidas la contraseña no podrás recuperar la cuenta.", btn("email", "Añadir correo"));
    return `
      ${email}
      ${ajFila("Contraseña", "Al cambiarla se cierra tu sesión en los demás PC.", btn("password", "Cambiar"))}
      ${ajFila("Perfil privado", "Solo tus amigos ven tus juegos y estadísticas.", `<input type="checkbox" class="st-switch" data-p="privacy" ${u.profilePrivate ? "checked" : ""}>`, "label")}
      ${ajFila("Descargar mis datos", "Todo lo que guarda tu cuenta, en un archivo.", btn("export", "Descargar"))}
      ${ajFila("Política de privacidad", "Qué se guarda, para qué y tus derechos.", btn("privacy-policy", "Leer"))}
      ${ajFila("Borrar mi cuenta", "Se borra del servidor para siempre. Lo de este PC se queda.", btn("delete", "Borrar cuenta"))}`;
  }

  // true si la cuenta ha cambiado y hay que repintar
  async function handleAccountAction(act, el, box) {
    const after = async (res, okMsg) => {
      if (!res.ok) {
        showNotification(res.error, "error");
        return false;
      }
      if (okMsg) showNotification(okMsg);
      await api("refreshMe");
      return true;
    };
    if (act === "privacy-policy") return void window.electronAPI.openPrivacidad().then((ok) => ok || showNotification("La web vuelve en unos días."));
    if (act === "my-profile") return void openUserProfile(me()?.username);
    if (act === "privacy") return after(await api("setPrivacy", el.checked), el.checked ? "Tu perfil ahora es privado." : "Tu perfil ahora es público.");
    if (act === "password") {
      const campo = (id, texto, auto) => `<input type="password" id="${id}" class="swal2-input sl-input" placeholder="${texto}" aria-label="${texto}" maxlength="200" autocomplete="${auto}">`;
      const r = await openModal({
        title: "Cambiar la contraseña",
        width: 440,
        html: campo("pwAhora", "La de ahora", "current-password") + campo("pwNueva", "La nueva (8 o más)", "new-password") + campo("pwOtra", "Repite la nueva", "new-password"),
        focusConfirm: false,
        didOpen: () => document.getElementById("pwAhora").focus(),
        showCancelButton: true,
        confirmButtonText: "Cambiar",
        cancelButtonText: "Cancelar",
        preConfirm: async () => {
          const [ahora, nueva, otra] = ["pwAhora", "pwNueva", "pwOtra"].map((id) => document.getElementById(id).value);
          const mal = (m) => (Swal.showValidationMessage(m), false);
          if (!ahora) return mal("Escribe la contraseña de ahora.");
          if (nueva !== otra) return mal("Las contraseñas no coinciden.");
          const res = await api("changePassword", ahora, nueva);
          return res.ok || mal(res.error);
        },
      });
      if (r.isConfirmed) showNotification("Contraseña cambiada.");
      return false;
    }
    if (act === "email") {
      const r = await openModal({
        title: "Correo para recuperar la cuenta",
        width: 440,
        html: `<p>Solo se usa para mandarte un código si olvidas la contraseña. Nada de publicidad.</p>`,
        input: "email",
        inputPlaceholder: "tu@correo.com",
        showCancelButton: true,
        confirmButtonText: "Enviar código",
        cancelButtonText: "Cancelar",
        preConfirm: async (v) => {
          const res = await api("setEmail", v);
          if (!res.ok) Swal.showValidationMessage(res.error);
          return res.ok;
        },
      });
      if (!r.isConfirmed) return false;
      showNotification("Te hemos mandado un código. Escríbelo para confirmar.");
      await api("refreshMe");
      return true;
    }
    if (act === "email-verify") {
      const code = box.querySelector(".ac-code")?.value.trim();
      if (!code) return false;
      return after(await api("verifyEmail", code), "Correo confirmado.");
    }
    if (act === "email-off") {
      const ok = await confirmDialog({ title: "¿Quitar el correo?", text: "Si olvidas la contraseña no podrás recuperar la cuenta.", confirmText: "Quitar", danger: true });
      return ok ? after(await api("removeEmail"), "Correo quitado.") : false;
    }
    if (act === "export") {
      el.disabled = true;
      const res = await api("exportData");
      el.disabled = false;
      if (!res.ok) return showNotification(res.error, "error"), false;
      const blob = new Blob([JSON.stringify(res.export, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `sharingan-mis-datos-${me()?.username || "cuenta"}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return false;
    }
    if (act === "delete") {
      const r = await openModal({
        title: "Borrar la cuenta",
        width: 460,
        html: `<p>Se borra <b>todo</b> lo de tu cuenta en el servidor: biblioteca sincronizada, PokéPark, reseñas, mensajes, amigos y foto. No se puede deshacer. Lo que hay en este PC se queda.</p>`,
        input: "password",
        inputPlaceholder: "Tu contraseña para confirmar",
        showCancelButton: true,
        confirmButtonText: "Borrar para siempre",
        cancelButtonText: "Cancelar",
        preConfirm: async (pw) => {
          if (!pw) return Swal.showValidationMessage("Escribe tu contraseña."), false;
          const res = await api("deleteAccount", pw);
          if (!res.ok) Swal.showValidationMessage(res.error);
          return res.ok;
        },
      });
      if (r.isConfirmed) showNotification("Tu cuenta se ha borrado.");
      return r.isConfirmed;
    }
    return false;
  }

  // ------------------------------------------------------------ Arranque
  window.electronAPI.onCloudStatus?.((s) => {
    const was = pollTimer;
    if (s?.user && !was) startPolling();
    if (!s?.user) {
      clearInterval(pollTimer);
      pollTimer = 0;
      refreshFriends();
    }
  });
  window.electronAPI.cloud("status").then((s) => s?.user && startPolling()).catch(() => {});

  window.Social = {
    renderFriendsTab,
    refreshFriends,
    pintaConectados,
    cierraPerfil,
    solicitudes: () => data.incoming.length,
    friendsNow: () => data.friends,
    openUserProfile,
    accountExtrasHtml,
    handleAccountAction,
    presenceChanged: () => sendPresence(false),
  };
})();
