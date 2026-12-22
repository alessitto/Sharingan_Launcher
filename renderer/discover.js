// Descubrir: catálogo de IGDB, búsqueda, filtros, índice A-Z y Jarvis.
// (Antes en el <script> de index.html; los scripts de la ventana comparten
// el ámbito global, así que el orden de carga importa: ver index.html.)

// ===============================
// Descubrir (populares / búsqueda / filtros) — IGDB
// ===============================
let lastSearchTimeout = null;

// La rueda: los géneros; en orden A-Z o Z-A, las letras.
const discoverPorLetras = () =>
  ["az", "za"].includes(document.getElementById("sortFilter").value) && !document.getElementById("searchInput").value.trim() && !jarvisMode;

window.addEventListener("DOMContentLoaded", () =>
  window.Rueda.registra("popular", () => {
    const sel = document.getElementById("genreFilter");
    if (discoverPorLetras()) {
      return {
        items: INDEX_BUCKETS.map((b) => ({ id: b, label: b })),
        on: discoverActiveLetter || (document.getElementById("sortFilter").value === "za" ? "Z" : "#"),
        paso: 5.1,
        clase: "is-letras",
        repite: true,
        onPick: jumpToDiscoverLetter,
      };
    }
    return {
      items: [...sel.options].map((o, i) => ({ id: o.value, label: i ? o.textContent : "Todos" })),
      on: sel.value,
      paso: 6.6,
      onPick(id) {
        sel.value = id;
        loadDiscoverGames();
      },
    };
  })
);

function onSearchInput() {
  const q = document.getElementById("searchInput").value.trim();
  // Easter egg: "Dartacan"
  const normalized = q.toLowerCase();
  if (normalized === "dartacan") {
    if (!dartacanPlayed) {
      dartacanPlayed = true;

      const audio = document.getElementById("easter-audio");
      if (audio) {
        audio.currentTime = 0;
        audio.play().catch((err) => {
          console.warn(
            "No se pudo reproducir el easter egg (autoplay/política):",
            err
          );
        });
      }
    }
  } else {
    dartacanPlayed = false;
  }
  clearTimeout(lastSearchTimeout);
  lastSearchTimeout = setTimeout(() => {
    loadDiscoverGames();
    renderOwnedMatches(document.getElementById("searchInput").value);
  }, 350);
}

// Los géneros de IGDB vienen en inglés. El orden es el de la rueda.
const GENEROS = {
  "Role-playing (RPG)": "Rol",
  Adventure: "Aventura",
  Shooter: "Shooter",
  Platform: "Plataformas",
  Strategy: "Estrategia",
  Indie: "Indie",
  "Hack and slash/Beat 'em up": "Hack and slash",
  Fighting: "Lucha",
  Racing: "Carreras",
  Sport: "Deportes",
  Simulator: "Simulación",
  Puzzle: "Puzles",
  Arcade: "Arcade",
  "Visual Novel": "Novela visual",
  "Point-and-click": "Point and click",
  "Turn-based strategy (TBS)": "Por turnos",
  "Real Time Strategy (RTS)": "En tiempo real",
  Tactical: "Táctica",
  MOBA: "MOBA",
  "Card & Board Game": "Cartas y tablero",
  Music: "Música",
  "Quiz/Trivia": "Preguntas",
  Pinball: "Pinball",
};
const generoEs = (n) => GENEROS[n] || n || "";

// Carga la lista de géneros de IGDB una vez: para la rueda y para el
// desplegable (que solo se ve en orden A-Z, cuando la rueda son las letras).
async function loadGenreOptions() {
  try {
    const genres = await window.electronAPI.getGenres();
    const select = document.getElementById("genreFilter");
    if (!select || !Array.isArray(genres)) return;
    const orden = Object.keys(GENEROS);
    const puesto = (g) => (orden.indexOf(g.name) + 1 || 99);
    for (const g of genres.slice().sort((a, b) => puesto(a) - puesto(b))) {
      if (!g.name) continue;
      const opt = document.createElement("option");
      opt.value = g.id;
      opt.textContent = generoEs(g.name);
      select.appendChild(opt);
    }
    if (getActiveSectionId() === "popular") window.Rueda?.pinta();
  } catch (err) {
    console.error("No se pudieron cargar los géneros", err);
  }
}

// Punto único: con texto de búsqueda o sin él, con o sin filtros — todo
// pasa por aquí. Antes había dos funciones casi iguales (populares y
// búsqueda) que no compartían ni el filtro de género ni el de orden.
//
// Paginación: sin búsqueda de texto, main.js pagina de verdad contra
// IGDB (offset), así que aquí solo se pide la siguiente página. Con
// búsqueda, main.js trae de una vez el pool completo (hasta 500, el
// máximo de IGDB) ya ordenado, y aquí se pagina en local sobre ese
// array sin volver a llamar a la API - así ya no hay tope de 60.
let DISCOVER_PAGE_SIZE = 60;
let discoverOffset = 0;
let discoverHasMore = false;
let discoverSearchPool = null;
let discoverSearchShown = 0;
// Letra activa del índice (solo aplica navegando, sin texto de
// búsqueda) - "Cargar más" la mantiene para seguir paginando DENTRO
// de esa letra en vez de volver al listado general.
let discoverActiveLetter = null;
// Cada petición lleva un número: si llega tarde la respuesta de una
// búsqueda anterior (escribiendo rápido), se descarta en vez de pisar
// la buena.
let discoverSeq = 0;

// Mientras llega la primera página: tarjetas fantasma con la misma
// forma que las de verdad.
function showDiscoverSkeleton() {
  const grid = document.getElementById("gamesList");
  if (!grid) return;
  const cols = currentGridColumns();
  grid.innerHTML = Array.from({ length: cols * 2 }, () => `
    <div class="game-card is-skeleton" aria-hidden="true">
      <div class="card-cover"><span class="sk-cover"></span></div>
      <div class="card-info"><span class="sk-line"></span><span class="sk-line is-short"></span></div>
    </div>`).join("");
  updateLoadMoreButton(false);
}

async function loadDiscoverGames() {
  // Buscar, cambiar filtros o volver al catálogo sale del modo Jarvis.
  if (jarvisMode) setJarvisUi(false);
  const seq = ++discoverSeq;
  discoverOffset = 0;
  discoverSearchPool = null;
  discoverSearchShown = 0;
  discoverActiveLetter = null;
  gamesTemp = [];
  currentSearchGames = [];

  const query = document.getElementById("searchInput")?.value.trim() || "";
  const genreId = document.getElementById("genreFilter")?.value || null;
  const sort = document.getElementById("sortFilter")?.value || "popular";

  // Con las letras en la rueda, el género se elige en el desplegable; las
  // dos piezas de arriba solo salen sin buscar.
  const ds = document.querySelector("#popular .ds");
  ds.classList.toggle("is-letras", discoverPorLetras());
  ds.classList.toggle("is-buscando", !!query);
  if (getActiveSectionId() === "popular") window.Rueda?.pinta();

  showDiscoverSkeleton();
  const res = await window.electronAPI
    .discoverGames({ query, genreId, sort, offset: 0, pageSize: DISCOVER_PAGE_SIZE })
    .catch(() => null);
  if (seq !== discoverSeq) return;
  await applyDiscoverPage(res, true, seq);
  updateGamepadFocus(true);
}

let discoverLoadingMore = false;
async function loadMoreDiscoverGames() {
  if (discoverSearchPool) {
    const next = discoverSearchPool.slice(
      discoverSearchShown,
      discoverSearchShown + DISCOVER_PAGE_SIZE
    );
    discoverSearchShown += next.length;
    appendDiscoverGames(next);
    updateLoadMoreButton(discoverSearchShown < discoverSearchPool.length);
    return;
  }
  if (discoverLoadingMore) return;

  const seq = discoverSeq;
  const genreId = document.getElementById("genreFilter")?.value || null;
  const sort = document.getElementById("sortFilter")?.value || "popular";
  const btn = document.getElementById("loadMoreBtn");
  discoverLoadingMore = true;
  btn?.classList.add("is-loading");
  try {
    const res = await window.electronAPI.discoverGames({
      query: "",
      genreId,
      sort,
      offset: discoverOffset + DISCOVER_PAGE_SIZE,
      letterPrefix: discoverActiveLetter,
      pageSize: DISCOVER_PAGE_SIZE,
    });
    if (seq !== discoverSeq) return;
    discoverOffset += DISCOVER_PAGE_SIZE;
    await applyDiscoverPage(res, false, seq);
  } catch (err) {
    console.error(err);
    showNotification("No se han podido cargar más juegos.", "error");
  } finally {
    discoverLoadingMore = false;
    btn?.classList.remove("is-loading");
  }
}

// ===============================
// Jarvis: recomendaciones con IA
// ===============================
// Aquí no hay orden ni filtros: el orden es el que da la IA (de más a
// menos recomendable). Nunca salen juegos que ya tengas.
let jarvisMode = false;
let jarvisBusy = false;
const jarvisShown = []; // ya recomendados en esta sesión (para "Otra tanda")

function setJarvisUi(on) {
  jarvisMode = on;
  document.getElementById("popular")?.classList.toggle("is-jarvis", on);
  for (const id of ["sortFilter", "genreFilter"]) {
    const el = document.getElementById(id);
    if (el) el.disabled = on;
  }
  const bar = document.getElementById("jarvisBar");
  if (bar) bar.hidden = !on;
  if (on) updateLoadMoreButton(false);
}

async function openJarvis(more = false) {
  if (jarvisBusy || isGuest()) return;
  jarvisBusy = true;
  const search = document.getElementById("searchInput");
  if (search) search.value = "";
  setJarvisUi(true);
  const btn = document.getElementById("jarvisBtn");
  const moreBtn = document.getElementById("jarvisMoreBtn");
  btn?.classList.add("is-loading");
  if (moreBtn) moreBtn.disabled = true;
  document.getElementById("jarvisBarText").textContent = "";
  document.getElementById("gamesList").innerHTML = `
    <div class="jarvis-loading">
      <span class="ojo-gira">${window.Rueda.ojoSvg()}</span>
      <p><b>Jarvis está mirando tu biblioteca</b>Puede tardar un poco.</p>
    </div>`;

  try {
    const res = await window.electronAPI.aiRecommend({ exclude: more ? jarvisShown : [] });
    if (!jarvisMode) return; // el usuario se ha ido mientras pensaba
    if (!res?.ok) {
      showNotification(res?.error || "Jarvis no ha podido recomendarte nada.", "error");
      setJarvisUi(false);
      loadDiscoverGames();
      return;
    }
    await libraryReady;
    const items = notOwned(res.items || []);
    jarvisShown.push(...items.map((g) => g.name));
    window.Achievements?.track("jarvis");
    gamesTemp = [];
    currentSearchGames = items.slice();
    displayGames("gamesList", items, "add");
    // El porqué de cada recomendación, bajo el título.
    const cards = document.querySelectorAll("#gamesList > .game-card");
    items.forEach((g, i) => {
      const card = cards[i];
      if (!card || !g.jarvisReason) return;
      const p = document.createElement("p");
      p.className = "jarvis-reason";
      p.textContent = g.jarvisReason;
      card.querySelector(".card-info")?.append(p);
    });
    document.getElementById("jarvisBarText").textContent = items.length
      ? `Según tus ${allLibraryCount()} juegos`
      : "Nada nuevo. Prueba otra tanda.";
    updateGamepadFocus(true);
  } finally {
    jarvisBusy = false;
    btn?.classList.remove("is-loading");
    if (moreBtn) moreBtn.disabled = false;
  }
}

function exitJarvis() {
  if (!jarvisMode) return;
  setJarvisUi(false);
  loadDiscoverGames();
}

// Lo que ya tienes (biblioteca o pasados) no sale en Descubrir.
const notOwned = (items) => items.filter((g) => !isOwnedGame(g));

async function applyDiscoverPage(res, replace, seq = discoverSeq) {
  await libraryReady;
  if (seq !== discoverSeq) return;
  const items = notOwned((res && res.items) || []);

  if (res && res.fullPool) {
    discoverSearchPool = items;
    discoverSearchShown = Math.min(DISCOVER_PAGE_SIZE, items.length);
    const firstPage = items.slice(0, discoverSearchShown);
    gamesTemp = [];
    currentSearchGames = firstPage.slice();
    displayGames("gamesList", firstPage, "add");
    updateLoadMoreButton(discoverSearchShown < items.length);
    if (!items.length) renderDiscoverEmpty(!!res.failed);
    return;
  }

  discoverHasMore = !!(res && res.hasMore);
  if (replace) {
    gamesTemp = [];
    currentSearchGames = items.slice();
    displayGames("gamesList", items, "add");
    if (!items.length) renderDiscoverEmpty(!res || !!res.failed);
  } else {
    appendDiscoverGames(items);
  }
  updateLoadMoreButton(discoverHasMore);
}

// Sin resultados (o sin conexión): en vez de una rejilla vacía, se
// dice qué pasa y cómo salir de ahí.
function renderDiscoverEmpty(failed = false) {
  const grid = document.getElementById("gamesList");
  if (!grid) return;
  const query = document.getElementById("searchInput")?.value.trim() || "";
  const filtered = !!document.getElementById("genreFilter")?.value || document.getElementById("sortFilter")?.value === "upcoming";
  const title = failed
    ? "No se ha podido cargar el catálogo"
    : query
      ? `Nada para «${query}»`
      : "No hay juegos con estos filtros";
  const text = failed
    ? "Revisa tu conexión."
    : query
      ? "Prueba con otro nombre o en inglés."
      : "";
  grid.innerHTML = `
    <div class="empty-state">
      <span class="empty-icon">${icon(failed ? "alert" : "searchX")}</span>
      <p class="empty-title">${escapeHtml(title)}</p>
      ${text ? `<p class="empty-text">${escapeHtml(text)}</p>` : ""}
      <button class="primary" data-empty-act>${failed ? "Reintentar" : query || filtered ? "Ver todo el catálogo" : "Recargar"}</button>
    </div>`;
  grid.querySelector("[data-empty-act]").onclick = () => {
    if (!failed) {
      document.getElementById("searchInput").value = "";
      document.getElementById("genreFilter").value = "";
      if (document.getElementById("sortFilter").value === "upcoming") document.getElementById("sortFilter").value = "popular";
    }
    loadDiscoverGames();
  };
}

function appendDiscoverGames(items) {
  const container = document.getElementById("gamesList");
  if (!container) return;
  items = notOwned(items);
  currentSearchGames.push(...items);
  items.forEach((game) => container.appendChild(buildDiscoverCard(game)));
}

function updateLoadMoreButton(show) {
  const btn = document.getElementById("loadMoreBtn");
  if (btn) btn.style.display = show ? "" : "none";
}
