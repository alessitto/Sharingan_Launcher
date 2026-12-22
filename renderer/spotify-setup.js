// =====================================================================
// Spotify: asistente para conectar tu propia app ("trae tu Client ID")
// =====================================================================
// Spotify solo deja entrar en una app en modo desarrollo a su dueño, así
// que cada usuario crea la suya en el Dashboard y pega aquí su Client ID.
// Cuatro pasos: por qué → crear la app → pegar el Client ID → conectar.
// Se pinta en la pantalla de Spotify (spotify-ui.js); los pasos van en la
// rueda y se puede volver a los ya hechos.
//
// SpotifySetup.mount(contenedor, { sp, ic, logo, step, config, onDone, onSkip })
(() => {
  "use strict";

  const DASHBOARD = "https://developer.spotify.com/dashboard";
  const APP_NAME = "Sharingan Launcher";
  const APP_DESC = "Mi música en el launcher";
  const PASOS = ["Empezar", "Crear la app", "Client ID", "Conectar"];
  const TOTAL = PASOS.length;
  const HELP_AFTER_MS = 12000; // si tarda, se enseña qué mirar
  const esc = (s) => escapeHtml(String(s ?? ""));

  // Lo que se pega: quita espacios y saca el ID aunque venga en una URL.
  function readId(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (/^[0-9a-f]{32}$/.test(s)) return { id: s };
    const found = s.match(/[0-9a-f]{32}/)?.[0];
    if (found) return { id: found };
    const compact = s.replace(/\s+/g, "");
    if (!compact) return { empty: true };
    if (/[^0-9a-f]/.test(compact)) return { bad: true };
    return { short: 32 - compact.length };
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    }
  }

  function mount(root, opts) {
    const { sp, ic, logo } = opts;
    let config = opts.config || {};
    let step = Math.min(TOTAL, Math.max(1, opts.step || 1));
    let pendingId = null; // Client ID comprobado en el paso 3
    let checkTimer = null;
    let checkSeq = 0;
    let helpTimer = null;
    let connecting = false;
    let alive = true;
    let done = false;
    const uri = () => config.redirectUri || "http://127.0.0.1:43821/callback";

    // Cabecera del panel de Spotify (el dibujo imita la web real, no el tema).
    const spTop = `<div class="sps-sp-top">${logo}<b>Spotify</b><span>for Developers</span><i></i><em>Dashboard</em></div>`;
    const copyBtn = (value, label = "Copiar") =>
      `<button type="button" class="sps-copy" data-copy="${esc(value)}" title="Copiar">${ic("copy")}<span>${label}</span></button>`;

    // ---------------------------------------------------------- Pasos
    const STEPS = {
      1: () => `
        <div class="sps-uno">
          <h1>Tu música, dentro del launcher</h1>
          <p>Spotify solo deja conectarse a quien crea la app, así que vamos a crear la tuya. Son 2 minutos y es gratis.</p>
          <p class="o-gris">Necesitas Premium: Spotify no deja controlar la música con cuentas gratis.</p>
          <div class="o-acc">
            <button type="button" class="sl-btn sl-btn-primary o-jugar" data-go="2">Empezar</button>
            <button type="button" class="o-link" data-go="3">Ya tengo mi Client ID</button>
            <button type="button" class="o-link" data-act="skip">Ahora no</button>
          </div>
        </div>`,

      2: () => `
        <div class="sps-split">
          <div class="sps-copytext">
            <h1>Crea tu app en Spotify</h1>
            <ol class="sps-list">
              <li><span><b>Abre el panel de Spotify</b> y entra con tu cuenta.</span></li>
              <li><span>Pulsa <b>Create app</b> y rellénalo como en el dibujo. Usa los botones de copiar.</span></li>
              <li><span>Pulsa <b>Save</b>.</span></li>
            </ol>
            <p class="o-gris">¿Ya tienes una app tuya? Spotify solo deja una: añade la Redirect URI en esa (Settings › Edit) y sigue.</p>
            <div class="o-acc">
              <button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-act="dashboard">Abrir el panel de Spotify</button>
              <button type="button" class="o-link" data-go="3">Ya la tengo</button>
            </div>
          </div>
          <figure class="sps-shot" aria-label="Así se rellena el formulario de Spotify">
            <div class="sps-chrome"><i></i><i></i><i></i><span>developer.spotify.com/dashboard/create</span></div>
            ${spTop}
            <div class="sps-form">
              <p class="sps-form-h">Create app</p>
              <div class="sps-field">
                <span class="sps-label">App name <em>*</em></span>
                <div class="sps-input"><span>${APP_NAME}</span>${copyBtn(APP_NAME)}</div>
              </div>
              <div class="sps-field">
                <span class="sps-label">App description <em>*</em></span>
                <div class="sps-input"><span>${APP_DESC}</span>${copyBtn(APP_DESC)}</div>
              </div>
              <div class="sps-field is-muted">
                <span class="sps-label">Website</span>
                <div class="sps-input is-empty"><span>Déjalo vacío</span></div>
              </div>
              <div class="sps-field is-key">
                <span class="sps-label">Redirect URIs <em>*</em><span class="sps-mark">La importante</span></span>
                <div class="sps-input"><code>${esc(uri())}</code>${copyBtn(uri())}<span class="sps-add">Add</span></div>
                <span class="sps-hint">Pégala tal cual y pulsa <b>Add</b>.</span>
              </div>
              <div class="sps-field">
                <span class="sps-label">Which API/SDKs are you planning to use?</span>
                <div class="sps-checks">
                  <span class="sps-check is-on is-key">${ic("check")}Web API<span class="sps-mark">Solo esta</span></span>
                  <span class="sps-check">Web Playback SDK</span>
                  <span class="sps-check">Android</span>
                  <span class="sps-check">iOS</span>
                </div>
              </div>
              <div class="sps-terms"><span class="sps-check is-on">${ic("check")}</span>I understand and agree with Spotify's Developer Terms of Service…</div>
              <div class="sps-form-foot"><span class="sps-cancel">Cancel</span><span class="sps-save">Save</span></div>
            </div>
          </figure>
        </div>`,

      3: () => `
        <div class="sps-split">
          <div class="sps-copytext">
            <h1>Copia tu Client ID</h1>
            <p>En tu app, pulsa <b>Settings</b> y copia el <b>Client ID</b>. Pégalo aquí:</p>
            <label class="sps-id">
              <input type="text" class="sps-id-input" spellcheck="false" autocomplete="off" placeholder="Pega aquí tu Client ID" value="${esc(pendingId || "")}" aria-describedby="spsIdMsg">
              <span class="sps-id-count" aria-hidden="true"></span>
              <span class="sps-id-state" aria-hidden="true"></span>
            </label>
            <p class="sps-id-msg" id="spsIdMsg" aria-live="polite"></p>
            <p class="o-gris">El <b>Client secret</b> no hace falta: nunca lo pegues en ningún sitio.</p>
            <div class="o-acc">
              <button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-act="next" disabled>Seguir</button>
              <button type="button" class="o-link" data-go="2">Ver cómo se crea</button>
            </div>
          </div>
          <figure class="sps-shot" aria-label="Dónde está el Client ID en tu app">
            <div class="sps-chrome"><i></i><i></i><i></i><span>developer.spotify.com/dashboard/…/settings</span></div>
            ${spTop}
            <div class="sps-form">
              <p class="sps-crumb">Home › ${APP_NAME}</p>
              <p class="sps-form-h">Basic Information</p>
              <div class="sps-tabs"><span class="is-on">Basic Information</span><span>User Management</span><span>Quota</span></div>
              <div class="sps-row is-key">
                <span class="sps-label">Client ID<span class="sps-mark">Este</span></span>
                <code class="sps-fake-id">3f9c2e71b84a4d0e9a6c15b7e2d08f4a</code>
              </div>
              <div class="sps-row is-muted">
                <span class="sps-label">Client secret<span class="sps-mark is-no">Este no</span></span>
                <span class="sps-fake-link">View client secret</span>
              </div>
              <div class="sps-row">
                <span class="sps-label">Redirect URIs</span>
                <code>${esc(uri())}</code>
              </div>
            </div>
          </figure>
        </div>`,

      4: () => `
        <div class="sps-uno sps-connect">
          <h1>Conecta tu cuenta</h1>
          <p>Se abrirá Spotify en el navegador. Entra con la cuenta con la que creaste la app y pulsa <b>Aceptar</b>.</p>
          <p class="sps-error" role="alert" hidden></p>
          <div class="o-acc" data-si="libre">
            <button type="button" class="sl-btn sl-btn-primary o-jugar" data-act="connect">Conectar</button>
            <button type="button" class="o-link" data-go="3">Cambiar Client ID</button>
            <button type="button" class="o-link" data-act="skip">Ahora no</button>
          </div>
          <div class="o-acc" data-si="esperando" hidden>
            <span class="sp-wait" aria-hidden="true"><i></i><i></i><i></i></span>
            <b>Esperando a que aceptes en el navegador</b>
            <button type="button" class="o-link" data-act="cancel">Cancelar</button>
          </div>
          <div class="sps-help" hidden>
            <p><b>¿Spotify dice «Invalid redirect URI»?</b> La Redirect URI de tu app tiene que ser exactamente esta:</p>
            <div class="sps-input is-inline"><code>${esc(uri())}</code>${copyBtn(uri())}</div>
            <button type="button" class="o-link" data-go="2">Ver otra vez cómo se pone</button>
          </div>
        </div>`,
    };

    // ---------------------------------------------------------- Esqueleto
    root.innerHTML = `<div class="sps" role="group" aria-label="Conectar Spotify"></div>`;
    const box = root.querySelector(".sps");
    const $ = (s) => box.querySelector(s);

    function go(n) {
      clearTimeout(helpTimer);
      if (connecting) cancelConnect();
      step = Math.min(TOTAL, Math.max(1, n));
      box.innerHTML = STEPS[step]();
      window.Rueda.pinta();
      if (step === 3) bindId();
      // El foco va al principio del paso (o al campo del Client ID).
      requestAnimationFrame(() => (step === 3 ? $(".sps-id-input") : $(".o-jugar"))?.focus({ preventScroll: true }));
    }

    // Se puede volver a cualquier paso; a Conectar, solo con un Client ID
    const rueda = () =>
      done
        ? null
        : { items: PASOS.map((label, i) => ({ id: i + 1, label, off: i === 3 && !config.clientId })), on: step, onPick: (id) => go(Number(id)) };

    // ---------------------------------------------------------- Paso 3
    function bindId() {
      const input = $(".sps-id-input");
      input.addEventListener("input", () => validate(input.value));
      input.addEventListener("paste", (e) => {
        const text = e.clipboardData?.getData("text") || "";
        const r = readId(text);
        if (r.id) {
          e.preventDefault();
          input.value = r.id;
          validate(r.id, true);
        }
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && pendingId) next();
      });
      if (input.value) validate(input.value, true);
      else validate("");
    }

    function idState(kind, text) {
      const label = $(".sps-id");
      if (!label) return;
      label.dataset.state = kind;
      $(".sps-id-state").innerHTML = kind === "ok" ? ic("check") : kind === "error" ? ic("x") : kind === "checking" ? '<span class="sps-spin"></span>' : "";
      $(".sps-id-msg").textContent = text;
      $(".sps-id-msg").dataset.state = kind;
    }

    function validate(raw, now = false) {
      clearTimeout(checkTimer);
      const seq = ++checkSeq;
      pendingId = null;
      $('[data-act="next"]').disabled = true;
      const r = readId(raw);
      const compact = String(raw || "").replace(/\s+/g, "");
      const count = $(".sps-id-count");
      count.textContent = r.empty ? "" : `${Math.min(compact.length, 99)}/32`;
      count.classList.toggle("is-ok", !!r.id);
      if (r.empty) return idState("", "32 letras y números. Lo encontrarás en Settings › Basic Information.");
      if (r.bad) return idState("error", "Solo lleva números y letras de la a a la f. Cópialo otra vez.");
      if (r.short > 0) return idState("", `Faltan ${r.short} ${r.short === 1 ? "carácter" : "caracteres"}.`);
      if (r.short < 0) return idState("error", "Sobran caracteres. Cópialo otra vez.");
      idState("checking", "Comprobando con Spotify…");
      checkTimer = setTimeout(
        async () => {
          const res = await sp("checkClientId", r.id);
          if (!alive || seq !== checkSeq) return;
          if (res.ok) {
            pendingId = res.clientId;
            idState("ok", "Spotify reconoce tu app.");
          } else if (res.code === "network" || res.code?.startsWith?.("http_")) {
            // Sin conexión no se puede comprobar: se deja seguir igualmente.
            pendingId = r.id;
            idState("", "No se ha podido comprobar ahora, pero puedes seguir.");
          } else {
            idState("error", res.error);
          }
          const b = $('[data-act="next"]');
          if (b) b.disabled = !pendingId;
        },
        now ? 0 : 450
      );
    }

    // ---------------------------------------------------------- Paso 4
    function showConnectError(res) {
      const err = $(".sps-error");
      if (!err) return;
      err.textContent = res.error;
      err.hidden = false;
      // Con estos errores casi siempre es la Redirect URI.
      if (["login_failed", "login_timeout"].includes(res.code)) $(".sps-help").hidden = false;
    }

    function espera(on) {
      $('[data-si="libre"]').hidden = on;
      $('[data-si="esperando"]').hidden = !on;
    }

    async function connect() {
      if (connecting) return;
      connecting = true;
      $(".sps-error").hidden = true;
      $(".sps-help").hidden = true;
      espera(true);
      clearTimeout(helpTimer);
      helpTimer = setTimeout(() => {
        const help = $(".sps-help");
        if (!connecting || !help) return;
        help.hidden = false;
      }, HELP_AFTER_MS);

      const res = await sp("connect");
      clearTimeout(helpTimer);
      if (!alive) return;
      connecting = false;
      if (step !== 4) return;
      if (!res.ok) {
        espera(false);
        if (res.code !== "login_cancelled") showConnectError(res);
        return;
      }
      // Conectado: quién es y si tiene Premium.
      const me = await sp("test");
      if (!alive) return;
      if (!me.ok && me.code === "not_allowed_user") {
        await sp("disconnect");
        espera(false);
        return showConnectError(me);
      }
      celebrate(me.ok ? me : {});
    }

    function cancelConnect() {
      connecting = false;
      sp("cancelConnect");
    }

    function celebrate(me) {
      const name = String(me.name || "").split(/\s+/)[0];
      done = true;
      box.innerHTML = `
        <div class="sps-uno">
          <h1>${name ? `Listo, ${esc(name)}` : "Listo"}</h1>
          <p>Spotify ya está conectado.</p>
          ${me.premium === false ? `<p>Tu cuenta es gratuita: verás qué suena, pero Spotify solo deja controlarla con <b>Premium</b>.</p>` : ""}
          <div class="o-acc"><button type="button" class="sl-btn sl-btn-primary o-jugar" data-act="done">Abrir el reproductor</button></div>
        </div>`;
      window.Rueda.pinta();
      requestAnimationFrame(() => $(".o-jugar")?.focus({ preventScroll: true }));
    }

    // ---------------------------------------------------------- Acciones
    async function next() {
      if (step === 3) {
        if (!pendingId) return;
        const res = await sp("setClientId", pendingId);
        if (!alive) return;
        if (!res.ok) return idState("error", res.error);
        config = res;
        opts.onConfig?.(res);
      }
      go(step + 1);
    }

    box.addEventListener("click", async (e) => {
      const copyEl = e.target.closest("[data-copy]");
      if (copyEl) {
        const ok = await copy(copyEl.dataset.copy);
        const label = copyEl.querySelector("span");
        copyEl.classList.add(ok ? "is-copied" : "is-failed");
        if (label) label.textContent = ok ? "Copiado" : "Cópialo a mano";
        setTimeout(() => {
          copyEl.classList.remove("is-copied", "is-failed");
          if (label) label.textContent = "Copiar";
        }, 1600);
        return;
      }
      const goEl = e.target.closest("[data-go]");
      if (goEl) return go(Number(goEl.dataset.go));
      const el = e.target.closest("[data-act]");
      if (!el || el.disabled) return;
      const act = el.dataset.act;
      if (act === "next") next();
      else if (act === "skip") {
        if (connecting) cancelConnect();
        opts.onSkip?.();
      } else if (act === "dashboard") window.electronAPI.openExternal(DASHBOARD);
      else if (act === "connect") connect();
      else if (act === "cancel") cancelConnect();
      else if (act === "done") opts.onDone?.();
    });

    // Cuando spotify-ui.js ya tiene lo que devuelve esto (la rueda sale de ahí)
    queueMicrotask(() => alive && go(step));

    return {
      rueda,
      destroy() {
        alive = false;
        clearTimeout(checkTimer);
        clearTimeout(helpTimer);
        if (connecting) cancelConnect();
      },
    };
  }

  window.SpotifySetup = { mount };
})();
