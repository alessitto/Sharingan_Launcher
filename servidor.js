// =====================================================================
// Dónde está el servidor (servidor.json en el repo público de la app)
// =====================================================================
// Para poder mudarse sin sacar una versión, la app lee servidor.json de GitHub
// al abrirse y cada media hora, y guarda lo último que leyó:
//   { "api": "https://…/index.php", "web": "https://…/" }  → ese servidor
//   { "api": null }                                        → apagado
// Con "hasta" (fecha), esa dirección se da por apagada desde ese momento.
// Solo se aceptan los dominios de DOMINIOS: aunque alguien cambiara el
// archivo, la sesión nunca se manda a otro sitio. alejandrodev.es ya no está:
// caduca el 28-12-2026 y lo puede registrar cualquiera.
const URL_ESTADO = "https://raw.githubusercontent.com/alessitto/Sharingan_Launcher/main/servidor.json";
const DOMINIOS = ["utrevo.es"];
const CADA_MS = 30 * 60 * 1000;
const MINIMO_MS = 5 * 60 * 1000;
const ESPERA_MS = 6000;

const POR_DEFECTO = {
  api: "https://sharingan.utrevo.es/sharingan_api/index.php",
  web: "https://sharingan.utrevo.es/",
};

const nuestro = (host) => DOMINIOS.some((d) => host === d || host.endsWith(`.${d}`));

function urlValida(v) {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.port || u.username || u.password || !nuestro(u.hostname)) return null;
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

// Lo que vale de un estado en este momento.
const vigente = (estado, ahora) => (!estado.api || (estado.hasta && ahora >= Date.parse(estado.hasta)) ? APAGADO : estado);

function createServidor({ url = URL_ESTADO, settings, saveSettings, fetch, fijo = null, ahora = Date.now, alCambiar = () => {} }) {
  let confirmado = null; // leído de GitHub en esta sesión
  let primera = true; // aún no se ha terminado de mirar ni una vez
  let ultimo = 0;
  let trabajo = null;
  let reloj = null;

  const actual = () => {
    if (fijo) return { api: fijo, web: POR_DEFECTO.web };
    return vigente(confirmado || leer(settings.servidor) || POR_DEFECTO, ahora());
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
