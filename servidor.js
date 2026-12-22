// =====================================================================
// Dónde está el servidor (servidor.json en el repo público de la app)
// =====================================================================
// El dominio cambia de alejandrodev.es a neova.es. Para no tener que sacar
// una versión ese día, la app lee servidor.json de GitHub al abrirse y cada
// media hora, y guarda lo último que leyó:
//   { "api": "https://…/index.php", "web": "https://…/" }  → ese servidor
//   { "api": null }                                        → apagado
// Con "hasta" (fecha), esa dirección se da por apagada desde ese momento.
// Solo se aceptan los dominios de DOMINIOS: aunque alguien cambiara el
// archivo, la sesión nunca se manda a otro sitio.
//
// alejandrodev.es caduca el 28-12-2026 y lo puede registrar cualquiera: desde
// ese día solo vale si GitHub lo acaba de confirmar, nunca de memoria.
const URL_ESTADO = "https://raw.githubusercontent.com/alessitto/Sharingan_Launcher/main/servidor.json";
const DOMINIOS = ["alejandrodev.es", "neova.es"];
const VIEJO = "alejandrodev.es";
const CADUCA = Date.parse("2026-12-28T00:00:00+01:00");
const CADA_MS = 30 * 60 * 1000;
const MINIMO_MS = 5 * 60 * 1000;
const ESPERA_MS = 6000;

const POR_DEFECTO = {
  api: "https://alejandrodev.es/sharingan_api/index.php",
  web: "https://alejandrodev.es/sharingan_launcher/",
};

const dominioDe = (host) => DOMINIOS.find((d) => host === d || host.endsWith(`.${d}`)) || null;

function urlValida(v) {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.port || u.username || u.password || !dominioDe(u.hostname)) return null;
    return u.href;
  } catch {
    return null;
  }
}

// { api, web }, { api: null } si está apagado, o null si el archivo no vale.
function leer(json) {
  if (!json || typeof json !== "object" || !("api" in json)) return null;
  if (json.api === null) return { api: null, web: null };
  const api = urlValida(json.api);
  if (!api) return null;
  const hasta = Date.parse(json.hasta) ? json.hasta : undefined;
  return { api, web: urlValida(json.web), ...(hasta && { hasta }) };
}

const APAGADO = { api: null, web: null };

// Lo que vale de un estado en este momento. "confirmado": GitHub lo ha dicho
// en esta sesión; si no, es de memoria.
function vigente(estado, ahora, confirmado) {
  if (!estado.api || (estado.hasta && ahora >= Date.parse(estado.hasta))) return APAGADO;
  const viejo = dominioDe(new URL(estado.api).hostname) === VIEJO;
  return viejo && !confirmado && ahora >= CADUCA ? APAGADO : estado;
}

function createServidor({ url = URL_ESTADO, settings, saveSettings, fetch, fijo = null, ahora = Date.now, alCambiar = () => {} }) {
  let confirmado = null; // leído de GitHub en esta sesión
  let primera = true; // aún no se ha terminado de mirar ni una vez
  let ultimo = 0;
  let trabajo = null;
  let reloj = null;

  const actual = () => {
    if (fijo) return { api: fijo, web: POR_DEFECTO.web };
    return confirmado ? vigente(confirmado, ahora(), true) : vigente(leer(settings.servidor) || POR_DEFECTO, ahora(), false);
  };
  let avisado = actual().api;

  function mirar() {
    if (fijo) return Promise.resolve();
    if (trabajo) return trabajo;
    ultimo = ahora();
    trabajo = (async () => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(ESPERA_MS), cache: "no-store" });
        const nuevo = res.ok ? leer(await res.json()) : null;
        if (nuevo) {
          confirmado = nuevo;
          if (JSON.stringify(settings.servidor) !== JSON.stringify(nuevo)) {
            settings.servidor = nuevo;
            saveSettings();
          }
        }
      } catch {
        // Sin GitHub: se sigue con lo último que se sabía
      }
      if (actual().api !== avisado) {
        avisado = actual().api;
        alCambiar(actual(), primera);
      }
      primera = false;
    })().finally(() => (trabajo = null));
    return trabajo;
  }

  return {
    // Al arrancar. Quien pida la dirección antes de saberla, espera.
    start() {
      mirar();
      reloj ||= setInterval(mirar, CADA_MS);
      reloj.unref?.();
    },
    // Dirección de la API, o null si está apagada
    async api() {
      if (trabajo && !confirmado) await trabajo;
      return actual().api;
    },
    actual,
    // Tras un fallo de red: puede que el servidor se haya mudado
    fallo() {
      if (ahora() - ultimo > MINIMO_MS) mirar();
    },
    mirar,
  };
}

module.exports = { createServidor, leer, URL_ESTADO };
