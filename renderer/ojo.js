// =====================================================================
// La rueda: el disco del borde izquierdo es el menú de cada pantalla
// =====================================================================
// Un mangekyō enorme (o una Poké Ball en el PokéPark) asoma por la
// izquierda y las opciones van alrededor de su borde. Al cambiar de opción
// giran el disco y la lista: el ojo rueda lo mismo que la lista; la Poké
// Ball da una vuelta entera y acaba derecha, con la franja en la elegida.
//
// centro: html que va quieto en el botón de la Poké Ball. cx, cy y disco:
// dónde está el centro del disco y su radio; radio: dónde van las opciones.
//
// Cada pantalla registra la suya con Rueda.registra(sección, fn). fn
// devuelve { items: [{ id, label | html, off }], on, onPick, ... } o null si
// esa pantalla no lleva rueda. Rueda.pinta() la vuelve a pedir.
//
// También: Arte, que busca la imagen ancha y el logotipo de cada juego y
// por dónde recortarla para que se vea lo importante.
(() => {
  "use strict";

  const ASPA =
    "M250 18C345 20 431 100 431 215C431 250 424 280 411 307A169 169 0 0 0 281 84C296 125 305 170 306 217L250 262L194 217C195 140 215 70 250 18Z";

  // El mangekyō del icono. Los colores salen del tema.
  function ojoSvg() {
    return `<svg viewBox="0 0 500 500" aria-hidden="true"><circle cx="250" cy="250" r="249" fill="var(--negro)"/><circle cx="250" cy="250" r="244" fill="var(--red-500)"/><g fill="var(--negro)"><path d="${ASPA}"/><path d="${ASPA}" transform="rotate(120 250 250)"/><path d="${ASPA}" transform="rotate(240 250 250)"/></g><circle cx="250" cy="250" r="45" fill="var(--red-500)"/></svg>`;
  }

  // La Poké Ball: la mitad de arriba, del acento. boton: radio del botón (en
  // el Pokédle es grande y dentro va la silueta).
  let bolas = 0;
  function bolaSvg(boton = 62) {
    const id = `bola${++bolas}`;
    const dentro = boton > 100 ? boton - 15 : boton * 0.72;
    return `<svg viewBox="0 0 500 500" aria-hidden="true"><defs><clipPath id="${id}"><circle cx="250" cy="250" r="241"/></clipPath></defs><circle cx="250" cy="250" r="249" fill="var(--negro)"/><g clip-path="url(#${id})"><rect width="500" height="250" fill="var(--red-500)"/><rect y="250" width="500" height="250" fill="#f4efea"/><rect y="226" width="500" height="48" fill="var(--negro)"/></g><circle cx="250" cy="250" r="${boton}" fill="var(--negro)"/><circle cx="250" cy="250" r="${dentro}" fill="#f4efea"/>${
      boton > 100 ? "" : `<circle cx="250" cy="250" r="${dentro * 0.62}" fill="none" stroke="var(--negro)" stroke-width="5"/>`
    }</svg>`;
  }

  // ------------------------------------------------------------ Rueda
  const registro = new Map();
  let caja = null; // el elemento
  let cfg = null; // lo que se está enseñando
  let giro = 12; // grados del disco
  let clave = ""; // qué opciones hay pintadas

  function monta() {
    if (caja) return caja;
    caja = document.createElement("div");
    caja.className = "rueda";
    caja.innerHTML = `<div class="rueda-disco"></div><div class="rueda-centro"></div><div class="rueda-aro" role="tablist" aria-orientation="vertical"></div>`;
    document.querySelector(".app").prepend(caja);

    caja.addEventListener("click", (e) => {
      const b = e.target.closest(".rueda-op");
      if (b && !b.disabled) elige(b.dataset.id, true);
    });
    // Girar con la rueda del ratón encima del disco
    let acumulado = 0;
    let ultimo = 0;
    caja.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const ahora = performance.now();
        if (ahora - ultimo > 400) acumulado = 0;
        ultimo = ahora;
        acumulado += e.deltaY;
        if (Math.abs(acumulado) < 60) return;
        mueve(Math.sign(acumulado));
        acumulado = 0;
      },
      { passive: false }
    );
    caja.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      mueve(e.key === "ArrowDown" ? 1 : -1);
      caja.querySelector(".rueda-op.is-on")?.focus();
    });
    return caja;
  }

  const indice = (id) => cfg.items.findIndex((x) => String(x.id) === String(id));

  // Pasa a la opción siguiente o anterior que se pueda elegir.
  function mueve(dir) {
    if (!cfg) return false;
    const n = cfg.items.length;
    let i = indice(cfg.on);
    for (let vueltas = 0; vueltas < n; vueltas++) {
      i += dir;
      if (cfg.circular) i = (i + n) % n;
      if (i < 0 || i >= n) return false;
      if (!cfg.items[i].off) {
        elige(cfg.items[i].id);
        return true;
      }
    }
    return false;
  }

  function elige(id, clic = false) {
    if (!cfg) return;
    const misma = String(id) === String(cfg.on);
    const pick = cfg.onPick;
    if (!misma) gira(id);
    if (!misma || (clic && cfg.repite)) pick?.(id, misma);
  }

  // Ángulo de la opción que está a n puestos de la elegida
  const angulo = (n) => (cfg.angulos ? Math.sign(n) * (cfg.angulos[Math.abs(n)] ?? 90) : n * cfg.paso);

  // Puestos de i a la elegida; en una rueda circular, por el camino corto
  function puestos(i, on) {
    const n = cfg.items.length;
    if (!cfg.circular) return i - on;
    const antes = Math.floor((n - 1) / 2); // si son pares, una más por debajo
    return ((((i - on) % n) + n + antes) % n) - antes;
  }

  function gira(id) {
    const antes = Math.max(0, indice(cfg.on));
    const ahora = Math.max(0, indice(id));
    const d = puestos(ahora, antes);
    cfg.on = id;
    if (cfg.tipo === "bola") giro -= Math.sign(d) * 360;
    else giro -= d * cfg.paso;
    coloca();
  }

  function coloca() {
    const on = Math.max(0, indice(cfg.on));
    caja.querySelector(".rueda-disco").style.setProperty("--giro", `${giro}deg`);
    caja.querySelectorAll(".rueda-op").forEach((b, i) => {
      const a = angulo(puestos(i, on));
      const visible = Math.abs(a) < (cfg.angulos ? 66 : 45);
      b.style.setProperty("--a", `${visible ? a : Math.sign(a) * 66}deg`);
      b.classList.toggle("is-on", i === on);
      b.classList.toggle("is-fuera", !visible);
      b.setAttribute("aria-selected", i === on);
      b.tabIndex = i === on ? 0 : -1;
    });
  }

  function pon(nueva) {
    monta();
    document.body.classList.toggle("con-rueda", !!nueva && !nueva.lleno);
    caja.hidden = !nueva;
    if (!nueva) {
      cfg = null;
      clave = "";
      return;
    }
    const c = { paso: 7.4, tipo: "ojo", clase: "", ...nueva };
    const nuevaClave = JSON.stringify([c.tipo, c.boton, c.clase, c.items.map((x) => [x.id, x.label, x.html, !!x.off])]);
    const mismas = cfg && nuevaClave === clave;
    const centro = caja.querySelector(".rueda-centro");
    if (centro.dataset.html !== (c.centro || "")) centro.innerHTML = centro.dataset.html = c.centro || "";
    const antes = cfg?.on;
    cfg = c;
    if (!mismas) {
      const mismoDisco = caja.dataset.disco === `${c.tipo}${c.boton || ""}`;
      clave = nuevaClave;
      caja.className = `rueda ${c.clase}`;
      caja.style.setProperty("--cx", c.cx ?? -420);
      caja.style.setProperty("--cy", c.cy ? `calc(var(--u) * ${c.cy})` : "50%");
      caja.style.setProperty("--rd", c.disco ?? 540);
      caja.style.setProperty("--r", c.radio ?? 570);
      if (!mismoDisco) {
        caja.dataset.disco = `${c.tipo}${c.boton || ""}`;
        caja.querySelector(".rueda-disco").innerHTML = c.tipo === "bola" ? bolaSvg(c.boton) : ojoSvg();
        if (c.tipo === "bola") giro = 0;
      }
      caja.querySelector(".rueda-aro").innerHTML = c.items
        .map(
          (x) =>
            `<button type="button" class="rueda-op" role="tab" data-id="${escapeHtml(String(x.id))}"${x.off ? " disabled" : ""}${x.titulo ? ` title="${escapeHtml(x.titulo)}"` : ""}>${x.html || escapeHtml(x.label)}</button>`
        )
        .join("");
      if (c.tipo === "ojo") giro = (c.giro ?? 12) - Math.max(0, indice(c.on)) * c.paso;
      else giro = Math.round(giro / 360) * 360;
      coloca();
    } else {
      cfg.on = antes;
      if (nueva.on !== undefined && String(antes) !== String(nueva.on)) gira(nueva.on);
    }
  }

  window.Rueda = {
    ojoSvg,
    bolaSvg,
    registra(seccion, fn) {
      registro.set(seccion, fn);
      if (document.querySelector(".section.active")?.id === seccion) this.pinta();
    },
    // Vuelve a pedir la rueda de la pantalla activa
    pinta() {
      const fn = registro.get(document.querySelector(".section.active")?.id);
      pon(fn ? fn() : null);
    },
    // Marca otra opción sin avisar (p. ej. la letra, al bajar por la biblioteca)
    marca(id) {
      if (cfg && String(cfg.on) !== String(id) && indice(id) >= 0) gira(id);
    },
    mueve,
    get on() {
      return cfg?.on;
    },
  };

  // ------------------------------------------------------------ Arte
  const STEAM = (g, f) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.steamAppId}/${f}`;
  const IGDB = (size, id) => `https://images.igdb.com/igdb/image/upload/t_${size}/${id}.jpg`;
  const guardado = new Map();
  const una = (k, fn) => {
    if (!guardado.has(k)) guardado.set(k, fn().catch(() => null));
    return guardado.get(k);
  };

  function carga(url) {
    return new Promise((ok, ko) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => ok(im);
      im.onerror = ko;
      im.src = url;
    });
  }

  const igdbIdDe = (g) =>
    g.igdbId || (!(g.installDir || g.steamAppId || g.epicAppName || g.gogGameId || g.gogProductId) && Number(g.id) > 0 ? Number(g.id) : null);

  // Por dónde recortar (0-100 % a lo ancho): la columna con más detalle, que
  // casi siempre es el personaje o el título.
  function foco(im) {
    try {
      const w = 64;
      const h = Math.max(8, Math.round((im.height / im.width) * w));
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(im, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data;
      const luz = (i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      const col = new Array(w).fill(0);
      for (let py = 1; py < h - 1; py++)
        for (let px = 1; px < w - 1; px++) {
          const i = (py * w + px) * 4;
          const sat = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
          col[px] += Math.abs(luz(i + 4) - luz(i - 4)) + Math.abs(luz(i + w * 4) - luz(i - w * 4)) + sat * 0.15;
        }
      // Media de una ventana ancha, con algo de preferencia por el centro
      const v = 6;
      let mejor = 0;
      let donde = w / 2;
      for (let px = v; px < w - v; px++) {
        let s = 0;
        for (let k = -v; k <= v; k++) s += col[px + k];
        s *= 1 - Math.abs(px / w - 0.5) * 0.5;
        if (s > mejor) {
          mejor = s;
          donde = px;
        }
      }
      // De la posición en la imagen al porcentaje de object-position (franja estrecha)
      const p = donde / w;
      return Math.round(Math.min(100, Math.max(0, ((p - 0.06) / 0.88) * 100)));
    } catch {
      return 50;
    }
  }

  // { url, foco } de la imagen ancha; si no hay, la portada
  function ancho(g) {
    return una(`a${g.id}`, async () => {
      if (g.steamAppId) {
        const im = await carga(STEAM(g, "library_hero.jpg")).catch(() => null);
        if (im) return { url: im.src, foco: foco(im) };
      }
      const id = igdbIdDe(g);
      if (id) {
        const m = await window.electronAPI.gameMedia({ igdbId: id }).catch(() => null);
        const pic = m?.hero || m?.screenshots?.[0];
        const im = pic && (await carga(IGDB("1080p", pic)).catch(() => null));
        if (im) return { url: im.src, foco: foco(im) };
      }
      return { url: coverOf(g), foco: 50, portada: true };
    });
  }

  // El logotipo (solo los de Steam lo tienen); null si no hay
  function logo(g) {
    return una(`l${g.id}`, async () => (g.steamAppId ? (await carga(STEAM(g, "logo.png"))).src : null));
  }

  // Rellena las imágenes marcadas con data-ancho / data-logo dentro de "raiz"
  function rellena(raiz, juegos) {
    const por = new Map(juegos.map((g) => [String(g.id), g]));
    raiz.querySelectorAll("img[data-ancho]:not([src])").forEach((im) => {
      const g = por.get(im.dataset.ancho);
      if (!g) return;
      ancho(g).then((a) => {
        if (!im.isConnected || !a) return;
        im.style.objectPosition = `${a.foco}% 50%`;
        im.src = a.url;
      });
    });
    raiz.querySelectorAll("[data-logo]:not(.is-listo)").forEach((el) => {
      const g = por.get(el.dataset.logo);
      if (!g) return;
      el.classList.add("is-listo");
      logo(g).then((url) => {
        if (!url || !el.isConnected) return;
        const im = new Image();
        im.alt = g.name;
        im.className = "logo-juego";
        im.src = url;
        el.replaceChildren(im);
      });
    });
  }

  window.Arte = { ancho, logo, rellena, igdbIdDe };
})();
