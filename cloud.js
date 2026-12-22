// =====================================================================
// Cuenta y nube (sharingan_api; dónde está lo dice servidor.js)
// =====================================================================
// La cuenta es opcional. Con sesión iniciada, la biblioteca, el PokéPark y
// el progreso de los logros se guardan también en la cuenta: se suben unos
// segundos después de cada cambio y se bajan al arrancar. El token de sesión
// se guarda cifrado con el almacén seguro de Windows.
//
// Reglas de sincronización:
//  - Los datos del PC son de otra cuenta (settings.cloudDataOwner, que no
//    se borra al cerrar sesión): se sustituyen por los de la cuenta nueva
//    (y si es nueva, se empieza de cero). Nunca se mezclan dos usuarios.
//  - Primera vez que este PC entra en una cuenta (o vuelve a entrar la
//    misma tras cerrar sesión): si una de las dos partes está vacía se usa
//    la otra; si las dos tienen datos se combinan (nada se pierde) y el
//    resultado se sube.
//  - Después: si hay cambios locales sin subir (p. ej. sin conexión) se
//    combinan con los de la nube; si no, se baja la versión de la nube si
//    es más nueva que la última sincronización.
//
// Perfil (desde 3.2.3): ajustes y claves (IA, Spotify, tiendas) también van
// con la cuenta (ruta "profile", cifradas en el servidor). Lo de la nube
// gana si ha cambiado desde la última vez; al cerrar sesión las claves se
// borran del PC.
const crypto = require("crypto");
const PUSH_DELAY_MS = 4000;

class CloudError extends Error {
  constructor(code, status, serverMessage) {
    super(code);
    this.code = code;
    this.status = status;
    this.serverMessage = serverMessage || null; // texto ya listo para enseñar (economía del PokéPark)
  }
}

const MESSAGES = {
  invalid_credentials: "Usuario o contraseña incorrectos.",
  username_taken: "Ese nombre de usuario ya existe.",
  invalid_username: "El usuario debe tener de 3 a 20 caracteres: letras, números, punto, guion o guion bajo.",
  invalid_password: "La contraseña debe tener al menos 8 caracteres.",
  bad_password: "Esa no es tu contraseña de ahora.",
  too_many_attempts: "Demasiados intentos fallidos. Espera unos minutos.",
  too_many_accounts: "Se han creado demasiadas cuentas desde tu conexión. Prueba dentro de una hora.",
  unauthorized: "Tu sesión ha caducado. Vuelve a iniciar sesión.",
  forbidden: "No tienes permiso para hacer eso.",
  rate_limited: "Vas demasiado rápido. Espera un momento.",
  not_completed: "Solo puedes puntuar juegos que te hayas pasado.",
  invalid_title: "El título debe tener entre 4 y 120 caracteres.",
  invalid_body: "El texto es demasiado corto o demasiado largo.",
  not_found: "No se ha encontrado.",
  network: "No se puede conectar con el servidor. Revisa tu conexión.",
  apagado: "El servidor vuelve en unos días. Lo tuyo se guarda en este PC y se subirá solo.",
  invalid_channel: "Ese canal no existe.",
  invalid_type: "Elige si es un bug, una sugerencia o una duda.",
  invalid_rating: "La nota tiene que ser de 1 a 5 estrellas.",
  invalid_comment: "El comentario es demasiado largo (máximo 2000 caracteres).",
  invalid_email: "Ese correo no es válido.",
  email_taken: "Ese correo ya lo usa otra cuenta.",
  mail_failed: "No se ha podido enviar el correo. Prueba en un rato.",
  invalid_code: "El código no es correcto o ha caducado.",
  friend_self: "No puedes agregarte a ti mismo.",
  too_many_requests: "Tienes demasiadas solicitudes de amistad pendientes.",
  invalid_image: "Esa imagen no vale. Prueba con un PNG, JPG o WebP.",
  invalid_status: "Ese estado no vale para este reporte.",
  too_large_library: "Tu biblioteca es demasiado grande para guardarla en la cuenta.",
  too_large_pokepark: "Los datos del PokéPark son demasiado grandes para guardarlos en la cuenta.",
  missing_config: "El servidor todavía no está configurado.",
  config_error: "El servidor está mal configurado. Avisa al administrador.",
  invalid_config: "El servidor está mal configurado. Avisa al administrador.",
  db_connection_failed: "El servidor no puede conectar con la base de datos.",
  server_error: "El servidor ha tenido un error. Prueba otra vez en un rato.",
  user_not_found: "No existe ningún usuario con ese nombre.",
  trade_self: "No puedes intercambiar contigo mismo.",
  too_many_trades: "Ya tienes 6 ofertas de intercambio pendientes. Cancela alguna antes.",
  already_offered: "Ya has ofrecido ese Pokémon en otro intercambio.",
  trade_unavailable: "Ese intercambio ya no está disponible.",
  invalid_mon: "Ese Pokémon no se puede intercambiar.",
};
const describe = (err) => {
  if (MESSAGES[err?.code]) return MESSAGES[err.code];
  if (err?.serverMessage) return err.serverMessage;
  if (/^http_5/.test(err?.code || "")) return "El servidor no responde bien ahora mismo. Prueba en un rato.";
  return "Ha fallado la conexión con el servidor.";
};

function createCloud(hooks) {
  const { safeStorage, settings, saveSettings, notify, servidor } = hooks;
  let pushTimer = null;
  let pushing = false;
  let entering = false; // entrando en una cuenta: no se marca ni se sube nada hasta acabar
  const dirty = new Set(settings.cloudDirty || []);

  // ------------------------------------------------------------ Sesión
  function token() {
    if (!settings.cloudToken) return null;
    try {
      return safeStorage.decryptString(Buffer.from(settings.cloudToken, "base64"));
    } catch {
      return null;
    }
  }

  function setSession(tok, user) {
    if (tok) settings.cloudToken = safeStorage.encryptString(tok).toString("base64");
    else delete settings.cloudToken;
    // Sin sesión no se queda ninguna clave de la cuenta en el PC.
    if (!tok && settings.cloudProfileUser != null) clearProfile();
    if (user) settings.cloudUser = user;
    else delete settings.cloudUser;
    saveSettings();
    notify("cloud:status", status());
  }

  const user = () => (token() ? settings.cloudUser || null : null);

  // Lo que hay en el PC es de otra cuenta (p. ej. falló la red al cambiar):
  // no se sube hasta que se sustituya por lo de la cuenta actual.
  const foreignData = () => {
    const owner = settings.cloudDataOwner ?? settings.cloudLinkedUser ?? null;
    return owner != null && owner !== settings.cloudUser?.id;
  };

  function status() {
    return {
      user: user(),
      lastSync: settings.cloudLastSync || null,
      pending: dirty.size > 0,
      syncing: pushing,
      // Para pedir las fotos de perfil (?r=avatar&u=<id>&v=<versión>)
      apiUrl: servidor.actual().api,
      webUrl: servidor.actual().web,
    };
  }

  // ------------------------------------------------------------ HTTP
  async function api(route, { body, query, auth = true, timeout = 20000 } = {}) {
    const base = await servidor.api();
    if (!base) throw new CloudError("apagado", 0);
    const url = new URL(base);
    url.searchParams.set("r", route);
    for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, String(v));
    const headers = { "Content-Type": "application/json", Accept: "application/json" };
    const tok = auth ? token() : null;
    if (tok) {
      headers.Authorization = `Bearer ${tok}`;
      headers["X-Auth-Token"] = tok;
    }
    let res;
    try {
      res = await fetch(url, {
        method: body ? "POST" : "GET",
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeout),
      });
    } catch {
      servidor.fallo();
      throw new CloudError("network", 0);
    }
    const json = await res.json().catch(() => null);
    if (!json || !json.ok) {
      const code = json?.error || `http_${res.status}`;
      // Token caducado o anulado: se cierra la sesión local. Solo si lo dice
      // la API: la página de otro (dominio caducado, wifi de un hotel) no.
      if (res.status === 401 && json?.error === "unauthorized" && tok && route !== "auth/login") setSession(null, null);
      throw new CloudError(code, res.status, typeof json?.message === "string" ? json.message : null);
    }
    return json;
  }

  // Envoltorio para IPC: { ok, ...datos } o { ok: false, error }.
  const safe = (fn) => async (...args) => {
    try {
      return { ok: true, ...(await fn(...args)) };
    } catch (err) {
      if (!(err instanceof CloudError)) console.error("nube", err);
      return { ok: false, error: describe(err), code: err?.code };
    }
  };

  // ------------------------------------------------------------ Combinar
  // Tiempo jugado de dos PCs: se queda lo mayor y se juntan los días.
  function mergePlay(a, b) {
    if (!a) return b;
    const out = { ...a, ...b };
    for (const k of ["playSecs", "lastPlayed", "playSessions"]) {
      const v = Math.max(Number(a[k]) || 0, Number(b[k]) || 0);
      if (v) out[k] = v;
    }
    const days = [...new Set([...(a.playDays || []), ...(b.playDays || [])])].sort().slice(-120);
    if (days.length) out.playDays = days;
    // Segundos por día: lo mayor de cada día
    const log = { ...(a.playLog || {}) };
    for (const [d, s] of Object.entries(b.playLog || {})) log[d] = Math.max(Number(log[d]) || 0, Number(s) || 0);
    if (Object.keys(log).length) out.playLog = log;
    return out;
  }

  function mergeLibrary(local, remote) {
    const byId = (list) => new Map((list || []).map((g) => [Number(g.id), g]));
    const completed = byId(remote?.completedGames);
    for (const [id, g] of byId(local?.completedGames)) completed.set(id, mergePlay(completed.get(id), g));
    const games = byId(remote?.games);
    for (const [id, g] of byId(local?.games)) games.set(id, mergePlay(games.get(id), g));
    for (const id of completed.keys()) games.delete(id); // pasado gana a pendiente

    const sagas = new Map();
    for (const s of [...(remote?.sagas || []), ...(local?.sagas || [])]) {
      const key = String(s.name || "").trim().toLowerCase();
      const prev = sagas.get(key);
      if (!prev) sagas.set(key, { ...s, gameIds: [...(s.gameIds || [])] });
      else for (const id of s.gameIds || []) if (!prev.gameIds.includes(id)) prev.gameIds.push(id);
    }
    return { games: [...games.values()], completedGames: [...completed.values()], sagas: [...sagas.values()] };
  }

  // PokéPark: no se puede mezclar con sentido; se queda el que más progreso tiene.
  function pickPokepark(local, remote) {
    const mons = (p) => [...(p?.party || []), ...(p?.box || []), ...(p?.boxes || []).flat(), ...Object.values(p?.eevee || {})].filter(Boolean);
    const score = (p) => mons(p).reduce((acc, m) => acc + (m.lv || 0), 0) + Object.keys(p?.legends || {}).length;
    if (!remote) return local;
    if (!local) return remote;
    return score(local) >= score(remote) ? local : remote;
  }

  function mergeStats(local, remote) {
    const out = { ...(remote || {}) };
    for (const [k, v] of Object.entries(local || {})) {
      if (typeof v === "number") out[k] = Math.max(v, out[k] || 0);
      else if (Array.isArray(v)) out[k] = [...new Set([...(out[k] || []), ...v])];
      else out[k] = v;
    }
    return out;
  }

  const isEmptyLibrary = (l) => !l || (!(l.games || []).length && !(l.completedGames || []).length && !(l.sagas || []).length);

  // ------------------------------------------------------------ Sincronizar
  async function reconcile() {
    if (!token()) return;
    const remote = await api("sync");
    const local = { library: hooks.getLibrary(), pokepark: hooks.getPokepark(), stats: hooks.getStats() };
    const me = settings.cloudUser?.id;
    const firstTime = settings.cloudLinkedUser !== me;
    const remoteNewer = remote.updatedAt && (!settings.cloudLastSync || remote.updatedAt > settings.cloudLastSync);
    const owner = settings.cloudDataOwner ?? settings.cloudLinkedUser ?? null;
    const foreign = owner != null && owner !== me;

    let library = local.library;
    let pokepark = local.pokepark;
    let stats = local.stats;
    const changedLocal = { library: false, pokepark: false };

    if (foreign) {
      // Lo del PC es de otro usuario: se cambia entero por lo de esta cuenta.
      library = remote.library || { games: [], completedGames: [], sagas: [] };
      pokepark = remote.pokepark || null;
      stats = remote.stats || {};
      changedLocal.library = changedLocal.pokepark = true;
      hooks.onSwitch?.();
    } else if (firstTime || dirty.size) {
      if (isEmptyLibrary(remote.library)) library = local.library;
      else if (isEmptyLibrary(local.library)) (library = remote.library), (changedLocal.library = true);
      else (library = mergeLibrary(local.library, remote.library)), (changedLocal.library = true);
      pokepark = pickPokepark(local.pokepark, remote.pokepark);
      changedLocal.pokepark = pokepark !== local.pokepark;
      stats = mergeStats(local.stats, remote.stats);
    } else if (remoteNewer) {
      if (remote.library) (library = remote.library), (changedLocal.library = true);
      if (remote.pokepark) (pokepark = remote.pokepark), (changedLocal.pokepark = true);
      stats = mergeStats(local.stats, remote.stats);
    }

    if (changedLocal.library) hooks.setLibrary(library);
    if (changedLocal.pokepark) hooks.setPokepark(pokepark);
    hooks.setStats(stats);
    if (changedLocal.library || changedLocal.pokepark) notify("cloud:dataChanged", { ...changedLocal, switched: foreign });

    // Se sube el resultado si había algo local que la nube no tiene (lo de
    // otro usuario nunca se sube).
    if (foreign) {
      settings.cloudLastSync = remote.updatedAt || null;
    } else if (firstTime || dirty.size || !remote.updatedAt) {
      const res = await api("sync", { body: { library, pokepark, stats } });
      settings.cloudLastSync = res.updatedAt;
    } else if (remote.updatedAt) {
      settings.cloudLastSync = remote.updatedAt;
    }
    dirty.clear();
    settings.cloudDirty = [];
    settings.cloudLinkedUser = me;
    settings.cloudDataOwner = me;
    saveSettings();
    notify("cloud:status", status());
  }

  // El PokéPark se guarda cada minuto (y a menudo al jugar): si solo ha
  // cambiado él, se sube como mucho una vez por minuto sin reiniciar la
  // espera. Lo demás (biblioteca, logros) sigue subiendo a los 4 s. Lo que
  // necesita el parque al día (dinero, tienda, encargos...) sube antes por
  // su cuenta (econ) y al cerrar se sube todo (flush).
  const PARK_PUSH_MS = 60 * 1000;
  function markDirty(what) {
    if (!token() || entering || foreignData()) return;
    dirty.add(what);
    settings.cloudDirty = [...dirty];
    const onlyPark = [...dirty].every((d) => d === "pokepark");
    if (onlyPark) {
      if (!pushTimer) pushTimer = setTimeout(() => push().catch(() => {}), PARK_PUSH_MS);
      return;
    }
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => push().catch(() => {}), PUSH_DELAY_MS);
  }

  let pushPromise = null;
  function push() {
    if (pushing) return pushPromise;
    pushPromise = doPush();
    return pushPromise;
  }

  async function doPush() {
    clearTimeout(pushTimer);
    pushTimer = null;
    if (!token() || !dirty.size || pushing || entering || foreignData()) return;
    pushing = true;
    const what = [...dirty];
    const body = {};
    if (what.includes("library")) body.library = hooks.getLibrary();
    if (what.includes("pokepark")) body.pokepark = hooks.getPokepark();
    if (what.includes("stats")) body.stats = hooks.getStats();
    try {
      const res = await api("sync", { body });
      what.forEach((w) => dirty.delete(w));
      settings.cloudDirty = [...dirty];
      settings.cloudLastSync = res.updatedAt;
      saveSettings();
    } catch (err) {
      // Sin conexión: se queda pendiente y se reintenta más tarde.
      if (err.code === "network" || err.code === "apagado") pushTimer = setTimeout(() => push().catch(() => {}), 60000);
      throw err;
    } finally {
      pushing = false;
      notify("cloud:status", status());
    }
  }

  // ------------------------------------------------------------ Perfil
  const hashOf = (p) => crypto.createHash("sha1").update(JSON.stringify(p || {})).digest("hex");
  let profileTimer = null;
  let profilePushing = false;

  function clearProfile() {
    hooks.clearProfile?.();
    delete settings.cloudProfileUser;
    delete settings.cloudProfileSync;
    delete settings.cloudProfileHash;
  }

  async function pushProfile() {
    clearTimeout(profileTimer);
    profileTimer = null;
    // Hasta haber bajado el perfil de esta cuenta no se sube nada (podría
    // ser de otra).
    if (!token() || entering || !hooks.getProfile || settings.cloudProfileUser !== settings.cloudUser?.id) return;
    if (profilePushing) {
      profileTimer = setTimeout(() => pushProfile().catch(() => {}), 2000);
      return;
    }
    const data = hooks.getProfile();
    const h = hashOf(data);
    if (h === settings.cloudProfileHash) return;
    profilePushing = true;
    try {
      const res = await api("profile", { body: data });
      settings.cloudProfileSync = res.updatedAt;
      settings.cloudProfileHash = h;
      saveSettings();
    } catch (err) {
      if (err.code === "network" || err.code === "apagado") profileTimer = setTimeout(() => pushProfile().catch(() => {}), 60000);
      throw err;
    } finally {
      profilePushing = false;
    }
  }

  // Sin reiniciar la espera: settings.json se guarda a menudo (sync, stats)
  // y si no, el perfil no llegaba a subirse nunca.
  function markProfile() {
    if (!token() || entering || profileTimer) return;
    profileTimer = setTimeout(() => {
      profileTimer = null;
      pushProfile().catch(() => {});
    }, PUSH_DELAY_MS);
  }

  async function syncProfile() {
    if (!token() || !hooks.getProfile) return;
    const me = settings.cloudUser?.id;
    // Claves de otra cuenta (p. ej. caducó su sesión): fuera antes de nada.
    if (settings.cloudProfileUser != null && settings.cloudProfileUser !== me) clearProfile();
    const remote = await api("profile");
    settings.cloudProfileUser = me;
    if (remote.data && remote.updatedAt !== settings.cloudProfileSync) {
      hooks.setProfile(remote.data);
      settings.cloudProfileSync = remote.updatedAt;
      settings.cloudProfileHash = hashOf(hooks.getProfile());
      saveSettings();
      notify("cloud:profile", {});
    } else {
      saveSettings();
      await pushProfile();
    }
  }

  // ------------------------------------------------------------ Acciones
  async function enter(route, username, password) {
    return enterWith(await api(route, { body: { username, password }, auth: false }));
  }

  // Entrar con la respuesta de la API (login, registro o contraseña nueva)
  async function enterWith(res) {
    clearTimeout(pushTimer);
    pushTimer = null;
    entering = true;
    try {
      setSession(res.token, res.user);
      await reconcile();
    } finally {
      entering = false;
    }
    await syncProfile().catch((err) => console.error("perfil", err.code || err));
    return { user: res.user };
  }

  // ------------------------------------------------------------ Economía del PokéPark
  // El dinero vive en el servidor (pokepark_econ.php). Las rutas que leen el
  // parque sincronizado (trabajo, Pokédex, encargos, vender...) necesitan que
  // esté subido: antes se sube lo pendiente.
  const ECON_READS_PARK = new Set(["econ/state", "econ/work", "econ/dex", "econ/task", "econ/sell", "econ/pokedle"]);
  async function econ(route, body, query) {
    if (typeof route !== "string" || !/^econ\/[a-z/]+$/.test(route)) throw new CloudError("not_found", 404);
    if (ECON_READS_PARK.has(route)) {
      if (pushing) await pushPromise?.catch(() => {});
      if (dirty.has("pokepark")) await push();
    }
    return api(route, { body, query });
  }

  const actions = {
    status: async () => status(),
    econ: (route, body, query) => econ(route, body, query),
    register: (username, password) => enter("auth/register", username, password),
    login: (username, password) => enter("auth/login", username, password),
    logout: async () => {
      await push().catch(() => {});
      await pushProfile().catch(() => {});
      await api("auth/logout", { body: {} }).catch(() => {});
      delete settings.cloudLinkedUser;
      delete settings.cloudLastSync;
      setSession(null, null);
      dirty.clear();
      settings.cloudDirty = [];
      saveSettings();
      return {};
    },
    // Cuenta (account.php): correo, recuperar contraseña, datos y privacidad
    setEmail: async (email) => api("account/email", { body: { email } }),
    verifyEmail: async (code) => api("account/email/verify", { body: { code } }),
    removeEmail: async () => api("account/email/remove", { body: {} }),
    setPrivacy: async (priv) => api("account/privacy", { body: { private: !!priv } }),
    forgot: async (login) => api("auth/forgot", { body: { login }, auth: false }),
    resetPassword: async (login, code, password) => enterWith(await api("auth/reset", { body: { login, code, password }, auth: false })),
    // Cierra las demás sesiones; esta sigue con el token nuevo
    changePassword: async (current, password) => {
      const res = await api("account/password", { body: { current, password } });
      setSession(res.token, settings.cloudUser);
      return {};
    },
    exportData: async () => api("account/export"),
    // Borrar la cuenta: en el servidor se va todo; aquí se cierra la sesión
    // sin subir nada (ya no hay a dónde).
    deleteAccount: async (password) => {
      await api("account/delete", { body: { password } });
      clearTimeout(pushTimer);
      dirty.clear();
      settings.cloudDirty = [];
      delete settings.cloudLinkedUser;
      delete settings.cloudLastSync;
      delete settings.cloudDataOwner;
      setSession(null, null);
      saveSettings();
      return {};
    },
    // Amigos y presencia (social.php)
    friends: async () => api("friends/list"),
    friendRequest: async (username) => api("friends/request", { body: { username } }),
    friendRespond: async (username, accept) => api("friends/respond", { body: { username, accept: !!accept } }),
    friendRemove: async (username) => api("friends/remove", { body: { username } }),
    presence: async (playing, listening) => api("presence/set", { body: { playing: playing || null, listening: listening || null } }),
    refreshMe: async () => {
      const res = await api("auth/me");
      settings.cloudUser = res.user;
      saveSettings();
      return { user: res.user };
    },
    syncNow: async () => {
      await push();
      await reconcile();
      await syncProfile();
      return status();
    },
    ratingsAvg: async (ids) => api("ratings/avg", { query: { ids: (ids || []).slice(0, 300).join(",") }, auth: false }),
    ratingsMine: async () => api("ratings/mine"),
    // Antes de puntuar se sube la biblioteca: el servidor comprueba que el
    // juego está en tus pasados.
    rate: async (gameId, score) => {
      if (dirty.has("library")) await push();
      return api("ratings/set", { body: { gameId, score } });
    },
    // Reseña: nota y comentario (opcional) desde la página del juego.
    review: async (gameId, score, comment) => {
      if (dirty.has("library")) await push();
      return api("ratings/set", { body: { gameId, score, comment: String(comment || "").slice(0, 2000) } });
    },
    reviews: async (gameId, offset) => api("reviews/list", { query: { gameId, offset: offset || 0 } }),
    moderateReview: async (gameId, userId) => api("reviews/moderate", { body: { gameId, userId } }),
    // Foto de perfil (data URL ya recortada en la ventana) o null para quitarla.
    setAvatar: async (image) => {
      const res = await api("users/avatar", { body: image ? { image } : { remove: true } });
      if (settings.cloudUser) {
        settings.cloudUser = { ...settings.cloudUser, avatarV: res.avatarV ?? null };
        saveSettings();
        notify("cloud:status", status());
      }
      return { avatarV: res.avatarV ?? null };
    },
    reports: async (filters) => api("reports/list", { query: filters || {}, auth: false }),
    report: async (id) => api("reports/get", { query: { id }, auth: false }),
    myReports: async () => api("reports/mine"),
    createReport: async (data) => api("reports/create", { body: data }),
    replyReport: async (id, body) => api("reports/reply", { body: { id, body } }),
    setReportStatus: async (id, st) => api("reports/status", { body: { id, status: st } }),
    chat: async (channel, after) => api("chat/list", { query: { channel, after: after || 0 }, auth: false }),
    sendChat: async (channel, body) => api("chat/send", { body: { channel, body } }),
    deleteChat: async (id) => api("chat/delete", { body: { id } }),
    achievements: async () => api("achievements/list"),
    unlock: async (ids) => api("achievements/unlock", { body: { ids } }),
    lock: async (ids) => api("achievements/lock", { body: { ids } }),
    // Con sesión se manda el token: así el perfil dice si sois amigos
    profile: async (username) => api("users/profile", { query: { username } }),
    trades: async () => api("trades/list"),
    tradeOffer: async (to, mon) => api("trades/offer", { body: { to, mon } }),
    tradeAccept: async (id, mon) => api("trades/accept", { body: { id, mon } }),
    tradeCancel: async (id) => api("trades/cancel", { body: { id } }),
    tradeReject: async (id) => api("trades/reject", { body: { id } }),
    tradeClaim: async (id) => api("trades/claim", { body: { id } }),
  };

  const ipc = Object.fromEntries(Object.entries(actions).map(([k, fn]) => [k, safe(fn)]));

  return {
    ipc,
    markDirty,
    loggedIn: () => !!token(),
    avisar: () => notify("cloud:status", status()),
    // Al arrancar: bajar/combinar lo de la cuenta (sin bloquear la app).
    start: () => {
      if (!token()) return;
      // El usuario guardado puede tener permisos viejos (admin/tester): se
      // pide de nuevo al arrancar.
      api("auth/me")
        .then((res) => {
          if (!res?.user) return;
          settings.cloudUser = res.user;
          saveSettings();
          notify("cloud:status", status());
        })
        .catch(() => {});
      reconcile()
        .catch((err) => console.error("sync inicial", err.code || err))
        .then(() => syncProfile())
        .catch((err) => console.error("perfil", err.code || err));
    },
    // Al volver a la ventana (como mucho cada 5 min): por si se cambió algo
    // en otro PC (p. ej. un token renovado allí).
    syncProfile: () => syncProfile().catch(() => {}),
    markProfile,
    econ,
    describe,
    flush: () => Promise.all([push().catch(() => {}), pushProfile().catch(() => {})]),
    // IA (ai.js): la API la pasa a OmniRoute; puede tardar más que lo normal.
    ai: (route, body) => api(route, { body, timeout: 120000 }),
    // Client ID de Spotify del dueño (solo se lo da la API a él).
    spotifyClient: async () => (await api("spotify/client")).clientId || null,
  };
}

module.exports = { createCloud };
