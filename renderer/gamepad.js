// Mando: foco en las tarjetas y botones.
// (Antes en el <script> de index.html; los scripts de la ventana comparten
// el ámbito global, así que el orden de carga importa: ver index.html.)

// ===============================
// GAMEPAD: foco + acciones
// ===============================
// El bucle del mando solo corre con un mando conectado (antes leía
// los mandos 60 veces por segundo aunque no hubiera ninguno).
let padLoop = 0;
function startPadLoop() {
  if (!padLoop) padLoop = requestAnimationFrame(tickGamepad);
}

function setupGamepad() {
  window.addEventListener("gamepadconnected", (e) => {
    activePadIndex = e.gamepad.index;
    showNotification(`Mando conectado`, "success");
    startPadLoop();
  });

  window.addEventListener("gamepaddisconnected", (e) => {
    if (activePadIndex === e.gamepad.index) activePadIndex = null;
    showNotification(`Mando desconectado`, "error");
  });

  if ((navigator.getGamepads?.() || []).some(Boolean)) startPadLoop();
}

function getPad() {
  const pads = navigator.getGamepads?.() || [];
  if (activePadIndex != null && pads[activePadIndex])
    return pads[activePadIndex];
  return pads.find(Boolean) || null;
}

function edge(now, key) {
  const fired = now && !gpLast[key];
  gpLast[key] = now;
  return fired;
}

// Por lo que se puede mover el mando: las tarjetas de juegos y todo lo que
// se pulsa en la pantalla activa. Con un menú abierto, solo sus opciones.
const PULSABLE = 'button, select, input:not([type="hidden"]), textarea, summary, a[href], [tabindex="0"]';
function piezas() {
  const menu = document.querySelector(".dropdown-content.show, .dropdown-content.is-shown");
  const sec = document.querySelector(".section.active");
  if (!sec) return [];
  // Lo que hay dentro de la rueda (los datos del Pokémon) también cuenta
  const todas = menu
    ? menu.querySelectorAll(PULSABLE)
    : [...sec.querySelectorAll(`.game-card, ${PULSABLE}`), ...document.querySelectorAll(`.rueda:not([hidden]) .rueda-dentro :is(${PULSABLE})`)];
  return [...todas].filter(
    (e) => !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && (e.matches(".game-card") || !e.closest(".game-card") || menu)
  );
}

// Dónde está el mando. Si la pantalla se repinta, la pieza que quede más
// cerca de donde estaba.
let padEl = null;
let padSitio = null;
let padRepaso = 0;
const centro = (e) => {
  const r = e.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
function piezaActual(lista) {
  if (padEl && lista.includes(padEl)) return padEl;
  if (padSitio && lista.length) {
    const lejos = (e) => Math.hypot(centro(e).x - padSitio.x, centro(e).y - padSitio.y);
    return lista.reduce((m, e) => (lejos(e) < lejos(m) ? e : m));
  }
  return (
    lista.find((e) => e.matches(".o-jugar, .ju-franja.is-on, .sp-play")) || lista.find((e) => e.matches(".game-card")) || lista.find((e) => !e.matches("[data-volver]")) || lista[0] || null
  );
}

// El foco del mando solo se ve (y solo mueve el scroll) mientras se usa
// el mando: con ratón o teclado no hay ni marco ni saltos al repintar.
let padInUse = false;
function setPadInUse(on) {
  if (padInUse === on) return;
  padInUse = on;
  document.body.classList.toggle("pad-in-use", on);
  updateGamepadFocus();
}
["mousemove", "mousedown", "wheel", "keydown"].forEach((ev) =>
  window.addEventListener(ev, (e) => e.isTrusted && setPadInUse(false), { passive: true })
);

// Al cambiar de pantalla se empieza por su pieza principal
function olvidaFocoMando() {
  padEl = padSitio = null;
  updateGamepadFocus(true);
}

function updateGamepadFocus(force = false) {
  document.querySelectorAll(".gp-focused").forEach((c) => c.classList.remove("gp-focused"));
  if (!padInUse) return;
  padEl = piezaActual(piezas());
  if (!padEl) return;
  padEl.classList.add("gp-focused");
  if (padEl.matches(".ju-franja")) window.abreFranja?.(padEl);
  padEl.scrollIntoView({ block: "nearest", inline: "nearest", behavior: force ? "auto" : "smooth" });
  padSitio = centro(padEl);
}

// Mueve el foco a la pieza más cercana en esa dirección según su posición
// real en pantalla (las columnas las elige el usuario y los bloques de saga
// rompen cualquier cuenta fija de "N por fila").
function moveGamepadFocus(dir) {
  const lista = piezas();
  const desde = piezaActual(lista);
  if (!desde) return;
  const c = centro(desde);
  let mejor = null;
  let menos = Infinity;
  for (const e of lista) {
    if (e === desde || desde.contains(e) !== e.contains(desde)) continue;
    const p = centro(e);
    const x = p.x - c.x;
    const y = p.y - c.y;
    const avance = dir === "left" ? -x : dir === "right" ? x : dir === "up" ? -y : y;
    const desvio = dir === "left" || dir === "right" ? Math.abs(y) : Math.abs(x);
    if (avance <= 4) continue;
    const coste = avance + desvio * 2.5;
    if (coste < menos) {
      menos = coste;
      mejor = e;
    }
  }
  padEl = mejor || desde;
  updateGamepadFocus();
}

const tecla = (key) => document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

// Gira la rueda de la pantalla (en Spotify, la cola)
function giraConMando(d) {
  if (getActiveSectionId() === "spotify") return tecla(d > 0 ? "ArrowDown" : "ArrowUp");
  window.Rueda?.mueve(d);
}

function pulsaPieza() {
  const e = piezaActual(piezas());
  if (!e) return;
  if (e.matches(".game-card")) return (e.querySelector("button.primary") || e.querySelector("button"))?.click();
  if (e.matches(".ju-franja")) return (e.querySelector(".o-jugar") || e.querySelector("button"))?.click();
  if (e.matches("select")) {
    e.selectedIndex = (e.selectedIndex + 1) % e.options.length;
    return e.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (e.matches("input:not([type=checkbox]):not([type=radio]), textarea")) return e.focus();
  e.click();
  setTimeout(updateGamepadFocus, 60);
}

function backAction() {
  if (Swal.getPopup?.()) return Swal.close();
  if (document.querySelector(".dropdown-content.show, .dropdown-content.is-shown")) {
    document.body.click();
    return updateGamepadFocus();
  }
  const sec = getActiveSectionId();
  const volver = [...document.querySelectorAll(".section.active [data-volver]")].find((b) => b.getClientRects().length);
  if (volver) return volver.click();
  if (sec === "game") return window.GamePage?.back();
  if (sec === "spotify") return tecla("Escape");
  if (sec !== "home") showSection("home");
}

function switchSection(delta) {
  const items = [...document.querySelectorAll(".topnav-item, .topnav-boton")].filter((b) => b.getClientRects().length);
  const i = items.findIndex((b) => b.matches(".active, .is-open"));
  items[(i + delta + items.length) % items.length]?.click();
}

function tickGamepad() {
  const gp = getPad();

  if (gp) {
    const up = !!gp.buttons[12]?.pressed || (gp.axes?.[1] ?? 0) < -0.6;
    const down = !!gp.buttons[13]?.pressed || (gp.axes?.[1] ?? 0) > 0.6;
    const left = !!gp.buttons[14]?.pressed || (gp.axes?.[0] ?? 0) < -0.6;
    const right = !!gp.buttons[15]?.pressed || (gp.axes?.[0] ?? 0) > 0.6;

    const a = !!gp.buttons[0]?.pressed; // A / Cross
    const b = !!gp.buttons[1]?.pressed; // B / Circle
    const x = !!gp.buttons[2]?.pressed;
    const y = !!gp.buttons[3]?.pressed;
    const lb = !!gp.buttons[4]?.pressed;
    const rb = !!gp.buttons[5]?.pressed;
    const lt = (gp.buttons[6]?.value ?? 0) > 0.5;
    const rt = (gp.buttons[7]?.value ?? 0) > 0.5;

    const fired = { up: edge(up, "up"), down: edge(down, "down"), left: edge(left, "left"), right: edge(right, "right") };
    const pressA = edge(a, "a");
    const pressB = edge(b, "b");
    const pressLb = edge(lb, "lb");
    const pressRb = edge(rb, "rb");
    const pressX = edge(x, "x");
    const pressY = edge(y, "y");
    const pressLt = edge(lt, "lt");
    const pressRt = edge(rt, "rt");
    if (Object.values(fired).some(Boolean) || pressA || pressB || pressLb || pressRb || pressLt || pressRt || pressX || pressY) {
      setPadInUse(true);
      // Lo que se pulsa suele repintar la pantalla
      clearTimeout(padRepaso);
      padRepaso = setTimeout(updateGamepadFocus, 450);
    }

    // Con un modal abierto, A acepta y B cierra; lo de detrás no se toca.
    if (Swal.isVisible()) {
      if (pressA && Swal.getConfirmButton()?.offsetParent) Swal.clickConfirm();
      if (pressB) Swal.close();
      padLoop = requestAnimationFrame(tickGamepad);
      return;
    }

    const sec = getActiveSectionId();
    for (const dir of ["up", "down", "left", "right"]) {
      if (!fired[dir]) continue;
      // En Inicio, arriba y abajo giran la rueda
      if (sec === "home" && (dir === "up" || dir === "down")) giraConMando(dir === "down" ? 1 : -1);
      else moveGamepadFocus(dir);
    }

    if (pressA) pulsaPieza();
    if (pressB) backAction();
    if (pressLb) switchSection(-1);
    if (pressRb) switchSection(+1);
    if (pressLt) giraConMando(-1);
    if (pressRt) giraConMando(+1);
    if (pressX && sec === "library") toggleLinkedFilter();

    // Y: en Descubrir, buscar; en lo demás, la ficha del juego
    if (pressY) {
      if (sec === "popular") document.getElementById("searchInput")?.focus();
      else if (sec === "home") document.querySelector("#home [data-open]")?.click();
      else {
        const id = padEl?.dataset.gameId || padEl?.closest("[data-game-id]")?.dataset.gameId;
        if (id) window.GamePage?.open(id);
      }
    }
  }

  // Sin mandos conectados el bucle se para hasta que llegue uno.
  padLoop = (navigator.getGamepads?.() || []).some(Boolean) ? requestAnimationFrame(tickGamepad) : 0;
}
