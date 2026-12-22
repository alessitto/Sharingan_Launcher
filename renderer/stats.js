// =====================================================================
// Estadísticas y resumen del año
// =====================================================================
// Todo sale del tiempo jugado que ya mide playtime.js:
//   playLog   segundos por día (desde la 4.1, exacto)
//   playDays  días jugados (los de antes de la 4.1): el tiempo que no está
//             en playLog se reparte a partes iguales entre esos días y se
//             avisa de que es aproximado.
// Torres: una columna por mes y dentro, apilados, los juegos con su arte: lo
// alto que es cada trozo son sus horas. "Tu año en imagen" dibuja lo mismo
// para compartir.
// "Tu Spotify" (4.3.3): artistas y canciones que más escuchas, solo si hay
// Spotify conectado y tiene algo que enseñar (si no, ni sale).
(() => {
  "use strict";

  const root = document.getElementById("statsRoot");
  if (!root) return;
  const esc = (s) => escapeHtml(String(s ?? ""));
  const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const MONTHS_LONG = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const WEEK = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  const WEEK_LONG = ["los lunes", "los martes", "los miércoles", "los jueves", "los viernes", "los sábados", "los domingos"];
  let period = String(new Date().getFullYear());
  const SP_RANGES = [
    ["short_term", "4 semanas"],
    ["medium_term", "6 meses"],
    ["long_term", "Siempre"],
  ];
  let spRange = "short_term";
  let spSeq = 0;
  let spItems = []; // lo pintado en "Tu Spotify" (para ponerlo al pulsar)

  const allGames = () => [...libraryGamesCache, ...completedGamesCache];
  const hours = (s) => s / 3600;
  const fmtH = (s) => (s >= 36000 ? `${Math.round(hours(s)).toLocaleString("es-ES")} h` : s >= 3600 ? `${String(Math.round(hours(s) * 10) / 10).replace(".", ",")} h` : `${Math.round(s / 60)} min`);

  // Segundos por día de un juego (con el reparto aproximado de lo antiguo)
  function daysOf(g) {
    const map = {};
    let logged = 0;
    for (const [d, s] of Object.entries(g.playLog || {})) {
      map[d] = Number(s) || 0;
      logged += map[d];
    }
    let approx = false;
    const rest = Math.max(0, (g.playSecs || 0) - logged);
    const missing = (g.playDays || []).filter((d) => !(d in map));
    if (rest > 60 && missing.length) {
      approx = true;
      for (const d of missing) map[d] = rest / missing.length;
    }
    return { map, approx };
  }

  const inPeriod = (day) => period === "all" || day.startsWith(period);

  function compute() {
    let total = 0;
    let approx = false;
    const byMonth = new Map(); // "AAAA-MM" -> s
    const monthGame = new Map(); // "AAAA-MM" -> Map(juego -> s)
    const byWeekday = Array(7).fill(0);
    const byGame = [];
    const byGenre = new Map();
    const daySet = new Set();
    for (const g of allGames()) {
      const { map, approx: ap } = daysOf(g);
      let s = 0;
      for (const [d, v] of Object.entries(map)) {
        if (!inPeriod(d) || !(v > 0)) continue;
        s += v;
        daySet.add(d);
        const mes = d.slice(0, 7);
        byMonth.set(mes, (byMonth.get(mes) || 0) + v);
        if (!monthGame.has(mes)) monthGame.set(mes, new Map());
        monthGame.get(mes).set(g, (monthGame.get(mes).get(g) || 0) + v);
        const wd = (new Date(`${d}T12:00:00`).getDay() + 6) % 7;
        byWeekday[wd] += v;
      }
      if (!(s > 0)) continue;
      if (ap) approx = true;
      total += s;
      byGame.push({ g, s });
      for (const gen of g.genres || []) if (gen?.name) byGenre.set(gen.name, (byGenre.get(gen.name) || 0) + s);
    }
    byGame.sort((a, b) => b.s - a.s);
    // Racha más larga de días seguidos
    const sorted = [...daySet].sort();
    let best = 0;
    let run = 0;
    let prev = null;
    for (const d of sorted) {
      const t = new Date(`${d}T12:00:00`).getTime();
      run = prev != null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = t;
    }
    const inYear = (ms) => ms && (period === "all" || new Date(ms).getFullYear() === Number(period));
    const done = completedGamesCache.filter((g) => inYear(g.completedAt));
    const plats = completedGamesCache.filter((g) => g.isPlatinum && inYear(g.platinumAt || g.completedAt));
    return { total, approx, byMonth, monthGame, byWeekday, byGame, byGenre, days: daySet.size, streak: best, done, plats };
  }

  function years() {
    const ys = new Set([new Date().getFullYear()]);
    for (const g of allGames()) for (const d of Object.keys(daysOf(g).map)) ys.add(Number(d.slice(0, 4)));
    return [...ys].filter(Boolean).sort((a, b) => b - a);
  }

  // ------------------------------------------------------------ Torres
  // Las columnas: los meses del año o, desde siempre, cada mes desde que
  // empezaste (si son más de 18, cada año).
  function columnas(d) {
    const de = (keys, corto, largo) => {
      const juegos = new Map();
      for (const k of keys) for (const [g, v] of d.monthGame.get(k) || []) juegos.set(g, (juegos.get(g) || 0) + v);
      return { corto, largo, v: [...juegos.values()].reduce((a, b) => a + b, 0), juegos: [...juegos].sort((a, b) => b[1] - a[1]) };
    };
    const nombre = (k) => `${MONTHS_LONG[Number(k.slice(5)) - 1]} de ${k.slice(0, 4)}`;
    if (period !== "all") return MONTHS.map((m, i) => de([`${period}-${String(i + 1).padStart(2, "0")}`], m, MONTHS_LONG[i]));
    const con = [...d.byMonth.keys()].sort();
    const now = new Date();
    const meses = [];
    for (let y = Number(con[0]?.slice(0, 4)) || now.getFullYear(), m = Number(con[0]?.slice(5)) || 1; y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth() + 1); m === 12 ? (y++, (m = 1)) : m++)
      meses.push(`${y}-${String(m).padStart(2, "0")}`);
    if (meses.length <= 18) return meses.map((k) => de([k], `${MONTHS[Number(k.slice(5)) - 1]}${k.endsWith("-01") || k === meses[0] ? ` ${k.slice(0, 4)}` : ""}`, nombre(k)));
    return [...new Set(meses.map((k) => k.slice(0, 4)))].map((y) => de(meses.filter((k) => k.startsWith(y)), y, y));
  }

  // Dónde cabe el total (ocupa 3 columnas de 12): sobre las torres más bajas.
  // Si no cabe en ningún lado, las torres se quedan más bajas.
  function sitioDelTotal(cols, max) {
    const n = cols.length;
    const ancho = Math.min(n, Math.ceil(n / 4));
    let mejor = { i: 0, alto: Infinity };
    for (let i = 0; i + ancho <= n; i++) {
      const alto = Math.max(...cols.slice(i, i + ancho).map((c) => c.v)) / max;
      if (alto < mejor.alto - 0.001) mejor = { i, alto };
    }
    return { left: (mejor.i / n) * 100, techo: mejor.alto > 0.6 ? 0.62 : 1 };
  }

  const frase = (d) => {
    const t = [`${period === "all" ? "jugadas" : `jugadas en ${period}`}, repartidas en ${d.days} ${d.days === 1 ? "día" : "días"}.`];
    if (d.streak > 1) t.push(`Tu racha más larga, ${d.streak} días.`);
    return t.join(" ");
  };

  function render() {
    const d = compute();
    const periodos = [...years().slice(0, 5).map((y) => [String(y), String(y)]), ["all", "Siempre"]];
    const elegir = `<div class="o-tabs" role="tablist" aria-label="Periodo">${periodos
      .map(([k, l]) => `<button type="button" role="tab" class="${k === period ? "is-on" : ""}" aria-selected="${k === period}" data-period="${k}">${l}</button>`)
      .join("")}</div>`;
    if (!d.total) {
      root.innerHTML = `
        <div class="o to-vacio">
          <h1>Sin horas ${period === "all" ? "todavía" : `en ${period}`}</h1>
          <p>El launcher cuenta solo el tiempo de los juegos que abres. Juega un rato y vuelve.</p>
          ${elegir}
          <div class="st-tip" hidden></div>
        </div>`;
      return;
    }
    const cols = columnas(d);
    const max = Math.max(...cols.map((c) => c.v), 1);
    const sitio = sitioDelTotal(cols, max);
    const favDay = d.byWeekday.indexOf(Math.max(...d.byWeekday));
    const maxDay = Math.max(...d.byWeekday, 1);
    const top = d.byGame.slice(0, 8);
    const genres = [...d.byGenre.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const barras = (rows) => {
      const m = Math.max(...rows.map((r) => r.v), 1);
      return `<div class="to-filas">${rows
        .map(
          (r) => `<${r.open ? `button type="button" data-open="${esc(r.open)}"` : "div"} class="to-fila"><span>${esc(r.label)}</span><i><em style="width:${Math.max(1, (r.v / m) * 100)}%"></em></i><b>${esc(fmtH(r.v))}</b></${r.open ? "button" : "div"}>`
        )
        .join("")}</div>`;
    };
    const hechos = [
      d.done.length ? `${d.done.length} ${d.done.length === 1 ? "juego pasado" : "juegos pasados"}` : "",
      d.plats.length ? `${d.plats.length} ${d.plats.length === 1 ? "platino" : "platinos"}` : "",
    ].filter(Boolean);

    root.innerHTML = `
      <div class="o to">
        <section class="to-torres" style="--n:${cols.length};--techo:${sitio.techo}">
          <div class="to-total" style="left:${sitio.techo < 1 ? 0 : sitio.left}%">
            <h1>${esc(fmtH(d.total))}</h1>
            <p>${esc(frase(d))}</p>
            ${elegir}
          </div>
          ${cols
            .map(
              (c) => `
            <div class="to-mes">
              <b>${c.v ? esc(c.v >= 3600 ? `${Math.round(hours(c.v)).toLocaleString("es-ES")} h` : fmtH(c.v)) : ""}</b>
              <div class="to-torre" style="--h:${c.v / max}">
                ${c.juegos
                  .slice()
                  .reverse()
                  .map(
                    ([g, v]) =>
                      `<button type="button" class="to-trozo${v / max > 0.1 ? " con-logo" : ""}" style="flex-grow:${v}" data-open="${esc(g.id)}" data-tip="${esc(`${g.name}: ${fmtH(v)} en ${c.largo}`)}" aria-label="${esc(`${g.name}: ${fmtH(v)} en ${c.largo}`)}"><img data-ancho="${esc(g.id)}" alt="">${v / max > 0.1 ? `<span data-logo="${esc(g.id)}">${esc(g.name)}</span>` : ""}</button>`
                  )
                  .join("")}
              </div>
              <span>${esc(c.corto)}</span>
            </div>`
            )
            .join("")}
        </section>
        <section class="to-mas">
          <div>
            <h2>Lo que más has jugado</h2>
            ${barras(top.map(({ g, s }) => ({ v: s, label: g.name, open: g.id })))}
          </div>
          <div>
            <h2>Juegas más ${WEEK_LONG[favDay]}</h2>
            <div class="to-semana">${d.byWeekday
              .map((v, i) => `<div data-tip="${esc(`${WEEK_LONG[i][0].toUpperCase()}${WEEK_LONG[i].slice(1)}: ${v ? fmtH(v) : "nada"}`)}"><i style="--h:${v / maxDay}"></i><span>${WEEK[i]}</span></div>`)
              .join("")}</div>
          </div>
          ${genres.length ? `<div><h2>Por género</h2>${barras(genres.map(([n, v]) => ({ v, label: generoEs(n) })))}</div>` : ""}
          <div class="to-hechos">
            <h2>${d.byGame.length} ${d.byGame.length === 1 ? "juego distinto" : "juegos distintos"}</h2>
            ${hechos.length ? `<p>${hechos.join(" y ")}${period === "all" ? "" : ` en ${period}`}.</p>` : ""}
            ${d.approx ? `<p class="to-gris">Las horas de antes de la versión 4.1 están repartidas por igual entre los días en que jugaste, así que son aproximadas.</p>` : ""}
            <button type="button" class="sl-btn sl-btn-primary o-jugar is-media" data-wrapped>${period === "all" ? "Guardar en una imagen" : `Guardar tu ${period} en una imagen`}</button>
          </div>
        </section>
        <section class="to-sp" hidden></section>
        <div class="st-tip" hidden></div>
      </div>`;
    window.Arte.rellena(root, d.byGame.map((x) => x.g));
    paintSpotify();
  }

  // ------------------------------------------------------------ Tu Spotify
  async function paintSpotify() {
    const seq = ++spSeq;
    const S = window.SpotifyUI;
    const guest = document.body.classList.contains("is-guest");
    const res = !guest && S?.connected?.() ? await S.top(spRange) : null;
    const box = root.querySelector(".to-sp");
    if (seq !== spSeq || !box) return;
    const artists = res?.ok ? res.artists || [] : [];
    const tracks = res?.ok ? res.tracks || [] : [];
    // Sin Spotify, sin permiso o sin nada que enseñar: no sale (si cambia de
    // periodo y no hay nada, se queda la tarjeta con el aviso)
    const empty = !artists.length && !tracks.length;
    if (!res?.ok || res.needsScope || (empty && !box.dataset.shown)) {
      box.hidden = true;
      return;
    }
    box.dataset.shown = "1";
    spItems = [...artists, ...tracks];
    const row = (t, i) => `
      <button type="button" class="to-sp-fila" data-sp-item="${i}" title="Poner en Spotify">
        <span class="to-sp-img${t.kind === "artist" ? " is-round" : ""}">${t.thumb ? `<img src="${esc(t.thumb)}" alt="" loading="lazy">` : ""}</span>
        <span><b>${esc(t.name)}</b>${t.kind === "artist" ? "" : `<small>${esc(t.artists)}</small>`}</span>
      </button>`;
    box.innerHTML = `
      <div class="to-sp-cab">
        <h2>Lo que más escuchas</h2>
        <div class="o-tabs" role="tablist">${SP_RANGES.map(
          ([k, label]) => `<button type="button" class="${k === spRange ? "is-on" : ""}" data-sp-range="${k}" role="tab" aria-selected="${k === spRange}">${label}</button>`
        ).join("")}</div>
      </div>
      ${
        empty
          ? `<p class="to-gris">Todavía no hay nada en este periodo.</p>`
          : `<div class="to-sp-cols"><div>${artists.map((t, i) => row(t, i)).join("")}</div><div>${tracks.map((t, i) => row(t, artists.length + i)).join("")}</div></div>`
      }`;
    box.hidden = false;
  }

  root.addEventListener("click", (e) => {
    const r = e.target.closest("[data-sp-range]");
    if (r) {
      spRange = r.dataset.spRange;
      return paintSpotify();
    }
    const it = e.target.closest("[data-sp-item]");
    if (it) window.SpotifyUI?.play(spItems[Number(it.dataset.spItem)]);
  });

  // ------------------------------------------------------------ Tu año (imagen)
  // Las mismas torres de la pantalla, para compartir.
  async function wrapped() {
    const d = compute();
    const W = 1080;
    const H = 1350;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d");
    const css = getComputedStyle(document.documentElement);
    const v = (n, fb) => css.getPropertyValue(n).trim() || fb;
    const fg = v("--washi-50", "#fafafa");
    const muted = v("--ink-300", "#999");
    const letra = v("--letra", "sans-serif");
    const font = (w, s) => `${w} ${s}px ${letra}`;
    await Promise.all([900, 700, 500].map((w) => document.fonts.load(font(w, 40)).catch(() => {})));
    const title = period === "all" ? "Mis horas en Sharingan" : `Mi ${period} en Sharingan`;

    x.fillStyle = v("--ink-950", "#0d0d0d");
    x.fillRect(0, 0, W, H);

    // Torres, a todo lo ancho
    const cols = columnas(d);
    const max = Math.max(...cols.map((k) => k.v), 1);
    const w = W / cols.length;
    const suelo = H - 130;
    const alto = 700;
    const arte = new Map();
    await Promise.all(
      d.byGame.map(async ({ g }) => {
        const a = await window.Arte.ancho(g);
        arte.set(g, { im: a && (await loadImg(a.url)), foco: a?.foco ?? 50 });
      })
    );
    cols.forEach((k, i) => {
      let y = suelo;
      for (const [g, s] of k.juegos) {
        const h = (s / max) * alto;
        y -= h;
        const { im, foco } = arte.get(g) || {};
        x.fillStyle = v("--ink-800", "#222");
        x.fillRect(i * w, y, w - 2, h - 2);
        if (im && h > 3) {
          const e = Math.max(w / im.width, h / im.height);
          const sw = w / e;
          const sh = h / e;
          x.drawImage(im, (im.width - sw) * (foco / 100), (im.height - sh) / 2, sw, sh, i * w, y, w - 2, h - 2);
        }
      }
      if (k.v) {
        x.fillStyle = fg;
        x.font = font(800, 26);
        x.fillText(`${Math.round(hours(k.v))} h`, i * w + 6, y - 12);
      }
      x.fillStyle = muted;
      x.font = font(600, 26);
      x.fillText(clip(x, k.corto, w - 8), i * w + 6, suelo + 36);
    });

    // Lo que dice
    x.fillStyle = fg;
    x.font = font(900, 210);
    x.fillText(fmtH(d.total), 44, 240);
    x.font = font(600, 40);
    x.fillText(title, 50, 310);
    x.fillStyle = muted;
    x.font = font(500, 34);
    const linea = [`${d.days} ${d.days === 1 ? "día" : "días"}`, d.streak > 1 ? `una racha de ${d.streak}` : "", d.plats.length ? `${d.plats.length} ${d.plats.length === 1 ? "platino" : "platinos"}` : ""].filter(Boolean);
    x.fillText(linea.length > 1 ? `${linea.slice(0, -1).join(", ")} y ${linea.at(-1)}` : linea[0], 50, 358);
    x.fillText(clip(x, `Sobre todo, ${d.byGame[0].g.name}`, W - 100), 50, 402);
    x.font = font(500, 28);
    x.fillText("Sharingan Launcher", 50, H - 34);

    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `${title}.png`;
    a.click();
    showNotification("Imagen creada: elige dónde guardarla.");
  }

  function clip(x, text, max) {
    let t = String(text);
    while (x.measureText(t).width > max && t.length > 3) t = t.slice(0, -2);
    return t === text ? t : `${t.trimEnd()}…`;
  }
  function loadImg(src) {
    return new Promise((res) => {
      if (!src) return res(null);
      const i = new Image();
      i.crossOrigin = "anonymous";
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = src;
    });
  }

  // ------------------------------------------------------------ Eventos
  root.addEventListener("click", (e) => {
    if (e.target.closest("[data-wrapped]")) return wrapped().catch(() => showNotification("No se ha podido crear la imagen.", "error"));
    const per = e.target.closest("[data-period]");
    if (per) {
      period = per.dataset.period;
      return render();
    }
    const open = e.target.closest("[data-open]");
    if (open) window.GamePage?.open(open.dataset.open);
  });
  // Tooltip de las barras
  root.addEventListener("pointermove", (e) => {
    const tip = root.querySelector(".st-tip");
    const el = e.target.closest("[data-tip]");
    if (!tip) return;
    if (!el) return (tip.hidden = true);
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    tip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 10)}px`;
    tip.style.top = `${e.clientY + 18}px`;
  });
  root.addEventListener("pointerleave", () => {
    const tip = root.querySelector(".st-tip");
    if (tip) tip.hidden = true;
  });

  const isActive = () => document.getElementById("stats")?.classList.contains("active");
  window.Stats = { onShow: render, refresh: () => isActive() && render() };
})();
