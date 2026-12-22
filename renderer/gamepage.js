// =====================================================================
// Página del juego
// =====================================================================
// La misma página para cualquier juego (de la biblioteca, de pasados o de
// Descubrir); solo cambian los datos. Dos maneras de verla, a elegir en
// Ajustes › General (body[data-ficha]):
//   pestanas   el arte arriba y las secciones en la rueda
//   mitades    el arte a la izquierda y todo lo demás en un panel
// Las secciones:
//   Resumen     descripción, capturas y vídeos, duración, datos y enlaces
//   Logros      los de Steam: tuyos (cuenta vinculada o archivos del PC)
//   Reseñas     la nota media, tu reseña (nota y comentario) y las demás
//   Mods        Nexus Mods y Steam Workshop (se abren en su web / en Steam)
//   Requisitos  mínimos y recomendados contra tu equipo
// Se abre al hacer clic en una tarjeta; Esc, el botón "atrás" del ratón o
// B en el mando vuelven a donde estabas.
//
// Usa de index.html: icon, escapeHtml, coverOf, openModal, confirmDialog,
// showNotification, showSection y las acciones de la biblioteca.
(() => {
  "use strict";

  const root = document.getElementById("gpRoot");
  if (!root) return;
  const esc = (s) => escapeHtml(String(s ?? ""));
  const IMG = (size, id) => `https://images.igdb.com/igdb/image/upload/t_${size}/${id}.jpg`;
  const nf = new Intl.NumberFormat("es-ES");
  const compact = new Intl.NumberFormat("es-ES", { notation: "compact", maximumFractionDigits: 1 });
  const dec = (n, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",");

  const starsHtml = (score, cls = "") =>
    `<span class="gp-stars ${cls}" aria-label="${dec(score)} de 5">${[1, 2, 3, 4, 5]
      .map((n) => `<i class="${score >= n - 0.25 ? "is-on" : score >= n - 0.75 ? "is-half" : ""}">${icon("star")}</i>`)
      .join("")}</span>`;

  // ------------------------------------------------------------ Estado
  let seq = 0;
  let st = null; // juego abierto
  let from = null; // de dónde se vino: { section, nav, scroll }

  const allOwned = () => [...libraryGamesCache, ...completedGamesCache];
  function findGame(id) {
    const sid = String(id);
    const owned = allOwned().find((g) => String(g.id) === sid);
    if (owned) return { game: owned, owned: true, done: completedGamesCache.some((g) => String(g.id) === sid) };
    const other =
      currentSearchGames.find((g) => String(g.id) === sid) || gamesTemp.find((g) => String(g.id) === sid) || (st && String(st.id) === sid ? st.game : null);
    return other ? { game: other, owned: false, done: false } : null;
  }

  const modo = () => (document.body.dataset.ficha === "mitades" ? "mitades" : "pestanas");
  const isActive = () => document.getElementById("game")?.classList.contains("active");
  const alive = (s) => s === seq && st && isActive();

  // ------------------------------------------------------------ Abrir / volver
  function open(id, opts = {}) {
    const found = findGame(id);
    if (!found) return showNotification("No se ha encontrado ese juego.", "error");
    const main = document.querySelector(".main-content");
    if (!isActive()) {
      from = { section: getActiveSectionId(), nav: document.querySelector(".topnav-item.active"), scroll: main?.scrollTop || 0 };
    }
    closeMenus();
    achView.revealed.clear();
    achView.showHidden = false;
    st = {
      id: String(found.game.id),
      ...found,
      tab: opts.tab || "overview",
      details: undefined,
      media: null,
      ach: null,
      reviews: null,
      community: null,
      igdbId: null,
      reqs: null,
      mods: { source: "nexus", sort: "popular", query: "", page: 0, data: null, items: [], loading: false },
      revPage: 0,
    };
    const s = ++seq;
    document.querySelectorAll(".section").forEach((x) => x.classList.toggle("active", x.id === "game"));
    document.body.classList.add("in-game");
    document.body.classList.remove("pantalla-llena");
    document.body.dataset.seccion = "game";
    // En el menú sigue marcada la pantalla de la que vienes
    if (!document.querySelector(".topnav-item.active")) document.querySelector('.topnav-item[data-section="library"]')?.classList.add("active");
    document.body.classList.remove("in-pokepark", "in-community");
    window.PokePark?.onHide?.();
    window.Community?.setVisible(false);
    main?.scrollTo(0, 0);
    document.getElementById("scrollTopBtn")?.classList.remove("show");
    render();
    load(s);
  }

  function back() {
    const f = from;
    from = null;
    const navs = [...document.querySelectorAll(".topnav-item")];
    const section = f?.section && f.section !== "game" ? f.section : "library";
    showSection(section, f?.nav || navs[1]);
    if (f?.scroll) requestAnimationFrame(() => document.querySelector(".main-content")?.scrollTo(0, f.scroll));
  }

  function onLeave() {
    document.body.classList.remove("in-game", "ficha-mitades");
    closeMenus();
    closeLightbox();
  }

  // Tras cualquier cambio en la biblioteca (jugar, pasarlo, platino...)
  function refresh() {
    if (!st || !isActive()) return;
    const found = findGame(st.id);
    if (found) Object.assign(st, found);
    else st.owned = st.done = false;
    paintHead();
    paintBar();
    if (st.tab === "reviews") paintReviews();
    if (st.tab === "achievements") paintTab();
  }

  function refreshPlay() {
    if (!st || !isActive()) return;
    paintBar();
  }

  // ------------------------------------------------------------ Carga
  async function load(s) {
    const g = st.game;
    // Ficha de IGDB (los importados se buscan por nombre)
    const details = await window.electronAPI.getGameDetails({ id: g.id, name: g.name }).catch(() => null);
    if (!alive(s)) return;
    st.details = details || null;
    st.igdbId = details?.id || g.igdbId || (!st.owned ? Number(g.id) : null) || null;
    paintHead();
    paintBar();
    if (st.tab === "overview") paintTab();

    const igdbId = st.igdbId;
    // En paralelo: capturas, la nota de la gente y los logros
    window.electronAPI
      .gameMedia({ igdbId })
      .then((m) => {
        if (!alive(s)) return;
        st.media = m || { screenshots: [], artworks: [], videos: [], links: [] };
        if (st.tab === "overview") paintTab();
      })
      .catch(() => {});
    // Descripción en español (Steam), si la hay
    window.electronAPI
      .gameText({ id: g.id, name: g.name, igdbId })
      .then((t) => {
        if (!alive(s) || !t?.short) return;
        st.text = t;
        if (st.tab === "overview") paintTab();
      })
      .catch(() => {});
    window.Community?.avgOf?.(igdbId)
      .then((r) => {
        if (!alive(s)) return;
        st.community = r || null;
        paintBar();
        paintTabs();
        if (st.tab === "reviews" && st.reviews?.legacy) paintReviews();
      })
      .catch(() => {});
    loadAchievements(s);
    loadReqs(s);
    if (st.tab !== "overview") paintTab();
  }

  async function loadAchievements(s, force) {
    if (st.ach && !force) return;
    const g = st.game;
    const r = await window.electronAPI
      .gameAchievements({ id: g.id, name: g.name, igdbId: st.igdbId })
      .catch(() => ({ ok: false, reason: "network" }));
    if (!alive(s)) return;
    st.ach = r;
    paintBar();
    paintTabs();
    if (st.tab === "achievements") paintTab();
    autoPlatinum();
  }

  // Todos los logros conseguidos: platino (y a pasados) sin tener que
  // marcarlo. Si lo quitaste tú a mano, no se vuelve a poner.
  async function autoPlatinum() {
    const a = st?.ach;
    const g = st?.game;
    if (!a?.ok || !a.total || a.unlocked < a.total || !st.owned || g.isPlatinum || g.platinumOff) return;
    const done = await window.electronAPI.setPlatinum(g.id, "auto").catch(() => false);
    if (!done) return;
    showNotification(`¡Platino! Tienes los ${a.total} logros de ${g.name}.`);
    await loadLibrary();
  }

  // Platino que llega del proceso principal (lo completaste jugando)
  window.electronAPI.onPlatinum?.(async (g) => {
    showNotification(`¡Platino! Tienes todos los logros de ${g.name}.`);
    await loadLibrary();
  });

  // ------------------------------------------------------------ Pintar: esqueleto
  const TABS = [
    { id: "overview", name: "Resumen" },
    { id: "achievements", name: "Logros" },
    { id: "reviews", name: "Reseñas" },
    { id: "mods", name: "Mods" },
    { id: "reqs", name: "Requisitos" },
  ];

  // En la rueda, las secciones de la ficha
  window.Rueda.registra("game", () =>
    st && modo() === "pestanas" ? { items: TABS.map((t) => ({ id: t.id, label: t.name })), on: st.tab, onPick: switchTab } : null
  );

  function render() {
    const g = st.game;
    const backTo = { home: "Volver al inicio", play: "Volver a Jugar ahora", popular: "Volver a Descubrir", stats: "Volver a Estadísticas", community: "Volver a Comunidad", pokepark: "Volver al PokéPark" }[from?.section] || "Volver a la biblioteca";
    document.body.classList.toggle("ficha-mitades", modo() === "mitades");
    root.innerHTML = `
      <article class="gp o is-${modo()}" data-game="${esc(st.id)}">
        <div class="gp-fondo" aria-hidden="true"></div>
        <button type="button" class="gp-volver" data-act="back">${backTo}</button>
        <h1 class="gp-logo" data-logo="${esc(st.id)}">${esc(g.name)}</h1>
        <div class="gp-panel">
          <div class="gp-bar"></div>
          <p class="gp-frase"></p>
          <nav class="gp-tabs" role="tablist"></nav>
          <div class="gp-body"></div>
        </div>
      </article>`;
    window.Rueda.pinta();
    window.Arte.rellena(root, [g]);
    paintHero();
    paintHead();
    paintBar();
    paintTabs();
    paintTab();
  }

  async function paintHero() {
    const s = seq;
    const box = root.querySelector(".gp-fondo");
    const a = await window.Arte.ancho(st.game);
    if (!alive(s) || !a || !box?.isConnected) return;
    const im = new Image();
    im.src = a.url;
    im.alt = "";
    im.className = a.portada ? "is-portada" : "";
    im.style.setProperty("--foco", `${a.foco}%`);
    await im.decode().catch(() => {});
    if (alive(s) && box.isConnected) box.replaceChildren(im);
  }

  // El arte se apaga al bajar, para que se lea lo que pasa por encima
  document.querySelector(".main-content")?.addEventListener(
    "scroll",
    (e) => {
      if (isActive()) root.querySelector(".gp-fondo")?.style.setProperty("--ve", Math.max(0, 1 - e.target.scrollTop / 320));
    },
    { passive: true }
  );

  const anio = () => (st.details?.first_release_date ? new Date(st.details.first_release_date * 1000).getFullYear() : releaseYear(st.game));
  const firmas = (k) => [...new Set((st.details?.involved_companies || []).filter((c) => c[k]).map((c) => c.company?.name).filter(Boolean))];
  const horas = (secs) => (secs >= 3600 ? Math.floor(secs / 3600) : 0);

  // La frase de arriba (en mitades)
  function paintHead() {
    const p = root.querySelector(".gp-frase");
    if (!p) return;
    const g = st.game;
    const h = horas(g.playSecs || 0);
    const n = g.playSessions || 0;
    let t;
    if (!st.owned) t = [firmas("developer")[0], anio()].filter(Boolean).join(", ");
    else if (playingNow.has(st.id)) t = fraseJuego(g);
    else if (h && n > 1 && g.lastPlayed) t = `${nf.format(h)} ${h === 1 ? "hora" : "horas"} en ${nf.format(n)} sesiones. La última, ${ultimaVez(g.lastPlayed)}.`;
    else t = fraseJuego(g);
    if (st.done) t = `${g.isPlatinum ? "Pasado con platino." : "Pasado."} ${/^Sin/.test(t) ? "" : t}`;
    p.textContent = t;
  }

  // Los datos del juego, en líneas: lo tuyo primero
  function datosHtml() {
    const g = st.game;
    const d = st.details;
    const f = [];
    if (st.owned) {
      const live = playingNow.has(st.id);
      const n = g.playSessions || 0;
      if (st.done) f.push(["Estado", g.isPlatinum ? "Pasado con platino" : "Pasado"]);
      else if (g.notInstalled) f.push(["Estado", "Sin instalar"]);
      f.push(["Jugado", g.playSecs > 0 ? `${horas(g.playSecs) ? `${nf.format(horas(g.playSecs))} h` : fmtPlaytime(g.playSecs)}${n > 1 ? ` en ${nf.format(n)} sesiones` : ""}` : "Sin estrenar"]);
      if (live || g.lastPlayed) f.push(["Última vez", live ? "Ahora mismo" : cap(ultimaVez(g.lastPlayed).replace(/^el /, ""))]);
      const racha = playStreak(g.playDays);
      if (racha > 1) f.push(["Racha", `${racha} días`]);
    }
    const a = st.ach;
    if (a?.ok && a.total) f.push(["Logros", a.steamData || a.emus?.length || a.unlocked ? `${a.unlocked} de ${a.total}` : a.total, "achievements"]);
    const c = st.community;
    if (c?.count) f.push(["Nota", `${dec(c.avg)} de 5, ${c.count} ${c.count === 1 ? "voto" : "votos"}`, "reviews"]);
    else if (d?.total_rating_count >= 5) f.push(["Nota", `${Math.round(d.total_rating)} de 100`, "reviews"]);
    const devs = firmas("developer").slice(0, 2);
    const pubs = firmas("publisher").filter((x) => !devs.includes(x)).slice(0, 2);
    if (devs.length || anio()) f.push(["Estudio", [...devs, anio()].filter(Boolean).join(", ")]);
    if (pubs.length) f.push(["Editor", pubs.join(", ")]);
    if (st.owned && STORE_NAMES[g.platform]) f.push(["Tienda", STORE_NAMES[g.platform]]);
    if (d?.genres?.length) f.push(["Género", d.genres.slice(0, 3).map((x) => generoEs(x.name)).join(", ")]);
    const MODOS = { "Single player": "Un jugador", Multiplayer: "Multijugador", "Co-operative": "Cooperativo", "Split screen": "Pantalla partida", "Massively Multiplayer Online (MMO)": "MMO", "Battle Royale": "Battle royale" };
    if (d?.game_modes?.length) f.push(["Modos", d.game_modes.map((x) => MODOS[x.name] || x.name).join(", ")]);
    const pcs = (d?.platforms || []).map((p) => p.abbreviation).filter(Boolean);
    if (pcs.length) f.push(["Plataformas", pcs.slice(0, 6).join(", ")]);
    if (st.reqs?.veredicto) f.push(["Tu PC", st.reqs.veredicto, "reqs"]);
    return f.map(([k, v, tab]) => `<div><dt>${k}</dt><dd>${tab ? `<button type="button" data-tab="${tab}">${esc(v)}</button>` : esc(v)}</dd></div>`).join("");
  }
  function paintDatos() {
    const dl = root.querySelector(".gp-datos");
    if (dl) dl.innerHTML = datosHtml();
  }

  // ------------------------------------------------------------ Barra de acciones
  function primaryHtml() {
    const g = st.game;
    const id = esc(st.id);
    const b = (act, label, extra = "", cls = "") => `<button type="button" class="sl-btn sl-btn-primary o-jugar gp-primary${cls}" data-act="${act}"${extra}><span>${label}</span></button>`;
    if (!st.owned) return b("add", "Añadir a la biblioteca");
    if (g.notInstalled) return b("download", esc(downloadLabel(st.id)), ` data-dl="${id}"`, ` dl-btn${downloads.has(st.id) ? " is-busy" : ""}`);
    if (canPlay(g)) return b("play", playingNow.has(st.id) ? "Jugando" : "Jugar");
    return b("link", "Vincular ejecutable");
  }

  const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

  function paintBar() {
    const bar = root.querySelector(".gp-bar");
    if (!bar || !st) return;
    const g = st.game;
    const second = !st.owned
      ? ""
      : st.done
        ? `<button type="button" class="o-link" data-act="platinum">${g.isPlatinum ? "Quitar platino" : "Marcar platino"}</button>`
        : `<button type="button" class="o-link" data-act="complete">Marcar como pasado</button>`;
    const thor = st.owned && aynThorEnabled ? `<button type="button" class="o-link" data-act="aynthor" aria-pressed="${!!g.aynThor}">${g.aynThor ? "Quitar del Ayn Thor" : "Para el Ayn Thor"}</button>` : "";
    bar.innerHTML = `
      ${primaryHtml()}
      <div class="gp-otras">
        ${second}
        ${thor}
        ${st.owned ? `<div class="gp-more"><button type="button" class="o-link" data-act="menu" aria-haspopup="menu">Más</button><div class="gp-menu" hidden>${menuHtml()}</div></div>` : ""}
      </div>`;
    paintHead();
    paintDatos();
  }

  function menuHtml() {
    const g = st.game;
    const saga = sagaForGame(st.id);
    const items = [];
    items.push(saga ? ["saga-out", "layers", `Quitar de "${saga.name}"`] : ["saga-in", "layers", "Añadir a una saga"]);
    if (g.executable) items.push(["unlink", "link", "Desvincular ejecutable"]);
    else if (!g.notInstalled) items.push(["link", "link", "Vincular ejecutable"]);
    if (st.done) items.push(["return", "arrowUp", "Volver a la biblioteca"]);
    else items.push(["sortkey", "pencil", "Nombre para ordenar"]);
    items.push(["remove", "trash", st.done ? "Quitar de pasados" : "Quitar de la biblioteca", true]);
    return items
      .map(([act, , label, danger]) => `<button type="button" class="gp-menu-item${danger ? " is-danger" : ""}${act.startsWith("saga") ? " needs-account" : ""}" data-act="${act}">${esc(label)}</button>`)
      .join("");
  }

  function closeMenus() {
    root.querySelectorAll(".gp-menu").forEach((m) => (m.hidden = true));
  }

  function paintTabs() {
    const nav = root.querySelector(".gp-tabs");
    if (!nav || !st) return;
    paintDatos();
    const a = st.ach;
    const count = {
      achievements: a?.ok && a.total ? (a.unlocked ? `${a.unlocked}/${a.total}` : a.total) : "",
      reviews: (st.reviews?.legacy ? st.community?.count : st.reviews?.count) ?? st.community?.count ?? "",
      mods: st.mods.data?.nexusGame ? compact.format(st.mods.data.nexusGame.modCount) : "",
    };
    nav.innerHTML = TABS.map(
      (t) =>
        `<button type="button" role="tab" class="gp-tab${t.id === st.tab ? " is-active" : ""}" data-tab="${t.id}" aria-selected="${t.id === st.tab}">${t.name}${
          count[t.id] !== "" && count[t.id] != null ? `<em>${esc(count[t.id])}</em>` : ""
        }</button>`
    ).join("");
  }

  function switchTab(t) {
    if (!st || st.tab === t) return;
    st.tab = t;
    window.Rueda.marca(t);
    paintTabs();
    paintTab();
    const body = root.querySelector(".gp-body");
    body.scrollTop = 0;
    const main = document.querySelector(".main-content");
    const y = root.querySelector(".gp-bar").offsetTop;
    if (modo() === "pestanas" && main.scrollTop > y) main.scrollTo({ top: y });
  }

  function paintTab() {
    const body = root.querySelector(".gp-body");
    if (!body || !st) return;
    body.dataset.view = st.tab;
    if (st.tab === "overview") paintOverview(body);
    else if (st.tab === "achievements") paintAchievements(body);
    else if (st.tab === "reviews") paintReviews();
    else if (st.tab === "mods") paintMods(body);
    else paintReqs(body);
  }

  const loadingHtml = (text) => `<div class="gp-loading"><span class="sl-spinner"></span><p>${esc(text)}</p></div>`;
  const emptyHtml = (title, text = "", extra = "") => `<div class="o-nada"><h2>${esc(title)}</h2>${text ? `<p>${text}</p>` : ""}${extra}</div>`;
  const reintentar = (act) => `<button type="button" class="o-link" data-act="${act}">Reintentar</button>`;

  // ------------------------------------------------------------ Resumen
  function paintOverview(body) {
    const g = st.game;
    const d = st.details;
    const m = st.media;
    if (d === undefined) {
      body.innerHTML = loadingHtml("Cargando la ficha…");
      return;
    }
    const shots = m ? [...m.screenshots.map((id) => ({ id, kind: "shot" })), ...m.artworks.map((id) => ({ id, kind: "art" }))] : [];
    const vids = m?.videos || [];
    const cuantas = Math.max(3, 6 - Math.min(3, vids.length));
    const mediaHtml = !m
      ? `<div class="gp-media">${'<span class="gp-shot"></span>'.repeat(3)}</div>`
      : shots.length || vids.length
        ? `<div class="gp-media">${shots
            .slice(0, cuantas)
            .map((x, i) => `<button type="button" class="gp-shot" data-shot="${i}" aria-label="Ver captura ${i + 1}"><img src="${IMG("screenshot_big", x.id)}" alt="" loading="lazy"></button>`)
            .join("")}${vids
            .slice(0, 3)
            .map(
              (v) =>
                `<button type="button" class="gp-shot is-video" data-video="${esc(v.id)}" title="${esc(v.name)}"><img src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg" alt="" loading="lazy"><span>Ver vídeo</span></button>`
            )
            .join("")}</div>${shots.length > cuantas ? `<button type="button" class="o-link" data-shot="${cuantas}">Ver las ${shots.length} imágenes</button>` : ""}`
        : "";

    // En español si Steam lo tiene; si no, el de IGDB (en inglés)
    const es = st.text;
    // (Steam a veces empieza a gritos: "EL NUEVO JUEGO DE ROL.")
    const summary = (es?.short || d?.summary || g.summary || "").replace(/^[^a-záéíóúñ.]{16,}\./, (t) => t[0] + t.slice(1).toLowerCase());
    const story = es ? es.about : m?.storyline || "";
    const played = st.owned ? g.playSecs : 0;
    const saga = st.owned ? sagaForGame(st.id) : null;
    const sagaGames = saga ? saga.gameIds.map((gid) => allOwned().find((x) => Number(x.id) === Number(gid))).filter(Boolean) : [];

    body.innerHTML = `
      <div class="gp-dos">
        <div>
          ${summary ? `<p class="gp-texto">${esc(summary)}</p>` : `<p class="gp-gris">No hay descripción de este juego.</p>`}
          ${story && story !== summary ? `<details class="gp-story"><summary class="o-link">${es ? "Leer más" : "Leer la historia"}</summary><p>${esc(story)}</p></details>` : ""}
          ${mediaHtml}
          <section class="gp-sec">
            <h2>Cuánto dura</h2>
            <div data-hltb>${hltbHtml(null, played)}</div>
          </section>
          ${
            sagaGames.length > 1
              ? `<section class="gp-sec">
            <h2>${esc(saga.name)}</h2>
            <div class="gp-saga">${sagaGames
              .map((x) => `<button type="button" class="${String(x.id) === st.id ? "is-on" : ""}" data-open="${esc(x.id)}" title="${esc(x.name)}"><img src="${esc(coverOf(x))}" alt="${esc(x.name)}" loading="lazy" onerror="this.onerror=null;this.src=noCoverSvg(this.alt)"></button>`)
              .join("")}</div>
          </section>`
              : ""
          }
          ${m?.links?.length ? `<p class="gp-enlaces">${m.links.map((l) => `<button type="button" class="o-link" data-ext="${esc(l.url)}">${esc(l.name || l.label || l.kind)}</button>`).join("")}</p>` : ""}
          <p class="gp-source">Datos y capturas de IGDB.</p>
        </div>
        <dl class="gp-datos">${datosHtml()}</dl>
      </div>`;
    fillHltb(body);
  }

  async function fillHltb(body) {
    const s = seq;
    const g = st.game;
    const d = st.details;
    const year = d?.first_release_date ? new Date(d.first_release_date * 1000).getFullYear() : releaseYear(g);
    const r = await window.electronAPI.hltb({ name: d?.name || g.name, year, igdbId: st.igdbId }).catch(() => null);
    if (!alive(s) || st.tab !== "overview") return;
    const el = body.querySelector("[data-hltb]");
    if (el) el.innerHTML = hltbHtml(r || false, st.owned ? g.playSecs : 0);
  }

  // ------------------------------------------------------------ Lightbox
  let lb = null;
  function openLightbox(index) {
    const m = st?.media;
    if (!m) return;
    const list = [...m.screenshots, ...m.artworks];
    if (!list.length) return;
    closeLightbox();
    let i = Math.max(0, Math.min(list.length - 1, index));
    lb = document.createElement("div");
    lb.className = "gp-lightbox";
    lb.innerHTML = `
      <button type="button" class="gp-lb-close" >Cerrar</button>
      <button type="button" class="gp-lb-nav is-prev">Anterior</button>
      <figure><img alt=""><figcaption></figcaption></figure>
      <button type="button" class="gp-lb-nav is-next">Siguiente</button>`;
    const img = lb.querySelector("img");
    const cap = lb.querySelector("figcaption");
    const show = () => {
      img.src = IMG("1080p", list[i]);
      cap.textContent = `${i + 1} de ${list.length}`;
    };
    lb.addEventListener("click", (e) => {
      if (e.target.closest(".is-prev")) i = (i - 1 + list.length) % list.length;
      else if (e.target.closest(".is-next")) i = (i + 1) % list.length;
      else if (e.target.closest("img")) return;
      else return closeLightbox();
      show();
    });
    lb._key = (e) => {
      if (e.key === "ArrowLeft") (i = (i - 1 + list.length) % list.length), show();
      else if (e.key === "ArrowRight") (i = (i + 1) % list.length), show();
      else if (e.key === "Escape") closeLightbox();
      else return;
      e.stopPropagation();
      e.preventDefault();
    };
    document.addEventListener("keydown", lb._key, true);
    document.body.appendChild(lb);
    show();
    requestAnimationFrame(() => lb?.classList.add("is-open"));
  }

  function closeLightbox() {
    if (!lb) return;
    document.removeEventListener("keydown", lb._key, true);
    lb.remove();
    lb = null;
  }

  // ------------------------------------------------------------ Logros
  // revealed: logros ocultos destapados con un clic (como en Steam)
  const achView = { filter: "all", sort: "default", revealed: new Set(), showHidden: false };

  function paintAchievements(body) {
    const a = st.ach;
    if (!a) {
      body.innerHTML = loadingHtml("Buscando los logros en Steam…");
      return;
    }
    if (!a.ok) {
      body.innerHTML =
        a.reason === "no_steam"
          ? emptyHtml("Sin logros de Steam", "No hemos encontrado este juego en Steam, así que no hay lista de logros que enseñar.")
          : a.reason === "no_key"
            ? emptyHtml("Falta la clave de Steam", "Esta versión del launcher no lleva la clave de la Web API de Steam.")
            : emptyHtml("No se han podido cargar los logros", "Revisa tu conexión.", reintentar("ach-retry"));
      return;
    }
    if (!a.total) {
      body.innerHTML = emptyHtml("Este juego no tiene logros", "En Steam no tiene ninguno.");
      return;
    }
    const known = a.steamData || a.steamPc || a.emus?.length || a.unlocked > 0;
    const pct = Math.round((a.unlocked / a.total) * 100);
    let src;
    if (a.steamData && a.emus?.length) src = `Tus logros de Steam y los de este PC (${esc(a.emus.join(", "))}).`;
    else if (a.steamData) src = "Sincronizado con tu cuenta de Steam.";
    else if (a.steamPc) src = "Leídos de Steam en este PC (vale también para juegos añadidos con LuaTools o SteamTools).";
    else if (a.emus?.length) src = `Leídos de los archivos del juego en este PC (${esc(a.emus.join(", "))}). Se avisan solos mientras juegas.`;
    else if (!a.steamLinked)
      src = `¿Lo juegas en Steam? <button type="button" class="o-link" data-act="link-steam">Vincula tu cuenta</button> para ver los que tienes. Si no, aparecerán al conseguirlos jugando.`;
    else src = "Steam no deja ver tus logros de este juego: no lo tienes en esa cuenta o tu perfil es privado. Los que consigas jugando en este PC aparecerán aquí.";

    let list = a.list.slice();
    if (achView.filter === "got") list = list.filter((x) => x.unlocked);
    if (achView.filter === "todo") list = list.filter((x) => !x.unlocked);
    if (achView.sort === "rare") list.sort((x, y) => (x.percent ?? 101) - (y.percent ?? 101));
    if (achView.sort === "recent") list.sort((x, y) => (y.unlockedAt || 0) - (x.unlockedAt || 0));

    const secretLeft = a.list.filter((x) => x.hidden && !x.unlocked).length;
    const cuanto = known
      ? a.unlocked >= a.total ? `Los ${a.total} logros conseguidos` : `${a.unlocked} de ${a.total} logros`
      : `${a.total} logros`;
    const mosaico = modo() === "mitades";
    const visto = (x) => !(x.hidden && !x.unlocked) || achView.showHidden || achView.revealed.has(x.name);
    const cuando = (x) => (x.unlockedAt ? new Date(x.unlockedAt).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "Conseguido");
    const pc = (x) => (x.percent == null ? "" : `${x.percent < 5 ? "Raro: lo" : "Lo"} tiene el ${dec(x.percent)} %`);
    const vacio = `<p class="gp-gris">${achView.filter === "got" ? "Todavía no tienes ninguno." : "Los tienes todos."}</p>`;
    const lista = mosaico
      ? `<div class="gp-mosaico">${list
          .map((x) => {
            const v = visto(x);
            const info = v ? [x.title, x.desc, [x.unlocked ? cuando(x) : "", pc(x)].filter(Boolean).join(". ")] : ["Logro oculto", "Pulsa para verlo.", ""];
            return `<button type="button" class="${x.unlocked ? "is-on" : ""}" ${x.hidden && !x.unlocked ? `data-reveal="${esc(x.name)}"` : ""} data-info="${esc(JSON.stringify(info))}" aria-label="${esc(info[0])}">${
              v ? `<img src="${esc(x.unlocked ? x.icon : x.iconGray || x.icon)}" alt="" loading="lazy">` : `<span>?</span>`
            }</button>`;
          })
          .join("")}</div>`
      : `<div class="gp-ach-list">${list
          .map((x) => {
            const v = visto(x);
            const oculto = x.hidden && !x.unlocked;
            return `
            <div class="gp-ach${x.unlocked ? " is-on" : ""}"${oculto ? ` data-reveal="${esc(x.name)}" role="button" tabindex="0"` : ""}>
              ${v ? `<img src="${esc(x.unlocked ? x.icon : x.iconGray || x.icon)}" alt="" loading="lazy">` : `<span class="gp-ach-oculto">?</span>`}
              <div>
                <b>${v ? esc(x.title) : "Logro oculto"}</b>
                <p>${v ? esc(x.desc || "") : "Pulsa para verlo."}</p>
                <small>${[x.unlocked ? cuando(x) : "", v ? pc(x) : ""].filter(Boolean).join(". ")}</small>
              </div>
            </div>`;
          })
          .join("")}</div>`;
    body.innerHTML = `
      <div class="gp-ach-head">
        <h2>${cuanto}</h2>
        ${known ? `<div class="gp-ach-bar"><i style="width:${pct}%"></i></div>` : ""}
        <p class="gp-gris gp-ach-src">${src}</p>
        <div class="gp-herr">
          <div class="o-tabs">
            ${[["all", "Todos"], ["got", "Conseguidos"], ["todo", "Los que faltan"]].map(([k, l]) => `<button type="button" class="${achView.filter === k ? "is-on" : ""}" data-ach-filter="${k}">${l}</button>`).join("")}
          </div>
          ${secretLeft ? `<button type="button" class="o-link" data-act="ach-hidden">${achView.showHidden ? "Tapar" : "Ver"} ${secretLeft} ${secretLeft === 1 ? "oculto" : "ocultos"}</button>` : ""}
          <select class="o-elige" data-ach-sort aria-label="Ordenar logros">
            <option value="default"${achView.sort === "default" ? " selected" : ""}>Orden del juego</option>
            <option value="rare"${achView.sort === "rare" ? " selected" : ""}>Más raros primero</option>
            <option value="recent"${achView.sort === "recent" ? " selected" : ""}>Últimos conseguidos</option>
          </select>
        </div>
        ${mosaico ? `<p class="gp-ach-info" aria-live="polite"></p>` : ""}
      </div>
      ${list.length ? lista : vacio}
      ${manualPlatinumHtml(a, known)}`;
    if (mosaico) infoLogro(null);
  }

  // En el mosaico, arriba se lee el logro que tienes bajo el ratón
  function infoLogro(b) {
    const p = root.querySelector(".gp-ach-info");
    if (!p) return;
    const [t, d, x] = b ? JSON.parse(b.dataset.info) : ["", "Los apagados son los que te faltan.", ""];
    p.innerHTML = `${t ? `<b>${esc(t)}</b>` : ""}<span>${esc(d)}</span>${x ? `<small>${esc(x)}</small>` : ""}`;
  }
  for (const ev of ["pointerover", "focusin"])
    root.addEventListener(ev, (e) => {
      const b = e.target.closest?.("[data-info]");
      if (b) infoLogro(b);
    });

  // Platino a mano, plegado y al final: para copias que no guardan los
  // logros donde el launcher los busca. Escondido a propósito, para que
  // primero se intente de verdad.
  function manualPlatinumHtml(a, known) {
    const g = st.game;
    if (!st.owned) return "";
    if (g.isPlatinum)
      return g.platinumBy === "manual" ? `<p class="gp-gris gp-ach-plat">Platino marcado a mano.</p>` : "";
    if (known && a.unlocked >= a.total) return "";
    return `
      <details class="gp-ach-manual">
        <summary class="o-link">¿Ya los tienes todos y no se registran?</summary>
        <div>
          <p>Si tu copia del juego no guarda los logros donde el launcher sabe leerlos, puedes marcar el platino tú. Solo si de verdad los has conseguido todos.</p>
          <button type="button" class="o-link" data-act="plat-manual">Marcar como platino</button>
        </div>
      </details>`;
  }

  // Aviso al desbloquear (archivos del emulador, mientras juegas)
  window.electronAPI.onAchievementUnlocked?.((a) => {
    const t = document.createElement("div");
    t.className = "ach-toast";
    t.innerHTML = `${a.icon ? `<img src="${esc(a.icon)}" alt="">` : `<span class="ach-toast-ico">${icon("trophy")}</span>`}<div><small>Logro de ${esc(a.gameName)}</small><b>${esc(a.title)}</b>${a.desc ? `<p>${esc(a.desc)}</p>` : ""}</div>`;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add("is-in"));
    setTimeout(() => {
      t.classList.remove("is-in");
      setTimeout(() => t.remove(), 500);
    }, 6000);
    if (st && String(a.gameId) === st.id) loadAchievements(seq, true);
  });

  // ------------------------------------------------------------ Reseñas
  // La nota va por el id de IGDB (los importados lo buscan y lo guardan).
  async function ratingIdOf() {
    if (!st.owned) return st.igdbId || null;
    const id = await window.electronAPI.ratingId(st.game.id).catch(() => null);
    if (id) st.igdbId = st.igdbId || id;
    return id;
  }

  let draft = null; // { score, comment } mientras escribes
  let revEditing = false; // reseña ya publicada abierta para editar
  async function loadReviews(s, offset = 0) {
    const id = await ratingIdOf();
    if (!alive(s)) return;
    if (!id) {
      st.reviews = { error: "no_id" };
      return paintReviews();
    }
    const res = await window.electronAPI.cloud("reviews", id, offset).catch(() => ({ ok: false }));
    if (!alive(s)) return;
    if (!res.ok) {
      // Servidor sin reseñas todavía: al menos la media
      st.reviews = { legacy: true, gameId: id, avg: st.community?.avg ?? null, count: st.community?.count || 0, distribution: null, reviews: [], mine: null };
    } else if (offset && st.reviews?.reviews) {
      st.reviews.reviews.push(...res.reviews);
      st.reviews.more = res.reviews.length === 30;
    } else {
      st.reviews = { ...res, gameId: id, more: res.reviews.length === 30 };
    }
    if (!offset) {
      draft = null;
      revEditing = false;
    }
    paintTabs();
    paintReviews();
  }

  function paintReviews() {
    const body = root.querySelector(".gp-body");
    if (!body || st.tab !== "reviews") return;
    const r = st.reviews;
    if (!r) {
      body.innerHTML = loadingHtml("Cargando reseñas…");
      loadReviews(seq);
      return;
    }
    if (r.error === "no_id") {
      body.innerHTML = emptyHtml("No se puede reseñar", "No hemos encontrado este juego en el catálogo.");
      return;
    }
    const me = window.Community?.user?.();
    // Servidor sin reseñas: la media que haya (puede llegar después)
    if (r.legacy && st.community) {
      r.avg = st.community.avg;
      r.count = st.community.count;
    }
    const dist = r.distribution || {};
    const max = Math.max(1, ...Object.values(dist));
    const summary = `
      <div class="gp-rev-sum">
        ${r.avg != null ? `<p class="gp-rev-avg">${dec(r.avg)}<small>de 5</small></p>${starsHtml(r.avg || 0)}` : ""}
        <p class="gp-gris">${r.count ? `${nf.format(r.count)} ${r.count === 1 ? "valoración" : "valoraciones"} de usuarios del launcher` : "Sin valoraciones todavía"}</p>
        ${
          r.distribution && r.count
            ? `<div class="gp-rev-dist">${[5, 4, 3, 2, 1]
                .map((n) => `<div><span>${n}</span><i><em style="width:${Math.round(((dist[n] || 0) / max) * 100)}%"></em></i><small>${dist[n] || 0}</small></div>`)
                .join("")}</div>`
            : ""
        }
      </div>`;

    let mine;
    if (!me) {
      mine = `<div class="gp-rev-mine is-locked"><p>Entra en tu cuenta para puntuar este juego y dejar tu opinión.</p><button type="button" class="o-link" data-act="login">Entrar</button></div>`;
    } else if (!st.done) {
      mine = `<div class="gp-rev-mine is-locked"><p>Podrás reseñarlo cuando lo hayas pasado.</p>${st.owned ? `<button type="button" class="o-link" data-act="complete">Marcar como pasado</button>` : ""}</div>`;
    } else {
      const saved = r.mine || (r.legacy ? { score: window.Community?.myRating?.(r.gameId) || 0, comment: "" } : null);
      draft ||= { score: saved?.score || 0, comment: saved?.comment || "" };
      // Publicada y sin editar: se ve como queda, con Editar y Borrar.
      if (saved?.score && !revEditing) {
        mine = `
        <div class="gp-rev-mine is-published">
          <div class="gp-rev-mine-head">
            ${window.Community?.avatar(me.username, "is-md", me) || ""}
            <div><b>Tu reseña</b><small>Publicada${saved.updatedAt ? ` el ${new Date(saved.updatedAt).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}` : ""}</small></div>
            ${starsHtml(saved.score, "gp-rev-stars")}
          </div>
          ${saved.comment ? `<p class="gp-rev-body">${esc(saved.comment).replace(/\n/g, "<br>")}</p>` : `<p class="gp-rev-body is-empty">Solo has puntuado.</p>`}
          <div class="gp-rev-actions">
            <span class="gp-rev-left"></span>
            <button type="button" class="o-link" data-act="rev-delete">Borrar</button>
            <button type="button" class="o-link" data-act="rev-edit">Editar</button>
          </div>
        </div>`;
      } else mine = `
        <div class="gp-rev-mine">
          <div class="gp-rev-mine-head">
            ${window.Community?.avatar(me.username, "is-md", me) || ""}
            <div><b>Tu reseña</b><small>${saved?.score ? `Publicada${saved.updatedAt ? ` el ${new Date(saved.updatedAt).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}` : ""}` : "Aún no lo has puntuado"}</small></div>
          </div>
          <div class="gp-rate" role="radiogroup" aria-label="Tu nota">${[1, 2, 3, 4, 5]
            .map((n) => `<button type="button" class="gp-rate-star${n <= draft.score ? " is-on" : ""}" data-rate="${n}" aria-label="${n} de 5">${icon("star")}</button>`)
            .join("")}<span class="gp-rate-label">${["Elige tu nota", "Malo", "Flojo", "Está bien", "Muy bueno", "Imprescindible"][draft.score]}</span></div>
          <textarea class="gp-rev-text" maxlength="2000" rows="3" placeholder="¿Qué te ha parecido? (opcional)">${esc(draft.comment)}</textarea>
          <div class="gp-rev-actions">
            <small class="gp-rev-left">${r.legacy ? "El servidor aún no guarda comentarios: de momento solo se publica la nota." : `${2000 - draft.comment.length} caracteres`}</small>
            ${saved?.score ? `<button type="button" class="o-link" data-act="rev-cancel">Cancelar</button>` : ""}
            <button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-act="rev-save" ${draft.score ? "" : "disabled"}>${saved?.score ? "Guardar cambios" : "Publicar"}</button>
          </div>
        </div>`;
    }

    const others = (r.reviews || []).filter((x) => !me || x.userId !== me.id);
    const list = others.length
      ? others
          .map(
            (x) => `
        <article class="gp-rev">
          ${window.Community?.avatar(x.author, "", { id: x.userId, avatarV: x.avatarV }) || ""}
          <div class="gp-rev-main">
            <p class="gp-rev-head"><b class="cm-user" data-profile="${esc(x.author)}">${esc(x.author)}</b>${x.admin ? `<span class="cm-admin">Admin</span>` : ""}<time>${x.updatedAt ? new Date(x.updatedAt).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : ""}</time>${starsHtml(x.score, "gp-rev-stars")}</p>
            ${x.comment ? `<p class="gp-rev-body">${esc(x.comment).replace(/\n/g, "<br>")}</p>` : `<p class="gp-rev-body is-empty">Solo ha puntuado.</p>`}
          </div>
          ${me?.admin && x.comment ? `<button type="button" class="o-link gp-rev-mod" data-act="rev-moderate" data-user="${x.userId}">Quitar comentario</button>` : ""}
        </article>`
          )
          .join("")
      : `<p class="gp-gris">${r.legacy ? "Las reseñas de la gente se verán aquí cuando se actualice el servidor." : "Nadie más ha reseñado este juego todavía."}</p>`;

    body.innerHTML = `
      <div class="gp-dos is-reviews">
        <div>
          ${mine}
          <h2>Lo que dice la gente</h2>
          <div class="gp-rev-list">${list}</div>
          ${r.more ? `<button type="button" class="o-link" data-act="rev-more">Cargar más</button>` : ""}
        </div>
        ${summary}
      </div>`;
    const ta = body.querySelector(".gp-rev-text");
    ta?.addEventListener("input", () => {
      draft.comment = ta.value;
      const left = body.querySelector(".gp-rev-left");
      if (left && !r.legacy) left.textContent = `${2000 - ta.value.length} caracteres`;
    });
  }

  async function saveReview(score) {
    if (!window.Community?.needLogin?.("Para reseñar juegos necesitas una cuenta.")) return;
    const r = st.reviews;
    const s = seq;
    root.querySelectorAll(".gp-rev-actions button").forEach((b) => (b.disabled = true));
    const res = await window.electronAPI.cloud("review", r.gameId, score, score ? draft.comment.trim() : "").catch(() => ({ ok: false, error: "No se puede conectar con el servidor." }));
    if (!alive(s)) return;
    if (!res.ok) {
      root.querySelectorAll(".gp-rev-actions button").forEach((b) => (b.disabled = false));
      return showNotification(res.error || "No se ha podido guardar.", "error");
    }
    window.Community?.noteRated(r.gameId, score);
    showNotification(score ? "Reseña publicada." : "Reseña borrada.");
    st.community = await window.Community?.avgOf?.(r.gameId).catch(() => null);
    draft = null;
    revEditing = false;
    st.reviews = null;
    paintBar();
    paintReviews();
  }

  // ------------------------------------------------------------ Mods
  const MOD_SORTS = [
    ["popular", "Populares"],
    ["downloads", "Más descargados"],
    ["updated", "Actualizados"],
    ["new", "Nuevos"],
  ];

  async function loadMods(s, { append = false } = {}) {
    const m = st.mods;
    m.loading = true;
    if (!append) {
      m.page = 0;
      m.items = [];
    }
    paintModsList();
    const g = st.game;
    const res = await window.electronAPI
      .gameMods({ id: g.id, name: st.details?.name || g.name, igdbId: st.igdbId }, { source: m.source, sort: m.sort, query: m.query, page: m.page, nexusOverride: m.override || null })
      .catch(() => null);
    if (!alive(s)) return;
    m.loading = false;
    if (!res) {
      m.error = true;
      return paintMods(root.querySelector(".gp-body"));
    }
    m.error = false;
    m.data = { ...(m.data || {}), ...res, workshopCount: res.workshopCount ?? m.data?.workshopCount };
    const part = m.source === "workshop" ? res.workshop : res.nexus;
    m.total = part?.total || 0;
    m.items = append ? [...m.items, ...(part?.items || [])] : part?.items || [];
    paintTabs();
    if (st.tab === "mods") paintMods(root.querySelector(".gp-body"));
  }

  function paintMods(body) {
    if (!body) return;
    const m = st.mods;
    if (!m.data && !m.loading && !m.error) {
      body.innerHTML = loadingHtml("Buscando mods…");
      loadMods(seq);
      return;
    }
    if (!m.data && m.loading) {
      body.innerHTML = loadingHtml("Buscando mods…");
      return;
    }
    if (m.error && !m.data) {
      body.innerHTML = emptyHtml("No se han podido cargar los mods", "Revisa tu conexión.", reintentar("mods-retry"));
      return;
    }
    const d = m.data || {};
    const hasWs = (d.workshopCount || 0) > 0 || (m.source === "workshop" && d.workshop);
    const nexusName = d.nexusGame?.name;
    const note =
      m.source === "nexus"
        ? nexusName
          ? `De Nexus Mods, para ${esc(nexusName)}. <button type="button" class="o-link" data-act="nexus-change">No es este juego</button><br>En Nexus, usa Mod Manager Download con Vortex o Mod Organizer 2.`
          : `No hemos encontrado este juego en Nexus Mods. <button type="button" class="o-link" data-act="nexus-change">Buscarlo a mano</button>`
        : `Del Steam Workshop. Al suscribirte, Steam lo descarga y lo instala solo.`;
    body.innerHTML = `
      <div class="gp-herr">
        <div class="o-tabs">
          <button type="button" class="${m.source === "nexus" ? "is-on" : ""}" data-mod-src="nexus">Nexus Mods${d.nexusGame ? ` (${compact.format(d.nexusGame.modCount)})` : ""}</button>
          ${hasWs ? `<button type="button" class="${m.source === "workshop" ? "is-on" : ""}" data-mod-src="workshop">Workshop${d.workshopCount ? ` (${compact.format(d.workshopCount)})` : ""}</button>` : ""}
        </div>
      </div>
      <div class="o-busca">
        <input type="text" placeholder="Busca un mod" value="${esc(m.query)}" aria-label="Buscar mods" spellcheck="false" data-mod-q>
        <select class="o-elige" data-mod-sort aria-label="Ordenar mods">${MOD_SORTS.map(([k, l]) => `<option value="${k}"${m.sort === k ? " selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <p class="gp-gris gp-mods-note">${note}</p>
      <div class="gp-mods-list"></div>`;
    paintModsList();
  }

  function paintModsList() {
    const box = root.querySelector(".gp-mods-list");
    if (!box) return;
    const m = st.mods;
    const ws = m.source === "workshop";
    if (!m.items.length) {
      box.innerHTML = m.loading
        ? `<div class="gp-mods-grid">${'<div class="gp-mod is-skeleton"><div class="gp-mod-img"></div></div>'.repeat(6)}</div>`
        : (m.source === "nexus" && !m.data?.nexusGame) ? "" : `<p class="gp-gris">${m.query ? "No hay mods que coincidan con la búsqueda." : "No hay mods para este juego."}</p>`;
      return;
    }
    box.innerHTML = `
      <div class="gp-mods-grid">${m.items
        .map(
          (x) => `
        <article class="gp-mod" data-ext="${esc(x.url)}" tabindex="0">
          <div class="gp-mod-img">${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</div>
          <b>${esc(x.name)}</b>
          <p>${esc(x.summary)}</p>
          <small>${
            ws
              ? `${compact.format(x.subscriptions)} suscripciones${x.score != null ? `, ${Math.round(x.score * 100)} % a favor` : ""}`
              : `${x.author ? `De ${esc(x.author)}. ` : ""}${compact.format(x.downloads || 0)} descargas`
          }</small>
          ${ws ? `<button type="button" class="o-link" data-steam="steam://url/CommunityFilePage/${esc(x.id)}">Suscribirse en Steam</button>` : ""}
        </article>`
        )
        .join("")}</div>
      ${m.items.length < m.total ? `<button type="button" class="o-link gp-mas" data-act="mods-more" ${m.loading ? "disabled" : ""}>${m.loading ? "Cargando…" : `Cargar más (hay ${nf.format(m.total)})`}</button>` : ""}`;
  }

  async function changeNexusGame() {
    const name = st.details?.name || st.game.name;
    const pick = await openModal({
      eyebrow: "Mods",
      title: "Elegir el juego en Nexus Mods",
      width: 480,
      html: `
        <div class="gp-nexus-pick">
          <label class="search-field">${icon("search")}<input type="text" class="gp-nx-q" value="${esc(name)}" aria-label="Buscar juego"></label>
          <div class="gp-nx-list">${loadingHtml("Buscando…")}</div>
        </div>`,
      showConfirmButton: false,
      showCloseButton: true,
      didOpen: (popup) => {
        const q = popup.querySelector(".gp-nx-q");
        const list = popup.querySelector(".gp-nx-list");
        let t = 0;
        let n = 0;
        const run = async () => {
          const my = ++n;
          const res = await window.electronAPI.nexusSearch(q.value.trim()).catch(() => []);
          if (my !== n) return;
          list.innerHTML = res.length
            ? res
                .sort((a, b) => b.modCount - a.modCount)
                .map((g) => `<button type="button" class="gp-nx-item" data-domain="${esc(g.domain)}" data-name="${esc(g.name)}" data-count="${g.modCount}"><b>${esc(g.name)}</b><small>${nf.format(g.modCount)} mods</small></button>`)
                .join("")
            : `<p class="gp-gris">No hay ningún juego con ese nombre en Nexus Mods.</p>`;
        };
        q.addEventListener("input", () => {
          clearTimeout(t);
          t = setTimeout(run, 300);
        });
        list.addEventListener("click", (e) => {
          const b = e.target.closest(".gp-nx-item");
          if (!b) return;
          Swal.close({ isConfirmed: true, value: { domain: b.dataset.domain, name: b.dataset.name, modCount: Number(b.dataset.count) } });
        });
        q.select();
        run();
      },
    });
    if (!pick?.value || !st) return;
    st.mods.override = pick.value;
    st.mods.source = "nexus";
    st.mods.data = null;
    paintMods(root.querySelector(".gp-body"));
  }

  // ------------------------------------------------------------ Requisitos
  // Se piden una vez por juego: el veredicto sale también en el resumen.
  async function loadReqs(s) {
    const g = st.game;
    const [res, mySpecs] = await Promise.all([
      window.electronAPI.getRealRequirements({ igdbId: st.igdbId, steamAppId: g.steamAppId, gameName: st.details?.name || g.name }).catch(() => null),
      window.electronAPI.getSystemSpecs().catch(() => null),
    ]);
    if (!alive(s)) return;
    const hwCheck = res ? await window.electronAPI.hardwareCheck({ min: res.min, rec: res.rec }).catch(() => null) : null;
    if (!alive(s)) return;
    st.reqs = { res, mySpecs, hwCheck, veredicto: "" };
    const r = hwCheck?.min;
    if (r && r.global !== "unknown")
      st.reqs.veredicto = {
        green: Object.values(r.components).every((c) => c.status !== "green" || c.meetsRec !== false) && hwCheck.rec?.global === "green" ? "Cumple los recomendados" : "Lo mueve",
        yellow: "Va justo",
        red: "No llega al mínimo",
      }[r.global];
    paintDatos();
    if (st.tab === "reqs") paintTab();
  }

  function paintReqs(body) {
    if (!st.reqs) {
      body.innerHTML = loadingHtml("Comparando con tu equipo…");
      return;
    }
    const g = st.game;
    const { res: reqsResult, mySpecs, hwCheck } = st.reqs;
    const reqs = reqsResult || { min: "", rec: "" };
    if (!reqsResult) {
      body.innerHTML = emptyHtml("Sin requisitos", "Steam no tiene los requisitos de este juego.");
      return;
    }

    // Semáforo (hardware/compare.js en main): cada componente se compara
    // por puntuación con el mínimo y el recomendado; el global es el peor.
    const REQ_CLS = { green: "req-pass", yellow: "req-warn", red: "req-fail", unknown: "req-unknown" };
    const REQ_TXT = { green: "Bien", yellow: "Justo", red: "No llega" };
    const COMP_NAME = { cpu: "Procesador", gpu: "Gráfica", ram: "RAM", vram: "VRAM", storage: "Disco", os: "Windows", dx: "DirectX" };
    const lineStatus = (line, level) => {
      const cat = hwCheck?.cats?.[line];
      const comp = cat && hwCheck?.[level]?.components?.[cat];
      return comp && REQ_CLS[comp.status] ? comp : null;
    };
    const formatSteamReqs = (text, level) => {
      if (!text || /no especificado|no disponible/i.test(text)) return `<p class="req-empty">Steam no indica requisitos.</p>`;
      const rows = text
        .split("\n")
        .map((l) => l.replace(/•/g, "").trim())
        .filter((l) => l && !/^(mínimos?|recomendados?|minimum|recommended):?$/i.test(l));
      return `<div class="req-list">${rows
        .map((line) => {
          const at = line.indexOf(":");
          if (at > -1 && at < 24) {
            const key = line.slice(0, at).replace(/\*/g, "").trim();
            const val = line.slice(at + 1).trim();
            const c = lineStatus(line, level);
            return `<div class="req-line ${c ? REQ_CLS[c.status] : ""}"${c?.why ? ` title="${esc(c.why)}"` : ""}><span class="req-key">${esc(key)}${
              c && REQ_TXT[c.status] ? `<i class="req-mark">${REQ_TXT[c.status]}</i>` : ""
            }</span><span class="req-val">${esc(val)}</span></div>`;
          }
          return `<div class="req-line is-note"><span class="req-val">${esc(line)}</span></div>`;
        })
        .join("")}</div>`;
    };
    const verdictHtml = () => {
      const r = hwCheck?.min;
      if (!r) return "";
      const head = {
        green: Object.values(r.components).every((c) => c.status !== "green" || c.meetsRec !== false) && hwCheck.rec?.global === "green" ? "Cumple los recomendados" : "Tu equipo lo mueve",
        yellow: "Justo: al límite del mínimo",
        red: `No llega al mínimo: ${r.culprits.map((k) => COMP_NAME[k].toLowerCase()).join(", ")}`,
        unknown: "No hay datos suficientes para compararlo",
      }[r.global];
      const whyRows = ["cpu", "gpu"]
        .map((k) => r.components[k])
        .filter((c) => c?.why && c.status !== "na")
        .map((c) => `<li>${esc(c.why)}</li>`)
        .join("");
      const unknown = r.unknown.length ? `<p class="req-verdict-note">Sin verificar: ${r.unknown.map((k) => COMP_NAME[k].toLowerCase()).join(", ")}.</p>` : "";
      const h = hwCheck.hw;
      const channelTip =
        h?.gpu?.integrated && h.channels === "single" && ["yellow", "red"].includes(r.components.gpu?.status)
          ? `<p class="req-verdict-note">Tu RAM va en un solo canal: con un segundo módulo igual, la gráfica integrada rendiría alrededor de un ${Math.round((Math.pow(2, hwCheck.k2 ?? 0.2) - 1) * 100)} % más.</p>`
          : "";
      return `
        <div class="req-verdict is-${r.global}">
          <h2>${esc(head)}</h2>
          ${whyRows ? `<ul class="req-verdict-why">${whyRows}</ul>` : ""}
          ${unknown}
          ${channelTip}
        </div>`;
    };
    const hw = hwCheck?.hw || mySpecs?.hw;
    const sameGameName = (x, y) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, "") === String(y).toLowerCase().replace(/[^a-z0-9]+/g, "");
    const specsLine = hw
      ? [
          hw.cpu.label,
          `${hw.ram} GB RAM${hw.channels === "single" ? " (un solo canal)" : ""}`,
          `${hw.gpu.label}${hw.gpu.notes?.length ? ` (${hw.gpu.notes.join(", ")})` : ""}`,
          hw.freeStorage != null ? `${hw.freeStorage} GB libres` : null,
          hw.laptop ? "portátil" : null,
        ]
          .filter(Boolean)
          .join(", ")
      : null;
    body.innerHTML = `
      <div class="gp-reqs">
        ${verdictHtml()}
        ${specsLine ? `<p class="gp-gris">Tu equipo: ${esc(specsLine)}.</p>` : ""}
        <div class="req-dos">
          <section><h2>Mínimos</h2>${formatSteamReqs(reqs.min, "min")}</section>
          <section><h2>Recomendados</h2>${formatSteamReqs(reqs.rec, "rec")}</section>
        </div>
        ${reqsResult.matchedName && !sameGameName(reqsResult.matchedName, g.name) ? `<p class="gp-gris">Son los de «${esc(reqsResult.matchedName)}» en Steam, encontrado por el nombre.</p>` : ""}
        <p class="gp-source">Requisitos de Steam. Rendimiento según Blender Open Data y Wikipedia.</p>
      </div>`;
  }

  // Ajustes › Tiendas con Steam resaltado (sin cuenta del launcher no hay
  // tiendas: primero entrar).
  async function linkSteam() {
    if (!window.Community?.user?.()) return window.Community?.openAuth("login", "Para vincular tu cuenta de Steam primero entra en tu cuenta del launcher.");
    openSettingsModal("stores");
    for (let i = 0; i < 60; i++) {
      const btn = document.querySelector('.st-modal [data-store="steam"]');
      if (btn) {
        const row = btn.closest(".st-store");
        row?.classList.add("is-attention");
        row?.scrollIntoView({ block: "center" });
        btn.focus({ preventScroll: true });
        setTimeout(() => row?.classList.remove("is-attention"), 2600);
        return;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  // ------------------------------------------------------------ Eventos
  root.addEventListener("click", async (e) => {
    if (!st) return;
    const t = e.target;
    const tab = t.closest("button[data-tab]");
    if (tab) return switchTab(tab.dataset.tab);
    const open2 = t.closest("[data-open]");
    if (open2 && open2.dataset.open !== st.id) return open(open2.dataset.open);
    const shot = t.closest("[data-shot]");
    if (shot) return openLightbox(Number(shot.dataset.shot));
    const vid = t.closest("[data-video]");
    if (vid) return window.electronAPI.openExternal(`https://www.youtube.com/watch?v=${encodeURIComponent(vid.dataset.video)}`);
    const steam = t.closest("[data-steam]");
    if (steam) {
      e.stopPropagation();
      return window.electronAPI.openExternal(steam.dataset.steam);
    }
    const ext = t.closest("[data-ext]");
    if (ext) return window.electronAPI.openExternal(ext.dataset.ext);
    const rateBtn = t.closest("[data-rate]");
    if (rateBtn && draft) {
      const n = Number(rateBtn.dataset.rate);
      draft.score = n;
      root.querySelectorAll(".gp-rate-star").forEach((b) => b.classList.toggle("is-on", Number(b.dataset.rate) <= n));
      const label = root.querySelector(".gp-rate-label");
      if (label) label.textContent = ["Elige tu nota", "Malo", "Flojo", "Está bien", "Muy bueno", "Imprescindible"][n];
      const save = root.querySelector('[data-act="rev-save"]');
      if (save) save.disabled = false;
      return;
    }
    const rev = t.closest("[data-reveal]");
    if (rev) {
      const n = rev.dataset.reveal;
      if (achView.revealed.has(n)) achView.revealed.delete(n);
      else achView.revealed.add(n);
      return paintTab();
    }
    const f = t.closest("[data-ach-filter]");
    if (f) {
      achView.filter = f.dataset.achFilter;
      return paintTab();
    }
    const src = t.closest("[data-mod-src]");
    if (src && src.dataset.modSrc !== st.mods.source) {
      st.mods.source = src.dataset.modSrc;
      st.mods.query = "";
      return loadMods(seq);
    }

    const actEl = t.closest("[data-act]");
    if (!actEl) {
      if (!t.closest(".gp-more")) closeMenus();
      return;
    }
    const act = actEl.dataset.act;
    const id = st.id;
    if (act !== "menu") closeMenus();
    switch (act) {
      case "back":
        return back();
      case "menu": {
        const menu = actEl.parentElement.querySelector(".gp-menu");
        if (menu) menu.hidden = !menu.hidden;
        return;
      }
      case "play":
        return launchGame(id);
      case "download":
        return downloadGame(id);
      case "link":
        return setExecutable(id);
      case "unlink":
        return confirmUnlink(id);
      case "add": {
        actEl.disabled = true;
        await addFromJson(st.game);
        return refresh();
      }
      case "complete":
        await markCompleted(id);
        return;
      case "return":
        await returnToLibrary(id);
        return;
      case "platinum":
        return togglePlatinum(id);
      case "aynthor": {
        const on = !st.game.aynThor;
        if (!(await window.electronAPI.setAynThor(id, on).catch(() => false))) return showNotification("No se ha podido guardar.", "error");
        showNotification(on ? `${st.game.name}: para jugar en el Ayn Thor.` : `${st.game.name}: quitado del Ayn Thor.`);
        await loadLibrary();
        return;
      }
      case "saga-in":
        return openAddToSagaModal(id);
      case "saga-out":
        return removeGameFromItsSaga(id);
      case "sortkey":
        return openSortKeyEditor(id);
      case "remove":
        return removeFromLibrary(id);
      case "plat-manual": {
        const ok = await confirmDialog({
          title: "¿Marcar como platino?",
          text: `Pasa a Juegos pasados con la corona. Hazlo solo si de verdad tienes los ${st.ach?.total || ""} logros.`,
          confirmText: "Marcar platino",
          iconName: "crown",
        });
        if (!ok) return;
        if (await window.electronAPI.setPlatinum(st.game.id, "manual").catch(() => false)) {
          showNotification(`${st.game.name}: platino marcado.`);
          await loadLibrary();
          paintTab();
        }
        return;
      }
      case "ach-hidden":
        achView.showHidden = !achView.showHidden;
        if (!achView.showHidden) achView.revealed.clear();
        return paintTab();
      case "ach-retry":
        st.ach = null;
        paintTab();
        return loadAchievements(seq, true);
      case "link-steam":
        return linkSteam();
      case "login":
        return window.Community?.openAuth("login", "Entra para reseñar juegos.");
      case "rev-save":
        return saveReview(draft?.score || 0);
      case "rev-edit":
        revEditing = true;
        draft = { score: st.reviews?.mine?.score || draft?.score || 0, comment: st.reviews?.mine?.comment || "" };
        paintReviews();
        return root.querySelector(".gp-rev-text")?.focus();
      case "rev-cancel":
        revEditing = false;
        draft = null;
        return paintReviews();
      case "rev-delete": {
        const ok = await confirmDialog({ title: "¿Borrar tu reseña?", text: "Se quitan tu nota y tu comentario.", confirmText: "Borrar", danger: true });
        if (ok) saveReview(0);
        return;
      }
      case "rev-more":
        actEl.disabled = true;
        return loadReviews(seq, st.reviews?.reviews?.length || 0);
      case "rev-moderate": {
        const ok = await confirmDialog({ title: "¿Quitar este comentario?", text: "La nota se queda.", confirmText: "Quitar", danger: true });
        if (!ok) return;
        const res = await window.electronAPI.cloud("moderateReview", st.reviews.gameId, Number(actEl.dataset.user));
        if (!res.ok) return showNotification(res.error, "error");
        st.reviews = null;
        return paintReviews();
      }
      case "mods-more":
        st.mods.page++;
        return loadMods(seq, { append: true });
      case "mods-retry":
        st.mods.error = false;
        st.mods.data = null;
        return paintMods(root.querySelector(".gp-body"));
      case "nexus-change":
        return changeNexusGame();
    }
  });

  root.addEventListener("change", (e) => {
    if (!st) return;
    if (e.target.matches("[data-ach-sort]")) {
      achView.sort = e.target.value;
      paintTab();
    } else if (e.target.matches("[data-mod-sort]")) {
      st.mods.sort = e.target.value;
      loadMods(seq);
    }
  });

  let modQ = 0;
  root.addEventListener("input", (e) => {
    if (!st || !e.target.matches("[data-mod-q]")) return;
    clearTimeout(modQ);
    modQ = setTimeout(() => {
      st.mods.query = e.target.value.trim();
      loadMods(seq);
    }, 400);
  });

  root.addEventListener("keydown", (e) => {
    const rev = e.target.closest?.("[data-reveal]");
    if (rev && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      rev.click();
      return;
    }
    const mod = e.target.closest?.(".gp-mod[data-ext]");
    if (mod && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      window.electronAPI.openExternal(mod.dataset.ext);
    }
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".gp-more")) closeMenus();
  });

  // Esc y el botón "atrás" del ratón vuelven
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isActive() || lb || Swal.isVisible()) return;
    if (document.querySelector(".sp-full.is-open")) return;
    if (e.target.closest?.("input, textarea, select")) return e.target.blur();
    back();
  });
  window.addEventListener("mouseup", (e) => {
    if (e.button === 3 && isActive() && !Swal.isVisible()) {
      e.preventDefault();
      back();
    }
  });

  // La sesión cambia: la reseña propia depende de ella
  window.electronAPI.onCloudStatus?.(() => {
    if (st?.tab === "reviews" && isActive()) {
      st.reviews = null;
      draft = null;
      paintReviews();
    }
  });

  // Al cambiar de Pestañas a Mitades en Ajustes
  function setModo(m) {
    document.body.dataset.ficha = m === "mitades" ? "mitades" : "pestanas";
    if (st && isActive()) render();
  }

  window.GamePage = { open, back, onLeave, refresh, refreshPlay, setModo };
})();
