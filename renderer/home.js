// =====================================================================
// Inicio
// =====================================================================
// La rueda con las portadas de lo último que has jugado. La elegida llena la
// pantalla con su arte y se juega desde ahí. Abajo a la derecha, a qué
// juegan tus amigos y el juego gratis del momento.
//
// Usa: libraryGamesCache, completedGamesCache, playingNow, coverOf,
// launchGame, downloadGame, fraseJuego, Rueda y Arte (ojo.js).
(() => {
  "use strict";

  const root = document.getElementById("homeRoot");
  if (!root) return;
  const esc = (s) => escapeHtml(String(s ?? ""));
  const EN_LA_RUEDA = 12;
  let lista = []; // los juegos de la rueda
  let elegido = null; // id del juego
  let seq = 0;
  let freeCache = null;

  const allGames = () => [...libraryGamesCache, ...completedGamesCache];

  // Lo último jugado; si es poco, se completa con lo que tienes sin estrenar.
  function juegos() {
    const live = (g) => (playingNow.has(String(g.id)) ? 1 : 0);
    const todos = allGames();
    const jugados = todos
      .filter((g) => g.lastPlayed || live(g))
      .sort((a, b) => live(b) - live(a) || (b.lastPlayed || 0) - (a.lastPlayed || 0))
      .slice(0, EN_LA_RUEDA);
    if (jugados.length >= 7) return jugados;
    const puestos = new Set(jugados.map((g) => g.id));
    const resto = todos.filter((g) => !puestos.has(g.id)).sort((a, b) => (canPlay(b) ? 1 : 0) - (canPlay(a) ? 1 : 0) || (b.addedAt || 0) - (a.addedAt || 0));
    return [...jugados, ...resto.slice(0, 7 - jugados.length)];
  }

  function render() {
    lista = juegos();
    if (!lista.some((g) => String(g.id) === String(elegido))) elegido = lista[0]?.id ?? null;
    if (playingNow.size && lista[0] && playingNow.has(String(lista[0].id))) elegido = lista[0].id;
    if (!lista.length) {
      root.innerHTML = `
        <div class="hm o">
          <section class="hm-info is-vacio">
            <h1>Todos tus juegos en un sitio</h1>
            <p>Importa lo que tienes instalado o busca juegos en Descubrir.</p>
            <div class="o-acc">
              <button type="button" class="sl-btn sl-btn-primary o-jugar" data-import>Importar instalados</button>
              <button type="button" class="o-link" data-go="popular">Ir a Descubrir</button>
            </div>
          </section>
          <div class="hm-abajo"></div>
        </div>`;
    } else if (!root.querySelector(".hm-info:not(.is-vacio)")) {
      root.innerHTML = `
        <div class="hm o">
          <div class="hm-fondos" aria-hidden="true"></div>
          <div class="hm-velo" aria-hidden="true"></div>
          <section class="hm-info" aria-live="polite"></section>
          <div class="hm-abajo"></div>
        </div>`;
    }
    window.Rueda?.pinta();
    pintaElegido();
    pintaAbajo();
    loadFree();
  }

  const juego = () => lista.find((g) => String(g.id) === String(elegido));

  function pintaElegido() {
    const g = juego();
    const info = root.querySelector(".hm-info");
    if (!g || !info) return;
    const live = playingNow.has(String(g.id));
    const accion = g.notInstalled
      ? `<button type="button" class="sl-btn sl-btn-primary o-jugar" data-download="${esc(g.id)}">Descargar</button>`
      : canPlay(g)
        ? `<button type="button" class="sl-btn sl-btn-primary o-jugar" data-play="${esc(g.id)}">${live ? "Jugando" : "Jugar"}</button>`
        : "";
    info.innerHTML = `
      <h1 class="hm-logo" data-logo="${esc(g.id)}">${esc(g.name)}</h1>
      <p>${esc(fraseJuego(g))}</p>
      <div class="o-acc">
        ${accion}
        <button type="button" class="o-link" data-open="${esc(g.id)}">Ver ficha</button>
      </div>`;
    window.Arte.rellena(info, [g]);
    fondo(g);
  }

  // El arte del juego elegido, con un fundido sobre el anterior
  async function fondo(g) {
    const my = ++seq;
    const caja = root.querySelector(".hm-fondos");
    if (!caja || caja.dataset.id === String(g.id)) return;
    const a = await window.Arte.ancho(g);
    if (my !== seq || !a || !caja.isConnected) return;
    caja.dataset.id = String(g.id);
    const im = new Image();
    im.src = a.url;
    im.className = a.portada ? "is-portada" : "";
    im.style.objectPosition = `${a.foco}% 50%`;
    await im.decode().catch(() => {});
    if (my !== seq) return;
    caja.append(im);
    requestAnimationFrame(() => requestAnimationFrame(() => im.classList.add("is-on")));
    setTimeout(() => {
      while (caja.children.length > 1 && caja.lastElementChild === im) caja.firstElementChild.remove();
    }, 700);
  }

  // ------------------------------------------------------------ Abajo
  const STORES = { steam: "Steam", epic: "Epic", gog: "GOG" };
  function queda(ms) {
    const h = Math.floor(ms / 3600000);
    if (h < 1) return "Queda menos de una hora.";
    if (h < 48) return h === 1 ? "Queda 1 hora." : `Quedan ${h} horas.`;
    return `Quedan ${Math.floor(h / 24)} días.`;
  }

  function pintaAbajo() {
    const box = root.querySelector(".hm-abajo");
    if (!box) return;
    const amigos = (window.Community?.friendsNow?.() || []).filter((f) => f.online && f.playing).slice(0, 3);
    const gratis = (freeCache?.items || []).find((x) => !x.upcoming && (!x.end || x.end > Date.now()));
    box.innerHTML =
      amigos.map((f) => `<button type="button" data-profile="${esc(f.username)}"><b>${esc(f.username)}</b> juega a ${esc(f.playing.name)}</button>`).join("") +
      (gratis ? `<button type="button" data-free>Gratis en ${STORES[gratis.store] || ""}: <b>${esc(gratis.title)}</b>. ${gratis.end ? queda(gratis.end - Date.now()) : ""}</button>` : "");
  }

  async function loadFree() {
    if (freeCache && Date.now() - freeCache.at < 30 * 60 * 1000) return;
    const r = await window.electronAPI.freeGames().catch(() => null);
    freeCache = { at: Date.now(), items: r?.items || [] };
    pintaAbajo();
  }

  root.addEventListener("click", (e) => {
    const t = e.target;
    const play = t.closest("[data-play]");
    if (play) return launchGame(play.dataset.play);
    const dl = t.closest("[data-download]");
    if (dl) return downloadGame(dl.dataset.download);
    const go = t.closest("[data-go]");
    if (go) return showSection(go.dataset.go);
    if (t.closest("[data-import]")) return openImportModal();
    if (t.closest("[data-free]")) return window.FreeGames?.open();
    if (t.closest("[data-profile]")) return; // lo abre social.js
    const open = t.closest("[data-open]");
    if (open) return window.GamePage?.open(open.dataset.open);
  });

  // Girar con la rueda del ratón o las flechas en cualquier sitio de Inicio
  let ultimo = 0;
  root.addEventListener(
    "wheel",
    (e) => {
      if (performance.now() - ultimo < 140 || Math.abs(e.deltaY) < 8) return;
      ultimo = performance.now();
      window.Rueda.mueve(Math.sign(e.deltaY));
    },
    { passive: true }
  );
  document.addEventListener("keydown", (e) => {
    if (!isActive() || Swal.isVisible() || e.target.closest?.("input, textarea, select, .rueda, .sp-full")) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      window.Rueda.mueve(e.key === "ArrowDown" ? 1 : -1);
    }
  });

  window.Rueda.registra("home", () =>
      lista.length
        ? {
            items: lista.map((g) => ({ id: g.id, titulo: g.name, html: `<img src="${esc(coverOf(g))}" alt="${esc(g.name)}" onerror="this.onerror=null;this.src=noCoverSvg(this.alt)">` })),
            on: elegido,
            clase: "is-portadas",
            cx: -70,
            radio: 655,
            giro: -30,
            paso: 25,
            angulos: [0, 25, 43.5, 62],
            circular: lista.length >= 7,
            lleno: true,
            repite: true,
            onPick(id, misma) {
              if (misma) return window.GamePage?.open(id);
              elegido = lista.find((g) => String(g.id) === String(id)).id;
              pintaElegido();
            },
          }
        : { items: [], on: null, cx: -70, giro: -30, lleno: true }
  );

  const isActive = () => document.getElementById("home")?.classList.contains("active");
  window.Home = {
    onShow: render,
    refresh: () => isActive() && render(),
    refreshFriends: () => isActive() && pintaAbajo(),
  };
  if (isActive()) render();
})();
