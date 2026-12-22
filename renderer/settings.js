// Versiones, aviso de actualización y Ajustes.
// (Antes en el <script> de index.html; los scripts de la ventana comparten
// el ámbito global, así que el orden de carga importa: ver index.html.)

// ===============================
// Historial de versiones
// ===============================
// Versión instalada (se enseña en Ajustes > Versión).
window.appVersion = "";
async function loadAppVersion() {
  try {
    const version = await window.electronAPI.getAppVersion();
    if (version) window.appVersion = version;
  } catch (err) {
    console.error("No se pudo leer la versión de la app", err);
  }
}

// ===============================
// Aviso de actualización (esquina inferior derecha)
// ===============================
// main.js busca versiones nuevas en segundo plano y solo avisa aquí
// cuando hay una. Con "Más tarde" el aviso se oculta hasta la próxima
// versión distinta.
let updateDismissedVersion = null;

function renderUpdateToast(state) {
  const el = document.getElementById("updateToast");
  if (!el || !state) return;
  const { status, version, percent = 0 } = state;
  const hidden =
    status === "idle" || (status === "available" && updateDismissedVersion === version);
  if (hidden) {
    el.classList.remove("show");
    return;
  }

  const v = version ? `v${escapeHtml(version)}` : "";
  const views = {
    available: {
      icon: "download",
      title: "Nueva versión disponible",
      text: `La ${v} ya está disponible. La app se reiniciará.`,
      actions: `
        <button type="button" class="sl-btn sl-btn-ghost" data-act="later">Más tarde</button>
        <button type="button" class="sl-btn sl-btn-primary" data-act="install">Actualizar</button>`,
    },
    downloading: {
      icon: "download",
      title: `Descargando ${v}`,
      text: `<span class="upd-bar"><span style="width:${percent}%"></span></span><span class="upd-pct">${percent}%</span>`,
    },
    installing: {
      icon: "sparkles",
      title: "Instalando actualización",
      text: "La app se reiniciará.",
    },
    error: {
      icon: "alert",
      title: "No se pudo actualizar",
      text: "Revisa tu conexión.",
      actions: `
        <button type="button" class="sl-btn sl-btn-ghost" data-act="later">Cerrar</button>
        <button type="button" class="sl-btn sl-btn-primary" data-act="install">Reintentar</button>`,
    },
  };
  const view = views[status];
  if (!view) return;

  el.className = `update-toast is-${status} show`;
  el.innerHTML = `
    <span class="upd-icon">${icon(view.icon)}</span>
    <div class="upd-body">
      <p class="upd-title">${view.title}</p>
      <div class="upd-text">${view.text}</div>
      ${status === "available" ? `<button type="button" class="upd-link" data-act="notes">Ver novedades</button>` : ""}
      ${view.actions ? `<div class="upd-actions">${view.actions}</div>` : ""}
    </div>`;

  el.querySelectorAll("[data-act]").forEach((btn) => {
    btn.onclick = () => {
      const act = btn.dataset.act;
      if (act === "install") window.electronAPI.installUpdate();
      if (act === "notes") openSettings("updates");
      if (act === "later") {
        updateDismissedVersion = version;
        el.classList.remove("show");
      }
    };
  });
}

function setupUpdateToast() {
  if (!window.electronAPI.onUpdateState) return;
  window.electronAPI.onUpdateState(renderUpdateToast);
  window.electronAPI.getUpdateState().then(renderUpdateToast).catch(() => {});
}

// Notas de una release (Markdown sencillo de GitHub): viñetas con
// sublistas por sangría, **negrita** y `código`. Los títulos (#) se
// saltan porque cada release ya lleva su nombre.
function changelogHtml(body) {
  const inline = (t) =>
    escapeHtml(t)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  let html = "";
  let open = false;
  for (const raw of body.replace(/\r/g, "").split("\n")) {
    if (!raw.trim() || /^\s*#+\s/.test(raw)) continue;
    const nested = /^\s{2,}[-*]\s/.test(raw) && open;
    const text = inline(raw.trim().replace(/^[-*]\s*/, ""));
    if (nested) {
      html = html.replace(/(<\/ul>)?<\/li>$/, (m, sub) => (sub ? "" : "<ul>")) + `<li>${text}</li></ul></li>`;
    } else {
      html += `<li>${text}</li>`;
      open = true;
    }
  }
  return html;
}

// El historial, debajo de la versión en Ajustes › Versión
async function pintaHistorial(box) {
  const version = window.appVersion;
  const releases = (await window.electronAPI.getChangelog().catch(() => null)) || [];
  if (!box.isConnected) return;
  if (!releases.length) {
    box.innerHTML = `<p class="o-gris">No se ha podido cargar el historial.</p>`;
    return;
  }
  box.innerHTML = releases
    .map((r) => {
      const date = r.publishedAt ? new Date(r.publishedAt).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "";
      const instalada = version && String(r.tag || "").replace(/^v/, "") === version;
      const lines = changelogHtml(r.body || "");
      return `<article><h2>${escapeHtml(r.name)}<small>${date}${instalada ? ". Es la que tienes" : ""}</small></h2>${lines ? `<ul>${lines}</ul>` : ""}</article>`;
    })
    .join("");
}

// ===============================
// Ajustes de usuario
// ===============================
// Tema activo: color (paleta de dos colores) + estilo. Todo lo
// calcula themes.js; aquí solo se guarda y se pinta el selector.
let themeState = { palette: "itachi", effect: "default", tint: "clear" };
// Windows con los efectos de transparencia quitados: Liquid Glass va
// siempre en Tintado y sin refracción (lo dice main, system:transparency).
let reduceTransparency = false;

function setReduceTransparency(reduced) {
  reduced = !!reduced;
  document.documentElement.setAttribute("data-reduce-transparency", reduced ? "1" : "0");
  if (reduced === reduceTransparency) return;
  reduceTransparency = reduced;
  applyTheme({ theme: themeState.palette, themeEffect: themeState.effect });
  if (enAjustes("theme")) pintaAjustes();
}
window.electronAPI.systemTransparency?.().then((r) => setReduceTransparency(r?.reduced)).catch(() => {});
window.electronAPI.onSystemTransparency?.((r) => setReduceTransparency(r?.reduced));

async function loadAppSettings() {
  try {
    const settings = (await window.electronAPI.getSettings()) || {};
    if (settings.gamesPerPage) DISCOVER_PAGE_SIZE = settings.gamesPerPage;
    applyGridColumns(settings.gridColumns);
    applyTheme(settings);
    setAynThorEnabled(settings.hasAynThor);
    document.body.dataset.ficha = settings.gamePage === "mitades" ? "mitades" : "pestanas";
  } catch (err) {
    console.error("No se pudieron cargar los ajustes", err);
  }
}

function applyGridColumns(value) {
  if (!value) return;
  document.documentElement.style.setProperty("--grid-cols", value);
  // Los bloques de saga calculan su ancho en columnas al pintarse.
  if (document.querySelector(".saga-group")) {
    applyLibraryFilter();
  }
}

function applyTheme(settings) {
  const s = settings || {};
  if (s.glassTint !== undefined) themeState.tint = s.glassTint === "tinted" ? "tinted" : "clear";
  const tint = themeState.tint;
  themeState = { ...window.SLThemes.apply({ ...s, glassTint: reduceTransparency ? "tinted" : tint }), tint };
  window.Achievements?.trackTheme(themeState.palette);
  window.Achievements?.trackTheme(`fx:${themeState.effect}`);
  refreshNoCovers();
}

// Al elegir otro color o estilo, la ventana entera hace un fundido
// del tema viejo al nuevo en vez de cambiar de golpe.
function smoothTheme(settings) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduced) return applyTheme(settings);
  document.startViewTransition(() => applyTheme(settings));
}

// Liquid Glass: transparente o tintado
function glassTintHtml() {
  const sel = reduceTransparency ? "tinted" : themeState.tint;
  const opt = (id, name) => `<button type="button" role="radio" aria-checked="${sel === id}" class="${sel === id ? "is-on" : ""}" data-tint="${id}" ${reduceTransparency ? "disabled" : ""}>${name}</button>`;
  return ajFila(
    "Cristal",
    reduceTransparency ? "Windows tiene quitados los efectos de transparencia, así que va tintado." : "Tintado es más opaco y se lee mejor.",
    `<div class="o-tabs" role="radiogroup" aria-label="Cristal">${opt("clear", "Transparente")}${opt("tinted", "Tintado")}</div>`
  );
}

// Un color: su fondo con el ojo en su acento. Si el acento es más oscuro que
// el fondo (Groudon), las aspas van del color del fondo.
function themeSwatchHtml(p, selected) {
  const negro = window.SLThemes.isDark(p.accent) && !window.SLThemes.isDark(p.bg) ? p.bg : "#080808";
  return `<button type="button" role="radio" aria-checked="${selected}" class="${selected ? "is-on" : ""}" data-theme-id="${p.id}"><span style="background:${p.bg};--red-500:${p.accent};--negro:${negro}">${window.Rueda.ojoSvg()}</span>${p.name}</button>`;
}

// Fila de Ajustes: título y explicación a la izquierda, el control a la
// derecha. Con etiqueta "label" toda la fila pulsa el interruptor.
function ajFila(titulo, texto, control, etiqueta = "div") {
  return `<${etiqueta} class="aj"><span><b>${titulo}</b>${texto ? `<small>${texto}</small>` : ""}</span><span class="aj-ctl">${control}</span></${etiqueta}>`;
}

// Cada ajuste se aplica y se guarda al momento: no hay Guardar.
async function persistSetting(patch) {
  try {
    return await window.electronAPI.setSettings(patch);
  } catch (err) {
    console.error("No se pudo guardar el ajuste", err);
  }
}

// Ajustes es una pantalla más y sus páginas van en la rueda. Se vuelve a la
// última que se miró.
const SETTINGS_PAGES = [
  { id: "account", name: "Cuenta" },
  { id: "general", name: "General" },
  { id: "stores", name: "Tiendas", account: true },
  { id: "theme", name: "Tema", account: true },
  { id: "discover", name: "Descubrir", account: true },
  { id: "spotify", name: "Spotify", account: true },
  { id: "shortcuts", name: "Atajos", account: true },
  { id: "data", name: "Datos" },
  { id: "updates", name: "Versión" },
];
let settingsPage = "general";
const enAjustes = (pagina) => getActiveSectionId() === "settings" && (!pagina || pagina === settingsPage);

// Lo personal (PokéPark, Comunidad, IA, Spotify, tiendas) solo se ve
// con la sesión iniciada: body.is-guest oculta todo lo .needs-account.
const isGuest = () => document.body.classList.contains("is-guest");
const visibleSettingsPages = () => SETTINGS_PAGES.filter((p) => !p.account || !isGuest());

function applyAccountGate(loggedIn) {
  if (isGuest() === !loggedIn) return;
  document.body.classList.toggle("is-guest", !loggedIn);
  // Ajustes abiertos: se repinta con las páginas que tocan.
  if (enAjustes()) openSettings(visibleSettingsPages().some((p) => p.id === settingsPage) ? settingsPage : "account");
  if (loggedIn) return;
  loadAppSettings(); // el aspecto vuelve al de serie
  if (jarvisMode) exitJarvis();
  const active = document.querySelector(".section.active")?.id;
  if (["pokepark", "community", "spotify"].includes(active)) {
    showSection("home");
  }
}
window.electronAPI.onCloudStatus?.((s) => applyAccountGate(!!s?.user));
// Llegan los ajustes y claves de la cuenta (otro PC o recién entrado).
window.electronAPI.onCloudProfile?.(async () => {
  await loadAppSettings();
  window.SpotifyUI?.refresh?.();
  if (enAjustes()) pintaAjustes();
});
// Al arrancar, la sesión guardada (sin esperar a la API: vale sin conexión).
window.electronAPI.cloud("status").then((s) => applyAccountGate(!!s?.user)).catch(() => {});

const interruptor = (pref, on) => `<input type="checkbox" class="st-switch" data-pref="${pref}" ${on ? "checked" : ""}>`;

// Cómo quedan las dos páginas del juego, en pequeño y con el arte de uno tuyo
const miniFicha = (modo, nombre, elegida) => `
  <button type="button" role="radio" data-ficha="${modo}" class="${elegida ? "is-on" : ""}" aria-checked="${elegida}">
    <span class="mini is-${modo}" aria-hidden="true"><img data-ancho="mini" alt=""><i class="mini-disco">${window.Rueda.ojoSvg()}</i><i class="mini-panel"><i></i><i></i><i></i><i></i></i></span>${nombre}
  </button>`;

const settingsPageHtml = {
  account: () => `<div class="st-account"></div>`,
  shortcuts: () => `<div class="st-shortcuts"></div>`,
  // Ventana y arranque (solo de este PC, no van con la cuenta)
  general: (s) => `
    <h2>Página del juego</h2>
    <div class="st-ficha" role="radiogroup" aria-label="Página del juego">
      ${miniFicha("pestanas", "Pestañas", s.gamePage !== "mitades")}
      ${miniFicha("mitades", "Mitades", s.gamePage === "mitades")}
    </div>
    <div class="aj-lista">
      ${ajFila("Al cerrar, seguir en la bandeja", "La ventana se esconde junto al reloj. Para salir del todo: clic derecho en el icono y Salir.", interruptor("closeToTray", s.closeToTray !== false), "label")}
      ${ajFila("Arrancar con Windows", "Se abre en la bandeja, sin ventana.", interruptor("startWithWindows", s.startWithWindows), "label")}
      ${ajFila("Minimizar al jugar", "La ventana se minimiza al abrir un juego.", interruptor("minimizeOnLaunch", s.minimizeOnLaunch), "label")}
      ${ajFila("Tengo un Ayn Thor", "Marca los juegos que vas a jugar en él y fíltralos en la biblioteca.", interruptor("hasAynThor", s.hasAynThor), "label")}
    </div>`,
  stores: () => `<div class="st-stores"></div>`,
  theme: () => {
    const T = window.SLThemes;
    return `
      <div class="st-colores" id="themeColors" role="radiogroup" aria-label="Color">${T.PALETTES.map((p) => themeSwatchHtml(p, p.id === themeState.palette)).join("")}</div>
      <h2>Estilo</h2>
      <div class="st-estilos" id="themeEffects" role="radiogroup" aria-label="Estilo">${T.EFFECTS.map(
        (e) => `<button type="button" role="radio" aria-checked="${e.id === themeState.effect}" class="${e.id === themeState.effect ? "is-on" : ""}" data-effect-id="${e.id}" title="${escapeHtml(e.desc)}"><i>Aa</i>${e.name}</button>`
      ).join("")}</div>
      <div class="aj-lista st-cristal" ${themeState.effect === "glass" ? "" : "hidden"}>${glassTintHtml()}</div>
      <p class="o-gris">Más colores y estilos llegarán en próximas actualizaciones.</p>`;
  },
  discover: (s) => `
    <div class="aj-lista">
      ${ajFila("Juegos por página", "", `<input id="settingsGamesPerPage" type="range" min="12" max="200" step="1" value="${s.gamesPerPage}" aria-label="Juegos por página"><output>${s.gamesPerPage}</output>`)}
      ${ajFila("Juegos por fila", "También en la biblioteca.", `<input id="settingsGridColumns" type="range" min="3" max="10" step="1" value="${s.gridColumns}" aria-label="Juegos por fila"><output>${s.gridColumns}</output>`)}
    </div>`,
  spotify: () => `<div class="st-spotify"></div>`,
  data: () => `
    <div class="aj-lista">
      <div class="needs-account">${ajFila("Copia de partidas", "Busca tus partidas guardadas y las copia donde digas.", `<button type="button" id="settingsBackupBtn" class="o-link">Hacer copia</button>`)}</div>
      ${ajFila("Borrar todos los datos", "Biblioteca, pasados y sagas. También los de tu cuenta.", `<button type="button" id="settingsWipeBtn" class="o-link">Borrar todo</button>`)}
    </div>`,
  updates: () => `
    <div class="aj-lista">
      ${ajFila(escapeHtml(window.appVersion || ""), `<span id="settingsUpdateText">Es la que tienes instalada.</span>`, `<button type="button" id="settingsUpdateBtn" class="o-link">Buscar actualizaciones</button>`)}
      ${ajFila("Sprites del PokéPark", "Los dibujan aficionados de todo el mundo.", `<button type="button" id="settingsCreditsBtn" class="o-link">Ver quiénes</button>`)}
    </div>
    <div class="st-historial"><p class="o-gris">Cargando el historial…</p></div>`,
};

// Autores de los sprites (completo en assets/pokepark/CREDITOS.md)
function verCreditos() {
  const autores =
    "Tenshi of War, DPertierra, Skyflyer, Hellfire_raptor, Antiant, AshnixsLaw, AyanoCloud, Azrita, BR0DE0, Caruban, Creobnil, DanEx, Diegotoon20, dimbly, ekurepu, Ebaru, EricLostie, Falcon7, Federico97_ez, Fleimer_, Franark122k, Hellfire0raptor, HM100, HyperactiveFlummi, iametrine, Involuntary-Twitch, ItsYugen, jinta, justnyxnow, KingOfThe-X-Roads, kiriaura, Legitimate Username, localghost, lucasomi, MallowOut, mangalos810, MCH4R1Z4RD, N-Kin, NoelleMBrooks, Noobiess, Nolo33, OldSoulja, OmegalingYT, PKMarioG, PomPomKing, Poki Papillon, PumpkinPastel, RetroNC, RadicalCharizard, seleccion, SelenaArmorclaw, SkidMarc25, Snivy101, Sopita_Yorita, SoulWardenInfinity, TheAetherPlayer, TheCynicalPoet, Typhlito, uppababy, Regis, Rod y kayzering";
  openModal({
    title: "Sprites del PokéPark",
    width: 620,
    html: `<div style="text-align:left">
      <p>De Pokémon Showdown y PokeAPI, y del paquete «Animated Pokemon System» de Lucidious89, basado en el de Golisopod User y en EBDX de Luka S.J.</p>
      <p>1ª a 5ª generación: Luka S.J. De 6ª a 9ª: los proyectos de sprites de Smogon (X/Y, Sun/Moon, Sword/Shield y Scarlet/Violet).</p>
      <p>${autores}.</p>
      <p>Pokémon es de Nintendo, Game Freak y The Pokémon Company. Esta app es de fans y gratuita.</p></div>`,
    confirmButtonText: "Cerrar",
  });
}

// Marca la opción pulsada de un grupo
function marcaOpcion(grupo, elegida) {
  grupo.querySelectorAll("[role=radio]").forEach((x) => {
    x.classList.toggle("is-on", x === elegida);
    x.setAttribute("aria-checked", x === elegida);
  });
}

function bindSettingsPage(id, page) {
  if (id === "general") {
    const fichas = page.querySelector(".st-ficha");
    fichas.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ficha]");
      if (!b) return;
      marcaOpcion(fichas, b);
      persistSetting({ gamePage: b.dataset.ficha });
      window.GamePage?.setModo(b.dataset.ficha);
    });
    // El último juego jugado o, si no hay, el primero de la biblioteca
    const juegos = [...libraryGamesCache, ...completedGamesCache];
    const g = [...juegos].sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))[0];
    if (g)
      window.Arte.ancho(g).then((a) =>
        fichas.querySelectorAll("img").forEach((im) => {
          im.src = a.url;
          im.style.objectPosition = `${a.foco}% 50%`;
        })
      );
    page.querySelectorAll("[data-pref]").forEach((el) =>
      el.addEventListener("change", () => {
        window.electronAPI.setSettings({ [el.dataset.pref]: el.checked });
        if (el.dataset.pref === "hasAynThor") setAynThorEnabled(el.checked);
      })
    );
  } else if (id === "shortcuts") {
    window.Shortcuts?.renderSettings(page.querySelector(".st-shortcuts"));
  } else if (id === "account") {
    window.Community?.renderAccount(page.querySelector(".st-account"), () => openSettings("account"));
  } else if (id === "theme") {
    // Lo elegido aquí: el tema tarda un poco en aplicarse y puede haber otro
    // clic antes de que themeState lo sepa.
    const puesto = { theme: themeState.palette, themeEffect: themeState.effect };
    const colorsEl = page.querySelector("#themeColors");
    colorsEl.addEventListener("click", (e) => {
      const sw = e.target.closest("[data-theme-id]");
      if (!sw) return;
      const theme = sw.dataset.themeId;
      marcaOpcion(colorsEl, sw);
      puesto.theme = theme;
      smoothTheme({ ...puesto });
      persistSetting({ theme });
    });
    const effectsEl = page.querySelector("#themeEffects");
    const cristal = page.querySelector(".st-cristal");
    effectsEl.addEventListener("click", (e) => {
      const card = e.target.closest("[data-effect-id]");
      if (!card) return;
      const themeEffect = card.dataset.effectId;
      marcaOpcion(effectsEl, card);
      puesto.themeEffect = themeEffect;
      smoothTheme({ ...puesto });
      persistSetting({ themeEffect });
      cristal.hidden = themeEffect !== "glass";
    });
    cristal.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tint]");
      if (!b || b.disabled) return;
      const glassTint = b.dataset.tint;
      marcaOpcion(cristal, b);
      smoothTheme({ ...puesto, glassTint });
      persistSetting({ glassTint });
    });
  } else if (id === "discover") {
    page.querySelectorAll("input[type=range]").forEach((r) => r.addEventListener("input", () => (r.nextElementSibling.textContent = r.value)));
    const pageInput = page.querySelector("#settingsGamesPerPage");
    pageInput.addEventListener("change", async () => {
      const saved = await persistSetting({ gamesPerPage: Math.round(Number(pageInput.value)) });
      if (saved) DISCOVER_PAGE_SIZE = saved.gamesPerPage;
      loadDiscoverGames();
    });
    const colsInput = page.querySelector("#settingsGridColumns");
    colsInput.addEventListener("input", () => applyGridColumns(colsInput.value));
    colsInput.addEventListener("change", () => persistSetting({ gridColumns: Math.round(Number(colsInput.value)) }));
  } else if (id === "stores") {
    renderStoresSettings(page.querySelector(".st-stores"));
  } else if (id === "spotify") {
    renderSpotifySettings(page.querySelector(".st-spotify"));
  } else if (id === "data") {
    page.querySelector("#settingsBackupBtn").addEventListener("click", () => openBackupModal());
    page.querySelector("#settingsWipeBtn").addEventListener("click", () => wipeAllData());
  } else if (id === "updates") {
    page.querySelector("#settingsCreditsBtn").onclick = verCreditos;
    const updateBtn = page.querySelector("#settingsUpdateBtn");
    const updateText = page.querySelector("#settingsUpdateText");
    pintaHistorial(page.querySelector(".st-historial"));
    updateBtn.addEventListener("click", async () => {
      updateBtn.disabled = true;
      updateText.textContent = "Buscando actualizaciones…";
      // Si había un aviso descartado con "Más tarde", que vuelva a salir.
      updateDismissedVersion = null;
      const res = (await window.electronAPI.checkForUpdates().catch(() => null)) || { status: "error" };
      const messages = {
        available: `Versión nueva disponible (v${res.version}).`,
        downloading: "Ya se está descargando la actualización.",
        installing: "Instalando la actualización, la app se reiniciará.",
        latest: "Ya tienes la última versión.",
        dev: "Las actualizaciones solo funcionan en la app instalada.",
        error: "No se pudo comprobar. Revisa tu conexión.",
      };
      updateText.textContent = messages[res.status] || messages.error;
      updateBtn.disabled = false;
    });
  }
}

// Ajustes › Tiendas: vincular Steam, Epic y GOG. Con una vinculada,
// Importar trae también los juegos de la cuenta que no están instalados.
async function renderStoresSettings(box, msg = "") {
  if (!box) return;
  const st = (await window.electronAPI.stores("status").catch(() => null)) || {};
  const anyLinked = Object.values(st).some((x) => x?.linked);
  box.innerHTML = `
    <div class="aj-lista">
      ${Object.entries(STORE_NAMES)
        .map(([k, name]) => {
          const s = st[k] || {};
          return ajFila(
            name,
            s.linked ? `Vinculada${s.name ? ` como ${escapeHtml(s.name)}` : ""}` : "Sin vincular",
            `<button type="button" class="o-link" data-store="${k}" data-act="${s.linked ? "unlink" : "link"}">${s.linked ? "Desvincular" : "Vincular"}</button>`
          );
        })
        .join("")}
    </div>
    ${
      anyLinked
        ? `<p class="o-gris">Vincular una cuenta no añade nada a tu biblioteca: elige tú qué juegos quieres.</p>
           <div class="o-acc">
             <button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-act="owned">Elegir juegos de mis cuentas</button>
             <button type="button" class="o-link" data-act="import">Importar los instalados</button>
           </div>`
        : ""
    }
    <p class="en-error" role="alert">${escapeHtml(msg)}</p>`;
  box.onclick = async (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b || box.classList.contains("is-busy")) return;
    const { act, store } = b.dataset;
    if (act === "import") return openImportModal();
    if (act === "owned") return openOwnedPicker();
    box.classList.add("is-busy");
    b.disabled = true;
    try {
      if (act === "link") {
        b.textContent = "Esperando…";
        const res = await window.electronAPI.stores("link", store);
        if (res?.ok) showNotification(`${STORE_NAMES[store]} vinculada. No se ha añadido ningún juego: elige tú cuáles.`);
        await renderStoresSettings(box, res?.ok || res?.cancelled ? "" : res?.error || "No se ha podido vincular.");
      } else {
        await window.electronAPI.stores("unlink", store);
        await renderStoresSettings(box);
      }
    } finally {
      box.classList.remove("is-busy");
    }
  };
}

// Ajustes › Spotify: estado, conectar / cambiar de app / desconectar y
// si se ve el botón de la barra. El asistente vive en spotify-setup.js.
async function renderSpotifySettings(box) {
  const S = window.SpotifyUI;
  if (!box || !S) return;
  const c = (await S.config()) || {};
  const id = c.clientId || "";
  const short = id ? `${id.slice(0, 4)}…${id.slice(-4)}` : "";
  const link = (k, t) => `<button type="button" class="o-link" data-sp="${k}">${t}</button>`;
  box.innerHTML = `
    <div class="aj-lista">
      ${ajFila(
        c.connected ? "Conectado" : id ? "Sin conectar" : "Sin configurar",
        id ? `Tu app: ${escapeHtml(short)}${c.source === "account" ? ", guardada en tu cuenta" : ""}` : "Conéctalo en 2 minutos con el asistente.",
        c.connected ? link("player", "Abrir el reproductor") : `<button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-sp="setup">${id ? "Conectar" : "Empezar"}</button>`
      )}
      ${id ? ajFila("Cambiar de app", "Usa otro Client ID.", link("change", "Cambiar Client ID")) : ""}
      ${c.connected ? ajFila("Desconectar", "Tu app se queda guardada.", link("disconnect", "Desconectar")) : ""}
      ${id && c.source === "settings" ? ajFila("Quitar mi app", "Borra el Client ID y la sesión de este PC.", link("forget", "Quitar")) : ""}
      ${ajFila("Spotify en el menú de arriba", "", `<input type="checkbox" class="st-switch" data-sp="button" ${S.buttonShown() ? "checked" : ""}>`, "label")}
      ${ajFila("Portada desenfocada de fondo", "Detrás del disco, la letra y la cola.", `<input type="checkbox" class="st-switch" data-sp="fondo" ${S.fondoShown() ? "checked" : ""}>`, "label")}
      ${ajFila("Enseñar a tus amigos lo que escuchas", "", `<input type="checkbox" class="st-switch" data-sp="share" ${S.shareShown() ? "checked" : ""}>`, "label")}
    </div>`;
  box.onclick = async (e) => {
    const act = e.target.closest("button[data-sp]")?.dataset.sp;
    if (act === "player") S.open();
    else if (act === "setup") S.open(id ? 4 : 1);
    else if (act === "change") S.open(3, { setup: true });
    else if (act === "disconnect" || act === "forget") {
      await window.electronAPI.spotify(act);
      renderSpotifySettings(box);
    }
  };
  box.querySelector('[data-sp="button"]').onchange = (e) => S.showButton(e.target.checked);
  box.querySelector('[data-sp="fondo"]').onchange = (e) => S.showFondo(e.target.checked);
  box.querySelector('[data-sp="share"]').onchange = (e) => S.setShare(e.target.checked);
}

let settingsSeq = 0;
async function pintaAjustes() {
  const seq = ++settingsSeq;
  const settings = (await window.electronAPI.getSettings()) || {};
  if (seq !== settingsSeq || !enAjustes()) return;
  const pages = visibleSettingsPages();
  const def = pages.find((p) => p.id === settingsPage) || pages[0];
  settingsPage = def.id;
  const values = {
    ...settings,
    gamesPerPage: settings.gamesPerPage || DISCOVER_PAGE_SIZE || 60,
    gridColumns: Number(getComputedStyle(document.documentElement).getPropertyValue("--grid-cols")) || settings.gridColumns || 5,
  };
  const root = document.getElementById("stRoot");
  root.innerHTML = `<div class="o-pag o"><header class="o-cab"><h1>${def.name}</h1></header><div class="st st-${def.id}-page">${settingsPageHtml[def.id](values)}</div></div>`;
  bindSettingsPage(def.id, root);
}

function openSettings(page) {
  if (page) settingsPage = page;
  if (enAjustes()) {
    window.Rueda.pinta();
    marcaTuyo();
    pintaAjustes();
  } else showSection("settings");
}

window.Rueda.registra("settings", () => ({
  clase: "is-chica",
  paso: 5.6,
  items: visibleSettingsPages().map((p) => ({ id: p.id, label: p.name })),
  on: visibleSettingsPages().some((p) => p.id === settingsPage) ? settingsPage : "account",
  onPick: (id) => openSettings(id),
}));
