// Acciones de los juegos: añadir, descargar, vincular, lanzar, pasar, quitar y platino.
// (Antes en el <script> de index.html; los scripts de la ventana comparten
// el ámbito global, así que el orden de carga importa: ver index.html.)

// ===============================
// Acciones
// ===============================
// Cambia solo el botón de la tarjeta ya en pantalla, sin repintar toda
// la rejilla (repintarla reseteaba el scroll a arriba del todo).
// Al añadirlo desaparece de Descubrir (sale con una transición corta).
function markGameOwnedInGrid(gameId) {
  const card = document.querySelector(`#gamesList [data-game-id="${gameId}"]`);
  currentSearchGames = currentSearchGames.filter((g) => g.id !== gameId);
  if (discoverSearchPool) {
    discoverSearchPool = discoverSearchPool.filter((g) => g.id !== gameId);
    discoverSearchShown = Math.max(0, discoverSearchShown - 1);
  }
  if (!card) return;
  card.classList.add("is-leaving");
  setTimeout(() => {
    card.remove();
    updateGamepadFocus(true);
  }, 280);
}

async function addFromJson(game) {
  try {
    await window.electronAPI.addGame(game);
    if (jarvisMode) window.Achievements?.track("jarvisAdds");
    await loadLibrary();
    markGameOwnedInGrid(game.id);
    showNotification(
      `"${game.name}" agregado a la biblioteca correctamente.`
    );
  } catch (error) {
    console.error(error);
    showNotification(`Error al agregar "${game.name}".`, "error");
  }
}

// Un solo paso: elegir el .exe y listo. La plataforma (Steam/Epic/GOG)
// se detecta sola por la ruta del ejecutable, solo para mostrarla; no
// hace falta preguntarla porque un juego vinculado a mano siempre se
// lanza directamente, no cambia nada en el arranque.
// Descargar un juego de la cuenta: Steam y Epic abren su launcher con
// la instalación pedida; GOG descarga el instalador aquí (con el % en
// el botón) y lo abre.
const STORE_NAMES = { steam: "Steam", epic: "Epic Games", gog: "GOG" };
const downloads = new Map(); // id -> texto del botón mientras descarga

function downloadLabel(id) {
  return downloads.get(String(id)) || "Descargar";
}

function setDownloadLabel(id, text) {
  if (text) downloads.set(String(id), text);
  else downloads.delete(String(id));
  document.querySelectorAll(`[data-dl="${id}"]`).forEach((b) => {
    b.querySelector("span").textContent = downloadLabel(id);
    b.classList.toggle("is-busy", !!text);
  });
}

window.electronAPI.onStoresProgress?.((p) => {
  if (p.phase === "download") setDownloadLabel(p.id, `${Math.round((p.progress || 0) * 100)} %`);
  else if (p.phase === "install") setDownloadLabel(p.id, "Instalando");
  else setDownloadLabel(p.id, null);
});

// Al terminar de instalar algo de la cuenta (main lo comprueba al
// volver a la ventana) se repinta la biblioteca.
window.electronAPI.onGamesChanged?.(async () => {
  await loadLibrary();
  refreshSearchUI();
});

async function downloadGame(id) {
  if (downloads.has(String(id))) return;
  const g = [...libraryGamesCache, ...completedGamesCache].find((x) => String(x.id) === String(id));
  if (!g) return;
  const store = STORE_NAMES[g.platform] || "la tienda";
  let res;
  try {
    res = await window.electronAPI.stores("install", id);
  } catch (err) {
    res = { ok: false, error: String(err?.message || err) };
  }
  if (!res?.ok) {
    setDownloadLabel(id, null);
    showNotification(res?.error || "No se ha podido descargar.", "error");
    return;
  }
  if (res.via === "launcher") showNotification(`Abriendo ${store}…`);
  else {
    showNotification("Instalador abierto.");
    setTimeout(() => setDownloadLabel(id, null), 4000);
  }
}

async function setExecutable(id) {
  try {
    const result = await window.electronAPI.openFileDialog();
    if (result.canceled) return;

    await window.electronAPI.setExecutable(id, { path: result.filePath });
    await loadLibrary();
    refreshSearchUI();
    showNotification("Ejecutable vinculado correctamente");
  } catch (err) {
    console.error(err);
    showNotification("Error al vincular el ejecutable", "error");
  }
}

// ===============================
// Lanzar juego (modal "Abriendo...")
// ===============================
// main.js va contando los pasos (arrancar el cliente, abrir el juego,
// verlo ya en marcha) y aquí se reflejan en el modal. Se cierra solo
// cuando el juego arranca o al rato de lanzarlo; si falla, se queda
// abierto contando por qué.
const CLIENT_NAMES = { steam: "Steam", epic: "Epic Games", gog: "GOG Galaxy" };
let currentLaunch = null;

function viaLauncher(g) {
  return (
    (g.platform === "steam" && g.steamAppId) ||
    (g.platform === "epic" && g.epicAppName) ||
    (g.platform === "gog" && g.gogGameId)
  );
}

// Pantalla completa: el arte ancho del juego detrás (con sombra arriba y
// abajo), el nombre letra a letra y una barra mientras arranca.
const LO_TOMOE = "M0 -5.6A5.6 5.6 0 1 1 0 5.6C-5.2 6.1-10.4 5-14.6 2.2C-9.8 2.7-6.4 0.9-5.4-1.6A5.6 5.6 0 0 1 0 -5.6Z";
const loSpinner = () =>
  `<svg class="lo-sharingan" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" class="lo-sh-iris"/><circle cx="50" cy="50" r="27" class="lo-sh-ring"/><circle cx="50" cy="50" r="9.5" class="lo-sh-pupil"/><g class="lo-sh-spin">${[0, 120, 240]
    .map((a) => `<g transform="rotate(${a} 50 50) translate(50 23)"><path d="${LO_TOMOE}"/></g>`)
    .join("")}</g></svg>`;

function launchEl() {
  return document.querySelector(".lo:not(.is-out)");
}

function setLaunchState(state, text, iconName) {
  const box = launchEl();
  if (!box) return;
  box.dataset.state = state;
  box.querySelector(".lo-text").textContent = text;
  box.querySelector(".lo-ico").innerHTML = iconName ? icon(iconName) : loSpinner();
}

function setLaunchTitle(text) {
  const t = launchEl()?.querySelector(".lo-title");
  if (t) t.textContent = text;
}

function closeLaunchOverlay(el = launchEl()) {
  if (!el || el.classList.contains("is-out")) return;
  el.classList.add("is-out");
  setTimeout(() => el.remove(), 520);
}

// Arte ancho: primero el de IGDB (16:9, encaja en la pantalla) y si no hay,
// el "hero" de la biblioteca de Steam (muy panorámico: se enseña entero
// como una franja arriba). Mientras tanto, la portada desenfocada.
async function loadLaunchArt(box, g) {
  const tryImg = (url) =>
    new Promise((ok) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => ok(null);
      im.src = url;
    });
  const imported = g.installDir || g.steamAppId || g.epicAppName || g.gogGameId || g.gogProductId;
  const igdbId = g.igdbId || (!imported && Number(g.id) > 0 ? Number(g.id) : null);
  const m = igdbId ? await window.electronAPI.gameMedia?.({ igdbId }).catch(() => null) : null;
  const pic = m?.hero || m?.screenshots?.[0];
  let im = pic && box.isConnected ? await tryImg(`https://images.igdb.com/igdb/image/upload/t_1080p/${pic}.jpg`) : null;
  if (!im && g.steamAppId && box.isConnected) im = await tryImg(`https://cdn.cloudflare.steamstatic.com/steam/apps/${g.steamAppId}/library_hero.jpg`);
  if (!im || !box.isConnected) return;
  const art = box.querySelector(".lo-art");
  const ratio = im.naturalWidth / im.naturalHeight || 1.78;
  art.style.backgroundImage = `url('${im.src}')`;
  art.style.setProperty("--ratio", ratio.toFixed(3));
  art.classList.toggle("is-band", ratio > 2.3);
  art.classList.add("is-ready");
}

function openLaunchOverlay(g, title, text, onClose) {
  document.querySelectorAll(".lo").forEach((el) => el.remove());
  const box = document.createElement("div");
  box.className = "lo";
  box.dataset.state = "busy";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", `Abriendo ${g.name || "el juego"}`);
  let n = 0;
  const words = String(g.name || "Juego")
    .split(/\s+/)
    .map((w) => `<span class="lo-word">${[...w].map((c) => `<span style="--i:${n++}">${escapeHtml(c)}</span>`).join("")}</span>`)
    .join(" ");
  const from = viaLauncher(g) ? CLIENT_NAMES[g.platform] : "Sharingan Launcher";
  box.innerHTML = `
    <div class="lo-bg"><div class="lo-blur" style="background-image:url('${coverOf(g)}')"></div><div class="lo-art"></div></div>
    <div class="lo-shade"></div>
    <div class="lo-sweep"></div>
    <button type="button" class="lo-close" title="Cerrar" aria-label="Cerrar">${icon("x")}</button>
    <div class="lo-body">
      <span class="lo-eyebrow">${icon("play")}${escapeHtml(from)}</span>
      <h1 class="lo-name">${words}</h1>
      <div class="lo-status">
        <span class="lo-ico">${loSpinner()}</span>
        <div><p class="lo-title">${escapeHtml(title)}</p><p class="lo-text">${escapeHtml(text)}</p></div>
      </div>
      <div class="lo-bar"><i></i></div>
    </div>`;
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    closeLaunchOverlay(box);
    onClose?.();
  };
  const onKey = (e) => {
    if (e.key === "Escape" && box.isConnected && !box.classList.contains("is-out")) {
      e.stopPropagation();
      close();
    }
  };
  box.querySelector(".lo-close").addEventListener("click", close);
  document.addEventListener("keydown", onKey, true);
  box._close = close;
  document.body.appendChild(box);
  loadLaunchArt(box, g);
  return box;
}

function launchStepText(step, g) {
  const client = CLIENT_NAMES[g.platform] || "el launcher";
  if (step === "client") return [`Abriendo ${client}…`, `El juego se abrirá en cuanto ${client} esté listo.`];
  if (step === "launching")
    return viaLauncher(g)
      ? ["Abriendo el juego…", `${client} está iniciando el juego.`]
      : ["Abriendo el juego…", "Iniciando el ejecutable."];
  return ["Preparando…", ""];
}

window.electronAPI.onLaunchProgress?.((p) => {
  if (!currentLaunch || Number(p.id) !== Number(currentLaunch.id)) return;
  if (p.step === "running") {
    setLaunchState("ok", "El juego ya está en marcha.", "check");
    setLaunchTitle("¡A jugar!");
    return;
  }
  const [title, text] = launchStepText(p.step, currentLaunch.game);
  setLaunchTitle(title);
  setLaunchState("busy", text);
});

async function launchGame(id) {
  if (currentLaunch && String(currentLaunch.id) === String(id)) return;
  const g = [...libraryGamesCache, ...completedGamesCache].find((x) => String(x.id) === String(id)) || {
    id,
    name: "Juego",
  };
  const launch = { id, game: g };
  currentLaunch = launch;
  const [title, text] = launchStepText("start", g);

  const box = openLaunchOverlay(g, title, text, () => {
    if (currentLaunch === launch) currentLaunch = null;
  });

  let res;
  try {
    res = await window.electronAPI.launchGame(id);
  } catch (err) {
    console.error(err);
    res = { ok: false, error: "Error inesperado al iniciar el juego." };
  }
  if (currentLaunch !== launch) return; // el usuario cerró el modal
  if (res?.ok) {
    window.Achievements?.track("launches");
    window.electronAPI.afterLaunch?.();
  }

  if (!res?.ok) {
    setLaunchTitle("No se ha podido abrir");
    setLaunchState("error", res?.error || "Error al iniciar el juego.", "alert");
    currentLaunch = null;
    return;
  }

  if (!res.running) {
    setLaunchTitle("Juego lanzado");
    setLaunchState(
      "ok",
      viaLauncher(g)
        ? `Si no aparece, revisa ${CLIENT_NAMES[g.platform]}.`
        : "Si no aparece, revisa el ejecutable.",
      "check"
    );
  }
  setTimeout(() => box.isConnected && closeLaunchOverlay(box), res.running ? 1700 : 3500);
  currentLaunch = null;
}

// "Jugar" desde la bandeja del sistema
window.electronAPI.onTrayLaunch?.((id) => launchGame(id));

async function markCompleted(id) {
  await window.electronAPI.markCompleted(id);
  loadLibrary();
}

async function returnToLibrary(id) {
  await window.electronAPI.returnToLibrary(id);
  loadLibrary();
}

async function removeFromLibrary(id) {
  const game = [...libraryGamesCache, ...completedGamesCache].find((g) => String(g.id) === String(id));
  const ok = await confirmDialog({
    title: game ? `¿Quitar "${game.name}"?` : "¿Quitar de la biblioteca?",
    text: "No se desinstala. No se puede deshacer.",
    confirmText: "Quitar",
    danger: true,
  });
  if (!ok) return;

  await window.electronAPI.removeGame(Number(id));
  await loadLibrary();
  refreshSearchUI();
  showNotification("Juego eliminado de la biblioteca.");
}

function toggleDropdown(e, id) {
  e.stopPropagation();
  document.querySelectorAll(".dropdown-content").forEach((d) => {
    if (d.id !== `dropdown-${id}`) d.classList.remove("show");
  });

  const el = document.getElementById(`dropdown-${id}`);
  if (!el) return;
  // Se abre hacia la izquierda; si ahí no cabe (primera columna), hacia
  // la derecha, para que no lo corte el borde del contenido.
  el.classList.remove("is-right");
  el.classList.toggle("show");
  const box = document.querySelector(".main-content")?.getBoundingClientRect();
  if (box && el.getBoundingClientRect().left < box.left + 8) el.classList.add("is-right");
}

async function togglePlatinum(id) {
  try {
    await window.electronAPI.togglePlatinum(id);
    await loadLibrary();
  } catch (err) {
    console.error(err);
  }
}

// Tu tiempo con el juego (en la columna de la portada).
// Las tres casillas salen siempre (con "…" mientras busca y "—" si no
// hay datos), así la ficha no cambia de tamaño al llegar la respuesta.
// d: null = buscando, false = sin datos.
function hltbHtml(d, played) {
  // Como en HowLongToBeat: horas redondeadas a la media hora.
  const h = (secs) => (d === null ? "…" : secs > 0 ? (secs < 3600 ? `${Math.round(secs / 60)} min` : `${String(Math.round(secs / 1800) / 2).replace(".", ",")} h`) : "—");
  const tiles = [
    ["Historia", d?.main],
    ["Historia y extras", d?.plus],
    ["Al 100 %", d?.full],
  ];
  const bar = (v) => (played > 0 ? `<i>${v > 0 ? `<em style="width:${Math.min(100, Math.round((played / v) * 100))}%"></em>` : ""}</i>` : "");
  if (d === false) return `<p class="gp-gris">No hay datos de duración para este juego.</p>`;
  return `
    <div class="hltb">${tiles.map(([k, v]) => `<div><b>${h(v)}</b><span>${k}</span>${bar(v)}</div>`).join("")}</div>
    ${d ? `<p class="gp-source">Según ${d.source === "hltb" ? `<a href="#" data-ext="https://howlongtobeat.com/game/${d.id}">HowLongToBeat</a>` : "IGDB"}.</p>` : ""}`;
}
