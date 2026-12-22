// Fondo del PokéPark: un claro en pixel art, dibujado aquí a baja resolución.
// Es el mismo con cualquier tema de la app; cambia con la estación y la hora.
//   ParqueFondo.pinta(ctx, ancho, alto, { estacion, hora }) -> fila del horizonte
//   ParqueFondo.estacion(fecha), ParqueFondo.hora(fecha)
(() => {
  "use strict";
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const mezcla = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  function azar(seed) {
    let t = seed >>> 0;
    return () => {
      t = (t + 0x6d2b79f5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), t | 1);
      r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

  // Colores de cada estación, de oscuro a claro
  const PAR = {
    primavera: { hierba: ["#3f9a45", "#58b558", "#74cc66", "#93de78"], hoja: ["#14492f", "#1f6b3b", "#2f8f45", "#4fb04e", "#86d060"], camino: ["#a8824e", "#cda86a", "#e2c386", "#f0d8a2"], monte: ["#5b86a6", "#7aa5bd", "#9cc3cf"], agua: ["#2f74c4", "#4b98de", "#7cc0f0", "#d4f0ff"], flor: ["#f0524f", "#ffd84d", "#ffffff"] },
    verano: { hierba: ["#4fa03c", "#6cbb48", "#8bd05a", "#abe070"], hoja: ["#1b5a3a", "#2a7f45", "#41a54d", "#6cc45a", "#a8e070"], camino: ["#c79a5a", "#e2b874", "#efcd90", "#f9e2b0"], monte: ["#4f9cb8", "#74bacb", "#a4d8dc"], agua: ["#1f84c9", "#35a9de", "#6fd0ee", "#e2fbff"], flor: ["#ff7a59", "#ffe066", "#ffffff"] },
    invierno: { hierba: ["#b4cbe6", "#d0e0f2", "#e6f0fa", "#ffffff"], hoja: ["#23455a", "#35687a", "#5b93a0", "#a9cfdc", "#f4fbff"], camino: ["#8fa6c4", "#adc1da", "#c4d4e8", "#d9e5f3"], monte: ["#6f8bb5", "#93add0", "#e4eef8"], agua: ["#4f8fc6", "#7db4de", "#aed6ef", "#f2fcff"], flor: ["#9ec6e8", "#dff0ff", "#ffffff"] },
    otono: { hierba: ["#a98a3c", "#c4a64a", "#d9bf5e", "#ead57c"], hoja: ["#5c2416", "#8f3a1b", "#c25a22", "#e58331", "#f9b750"], camino: ["#94683f", "#b88a58", "#d0a672", "#e3c18e"], monte: ["#8a6a68", "#ab8a7c", "#c9a992"], agua: ["#2f6fae", "#4d92c8", "#7db9de", "#d6effa"], flor: ["#c8451f", "#f0a030", "#ffe9a8"] },
  };

  function lienzo(ctx, w, h) {
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const cache = new Map();
    const col = (c) => (typeof c === "string" ? cache.get(c) || (cache.set(c, hex(c)), cache.get(c)) : c);
    const p = (x, y, c) => {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const k = (y * w + x) * 4; const q = col(c);
      d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = 255;
    };
    const lee = (x, y) => { const k = ((y | 0) * w + (x | 0)) * 4; return [d[k], d[k + 1], d[k + 2]]; };
    const caja = (x, y, a, b, c) => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) p(x + i, y + j, c); };
    // Dibujo hecho a mano: filas de texto, cada letra un color de "tabla"
    const sello = (x, y, filas, tabla, espejo) => filas.forEach((f, j) => { for (let i = 0; i < f.length; i++) { const c = tabla[f[espejo ? f.length - 1 - i : i]]; if (c) p(x + i, y + j, c); } });
    // Copa, mata o nube: bolas con luz desde arriba a la izquierda, en tonos planos y borde
    const bolas = (bs, tonos, { borde = tonos[0], trama = 0.5, luz = [-0.5, -0.75], corte = 1e9, hojas = 0 } = {}) => {
      const x0 = Math.floor(Math.min(...bs.map((b) => b[0] - b[2]))) - 1, x1 = Math.ceil(Math.max(...bs.map((b) => b[0] + b[2]))) + 1;
      const y0 = Math.floor(Math.min(...bs.map((b) => b[1] - b[2]))) - 1, y1 = Math.min(corte, Math.ceil(Math.max(...bs.map((b) => b[1] + b[2]))) + 1);
      const den = (x, y) => { let m = null, z = -1; for (const b of bs) { const dx = (x - b[0]) / b[2], dy = (y - b[1]) / (b[2] * (b[3] || 1)); const r = dx * dx + dy * dy; if (r <= 1) { const zz = Math.sqrt(1 - r) * b[2] + (b[4] || 0); if (zz > z) { z = zz; m = [dx, dy, r]; } } } return m; };
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const m = den(x, y);
        if (!m) continue;
        if (!den(x - 1, y) || !den(x + 1, y) || !den(x, y + 1) || !den(x, y - 1)) { p(x, y, borde); continue; }
        let l = 0.5 + (m[0] * luz[0] + m[1] * luz[1]) * 0.62 - (m[2] > 0.86 ? 0.14 : 0);
        // Escamas de hoja: motivo de 6x4 que rompe el degradado
        if (hojas) { const a = (x + ((y >> 2) & 1) * 3) % 6, b = y & 3; l += (b === 0 && a > 0 && a < 4 ? 0.13 : b === 3 && (a === 0 || a === 4) ? -0.15 : 0) * hojas; }
        else l += BAYER[(y & 3) * 4 + (x & 3)] * 0.12 * trama;
        const n = tonos.length - 1;
        p(x, y, tonos[Math.max(1, Math.min(n, 1 + Math.floor(l * n)))]);
      }
    };
    const elipse = (cx, cy, rx, ry, c) => { for (let y = -ry; y <= ry; y++) { const m = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y / (ry + 0.5)) ** 2))); for (let x = -m; x <= m; x++) p(cx + x, cy + y, typeof c === "function" ? c(cx + x, cy + y) || lee(cx + x, cy + y) : c); } };
    return { p, lee, caja, sello, bolas, elipse, d, fin: () => ctx.putImageData(img, 0, 0) };
  }

  // ---------------------------------------------------------------- Piezas
  const MATA = ["..a....a...", ".ab.a..ba.a", ".abab.abbab", "aabbabbabba", "abcbabcbabb", "abcbbbcbbcb", ".dcbdbcdbcd", "..dd.ddd.d."];
  const MATA2 = ["....a......", ".a.ab..a...", ".babb.ab.a.", "abbabbabab.", "abcbabcbbba", "bbcbbbcbbcb", ".dcbdbcdbd.", "..dd.dd.d.."];
  const FLOR = [".a.a.", "aabaa", ".bbb.", "aabaa", ".aca.", "..c.."];
  const FLOR2 = [".aa.", "abba", "abba", ".aa.", ".c..", ".cc."];
  function arbol(L, x, y, P, k = 1, tipo = "copa") {
    // x: centro; y: pie del tronco; k: tamaño
    const r = (v) => Math.round(v * k);
    const T = ["#4a2f22", "#6e4830", "#936541", "#b58754"];
    if (tipo === "palmera") {
      for (let j = 0; j < r(44); j++) { const dx = Math.round(Math.sin(j / r(44) * 1.2) * r(7)); L.p(x + dx - 3, y - j, T[0]); for (let i = -2; i < 2; i++) L.p(x + dx + i, y - j, j % 4 === 0 ? T[1] : i < 0 ? T[3] : T[2]); L.p(x + dx + 2, y - j, T[0]); }
      const cx = x + r(7), cy = y - r(44);
      for (const [a, l] of [[-2.9, 25], [-2.2, 22], [-1.2, 20], [-0.35, 26], [0.25, 24], [2.95, 23]]) for (let s = 0; s < r(l); s++) { const q = s / r(l), px = cx + Math.cos(a) * s, py = cy + Math.sin(a) * s * 0.75 + q * q * r(15), g = Math.max(1, Math.round((1 - Math.abs(q - 0.4) * 1.3) * r(5))); for (let i = -g; i <= g; i++) L.p(px, py + i, i === -g || i === g ? P.hoja[0] : i < 0 ? P.hoja[4] : (s + i) % 3 === 0 ? P.hoja[1] : P.hoja[2]); }
      L.bolas([[cx - 2, cy + 4, 3], [cx + 4, cy + 5, 3]], ["#4a2f22", "#6e4830", "#936541"]);
      return;
    }
    if (tipo === "pino") {
      L.caja(x - r(4), y - r(10), r(8), r(10), T[1]); L.caja(x - r(4), y - r(10), 1, r(10), T[0]); L.caja(x + r(4) - 1, y - r(10), 1, r(10), T[0]); L.caja(x - r(2), y - r(10), r(2), r(10), T[2]);
      for (let c = 0; c < 4; c++) {
        const base = y - r(7) - r(13) * c, an = r(23 - c * 5), al = r(21);
        for (let j = 0; j < al; j++) { const m = Math.round(an * (1 - j / al) + ((j % 4) < 2 ? 1 : -1)); if (m < 0) continue; for (let i = -m; i <= m; i++) { const bor = i === -m || i === m || (j === 0); const l = -i / (m + 1) * 0.5 + j / al * 0.75 + (((i + j * 2) % 5 === 0) ? -0.2 : 0); L.p(x + i, base - j + Math.round(Math.abs(i) / (m + 1) * 3), bor ? P.hoja[0] : P.hoja[l > 0.62 ? 4 : l > 0.36 ? 3 : l > 0.05 ? 2 : 1]); } }
      }
      return;
    }
    L.caja(x - r(5), y - r(17), r(10), r(17), T[1]); L.caja(x - r(5), y - r(17), 1, r(17), T[0]); L.caja(x + r(5) - 1, y - r(17), 1, r(17), T[0]);
    L.caja(x - r(3), y - r(14), r(2), r(13), T[3]); L.caja(x - r(1), y - r(15), r(3), r(14), T[2]);
    L.p(x - r(6), y - 1, T[0]); L.p(x + r(5), y - 1, T[0]); L.caja(x - r(5), y - r(17), r(10), r(4), T[0]);
    const c = y - r(37);
    L.bolas([[x - r(13), c + r(9), r(12)], [x + r(13), c + r(9), r(12)], [x, c + r(12), r(13)], [x - r(9), c - r(4), r(13)], [x + r(9), c - r(4), r(13)], [x, c - r(12), r(12)], [x, c, r(15), 1, 3]], P.hoja, { hojas: 1 });
  }

  const mata = (L, x, y, P, r) => L.sello(x, y, r() < 0.5 ? MATA : MATA2, { a: P.hoja[4], b: P.hoja[3], c: P.hoja[2], d: P.hoja[1] }, r() < 0.5);
  function flor(L, x, y, P, r) { const c = P.flor[Math.floor(r() * 3)]; L.sello(x, y, r() < 0.5 ? FLOR : FLOR2, { a: c, b: c === "#ffd84d" ? "#e08a1e" : "#ffd84d", c: P.hoja[2] }); }

  function nube(L, x, y, k, T) { const r = (v) => v * k; L.bolas([[x, y, r(13)], [x - r(16), y + r(4), r(10)], [x + r(17), y + r(3), r(11)], [x - r(28), y + r(9), r(6)], [x + r(30), y + r(8), r(7)], [x + r(6), y - r(7), r(10)]], T, { borde: T[1], corte: Math.round(y + r(10)), trama: 0 }); for (let i = -Math.round(r(32)); i < r(35); i++) L.p(x + i, Math.round(y + r(10)), T[1]); }

  function cielo(L, w, hz, hora, r) {
    const T = { dia: ["#3f9be8", "#5bb1f0", "#7cc6f6", "#a0dafa", "#c6ecfc"], tarde: ["#5a5fae", "#9a6cae", "#e0808f", "#f8a972", "#ffd68a"], noche: ["#0f1740", "#17235a", "#223275", "#30478f", "#4660a6"] }[hora];
    const n = T.length;
    for (let y = 0; y < hz; y++) for (let x = 0; x < w; x++) { const v = (y / hz) * n + BAYER[(y & 3) * 4 + (x & 3)] * 0.5; L.p(x, y, T[Math.max(0, Math.min(n - 1, Math.floor(v)))]); }
    if (hora === "noche") {
      for (let i = 0; i < w * 0.22; i++) { const x = r() * w, y = r() * hz * 0.8; L.p(x, y, r() < 0.5 ? "#ffffff" : "#9fb4e6"); if (r() < 0.08) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) L.p(x + a, y + b, "#9fb4e6"); }
      L.elipse(Math.round(w * 0.53), Math.round(hz * 0.36), 13, 13, "#fff6cf"); L.elipse(Math.round(w * 0.53) + 5, Math.round(hz * 0.36) - 3, 11, 11, T[1]);
    }
  }
  const NUBES = { dia: ["#ffffff", "#a9cfec", "#d3e8f8", "#f1f9ff", "#ffffff"], tarde: ["#fff", "#b9708f", "#e59a96", "#ffc6a0", "#ffe6bd"], noche: ["#fff", "#2a3b80", "#3a4f98", "#4d65ae", "#6a82c4"] };

  // Luz de la hora sobre lo que no es cielo (los juegos hacen lo mismo: tiñen la paleta)
  function tinte(L, w, h, hora, estacion, y0 = 0) {
    if (hora === "dia") return;
    const [m, s] = hora === "tarde" ? (estacion === "invierno" ? [[0.94, 0.8, 0.86], [14, 0, 10]] : [[1.02, 0.78, 0.66], [10, 0, 6]]) : estacion === "otono" ? [[0.5, 0.45, 0.66], [6, 4, 24]] : [[0.36, 0.46, 0.78], [2, 6, 22]];
    for (let k = y0 * w * 4; k < L.d.length; k += 4) for (let i = 0; i < 3; i++) L.d[k + i] = Math.min(255, L.d[k + i] * m[i] + s[i]);
  }

  // ---------------------------------------------------------------- Fondos
  // Montañas con una cara al sol y otra en sombra. nieve: qué parte va nevada.
  function montes(L, w, hz, P, nieve) {
    for (const [fx, al, an] of [[0.08, 58, 92], [0.52, 50, 84], [0.99, 60, 96], [0.34, 74, 104], [0.74, 82, 122]]) {
      const cx = Math.round(w * fx), alto = Math.round((al * hz) / 110);
      for (let j = 0; j < alto; j++) {
        const m = Math.round((an * j) / al + ((j * 7) % 5) - 2);
        const lomo = Math.round(Math.sin(j * 0.33 + fx * 9) * 3 + j * 0.16);
        for (let i = -m; i <= m; i++) {
          const luz = i < lomo;
          // Vetas que bajan desde el lomo, como los pliegues de la roca
          const veta = luz ? (i + j * 0.9) % 17 > 13 && j > 12 : (i - j * 0.7) % 15 > 11 && j > 9;
          const borde = alto * nieve + (((i * 5) % 7) + 7) % 7 * 1.6 - Math.abs(i) * 0.12 - 3;
          let c = luz ? (veta ? P.monte[0] : P.monte[1]) : veta ? P.monte[1] : P.monte[0];
          if (luz && !veta && !nieve && i < lomo - 6 && (i + j) % 23 < 3) c = P.monte[2];
          if (nieve && j < borde) c = luz ? (veta ? "#dbe8f5" : "#ffffff") : veta ? "#dbe8f5" : "#bfd3ea";
          L.p(cx + i, hz - alto + j, c);
        }
      }
    }
  }

  function playa(L, w, hz, P) {
    const y0 = hz - 34, y1 = hz - 10;
    const isla = P.hoja.map((c) => mezcla(hex(c), [150, 215, 235], 0.3));
    L.bolas([[w * 0.5, y0 + 2, 22, 0.55], [w * 0.55, y0 + 3, 17, 0.45], [w * 0.45, y0 + 3, 13, 0.4]], isla, { corte: y0, hojas: 0.8 });
    for (let y = y0; y < y1 + 4; y++) for (let x = 0; x < w; x++) {
      const k = y - y0;
      const ola = Math.sin(x * 0.11 + y * 1.9) > (k < 8 ? 0.93 : 0.84);
      L.p(x, y, k === 0 ? P.agua[2] : ola ? P.agua[k < 8 ? 2 : 3] : k < 8 ? P.agua[0] : k < 17 ? P.agua[1] : P.agua[2]);
    }
    const A = ["#e2b874", "#f1d391", "#fae5b3"];
    for (let x = 0; x < w; x++) {
      const o = Math.round(Math.sin(x * 0.045) * 2 + Math.sin(x * 0.11));
      for (let y = y1 + o; y < hz + 12; y++) {
        const k = y - y1 - o;
        L.p(x, y, k < 2 ? "#ffffff" : k < 4 ? A[0] : (x * 7 + y * 13) % 37 === 0 ? A[0] : (x * 5 + y * 11) % 43 === 0 ? "#ffffff" : k < 9 ? A[2] : A[1]);
      }
    }
  }

  function bosque(L, w, hz, P, hora, planos) {
    const lejos = P.hoja.map((c) => mezcla(hex(c), hora === "tarde" ? [255, 200, 150] : [170, 220, 240], 0.55));
    const medio = P.hoja.map((c) => mezcla(hex(c), [150, 210, 210], planos > 1 ? 0.28 : 0.1));
    if (planos > 1) {
      for (let x = -6; x < w + 20; x += 20) L.bolas([[x, hz - 38 + Math.sin(x) * 5, 15], [x + 9, hz - 26, 14]], lejos, { hojas: 0.8, corte: hz });
      L.caja(0, hz - 24, w, 26, lejos[2]);
      for (let x = -4; x < w + 20; x += 27) L.bolas([[x, hz - 20 + Math.sin(x * 2) * 4, 16], [x + 12, hz - 10, 14]], medio, { hojas: 0.9, corte: hz });
    } else {
      // Con montañas detrás, una hilera más baja para que se vean
      for (let x = -4; x < w + 20; x += 17) L.bolas([[x, hz - 9 + Math.sin(x * 2) * 2, 11], [x + 8, hz - 5, 9]], medio, { hojas: 0.9, corte: hz });
    }
    L.caja(0, hz - 6, w, 8, medio[1]);
  }

  function claro(L, w, h, hz, estacion, hora) {
    const P = PAR[estacion], r = azar(5);
    const tipo = { invierno: "pino", verano: "palmera" }[estacion] || "copa";
    if (estacion === "verano") playa(L, w, hz, P);
    else {
      if (estacion !== "primavera") montes(L, w, hz, P, estacion === "invierno" ? 0.62 : 0);
      bosque(L, w, hz, P, hora, estacion === "primavera" ? 2 : 1);
    }
    // Prado liso con un claro ovalado de luz. En verano su borde pisa la arena.
    for (let x = 0; x < w; x++) {
      const y0 = estacion === "verano" ? hz + 5 + Math.round(Math.sin(x * 0.05) * 2 + ((x * 7) % 5) * 0.6) : hz;
      for (let y = y0; y < h; y++) {
        const t = (y - hz) / (h - hz);
        const q = Math.hypot((x - w * 0.62) / (w * 0.42), (t - 0.5) / 0.44) + BAYER[(y & 3) * 4 + (x & 3)] * 0.1;
        L.p(x, y, estacion === "verano" && y < y0 + 2 ? P.hoja[2] : q < 0.62 ? P.hierba[3] : q < 0.98 ? P.hierba[2] : q < 1.25 ? P.hierba[1] : P.hierba[0]);
      }
    }
    for (let i = 0; i < w * 0.5; i++) {
      const y = hz + 12 + r() * (h - hz - 14), x = r() * w, l = L.lee(x, y).map((v) => v * 0.86);
      const k = 1 + Math.floor(((y - hz) / (h - hz)) * 3);
      for (let j = 0; j < k + 1; j++) { L.p(x + j, y - j, l); L.p(x - j - 1, y - j, l); }
    }
    // Corro de hierba y flores, y los árboles, de atrás adelante
    const cosas = [];
    for (let a = 0; a < 6.28; a += 0.05) {
      const f = 1 + r() * 0.16, x = w * 0.62 + Math.cos(a) * w * 0.43 * f, y = hz + (h - hz) * (0.5 + Math.sin(a) * 0.47 * f);
      if (y < hz + 14 || y > h - 4) continue;
      cosas.push([y, () => (r() < 0.2 && estacion !== "invierno" ? flor(L, Math.round(x), Math.round(y - 6), P, r) : mata(L, Math.round(x - 5), Math.round(y - 8), P, r))]);
    }
    for (const [fx, fy, k] of [[0.335, 0.1, 1.35], [0.99, 0.14, 1.5], [0.42, 0.05, 0.95], [0.89, 0.06, 1.05]]) {
      cosas.push([hz + (h - hz) * fy, () => {
        const x = Math.round(w * fx), y = Math.round(hz + (h - hz) * fy);
        L.elipse(x, y, Math.round(19 * k), Math.round(4 * k), P.hoja[estacion === "invierno" ? 3 : 2]);
        arbol(L, x, y, P, k, tipo);
      }]);
    }
    cosas.sort((a, b) => a[0] - b[0]).forEach((c) => c[1]());
    tinte(L, w, h, hora, estacion);
  }

  window.ParqueFondo = {
    // Estaciones de España, por día del año (mes * 100 + día)
    estacion(d = new Date()) {
      const n = (d.getMonth() + 1) * 100 + d.getDate();
      return n >= 1221 || n < 320 ? "invierno" : n < 621 ? "primavera" : n < 922 ? "verano" : "otono";
    },
    // Mismas horas que las evoluciones: el atardecer va de 17 a 20
    hora(d = new Date()) {
      const h = d.getHours();
      return h < 8 || h >= 20 ? "noche" : h >= 17 ? "tarde" : "dia";
    },
    pinta(ctx, w, h, { estacion = this.estacion(), hora = this.hora() } = {}) {
      const hz = Math.round(h * 0.4), L = lienzo(ctx, w, h), C = lienzo(ctx, w, h), N = NUBES[hora];
      cielo(C, w, hz + 2, hora, azar(99));
      if (estacion !== "primavera") for (const [fx, fy, k] of [[0.43, 0.42, 0.9], ...(hora === "noche" ? [] : [[0.62, 0.3, 1.25]]), [0.86, 0.5, 0.8]]) nube(C, Math.round(w * fx), Math.round(hz * fy), k, N);
      claro(L, w, h, hz, estacion, hora);
      // El cielo va detrás y aparte para que la luz de la hora no lo tiña
      for (let k = 0; k < L.d.length; k += 4) if (!L.d[k + 3]) for (let i = 0; i < 4; i++) L.d[k + i] = C.d[k + i];
      L.fin();
      return hz;
    },
  };
})();
