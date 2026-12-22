// =====================================================================
// Juegos gratis: página dentro de Descubrir
// =====================================================================
// Los datos los trae freegames.js (main) al arrancar y cada hora; aquí se
// pintan, se quitan los que terminan (cada minuto se recalcula) y el botón
// "Gratis" de Descubrir lleva la cuenta de los que hay ahora. Cuando sale
// uno nuevo se avisa con la notificación del launcher.
(function () {
  const STORES = { steam: "Steam", epic: "Epic Games", gog: "GOG" };
  let list = { items: [], fetchedAt: 0, stores: {} };
  let loading = false;

  const root = () => document.getElementById("freeRoot");
  const active = () => list.items.filter((x) => !x.end || x.end > Date.now());
  const nowFree = () => active().filter((x) => !x.upcoming || (x.start && x.start <= Date.now()));
  const soon = () => active().filter((x) => x.upcoming && !(x.start && x.start <= Date.now()));

  function left(ms) {
    const m = Math.max(1, Math.round(ms / 60000));
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    if (h < 48) return h === 1 ? "1 hora" : `${h} horas`;
    return `${Math.floor(h / 24)} días`;
  }
  const money = (n) => (n ? n.toLocaleString("es-ES", { style: "currency", currency: "EUR" }) : "");
  const esc = (t) => escapeHtml(String(t ?? ""));

  // "hoy a las 17:00", "mañana a las 17:00", "el jueves a las 17:00", "el 3 de enero"
  function cuando(t) {
    const d = new Date(t);
    const hora = `a las ${d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`;
    const hoy = new Date().setHours(0, 0, 0, 0);
    const dias = Math.round((new Date(t).setHours(0, 0, 0, 0) - hoy) / 86400000);
    if (dias <= 0) return `hoy ${hora}`;
    if (dias === 1) return `mañana ${hora}`;
    if (dias < 7) return `el ${d.toLocaleDateString("es-ES", { weekday: "long" })} ${hora}`;
    return `el ${d.toLocaleDateString("es-ES", { day: "numeric", month: "long" })}`;
  }

  // En la rueda, las tiendas
  let tienda = "";
  const deTienda = (x) => !tienda || x.store === tienda;
  window.Rueda.registra("free", () => ({
    items: [
      { id: "", label: "Todas" },
      { id: "epic", label: "Epic" },
      { id: "steam", label: "Steam" },
      { id: "gog", label: "GOG" },
    ],
    on: tienda,
    onPick(id) {
      tienda = id;
      render();
    },
  }));

  function card(x) {
    return `
      <article class="fg">
        <button type="button" class="fg-arte" data-url="${esc(x.url)}" tabindex="-1" aria-hidden="true">${x.image ? `<img src="${esc(x.image)}" alt="" onerror="this.remove()">` : ""}</button>
        <h2>${esc(x.title)}</h2>
        <p>${x.price ? `Antes <s>${money(x.price)}</s>. ` : ""}En ${STORES[x.store]}. <b>${x.end ? `Hasta ${cuando(x.end)}.` : "Por tiempo limitado."}</b></p>
        <button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-url="${esc(x.url)}">${x.giveaway ? "Reclamar en GOG" : "Conseguir"}</button>
      </article>`;
  }

  function render() {
    updateButton();
    const el = root();
    if (!el) return;
    const now = nowFree().filter(deTienda);
    const next = soon().filter(deTienda);
    const failed = Object.entries(list.stores || {}).filter(([, v]) => v && v.ok === false).map(([k]) => STORES[k]);
    el.innerHTML = `
      <div class="o">
        <h1>Juegos gratis</h1>
        <p class="fg-sub">${
          loading ? "Buscando…" : failed.length ? `${failed.join(" y ")} no responde ahora. <button type="button" class="o-link" data-refresh>Volver a mirar</button>` : "Consíguelos antes de la fecha y son tuyos para siempre."
        }</p>
        ${now.length ? `<div class="fg-lista">${now.map(card).join("")}</div>` : `<div class="o-nada"><h2>Ahora no hay ninguno</h2><p>Te avisamos en cuanto salga uno.</p></div>`}
        ${next
          .map(
            (x) => `
          <button type="button" class="fg-luego" data-url="${esc(x.url)}">
            ${x.image ? `<img src="${esc(x.image)}" alt="" onerror="this.remove()">` : ""}
            <span><b>${esc(x.title)}</b>Gratis desde ${cuando(x.start)} en ${STORES[x.store]}</span>
          </button>`
          )
          .join("")}
        <p class="fg-volver"><button type="button" class="o-link" data-back>Volver a Descubrir</button></p>
      </div>`;
  }

  // La pieza de Descubrir: el juego gratis del momento, con su imagen
  function updateButton() {
    const b = document.getElementById("freeBtn");
    if (!b) return;
    const now = nowFree();
    const x = now.find((y) => y.price && y.image) || now.find((y) => y.image) || now[0];
    const key = x ? `${x.title}|${x.end ? left(x.end - Date.now()) : ""}|${now.length}` : "";
    if (b.dataset.key === key) return;
    b.dataset.key = key;
    b.innerHTML = x
      ? `${x.image ? `<img src="${esc(x.image)}" alt="" onerror="this.remove()">` : ""}<b>${esc(x.title)}, gratis</b><span>En ${STORES[x.store]}.${x.end ? ` Quedan ${left(x.end - Date.now())}.` : ""}</span><u>${now.length > 1 ? `Ver los ${now.length} juegos gratis` : "Ver el juego gratis"}</u>`
      : `<b>Juegos gratis</b><span>Ahora no hay ninguno. Te avisamos en cuanto salga uno.</span><u>Ver lo próximo</u>`;
  }

  async function load(force) {
    loading = !!force;
    if (force) render();
    try {
      list = force ? await window.electronAPI.freeRefresh() : await window.electronAPI.freeGames();
    } catch {}
    loading = false;
    render();
  }

  function open() {
    showSection("free");
    render();
    load(false);
  }

  document.addEventListener("click", (e) => {
    const r = root();
    if (!r || !r.contains(e.target)) return;
    const go = e.target.closest("[data-url]");
    if (go) return window.electronAPI.openExternal(go.dataset.url);
    if (e.target.closest("[data-back]")) return showSection("popular");
    if (e.target.closest("[data-refresh]")) return load(true);
  });

  window.electronAPI.onFreeGames?.((d) => {
    list = d || list;
    render();
  });
  // Uno nuevo: aviso del launcher (no de Windows).
  window.electronAPI.onFreeNew?.((fresh) => {
    if (!Array.isArray(fresh) || !fresh.length) return;
    showNotification(
      fresh.length === 1
        ? `Gratis en ${STORES[fresh[0].store]}: ${fresh[0].title}. Lo tienes en Descubrir > Gratis.`
        : `${fresh.length} juegos gratis nuevos: ${fresh.map((x) => x.title).join(", ")}. Están en Descubrir > Gratis.`
    );
  });
  // Cuenta atrás y lo que termina: cada minuto.
  setInterval(() => (document.getElementById("free")?.classList.contains("active") ? render() : updateButton()), 60 * 1000);
  load(false);

  window.FreeGames = { open, refresh: () => load(true), _list: () => list };
})();
