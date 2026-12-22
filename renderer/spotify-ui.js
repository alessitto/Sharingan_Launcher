// =====================================================================
// Spotify: la pantalla del reproductor (sección #spotify)
// =====================================================================
// Lo tiene todo el mundo: sin conectar sale el asistente para conectar la app
// de Spotify de cada uno (spotify-setup.js). Todo pasa por main.js
// (spotify.js), que es quien habla con Spotify y con LRCLIB (letras). El
// botón del menú se puede ocultar en Ajustes › Spotify.
//
// El disco (carátula, vinilo o CD) y, a su lado, la letra o el buscador; la
// cola es un vinilo enorme con las canciones alrededor. Abajo, siempre, los
// controles.
//
// Usa de fuera: escapeHtml, showNotification, showSection y vueltaAqui.
(() => {
  "use strict";

  const sp = (action, ...args) => window.electronAPI.spotify(action, ...args).catch(() => ({ ok: false, error: "No se puede conectar con Spotify." }));
  const esc = (s) => escapeHtml(String(s ?? ""));

  const POLL_OPEN_MS = 1500;
  const POLL_CLOSED_MS = 5000;
  const POLL_HIDDEN_MS = 20000;
  const POLL_LIMITED_MS = 15000;
  const LYRICS_LEAD_MS = 250; // la línea se enciende un pelín antes de cantarse
  // Si Spotify deja de decir qué suena (móvil en segundo plano) con algo
  // sonando, se sigue enseñando hasta que esa canción acabe y esto más.
  const HOLD_MS = 30000;

  // ------------------------------------------------------------ Iconos
  const SPOTIFY_LOGO =
    '<svg class="sp-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.34c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.3c-.3.42-.84.6-1.26.3-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-1.02-.12-1.14-.6-.12-.48.12-1.02.6-1.14C9.6 9.9 15 10.56 18.72 12.84c.36.18.54.78.24 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.54.3.72 1.02.42 1.56-.3.42-1.02.6-1.56.3z"/></svg>';
  const PATHS = {
    play: '<path class="fill" d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2Z"/>',
    pause: '<rect class="fill" x="6" y="4.5" width="4" height="15" rx="1.2"/><rect class="fill" x="14" y="4.5" width="4" height="15" rx="1.2"/>',
    previous: '<path class="fill" d="M18 19.2V4.8a.8.8 0 0 0-1.25-.66L7.5 11.34a.8.8 0 0 0 0 1.32l9.25 7.2A.8.8 0 0 0 18 19.2Z"/><path d="M5.5 5v14"/>',
    next: '<path class="fill" d="M6 4.8v14.4a.8.8 0 0 0 1.25.66l9.25-7.2a.8.8 0 0 0 0-1.32L7.25 4.14A.8.8 0 0 0 6 4.8Z"/><path d="M18.5 5v14"/>',
    shuffle:
      '<path d="m18 14 4 4-4 4"/><path d="m18 2 4 4-4 4"/><path d="M2 18h2a4 4 0 0 0 3.3-1.7l5.4-7.6A4 4 0 0 1 16 7h6"/><path d="M2 6h2a4 4 0 0 1 3.6 2.2"/><path d="M22 18h-6a4 4 0 0 1-3.3-1.8l-.4-.45"/>',
    repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    volume:
      '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5Z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>',
    volumeLow: '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5Z"/><path d="M16 9a5 5 0 0 1 0 6"/>',
    mute: '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5Z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
    computer: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
    smartphone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
    speaker: '<rect width="16" height="20" x="4" y="2" rx="2"/><circle cx="12" cy="14" r="4"/><path d="M12 6h.01"/>',
    tv: '<rect width="20" height="15" x="2" y="7" rx="2"/><path d="m17 2-5 5-5-5"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    expand: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
    shrink: '<path d="m14 10 7-7"/><path d="M20 10h-6V4"/><path d="m3 21 7-7"/><path d="M4 14h6v6"/>',
    lyrics: '<path d="M17 6H3"/><path d="M21 12H8"/><path d="M21 18H8"/><path d="M3 12v6"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    queue: '<path d="M21 15V6"/><path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"/><path d="M12 12H3"/><path d="M16 6H3"/><path d="M12 18H3"/>',
    // Asistente
    copy: '<rect width="13" height="13" x="9" y="9" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    crown: '<path d="M11.56 3.27a.5.5 0 0 1 .88 0l2.95 5.6a1 1 0 0 0 1.52.3l4.27-3.67a.5.5 0 0 1 .8.52l-2.83 10.25a1 1 0 0 1-.96.73H5.81a1 1 0 0 1-.96-.73L2.02 6.02a.5.5 0 0 1 .8-.52l4.27 3.67a1 1 0 0 0 1.52-.3z"/><path d="M5 21h14"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  };
  const ic = (name, cls = "") => `<svg class="sp-i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || ""}</svg>`;
  const deviceIcon = (type) =>
    ic({ computer: "computer", smartphone: "smartphone", tablet: "smartphone", speaker: "speaker", avr: "speaker", stb: "tv", tv: "tv", castvideo: "tv", castaudio: "speaker", automobile: "speaker" }[type] || "speaker");

  // ------------------------------------------------------------ Estado
  let allowed = false; // ya se sabe si hay Client ID / sesión (config cargada)
  let config = {};
  let connected = false;
  let setup = null; // asistente montado
  let setupStep = 0; // paso con el que abrir el asistente (0 = el que toque)
  let forceSetup = false; // asistente aunque ya esté conectado (cambiar de app)
  let open = false;
  // El botón de la barra se puede ocultar (Ajustes › Spotify).
  let showBtn = (() => {
    try {
      return localStorage.getItem("spBtn") !== "0";
    } catch {
      return true;
    }
  })();
  // La portada desenfocada detrás del reproductor (Ajustes › Spotify).
  let fondoOn = (() => {
    try {
      return localStorage.getItem("spFondo") === "1";
    } catch {
      return false;
    }
  })();
  let state = null; // lo que suena (o null si no hay nada)
  let last = null; // sin nada sonando: lo último que has escuchado ({ name, artists, thumb, playedAt })
  let needsScope = false; // el token es de antes de algún permiso nuevo (hay que reconectar)
  let fetchedAt = 0; // cuándo llegó `state` (para mover la barra entre consultas)
  let devices = null;
  let devicesOpen = false;
  let pollTimer = null;
  let tickTimer = null;
  let limitedUntil = 0;
  let seeking = false;
  let volumeHoldUntil = 0; // tras mover el volumen, no se pisa con lo que diga Spotify
  let volumeTimer = null;
  let lastVolume = 50;
  let mode = ""; // qué esqueleto tiene pintado el reproductor
  let errorTimer = null;
  let lastCover = null;
  let pollSeq = 0;
  let endAskAt = 0; // cuándo se preguntó por última vez al acabar la canción
  let cd3d = null; // CD en 3D montado (cd3d.js)
  let cd3dFails = 0; // veces seguidas que no se ha podido montar o se ha perdido
  // Roto con un clic largo; sigue roto (aunque cambie la canción o se cierre
  // la pantalla) hasta otro clic largo.
  let cdBroken = false;
  let pressTimer = 0;
  let longPressed = false;
  // Carátula, vinilo o CD: se cambia con un clic en la carátula (se recuerda).
  const COVER_VIEWS = ["cover", "vinyl", "cd"];
  let coverView = (() => {
    try {
      const v = localStorage.getItem("spCover");
      return COVER_VIEWS.includes(v) ? v : "cover";
    } catch {
      return "cover";
    }
  })();
  // Letras
  let lyricsKey = null; // canción de la que son las letras pintadas
  let lyrics = null; // null = cargando
  let lyricIdx = -2;
  let manualScrollUntil = 0;
  let fsExitAt = 0;
  // Qué hay abierto: "" (el disco solo), letra, cola o buscar. La letra y la
  // cola se recuerdan.
  let panel = (() => {
    try {
      const p = localStorage.getItem("spPanel") ?? (localStorage.getItem("spLyrics") === "1" ? "letra" : "");
      return ["letra", "cola"].includes(p) ? p : "";
    } catch {
      return "";
    }
  })();
  // La cola: null = cargando, false = no se ha podido
  let cola = null; // { queue, recent }
  let queueKey = null; // canción con la que se pidió
  let queueAt = 0;
  let mira = 0; // puestos que se ha girado a mano desde la que suena
  let miraTimer = 0;
  let giroCola = 0;
  // Lo escuchado desde que se abrió la app (Spotify tarda en apuntarlo)
  const oidas = [];
  let repetida = null; // una ya escuchada que se ha vuelto a poner desde la cola
  let desde = 0;
  // Compartir con tus amigos lo que suena (se recuerda; de serie, sí).
  let shareOn = (() => {
    try {
      return localStorage.getItem("spShare") !== "0";
    } catch {
      return true;
    }
  })();
  let listenKey = "";
  const btn = document.getElementById("spotifyBtn");
  const view = document.getElementById("spRoot");
  const q = (s) => view.querySelector(s);

  // ------------------------------------------------------------ Utilidades
  const fmt = (ms) => {
    const s = Math.max(0, Math.floor((ms || 0) / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
  };

  // Posición actual: la última que dio Spotify más lo que ha pasado desde entonces.
  const position = () => {
    if (!state?.item) return 0;
    const extra = state.isPlaying ? performance.now() - fetchedAt : 0;
    return Math.min(state.item.durationMs || 0, state.progressMs + extra);
  };

  const setFill = (range) => {
    const max = Number(range.max) || 1;
    range.style.setProperty("--fill", `${(Number(range.value) / max) * 100}%`);
  };

  function showError(res) {
    if (!res || res.ok) return;
    if (res.code === "not_connected") {
      connected = false;
      state = null;
      render();
    }
    if (res.code === "rate_limited") limitedUntil = Date.now() + POLL_LIMITED_MS;
    const el = open && q(".sp-error");
    if (el) {
      el.textContent = res.error;
      el.hidden = false;
      clearTimeout(errorTimer);
      errorTimer = setTimeout(() => (el.hidden = true), 5000);
      return;
    }
    showNotification(res.error, "error");
  }

  // ------------------------------------------------------------ Consultas
  function schedule(ms) {
    clearTimeout(pollTimer);
    pollTimer = null;
    if (!allowed || !connected) return;
    let wait = ms ?? (document.hidden ? POLL_HIDDEN_MS : open ? POLL_OPEN_MS : POLL_CLOSED_MS);
    if (limitedUntil > Date.now()) wait = Math.max(wait, limitedUntil - Date.now());
    pollTimer = setTimeout(poll, wait);
  }

  // ¿Sigue valiendo lo que se sabía aunque Spotify ya no diga nada? Solo si
  // sonaba y la canción aún no habría acabado (más HOLD_MS); en pausa o con
  // otra cosa sonando, manda lo que diga Spotify.
  function holds(next) {
    if (next?.item || (next && !next.isPlaying)) return false;
    if (!state?.item || !state.isPlaying) return false;
    return state.progressMs + (performance.now() - fetchedAt) < (state.item.durationMs || 0) + HOLD_MS;
  }

  async function poll() {
    clearTimeout(pollTimer);
    if (!allowed || !connected) return;
    const seq = ++pollSeq;
    const res = await sp("state");
    if (seq !== pollSeq) return; // ya hay otra consulta más nueva
    if (res.ok && holds(res.state)) {
      render();
    } else if (res.ok) {
      const prev = state;
      apunta(prev?.item, res.state?.item);
      const prevVolume = prev?.device?.volume;
      state = res.state;
      // Solo se sabe la canción (currently-playing): dispositivo, aleatorio
      // y repetición, los de antes.
      if (state?.partial && prev) Object.assign(state, { device: prev.device, shuffle: prev.shuffle, repeat: prev.repeat });
      fetchedAt = performance.now();
      if (!state) {
        last = res.last || null;
        needsScope = !!res.needsScope;
      }
      if (state?.device && Date.now() < volumeHoldUntil && prevVolume != null) state.device.volume = prevVolume;
      if (state?.device?.volume > 0) lastVolume = state.device.volume;
      render();
      notifyListening();
    } else if (res.code !== "network") {
      showError(res);
    }
    schedule();
  }

  async function loadDevices() {
    const res = await sp("devices");
    if (res.ok) devices = res.devices;
    else showError(res);
    render();
  }

  // Tras una orden, Spotify tarda un poco en reflejarla.
  const refreshSoon = () => schedule(400);

  async function run(action, ...args) {
    const res = await sp(action, ...args);
    if (!res.ok) {
      showError(res);
      schedule(0);
    } else refreshSoon();
    return res;
  }

  // ------------------------------------------------------------ Botón de arriba
  function renderButton() {
    btn.hidden = !allowed || !showBtn;
    if (btn.hidden) return;
    const it = state?.item;
    btn.classList.toggle("is-open", open);
    btn.textContent = "Spotify";
    btn.title = it ? `${it.name}, de ${it.artists}` : connected ? "No suena nada" : "Conectar Spotify";
  }

  // ------------------------------------------------------------ Reproductor
  function devicesList() {
    if (!devices) return `<p class="sp-muted sp-dev-msg">Buscando dispositivos…</p>`;
    if (!devices.length) return `<p class="sp-muted sp-dev-msg">Abre Spotify en algún dispositivo.</p>`;
    return devices
      .map(
        (d) => `
        <button type="button" class="dropdown-item sp-dev ${d.active ? "is-active" : ""}" data-act="transfer" data-id="${esc(d.id)}" ${d.restricted ? "disabled" : ""}>
          ${deviceIcon(d.type)}<span>${esc(d.name)}</span>${d.active ? ic("check", "sp-dev-check") : ""}
        </button>`
      )
      .join("");
  }

  const buscarHtml = `
    <section class="sp-buscar" aria-label="Buscar">
      <div class="o-busca">
        <input type="search" class="sp-search-in" placeholder="Buscar" aria-label="Buscar en Spotify" spellcheck="false" autocomplete="off">
        <button type="button" class="o-link" data-act="clear" hidden>Borrar</button>
      </div>
      <div class="sp-hits"></div>
    </section>`;
  const errorLine = `<p class="sp-error" role="alert" hidden></p>`;

  function closeSetup() {
    setup?.destroy();
    setup = null;
  }

  function skeleton(next) {
    closeSetup();
    // El CD 3D se suelta ya (con la ventana oculta no llega a ver que lo han quitado).
    cd3d?.destroy();
    cd3d = null;
    mode = next;
    view.dataset.mode = next;
    lastCover = null;
    view.classList.remove("con-panel");
    queueKey = null;
    if (next === "setup") {
      // Sin conectar: asistente (si ya hay Client ID, directo a conectar).
      const step = setupStep || (config.clientId ? 4 : 1);
      setupStep = 0;
      setup = window.SpotifySetup.mount(view, {
        sp,
        ic,
        logo: SPOTIFY_LOGO,
        step,
        config,
        onConfig: (c) => (config = c),
        onSkip: () => {
          setOpen(false);
          refreshConfig(); // por si ha cambiado de Client ID a medias
        },
        onDone: async () => {
          forceSetup = false;
          await refreshConfig(); // ya conectado: pasa al reproductor
          loadDevices();
        },
      });
    } else if (next === "idle") {
      view.innerHTML = `
        <div class="sp-nada">
          <h1></h1>
          <div class="sp-last" aria-live="polite"></div>
          <div class="sp-nada-cab"><h2>Dónde escuchar</h2><button type="button" class="o-link" data-act="refresh">Actualizar</button></div>
          <div class="sp-devices"></div>
          <div class="o-acc">
            <button type="button" class="o-link" data-act="reconnect" title="Para ver lo último que has escuchado y la radio completa" hidden>Reconectar Spotify</button>
            <button type="button" class="o-link" data-act="disconnect">Desconectar Spotify</button>
          </div>
        </div>
        ${buscarHtml}
        ${errorLine}`;
    } else {
      view.innerHTML = `
        <div class="sp-fondo" aria-hidden="true"></div>
        <div class="sp-disco"><div class="sp-cover" title="Clic: cambiar de vista. Si mantienes pulsado el CD, se rompe."></div></div>
        <section class="sp-lyrics" aria-label="Letra"></section>
        ${buscarHtml}
        <section class="sp-cola" aria-label="Cola">
          <div class="sp-mega" aria-hidden="true"><div class="sp-mega-gira"><div class="sp-mega-foto"></div></div></div>
          <div class="sp-aro"></div>
          <p class="sp-cola-msg" hidden></p>
        </section>
        <footer class="sp-bar">
          <div class="sp-meta">
            <button type="button" class="sp-title" data-act="open" title="Abrir en Spotify"></button>
            <p class="sp-artist"></p>
          </div>
          <div class="sp-centro">
            <div class="sp-controls">
              <button type="button" class="sp-ctl sp-toggle" data-act="shuffle" title="Aleatorio">${ic("shuffle")}</button>
              <button type="button" class="sp-ctl" data-act="previous" title="Anterior">${ic("previous")}</button>
              <button type="button" class="sp-play" data-act="toggle"></button>
              <button type="button" class="sp-ctl" data-act="next" title="Siguiente">${ic("next")}</button>
              <button type="button" class="sp-ctl sp-toggle sp-repeat" data-act="repeat">${ic("repeat")}<span class="sp-one">1</span></button>
            </div>
            <div class="sp-seek">
              <span class="sp-pos">0:00</span>
              <input type="range" class="sp-range sp-progress" min="0" max="1" step="1000" value="0" aria-label="Posición">
              <span class="sp-dur">0:00</span>
            </div>
          </div>
          <div class="sp-lado">
            <button type="button" class="sp-pes" data-act="lyrics" aria-pressed="false">Letra</button>
            <button type="button" class="sp-pes" data-act="queue" aria-pressed="false" title="Cola (Q)">Cola</button>
            <button type="button" class="sp-pes" data-act="search" aria-pressed="false">Buscar</button>
            <div class="sp-device">
              <button type="button" class="sp-pes sp-device-btn" data-act="devices" aria-expanded="false" title="Elegir dispositivo"></button>
              <div class="dropdown-content sp-dev-pop"></div>
            </div>
            <div class="sp-volume">
              <button type="button" class="sp-ctl sp-mute" data-act="mute"></button>
              <input type="range" class="sp-range sp-vol" min="0" max="100" step="1" value="50" aria-label="Volumen">
            </div>
            <button type="button" class="sp-ctl sp-llena" data-act="fullscreen"></button>
          </div>
        </footer>
        ${errorLine}`;
      pintaLlena();
    }
  }

  function pintaFondo() {
    const el = q(".sp-fondo");
    if (!el) return;
    const src = (fondoOn && state?.item?.cover) || "";
    if ((el.dataset.src || "") === src) return;
    el.dataset.src = src;
    el.innerHTML = src ? coverImg(src) : "";
  }

  function fillPlayer() {
    pintaFondo();
    const it = state.item;
    if (it) {
      const coverKey = it.cover || "none";
      if (coverKey !== lastCover) {
        lastCover = coverKey;
        paintCover(it.cover);
        q(".sp-mega-foto").innerHTML = coverImg(it.cover);
      }
      q(".sp-title").textContent = it.name;
      q(".sp-title").disabled = !it.url;
      q(".sp-artist").textContent = it.artists;
      q(".sp-artist").title = it.album || "";
    } else {
      paintCover(null);
      lastCover = null;
      q(".sp-mega-foto").innerHTML = coverImg(null);
      q(".sp-title").textContent = state.type === "ad" ? "Anuncio" : "Spotify no dice qué suena";
      q(".sp-title").disabled = true;
      q(".sp-artist").textContent = "";
    }

    view.classList.toggle("is-playing", !!state.isPlaying);
    cd3d?.setPlaying(!!state.isPlaying);

    const progress = q(".sp-progress");
    progress.max = String(it?.durationMs || 1);
    progress.disabled = !it || !state.canSeek;
    q(".sp-dur").textContent = fmt(it?.durationMs);
    if (!seeking) tick();

    const play = q(".sp-play");
    play.innerHTML = ic(state.isPlaying ? "pause" : "play");
    play.title = state.isPlaying ? "Pausar" : "Reproducir";
    play.setAttribute("aria-label", play.title);

    const shuffle = q('[data-act="shuffle"]');
    shuffle.classList.toggle("is-on", state.shuffle);
    shuffle.setAttribute("aria-pressed", String(state.shuffle));
    const repeat = q('[data-act="repeat"]');
    repeat.classList.toggle("is-on", state.repeat !== "off");
    repeat.classList.toggle("is-track", state.repeat === "track");
    repeat.title = { off: "Repetir", context: "Repetir: todo", track: "Repetir: esta canción" }[state.repeat];
    repeat.setAttribute("aria-pressed", String(state.repeat !== "off"));

    const dev = state.device;
    const vol = q(".sp-vol");
    const canVol = !!dev?.supportsVolume;
    q(".sp-volume").classList.toggle("is-disabled", !canVol);
    vol.disabled = !canVol;
    q(".sp-mute").disabled = !canVol;
    if (Date.now() >= volumeHoldUntil && document.activeElement !== vol) {
      vol.value = String(dev?.volume ?? 0);
      setFill(vol);
    }
    paintVolume(Number(vol.value), canVol);

    q(".sp-device-btn").textContent = dev?.name || "Sin dispositivo";
    const pop = q(".sp-dev-pop");
    pop.classList.toggle("is-shown", devicesOpen);
    q(".sp-device-btn").setAttribute("aria-expanded", String(devicesOpen));
    q(".sp-device").classList.toggle("is-open", devicesOpen);
    if (devicesOpen) pop.innerHTML = devicesList();

    pintaPanel();
    loadLyrics();
    loadQueue();
    healCd();
  }

  // ------------------------------------------------------------ Carátula, vinilo y CD
  const TONEARM =
    '<svg class="sp-tonearm" viewBox="0 0 100 100" aria-hidden="true">' +
    '<defs><linearGradient id="spArmMetal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".5" stop-color="#aab0b8"/><stop offset="1" stop-color="#6b717a"/></linearGradient></defs>' +
    '<circle class="sp-arm-rest" cx="97.6" cy="35.8" r="2"/>' +
    '<circle class="sp-arm-base" cx="90" cy="12" r="7"/>' +
    '<g class="sp-arm">' +
    '<path class="sp-arm-weight" d="M90.7 8.4 91.6 2.8"/>' +
    '<path class="sp-arm-tube" d="M90 12 84 48 73.4 61.6"/>' +
    '<g transform="translate(72.2 63.2) rotate(37.9)"><rect class="sp-arm-head" x="-2.6" y="-1.8" width="5.2" height="6.4" rx="1"/><rect class="sp-arm-needle" x="-0.8" y="3" width="1.6" height="1.8" rx=".4"/></g>' +
    '<circle class="sp-arm-cap" cx="90" cy="12" r="3.2"/>' +
    "</g></svg>";

  const coverImg = (url) => (url ? `<img src="${esc(url)}" alt="">` : `<span class="is-empty">${ic("music")}</span>`);

  // Pinta la vista elegida. Si solo cambia la canción, cambia la imagen y
  // el disco sigue girando donde estaba.
  function paintCover(url, rebuild = false) {
    const box = q(".sp-cover");
    if (!box) return;
    // CD en 3D ya montado: solo cambia la carátula (si no se puede leer, el
    // CD de siempre).
    if (!rebuild && coverView === "cd" && box.dataset.view === "cd" && cd3d?.el.isConnected && !cd3d.lost()) {
      const cd = cd3d;
      cd.setCover(url).then((ok) => {
        if (ok || cd3d !== cd) return;
        cd.destroy();
        cd3d = null;
        cd3dFails++;
        box.innerHTML = cssCdHtml(state?.item?.cover || null);
      });
      return;
    }
    const slot = !rebuild && box.dataset.view === coverView && box.querySelector(".sp-cover-slot");
    if (slot) {
      slot.innerHTML = coverImg(url);
      return;
    }
    box.dataset.view = coverView;
    box.classList.toggle("is-disc", coverView !== "cover");
    cd3d?.destroy();
    cd3d = null;
    if (coverView === "vinyl") {
      box.innerHTML = `
        <div class="sp-vinyl is-arm-up">
          <div class="sp-vinyl-disc"><div class="sp-vinyl-label sp-cover-slot">${coverImg(url)}</div></div>
          <div class="sp-vinyl-shine"></div>
          ${TONEARM}
        </div>`;
      // La aguja baja hasta el disco al abrir la vista (si está sonando).
      const vinyl = box.firstElementChild;
      requestAnimationFrame(() => requestAnimationFrame(() => vinyl.classList.remove("is-arm-up")));
    } else if (coverView === "cd") {
      box.innerHTML = `<div class="sp-cd3d"></div>`;
      mountCd3d(box, url);
    } else {
      box.innerHTML = coverImg(url);
    }
  }

  // CD de siempre (CSS): si no hay WebGL o la carátula no deja leerse.
  function cssCdHtml(url) {
    return `
        <div class="sp-cd">
          <div class="sp-cd-tilt">
            <div class="sp-cd-spin">
              <div class="sp-cd-face sp-cd-front"><div class="sp-cd-print sp-cover-slot">${coverImg(url)}</div></div>
            </div>
            <div class="sp-cd-glare sp-cd-glare-front"></div>
          </div>
        </div>`;
  }

  // CD en 3D (cd3d.js). Mientras carga se ve el hueco vacío; si no se puede,
  // el CD de siempre (y healCd lo vuelve a intentar).
  async function mountCd3d(box, url) {
    const holder = box.querySelector(".sp-cd3d");
    const fallback = () => {
      cd3dFails++;
      if (holder.isConnected) box.innerHTML = cssCdHtml(state?.item?.cover || url);
    };
    let cd = null;
    try {
      cd = (await window.CD3D?.create(holder, { active: () => open && panel !== "cola", onLost: () => setTimeout(healCd, 0) })) || null;
    } catch {
      cd = null;
    }
    if (!holder.isConnected) return cd?.destroy();
    if (!cd) return fallback();
    cd3d = cd;
    cd.setPlaying(!!state?.isPlaying);
    if (cdBroken) cd.setBroken(true, true);
    const ok = await cd.setCover(state?.item?.cover || null);
    if (cd3d !== cd) return;
    if (!ok) {
      cd.destroy();
      cd3d = null;
      return fallback();
    }
    cd3dFails = 0;
  }

  // El CD 3D se repara solo: con cada estado y al volver a la ventana. Si se
  // ha perdido WebGL (Windows lo suelta a veces con la ventana en segundo
  // plano) o se quedó en el CD de siempre, se monta otro (3 intentos
  // seguidos como mucho); si la carátula no es la que suena, se pone.
  function healCd() {
    if (!open || document.hidden || mode !== "player" || panel === "cola" || coverView !== "cd") return;
    const box = q(".sp-cover");
    if (!box || box.dataset.view !== "cd") return;
    const url = state?.item?.cover || null;
    if (cd3d && !cd3d.lost()) {
      cd3d.setCover(url); // no hace nada si ya está puesta o en camino
      return;
    }
    if (!cd3d && box.querySelector(".sp-cd3d")) return; // montándose
    if (cd3d?.lost()) cd3dFails++;
    if (cd3dFails > 3) return;
    lastCover = state?.item?.cover || "none";
    paintCover(url, true);
  }

  function cycleCover() {
    coverView = COVER_VIEWS[(COVER_VIEWS.indexOf(coverView) + 1) % COVER_VIEWS.length];
    try {
      localStorage.setItem("spCover", coverView);
    } catch {}
    paintCover(state?.item?.cover || null, true);
  }

  function paintVolume(v, canVol = true) {
    const mute = q(".sp-mute");
    if (!mute) return;
    mute.innerHTML = ic(v === 0 ? "mute" : v < 50 ? "volumeLow" : "volume");
    mute.title = !canVol ? "Este dispositivo no deja cambiar el volumen" : v === 0 ? "Activar sonido" : `Volumen ${v}%`;
  }

  // Barra de progreso y letra entre consultas (sin pedir nada a Spotify).
  function tick() {
    const progress = q(".sp-progress");
    if (!progress || !state?.item) return;
    const pos = position();
    if (!seeking) {
      progress.value = String(pos);
      setFill(progress);
      q(".sp-pos").textContent = fmt(pos);
    }
    syncLyrics(pos);
    // Se ha acabado la canción: se pregunta ya qué viene (sin tocar
    // `fetchedAt`, que es de cuándo llegó el estado).
    const now = performance.now();
    if (state.isPlaying && pos >= state.item.durationMs && now - fetchedAt > 800 && now - endAskAt > 2500) {
      endAskAt = now;
      schedule(300);
    }
  }

  // ------------------------------------------------------------ Letras
  // La letra se abre al lado solo si la canción la tiene; si no, el disco se
  // queda en el centro. Mientras se busca, todo sigue como estaba.
  function pintaPanel() {
    view.dataset.panel = panel;
    const has = !!lyrics?.lines?.length;
    if (panel !== "letra") view.classList.toggle("con-panel", panel === "buscar" || mode === "idle");
    else if (lyrics) view.classList.toggle("con-panel", has);
    for (const [act, id] of [["lyrics", "letra"], ["queue", "cola"], ["search", "buscar"]]) {
      const b = q(`[data-act="${act}"]`);
      if (!b) return;
      b.classList.toggle("is-on", panel === id);
      b.setAttribute("aria-pressed", String(panel === id));
    }
    const b = q('[data-act="lyrics"]');
    const sin = panel === "letra" && !!lyrics && !has;
    b.classList.toggle("is-nada", sin);
    b.title = !sin ? "Letra (L)" : { instrumental: "Es instrumental", error: "No se ha podido cargar la letra" }[lyrics.kind] || "Esta canción no tiene letra";
  }

  function ponPanel(p) {
    panel = panel === p ? "" : p;
    if (panel !== "buscar")
      try {
        localStorage.setItem("spPanel", panel);
      } catch {}
    if (panel === "letra") {
      lyricsKey = null; // se busca la de la canción que suena
      manualScrollUntil = 0;
      loadLyrics();
    }
    if (panel === "cola") {
      queueKey = null;
      mira = 0;
      loadQueue();
    }
    pintaPanel();
    healCd();
    if (panel === "buscar") q(".sp-search-in").focus();
  }

  async function loadLyrics() {
    const it = state?.item;
    const box = q(".sp-lyrics");
    if (!box || panel !== "letra") return;
    const key = it && state.type !== "episode" ? String(it.id || `${it.artist}|${it.name}`) : "";
    if (key === lyricsKey) return;
    lyricsKey = key;
    lyrics = null;
    lyricIdx = -2;
    if (!key) return paintLyrics({ kind: "none" });
    paintLyrics(null);
    const res = await sp("lyrics", { id: it.id, name: it.name, artist: it.artist, album: it.album, durationMs: it.durationMs });
    if (lyricsKey !== key) return; // ha cambiado de canción mientras tanto
    paintLyrics(res.ok ? res.lyrics : { kind: "error" });
  }

  function paintLyrics(l) {
    lyrics = l;
    lyricIdx = -2;
    const box = q(".sp-lyrics");
    pintaPanel();
    if (!box) return;
    box.classList.remove("is-synced", "is-plain");
    box.scrollTop = 0;
    if (!l) return (box.innerHTML = `<span class="sp-wait"><i></i><i></i><i></i></span>`);
    if (!l.lines?.length) return (box.innerHTML = "");
    const synced = l.kind === "synced";
    box.classList.add(synced ? "is-synced" : "is-plain");
    box.innerHTML = `<div class="sp-lines">${l.lines
      .map((x, i) => `<p class="sp-line${x.text ? "" : " is-gap"}" data-i="${i}"${synced ? ` data-t="${x.t}"` : ""}>${x.text ? esc(x.text) : ic("music")}</p>`)
      .join("")}</div><p class="sp-lyrics-src">Letra: LRCLIB</p>`;
    if (synced) syncLyrics(position(), true);
  }

  function syncLyrics(pos, instant = false) {
    if (lyrics?.kind !== "synced" || !open || panel !== "letra") return;
    const lines = lyrics.lines;
    const t = pos + LYRICS_LEAD_MS;
    let idx = -1;
    for (let i = 0; i < lines.length && lines[i].t <= t; i++) idx = i;
    if (idx === lyricIdx) return;
    lyricIdx = idx;
    const box = q(".sp-lyrics");
    const els = box.querySelectorAll(".sp-line");
    // La línea que suena se hace grande y mueve las demás: se corrige el
    // desplazamiento para que no salte y luego se lleva a su sitio.
    const cur = els[Math.max(0, idx)];
    const antes = cur?.offsetTop;
    els.forEach((el, i) => {
      el.classList.toggle("is-current", i === idx);
      el.classList.toggle("is-past", i < idx);
    });
    if (cur) box.scrollTop += cur.offsetTop - antes;
    if (Date.now() < manualScrollUntil) return;
    if (cur) glide(box, cur.offsetTop - box.clientHeight * 0.38 + cur.offsetHeight / 2, instant);
  }

  // Desplazamiento de la letra con curva propia (sale rápido y frena
  // suave); el "smooth" del navegador es más brusco y no se puede ajustar.
  let glideRaf = 0;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  function glide(box, top, instant) {
    cancelAnimationFrame(glideRaf);
    top = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
    const from = box.scrollTop;
    const dist = top - from;
    if (instant || reducedMotion?.matches || Math.abs(dist) < 1) {
      box.scrollTop = top;
      return;
    }
    const t0 = performance.now();
    const dur = Math.min(900, 520 + Math.abs(dist) * 0.4);
    const ease = (t) => 1 - Math.pow(1 - t, 4);
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      box.scrollTop = from + dist * ease(t);
      if (t < 1) glideRaf = requestAnimationFrame(step);
    };
    glideRaf = requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ La cola
  // Un vinilo enorme con la carátula en el centro que gira mientras suena.
  // Alrededor del borde, las canciones: las ya escuchadas por arriba, la que
  // suena en medio y las que vienen por debajo. Al cambiar de canción gira.
  const PASO_COLA = 5.6;
  const VISIBLES = 4; // a cada lado

  // Se pide al abrirla, al cambiar de canción, cada 15 s y al añadir algo.
  async function loadQueue(force = false) {
    if (panel !== "cola" || mode !== "player") return;
    const key = state?.item?.id || "";
    if (!force && key === queueKey && performance.now() - queueAt < 15000) return pintaCola();
    if (queueKey === null) cola = null;
    queueKey = key;
    queueAt = performance.now();
    pintaCola();
    const res = await sp("queue");
    if (panel !== "cola" || mode !== "player") return;
    if (res.ok) cola = { queue: res.queue, recent: res.recent };
    else if (!cola) cola = false;
    pintaCola();
  }

  // Ha cambiado de canción: la de antes pasa a escuchada. Si se ha vuelto a
  // la anterior, deja de estarlo.
  function apunta(antes, ahora) {
    if (!desde) desde = Date.now();
    if (!antes || !ahora || antes.id === ahora.id) return;
    if (oidas.at(-1)?.uri === ahora.uri && repetida !== ahora.uri) oidas.pop();
    else oidas.push({ uri: antes.uri, name: antes.name, artists: antes.artists });
    if (repetida === ahora.uri) repetida = null;
    if (oidas.length > 20) oidas.shift();
    const i = cola ? cola.queue.findIndex((t) => t.uri === ahora.uri) : -1;
    if (i >= 0) cola.queue = cola.queue.slice(i + 1);
    mira = 0;
  }

  function listaCola() {
    const it = state?.item;
    const viejas = (cola?.recent || []).filter((t) => t.playedAt < desde).reverse();
    const lista = [
      ...[...viejas, ...oidas].slice(-12).map((t) => ({ ...t, oida: true })),
      ...(it ? [{ uri: it.uri, name: it.name, artists: it.artists, ahora: true }] : []),
      ...(cola?.queue || []),
    ];
    // Cada una con su clave, también si se repite, para que gire en vez de
    // volver a pintarse
    const veces = new Map();
    for (const t of lista) {
      const n = veces.get(t.uri) || 0;
      veces.set(t.uri, n + 1);
      t.k = `${t.uri}#${n}`;
    }
    return lista;
  }

  function pintaCola() {
    const aro = q(".sp-aro");
    if (!aro) return;
    const lista = listaCola();
    const suena = Math.max(0, lista.findIndex((t) => t.ahora));
    const foco = Math.min(lista.length - 1, Math.max(0, suena + mira));
    mira = foco - suena;

    const msg = q(".sp-cola-msg");
    msg.textContent = cola === false ? "No se ha podido cargar la cola." : cola && !cola.queue.length ? "No hay nada a continuación." : "";
    msg.hidden = !msg.textContent;

    const claves = new Set(lista.map((t) => t.k));
    const hay = new Map();
    const antes = aro.querySelector(".is-on")?.dataset.k;
    for (const b of [...aro.children]) claves.has(b.dataset.k) ? hay.set(b.dataset.k, b) : b.remove();
    let sigue = aro.firstElementChild;
    lista.forEach((t, i) => {
      let b = hay.get(t.k);
      if (!b) {
        b = document.createElement("button");
        b.type = "button";
        b.className = "sp-can";
        b.dataset.k = t.k;
        b.innerHTML = `<b>${esc(t.name)}</b><span>${esc(t.artists)}</span>`;
      }
      if (b === sigue) sigue = sigue.nextElementSibling;
      else aro.insertBefore(b, sigue);
      const n = i - foco;
      const lejos = Math.abs(n);
      const a = n ? Math.sign(n) * (8.4 + (lejos - 1) * PASO_COLA) : 0;
      const dentro = lejos <= VISIBLES;
      b.style.setProperty("--a", `${a}deg`);
      // Lo que cabe en ese ángulo sin meterse en el menú ni en los controles
      b.style.setProperty("--w", n ? Math.min(778, Math.round(340 / Math.sin((Math.abs(a) * Math.PI) / 180) - 530)) : 778);
      b.classList.toggle("is-on", !n);
      b.classList.toggle("is-oida", !!t.oida);
      b.classList.toggle("is-ahora", !!t.ahora);
      b.classList.toggle("is-ultima", lejos >= VISIBLES);
      b.classList.toggle("is-fuera", !dentro);
      b.tabIndex = dentro ? 0 : -1;
      b.title = t.ahora ? "" : `Poner ${t.name}`;
      b.onclick = () => ponDeCola(t, b);
    });
    // El disco rueda lo mismo que la lista
    const a = lista.findIndex((t) => t.k === antes);
    if (a >= 0 && a !== foco) giroCola -= (foco - a) * PASO_COLA * 2;
    q(".sp-mega").style.setProperty("--giro", `${giroCola}deg`);
  }

  // Girar la lista con la rueda del ratón o las flechas; a los 6 s vuelve a
  // la que suena.
  function giraCola(d) {
    mira += d;
    pintaCola();
    clearTimeout(miraTimer);
    miraTimer = setTimeout(() => {
      mira = 0;
      pintaCola();
    }, 6000);
  }

  async function ponDeCola(t, b) {
    if (t.ahora) return;
    b.classList.add("is-espera");
    repetida = t.oida ? t.uri : null;
    const res = await run("jump", t.uri, !!t.oida);
    b.classList.remove("is-espera");
    if (!res.ok) repetida = null;
    if (res.ok) mira = 0;
  }

  // ------------------------------------------------------------ Para tus amigos
  // Lo que suena, si se comparte (lo manda social.js con la presencia).
  function nowListening() {
    const it = state?.item;
    if (!shareOn || !connected || !state?.isPlaying || !it || state.type === "ad") return null;
    return {
      name: it.name,
      artists: it.artists,
      cover: /^https:\/\//.test(it.thumb || "") ? it.thumb : null,
      url: it.url,
    };
  }
  function notifyListening() {
    const l = nowListening();
    const key = l ? `${l.name}|${l.artists}` : "";
    if (key === listenKey) return;
    listenKey = key;
    window.Social?.presenceChanged?.();
  }

  // ------------------------------------------------------------ Pintar
  function render() {
    renderButton();
    if (!allowed || !open) return;
    const next = !connected || forceSetup ? "setup" : state ? "player" : "idle";
    if (next !== mode) {
      skeleton(next);
      if (next === "player") lyricsKey = null; // se vuelve a pintar la letra
    }
    if (next === "player") fillPlayer();
    if (next === "idle") fillIdle();
    window.Rueda?.pinta();
  }

  // Sin nada sonando. Spotify a veces no ve el móvil (con la app en segundo
  // plano ni sale en dispositivos), pero sí apunta lo que acaba de sonar: si
  // lo último es de hace poco, seguramente sigue sonando ahí.
  const LAST_RECENT_MS = 8 * 60 * 1000;
  const ago = (t) => {
    const m = Math.floor((Date.now() - t) / 60000);
    if (m < 1) return "ahora";
    if (m < 60) return `hace ${m} min`;
    const h = Math.floor(m / 60);
    return h < 24 ? `hace ${h} h` : `hace ${Math.floor(h / 24)} d`;
  };
  function fillIdle() {
    q(".sp-devices").innerHTML = devicesList();
    const recent = !!last && Date.now() - last.playedAt < LAST_RECENT_MS;
    q(".sp-nada h1").textContent = recent ? "Spotify no dice qué suena" : "No suena nada";
    const box = q(".sp-last");
    // El hueco está siempre: no mueve lo de abajo al llegar.
    box.classList.toggle("is-empty", !last);
    const key = last ? `${last.name}|${last.artists}|${last.thumb}|${ago(last.playedAt)}` : "";
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.innerHTML = last
        ? `<span class="sp-hit-cover">${last.thumb ? `<img src="${esc(last.thumb)}" alt="">` : ic("music")}</span>
           <span class="sp-hit-text"><b>${esc(last.name)}</b><small>${esc(last.artists)}, ${esc(ago(last.playedAt))}</small></span>`
        : "";
    }
    q('[data-act="reconnect"]').hidden = !needsScope;
  }

  // ------------------------------------------------------------ Abrir / cerrar
  let vuelta = null; // para volver a la pantalla de la que se venía

  // Lo llama showSection al entrar en la sección y al salir de ella.
  function alVer(on) {
    if (on === open) return;
    open = on;
    devicesOpen = false;
    mode = "";
    cancelAnimationFrame(tickTimer);
    if (open) {
      if (panel === "buscar") panel = "";
      render();
      // Barra de progreso y letra a cada frame (antes, a saltos de 100 ms).
      const loop = () => {
        if (!open) return;
        tick();
        tickTimer = requestAnimationFrame(loop);
      };
      tickTimer = requestAnimationFrame(loop);
      if (connected) {
        poll();
        if (!state) loadDevices();
      }
      view.focus({ preventScroll: true });
    } else {
      closeSetup();
      forceSetup = false;
      cd3d?.destroy();
      cd3d = null;
      clearTimeout(miraTimer);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      renderButton();
      schedule();
    }
  }

  function setOpen(on) {
    if (on === open) return;
    if (on) {
      vuelta = vueltaAqui();
      showSection("spotify");
    } else (vuelta || (() => showSection("home")))();
  }

  function pintaLlena() {
    const fs = document.fullscreenElement === view;
    const b = q('[data-act="fullscreen"]');
    if (!b) return;
    b.innerHTML = ic(fs ? "shrink" : "expand");
    b.title = fs ? "Salir de pantalla completa (F)" : "Pantalla completa (F)";
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else view.requestFullscreen?.().catch(() => {});
  }

  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement !== view) fsExitAt = performance.now();
    pintaLlena();
  });

  btn.addEventListener("click", () => setOpen(!open));

  // ------------------------------------------------------------ Buscar
  // Escribiendo salen canciones, artistas, álbumes… y al pulsar algo, suena.
  let searchTimer = null;
  let searchSeq = 0;
  let searchHits = [];

  function vaciaBuscar() {
    searchSeq++;
    clearTimeout(searchTimer);
    searchHits = [];
    q(".sp-hits").innerHTML = "";
    q('[data-act="clear"]').hidden = true;
    q(".sp-search-in").value = "";
    q(".sp-search-in").focus();
  }

  async function runSearch() {
    const text = q(".sp-search-in").value.trim();
    if (!text) return vaciaBuscar();
    q('[data-act="clear"]').hidden = false;
    const seq = ++searchSeq;
    const res = await sp("search", text);
    const out = q(".sp-hits");
    if (seq !== searchSeq || !out) return;
    if (!res.ok) return showError(res);
    // Por tipos (4.3.3): canciones (con "a la cola"), artistas, álbumes,
    // playlists y podcasts. Lo que no es canción se pone entero.
    const groups = [
      ["Canciones", res.tracks],
      ["Artistas", res.artists],
      ["Álbumes", res.albums],
      ["Playlists", res.playlists],
      ["Podcasts", res.shows],
    ].filter(([, list]) => list?.length);
    searchHits = groups.flatMap(([, list]) => list);
    let i = 0;
    const hit = (t) => {
      const n = i++;
      const track = t.kind === "track" || t.kind === "episode";
      return `
          <div class="sp-hit-row">
            <button type="button" class="sp-hit" data-hit="${n}">
              <span class="sp-hit-cover${t.kind === "artist" ? " is-round" : ""}">${t.thumb ? `<img src="${esc(t.thumb)}" alt="">` : ic("music")}</span>
              <span class="sp-hit-text"><b>${esc(t.name)}</b><small>${esc(track ? t.artists : t.sub || "")}</small></span>
              ${track ? `<span class="sp-hit-time">${fmt(t.durationMs)}</span>` : ""}
            </button>
            ${track ? `<button type="button" class="o-link sp-hit-q" data-queue="${n}">A la cola</button>` : ""}
          </div>`;
    };
    out.innerHTML = groups.length
      ? groups.map(([title, list]) => `<h2>${title}</h2>${list.map(hit).join("")}`).join("")
      : `<p class="o-gris">No hay nada con «${esc(text)}».</p>`;
    out.scrollTop = 0;
  }

  // Pone lo que sea: canción (con la radio detrás) o álbum, artista,
  // playlist o podcast entero.
  const playUri = (t) => (t.kind === "track" || t.kind === "episode" ? run("playTrack", t.uri) : run("playContext", t.uri));

  async function playHit(i) {
    const t = searchHits[i];
    if (t) await playUri(t);
  }

  async function queueHit(i, btn) {
    const t = searchHits[i];
    if (!t) return;
    btn.disabled = true;
    const res = await sp("addToQueue", t.uri);
    if (!res.ok) {
      btn.disabled = false;
      return showError(res);
    }
    btn.textContent = "En la cola";
  }

  view.addEventListener("input", (e) => {
    if (!e.target.matches(".sp-search-in")) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 300);
  });
  view.addEventListener("keydown", (e) => {
    if (!e.target.matches(".sp-search-in") || e.key !== "Enter") return;
    clearTimeout(searchTimer);
    if (searchHits.length) playHit(Math.max(0, searchHits.findIndex((t) => t.kind === "track")));
    else runSearch();
  });
  document.addEventListener("keydown", (e) => {
    if (!open || e.ctrlKey || e.altKey || e.metaKey || Swal.isVisible()) return;
    if (e.key === "Escape") {
      if (devicesOpen) {
        devicesOpen = false;
        render();
      } else if (panel === "buscar") ponPanel("buscar");
      else if (!document.fullscreenElement && performance.now() - fsExitAt > 400) setOpen(false);
      return;
    }
    if (e.target.closest?.("input")) return;
    if (panel === "cola" && mode === "player" && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      return giraCola(e.key === "ArrowDown" ? 1 : -1);
    }
    if (e.key === " " && e.target.closest?.("button")) return;
    if (e.key === "f" || e.key === "F") toggleFullscreen();
    else if ((e.key === "l" || e.key === "L") && mode === "player") ponPanel("letra");
    else if ((e.key === "q" || e.key === "Q") && mode === "player") ponPanel("cola");
    else if (e.key === " " && state) {
      e.preventDefault();
      q('[data-act="toggle"]')?.click();
    }
  });
  window.addEventListener("resize", () => {
    if (open && lyrics?.kind === "synced") {
      lyricIdx = -2;
      syncLyrics(position(), true);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return schedule();
    if (connected && allowed) schedule(0);
    healCd();
  });
  // Detrás de otras ventanas puede no contar como oculta: al volver, se
  // pregunta ya si hace rato de la última consulta.
  window.addEventListener("focus", () => {
    if (connected && allowed && performance.now() - fetchedAt > 3000) schedule(0);
    healCd();
  });

  // Girar la cola con la rueda del ratón
  let acumulado = 0;
  let ultimaRueda = 0;
  view.addEventListener(
    "wheel",
    (e) => {
      if (!e.target.closest(".sp-cola")) return;
      const ahora = performance.now();
      if (ahora - ultimaRueda > 400) acumulado = 0;
      ultimaRueda = ahora;
      acumulado += e.deltaY;
      if (Math.abs(acumulado) < 60) return;
      giraCola(Math.sign(acumulado));
      acumulado = 0;
    },
    { passive: true }
  );

  // Si se mueve la letra a mano, se deja de seguir un rato.
  view.addEventListener(
    "wheel",
    (e) => {
      if (!e.target.closest(".sp-lyrics")) return;
      cancelAnimationFrame(glideRaf);
      manualScrollUntil = Date.now() + 4000;
    },
    { passive: true }
  );

  // Cerrar la lista de dispositivos al pulsar fuera de ella.
  view.addEventListener("pointerdown", (e) => {
    if (devicesOpen && !e.target.closest(".sp-device")) {
      devicesOpen = false;
      render();
    }
  });

  // Clic largo en el CD 3D: tiembla mientras se mantiene y se rompe (o se
  // recompone si ya estaba roto). El clic rápido sigue cambiando de vista.
  const LONG_PRESS_MS = 550;
  const cancelPress = () => {
    clearTimeout(pressTimer);
    pressTimer = 0;
    cd3d?.setCharging(false);
  };
  view.addEventListener("pointerdown", (e) => {
    longPressed = false;
    if (e.button !== 0 || !cd3d || !e.target.closest(".sp-cd3d")) return;
    cd3d.setCharging(true);
    pressTimer = setTimeout(() => {
      pressTimer = 0;
      longPressed = true;
      cd3d?.setCharging(false);
      cdBroken = !cdBroken;
      cd3d?.setBroken(cdBroken);
    }, LONG_PRESS_MS);
  });
  view.addEventListener("pointerup", cancelPress);
  view.addEventListener("pointercancel", cancelPress);
  view.addEventListener("pointerleave", cancelPress);

  // ------------------------------------------------------------ Acciones
  view.addEventListener("click", async (e) => {
    if (e.target.closest(".sps")) return; // el asistente lleva sus propios botones
    if (e.target.closest(".sp-cover")) {
      if (longPressed) longPressed = false; // el clic largo no cambia de vista
      else cycleCover();
      return;
    }
    const line = e.target.closest(".sp-line[data-t]");
    if (line && state?.item) {
      const ms = Math.max(0, Number(line.dataset.t) - 100);
      state.progressMs = ms;
      fetchedAt = performance.now();
      manualScrollUntil = 0;
      tick();
      await run("seek", ms);
      return;
    }
    const add = e.target.closest("[data-queue]");
    if (add) return queueHit(Number(add.dataset.queue), add);
    const hit = e.target.closest("[data-hit]");
    if (hit) return playHit(Number(hit.dataset.hit));
    const el = e.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const act = el.dataset.act;

    if (act === "lyrics") {
      ponPanel("letra");
    } else if (act === "queue") {
      ponPanel("cola");
    } else if (act === "search") {
      ponPanel("buscar");
    } else if (act === "clear") {
      vaciaBuscar();
    } else if (act === "fullscreen") {
      toggleFullscreen();
    } else if (act === "disconnect") {
      await sp("disconnect");
      connected = false;
      state = null;
      devices = null;
      render();
      schedule();
    } else if (act === "reconnect") {
      el.disabled = true;
      const res = await sp("connect");
      el.disabled = false;
      if (!res.ok) return showError(res);
      needsScope = false;
      await refreshConfig();
      poll();
    } else if (act === "refresh") {
      devices = null;
      render();
      loadDevices();
      poll();
    } else if (act === "open") {
      if (state?.item?.url) window.electronAPI.openExternal(state.item.url);
    } else if (act === "toggle") {
      if (!state) return;
      const playing = state.isPlaying;
      state.progressMs = position();
      fetchedAt = performance.now();
      state.isPlaying = !playing;
      render();
      await run(playing ? "pause" : "play");
    } else if (act === "previous" || act === "next") {
      await run(act);
    } else if (act === "shuffle") {
      state.shuffle = !state.shuffle;
      render();
      await run("shuffle", state.shuffle);
    } else if (act === "repeat") {
      state.repeat = { off: "context", context: "track", track: "off" }[state.repeat] || "off";
      render();
      await run("repeat", state.repeat);
    } else if (act === "mute") {
      const vol = q(".sp-vol");
      const now = Number(vol.value);
      const target = now === 0 ? lastVolume || 50 : 0;
      if (now > 0) lastVolume = now;
      vol.value = String(target);
      setFill(vol);
      paintVolume(target);
      setVolume(target);
    } else if (act === "devices") {
      devicesOpen = !devicesOpen;
      if (devicesOpen) devices = null;
      render();
      if (devicesOpen) loadDevices();
    } else if (act === "transfer") {
      const id = el.dataset.id;
      devicesOpen = false;
      if (state?.device?.id === id) return render();
      if (state?.device) {
        const d = devices?.find((x) => x.id === id);
        if (d) state.device = { ...d, active: true };
      }
      render();
      // Si no sonaba nada, se empieza a reproducir en ese dispositivo.
      await run("transfer", id, state ? state.isPlaying : true);
      setTimeout(() => schedule(0), 1200);
    }
  });

  // Posición: se mueve la barra a mano y se manda al soltar.
  view.addEventListener("input", (e) => {
    if (e.target.classList.contains("sp-progress")) {
      seeking = true;
      setFill(e.target);
      q(".sp-pos").textContent = fmt(Number(e.target.value));
    } else if (e.target.classList.contains("sp-vol")) {
      const v = Number(e.target.value);
      setFill(e.target);
      paintVolume(v);
      setVolume(v);
    }
  });

  view.addEventListener("change", async (e) => {
    if (!e.target.classList.contains("sp-progress")) return;
    const ms = Number(e.target.value);
    if (state) {
      state.progressMs = ms;
      fetchedAt = performance.now();
    }
    seeking = false;
    manualScrollUntil = 0;
    lyricIdx = -2;
    await run("seek", ms);
  });

  // Volumen: se manda como mucho cada 250 ms mientras se arrastra.
  function setVolume(v) {
    volumeHoldUntil = Date.now() + 2500;
    if (state?.device) state.device.volume = v;
    if (v > 0) lastVolume = v;
    clearTimeout(volumeTimer);
    volumeTimer = setTimeout(async () => {
      const res = await sp("volume", v);
      if (!res.ok) showError(res);
    }, 250);
  }

  // ------------------------------------------------------------ Configuración
  // Lee de main si hay Client ID y sesión, y deja todo como corresponda.
  async function refreshConfig() {
    const res = await sp("config");
    config = res.ok ? res : {};
    const was = connected;
    connected = !!config.connected;
    allowed = true;
    if (!connected) {
      clearTimeout(pollTimer);
      state = null;
      devices = null;
    }
    render();
    if (connected && !was) poll();
    return config;
  }

  // Para Ajustes › Spotify.
  window.SpotifyUI = {
    config: () => refreshConfig(),
    // Para los atajos de teclado: reproducir/pausar, siguiente y anterior,
    // aunque la pantalla de Spotify esté cerrada.
    control: async (act) => {
      if (!connected) return showNotification("Conecta Spotify en Ajustes para usar este atajo.", "error");
      if (act === "toggle") {
        if (!state) await poll();
        if (!state) return;
        const playing = state.isPlaying;
        state.progressMs = position();
        fetchedAt = performance.now();
        state.isPlaying = !playing;
        render();
        await run(playing ? "pause" : "play");
      } else if (act === "next" || act === "previous") await run(act);
    },
    // Abre la pantalla de Spotify. Sin conectar (o con `setup`), el asistente
    // en ese paso.
    open: (step = 0, { setup: force = false } = {}) => {
      setupStep = step;
      forceSetup = force;
      if (open && (!connected || force)) {
        mode = "";
        render();
      } else setOpen(true);
    },
    alVer,
    // Las páginas del asistente, para la rueda (core.js la pide al pintar)
    rueda: () => (open && mode === "setup" ? setup?.rueda() : null),
    // Para Estadísticas: tu top (null si no hay Spotify conectado) y ponerlo
    connected: () => allowed && connected,
    top: async (range) => (connected ? sp("top", range) : null),
    play: (t) => playUri(t),
    // Para social.js: lo que suena (null si no suena nada o no se comparte)
    nowListening: () => nowListening(),
    shareShown: () => shareOn,
    setShare: (on) => {
      shareOn = !!on;
      try {
        localStorage.setItem("spShare", shareOn ? "1" : "0");
      } catch {}
      notifyListening();
    },
    fondoShown: () => fondoOn,
    showFondo: (on) => {
      fondoOn = !!on;
      try {
        localStorage.setItem("spFondo", fondoOn ? "1" : "0");
      } catch {}
      pintaFondo();
    },
    refresh: () => refreshConfig(),
    buttonShown: () => showBtn,
    showButton: (on) => {
      showBtn = !!on;
      try {
        localStorage.setItem("spBtn", showBtn ? "1" : "0");
      } catch {}
      renderButton();
    },
  };

  window.Rueda.registra("spotify", window.SpotifyUI.rueda);
  refreshConfig();
  // Al entrar o salir de la cuenta puede cambiar el Client ID (el del dueño
  // lo da la API).
  let lastUserId;
  window.electronAPI.onCloudStatus?.((s) => {
    const id = s?.user?.id ?? null;
    if (id === lastUserId) return;
    lastUserId = id;
    refreshConfig();
  });
})();
