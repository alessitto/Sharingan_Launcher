// =====================================================================
// PokéPark
// =====================================================================
// Un parque con tu equipo (hasta 6 Pokémon) y hasta 10 Pokémon salvajes.
// Con el equipo lleno, lo que se captura va a las Cajas (10 de 6×5, más la
// colección Eevee), desde donde se elige quién está en el equipo (y por
// tanto en el parque).
// Al principio solo se elige el inicial; el resto se captura con Poké Balls
// entre los salvajes que van apareciendo (siempre en su primera etapa).
// Mientras la app está abierta tu equipo gana experiencia, se le da de comer
// (bayas), se le limpia (amistad) y evoluciona como en los juegos (nivel,
// piedras, amistad, día/noche, objeto equipado e intercambio con otros
// jugadores). De vez en cuando aparecen objetos en el parque o los encuentra
// algún Pokémon. Los variocolor salen con la probabilidad de los juegos.
//
// Datos: assets/pokepark/pokedex.json (generado desde PokeAPI). Sprites:
// animados estilo 5ª gen de Pokémon Showdown cuando existen; si no, el
// sprite fijo del mismo estilo con un pequeño "respirar" por CSS.
// Estado: userData/pokepark.json (vía main.js).
//
// Usa helpers globales de index.html: openModal, confirmDialog, icon,
// escapeHtml, showNotification y Swal.
(() => {
  "use strict";

  // ------------------------------------------------------------ Constantes
  const PARTY_MAX = 6;
  // Cajas: los capturados con el equipo lleno van aquí. No están en el parque
  // (no ganan exp ni amistad, no comen ni evolucionan) hasta que vuelven al
  // equipo. 10 cajas de 6×5 (5 equipos por caja) con huecos fijos.
  const BOX_COUNT = 10;
  const BOX_COLS = 6;
  const BOX_SIZE = BOX_COLS * 5;
  // Colección Eevee: Eevee en el centro y sus 8 evoluciones alrededor.
  const EEVEE_LINE = [133, 134, 135, 136, 196, 197, 470, 471, 700];
  // Fondos de las cajas: los de Pokémon Esmeralda (assets/pokepark/walls/NN.png,
  // clases .pp-wall-N de pokepark.css), en el orden del juego.
  const WALLS = ["Bosque", "Ciudad", "Desierto", "Sabana", "Peñasco", "Volcán", "Nieve", "Cueva", "Playa", "Fondo marino", "Río", "Cielo", "Lunares", "Centro Pokémon", "Máquina", "Sencillo"];
  // Los 10 fondos dibujados de antes de la 3.4.1, a su equivalente de Esmeralda.
  const OLD_WALLS = [0, 1, 2, 3, 7, 5, 6, 8, 9, 11];
  const START_LEVEL = 5;
  const START_FRIENDSHIP = 70;
  const FRIENDSHIP_MAX = 255;
  const FRIENDSHIP_EVO = 160; // amistad alta (como en los juegos actuales)
  const TICK_MS = 60 * 1000; // el parque "late" cada minuto
  const EXP_EVERY_TICKS = 3; // exp pasiva cada 3 minutos con la app abierta
  const FEED_WINDOW_MS = 4 * 60 * 60 * 1000; // cada 4 h se puede volver a alimentar
  const FEED_MAX = 5; // las 5 primeras tomas de cada ventana dan exp
  const CLEAN_COOLDOWN_MS = 2 * 60 * 60 * 1000;
  const CLEAN_FRIENDSHIP = 3;
  const PASSIVE_FRIENDSHIP_TICKS = 30; // +1 de amistad cada 30 min con la app abierta
  // Los objetos del suelo hay que recogerlos a mano: duran 30 min y no hay
  // más de 15 a la vez. Así el parque no se "farmea" dejándolo abierto.
  const GROUND_MAX = 15;
  const GROUND_CHANCE = 0.06; // por minuto (~1 objeto cada 17 min)
  const GROUND_TTL_MS = 30 * 60 * 1000;
  const FIND_CHANCE = 0.002; // por minuto y Pokémon del equipo: solo Poké Balls (~1 cada 8 h)
  const MOVE_SUBST_LEVEL = 33; // "conoce el movimiento X" -> nivel aproximado
  const SPECIAL_SUBST_LEVEL = 36; // condiciones de combate/lugar -> nivel aproximado

  // Salvajes: siempre en su primera etapa, se quedan un rato y se van.
  const WILD_MAX = 10;
  const WILD_STAY_MIN = [40, 150]; // minutos
  const WILD_LEVEL = [3, 12];
  const CATCH_RATE = 0.4; // igual para todos
  const FLEE_CHANCE = 0.15; // tras fallar una captura
  const START_BALLS = 5;

  // Variocolor: la probabilidad de los juegos actuales (1/4096) y con el
  // Amuleto Iris (3/4096). Legendarios, singulares y ultraentes, nunca.
  const SHINY_ODDS = 1 / 4096;
  const SHINY_CHARM_ODDS = 3 / 4096;
  const CHARM_CHANCE = 0.01; // de cada objeto que aparece en el suelo

  // Liberar no tiene límite; si se va uno del equipo, los demás pierden un
  // corazón de amistad.
  const RELEASE_PENALTY = FRIENDSHIP_MAX / 5;

  // Iniciales de las 9 generaciones.
  const STARTERS = [1, 4, 7, 152, 155, 158, 252, 255, 258, 387, 390, 393, 495, 498, 501, 650, 653, 656, 722, 725, 728, 810, 813, 816, 906, 909, 912];

  // Pokédólares. Se empieza con 3.000 ₽ como en los juegos y se vende por la
  // mitad de lo que cuesta. Precios de compra oficiales (Espada/Escudo y
  // Escarlata/Púrpura) donde existen; los objetos que en los juegos no se
  // pueden comprar llevan un precio acorde a su rareza.
  const START_MONEY = 3000;
  const BALL_PRICE = 200;
  const STONE_SLUGS = new Set(["fire-stone", "water-stone", "thunder-stone", "leaf-stone", "ice-stone", "moon-stone", "sun-stone", "shiny-stone", "dusk-stone", "dawn-stone"]);
  const SWEET_SLUGS = new Set(["strawberry-sweet", "berry-sweet", "love-sweet", "star-sweet", "clover-sweet", "flower-sweet", "ribbon-sweet"]);
  const RARE_SLUGS = new Set(["chipped-pot", "masterpiece-teacup", "metal-alloy"]);
  // Las bayas solo se venden (en los juegos tampoco se compran).
  const BERRY_SELL = { "oran-berry": 40, "sitrus-berry": 100, "cheri-berry": 40, "chesto-berry": 40, "pecha-berry": 40, "rawst-berry": 40, "aspear-berry": 40, "razz-berry": 60, "pinap-berry": 60, "lum-berry": 250 };
  function buyPrice(slug) {
    if (slug === "poke-ball") return BALL_PRICE;
    if (STONE_SLUGS.has(slug)) return 3000;
    if (SWEET_SLUGS.has(slug)) return 500;
    if (RARE_SLUGS.has(slug)) return 6000;
    if (slug === "oval-stone" || slug === "razor-fang" || slug === "razor-claw") return 2000;
    if (heldItems.has(slug)) return 2000; // objetos para evolucionar por intercambio
    if (useItems.has(slug)) return 3000; // manzanas, tetera, armaduras...
    if (megaStones.has(slug)) return MEGA_PRICE;
    return 0;
  }
  const sellPrice = (slug) => BERRY_SELL[slug] || Math.floor(buyPrice(slug) / 2);
  const fmtNum = (n) => Math.floor(n).toLocaleString("es-ES", { useGrouping: "always" });
  const fmtMoney = (n) => `${fmtNum(n)} ₽`;

  // Visitas: legendarios, singulares y ultraentes llegan al azar, se quedan
  // 8 h y su amistad se conserva entre visitas. Cuanta más amistad, más
  // posibilidades de que sea ese el que vuelva.
  const VISIT_MS = 8 * 60 * 60 * 1000;

  // Megaevolución: con su megapiedra equipada, un Pokémon de tu equipo puede
  // megaevolucionar desde su ficha. Dura 2 h y después hay que esperar otras
  // 2 h para volver a hacerlo. Las megapiedras solo se compran en la tienda.
  const MEGA_MS = 2 * 60 * 60 * 1000;
  const MEGA_COOLDOWN_MS = 2 * 60 * 60 * 1000;
  const MEGA_PRICE = 10000;
  // Al expulsarlo se va molesto: su amistad queda un pelín por debajo de la
  // de un legendario nuevo (peso 0,99 frente a 1), así vuelve algo menos.
  const EXPEL_FRIENDSHIP = -0.2;
  const VISIT_CHANCE = 1 / 720; // por minuto con la app abierta (~12 h de media)
  const VISIT_LEVEL = 100;
  const VISIT_START_FRIENDSHIP = 0;
  const visitWeight = (fr) => 1 + fr / 20; // amistad máxima ≈ x13

  const SHOWDOWN = "https://play.pokemonshowdown.com/sprites";
  const SPRITE_ANI = (id, shiny) => `${SHOWDOWN}/gen5ani${shiny ? "-shiny" : ""}/${id}.gif`;
  const SPRITE_PNG = (id, shiny) => `${SHOWDOWN}/gen5${shiny ? "-shiny" : ""}/${id}.png`;
  // Sprites originales de los objetos, incluidos en la app (assets/pokepark/items).
  const ITEM_IMG = (slug) => `assets/pokepark/items/${slug}.png`;
  const EXTRA_ITEMS = { "poke-ball": "Poké Ball", "shiny-charm": "Amuleto Iris" };

  // Bayas: exp base (escala con el nivel) y amistad. "w" = probabilidad de salir.
  const BERRIES = {
    "oran-berry": { n: "Baya Aranja", exp: 50, fr: 1, w: 10, desc: "Muy nutritiva: buena experiencia." },
    "sitrus-berry": { n: "Baya Zidra", exp: 100, fr: 1, w: 4, desc: "Jugosa y rara: mucha experiencia." },
    "cheri-berry": { n: "Baya Zreza", exp: 35, fr: 1, w: 8, desc: "Picante. Un poco de todo." },
    "chesto-berry": { n: "Baya Atania", exp: 35, fr: 1, w: 8, desc: "Dura y seca. Un poco de todo." },
    "pecha-berry": { n: "Baya Meloc", exp: 25, fr: 2, w: 8, desc: "Muy dulce: les gusta." },
    "rawst-berry": { n: "Baya Safre", exp: 35, fr: 1, w: 7, desc: "Amarga. Un poco de todo." },
    "aspear-berry": { n: "Baya Perasi", exp: 35, fr: 1, w: 7, desc: "Ácida. Un poco de todo." },
    "razz-berry": { n: "Baya Frambu", exp: 15, fr: 4, w: 5, desc: "Su favorita: algo más de amistad." },
    "pinap-berry": { n: "Baya Pinia", exp: 70, fr: 1, w: 5, desc: "Les da energía: más experiencia." },
    "lum-berry": { n: "Baya Ziuela", exp: 180, fr: 3, w: 1.5, desc: "Rarísima. Experiencia y amistad." },
  };

  // Objetos que no se pueden conseguir porque solo los usan formas regionales
  // o legendarios (que no se pueden elegir).
  const ITEM_BLOCKLIST = new Set(["galarica-cuff", "galarica-wreath", "scroll-of-darkness", "scroll-of-waters"]);
  const COMMON_STONES = new Set(["fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone"]);

  // Disparadores de PokeAPI que en el parque se aproximan a "subir de nivel".
  const LEVEL_LIKE_TRIGGERS = new Set(["level-up", "spin"]);
  const SUBST_TRIGGERS = new Set([
    "use-move",
    "recoil-damage",
    "three-defeated-bisharp",
    "in-battle-level-up",
    "agile-style-move",
    "strong-style-move",
    "gimmighoul-coins",
  ]);

  const STAT_LABELS = ["PS", "Ataque", "Defensa", "At. Esp.", "Def. Esp.", "Velocidad"];
  const TYPE_COLORS = {
    normal: "#a8a77a", fire: "#ee8130", water: "#6390f0", electric: "#f7d02c", grass: "#7ac74c", ice: "#96d9d6",
    fighting: "#c22e28", poison: "#a33ea1", ground: "#e2bf65", flying: "#a98ff3", psychic: "#f95587", bug: "#a6b91a",
    rock: "#b6a136", ghost: "#735797", dragon: "#6f35fc", dark: "#705746", steel: "#b7b7ce", fairy: "#d685ad",
  };

  // ------------------------------------------------------------ Estado
  let dex = null; // { types, items, species: [...] }
  const byId = new Map();
  const bySlug = new Map();
  let useItems = new Set(); // se consumen para evolucionar (piedras...)
  let heldItems = new Set(); // se equipan (evolución con objeto / intercambio)
  let megas = []; // formas mega (dex.megas), con un id propio en byId
  let megaStones = new Set();
  let state = null;
  let selectedUid = null;
  let root = null;
  let ready = false;
  let tickCount = 0;
  let saveTimer = null;
  const evoQueue = [];
  let evoRunning = false;

  const esc = (s) => escapeHtml(s);
  const now = () => Date.now();
  const rand = (a, b) => a + Math.random() * (b - a);
  const pickWeighted = (entries) => {
    const total = entries.reduce((acc, [, w]) => acc + w, 0);
    let r = Math.random() * total;
    for (const [k, w] of entries) if ((r -= w) <= 0) return k;
    return entries[entries.length - 1][0];
  };

  function newState() {
    return {
      v: 2,
      party: [],
      boxes: Array.from({ length: BOX_COUNT }, () => Array(BOX_SIZE).fill(null)),
      boxNames: Array(BOX_COUNT).fill(""),
      boxWalls: Array.from({ length: BOX_COUNT }, (_, i) => i),
      wallsV: 2,
      eevee: {},
      lastBox: 0,
      bag: { "oran-berry": 3, "pecha-berry": 2, "razz-berry": 1, "poke-ball": START_BALLS },
      ground: [],
      wild: [],
      visitor: null,
      legends: {},
      money: START_MONEY,
      starter: false,
      shinyCharm: false,
      releases: { m: "", n: 0 },
      closed: false, // parque cerrado: sin salvajes ni visitas (salvo amistad máxima)
    };
  }

  // Completa un estado guardado (o venido de la cuenta) con lo que falte.
  // Los parques de antes de la 2.5 ya tenían su equipo elegido: se les da el
  // inicial por hecho, unas Poké Balls y el dinero inicial.
  function normalizeState(saved) {
    const st = saved && Array.isArray(saved.party) ? { ...newState(), ...saved } : newState();
    st.bag ||= {};
    st.ground = (st.ground || []).filter((g) => g && g.slug).map((g) => ({ ...g, at: g.at || now() }));
    st.wild ||= [];
    normalizeBoxes(st);
    st.legends ||= {};
    st.visitor ||= null;
    st.releases ||= { m: "", n: 0 };
    if (!(saved?.v >= 2) && saved && Array.isArray(saved.party)) {
      st.starter = st.party.length > 0;
      st.bag["poke-ball"] = (st.bag["poke-ball"] || 0) + START_BALLS;
      st.money = START_MONEY;
      st.v = 2;
    }
    if (typeof st.money !== "number" || !isFinite(st.money)) st.money = 0;
    return st;
  }

  // Cajas con la forma buena (10 × 30 huecos, colección Eevee) y la caja
  // antigua (una lista de hasta 60, antes de la 3.3.1) repartida en ellas.
  function normalizeBoxes(st) {
    const old = Array.isArray(st.boxes) ? st.boxes : [];
    st.boxes = Array.from({ length: BOX_COUNT }, (_, b) =>
      Array.from({ length: BOX_SIZE }, (_, i) => (Array.isArray(old[b]) && old[b][i] && old[b][i].sp ? old[b][i] : null))
    );
    const legacy = Array.isArray(st.box) ? st.box.filter((m) => m && m.sp) : [];
    const eevee = {};
    for (const [k, m] of Object.entries(st.eevee && typeof st.eevee === "object" ? st.eevee : {})) {
      if (m && m.sp && EEVEE_LINE.includes(Number(k)) && m.sp === Number(k)) eevee[k] = m;
      else if (m && m.sp) legacy.push(m);
    }
    st.eevee = eevee;
    st.boxNames = Array.from({ length: BOX_COUNT }, (_, b) => String((st.boxNames || [])[b] || "").slice(0, 20));
    const oldWalls = !(st.wallsV >= 2) && Array.isArray(st.boxWalls);
    st.boxWalls = Array.from({ length: BOX_COUNT }, (_, b) => {
      const w = Number((st.boxWalls || [])[b]);
      if (!Number.isInteger(w) || w < 0) return b % WALLS.length;
      return oldWalls ? (w === b ? b : OLD_WALLS[w % OLD_WALLS.length]) : w % WALLS.length;
    });
    st.wallsV = 2;
    st.lastBox = Number.isInteger(st.lastBox) && st.lastBox >= 0 && st.lastBox < BOX_COUNT ? st.lastBox : 0;
    const seen = new Set((st.party || []).map((m) => m.uid));
    for (const b of st.boxes) for (const m of b) if (m) seen.add(m.uid);
    for (const m of Object.values(st.eevee)) seen.add(m.uid);
    const left = [];
    for (const m of legacy) {
      if (seen.has(m.uid)) continue;
      seen.add(m.uid);
      let placed = false;
      for (const b of st.boxes) {
        const i = b.indexOf(null);
        if (i >= 0) {
          b[i] = m;
          placed = true;
          break;
        }
      }
      if (!placed) left.push(m);
    }
    // Lo que no cabe (no debería pasar) se queda aquí para no perderlo.
    st.box = left;
  }

  // Equipo + visitante (si hay): los que ganan exp, comen y hacen amigos.
  const parkMons = () => (state.visitor ? [...state.party, state.visitor] : state.party);
  // Todo lo que anda por el parque (también los salvajes).
  const allMons = () => [...parkMons(), ...state.wild];
  const monByUid = (uid) => allMons().find((m) => m.uid === uid) || null;
  const partyFull = () => state.party.length >= PARTY_MAX;
  // Sin hueco ni en el equipo ni en las cajas: no se puede capturar.
  const noRoom = () => partyFull() && !boxFree();
  const FULL_MSG = () => "Tu equipo y todas tus cajas están llenos.";
  const newUid = (p) => `${p}${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  function rollShiny(s) {
    if (isLegendary(s)) return false;
    return Math.random() < (state.shinyCharm ? SHINY_CHARM_ODDS : SHINY_ODDS);
  }
  const randomGender = (s) => (s.g === -1 ? null : Math.random() * 8 < s.g ? "f" : "m");
  const randomIvs = () => Array.from({ length: 6 }, () => Math.floor(Math.random() * 32));

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      dexSweep();
      window.electronAPI.pokeparkSave(state);
    }, 600);
  }

  // ------------------------------------------------------------ Pokédex
  const species = (id) => byId.get(Number(id));
  const speciesName = (id) => species(id)?.n || "???";
  const displayName = (mon) => mon.nick || speciesName(mon.sp);
  const itemName = (slug) => BERRIES[slug]?.n || EXTRA_ITEMS[slug] || dex.items[slug]?.n || slug;
  const isBerry = (slug) => !!BERRIES[slug];

  function isPickable(s) {
    return !s.from && !s.leg && !s.myth && !s.ub;
  }

  const isLegendary = (s) => !!(s && (s.leg || s.myth || s.ub));

  // ------------------------------------------------------------ Megaevolución
  // Forma mega que le corresponde por la piedra que lleva (Meowstic tiene una
  // para cada género).
  function megaFor(mon) {
    if (!mon?.held || mon.wild || mon.visitor || !megaStones.has(mon.held)) return null;
    return megas.find((m) => m.stone === mon.held && m.sp === mon.sp && (!m.gender || m.gender === mon.g)) || null;
  }
  // Fuerte Afecto (Greninja Ash): no lleva piedra, se despierta con la
  // amistad al máximo. Comparte duración y recarga con la megaevolución.
  const bondForm = (mon) => (mon && !mon.wild && !mon.visitor ? megas.find((m) => m.bond && m.sp === mon.sp) || null : null);
  const bondFor = (mon) => (mon?.fr >= FRIENDSHIP_MAX ? bondForm(mon) : null);
  // Forma con la que se transformó (megaKey: "bond" o la megapiedra; los de
  // antes de la 3.1.6 no la guardaban y era la piedra que llevan).
  function formOf(mon) {
    if (!mon?.megaAt) return null;
    if (mon.megaKey === "bond") return bondForm(mon);
    const m = megaFor(mon);
    return m && (!mon.megaKey || mon.megaKey === mon.held) ? m : null;
  }
  const megaActive = (mon) => !!(mon?.megaAt && now() < mon.megaAt + MEGA_MS && formOf(mon));
  const megaLeft = (mon) => Math.max(0, mon.megaAt + MEGA_MS - now());
  // Recarga pendiente (0 = puede megaevolucionar).
  const megaCooldown = (mon) => (mon.megaAt ? Math.max(0, mon.megaAt + MEGA_MS + MEGA_COOLDOWN_MS - now()) : 0);
  // Especie que se ve: la forma mega mientras dura.
  const lookSp = (mon) => (megaActive(mon) ? formOf(mon).id : mon.sp);

  // Especies a las que sirve una megapiedra (y las de su línea evolutiva previa,
  // para marcar en la tienda las que le valdrán a tu equipo cuando evolucione).
  function stoneTargets(slug) {
    const out = new Set();
    for (const m of megas.filter((x) => x.stone === slug)) {
      for (let sp = species(m.sp); sp; sp = sp.from ? species(sp.from) : null) out.add(sp.id);
    }
    return out;
  }
  const stoneOwner = (slug) => speciesName(megas.find((m) => m.stone === slug)?.sp);

  // Al quitarle la piedra (o cambiársela) mientras está megaevolucionado
  // vuelve a la normalidad y empieza la recarga.
  function endMega(mon) {
    if (!megaActive(mon) || mon.megaKey === "bond") return;
    mon.megaAt = now() - MEGA_MS;
    mon.megaOn = false;
  }

  function megaEvolve(mon, bond = false) {
    const m = bond ? bondFor(mon) : megaFor(mon);
    if (!m || megaActive(mon) || megaCooldown(mon)) return;
    mon.megaAt = now();
    mon.megaKey = bond ? "bond" : mon.held;
    mon.megaOn = true;
    save();
    transforming.add(mon.uid);
    render();
    playTransform(mon, bond);
    if (bond) {
      floatText(mon, "¡Fuerte Afecto!");
      showNotification(`¡El vínculo con ${displayName(mon)} lo ha convertido en ${m.n}!`);
      return;
    }
    floatText(mon, "¡Megaevolución!");
    window.Achievements?.track("megas");
    showNotification(`¡${displayName(mon)} ha megaevolucionado en ${m.n}!`);
  }

  // Animación en el propio parque (sin modal): se para, se vuelve una silueta
  // de luz rodeada de anillos de energía, destello, aparece la forma nueva con
  // una onda expansiva y el símbolo sobre la cabeza.
  const TRANSFORM_MS = 1900;
  function playTransform(mon, bond) {
    const el = actorOf(mon);
    if (!el) return transforming.delete(mon.uid);
    const img = el.querySelector(".pp-mon-img");
    const h = Math.max(40, (img?.offsetHeight || 64) * 1.25);
    const fx = document.createElement("span");
    fx.className = `pp-megafx${bond ? " is-bond" : ""}`;
    fx.style.setProperty("--fxh", `${h}px`);
    fx.innerHTML = `<i class="pp-megafx-orb"></i><i class="pp-megafx-ring"></i><i class="pp-megafx-ring is-b"></i><i class="pp-megafx-flash"></i><i class="pp-megafx-wave"></i><i class="pp-megafx-sym">${bond ? BOND_SVG : MEGA_SVG}</i>`;
    for (let i = 0; i < 12; i++) {
      const p = document.createElement("i");
      p.className = "pp-megafx-p";
      p.style.setProperty("--a", `${i * 30 + rand(-8, 8)}deg`);
      p.style.setProperty("--r", `${rand(50, 80)}px`);
      p.style.animationDelay = `${rand(0, 1200)}ms`;
      fx.appendChild(p);
    }
    el.appendChild(fx);
    el.classList.add("is-transforming");
    setTimeout(() => {
      transforming.delete(mon.uid);
      el.classList.remove("is-transforming");
      fx.classList.add("is-burst");
      syncActors(); // cambia al sprite nuevo justo con el destello (rehace el actor)
      if (!fx.isConnected) el.appendChild(fx);
      sparkle(mon, 14);
    }, TRANSFORM_MS);
    setTimeout(() => fx.remove(), TRANSFORM_MS + 1600);
  }

  // Se llama cada minuto: los que han agotado sus 2 h vuelven a su forma.
  function checkMegas() {
    let changed = false;
    for (const mon of state.party) {
      if (mon.megaOn && !megaActive(mon)) {
        mon.megaOn = false;
        changed = true;
        floatText(mon, "Vuelve a la normalidad", true);
        showNotification(`${displayName(mon)} ha vuelto a su forma normal.`);
      } else if (mon.megaOn) changed = true; // cuenta atrás en la ficha
    }
    return changed;
  }
  const legendKind = (s) => (s.ub ? "Ultraente" : s.myth ? "Singular" : "Legendario");

  // El sprite se pide a main.js (lo descarga y lo cachea en disco) y llega
  // como data URL, así se puede medir en un canvas cuánto hueco vacío trae
  // por debajo de los pies (--pad) y apoyarlo de verdad en el suelo.
  const spriteCache = new Map(); // id especie -> Promise<{ src, ani, w, h, pad }>

  function measureSprite(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        try {
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0);
          const d = ctx.getImageData(0, 0, w, h).data;
          let row = h - 1;
          outer: for (; row >= 0; row--) {
            for (let x = 0; x < w; x++) if (d[(row * w + x) * 4 + 3] > 40) break outer;
          }
          resolve({ w, h, pad: Math.max(0, h - 1 - row) });
        } catch {
          resolve({ w, h, pad: 0 });
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function loadSprite(sp, shiny = false) {
    const s = species(sp);
    if (!s) return Promise.resolve(null);
    const key = `${s.id}${shiny ? "s" : ""}`;
    if (spriteCache.has(key)) return spriteCache.get(key);
    const tries = s.w ? [[`propio:${s.w}${shiny ? ":shiny" : ""}`, true]] : [];
    if (s.sd) tries.push(...(s.a ? [[SPRITE_ANI(s.sd, shiny), true]] : []), [SPRITE_PNG(s.sd, shiny), false]);
    if (s.sprite) tries.push([shiny ? s.sprite.replace("/pokemon/", "/pokemon/shiny/") : s.sprite, false]);
    const p = (async () => {
      for (const [url, ani] of tries) {
        const src = await window.electronAPI.pokeparkSprite(url).catch(() => null);
        if (!src) continue;
        const m = await measureSprite(src);
        if (m) return { src, ani, ...m };
      }
      return null;
    })();
    spriteCache.set(key, p);
    p.then((r) => !r && spriteCache.delete(key)); // sin conexión: se reintentará
    return p;
  }

  function spriteHtml(sp, cls = "", shiny = false) {
    return `<img class="pp-sprite ${cls}" data-sp="${sp}" ${shiny ? 'data-shiny="1"' : ""} alt="" draggable="false">`;
  }

  // Miniatura fija (equipo, listas): el sprite de 5ª gen, con su versión
  // variocolor si lo es.
  function thumbHtml(mon, extra = "") {
    const s = species(lookSp(mon));
    const fb = s.sprite ? (mon.shiny ? s.sprite.replace("/pokemon/", "/pokemon/shiny/") : s.sprite) : "";
    return `<img src="${s.sd ? SPRITE_PNG(s.sd, mon.shiny) : fb}" alt="" ${extra} onerror="this.onerror=null;${fb && s.sd ? `this.src='${fb}'` : "this.style.visibility='hidden'"}">`;
  }
  // Sprite fijo de una especie (o forma mega, que puede no tenerlo en Showdown).
  const pngOf = (sp) => (species(sp).sd ? SPRITE_PNG(species(sp).sd) : species(sp).sprite || "");
  // Variocolor: el destello de icon() (index.html), relleno para que se vea
  // a tamaño pequeño.
  const SHINY_IC = icon("sparkles", "pp-shiny-ic");
  const SHINY_MARK = `<span class="pp-shiny-mark" title="Variocolor">${SHINY_IC}</span>`;

  // Rellena las imágenes de sprite que haya dentro de "box".
  function hydrate(box) {
    box?.querySelectorAll("img.pp-sprite[data-sp]").forEach((img) => {
      const sp = img.dataset.sp;
      const shiny = img.dataset.shiny === "1";
      const key = `${sp}${shiny ? "s" : ""}`;
      if (img.dataset.loaded === key) return;
      img.dataset.loaded = key;
      loadSprite(sp, shiny).then((r) => {
        if (!r || img.dataset.sp !== sp) return;
        img.style.setProperty("--pad", r.pad);
        img.style.setProperty("--h", r.h);
        img.classList.toggle("is-static", !r.ani);
        // Algunos PNG fijos (sobre todo de 8ª-9ª gen) llenan todo el lienzo
        // aunque el Pokémon sea pequeño: "z" en pokedex.json los encoge.
        const z = r.ani ? species(sp)?.zw : species(sp)?.z;
        if (z) img.style.setProperty("--z", z);
        else img.style.removeProperty("--z");
        img.src = r.src;
      });
    });
  }

  // Especies con los dos géneros posibles: el usuario puede elegirlo.
  function canChooseGender(mon) {
    const g = species(mon.sp)?.g;
    return g > 0 && g < 8;
  }

  // Si falla el animado se prueba el fijo de 5ª gen y después el de PokeAPI.
  function spriteError(img) {
    const sd = img.dataset.sd;
    if (img.src.includes("/gen5ani/")) {
      img.classList.add("is-static");
      img.src = SPRITE_PNG(sd);
    } else if (img.src.includes("/gen5/") && img.dataset.fb) {
      img.src = img.dataset.fb;
    } else {
      img.onerror = null;
      img.style.visibility = "hidden";
    }
  }

  function itemImg(slug, cls = "") {
    return `<img class="pp-item-img ${cls}" src="${ITEM_IMG(slug)}" alt="" draggable="false" onerror="this.onerror=null;this.style.visibility='hidden'">`;
  }

  // ------------------------------------------------------------ Stats / nivel
  const expForLevel = (l) => (l <= 1 ? 0 : l * l * l); // crecimiento "medio"

  function statsOf(mon) {
    const s = species(lookSp(mon));
    return s.s.map((b, i) => {
      const core = Math.floor(((2 * b + (mon.iv?.[i] || 0)) * mon.lv) / 100);
      return i === 0 ? core + mon.lv + 10 : core + 5;
    });
  }


  // ------------------------------------------------------------ Hora del día
  function timeOfDay(d = new Date()) {
    const h = d.getHours();
    return h >= 8 && h < 20 ? "day" : "night";
  }
  function matchesTime(t) {
    const h = new Date().getHours();
    if (t === "day") return h >= 8 && h < 20;
    if (t === "night" || t === "full-moon") return h >= 20 || h < 8;
    if (t === "dusk") return h >= 17 && h < 20;
    return true;
  }

  // ------------------------------------------------------------ Evolución
  function kindOf(d) {
    if (d.trigger === "trade" || d.tradeSpecies) return "trade";
    if (d.trigger === "use-item") return "item";
    if (LEVEL_LIKE_TRIGGERS.has(d.trigger) || SUBST_TRIGGERS.has(d.trigger)) return "level";
    return "none"; // shed, take-damage... (formas regionales o casos raros)
  }

  // Nivel mínimo efectivo (con las aproximaciones del parque).
  function levelNeeded(s, d) {
    let need = d.level || 0;
    if (d.move || d.moveType) need = Math.max(need, MOVE_SUBST_LEVEL);
    if (SUBST_TRIGGERS.has(d.trigger)) need = Math.max(need, SPECIAL_SUBST_LEVEL);
    if (d.location) need = Math.max(need, SPECIAL_SUBST_LEVEL);
    return need;
  }

  // Las evoluciones "por lugar" solo cuentan si no hay otra forma de llegar
  // a esa misma evolución (normalmente hay una piedra en juegos recientes).
  function usableDetails(s) {
    const all = s.evo || [];
    return all.filter((d) => {
      if (kindOf(d) === "none") return false;
      if (d.location) return !all.some((o) => o.to === d.to && !o.location && kindOf(o) !== "trade");
      return true;
    });
  }

  function friendshipNeeded(d) {
    if (d.happiness || d.affection) return FRIENDSHIP_EVO;
    if (d.beauty) return 170;
    return 0;
  }

  function conditionsMet(mon, d, mode, item) {
    const kind = kindOf(d);
    if (kind === "none") return false;
    // Intercambio: "item" es la especie por la que se ha cambiado.
    if (mode === "trade") {
      if (kind !== "trade") return false;
      if (d.held && mon.held !== d.held) return false;
      if (d.tradeSpecies && species(item)?.slug !== d.tradeSpecies) return false;
      return true;
    }
    if (kind === "trade") return false;
    if (mode === "item") {
      if (kind !== "item" || d.item !== item) return false;
    } else if (kind !== "level") return false;
    const s = species(mon.sp);
    const need = levelNeeded(s, d);
    if (need && mon.lv < need) return false;
    if (mon.fr < friendshipNeeded(d)) return false;
    if (d.held && mon.held !== d.held) return false;
    if (d.time && !matchesTime(d.time)) return false;
    if (d.gender === 1 && mon.g !== "f") return false;
    if (d.gender === 2 && mon.g !== "m") return false;
    if (d.party && !state.party.some((m) => m !== mon && species(m.sp)?.slug === d.party)) return false;
    if (d.partyType && !state.party.some((m) => m !== mon && species(m.sp)?.t.includes(d.partyType))) return false;
    if (d.atkdef != null) {
      const [, atk, def] = statsOf(mon);
      const rel = atk > def ? 1 : atk < def ? -1 : 0;
      if (rel !== d.atkdef) return false;
    }
    return true;
  }

  // Evolución posible ahora mismo (o null). Si hay varias (Wurmple), se
  // decide de forma fija por el Pokémon para que no cambie cada vez.
  function findEvolution(mon, mode, item) {
    const s = species(mon.sp);
    const pool = mode === "trade" ? (s.evo || []).filter((d) => kindOf(d) === "trade") : usableDetails(s);
    const ok = pool
      .filter((d) => conditionsMet(mon, d, mode, item))
      // Primero las de movimiento (como en los juegos: Sylveon gana a Espeon y
      // Umbreon si se cumple lo suyo) y después las más concretas (objeto, hora...).
      .sort((a, b) => Number(!!(b.move || b.moveType)) - Number(!!(a.move || a.moveType)) || Object.keys(b).length - Object.keys(a).length);
    if (!ok.length) return null;
    const targets = [...new Set(ok.map((d) => d.to))];
    if (targets.length === 1 || ok[0].move || ok[0].moveType || ok[0].held || ok[0].time) return ok[0];
    const h = [...mon.uid].reduce((acc, c) => acc + c.charCodeAt(0), 0);
    const to = targets[h % targets.length];
    return ok.find((d) => d.to === to);
  }

  function describeDetail(d) {
    const kind = kindOf(d);
    const parts = [];
    if (kind === "trade") {
      if (d.tradeSpecies) return `Intercambiarlo por un ${speciesName(bySlug.get(d.tradeSpecies)?.id)}`;
      return d.held ? `Intercambiarlo equipado con ${itemName(d.held)}` : "Intercambiarlo con otro jugador";
    }
    if (kind === "item") parts.push(`Usar ${itemName(d.item)}`);
    const need = levelNeeded(null, d);
    if (need) parts.push(`nivel ${need}${d.level ? "" : " (aprox.)"}`);
    else if (kind === "level" && !friendshipNeeded(d) && !d.held) parts.push("subir de nivel");
    if (friendshipNeeded(d)) parts.push(d.beauty ? "mucho cariño" : "amistad alta");
    if (d.held) parts.push(`equipado con ${itemName(d.held)}`);
    if (d.time === "day") parts.push("de día");
    if (d.time === "night" || d.time === "full-moon") parts.push("de noche");
    if (d.time === "dusk") parts.push("al atardecer");
    if (d.gender === 1) parts.push("si es hembra");
    if (d.gender === 2) parts.push("si es macho");
    if (d.party) parts.push(`con ${speciesName(bySlug.get(d.party)?.id)} en el equipo`);
    if (d.partyType) parts.push(`con un tipo ${dex.types[d.partyType] || d.partyType} en el equipo`);
    if (d.atkdef === 1) parts.push("si su Ataque supera a su Defensa");
    if (d.atkdef === -1) parts.push("si su Defensa supera a su Ataque");
    if (d.atkdef === 0) parts.push("si Ataque y Defensa son iguales");
    const txt = parts.join(", ");
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  }

  // Una línea por evolución posible (la primera forma que se pueda usar).
  function evolutionHints(mon) {
    const s = species(mon.sp);
    const all = (s.evo || []).filter((d) => kindOf(d) !== "none");
    const usable = usableDetails(s);
    const byTarget = new Map();
    for (const d of [...usable, ...all.filter((d) => kindOf(d) === "trade")]) {
      if (!byTarget.has(d.to)) byTarget.set(d.to, d);
    }
    return [...byTarget.entries()].map(([to, d]) => ({
      to,
      text: describeDetail(d),
      blocked: false,
    }));
  }

  function queueEvolution(mon, detail) {
    if (evoQueue.some((q) => q.uid === mon.uid)) return;
    evoQueue.push({ uid: mon.uid, to: detail.to, held: detail.held || null });
    runEvoQueue();
  }

  async function runEvoQueue() {
    if (evoRunning) return;
    // No se interrumpe al usuario si tiene otro modal abierto: se reintenta.
    if (Swal.isVisible() || tradeAnimBusy()) {
      setTimeout(runEvoQueue, 1500);
      return;
    }
    const job = evoQueue.shift();
    if (!job) return;
    const mon = state.party.find((m) => m.uid === job.uid);
    if (!mon) return runEvoQueue();
    evoRunning = true;
    const fromSp = mon.sp;
    const oldName = displayName(mon);
    await openModal({
      width: 420,
      html: `
        <div class="pp-evo">
          <div class="pp-escena">
            ${window.Rueda.bolaSvg(178)}
            <div class="pp-evo-from">${spriteHtml(fromSp, "", mon.shiny)}</div>
            <div class="pp-evo-to">${spriteHtml(job.to, "", mon.shiny)}</div>
          </div>
          <h3 class="pp-evo-title">¿Qué? ¡${esc(oldName)} está evolucionando!</h3>
          <p class="pp-evo-text">&nbsp;</p>
        </div>`,
      showConfirmButton: false,
      allowOutsideClick: false,
      allowEscapeKey: false,
      customClass: { popup: "sl-modal-sm pp-evo-popup" },
      didOpen: (popup) => {
        hydrate(popup);
        const box = popup.querySelector(".pp-evo");
        setTimeout(() => box.classList.add("is-morphing"), 300);
        setTimeout(() => {
          box.classList.add("is-done");
          popup.querySelector(".pp-evo-title").textContent = "¡Enhorabuena!";
          popup.querySelector(".pp-evo-text").textContent = `${oldName} ha evolucionado a ${speciesName(job.to)}.`;
          const btn = document.createElement("button");
          btn.className = "sl-btn sl-btn-primary";
          btn.textContent = "¡Genial!";
          btn.onclick = () => Swal.close();
          box.appendChild(btn);
        }, 3600);
      },
    });
    mon.sp = job.to;
    if (job.held && mon.held === job.held) mon.held = null; // el objeto equipado se gasta
    window.Achievements?.track("evolutions");
    bump("evolve");
    save();
    render();
    evoRunning = false;
    if (evoQueue.length) setTimeout(runEvoQueue, 500);
  }

  // ------------------------------------------------------------ Acciones
  function gainExp(mon, amount) {
    if (mon.lv >= 100) return 0;
    mon.exp += Math.round(amount);
    let up = 0;
    while (mon.lv < 100 && mon.exp >= expForLevel(mon.lv + 1)) {
      mon.lv++;
      up++;
    }
    if (up) {
      // Como en los juegos: las evoluciones por nivel/amistad/hora se miran al subir de nivel.
      const d = findEvolution(mon, "level");
      if (d) queueEvolution(mon, d);
      else showNotification(`${displayName(mon)} ha subido al nivel ${mon.lv}.`);
    }
    return up;
  }

  function addFriendship(mon, n) {
    mon.fr = Math.max(0, Math.min(FRIENDSHIP_MAX, mon.fr + n));
    // La amistad con un visitante se guarda por especie para la próxima visita.
    if (mon.visitor) (state.legends[mon.sp] ||= { fr: 0, visits: 0 }).fr = mon.fr;
  }

  function feedInfo(mon) {
    if (unlimited()) return { left: Infinity, resetIn: 0 };
    if (!mon.feedStart || now() - mon.feedStart > FEED_WINDOW_MS) return { left: FEED_MAX, resetIn: 0 };
    return { left: Math.max(0, FEED_MAX - (mon.feedCount || 0)), resetIn: mon.feedStart + FEED_WINDOW_MS - now() };
  }

  function feed(mon, berry) {
    const b = BERRIES[berry];
    if (!b || !(have(berry) > 0)) return;
    if (!mon.feedStart || now() - mon.feedStart > FEED_WINDOW_MS) {
      mon.feedStart = now();
      mon.feedCount = 0;
    }
    if (mon.feedCount >= FEED_MAX && !unlimited()) {
      showNotification(`${displayName(mon)} está lleno. Podrá volver a comer en ${fmtDuration(feedInfo(mon).resetIn)}.`, "error");
      return;
    }
    takeFromBag(berry);
    mon.feedCount++;
    const exp = b.exp * (1 + mon.lv / 8);
    addFriendship(mon, b.fr);
    // Los visitantes ya están al nivel 100: comer solo les da amistad.
    floatText(mon, mon.lv >= 100 ? `+${b.fr} amistad` : `+${Math.round(exp)} EXP`);
    hop(mon.uid);
    window.Achievements?.track("feeds");
    bump("feed");
    showNotification(`${displayName(mon)} se ha comido una ${b.n}.`);
    gainExp(mon, exp);
    save();
    render();
  }

  function cleanWaitOf(mon) {
    return unlimited() ? 0 : (mon.cleanedAt || 0) + CLEAN_COOLDOWN_MS - now();
  }

  function clean(mon) {
    const wait = cleanWaitOf(mon);
    if (wait > 0) {
      showNotification(`${displayName(mon)} ya está cepillado. Vuelve en ${fmtDuration(wait)}.`, "error");
      return;
    }
    mon.cleanedAt = now();
    addFriendship(mon, CLEAN_FRIENDSHIP);
    window.Achievements?.track("cleans");
    bump("clean");
    floatText(mon, "¡Reluciente!", true);
    sparkle(mon);
    hop(mon.uid);
    save();
    render();
  }

  function takeFromBag(slug, n = 1) {
    if (unlimited()) return;
    state.bag[slug] = Math.max(0, (state.bag[slug] || 0) - n);
    if (!state.bag[slug]) delete state.bag[slug];
  }
  function addToBag(slug, n = 1) {
    state.bag[slug] = (state.bag[slug] || 0) + n;
  }

  function fmtDuration(ms) {
    const m = Math.max(1, Math.ceil(ms / 60000));
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    return `${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
  }

  // Objeto al azar: bayas casi siempre; Poké Balls y objetos evolutivos a veces.
  function randomItem(evoChance, ballChance = 0) {
    if (Math.random() < ballChance) return "poke-ball";
    if (Math.random() >= evoChance) return pickWeighted(Object.entries(BERRIES).map(([k, v]) => [k, v.w]));
    const pool = [...useItems, ...heldItems]
      .filter((s) => !ITEM_BLOCKLIST.has(s))
      .map((s) => [s, COMMON_STONES.has(s) ? 5 : useItems.has(s) ? 2 : 1.2]);
    return pickWeighted(pool);
  }

  // Los objetos que nadie recoge en 30 min desaparecen.
  function expireGround() {
    const before = state.ground.length;
    state.ground = state.ground.filter((g) => now() - (g.at || 0) < GROUND_TTL_MS);
    return state.ground.length !== before;
  }

  // Lo que aparece tirado en el parque. El Amuleto Iris sale una sola vez.
  function randomGroundItem() {
    const charmOut = state.shinyCharm || state.ground.some((g) => g.slug === "shiny-charm");
    if (!charmOut && Math.random() < CHARM_CHANCE) return "shiny-charm";
    return randomItem(0.15, 0.25);
  }

  // ------------------------------------------------------------ Salvajes
  const wildPool = () => dex.species.filter(isPickable);
  const wildMax = () => (state.closed ? 0 : WILD_MAX - (state.visitor ? 1 : 0));

  function spawnWild() {
    const pool = wildPool();
    const s = pool[Math.floor(Math.random() * pool.length)];
    const lv = Math.round(rand(WILD_LEVEL[0], WILD_LEVEL[1]));
    const mon = {
      uid: newUid("w"),
      sp: s.id,
      nick: "",
      lv,
      exp: expForLevel(lv),
      fr: START_FRIENDSHIP,
      g: randomGender(s),
      iv: randomIvs(),
      held: null,
      shiny: rollShiny(s),
      wild: true,
      leaves: now() + rand(WILD_STAY_MIN[0], WILD_STAY_MIN[1]) * 60000,
    };
    state.wild.push(mon);
    if (mon.shiny) showNotification(`¡Ha aparecido un ${s.n} variocolor en el PokéPark!`);
    return mon;
  }

  // Se van los que han cumplido su tiempo (aunque la app estuviera cerrada)
  // y llegan otros hasta llenar el parque.
  function refreshWild() {
    let changed = false;
    const t = now();
    const before = state.wild.length;
    state.wild = state.wild.filter((m) => m.leaves > t || catching.has(m.uid));
    if (state.wild.length !== before) {
      changed = true;
      if (selectedUid && !monByUid(selectedUid)) selectedUid = null;
    }
    while (state.wild.length > wildMax()) {
      state.wild.sort((a, b) => a.leaves - b.leaves);
      if (catching.has(state.wild[0].uid)) break;
      state.wild.shift();
      changed = true;
    }
    while (state.wild.length < wildMax()) {
      spawnWild();
      changed = true;
    }
    return changed;
  }

  // ------------------------------------------------------------ Capturar
  const catching = new Set();

  // La Poké Ball ya ha dado al salvaje: se agita y se decide.
  async function resolveCatch(mon) {
    if (!mon?.wild || catching.has(mon.uid)) return;
    catching.add(mon.uid);
    save();
    const a = actors.get(mon.uid);
    a?.el.classList.add("is-catching");
    if (a) a.tx = a.ty = 0;
    render();
    await new Promise((r) => setTimeout(r, 2300));
    catching.delete(mon.uid);
    a?.el.classList.remove("is-catching");
    if (!state.wild.includes(mon)) return render();
    const name = speciesName(mon.sp);
    if (noRoom()) {
      // Con varias Poké Balls en el aire el equipo y la caja se pueden llenar antes.
      showNotification(`${FULL_MSG()} ${name} ha salido de la Poké Ball.`, "error");
      floatText(mon, "¡Se ha escapado!", true);
    } else if (Math.random() < CATCH_RATE) {
      state.wild = state.wild.filter((m) => m !== mon);
      const caught = { ...mon, at: now(), caught: now() };
      delete caught.wild;
      delete caught.leaves;
      const slot = partyFull() ? storeMon(caught) : null;
      const toBox = !!slot;
      if (!toBox) state.party.push(caught);
      if (!state.starter) state.starter = true;
      a?.el.classList.remove("is-wild");
      if (!toBox) selectedUid = caught.uid;
      else if (selectedUid === mon.uid) selectedUid = null;
      window.Achievements?.track("catches");
      bump("catch");
      showNotification(`¡Ya está! ¡${name}${mon.shiny ? " variocolor" : ""} atrapado!${toBox ? ` Se ha enviado a ${boxName(slot.b)}.` : ""}`);
      floatText(caught, toBox ? "¡A la Caja!" : "¡Atrapado!", true);
      sparkle(caught);
      if (hand?.kind === "ball" && noRoom()) cancelHand();
    } else if (Math.random() < FLEE_CHANCE) {
      state.wild = state.wild.filter((m) => m !== mon);
      if (selectedUid === mon.uid) selectedUid = null;
      showNotification(`¡Oh, no! ¡${name} ha escapado!`, "error");
    } else {
      showNotification(`¡Oh, no! ¡${name} ha salido de la Poké Ball!`, "error");
      floatText(mon, "¡Se ha escapado!", true);
    }
    refreshWild();
    save();
    render();
  }

  // ------------------------------------------------------------ Mano
  // La Poké Ball, las bayas y el cepillo se usan con el ratón dentro del
  // parque: el objeto va en la mano (sigue al cursor) y se lanza, se da o se
  // pasa sobre el Pokémon. Esc o clic derecho para soltarlo.
  // Cada uno sale de su botón del parque (junto a la bolsa).
  //  - Poké Ball: se ve grande abajo (en tu mano) y se lanza al punto donde
  //    hagas clic; vuela haciéndose pequeña y solo atrapa si cae encima de un
  //    salvaje (que se siguen moviendo). Si fallas, la Poké Ball se pierde.
  //    Se puede lanzar seguido (varias a la vez) mientras queden.
  //  - Baya: se elige en el menú y se le da con un clic a un Pokémon de tu
  //    equipo (o al visitante); se queda en la mano mientras queden.
  //  - Cepillo: mantén pulsado y frota sobre cualquier Pokémon de tu equipo
  //    hasta llenar la barra.
  const COMB_WORK = 1400; // píxeles de frotar para dejarlo reluciente
  let hand = null; // { kind, slug, target, el, hint, x, y, busy, work, down, last }

  const parkEl = () => root?.querySelector(".pp-park");
  const parkVisible = () => document.getElementById("pokepark")?.classList.contains("active");

  // Pokémon cuyo sprite está bajo el punto (coordenadas de pantalla); el
  // que está más al frente gana.
  function monAtPoint(cx, cy, accept) {
    let best = null;
    for (const [uid, a] of actors) {
      const mon = monByUid(uid);
      if (!mon || !accept(mon)) continue;
      const img = a.el.querySelector(".pp-mon-img");
      if (!img) continue;
      const r = img.getBoundingClientRect();
      const pad = 6;
      if (cx < r.left - pad || cx > r.right + pad || cy < r.top - pad || cy > r.bottom + pad) continue;
      const z = Number(a.el.style.zIndex) || 0;
      if (!best || z > best.z) best = { mon, z };
    }
    return best?.mon || null;
  }

  const HAND_HINTS = {
    ball: "Apunta y haz clic para lanzar (Esc para guardarla)",
    berry: "Haz clic en tus Pokémon para darles la baya (Esc para guardarla)",
    comb: "Frota sobre un Pokémon para cepillarlo (Esc para dejarlo)",
  };

  function startHand(kind, slug = null) {
    cancelHand();
    const park = parkEl();
    if (!park) return;
    const el = document.createElement("div");
    el.className = `pp-hand is-${kind}`;
    el.innerHTML = kind === "comb" ? `<img src="${combSrc()}" alt="" draggable="false">` : itemImg(slug);
    el.style.setProperty("--s", 2.2);
    const hint = document.createElement("div");
    hint.className = "pp-hand-hint";
    hint.innerHTML = `<span>${HAND_HINTS[kind]}</span>${kind === "comb" ? `<i><em></em></i>` : `<b class="pp-hand-count"></b>`}`;
    park.append(el, hint);
    park.classList.add("is-aiming", `aim-${kind}`);
    hand = { kind, slug, target: null, el, hint, x: park.clientWidth / 2, y: park.clientHeight - 70, work: 0, down: false, last: null, warned: null };
    moveHand(hand.x, hand.y);
    updateHandCount();
  }

  // Cuántas te quedan del objeto que llevas en la mano.
  function updateHandCount() {
    const el = hand?.hint.querySelector(".pp-hand-count");
    if (el) el.textContent = `Te quedan ${fmtCount(have(hand.slug))}`;
  }

  // Botones del parque: sacan el objeto (o lo guardan si ya lo tienes).
  function toggleBall() {
    if (hand?.kind === "ball") return cancelHand();
    if (!(have("poke-ball") > 0)) return showNotification("No te quedan Poké Balls.", "error");
    if (noRoom()) return showNotification(FULL_MSG(), "error");
    startHand("ball", "poke-ball");
  }

  function toggleComb() {
    if (hand?.kind === "comb") return cancelHand();
    startHand("comb");
  }

  function cancelHand() {
    if (!hand) return;
    hand.el.remove();
    hand.hint.remove();
    parkEl()?.classList.remove("is-aiming", "aim-ball", "aim-berry", "aim-comb");
    hand = null;
  }

  // La Poké Ball se queda abajo (en tu mano) siguiendo el cursor de lado;
  // la baya y el cepillo van pegados al cursor.
  function moveHand(x, y) {
    if (!hand) return;
    const park = parkEl();
    if (hand.kind === "ball") {
      hand.x = Math.max(40, Math.min(park.clientWidth - 40, x));
      hand.y = park.clientHeight - 64;
    } else {
      hand.x = x;
      hand.y = y;
    }
    hand.el.style.transform = `translate(${hand.x}px, ${hand.y}px)`;
  }

  function parkPoint(e) {
    const r = parkEl().getBoundingClientRect();
    // El parque puede estar escalado (zoom de la ventana): se pasa a sus píxeles.
    const k = parkEl().clientWidth / r.width || 1;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
  }

  // Cepillo: frota sobre cualquier Pokémon de tu equipo (o el visitante).
  // Si cambias de Pokémon, la barra empieza de cero.
  function combRub(e, p) {
    const mon = monAtPoint(e.clientX, e.clientY, (m) => !m.wild);
    if (!mon || !hand.last) return;
    const wait = cleanWaitOf(mon);
    if (wait > 0) {
      if (hand.warned !== mon.uid) {
        hand.warned = mon.uid;
        showNotification(`${displayName(mon)} ya está cepillado. Vuelve en ${fmtDuration(wait)}.`, "error");
      }
      return;
    }
    if (hand.target !== mon.uid) {
      hand.target = mon.uid;
      hand.work = 0;
    }
    const d = Math.hypot(p.x - hand.last.x, p.y - hand.last.y);
    hand.work += d;
    if (Math.floor(hand.work / 220) !== Math.floor((hand.work - d) / 220)) sparkle(mon, 2);
    hand.hint.querySelector("em").style.width = `${Math.min(100, (hand.work / COMB_WORK) * 100)}%`;
    if (hand.work >= COMB_WORK) {
      hand.target = null;
      hand.work = 0;
      hand.down = false;
      hand.hint.querySelector("em").style.width = "0%";
      clean(mon);
    }
  }

  function onHandMove(e) {
    if (!hand || hand.busy || !e.target.closest(".pp-park")) return;
    const p = parkPoint(e);
    if (hand.kind === "comb" && hand.down) {
      combRub(e, p);
      if (hand) hand.last = p;
    }
    moveHand(p.x, p.y);
  }

  function onHandClick(e) {
    if (!hand || !e.target.closest(".pp-park") || e.target.closest(".pp-hud, .pp-dock, .pk-franja")) return;
    e.preventDefault();
    e.stopPropagation();
    if (hand.busy) return;
    if (hand.kind === "ball") return throwAt(parkPoint(e), e.clientX, e.clientY);
    if (hand.kind === "berry") {
      const mon = monAtPoint(e.clientX, e.clientY, (m) => !m.wild);
      if (!mon) {
        const wild = monAtPoint(e.clientX, e.clientY, (m) => m.wild);
        if (wild) showNotification(`${speciesName(wild.sp)} es salvaje: no come de tu mano.`, "error");
        return;
      }
      // La baya se queda en la mano para dar otra mientras queden.
      const slug = hand.slug;
      feed(mon, slug);
      if (!hand) return;
      if (!(have(slug) > 0)) {
        cancelHand();
        showNotification(`No te quedan más ${itemName(slug)}.`, "error");
      } else updateHandCount();
    }
  }

  // Vuelo de la Poké Ball: curva desde la mano al punto, encogiéndose.
  function throwAt(to, cx, cy) {
    if (!(have("poke-ball") > 0)) {
      cancelHand();
      return showNotification("No te quedan Poké Balls.", "error");
    }
    if (noRoom()) {
      cancelHand();
      return showNotification(FULL_MSG(), "error");
    }
    takeFromBag("poke-ball");
    save();
    updateHandCount();
    // La mano no se bloquea: se puede lanzar otra mientras esta vuela.
    const park = parkEl();
    const from = { x: hand.x, y: hand.y };
    const ball = document.createElement("img");
    ball.className = "pp-ball-fly";
    ball.src = ITEM_IMG("poke-ball");
    park.appendChild(ball);
    const peak = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 90 - Math.abs(from.x - to.x) * 0.1 };
    const frames = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const x = (1 - t) ** 2 * from.x + 2 * (1 - t) * t * peak.x + t * t * to.x;
      const y = (1 - t) ** 2 * from.y + 2 * (1 - t) * t * peak.y + t * t * to.y;
      frames.push({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${t * 540}deg) scale(${2.2 - t * 1.2})` });
    }
    const anim = ball.animate(frames, { duration: 620, easing: "linear", fill: "forwards" });
    anim.onfinish = () => {
      const hit = monAtPoint(cx, cy, (m) => m.wild && !catching.has(m.uid));
      if (hit) {
        ball.remove();
        resolveCatch(hit);
        if (hand?.kind === "ball" && !(have("poke-ball") > 0)) cancelHand();
        return;
      }
      // Fallo: rebota en el suelo y desaparece.
      const end = `translate(${to.x}px, ${to.y}px) translate(-50%, -50%)`;
      ball.animate(
        [
          { transform: `${end} scale(1)`, opacity: 1 },
          { transform: `translate(${to.x + 14}px, ${to.y - 18}px) translate(-50%, -50%) rotate(90deg) scale(1)`, opacity: 1 },
          { transform: `translate(${to.x + 24}px, ${to.y}px) translate(-50%, -50%) rotate(160deg) scale(1)`, opacity: 0 },
        ],
        { duration: 500, easing: "ease-out", fill: "forwards" }
      ).onfinish = () => ball.remove();
      floatTextAt(to.x, to.y, "¡Fallaste!");
      updateClock();
      render();
      if (hand?.kind === "ball" && !(have("poke-ball") > 0)) {
        cancelHand();
        showNotification("No te quedan Poké Balls.", "error");
      }
    };
  }

  function floatTextAt(x, y, text) {
    const f = document.createElement("span");
    f.className = "pp-float is-soft pp-float-at";
    f.textContent = text;
    f.style.left = `${x}px`;
    f.style.top = `${y}px`;
    parkEl()?.appendChild(f);
    setTimeout(() => f.remove(), 1600);
  }

  // Cepillo en pixel art (en los juegos solo sale en Pokémon Refresh, sin
  // sprite de objeto), al estilo de los sprites de objetos.
  let combUrl = null;
  function combSrc() {
    if (combUrl) return combUrl;
    const c = document.createElement("canvas");
    c.width = 30;
    c.height = 30;
    const g = c.getContext("2d");
    const p = (x, y, col, w = 1, h = 1) => {
      g.fillStyle = col;
      g.fillRect(x, y, w, h);
    };
    const OUT = "#5a1530";
    const MID = "#e2457a";
    const HI = "#ff9cc0";
    const SH = "#a82a57";
    // lomo (con el mango redondeado a la izquierda)
    p(3, 6, OUT, 24, 1);
    p(2, 7, OUT, 1, 4);
    p(27, 7, OUT, 1, 4);
    p(3, 7, HI, 24, 1);
    p(3, 8, MID, 24, 2);
    p(3, 10, SH, 24, 1);
    p(3, 11, OUT, 24, 1);
    p(5, 8, "#ffffff", 3, 1);
    // púas separadas, más largas en el centro
    for (let x = 4; x <= 25; x += 3) {
      const len = x < 8 || x > 21 ? 9 : 13;
      p(x, 12, MID, 1, len - 1);
      p(x + 1, 12, SH, 1, len - 1);
      p(x, 11 + len, OUT, 2, 1);
    }
    combUrl = c.toDataURL();
    return combUrl;
  }

  function bindHand() {
    root.addEventListener("click", onHandClick, true);
    root.addEventListener("mousemove", onHandMove);
    root.addEventListener("mousedown", (e) => {
      if (!hand || e.button !== 0 || !e.target.closest(".pp-park")) return;
      if (hand.kind === "comb" && !e.target.closest(".pp-dock, .pp-hud")) {
        hand.down = true;
        hand.last = parkPoint(e);
        e.preventDefault();
      }
    });
    window.addEventListener("mouseup", () => hand && (hand.down = false));
    root.addEventListener("contextmenu", (e) => {
      if (!hand) return;
      e.preventDefault();
      cancelHand();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && hand) {
        e.preventDefault();
        cancelHand();
      }
    });
  }

  // ------------------------------------------------------------ Liberar
  // Sin límite. Si se va uno del equipo, los demás lo echan de menos.
  async function release(mon) {
    const loc = locate(mon);
    if (!loc) return;
    if (mon.trade) return showNotification(`${displayName(mon)} está en una oferta de intercambio.`, "error");
    if (loc.kind === "party" && state.party.length <= 1) return showNotification("No puedes quedarte sin Pokémon.", "error");
    const fromParty = loc.kind === "party";
    const ok = await confirmDialog({
      title: `¿Liberar a ${displayName(mon)}?`,
      text: `Se irá del parque para siempre${mon.held ? ` (su ${itemName(mon.held)} vuelve a la bolsa)` : ""}.${
        fromParty ? " Los demás Pokémon de tu equipo lo echarán de menos y perderán un corazón de amistad." : ""
      }`,
      confirmText: "Liberar",
      danger: true,
    });
    const at = ok && locate(mon);
    if (!at) return;
    if (mon.held) addToBag(mon.held);
    setAt(at, null);
    if (at.kind === "party") for (const m of state.party) addFriendship(m, -RELEASE_PENALTY);
    if (selectedUid === mon.uid) selectedUid = null;
    showNotification(`Adiós, ${displayName(mon)}. ¡Cuídate!`);
    save();
    render();
  }

  // ------------------------------------------------------------ Cajas
  // 10 cajas de 6×5 con huecos fijos (state.boxes[b][i], null si está libre)
  // y la colección Eevee (state.eevee[especie]): un hueco para Eevee y uno
  // por cada evolución, y solo admite a esa especie.
  const boxName = (b) => state.boxNames[b] || `Caja ${b + 1}`;

  function boxedMons() {
    const out = [];
    for (const b of state.boxes) for (const m of b) if (m) out.push(m);
    for (const sp of EEVEE_LINE) if (state.eevee[sp]) out.push(state.eevee[sp]);
    return out;
  }
  const boxFree = () => state.boxes.reduce((n, b) => n + b.filter((m) => !m).length, 0);

  function locate(mon) {
    let i = state.party.indexOf(mon);
    if (i >= 0) return { kind: "party", i };
    for (let b = 0; b < state.boxes.length; b++) {
      i = state.boxes[b].indexOf(mon);
      if (i >= 0) return { kind: "box", b, i };
    }
    for (const sp of EEVEE_LINE) if (state.eevee[sp] === mon) return { kind: "eevee", sp };
    return null;
  }

  function getAt(loc) {
    if (loc.kind === "party") return state.party[loc.i] || null;
    if (loc.kind === "box") return state.boxes[loc.b][loc.i] || null;
    return state.eevee[loc.sp] || null;
  }

  // En el equipo no hay huecos: quitar uno lo saca de la lista y poner uno
  // más allá del último lo añade al final.
  function setAt(loc, mon) {
    if (loc.kind === "party") {
      if (!mon) state.party.splice(loc.i, 1);
      else if (loc.i < state.party.length) state.party[loc.i] = mon;
      else state.party.push(mon);
    } else if (loc.kind === "box") state.boxes[loc.b][loc.i] = mon || null;
    else if (mon) state.eevee[loc.sp] = mon;
    else delete state.eevee[loc.sp];
  }

  const sameLoc = (a, b) => a.kind === b.kind && a.i === b.i && a.b === b.b && a.sp === b.sp;

  // Primer hueco libre, empezando por la caja "from".
  function freeSlot(from = 0) {
    for (let k = 0; k < BOX_COUNT; k++) {
      const b = (from + k) % BOX_COUNT;
      const i = state.boxes[b].indexOf(null);
      if (i >= 0) return { kind: "box", b, i };
    }
    return null;
  }

  function storeMon(mon, from = state.lastBox || 0) {
    const slot = freeSlot(from);
    if (slot) setAt(slot, mon);
    return slot;
  }

  // Mueve "mon" a "to"; si ahí hay otro, se cambian de sitio. Devuelve true
  // si se ha podido.
  function moveTo(mon, to) {
    const fail = (msg) => (showNotification(msg, "error"), false);
    const from = locate(mon);
    if (!from || !to || sameLoc(from, to)) return false;
    const other = getAt(to);
    if (other === mon) return false;
    if (to.kind === "eevee" && mon.sp !== to.sp) return fail(`Ese hueco es para ${speciesName(to.sp)}.`);
    if (other && from.kind === "eevee" && other.sp !== from.sp) return fail(`${displayName(other)} no puede ir al hueco de ${speciesName(from.sp)}.`);

    if (from.kind === "party" && to.kind === "party") {
      // Reordenar el equipo.
      const j = Math.min(to.i, state.party.length - 1);
      [state.party[from.i], state.party[j]] = [state.party[j], state.party[from.i]];
      return true;
    }
    const leaving = from.kind === "party"; // "mon" sale del equipo
    const otherLeaving = to.kind === "party" && !!other; // "other" sale del equipo
    if (leaving && mon.trade) return fail(`${displayName(mon)} está en una oferta de intercambio.`);
    if (otherLeaving && other.trade) return fail(`${displayName(other)} está en una oferta de intercambio.`);
    if (leaving && !other && state.party.length <= 1) return fail("Tu equipo necesita al menos un Pokémon.");
    if (to.kind === "party" && !other && partyFull()) return fail(`Tu equipo está lleno (${PARTY_MAX}).`);

    if (leaving) leaveParty(mon);
    if (otherLeaving) leaveParty(other);
    setAt(to, mon);
    setAt(from, other);
    return true;
  }

  // Al guardarlo en la caja deja de estar megaevolucionado (empieza la recarga).
  function leaveParty(mon) {
    if (megaActive(mon)) {
      mon.megaAt = now() - MEGA_MS;
      mon.megaOn = false;
    }
    if (selectedUid === mon.uid) selectedUid = null;
  }

  // Del equipo al primer hueco libre de las cajas.
  function toBox(mon) {
    if (!state.party.includes(mon)) return false;
    const slot = freeSlot(state.lastBox || 0);
    if (!slot) return showNotification("Todas tus cajas están llenas.", "error"), false;
    return moveTo(mon, slot);
  }

  // De la caja al equipo (si hay hueco).
  function toParty(mon) {
    return moveTo(mon, { kind: "party", i: state.party.length });
  }

  function sortBox(b, how) {
    const list = state.boxes[b].filter(Boolean);
    const by = {
      dex: (x, y) => x.sp - y.sp || y.lv - x.lv,
      lv: (x, y) => y.lv - x.lv || x.sp - y.sp,
      name: (x, y) => displayName(x).localeCompare(displayName(y), "es"),
      shiny: (x, y) => Number(!!y.shiny) - Number(!!x.shiny) || x.sp - y.sp,
      recent: (x, y) => (y.caught || y.at || 0) - (x.caught || x.at || 0),
    }[how];
    if (by) list.sort(by);
    state.boxes[b] = Array.from({ length: BOX_SIZE }, (_, i) => list[i] || null);
  }

  // ------------------------------------------------------------ Caja (PC)
  const BOX_SORTS = { dex: "Nº Pokédex", lv: "Nivel", name: "Nombre", shiny: "Variocolor primero", recent: "Más recientes" };
  let boxView = null; // caja que se estaba mirando (número o "eevee")

  async function openBox() {
    let cur = boxView ?? state.lastBox ?? 0;
    let picked = null; // uid elegido
    let dragUid = null;
    let q = "";
    let renaming = false;
    let hoverTimer = null;
    let popupEl = null;
    const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const find = (uid) => (uid && [...state.party, ...boxedMons()].find((m) => m.uid === uid)) || null;
    const matches = (m) => !!m && (norm(displayName(m)).includes(q) || norm(speciesName(m.sp)).includes(q) || String(m.sp) === q);

    const attrs = (loc) =>
      loc.kind === "party" ? `data-k="party" data-i="${loc.i}"` : loc.kind === "box" ? `data-k="box" data-b="${loc.b}" data-i="${loc.i}"` : `data-k="eevee" data-sp="${loc.sp}"`;
    const locOf = (el) => {
      const d = el?.dataset || {};
      if (d.k === "party") return { kind: "party", i: Number(d.i) };
      if (d.k === "box") return { kind: "box", b: Number(d.b), i: Number(d.i) };
      if (d.k === "eevee") return { kind: "eevee", sp: Number(d.sp) };
      return null;
    };
    const clases = (m) => `${m.uid === picked ? " is-on" : ""}${m.trade ? " is-off" : ""}${q && !matches(m) ? " is-off" : ""}`;
    const cell = (m, loc) =>
      m
        ? `<button type="button" class="pk-hueco${clases(m)}" ${attrs(loc)} data-uid="${m.uid}" draggable="true" title="${esc(displayName(m))}, nivel ${m.lv}${m.held ? `, con ${esc(itemName(m.held))}` : ""}">${thumbHtml(m, 'draggable="false"')}${m.shiny ? SHINY_MARK : ""}</button>`
        : `<span class="pk-hueco" ${attrs(loc)}></span>`;

    function teamHtml() {
      return Array.from({ length: PARTY_MAX }, (_, i) => {
        const m = state.party[i];
        const loc = { kind: "party", i };
        return m
          ? `<button type="button" class="pk-hueco${clases(m)}" ${attrs(loc)} data-uid="${m.uid}" draggable="true">${thumbHtml(m, 'draggable="false"')}<b>${esc(displayName(m))}${m.shiny ? SHINY_MARK : ""}</b><small>${m.trade ? "En oferta" : `Nivel ${m.lv}`}</small></button>`
          : `<span class="pk-hueco" ${attrs(loc)}><small>Hueco libre</small></span>`;
      }).join("");
    }

    // Rueda: una opción por caja y la colección Eevee
    const cuenta = (k) => (k === "eevee" ? EEVEE_LINE.filter((sp) => state.eevee[sp]).length : state.boxes[k].filter(Boolean).length);
    const aciertos = (k) => (q ? (k === "eevee" ? Object.values(state.eevee) : state.boxes[k]).filter(matches).length : 0);
    const rueda = () => ({
      tipo: "bola",
      clase: "is-chica",
      paso: 6.2,
      items: [...state.boxes.keys(), "eevee"].map((k) => ({
        id: k,
        label: `${k === "eevee" ? "Eevee" : boxName(k)}${aciertos(k) ? ` (${aciertos(k)})` : ""}`,
      })),
      on: cur,
      onPick: (id) => go(id === "eevee" ? "eevee" : Number(id)),
    });

    function headHtml() {
      if (cur === "eevee") return `<span>Colección Eevee</span><small>${cuenta(cur)} de ${EEVEE_LINE.length}</small>`;
      return `${
        renaming
          ? `<input type="text" class="pk-renombra" value="${esc(boxName(cur))}" maxlength="20" spellcheck="false" aria-label="Nombre de la caja">`
          : `<button type="button" data-act="rename" title="Cambiar el nombre">${esc(boxName(cur))}</button>`
      }<small>${cuenta(cur)} de ${BOX_SIZE}</small>`;
    }

    function herrHtml() {
      return `<label class="o-busca"><input type="search" placeholder="Buscar en las cajas" spellcheck="false" autocomplete="off" value="${esc(q)}"></label>${
        cur === "eevee"
          ? ""
          : `<select class="o-elige" aria-label="Ordenar la caja" ${cuenta(cur) ? "" : "disabled"}><option value="">Ordenar</option>${Object.entries(BOX_SORTS)
              .map(([k, v]) => `<option value="${k}">${v}</option>`)
              .join("")}</select><button type="button" class="o-link" data-act="wall" title="${esc(WALLS[state.boxWalls[cur]])}">Cambiar el fondo</button>`
      }`;
    }

    // Colección Eevee: Eevee en el centro y sus 8 evoluciones en octógono.
    function eeveeHtml() {
      const ring = EEVEE_LINE.slice(1);
      const have = cuenta("eevee");
      const pts = ring.map((_, k) => {
        const a = ((-90 + k * 45) * Math.PI) / 180;
        return [50 + 39 * Math.cos(a), 50 + 39 * Math.sin(a)];
      });
      const slot = (sp, pos, center) => {
        const m = state.eevee[sp];
        const loc = { kind: "eevee", sp };
        return `<div class="pk-ev-sitio${center ? " is-centro" : ""}" style="left:${pos[0]}%;top:${pos[1]}%">
          ${m ? cell(m, loc) : `<span class="pk-hueco is-falta" ${attrs(loc)} title="Falta ${esc(speciesName(sp))}"><img src="${pngOf(sp)}" alt="" draggable="false"></span>`}
          <small>${esc(speciesName(sp))}</small>
        </div>`;
      };
      return `
        <div class="pk-ev">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <polygon points="${pts.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" ")}"/>
            ${pts.map(([x, y]) => `<line x1="50" y1="50" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}"/>`).join("")}
          </svg>
          ${slot(133, [50, 50], true)}
          ${ring.map((sp, k) => slot(sp, pts[k], false)).join("")}
        </div>
        <p class="o-gris">${have === EEVEE_LINE.length ? "¡Colección completa!" : "Arrastra aquí a Eevee y sus evoluciones: cada uno tiene su hueco."}</p>`;
    }

    function infoHtml() {
      const sel = find(picked);
      if (!sel) return `<p class="o-gris">Toca un Pokémon y luego un hueco para moverlo, o arrástralo. También puedes soltarlo sobre otra caja de la rueda.</p>`;
      const inParty = locate(sel).kind === "party";
      return `
        <h2>${esc(displayName(sel))}<small>Nivel ${sel.lv}</small></h2>
        ${tiposHtml(lookSp(sel))}
        ${sel.held ? `<p class="o-gris">Lleva ${esc(itemName(sel.held))}.</p>` : ""}
        <div class="o-acc">
          ${
            inParty
              ? `<button type="button" class="o-jugar is-media" data-pc="tobox" ${sel.trade || state.party.length <= 1 || !boxFree() ? "disabled" : ""}>A la caja</button>`
              : `<button type="button" class="o-jugar is-media" data-pc="toparty" ${partyFull() ? "disabled" : ""}>Al equipo</button>`
          }
          <button type="button" class="o-link" data-pc="release" ${sel.trade || (inParty && state.party.length <= 1) ? "disabled" : ""}>Liberar</button>
        </div>`;
    }

    function paint(todo = true) {
      const p = popupEl;
      if (!p) return;
      p.querySelector(".pk-eq").innerHTML = teamHtml();
      p.querySelector(".pk-eq-info").innerHTML = infoHtml();
      p.querySelector(".o-cab h1").innerHTML = headHtml();
      if (todo) p.querySelector(".o-herr").innerHTML = herrHtml();
      const stage = p.querySelector(".pk-caja");
      stage.className = `pk-caja ${cur === "eevee" ? "is-eevee" : `pp-wall-${state.boxWalls[cur]}`}`;
      stage.innerHTML = cur === "eevee" ? eeveeHtml() : state.boxes[cur].map((m, i) => cell(m, { kind: "box", b: cur, i })).join("");
      window.Rueda?.pinta();
      const ren = p.querySelector(".pk-renombra");
      if (ren) {
        ren.focus();
        ren.select();
      }
    }

    function go(to) {
      cur = to;
      boxView = cur;
      if (cur !== "eevee") state.lastBox = cur;
      renaming = false;
      paint();
    }

    function commit() {
      save();
      render();
      paint();
    }

    function finishRename(keep) {
      const input = popupEl?.querySelector(".pk-renombra");
      if (!renaming || !input) return;
      renaming = false;
      if (keep) {
        const v = input.value.trim().slice(0, 20);
        state.boxNames[cur] = v && v !== `Caja ${cur + 1}` ? v : "";
        save();
      }
      paint();
    }

    // Soltar sobre una pestaña: al primer hueco libre de esa caja.
    function dropOnTab(mon, tab) {
      if (tab === "eevee") {
        if (!EEVEE_LINE.includes(mon.sp)) return showNotification("La colección Eevee es solo para Eevee y sus evoluciones.", "error"), false;
        return moveTo(mon, { kind: "eevee", sp: mon.sp });
      }
      const b = Number(tab);
      const i = state.boxes[b].indexOf(null);
      if (i < 0) return showNotification(`${boxName(b)} está llena.`, "error"), false;
      return moveTo(mon, { kind: "box", b, i });
    }

    const enOtra = (e) => dragUid && e.target.closest?.(".rueda-op");
    const docOver = (e) => sobre(e, enOtra(e));
    const docDrop = (e) => enOtra(e) && suelta(e, enOtra(e));
    let sobre = () => {};
    let suelta = () => {};

    await pagina({
      id: "box",
      clase: "pk-cajas",
      titulo: "Cajas",
      rueda,
      html: `<div class="pk-dos"><div class="pk-caja"></div><aside><h2>Tu equipo</h2><div class="pk-eq"></div><div class="pk-eq-info"></div></aside></div>`,
      didOpen: (popup) => {
        popupEl = popup;
        paint();
        popup.addEventListener("input", (e) => {
          if (!e.target.matches('.o-herr input[type="search"]')) return;
          q = norm(e.target.value.trim());
          paint(false);
        });
        popup.addEventListener("change", (e) => {
          if (!e.target.matches(".o-herr select") || !e.target.value || cur === "eevee") return;
          sortBox(cur, e.target.value);
          commit();
        });
        popup.addEventListener("keydown", (e) => {
          if (!e.target.matches(".pk-renombra")) return;
          if (e.key === "Enter") finishRename(true);
          else if (e.key === "Escape") {
            e.stopPropagation();
            e.preventDefault();
            finishRename(false);
          }
        });
        popup.addEventListener("focusout", (e) => e.target.matches(".pk-renombra") && finishRename(true));
        popup.addEventListener("click", (e) => {
          const act = e.target.closest("[data-act]")?.dataset.act;
          if (act === "rename") {
            renaming = true;
            return paint();
          }
          if (act === "wall") {
            state.boxWalls[cur] = (state.boxWalls[cur] + 1) % WALLS.length;
            save();
            return paint();
          }
          const b = e.target.closest("[data-pc]");
          if (b) {
            const mon = find(picked);
            if (!mon) return;
            const k = b.dataset.pc;
            if (k === "release") {
              return release(mon).then(() => paint());
            }
            if ((k === "tobox" && toBox(mon)) || (k === "toparty" && toParty(mon))) commit();
            return paint();
          }
          const c = e.target.closest(".pk-hueco");
          if (!c) return;
          const uid = c.dataset.uid || null;
          const a = find(picked);
          // Con uno elegido, tocar otro sitio lo mueve (o los cambia).
          if (a && uid !== picked && moveTo(a, locOf(c))) {
            picked = a.uid;
            return commit();
          }
          picked = uid && uid !== picked ? uid : null;
          paint();
        });
        popup.addEventListener("dragstart", (e) => {
          const c = e.target.closest?.(".pk-hueco[data-uid]");
          if (!c) return;
          dragUid = c.dataset.uid;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", dragUid);
          c.classList.add("is-dragging");
          popup.classList.add("is-dragging");
        });
        const endDrag = () => {
          dragUid = null;
          clearTimeout(hoverTimer);
          popup.classList.remove("is-dragging");
          document.querySelectorAll(".pk-cajas .is-dragging, .is-over").forEach((el) => el.classList.remove("is-dragging", "is-over"));
        };
        popup.addEventListener("dragend", endDrag);
        sobre = (e, t) => {
          if (!t || !dragUid) return;
          e.preventDefault();
          if (t.classList.contains("is-over")) return;
          document.querySelectorAll(".is-over").forEach((el) => el.classList.remove("is-over"));
          t.classList.add("is-over");
          clearTimeout(hoverTimer);
          // Quedarse encima de una caja de la rueda la abre (para soltarlo en
          // un hueco concreto).
          const id = t.dataset.id;
          const to = id === undefined ? undefined : id === "eevee" ? "eevee" : Number(id);
          if (to !== undefined && to !== cur) hoverTimer = setTimeout(() => dragUid && go(to), 650);
        };
        suelta = (e, t) => {
          const mon = find(dragUid);
          if (!t || !mon) return endDrag();
          e.preventDefault();
          const ok = t.dataset.id !== undefined ? dropOnTab(mon, t.dataset.id) : moveTo(mon, locOf(t));
          endDrag();
          if (ok) {
            picked = mon.uid;
            commit();
          } else paint();
        };
        popup.addEventListener("dragover", (e) => sobre(e, dragUid && e.target.closest(".pk-hueco")));
        popup.addEventListener("drop", (e) => suelta(e, dragUid && e.target.closest(".pk-hueco")));
        document.addEventListener("dragover", docOver);
        document.addEventListener("drop", docDrop);
      },
      willClose: () => {
        clearTimeout(hoverTimer);
        document.removeEventListener("dragover", docOver);
        document.removeEventListener("drop", docDrop);
        popupEl = null;
      },
    });
  }

  // ------------------------------------------------------------ Visitas
  function legendPool() {
    return dex.species.filter(isLegendary);
  }

  // Con el parque cerrado solo entran los legendarios con la amistad al máximo.
  const closedPool = () => legendPool().filter((x) => (state.legends[x.id]?.fr || 0) >= FRIENDSHIP_MAX);

  function toggleClosed() {
    state.closed = !state.closed;
    if (state.closed) {
      const v = state.visitor;
      if (v && v.fr < FRIENDSHIP_MAX) {
        v.leaves = 0;
        checkVisitorLeave();
      }
      if (selectedUid && monByUid(selectedUid)?.wild) selectedUid = null;
    }
    refreshWild();
    showNotification(state.closed ? "Parque cerrado: solo están tus Pokémon." : "Parque abierto.");
    save();
    render();
  }

  function summonVisitor(sp) {
    const pool = state.closed ? closedPool() : legendPool();
    if (!pool.length && !species(sp)) return;
    const s =
      species(sp) && isLegendary(species(sp))
        ? species(sp)
        : species(pickWeighted(pool.map((x) => [x.id, visitWeight(state.legends[x.id]?.fr || 0)])));
    const memo = (state.legends[s.id] ||= { fr: VISIT_START_FRIENDSHIP, visits: 0 });
    memo.visits++;
    window.Achievements?.track("legends");
    state.visitor = {
      uid: `v${now().toString(36)}`,
      sp: s.id,
      nick: "",
      lv: VISIT_LEVEL,
      exp: expForLevel(VISIT_LEVEL),
      fr: Math.max(0, memo.fr),
      g: s.g === -1 ? null : Math.random() * 8 < s.g ? "f" : "m",
      // Como en los juegos: al menos tres estadísticas perfectas.
      iv: Array.from({ length: 6 }, (_, i) => (i < 3 ? 31 : Math.floor(Math.random() * 32))).sort(() => Math.random() - 0.5),
      held: null,
      visitor: true,
      arrived: now(),
      leaves: now() + VISIT_MS,
      seen: false,
    };
    refreshWild(); // el visitante ocupa uno de los 10 huecos de salvajes
    save();
    render();
    announceVisitor();
  }

  // Si ya pasaron sus 8 h (aunque la app estuviera cerrada), se marcha.
  function checkVisitorLeave() {
    const v = state.visitor;
    // Los que llegaron cuando las visitas duraban 24 h se quedan 8 como mucho.
    if (v && v.arrived && v.leaves > v.arrived + VISIT_MS) v.leaves = v.arrived + VISIT_MS;
    if (!v || now() < v.leaves) return false;
    (state.legends[v.sp] ||= { fr: 0, visits: 1 }).fr = v.fr;
    state.visitor = null;
    if (selectedUid === v.uid) selectedUid = null;
    const hearts = Math.round((v.fr / FRIENDSHIP_MAX) * 5 * 10) / 10;
    showNotification(`${speciesName(v.sp)} se ha marchado del parque. Recordará vuestra amistad (${String(hearts).replace(".", ",")} de 5 corazones).`);
    save();
    render();
    return true;
  }

  // Expulsar al legendario: se marcha ya, molesto, y pierde la amistad.
  async function expelVisitor() {
    const v = state.visitor;
    if (!v) return;
    const name = speciesName(v.sp);
    const ok = await confirmDialog({
      title: `¿Expulsar a ${name}?`,
      text: `Se irá molesto y perderá toda su amistad contigo.`,
      confirmText: "Expulsar",
      danger: true,
    });
    if (!ok || state.visitor !== v) return;
    const memo = (state.legends[v.sp] ||= { fr: 0, visits: 1 });
    memo.fr = EXPEL_FRIENDSHIP;
    memo.expelled = (memo.expelled || 0) + 1;
    state.visitor = null;
    if (selectedUid === v.uid) selectedUid = null;
    refreshWild();
    showNotification(`${name} se ha marchado del parque muy molesto.`, "error");
    save();
    render();
  }

  // Presentación a pantalla: si el PokéPark no está a la vista se avisa con
  // una notificación y la presentación sale al entrar.
  async function announceVisitor() {
    const v = state.visitor;
    if (!v || v.seen) return;
    const visible = document.getElementById("pokepark")?.classList.contains("active");
    if (!visible || Swal.isVisible() || evoRunning) {
      if (!v.notified) {
        v.notified = true;
        showNotification(`¡Un Pokémon ${legendKind(species(v.sp)).toLowerCase()} ha llegado al PokéPark!`);
        save();
      }
      if (visible) setTimeout(announceVisitor, 1500);
      return;
    }
    v.seen = true;
    save();
    const s = species(v.sp);
    const memo = state.legends[v.sp] || { visits: 1 };
    selectedUid = v.uid;
    render();
    await openModal({
      width: 440,
      html: `
        <div class="pp-arrival">
          <div class="pp-escena">
            ${window.Rueda.bolaSvg(178)}
            ${spriteHtml(v.sp, "pp-arrival-img")}
          </div>
          <h3 class="pp-evo-title">¡${esc(s.n)} ha venido de visita!</h3>
          <p class="pp-evo-text">${
            memo.visits > 1 ? `Es su visita número ${memo.visits}` : "Es la primera vez que viene"
          } y se queda 8 horas. Con bayas y el cepillo te ganas su amistad, y así volverá más.</p>
          <button type="button" class="sl-btn sl-btn-primary" data-close>¡Bienvenido!</button>
        </div>`,
      showConfirmButton: false,
      customClass: { popup: "sl-modal-sm pp-evo-popup pp-arrival-popup" },
      didOpen: (popup) => {
        hydrate(popup);
        popup.querySelector("[data-close]").onclick = () => Swal.close();
      },
    });
    hop(v.uid);
  }

  // ------------------------------------------------------------ Latido
  function tick() {
    if (!ready) return;
    checkVisitorLeave();
    if (!state.party.length) return;
    tickCount++;
    let dirty = refreshWild();
    if (checkMegas()) dirty = true;

    if (tickCount % EXP_EVERY_TICKS === 0) {
      for (const mon of parkMons()) gainExp(mon, 10 + mon.lv * 4);
      dirty = true;
    }
    if (tickCount % PASSIVE_FRIENDSHIP_TICKS === 0) {
      for (const mon of parkMons()) addFriendship(mon, 1);
      dirty = true;
    }
    if (tickCount % 2 === 0) syncTrades();

    // Visita al azar (solo una a la vez y con algún Pokémon en el parque)
    if (!state.visitor && Math.random() < VISIT_CHANCE && (!state.closed || closedPool().length)) {
      summonVisitor();
      return;
    }
    if (state.visitor) dirty = true; // cuenta atrás de la visita en el panel

    // Objetos que aparecen en el parque
    if (expireGround()) dirty = true;
    if (state.ground.length < GROUND_MAX && Math.random() < GROUND_CHANCE) {
      state.ground.push({ id: `g${now()}${Math.floor(Math.random() * 1000)}`, slug: randomGroundItem(), x: rand(0.06, 0.94), y: rand(0.15, 0.9), at: now() });
      dirty = true;
    }

    // Algún Pokémon encuentra una Poké Ball (lo demás hay que recogerlo)
    for (const mon of state.party) {
      if (Math.random() < FIND_CHANCE) {
        addToBag("poke-ball");
        showNotification(`¡${displayName(mon)} ha encontrado una Poké Ball!`);
        floatText(mon, "¡Ha encontrado algo!", true);
        dirty = true;
      }
    }

    if (dirty) {
      save();
      // No se repinta mientras se escribe un mote (se perdería lo escrito).
      if (!document.activeElement?.matches(".pp-nick-input")) render();
    }
    updateClock();
  }

  // ------------------------------------------------------------ Render
  function selected() {
    return selectedUid ? monByUid(selectedUid) : null;
  }

  function render() {
    if (!root || !ready) return;
    renderSide();
    renderParkStatic();
    syncActors();
    renderGround();
    layoutGround();
    hydrate(root);
  }

  // ------------------------------------------------------------ Páginas del parque
  // Tienda, bolsa, cajas, minijuegos… ocupan la pantalla entera del PokéPark,
  // con la Poké Ball a la izquierda como menú (Rueda, ojo.js). pagina() hace
  // de ventana: devuelve una promesa que se cumple al cerrarla.
  let pag = null; // { id, el, rueda, willClose, fin }
  const SECCIONES = [
    ["shop", "Tienda", () => openShop()],
    ["games", "Minijuegos", () => openGames()],
    ["tasks", "Encargos", () => openTasks()],
    ["pokedex", "Pokédex", () => openPokedex()],
    ["box", "Cajas", () => openBox()],
    ["trades", "Intercambios", () => openTrades()],
  ];
  const ruedaSecciones = (on) => ({
    tipo: "bola",
    clase: "is-chica is-larga",
    paso: 6.4,
    items: SECCIONES.map(([id, label]) => ({ id, label })),
    on,
    onPick: (id) => SECCIONES.find((s) => s[0] === id)[2](),
  });

  function pagina({ id, titulo = "", clase = "", html = "", rueda, didOpen, willClose }) {
    cierra();
    cancelHand();
    closeFeedMenu();
    if (document.fullscreenElement) document.exitFullscreen();
    const el = document.createElement("div");
    el.className = `o-pag o ${clase}`;
    el.innerHTML = `
      <header class="o-cab"><h1>${titulo ? `<span>${esc(titulo)}</span><small></small>` : ""}</h1><span class="o-herr"></span><button type="button" class="o-link" data-cierra>Volver al parque</button></header>
      ${html}`;
    el.addEventListener("click", (e) => e.target.closest("[data-cierra]") && cierra());
    root.appendChild(el);
    root.classList.add("con-pagina");
    return new Promise((fin) => {
      pag = { id, el, rueda: rueda || (() => ruedaSecciones(id)), willClose, fin };
      window.Rueda?.pinta();
      didOpen?.(el);
    });
  }

  function cierra() {
    if (!pag) return;
    const p = pag;
    pag = null;
    p.willClose?.();
    p.el.remove();
    root.classList.remove("con-pagina");
    render();
    p.fin();
  }

  const nota = (el, texto) => (el.querySelector(".o-cab small").textContent = texto);
  const tienes = () => `Tienes ${unlimited() ? "∞ ₽" : fmtMoney(state.money)}`;

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || !pag || !parkVisible() || Swal.isVisible()) return;
    e.preventDefault();
    cierra();
  });

  // El equipo (y quien esté de visita) alrededor de la Poké Ball
  const enRueda = () => [...state.party.slice(0, PARTY_MAX), ...(state.visitor ? [state.visitor] : [])];
  let ultimoSel = null;

  function ruedaParque() {
    const lista = enRueda();
    if (selectedUid && lista.some((m) => m.uid === selectedUid)) ultimoSel = selectedUid;
    if (!lista.some((m) => m.uid === ultimoSel)) ultimoSel = lista[0]?.uid;
    return {
      tipo: "bola",
      clase: "is-equipo",
      dentro: placa,
      cx: 10,
      cy: 430,
      disco: 480,
      radio: 486,
      angulos: [0, 19.5, 34, 48.5],
      circular: true,
      lleno: true,
      repite: true,
      items: lista.map((m) => ({
        id: m.uid,
        titulo: `${displayName(m)}${m.trade ? " (en una oferta de intercambio)" : ""}`,
        html: `<span class="pk-soc${m.trade ? " is-fuera-de-juego" : ""}">${spriteHtml(lookSp(m), "", m.shiny)}</span><small>${m.visitor ? "De visita" : `Nv. ${m.lv}`}</small>`,
      })),
      on: ultimoSel,
      onPick: (id, misma) => {
        // Pulsar el elegido esconde o enseña su placa
        selectedUid = misma && selectedUid === id ? null : id;
        if (selectedUid) hop(selectedUid);
        render();
      },
    };
  }

  function pintaRueda() {
    if (!parkVisible()) return;
    window.Rueda?.pinta();
    hydrate(document.querySelector(".rueda"));
  }

  function shell() {
    root.innerHTML = `
      <div class="pp-park" data-tod="day">
        <canvas class="pp-canvas" aria-hidden="true"></canvas>
        <div class="pp-ground"><div class="pp-items"></div><div class="pp-mons"></div></div>
        <div class="pk-franja" aria-hidden="true"></div>
        <div class="pp-hud pk-hud">
          <span class="pp-clock"></span>
          <span class="pp-money" title="Tus Pokédólares"><b></b></span>
          <button type="button" class="pp-work" data-pp="work" hidden></button>
          <button type="button" class="pp-gate-btn" data-pp="gate"></button>
          <button type="button" data-pp="fullscreen" title="Esc para salir">Pantalla completa</button>
        </div>
        <div class="pp-empty o"></div>
        <nav class="pp-dock pk-dock" aria-label="Acciones del parque">
          ${SECCIONES.map(([id, label]) => `<button type="button" data-pp="${id}">${label}${id === "tasks" ? '<em class="nav-count pp-task-badge"></em>' : id === "trades" ? '<em class="nav-count pp-trade-badge"></em>' : ""}</button>`).join("")}
          <span class="pk-dock-mano">
            <button type="button" class="is-berry" data-pp="berries" title="Dar una baya" aria-label="Dar una baya">${itemImg("oran-berry")}<b></b></button>
            <button type="button" class="is-comb" data-pp="comb" title="Cepillar" aria-label="Cepillar"><img src="${combSrc()}" alt="" draggable="false"></button>
            <button type="button" class="pp-ball-btn" data-pp="ball" title="Lanzar una Poké Ball" aria-label="Lanzar una Poké Ball">${POKEBALL_IMG}<b></b></button>
            <button type="button" class="pp-bag-btn">Bolsa</button>
          </span>
        </nav>
      </div>`;

    root.addEventListener("click", onRootClick);
    root.addEventListener("keydown", (e) => {
      if (e.target.matches(".pp-nick-input") && (e.key === "Enter" || e.key === "Escape")) {
        if (e.key === "Escape") e.target.value = selected()?.nick || "";
        e.preventDefault();
        e.target.blur();
      }
    });
    root.addEventListener("focusout", (e) => {
      if (!e.target.matches(".pp-nick-input")) return;
      const mon = selected();
      if (!mon) return;
      const v = e.target.value.trim().slice(0, 12);
      const nick = v && v !== speciesName(mon.sp) ? v : "";
      if (nick !== (mon.nick || "")) {
        mon.nick = nick;
        save();
      }
      render();
    });
    bindHand();
    updateClock();
    window.Rueda?.registra("pokepark", () => (ready ? (pag ? pag.rueda() : ruedaParque()) : null));
  }

  // Bloque de megaevolución de la ficha (solo si lleva su megapiedra).
  // También el Fuerte Afecto de Greninja (amistad al máximo).
  function megaBox(mon, mega, on) {
    const bond = bondFor(mon);
    const wrong = !mega && megaStones.has(mon.held) ? `<p class="o-gris">${esc(itemName(mon.held))} es de ${esc(stoneOwner(mon.held))}: a ${esc(displayName(mon))} no le sirve.</p>` : "";
    const bondHint = !bond && bondForm(mon) && !on ? `<p class="o-gris">Con la amistad al máximo despertará el Fuerte Afecto.</p>` : "";
    if (on) {
      const pct = Math.max(0, Math.min(100, (megaLeft(mon) / MEGA_MS) * 100));
      return `<div class="pk-dato"><p><span>${mon.megaKey === "bond" ? "Fuerte Afecto" : "Megaevolucionado"}</span><span>Le quedan ${fmtDuration(megaLeft(mon))}</span></p><div class="pk-barra"><i style="width:${pct}%"></i></div></div>${wrong}`;
    }
    const wait = megaCooldown(mon);
    const btn = (form, isBond) => `
      <button type="button" class="o-jugar is-media" data-pp="${isBond ? "bond" : "mega"}" ${wait ? "disabled" : ""} title="Se convierte en ${esc(form.n)} durante 2 horas">${isBond ? "Fuerte Afecto" : "Megaevolucionar"}</button>`;
    const btns = [bond && btn(bond, true), mega && btn(mega, false)].filter(Boolean).join("");
    return `${btns ? `<div class="o-acc pk-mega">${btns}<span class="o-gris">${wait ? `Descansa ${fmtDuration(wait)} más.` : "Dura 2 horas."}</span></div>` : ""}${wrong}${bondHint}`;
  }

  function expPct(m) {
    if (m.lv >= 100) return 100;
    const cur = expForLevel(m.lv);
    return Math.max(0, Math.min(100, ((m.exp - cur) / (expForLevel(m.lv + 1) - cur)) * 100));
  }

  const tiposHtml = (sp) => `<div class="pk-tipos">${species(sp).t.map((t) => `<i style="--tc:${TYPE_COLORS[t] || "#888"}">${esc(dex.types[t] || t)}</i>`).join("")}</div>`;
  const dato = (izq, der, pct) => `<div class="pk-dato"><p><span>${izq}</span><span>${der}</span></p><div class="pk-barra"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div></div>`;

  function datoNivel(m) {
    if (m.visitor) return dato("De visita", `Se va en ${fmtDuration(m.leaves - now())}`, ((m.leaves - now()) / VISIT_MS) * 100);
    const cur = expForLevel(m.lv);
    const txt = m.lv >= 100 ? "Nivel máximo" : `${fmtNum(Math.max(0, m.exp - cur))} de ${fmtNum(expForLevel(m.lv + 1) - cur)}`;
    return dato(`Nivel ${m.lv}`, txt, expPct(m));
  }

  function datoAmistad(m) {
    const f = Math.max(0, Math.min(FRIENDSHIP_MAX, m.fr || 0)) / FRIENDSHIP_MAX;
    return dato("Amistad", f >= 1 ? "Al máximo" : `${Math.floor(f * 5)} de 5`, f * 100);
  }

  // Los datos del elegido, dentro de la Poké Ball: el nombre en la mitad roja,
  // el nivel en la franja y lo demás en la blanca. Así no tapan el parque.
  // Va en la rueda, que está por encima del parque.
  const placa = document.createElement("div");
  placa.className = "pk-placa o";
  placa.hidden = true;
  placa.addEventListener("click", (e) => onRootClick(e));
  let placaDe = null;
  function pintaPlaca() {
    const box = placa;
    const sel = selected();
    box.hidden = !sel || !!sel.wild;
    if (box.hidden) {
      placaDe = null;
      return;
    }
    box.innerHTML = `
      <div class="pk-placa-roja"><h2>${esc(displayName(sel))}${sel.shiny ? SHINY_MARK : ""}</h2>${tiposHtml(lookSp(sel))}</div>
      <div class="pk-placa-franja">${datoNivel(sel)}</div>
      <div class="pk-placa-blanca">
        ${datoAmistad(sel)}
        <p class="pk-placa-acc"><button type="button" class="o-link" data-pp="berries" data-uid="${sel.uid}">Dar una baya</button><button type="button" class="o-link" data-pp="ficha">Ver ficha</button></p>
      </div>`;
    // Con nombres largos o letras anchas, lo justo para que quepa en su línea
    for (const el of box.querySelectorAll("h2, .pk-dato p, .pk-placa-acc")) {
      for (let k = 0.95; el.scrollWidth > el.clientWidth && k > 0.45; k -= 0.05) el.style.setProperty("--cabe", k.toFixed(2));
    }
    // Al cambiar de Pokémon la bola da una vuelta: los datos salen al pararse
    if (placaDe !== sel.uid) box.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], 750);
    placaDe = sel.uid;
  }

  function abreFicha() {
    if (!selected() || selected().wild) return;
    pagina({
      id: "ficha",
      clase: "pk-ficha",
      html: `<div class="pk-ficha-cuerpo"></div>`,
      rueda: () => ({
        tipo: "bola",
        items: enRueda().map((m) => ({ id: m.uid, label: displayName(m) })),
        on: selectedUid,
        onPick: (id) => {
          selectedUid = id;
          render();
        },
      }),
      didOpen: () => pintaFicha(),
    });
  }

  function pintaFicha() {
    if (pag?.id !== "ficha") return;
    const sel = selected();
    if (!sel || sel.wild) return cierra();
    const s = species(sel.sp);
    const mega = megaFor(sel);
    const megaOn = megaActive(sel);
    const look = species(lookSp(sel)); // la forma mega mientras dura
    const stats = statsOf(sel);
    const fi = feedInfo(sel);
    const cleanWait = cleanWaitOf(sel);
    const hints = evolutionHints(sel);
    const gName = sel.g === "m" ? "Macho" : "Hembra";
    const gender = !sel.g || sel.g === "n"
      ? ""
      : canChooseGender(sel) && !sel.visitor
        ? `<button type="button" class="o-link" data-pp="gender" title="Cambiar a ${sel.g === "m" ? "hembra" : "macho"}">${gName}</button>`
        : `<span>${gName}</span>`;
    const quien = [
      sel.nick || megaOn ? esc(look.n) : "",
      `Número ${s.id}`,
      sel.visitor ? legendKind(s) : "",
      sel.shiny ? "Variocolor" : "",
      sel.ot ? `De ${esc(sel.ot)}` : "",
    ].filter(Boolean);
    const cuerpo = pag.el.querySelector(".pk-ficha-cuerpo");
    cuerpo.innerHTML = `
      <div class="pk-retrato">${spriteHtml(look.id, "", sel.shiny)}</div>
      <div class="pk-ficha-datos">
        ${
          sel.visitor
            ? `<h1>${esc(s.n)}</h1>`
            : `<input class="pp-nick-input" value="${esc(displayName(sel))}" maxlength="12" spellcheck="false" aria-label="Mote" title="Pulsa para ponerle un mote">`
        }
        <p class="pk-quien o-gris">${quien.map((q) => `<span>${q}</span>`).join("")}${gender}</p>
        ${tiposHtml(look.id)}
        <div class="pk-dos-datos">${datoNivel(sel)}${datoAmistad(sel)}</div>
        <p class="o-gris">${fi.left ? `Le quedan ${fmtCount(fi.left)} de ${FEED_MAX} comidas con experiencia.` : `Está lleno. Tendrá hambre en ${fmtDuration(fi.resetIn)}.`}${cleanWait > 0 ? ` Cepillado, vuelve en ${fmtDuration(cleanWait)}.` : ""}${sel.visitor ? ` Es su visita número ${state.legends[sel.sp]?.visits || 1}.` : ""}</p>
        <div class="pk-stats">${stats.map((v, i) => `<div><span>${STAT_LABELS[i]}</span><b>${v}</b><div class="pk-barra"><i style="width:${Math.min(100, (look.s[i] / 160) * 100)}%"></i></div></div>`).join("")}</div>
        ${
          sel.visitor
            ? ""
            : `<div class="pk-lineas">
                <div><span class="o-gris">Objeto</span>${sel.held ? `${itemImg(sel.held)}<b>${esc(itemName(sel.held))}</b><button type="button" class="o-link" data-pp="unequip">Quitar</button>` : `<span>Ninguno. Se equipan desde la bolsa.</span>`}</div>
                ${
                  hints.length
                    ? hints.map((h, i) => `<div class="${h.blocked ? "is-off" : ""}"><span class="o-gris">${i ? "" : "Evolución"}</span><img src="${SPRITE_PNG(species(h.to).sd)}" alt="" onerror="this.style.display='none'"><b>${esc(speciesName(h.to))}</b><span>${esc(h.text)}</span></div>`).join("")
                    : `<div><span class="o-gris">Evolución</span><span>No evoluciona más.</span></div>`
                }
              </div>
              ${megaBox(sel, mega, megaOn)}`
        }
        <div class="o-acc">${
          sel.visitor
            ? `<button type="button" class="o-link" data-pp="expel">Expulsar</button>`
            : sel.trade
              ? `<span class="o-gris">Está en una oferta de intercambio.</span>`
              : `<button type="button" class="o-link" data-pp="trade">Intercambiar</button>
                 <button type="button" class="o-link" data-pp="tobox" ${state.party.length <= 1 || !boxFree() ? "disabled" : ""}>Guardar en la caja</button>
                 <button type="button" class="o-link" data-pp="release" ${state.party.length <= 1 ? "disabled" : ""}>Liberar</button>`
        }</div>
      </div>`;
    hydrate(cuerpo);
  }

  function renderSide() {
    pintaPlaca();
    pintaFicha();
    pintaRueda();
  }

  function renderParkStatic() {
    const incoming = trades.list.filter((t) => !t.outgoing && t.status === "pending").length;
    root.querySelector(".pp-trade-badge").textContent = incoming || "";
    const gate = root.querySelector(".pp-gate-btn");
    gate.textContent = state.closed ? "Abrir parque" : "Cerrar parque";
    gate.title = state.closed ? "Volverán los Pokémon salvajes" : "Sin salvajes ni visitas: solo tus Pokémon";
    renderMoney(); // el último saldo conocido, también sin conexión
    root.querySelector(".pp-park").classList.toggle("is-closed", !!state.closed);
    root.querySelector(".pk-dock .is-berry b").textContent = fmtCount(Object.keys(BERRIES).reduce((a, b) => a + have(b), 0));
    root.querySelector(".pk-dock .pp-ball-btn b").textContent = fmtCount(have("poke-ball"));
    const empty = root.querySelector(".pp-empty");
    empty.innerHTML = state.party.length
      ? ""
      : `<h2>Tu parque está vacío</h2><button type="button" class="o-jugar is-media" data-pp="pick">Elegir tu Pokémon inicial</button>`;
  }

  function updateClock() {
    if (!root) return;
    renderWork();
    const tod = timeOfDay();
    const park = root.querySelector(".pp-park");
    if (park && park.dataset.tod !== tod) {
      park.dataset.tod = tod;
      paintScenery(true);
    }
    const c = root.querySelector(".pp-clock");
    if (c) {
      const d = new Date();
      c.textContent = `${tod === "day" ? "Día" : "Noche"}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }
  }


  function renderGround() {
    const box = root.querySelector(".pp-items");
    const ids = new Set(state.ground.map((g) => g.id));
    box.querySelectorAll(".pp-ground-item").forEach((el) => !ids.has(el.dataset.id) && el.remove());
    for (const g of state.ground) {
      if (box.querySelector(`[data-id="${g.id}"]`)) continue;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "pp-ground-item";
      el.dataset.id = g.id;
      el.dataset.pp = "pickup";
      el.title = `Recoger ${itemName(g.slug)}`;
      el.style.left = `${g.x * 100}%`;
      el.style.top = `${g.y * 100}%`;
      el.innerHTML = itemImg(g.slug);
      box.appendChild(el);
    }
  }

  // ------------------------------------------------------------ Paseo libre
  const actors = new Map(); // uid -> { el, x, y, tx, ty, idleUntil, facing }
  const transforming = new Set(); // uids en plena animación de megaevolución
  let rafId = null;
  let lastFrame = 0;

  // El suelo por el que pueden andar empieza un poco por debajo del
  // horizonte del dibujo, así nunca pisan el cielo ni las colinas.
  function layoutGround() {
    paintScenery();
    const ground = root?.querySelector(".pp-ground");
    if (!ground || !scenery.horizonPx) return;
    // Los sprites crecen con la ventana, como todo lo demás
    ground.style.setProperty("--k0", ((root.clientHeight / 900) * 1.9).toFixed(3));
    const top = Math.round(scenery.horizonPx + 22);
    ground.style.top = `${top}px`;
    // El suelo (por donde andan los Pokémon y salen los objetos) acaba por
    // encima del dock, con sitio para el nombre que va bajo los pies: así
    // nada queda tapado por él.
    const park = root.querySelector(".pp-park");
    const dock = root.querySelector(".pp-dock");
    if (park && dock?.offsetHeight) {
      const p = park.getBoundingClientRect();
      const dockTop = dock.getBoundingClientRect().top - p.top;
      const bottom = Math.round(p.height - dockTop + 34);
      ground.style.bottom = `${Math.min(bottom, p.height - top - 80)}px`;
    }
  }
  window.addEventListener("resize", () => layoutGround());
  document.addEventListener("fullscreenchange", () => {
    const park = root?.querySelector(".pp-park");
    const fs = document.fullscreenElement === park;
    park?.classList.toggle("is-fullscreen", fs);
    setTimeout(layoutGround, 50);
  });

  // ------------------------------------------------------------ Paisaje pixel art
  // Se dibuja a baja resolución (cada "píxel" del dibujo son PX píxeles de
  // pantalla) y se amplía sin suavizar, con el mismo aspecto que los sprites.
  // Los colores salen del tema activo; de noche cambia la paleta y salen la
  // luna y las estrellas.
  const PX = 3;
  const scenery = { key: "", horizonPx: 0 };

  function cssColor(name) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const c = document.createElement("canvas").getContext("2d");
    c.fillStyle = v || "#000";
    const out = c.fillStyle; // normaliza a #rrggbb, o rgba(...) si es translúcido
    if (out.startsWith("#")) return [1, 3, 5].map((i) => parseInt(out.slice(i, i + 2), 16));
    // Translúcido (tema Liquid Glass): se mezcla sobre el color de fondo.
    const [r, g, b, a = 1] = out.match(/[\d.]+/g).map(Number);
    const under = name === "--ink-950" ? [0, 0, 0] : cssColor("--ink-950");
    return mix(under, [r, g, b], a);
  }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const shade = (c, t) => (t >= 0 ? mix(c, [255, 255, 255], t) : mix(c, [0, 0, 0], -t));
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

  function seeded(seed) {
    let t = seed >>> 0;
    return () => {
      t = (t + 0x6d2b79f5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), t | 1);
      r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function paintScenery(force = false) {
    const park = root?.querySelector(".pp-park");
    const canvas = root?.querySelector(".pp-canvas");
    if (!park || !canvas || !park.clientWidth) return;
    const W = park.clientWidth;
    const H = park.clientHeight;
    const theme = `${document.documentElement.getAttribute("data-theme")}|${document.documentElement.getAttribute("data-effect")}`;
    const night = timeOfDay() === "night";
    const key = `${W}x${H}|${theme}|${night}`;
    if (!force && key === scenery.key) return;
    scenery.key = key;

    const aw = Math.ceil(W / PX);
    const ah = Math.ceil(H / PX);
    canvas.width = aw;
    canvas.height = ah;
    const g = canvas.getContext("2d");
    g.imageSmoothingEnabled = false;
    const rnd = seeded(1234);
    const px = (x, y, c, w = 1, h = 1) => {
      g.fillStyle = rgb(c);
      g.fillRect(Math.round(x), Math.round(y), w, h);
    };
    const disc = (cx, cy, r, c) => {
      g.fillStyle = rgb(c);
      for (let y = -r; y <= r; y++) {
        const half = Math.floor(Math.sqrt(r * r - y * y));
        g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1);
      }
    };

    // Paleta
    // Un estilo puede dar colores propios al paisaje (Liquid Glass, cuyos
    // fondos son translúcidos); si no, salen del fondo y las tarjetas.
    const sceneVar = (name, fallback) =>
      cssColor(getComputedStyle(document.documentElement).getPropertyValue(name).trim() ? name : fallback);
    const accent = cssColor("--red-500");
    const base = sceneVar("--pp-scene-base", "--ink-950");
    const card = sceneVar("--pp-scene-card", "--ink-900");
    const light = document.documentElement.getAttribute("data-tone") === "light";
    const nightTint = [16, 20, 52];
    const n = (c) => (night ? mix(c, nightTint, light ? 0.55 : 0.45) : c);
    const skyTop = n(mix(light ? shade(base, -0.05) : shade(base, 0.08), accent, light ? 0.18 : 0.28));
    const skyBot = n(mix(light ? base : shade(card, 0.12), accent, light ? 0.06 : 0.12));
    const hillFar = n(mix(mix(card, accent, 0.3), skyTop, 0.35));
    const hillMid = n(mix(card, accent, light ? 0.32 : 0.38));
    const treeDark = n(shade(mix(card, accent, 0.45), light ? -0.25 : -0.15));
    const treeLight = n(shade(mix(card, accent, 0.45), 0.12));
    const grass = n(mix(light ? shade(card, -0.05) : shade(card, 0.08), accent, light ? 0.24 : 0.3));
    const grassDark = shade(grass, -0.14);
    const grassLight = shade(grass, 0.12);
    const path = n(mix(grass, [214, 182, 128], 0.45));
    const water = n(mix([74, 150, 210], accent, 0.18));
    const trunk = n([110, 76, 52]);

    // Cielo en bandas con tramado entre una y otra
    const horizon = Math.round(ah * 0.42);
    const bands = 7;
    for (let b = 0; b < bands; b++) {
      const y0 = Math.floor((horizon * b) / bands);
      const y1 = Math.floor((horizon * (b + 1)) / bands);
      const c = mix(skyTop, skyBot, b / (bands - 1));
      px(0, y0, c, aw, y1 - y0);
      if (b < bands - 1) {
        const next = mix(skyTop, skyBot, (b + 1) / (bands - 1));
        for (let x = (y1 % 2); x < aw; x += 2) px(x, y1 - 1, next);
      }
    }

    // Sol o luna, estrellas, nubes
    const sx = Math.round(aw * 0.62);
    const sy = Math.round(horizon * 0.32);
    if (night) {
      for (let i = 0; i < aw * 0.25; i++) {
        const c = rnd() < 0.2 ? [255, 255, 255] : mix([255, 255, 255], skyTop, 0.45);
        px(rnd() * aw, rnd() * horizon * 0.9, c);
      }
      disc(sx, sy, 8, [236, 238, 250]);
      disc(sx + 3, sy - 2, 7, mix([236, 238, 250], skyTop, 0.25));
      disc(sx - 3, sy + 2, 1, [200, 204, 222]);
      disc(sx - 1, sy - 3, 1, [210, 214, 230]);
    } else {
      disc(sx, sy, 13, mix([255, 236, 170], skyTop, 0.55));
      disc(sx, sy, 9, [255, 240, 186]);
      disc(sx - 2, sy - 2, 4, [255, 250, 220]);
    }
    const cloud = night ? mix(skyTop, [255, 255, 255], 0.12) : mix(skyBot, [255, 255, 255], light ? 0.7 : 0.55);
    const cloudShade = shade(cloud, -0.08);
    for (let i = 0; i < Math.max(3, Math.round(aw / 90)); i++) {
      const cx = rnd() * aw;
      const cy = 6 + rnd() * horizon * 0.45;
      const w = 18 + rnd() * 22;
      g.fillStyle = rgb(cloudShade);
      g.fillRect(Math.round(cx - w / 2), Math.round(cy + 2), Math.round(w), 3);
      disc(cx - w / 4, cy, 4, cloud);
      disc(cx + w / 5, cy - 1, 5, cloud);
      disc(cx, cy - 3, 5, cloud);
      g.fillStyle = rgb(cloud);
      g.fillRect(Math.round(cx - w / 2), Math.round(cy), Math.round(w), 3);
    }

    // Colinas lejanas y hilera de árboles
    const ridge = (yBase, amp, freq, phase, c, top) => {
      for (let x = 0; x < aw; x++) {
        const y = Math.round(yBase - amp * (Math.sin(x * freq + phase) * 0.6 + Math.sin(x * freq * 2.3 + phase * 1.7) * 0.4));
        px(x, y, c, 1, ah - y);
        if (top) px(x, y, top);
      }
    };
    ridge(horizon - 10, 7, 0.03, 1.2, hillFar, shade(hillFar, 0.08));
    ridge(horizon - 2, 5, 0.045, 3.1, hillMid, shade(hillMid, 0.1));
    for (let x = -4; x < aw + 6; x += 7 + Math.floor(rnd() * 5)) {
      const r = 4 + Math.floor(rnd() * 3);
      const y = horizon - 3 - Math.round(rnd() * 2);
      disc(x, y, r, treeDark);
      disc(x - 1, y - 1, r - 2, mix(treeDark, treeLight, 0.4));
    }

    // Suelo con textura
    px(0, horizon, grass, aw, ah - horizon);
    for (let x = 0; x < aw; x += 2) px(x + ((x / 2) % 2), horizon, grassDark);
    for (let i = 0; i < aw * ah * 0.012; i++) {
      const x = rnd() * aw;
      const y = horizon + 2 + rnd() * (ah - horizon);
      px(x, y, rnd() < 0.5 ? grassDark : grassLight);
    }

    // Camino que sube desde abajo hacia el horizonte
    for (let y = horizon + 1; y < ah; y++) {
      const t = (y - horizon) / (ah - horizon);
      const cx = aw * (0.58 + Math.sin(t * 3.2) * 0.07);
      const half = 2 + t * aw * 0.055;
      px(cx - half, y, path, Math.round(half * 2), 1);
      if (y % 3 === 0) px(cx - half, y, shade(path, -0.1));
      if (y % 4 === 1) px(cx + half * 0.3, y, shade(path, 0.08));
    }

    // Estanque
    const pcx = Math.round(aw * 0.2);
    const pcy = Math.round(horizon + (ah - horizon) * 0.62);
    const prx = Math.max(16, Math.round(aw * 0.11));
    const pry = Math.max(5, Math.round(prx * 0.3));
    for (let y = -pry - 1; y <= pry + 1; y++) {
      const half = Math.floor(prx * Math.sqrt(Math.max(0, 1 - (y / (pry + 1)) ** 2)));
      px(pcx - half - 1, pcy + y, shade(grass, -0.22), half * 2 + 3, 1);
    }
    for (let y = -pry; y <= pry; y++) {
      const half = Math.floor(prx * Math.sqrt(1 - (y / (pry + 0.5)) ** 2));
      px(pcx - half, pcy + y, y < -pry / 2 ? shade(water, -0.12) : water, half * 2 + 1, 1);
    }
    for (let i = 0; i < 4; i++) px(pcx - prx * 0.5 + i * prx * 0.3, pcy - 1 + (i % 2) * 2, shade(water, 0.3), 3, 1);

    // Árboles grandes en los laterales
    const bigTree = (x, yBase, r) => {
      px(x - 2, yBase - r - 2, trunk, 5, r + 2);
      px(x - 2, yBase - r - 2, shade(trunk, -0.2), 1, r + 2);
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.fillRect(x - r, yBase - 1, r * 2, 2);
      disc(x, yBase - r * 2, r, treeDark);
      disc(x - r * 0.55, yBase - r * 1.6, r * 0.7, treeDark);
      disc(x + r * 0.6, yBase - r * 1.65, r * 0.65, treeDark);
      disc(x - r * 0.25, yBase - r * 2.25, r * 0.6, treeLight);
      disc(x - r * 0.4, yBase - r * 2.4, r * 0.25, shade(treeLight, 0.15));
    };
    bigTree(Math.round(aw * 0.05), horizon + 10, 12);
    bigTree(Math.round(aw * 0.95), horizon + 14, 14);
    bigTree(Math.round(aw * 0.78), horizon + 4, 8);

    // Matas, flores y hierba alta
    for (let i = 0; i < 5; i++) {
      const x = rnd() * aw;
      const y = horizon + 3 + rnd() * 10;
      disc(x, y, 3, treeDark);
      disc(x + 3, y, 3, treeDark);
      disc(x + 1, y - 1, 2, treeLight);
    }
    const petal = night ? shade(accent, -0.2) : accent;
    for (let i = 0; i < aw * 0.12; i++) {
      const x = rnd() * aw;
      const y = horizon + 6 + rnd() * (ah - horizon - 8);
      if (Math.abs(x - pcx) < prx + 4 && Math.abs(y - pcy) < pry + 4) continue;
      if (rnd() < 0.5) {
        px(x, y, rnd() < 0.5 ? petal : [250, 245, 235]);
        px(x, y + 1, grassDark);
      } else {
        px(x, y, grassDark);
        px(x + 1, y - 1, grassDark);
        px(x + 2, y, grassDark);
      }
    }

    const scale = H / ah;
    scenery.horizonPx = horizon * scale;
  }

  new MutationObserver(() => {
    if (ready) {
      paintScenery(true);
      layoutGround();
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-effect"] });

  function groundRect() {
    const g = root?.querySelector(".pp-ground");
    return g ? { w: g.clientWidth, h: g.clientHeight } : { w: 0, h: 0 };
  }

  function syncActors() {
    const layer = root.querySelector(".pp-mons");
    const { w, h } = groundRect();
    const alive = new Set(allMons().map((m) => m.uid));
    for (const [uid, a] of actors) {
      if (!alive.has(uid)) {
        a.el.remove();
        actors.delete(uid);
      }
    }
    for (const mon of allMons()) {
      let a = actors.get(mon.uid);
      if (!a) {
        const el = document.createElement("div");
        el.className = `pp-mon${mon.visitor ? " is-visitor" : ""}`;
        el.innerHTML = "";
        el.dataset.uid = mon.uid;
        el.dataset.pp = "select";
        // Si el parque aún no tiene tamaño (oculto), se coloca en el primer fotograma.
        a = { el, x: rand(0.06, 0.94) * w, y: rand(0.12, 0.92) * h, place: !w, tx: 0, ty: 0, idleUntil: now() + rand(300, 2500), facing: 1, sp: null };
        layer.appendChild(el);
        actors.set(mon.uid, a);
      }
      // Durante la animación se sigue viendo la forma normal hasta el destello.
      const sp = transforming.has(mon.uid) ? mon.sp : lookSp(mon);
      const look = `${sp}${mon.shiny ? "s" : ""}`;
      if (a.sp !== look) {
        a.sp = look;
        a.el.innerHTML = `<span class="pp-mon-ring"></span><span class="pp-mon-shadow"></span>${spriteHtml(sp, "pp-mon-img", mon.shiny)}<span class="pp-mon-ball">${POKEBALL_IMG}</span><span class="pp-mon-name"></span>`;
        hydrate(a.el);
      }
      a.el.classList.toggle("is-wild", !!mon.wild);
      a.el.classList.toggle("is-shiny", !!mon.shiny);
      a.el.classList.toggle("is-mega", sp !== mon.sp);
      a.el.classList.toggle("is-catching", catching.has(mon.uid));
      a.el.querySelector(".pp-mon-name").textContent = `${displayName(mon)}${mon.wild ? `, nivel ${mon.lv}` : ""}`;
      a.el.classList.toggle("is-selected", mon.uid === selected()?.uid);
    }
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  function frame(t) {
    rafId = null;
    const visible = document.getElementById("pokepark")?.classList.contains("active");
    if (!visible && hand) cancelHand();
    // Fuera del PokéPark no se anima nada: el bucle se para y onShow() lo
    // vuelve a poner en marcha (antes seguía 60 veces por segundo).
    if (!visible) {
      lastFrame = 0;
      return;
    }
    const dt = Math.min(0.05, (t - (lastFrame || t)) / 1000);
    lastFrame = t;
    if (visible) {
      const { w, h } = groundRect();
      for (const [uid, a] of actors) {
        const mon = monByUid(uid);
        if (!mon || !w) continue;
        if (a.place) {
          a.place = false;
          a.x = rand(0.06, 0.94) * w;
          a.y = rand(0.12, 0.92) * h;
        }
        // Quieto mientras se le captura o se le cepilla.
        const still = catching.has(uid) || transforming.has(uid) || (hand?.kind === "comb" && hand.target === uid);
        if (still || now() < a.idleUntil) {
          a.el.classList.remove("is-walking");
        } else {
          if (!a.tx && !a.ty) {
            a.tx = rand(0.06, 0.94) * w;
            a.ty = rand(0.12, 0.92) * h;
          }
          const dx = a.tx - a.x;
          const dy = a.ty - a.y;
          const dist = Math.hypot(dx, dy);
          const speed = 34 + (species(mon.sp).s[5] || 50) * 0.18;
          if (dist < 3) {
            a.tx = a.ty = 0;
            a.idleUntil = now() + rand(1500, 6000);
          } else {
            const step = Math.min(dist, speed * dt);
            a.x += (dx / dist) * step;
            a.y += (dy / dist) * step;
            if (Math.abs(dx) > 2) a.facing = dx > 0 ? -1 : 1; // los sprites miran a la izquierda
            a.el.classList.add("is-walking");
          }
        }
        a.x = Math.max(0, Math.min(w, a.x));
        a.y = Math.max(0, Math.min(h, a.y));
        const depth = 0.78 + (a.y / h) * 0.32; // más grande cuanto más cerca
        // Solo se toca el estilo si ha cambiado (los quietos no recalculan nada).
        const tf = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px) scale(${depth.toFixed(3)})`;
        if (a.tf !== tf) {
          a.tf = tf;
          a.el.style.transform = tf;
        }
        if (a.face !== a.facing) {
          a.face = a.facing;
          a.el.style.setProperty("--face", a.facing);
        }
        const z = 10 + Math.round(a.y);
        if (a.z !== z) {
          a.z = z;
          a.el.style.zIndex = String(z);
        }
      }
    }
    rafId = requestAnimationFrame(frame);
  }

  function actorOf(mon) {
    return actors.get(mon.uid)?.el || null;
  }

  function floatText(mon, text, soft = false) {
    const el = actorOf(mon);
    if (!el) return;
    const f = document.createElement("span");
    f.className = `pp-float ${soft ? "is-soft" : ""}`;
    f.textContent = text;
    el.appendChild(f);
    setTimeout(() => f.remove(), 1600);
  }

  function sparkle(mon, n = 6) {
    const el = actorOf(mon);
    if (!el) return;
    for (let i = 0; i < n; i++) {
      const s = document.createElement("span");
      s.className = "pp-spark";
      s.style.setProperty("--dx", `${rand(-50, 50)}px`);
      s.style.setProperty("--dy", `${rand(-90, -30)}px`);
      s.style.animationDelay = `${i * 60}ms`;
      el.appendChild(s);
      setTimeout(() => s.remove(), 1200);
    }
  }

  function hop(uid) {
    const el = actors.get(uid)?.el;
    if (!el) return;
    el.classList.remove("is-hop");
    void el.offsetWidth;
    el.classList.add("is-hop");
  }

  // ------------------------------------------------------------ Clicks
  function onRootClick(e) {
    const t = e.target.closest("[data-pp]");
    if (!t) {
      // Clic en el parque (no en un Pokémon/objeto/bolsa): sin selección.
      if (e.target.closest(".pp-park") && !e.target.closest(".pp-dock, .pk-hud, .pk-franja") && selectedUid) {
        selectedUid = null;
        render();
      }
      return;
    }
    const act = t.dataset.pp;
    const mon = selected();
    if (act === "select" && monByUid(t.dataset.uid)?.wild) {
      // Los salvajes no abren ficha: su nombre sale al pasar el ratón.
      return;
    } else if (act === "select") {
      // Pulsar el que ya está seleccionado lo deselecciona.
      selectedUid = selectedUid === t.dataset.uid ? null : t.dataset.uid;
      if (selectedUid) hop(selectedUid);
      render();
    } else if (act === "fullscreen") {
      const park = root.querySelector(".pp-park");
      if (document.fullscreenElement) document.exitFullscreen();
      else {
        park?.requestFullscreen?.().catch(() => {});
        window.Achievements?.track("fullscreen");
      }
    } else if (act === "gender" && mon && canChooseGender(mon)) {
      mon.g = mon.g === "m" ? "f" : "m";
      save();
      render();
    } else if (act === "pick") openPicker();
    else if (act === "ball") toggleBall();
    else if (act === "comb") toggleComb();
    else if (act === "berries") {
      if (hand?.kind === "berry" || document.querySelector(".pp-feed-menu")) {
        cancelHand();
        closeFeedMenu();
      } else openFeedMenu(t, t.dataset.uid ? monByUid(t.dataset.uid) : null);
    }
    else if (act === "release" && mon && !mon.wild && !mon.visitor) release(mon);
    else if (act === "expel" && mon?.visitor) expelVisitor();
    else if (act === "trade" && mon && !mon.wild && !mon.visitor) openTrades(mon.uid);
    else if (act === "trades") openTrades();
    else if (act === "box") openBox();
    else if (act === "tobox" && mon && state.party.includes(mon)) {
      const name = displayName(mon);
      if (toBox(mon)) {
        const at = locate(mon);
        showNotification(`${name} se ha guardado en ${at?.kind === "box" ? boxName(at.b) : "la caja"}.`);
        save();
        render();
      }
    }
    else if (act === "ficha") abreFicha();
    else if (act === "shop") openShop();
    else if (act === "work") claimWork();
    else if (act === "tasks") openTasks();
    else if (act === "pokedex") openPokedex();
    else if (act === "games") openGames();
    else if (act === "gate") toggleClosed();
    else if (act === "mega" && mon && !mon.wild && !mon.visitor) {
      cierra(); // para ver la transformación en el parque
      megaEvolve(mon);
    } else if (act === "bond" && mon && !mon.wild && !mon.visitor) {
      cierra(); // para ver la transformación en el parque
      megaEvolve(mon, true);
    } else if (act === "unequip" && mon?.held) {
      endMega(mon);
      addToBag(mon.held);
      showNotification(`Has guardado ${itemName(mon.held)} en la bolsa.`);
      mon.held = null;
      save();
      render();
    } else if (act === "pickup") {
      const g = state.ground.find((x) => x.id === t.dataset.id);
      if (!g) return;
      state.ground = state.ground.filter((x) => x !== g);
      t.remove();
      if (g.slug === "shiny-charm") {
        state.shinyCharm = true;
        window.Achievements?.track("shinyCharm");
        showNotification("¡Has encontrado el Amuleto Iris!");
      } else {
        addToBag(g.slug);
        showNotification(`Has recogido ${itemName(g.slug)}.`);
      }
      bump("pickup");
      save();
      render();
    }
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest(".pp-bag-btn")) openBag();
    if (!e.target.closest(".pp-feed-menu") && !e.target.closest('[data-pp="berries"]')) closeFeedMenu();
  });

  // ------------------------------------------------------------ Dar de comer
  function closeFeedMenu() {
    document.querySelector(".pp-feed-menu")?.remove();
  }

  // Con un Pokémon (desde su placa) se le da directamente; si no, la baya
  // va a la mano.
  function openFeedMenu(anchor, mon = null) {
    closeFeedMenu();
    const berries = Object.keys(BERRIES).filter((b) => have(b) > 0);
    const menu = document.createElement("div");
    menu.className = "pp-feed-menu o";
    menu.innerHTML = berries.length
      ? `<p class="o-gris">${mon ? `Elige una baya para ${esc(displayName(mon))}` : "Coge una baya y dásela a un Pokémon"}</p>
         ${berries
           .map(
             (b) => `<button type="button" data-berry="${b}">${itemImg(b)}<span><b>${esc(BERRIES[b].n)}</b><small>${esc(BERRIES[b].desc)}</small></span><em>${fmtCount(have(b))}</em></button>`
           )
           .join("")}`
      : `<p>No tienes bayas. Salen en el suelo del parque.</p>`;
    (document.fullscreenElement || document.body).appendChild(menu);
    const r = anchor.getBoundingClientRect();
    const mh = menu.offsetHeight;
    menu.style.left = `${Math.max(12, Math.min(window.innerWidth - menu.offsetWidth - 12, r.left))}px`;
    menu.style.top = `${r.top - mh - 8 > 12 ? r.top - mh - 8 : Math.min(r.bottom + 8, window.innerHeight - mh - 12)}px`;
    menu.addEventListener("click", (e) => {
      const opt = e.target.closest("[data-berry]");
      if (!opt) return;
      closeFeedMenu();
      if (mon) feed(mon, opt.dataset.berry);
      else startHand("berry", opt.dataset.berry);
    });
  }

  // ------------------------------------------------------------ Elegir Pokémon
  async function openPicker() {
    // Los testers pueden elegir otro inicial siempre que haya hueco.
    if (unlimited() && state.party.length >= PARTY_MAX) return showNotification(`Tu equipo está lleno (${PARTY_MAX}).`, "error");
    if (state.starter && !unlimited()) return showNotification("Ya elegiste tu inicial.", "error");
    const list = STARTERS.map(species).filter(Boolean);
    let q = "";
    let type = "";
    let gen = 0;
    const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

    function paint(el) {
      const nq = norm(q);
      const items = list.filter((s) => (!nq || norm(s.n).includes(nq) || String(s.id) === nq) && (!type || s.t.includes(type)) && (!gen || s.gen === gen));
      el.querySelector(".pk-dex").innerHTML =
        items
          .map(
            (s) => `<button type="button" class="pk-dex-mon" data-id="${s.id}"><img src="${SPRITE_PNG(s.sd)}" loading="lazy" alt="" onerror="this.onerror=null;this.src='${s.sprite || ""}'"><span>${esc(s.n)}</span></button>`
          )
          .join("") || `<p class="o-nada">Ningún Pokémon coincide con la búsqueda.</p>`;
      nota(el, `${items.length} Pokémon. El resto se captura en el parque.`);
    }

    await pagina({
      id: "pick",
      clase: "pk-elegir",
      titulo: "Elige tu inicial",
      rueda: () => ({
        tipo: "bola",
        clase: "is-chica",
        paso: 5.6,
        items: [{ id: 0, label: "Todos" }, ...ROMAN.map((g, i) => ({ id: i + 1, label: `Gen. ${g}` }))],
        on: gen,
        onPick: (id) => {
          gen = Number(id);
          paint(pag.el);
        },
      }),
      html: `
        <div class="o-busca"><input type="search" placeholder="Buscar por nombre o número" spellcheck="false">
          <select class="o-elige" aria-label="Tipo"><option value="">Todos los tipos</option>${Object.entries(dex.types).map(([t, n]) => `<option value="${t}">${esc(n)}</option>`).join("")}</select></div>
        <div class="pk-dex"></div>`,
      didOpen: (el) => {
        paint(el);
        el.querySelector("input").focus();
        el.querySelector("input").addEventListener("input", (e) => {
          q = e.target.value.trim();
          paint(el);
        });
        el.querySelector("select").addEventListener("change", (e) => {
          type = e.target.value;
          paint(el);
        });
        el.querySelector(".pk-dex").addEventListener("click", async (e) => {
          const b = e.target.closest("[data-id]");
          const s = b && species(Number(b.dataset.id));
          if (!s) return;
          const ok = await confirmDialog({
            title: `¿Elegir a ${s.n}?`,
            text: "Será tu inicial y no se puede cambiar.",
            confirmText: `Elegir a ${s.n}`,
          });
          if (ok) adopta(s);
        });
      },
    });
  }

  function adopta(s) {
    if ((state.starter && !unlimited()) || state.party.length >= PARTY_MAX) return;
    const mon = {
      uid: `p${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      sp: s.id,
      nick: "",
      lv: START_LEVEL,
      exp: expForLevel(START_LEVEL),
      fr: START_FRIENDSHIP,
      g: randomGender(s),
      iv: randomIvs(),
      held: null,
      shiny: rollShiny(s),
      at: now(),
    };
    state.party.push(mon);
    state.starter = true;
    refreshWild();
    selectedUid = mon.uid;
    save();
    cierra();
    hop(mon.uid);
    showNotification(`¡${s.n}${mon.shiny ? " variocolor" : ""} se ha unido a tu parque!`);
  }

  // ------------------------------------------------------------ Bolsa
  // Baldas de cinco objetos (tienda y bolsa); el elegido se ve grande al lado.
  function baldas(lista, sel) {
    const filas = [];
    for (let i = 0; i < lista.length; i += 5) filas.push(lista.slice(i, i + 5));
    return filas
      .map(
        (f) => `<div class="pk-balda">${f
          .map(
            (x) => `<button type="button" class="pk-obj${x.slug === sel ? " is-on" : ""}" data-obj="${x.slug}" aria-pressed="${x.slug === sel}">${itemImg(x.slug)}<span><b>${esc(itemName(x.slug))}</b><small>${esc(x.sub)}</small>${x.equipo ? `<small class="is-equipo">Para tu equipo</small>` : ""}</span></button>`
          )
          .join("")}</div>`
      )
      .join("");
  }

  function heldNote(slug) {
    if (megaStones.has(slug)) return `Megapiedra de ${stoneOwner(slug)}.`;
    const con = (kind) => dex.species.some((s) => (s.evo || []).some((d) => d.held === slug && kindOf(d) === kind));
    if (con("level")) return "Equipado, evoluciona al subir de nivel.";
    if (con("trade")) return "Equipado, evoluciona al intercambiarlo.";
    return "Objeto para equipar.";
  }

  async function openBag() {
    let tab = "berries";
    let sel = null;
    const TABS = [["berries", "Bayas"], ["use", "Evolutivos"], ["held", "Para equipar"], ["other", "Otros"]];

    const groups = () => {
      const entries = unlimited()
        ? [...new Set([...Object.keys(BERRIES), ...shopStock(), ...megaStones])].map((s) => [s, Infinity])
        : Object.entries(state.bag).filter(([, n]) => n > 0);
      return {
        berries: entries.filter(([s]) => isBerry(s)),
        use: entries.filter(([s]) => !isBerry(s) && useItems.has(s)),
        held: entries.filter(([s]) => !isBerry(s) && !useItems.has(s) && !EXTRA_ITEMS[s]),
        other: [...entries.filter(([s]) => s === "poke-ball"), ...(state.shinyCharm ? [["shiny-charm", 1]] : [])],
      };
    };

    // En quién se puede usar o a quién se le puede equipar
    function paraQuien(slug) {
      const usar = tab === "use";
      return `<h3>${usar ? "Usar en" : "Equipar a"}</h3>
        <div class="pk-quienes">${
          state.party
            .map((m) => {
              let note = "";
              let ok = true;
              if (usar) {
                ok = !!findEvolution(m, "item", slug);
                note = ok ? "Puede evolucionar" : "No le hace efecto";
              } else if (megaStones.has(slug)) note = megaFor({ ...m, held: slug }) ? "Podrá megaevolucionar" : "No le sirve";
              else note = m.held ? `Lleva ${itemName(m.held)}` : "Sin objeto";
              return `<button type="button" data-a="${m.uid}" ${ok ? "" : "disabled"}>${thumbHtml(m)}<span><b>${esc(displayName(m))}</b><small>${esc(note)}</small></span></button>`;
            })
            .join("") || `<p class="o-gris">Todavía no tienes Pokémon.</p>`
        }</div>`;
    }

    function body(el) {
      const list = groups()[tab];
      if (!list.some(([s]) => s === sel)) sel = list[0]?.[0] || null;
      nota(el, list.length ? `${list.length} ${list.length === 1 ? "objeto distinto" : "objetos distintos"}` : "");
      el.querySelector(".pk-baldas").innerHTML = list.length
        ? baldas(list.map(([slug, n]) => ({ slug, sub: Number.isFinite(n) ? `Tienes ${n}` : "Sin límite" })), sel)
        : `<p class="o-nada">${{ berries: "No tienes bayas. Salen en el suelo del parque.", use: "No tienes objetos evolutivos. Se compran en la tienda.", held: "No tienes objetos para equipar. Se compran en la tienda.", other: "No tienes Poké Balls. Se compran en la tienda." }[tab]}</p>`;
      const d = el.querySelector(".pk-detalle");
      if (!sel) return (d.innerHTML = "");
      const texto = sel === "poke-ball" ? "Para capturar Pokémon salvajes." : sel === "shiny-charm" ? "Triplica los variocolores." : tab === "berries" ? BERRIES[sel].desc : tab === "use" ? "Se gasta al usarlo para evolucionar." : heldNote(sel);
      d.innerHTML = `${itemImg(sel)}<h2>${esc(itemName(sel))}</h2><p class="o-gris">${esc(texto)}</p>${
        tab === "berries"
          ? `<button type="button" class="o-jugar is-media" data-dar>Dar a un Pokémon</button>`
          : sel === "poke-ball"
            ? `<button type="button" class="o-jugar is-media" data-lanzar>Lanzar en el parque</button>`
            : tab === "other"
              ? ""
              : paraQuien(sel)
      }`;
    }

    await pagina({
      id: "bag",
      clase: "pk-tienda",
      titulo: "Bolsa",
      html: `<div class="pk-dos"><div class="pk-baldas"></div><aside class="pk-detalle"></aside></div>`,
      rueda: () => ({
        tipo: "bola",
        clase: "is-chica is-larga",
        items: TABS.map(([id, label]) => ({ id, label })),
        on: tab,
        onPick: (id) => {
          tab = id;
          sel = null;
          body(pag.el);
        },
      }),
      didOpen: (el) => {
        body(el);
        el.addEventListener("click", (e) => {
          const o = e.target.closest("[data-obj]");
          if (o) {
            sel = o.dataset.obj;
            return body(el);
          }
          if (e.target.closest("[data-dar]")) {
            cierra();
            return startHand("berry", sel);
          }
          if (e.target.closest("[data-lanzar]")) {
            cierra();
            return toggleBall();
          }
          const uid = e.target.closest("[data-a]")?.dataset.a;
          const mon = uid && state.party.find((m) => m.uid === uid);
          if (!mon) return;
          if (tab === "use") {
            const d = findEvolution(mon, "item", sel);
            if (!d) return;
            takeFromBag(sel);
            window.Achievements?.track("itemEvos");
            save();
            selectedUid = mon.uid;
            cierra();
            return queueEvolution(mon, d);
          }
          endMega(mon);
          if (mon.held) addToBag(mon.held);
          takeFromBag(sel);
          mon.held = sel;
          showNotification(`${displayName(mon)} lleva ahora ${itemName(sel)}.`);
          save();
          render();
          body(el);
        });
      },
    });
  }

  // ------------------------------------------------------------ Tienda
  // Se compran Poké Balls y objetos evolutivos; se venden bayas y objetos
  // evolutivos (por la mitad de su precio, como en los juegos).
  function shopStock() {
    const evo = [...useItems, ...heldItems].filter((s) => !ITEM_BLOCKLIST.has(s) && buyPrice(s) > 0);
    const rank = (s) => (STONE_SLUGS.has(s) ? 0 : heldItems.has(s) ? 1 : 2);
    evo.sort((a, b) => rank(a) - rank(b) || buyPrice(a) - buyPrice(b) || itemName(a).localeCompare(itemName(b), "es"));
    return ["poke-ball", ...evo];
  }

  function itemNote(slug) {
    if (megaStones.has(slug)) return `Megapiedra de ${stoneOwner(slug)}: equípasela para megaevolucionar.`;
    if (slug === "poke-ball") return "Para capturar Pokémon salvajes.";
    if (isBerry(slug)) return BERRIES[slug].desc;
    if (useItems.has(slug)) return "Objeto evolutivo: se gasta al usarlo.";
    const trade = dex.species.some((s) => (s.evo || []).some((d) => d.held === slug && kindOf(d) === "trade"));
    return trade ? "Equipado, hace evolucionar al intercambiar." : "Equipado, hace evolucionar al subir de nivel.";
  }

  // Comprar y vender pasan por el servidor (econ/buy, econ/sell): él cobra
  // o paga con sus precios. Para vender mira tu bolsa en el parque
  // sincronizado, así que el objeto se quita después de que acepte.
  async function buy(slug, n = 1) {
    const cost = buyPrice(slug) * n;
    if (!cost || (state.money < cost && !unlimited())) return showNotification("No tienes Pokédólares suficientes.", "error");
    const res = await econ("econ/buy", { slug, n });
    if (!res.ok) return showNotification(res.error, "error");
    addToBag(slug, n);
    setMoney(res);
    window.Achievements?.track("purchases");
    showNotification(`Has comprado ${n > 1 ? `${n} × ` : ""}${itemName(slug)} por ${fmtMoney(res.cost ?? cost)}.`);
    render();
  }

  async function sell(slug, n = 1) {
    n = Math.min(n, state.bag[slug] || 0);
    if (!n || !sellPrice(slug)) return;
    await window.electronAPI.pokeparkSaveNow(state); // que el servidor vea la bolsa de ahora
    const res = await econ("econ/sell", { slug, n });
    if (!res.ok) return showNotification(res.error, "error");
    takeFromBag(slug, n);
    setMoney(res);
    if (econState) econState.sellLeft = res.sellLeft;
    showNotification(`Has vendido ${n > 1 ? `${n} × ` : ""}${itemName(slug)} por ${fmtMoney(res.gain)}.`);
    render();
  }

  async function openShop() {
    let tab = "buy";
    let sel = null;
    let n = 1;
    let shopBusy = false;
    const TABS = [["buy", "Comprar"], ["mega", "Megapiedras"], ["sell", "Vender"]];

    // Megapiedras: primero las que le sirven a tu equipo (o le servirán al evolucionar).
    function forTeam(slug) {
      const team = new Set(state.party.map((m) => m.sp));
      return [...stoneTargets(slug)].some((sp) => team.has(sp));
    }
    function lista() {
      if (tab === "buy") return shopStock().map((slug) => ({ slug, sub: fmtMoney(buyPrice(slug)) }));
      if (tab === "mega")
        return [...megaStones]
          .sort((a, b) => Number(forTeam(b)) - Number(forTeam(a)) || stoneOwner(a).localeCompare(stoneOwner(b), "es") || a.localeCompare(b))
          .map((slug) => ({ slug, sub: fmtMoney(buyPrice(slug)), equipo: forTeam(slug) }));
      return Object.entries(state.bag)
        .filter(([s, c]) => c > 0 && sellPrice(s) > 0 && s !== "poke-ball")
        .sort(([a], [b]) => Number(!isBerry(a)) - Number(!isBerry(b)) || itemName(a).localeCompare(itemName(b), "es"))
        .map(([slug, c]) => ({ slug, sub: `${c} a ${fmtMoney(sellPrice(slug))}` }));
    }
    const tope = () => (tab === "sell" ? state.bag[sel] || 1 : tab === "mega" ? 1 : sel === "poke-ball" ? 50 : 10);

    function body(el) {
      const l = lista();
      if (!l.some((x) => x.slug === sel)) {
        sel = l[0]?.slug || null;
        n = 1;
      }
      nota(el, tienes());
      el.querySelector(".pk-baldas").innerHTML = l.length ? baldas(l, sel) : `<p class="o-nada">No tienes nada que vender.</p>`;
      const d = el.querySelector(".pk-detalle");
      if (!sel) return (d.innerHTML = "");
      const max = tope();
      n = Math.max(1, Math.min(n, max));
      const total = (tab === "sell" ? sellPrice(sel) : buyPrice(sel)) * n;
      const can = tab === "sell" || unlimited() || state.money >= total;
      const mios = have(sel);
      d.innerHTML = `
        ${itemImg(sel)}
        <h2>${esc(itemName(sel))}</h2>
        <p class="o-gris">${esc(itemNote(sel))}${tab === "mega" ? " Dura 2 horas y después descansa otras 2." : ""}${mios ? ` Tienes ${fmtCount(mios)}.` : ""}</p>
        ${max > 1 ? `<div class="pk-cant"><button type="button" data-n="-1" ${n <= 1 ? "disabled" : ""} aria-label="Menos">−</button><b>${n}</b><button type="button" data-n="1" ${n >= max ? "disabled" : ""} aria-label="Más">+</button></div>` : ""}
        <button type="button" class="o-jugar is-media" data-ya ${can && !shopBusy ? "" : "disabled"}>${tab === "sell" ? "Vender" : "Comprar"} por ${fmtMoney(total)}</button>
        ${can ? "" : `<p class="o-gris">Te faltan ${fmtMoney(total - state.money)}.</p>`}`;
    }

    await pagina({
      id: "shop",
      clase: "pk-tienda",
      titulo: "Tienda",
      html: `<div class="pk-dos"><div class="pk-baldas"></div><aside class="pk-detalle"></aside></div>`,
      rueda: () => ({
        tipo: "bola",
        clase: "is-chica is-larga",
        items: TABS.map(([id, label]) => ({ id, label })),
        on: tab,
        onPick: (id) => {
          tab = id;
          sel = null;
          body(pag.el);
          pag.el.querySelector(".pk-baldas").scrollTop = 0;
        },
      }),
      didOpen: (el) => {
        body(el);
        el.addEventListener("click", (e) => {
          const o = e.target.closest("[data-obj]");
          if (o) {
            sel = o.dataset.obj;
            n = 1;
            return body(el);
          }
          const q = e.target.closest("[data-n]");
          if (q) {
            n += Number(q.dataset.n);
            return body(el);
          }
          if (!e.target.closest("[data-ya]") || shopBusy) return;
          shopBusy = true;
          const hecho = tab === "sell" ? sell(sel, n) : buy(sel, n);
          body(el);
          hecho.finally(() => {
            shopBusy = false;
            n = 1;
            if (el.isConnected) body(el);
          });
        });
      },
    });
  }

  // ------------------------------------------------------------ Intercambios
  // Con la cuenta iniciada. Ofreces un Pokémon a otro jugador; si acepta, te
  // da uno suyo a cambio. Mientras la oferta está pendiente el tuyo se queda
  // en el parque pero "reservado" (no se puede liberar ni ofrecer otra vez).
  // Al recibirlo se comprueban las evoluciones por intercambio.
  const trades = { list: [], user: null, tester: false, busy: false, rerender: null, loaded: false };

  // Testers: todo ilimitado (Poké Balls, bayas, objetos, dinero, comidas,
  // cepillado, liberaciones). Lo nuevo que tenga límite debe mirar
  // unlimited() / have() / takeFromBag(), que ya lo respetan.
  const unlimited = () => trades.tester;
  const have = (slug) => (unlimited() ? Infinity : state.bag[slug] || 0);
  const fmtCount = (n) => (Number.isFinite(n) ? String(n) : "∞");

  const cloudApi = (action, ...args) =>
    window.electronAPI.cloud(action, ...args).catch(() => ({ ok: false, error: "No se puede conectar con el servidor." }));

  function tradePayload(mon) {
    return { uid: mon.uid, sp: mon.sp, nick: mon.nick || "", lv: mon.lv, exp: mon.exp, fr: mon.fr, g: mon.g, iv: mon.iv, held: mon.held, shiny: !!mon.shiny, ot: mon.ot || trades.user || "" };
  }

  // Cambia el Pokémon "idx" del equipo por el que llega del intercambio.
  function receiveMon(idx, got, otherName, gaveSp) {
    const old = state.party[idx];
    const mon = {
      uid: newUid("p"),
      sp: got.sp,
      nick: got.nick || "",
      lv: got.lv,
      exp: Math.max(got.exp || 0, expForLevel(got.lv)),
      fr: START_FRIENDSHIP, // como en los juegos, la amistad vuelve a empezar
      g: got.g || null,
      iv: got.iv,
      held: got.held || null,
      shiny: !!got.shiny,
      ot: got.ot || otherName,
      traded: true,
      at: now(),
    };
    state.party[idx] = mon;
    if (selectedUid === old.uid) selectedUid = mon.uid;
    window.Achievements?.track("trades");
    if (!parkVisible()) showNotification(`¡Intercambio completado! ${displayName(old)} se ha ido con ${otherName} y ha llegado ${displayName(mon)}${mon.shiny ? " (variocolor)" : ""}.`);
    queueTradeAnim({ ...old }, mon, otherName);
    const d = findEvolution(mon, "trade", gaveSp);
    if (d) queueEvolution(mon, d);
    return mon;
  }

  // Animación del intercambio: tu Pokémon entra en su Poké Ball y se va, y
  // llega la del otro jugador. La ven los dos: quien acepta al momento y
  // quien ofreció en cuanto su app lo detecta (se consulta cada pocos
  // segundos mientras tenga ofertas pendientes).
  const tradeAnims = [];
  let tradeAnimRunning = false;
  const tradeAnimBusy = () => tradeAnimRunning || tradeAnims.length > 0;

  function queueTradeAnim(gave, got, other) {
    tradeAnims.push({ gave, got, other });
    runTradeAnims();
  }

  async function runTradeAnims() {
    if (tradeAnimRunning || !tradeAnims.length) return;
    if (Swal.isVisible() || !parkVisible()) {
      setTimeout(runTradeAnims, 1500);
      return;
    }
    tradeAnimRunning = true;
    const j = tradeAnims.shift();
    const gaveName = displayName(j.gave);
    const gotName = displayName(j.got);
    await openModal({
      width: 480,
      html: `
        <div class="pp-trade-anim">
          <div class="pp-escena">
            ${window.Rueda.bolaSvg(178)}
            <div class="pp-ta-mon is-mine">${spriteHtml(j.gave.sp, "", j.gave.shiny)}</div>
            <div class="pp-ta-mon is-theirs">${spriteHtml(j.got.sp, "", j.got.shiny)}</div>
            <img class="pp-ta-ball is-out" src="${ITEM_IMG("poke-ball")}" alt="">
            <img class="pp-ta-ball is-in" src="${ITEM_IMG("poke-ball")}" alt="">
          </div>
          <h3 class="pp-evo-title">¡Adiós, ${esc(gaveName)}!</h3>
          <p class="pp-evo-text">Enviando a ${esc(gaveName)} con ${esc(j.other)}…</p>
        </div>`,
      showConfirmButton: false,
      allowOutsideClick: false,
      allowEscapeKey: false,
      customClass: { popup: "sl-modal-sm pp-evo-popup" },
      didOpen: (popup) => {
        hydrate(popup);
        const box = popup.querySelector(".pp-trade-anim");
        setTimeout(() => box.classList.add("is-running"), 300);
        setTimeout(() => {
          popup.querySelector(".pp-evo-title").textContent = `${j.other} te envía a ${speciesName(j.got.sp)}`;
          popup.querySelector(".pp-evo-text").textContent = "¡Ya llega!";
        }, 2600);
        setTimeout(() => {
          box.classList.add("is-done");
          popup.querySelector(".pp-evo-title").textContent = "¡Intercambio completado!";
          popup.querySelector(".pp-evo-text").textContent = `¡Cuida bien de ${gotName}${j.got.shiny ? " (variocolor)" : ""}!`;
          const btn = document.createElement("button");
          btn.className = "sl-btn sl-btn-primary";
          btn.textContent = "¡Genial!";
          btn.onclick = () => Swal.close();
          box.appendChild(btn);
        }, 4500);
      },
    });
    tradeAnimRunning = false;
    if (tradeAnims.length) setTimeout(runTradeAnims, 400);
    else if (evoQueue.length) setTimeout(runEvoQueue, 400);
  }

  function applyTrades(list) {
    let changed = false;
    const pendingOut = new Set();
    for (const t of list) {
      if (t.status === "pending" && t.outgoing) {
        pendingOut.add(t.id);
        const mon = state.party.find((m) => m.uid === t.monFrom?.uid);
        if (mon && mon.trade !== t.id) {
          mon.trade = t.id;
          changed = true;
        }
      }
      if (t.status === "accepted" && !t.claimed) {
        const gave = t.outgoing ? t.monFrom : t.monTo;
        const got = t.outgoing ? t.monTo : t.monFrom;
        const idx = state.party.findIndex((m) => m.uid === gave?.uid);
        if (idx >= 0 && got) {
          receiveMon(idx, got, t.outgoing ? t.to : t.from, gave.sp);
          changed = true;
        }
        cloudApi("tradeClaim", t.id);
        t.claimed = true;
      }
    }
    // Ofertas canceladas o rechazadas: el Pokémon vuelve a estar libre.
    if (!trades.busy) {
      for (const m of state.party) {
        if (m.trade && !pendingOut.has(m.trade)) {
          delete m.trade;
          changed = true;
        }
      }
    }
    // Aviso de ofertas nuevas (una sola vez por oferta).
    const seen = new Set(state.tradeSeen || []);
    for (const t of list) {
      if (!t.outgoing && t.status === "pending" && !seen.has(t.id)) {
        seen.add(t.id);
        showNotification(`${t.from} te ofrece un intercambio: ${speciesName(t.monFrom.sp)}${t.monFrom.shiny ? " variocolor" : ""} (Nv. ${t.monFrom.lv}). Míralo en PokéPark > Intercambios.`);
        changed = true;
      }
    }
    state.tradeSeen = [...seen].slice(-100);
    if (changed) {
      save();
      render();
    }
  }

  let tradeSyncing = false;
  let tradeResync = false;
  async function syncTrades() {
    if (!ready || trades.busy) return;
    // Si ya hay una en marcha se repite al acabar (p. ej. justo tras iniciar sesión).
    if (tradeSyncing) {
      tradeResync = true;
      return;
    }
    tradeSyncing = true;
    tradeResync = false;
    try {
      const st = await cloudApi("status");
      trades.user = st.ok ? st.user?.username || null : null;
      const wasTester = trades.tester;
      trades.tester = !!(st.ok && st.user?.tester);
      if (wasTester !== trades.tester && root) render();
      if (!trades.user) {
        trades.list = [];
        return;
      }
      const res = await cloudApi("trades");
      if (!res.ok) return;
      trades.list = res.trades || [];
      trades.loaded = true;
      for (const t of trades.list) for (const m of [t.monFrom, t.monTo]) if (m?.sp) dexSee(m.sp, !!m.shiny);
      applyTrades(trades.list);
    } finally {
      tradeSyncing = false;
      if (root) renderParkStatic();
      trades.rerender?.();
      if (tradeResync) syncTrades();
    }
  }

  async function tradeAction(fn) {
    if (trades.busy) return;
    trades.busy = true;
    trades.rerender?.();
    try {
      await fn();
    } finally {
      trades.busy = false;
    }
    await syncTrades();
  }

  function offerTrade(uid, to) {
    return tradeAction(async () => {
      const mon = state.party.find((m) => m.uid === uid);
      if (!mon || mon.trade) return;
      if (!to) return showNotification("Escribe el nombre del jugador.", "error");
      const res = await cloudApi("tradeOffer", to, tradePayload(mon));
      if (!res.ok) return showNotification(res.error, "error");
      mon.trade = res.id;
      showNotification(`Has ofrecido a ${displayName(mon)} a ${to}.`);
      save();
      render();
    });
  }

  function acceptTrade(t, uid) {
    return tradeAction(async () => {
      const idx = state.party.findIndex((m) => m.uid === uid);
      const mine = state.party[idx];
      if (!mine || mine.trade) return;
      mine.trade = t.id; // reservado mientras responde el servidor
      save();
      const res = await cloudApi("tradeAccept", t.id, tradePayload(mine));
      if (!res.ok) {
        delete mine.trade;
        save();
        render();
        return showNotification(res.error, "error");
      }
      const got = receiveMon(idx, res.monFrom, t.from, mine.sp);
      await cloudApi("tradeClaim", t.id);
      save();
      render();
      // Se cierra la página para ver la animación del intercambio.
      if (got) cierra();
    });
  }

  function closeTrade(t) {
    return tradeAction(async () => {
      const res = await cloudApi(t.outgoing ? "tradeCancel" : "tradeReject", t.id);
      if (!res.ok) return showNotification(res.error, "error");
      showNotification(t.outgoing ? "Oferta cancelada." : "Oferta rechazada.");
    });
  }

  async function openTrades(preselect, para = "") {
    let viendo = para ? "nueva" : null; // id de la oferta que se está mirando
    let to = para;
    const STATUS = { accepted: "Hecho", rejected: "Rechazado", cancelled: "Cancelado" };
    const nombre = (m) => esc(m.nick || speciesName(m.sp) || "???");
    const lado = (m, sub) => `<div class="pk-lado">${m ? `${spriteHtml(m.sp, "", m.shiny)}<b>${nombre(m)}</b><small>${sub}${m.shiny ? ", variocolor" : ""}${m.held ? `, con ${esc(itemName(m.held))}` : ""}</small>` : ""}</div>`;
    const vale = () => /^[A-Za-z0-9_.-]{3,20}$/.test(to.trim()) && to.trim().toLowerCase() !== String(trades.user || "").toLowerCase();

    function body(el) {
      const box = el.querySelector(".pk-cambios");
      if (!trades.user) {
        box.innerHTML = trades.loaded === undefined && tradeSyncing ? `<p class="o-nada">Cargando…</p>` : `<div class="o-nada"><p>Inicia sesión para intercambiar.</p><button type="button" class="o-jugar is-media" data-tr="login">Iniciar sesión</button></div>`;
        return;
      }
      const free = state.party.filter((m) => !m.trade);
      if (!free.some((m) => m.uid === preselect)) preselect = free[0]?.uid || null;
      const mio = state.party.find((m) => m.uid === preselect);
      const incoming = trades.list.filter((t) => !t.outgoing && t.status === "pending");
      const outgoing = trades.list.filter((t) => t.outgoing && t.status === "pending");
      const history = trades.list.filter((t) => t.status !== "pending").slice(0, 8);
      const t = viendo === "nueva" ? null : incoming.find((x) => x.id === viendo) || incoming[0];
      const otras = incoming.filter((x) => x !== t);
      // Jugadores con los que ya has intercambiado (para no escribirlos).
      const me = String(trades.user || "").toLowerCase();
      const recent = [...new Set(trades.list.map((x) => (x.outgoing ? x.to : x.from)).filter((x) => x && x.toLowerCase() !== me))].slice(0, 5);
      const off = trades.busy ? "disabled" : "";
      const derecha = lado(mio, mio ? `Nivel ${mio.lv}` : "");
      box.innerHTML = `
        <div class="pk-trato">${
          t
            ? `${lado(t.monFrom, `Nivel ${t.monFrom.lv}, de ${esc(t.from)}`)}
               <div class="pk-medio"><h2>${esc(t.from)} te ofrece ${nombre(t.monFrom)}</h2><p class="o-gris">${mio ? "Elige abajo qué le das a cambio." : "No tienes Pokémon libres para dar."}</p>
                 <div class="o-acc"><button type="button" class="o-jugar is-media" data-tr="give" ${mio && !trades.busy ? "" : "disabled"}>${mio ? `Dar a ${esc(displayName(mio))}` : "Aceptar"}</button><button type="button" class="o-link" data-tr="close" data-id="${t.id}" ${off}>Rechazar</button></div></div>
               ${derecha}`
            : `${derecha}<div class="pk-medio is-izq"><h2>${mio ? `Ofrece a ${esc(displayName(mio))}` : "Todos tus Pokémon están ya en alguna oferta"}</h2>${
                mio
                  ? `<div class="o-busca"><input type="search" class="pk-para" placeholder="Nombre del jugador" maxlength="20" spellcheck="false" autocomplete="off"></div>
                     <p class="o-gris pk-aviso" aria-live="polite"></p>
                     ${recent.length ? `<p class="pk-recientes">${recent.map((n) => `<button type="button" class="o-link" data-tr="to" data-name="${esc(n)}">${esc(n)}</button>`).join("")}</p>` : ""}
                     <div class="o-acc"><button type="button" class="o-jugar is-media" data-tr="offer" disabled>Ofrecer</button></div>`
                  : ""
              }</div>`
        }</div>
        <h2>Tu equipo</h2>
        <div class="pk-seis" role="radiogroup" aria-label="Pokémon que das">${state.party
          .map((m) => `<button type="button" class="${m.uid === preselect ? "is-on" : ""}" data-tr="pick" data-uid="${m.uid}" role="radio" aria-checked="${m.uid === preselect}" ${m.trade ? "disabled" : ""}>${thumbHtml(m)}<b>${esc(displayName(m))}</b><small>${m.trade ? "En oferta" : `Nivel ${m.lv}`}</small></button>`)
          .join("")}</div>
        ${t ? `<div class="o-acc"><button type="button" class="o-link" data-tr="nueva">Ofrecer un Pokémon a otro jugador</button></div>` : incoming.length ? `<div class="o-acc"><button type="button" class="o-link" data-tr="ver" data-id="${incoming[0].id}">Ver lo que te ofrecen</button></div>` : ""}
        ${otras.length && t ? `<h2>También te ofrecen</h2><div class="pk-lineas">${otras.map((x) => `<div>${thumbHtml(x.monFrom)}<b>${nombre(x.monFrom)}</b><span>Nivel ${x.monFrom.lv}, de ${esc(x.from)}</span><button type="button" class="o-link" data-tr="ver" data-id="${x.id}">Ver</button></div>`).join("")}</div>` : ""}
        ${outgoing.length ? `<h2>Tus ofertas</h2><div class="pk-lineas">${outgoing.map((x) => `<div>${thumbHtml(x.monFrom)}<b>${nombre(x.monFrom)}</b><span>Esperando a ${esc(x.to)}</span><button type="button" class="o-link" data-tr="close" data-id="${x.id}" ${off}>Cancelar</button></div>`).join("")}</div>` : ""}
        ${
          history.length
            ? `<h2>Últimos</h2><div class="pk-lineas">${history
                .map((x) => {
                  const hecho = x.status === "accepted";
                  const got = hecho ? (x.outgoing ? x.monTo : x.monFrom) : null;
                  const gave = hecho ? (x.outgoing ? x.monFrom : x.monTo) : x.monFrom;
                  return `<div><b>${got ? `${esc(speciesName(gave.sp))} por ${esc(speciesName(got.sp))}` : esc(speciesName(gave.sp))}</b><span>con ${esc(x.outgoing ? x.to : x.from)}</span><span>${STATUS[x.status] || esc(x.status)}</span></div>`;
                })
                .join("")}</div>`
            : ""
        }`;
      hydrate(box);
      const input = box.querySelector(".pk-para");
      if (input) input.value = to;
      envio(el);
    }

    function envio(el) {
      const btn = el.querySelector('[data-tr="offer"]');
      if (!btn) return;
      const name = to.trim();
      const mon = state.party.find((m) => m.uid === preselect);
      btn.disabled = trades.busy || !mon || !vale();
      btn.textContent = mon && vale() ? `Ofrecer a ${name}` : "Ofrecer";
      const yo = name && name.toLowerCase() === String(trades.user || "").toLowerCase();
      el.querySelector(".pk-aviso").textContent = yo ? "No puedes intercambiar contigo." : name.length > 2 && !vale() ? "Los nombres llevan letras, números, punto, guion o guion bajo." : "";
    }

    await pagina({
      id: "trades",
      titulo: "Intercambios",
      html: `<div class="pk-cambios"></div>`,
      didOpen: (el) => {
        const ofrece = () => {
          if (el.querySelector('[data-tr="offer"]')?.disabled) return;
          const uid = preselect;
          offerTrade(uid, to.trim()).then(() => {
            // Enviada: se limpia el nombre para la siguiente.
            if (state.party.find((m) => m.uid === uid)?.trade) {
              to = "";
              trades.rerender?.();
            }
          });
        };
        trades.rerender = () => {
          const escribiendo = document.activeElement?.matches?.(".pk-para");
          body(el);
          if (escribiendo) el.querySelector(".pk-para")?.focus();
        };
        trades.rerender();
        syncTrades();
        el.addEventListener("input", (e) => {
          if (!e.target.matches(".pk-para")) return;
          to = e.target.value;
          envio(el);
        });
        el.addEventListener("keydown", (e) => e.key === "Enter" && e.target.matches(".pk-para") && ofrece());
        el.addEventListener("click", (e) => {
          const b = e.target.closest("[data-tr]");
          if (!b) return;
          const k = b.dataset.tr;
          const id = Number(b.dataset.id);
          if (k === "login") return window.Community?.openAuth?.("login");
          if (k === "offer") return ofrece();
          if (k === "close") {
            const t = trades.list.find((x) => x.id === id);
            return t && closeTrade(t);
          }
          if (k === "give") {
            const incoming = trades.list.filter((t) => !t.outgoing && t.status === "pending");
            const t = incoming.find((x) => x.id === viendo) || incoming[0];
            return t && preselect && acceptTrade(t, preselect);
          }
          if (k === "pick") preselect = b.dataset.uid;
          else if (k === "to") to = b.dataset.name;
          else if (k === "ver") viendo = id;
          else if (k === "nueva") viendo = "nueva";
          trades.rerender();
          if (k === "to" || k === "nueva") el.querySelector(".pk-para")?.focus();
        });
      },
      willClose: () => {
        trades.rerender = null;
      },
    });
  }

  // ------------------------------------------------------------ Economía
  // Desde la 3.5.7 el dinero es de la cuenta y vive en el servidor
  // (pokepark_econ.php de la API). state.money solo guarda el último saldo
  // conocido para enseñarlo. Trabajo, Pokédex, encargos, tienda y minijuegos
  // le preguntan al servidor, que hace las cuentas con su reloj y sus reglas.
  const econ = (route, body, query) =>
    window.electronAPI.cloud("econ", route, body, query).catch(() => ({ ok: false, error: "Algo ha fallado. Prueba otra vez." }));
  let econState = null; // última respuesta de econ/state
  let econAt = 0; // Date.now() cuando llegó (para seguir la hora del servidor)
  let econLoading = null;

  const serverSecs = () => (econState ? econState.now + (Date.now() - econAt) / 1000 : Date.now() / 1000);
  const MADRID_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });
  const econDay = () => MADRID_DAY.format(new Date(serverSecs() * 1000));
  // La semana se nombra por su lunes, como en el servidor.
  function econWeek(day) {
    const [y, m, d] = day.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d));
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
    return t.toISOString().slice(0, 10);
  }

  async function refreshEcon() {
    if (econLoading) return econLoading;
    econLoading = (async () => {
      const res = await econ("econ/state");
      if (!res.ok) return null;
      econState = res;
      econAt = Date.now();
      setMoney(res);
      for (const n of res.notices || []) showNotification(`${n.text}: +${fmtMoney(n.amount)}.`);
      renderEcon();
      return res;
    })().finally(() => (econLoading = null));
    return econLoading;
  }

  // Saldo en la barra de arriba y en las ventanas abiertas (tienda).
  function renderMoney() {
    const b = root?.querySelector(".pp-money b");
    if (b) b.textContent = unlimited() ? "∞ ₽" : fmtMoney(state.money);
    if (pag && ["shop", "games"].includes(pag.id) && pag.el.querySelector(".o-cab small")) nota(pag.el, tienes());
  }

  function renderEcon() {
    if (!root || !ready) return;
    renderMoney();
    renderWork();
    const badge = root.querySelector(".pp-task-badge");
    if (badge) badge.textContent = (econState && taskList().filter((t) => t.done && !t.claimed).length) || "";
  }

  // ---------------- Trabajo del equipo
  // Cada Pokémon del equipo gana 3 ₽/h por nivel (la mitad con amistad 0,
  // entero con amistad máxima). El servidor guarda la hora del último cobro
  // y cuenta como mucho 12 h: a partir de ahí no se gana más hasta cobrar.
  const WORK_PER_LEVEL = 3; // el mismo que pokepark_econ.php
  const workRate = (m) => Math.floor(WORK_PER_LEVEL * Math.max(1, Math.min(100, m.lv || 1)) * (0.5 + (0.5 * Math.max(0, Math.min(FRIENDSHIP_MAX, m.fr || 0))) / FRIENDSHIP_MAX));

  function workInfo() {
    if (!econState?.work) return null;
    const perHour = state.party.slice(0, PARTY_MAX).reduce((a, m) => a + workRate(m), 0);
    const cap = econState.work.cap;
    const secs = Math.max(0, Math.min(cap, serverSecs() - econState.work.at));
    return { perHour, secs, cap, amount: Math.floor((perHour * secs) / 3600), full: secs >= cap };
  }

  // Arriba, "Cobrar X ₽" cuando hay algo; en Encargos, la línea entera.
  function renderWork() {
    if (!root) return;
    const w = state?.party?.length ? workInfo() : null;
    const btn = root.querySelector(".pp-work");
    if (btn) {
      btn.hidden = !(w && w.amount >= 1);
      if (w) {
        btn.textContent = `Cobrar ${fmtMoney(w.amount)}`;
        btn.classList.toggle("is-full", w.full);
        btn.title = w.full ? "Tu equipo ha llegado al máximo de 12 h: cobra para que siga trabajando." : `Lo que ha ganado tu equipo trabajando. Se llena en ${fmtDuration((w.cap - w.secs) * 1000)}.`;
      }
    }
    const fila = pag?.el.querySelector(".pk-trabajo");
    if (!fila) return;
    fila.innerHTML = w
      ? `${POKEBALL_IMG}<div><b>Tu equipo gana ${fmtMoney(w.perHour)} a la hora</b><div class="pk-barra"><i style="width:${Math.round((w.secs / w.cap) * 100)}%"></i></div></div><span>${w.full ? "Lleno" : `Se llena en ${fmtDuration((w.cap - w.secs) * 1000)}`}</span><b>${fmtMoney(w.amount)}</b><button type="button" class="o-jugar is-media" data-pp="work" ${w.amount >= 1 ? "" : "disabled"}>Cobrar</button>`
      : `${POKEBALL_IMG}<div><b>El trabajo de tu equipo</b></div><span></span><b></b><span></span>`;
  }

  let workBusy = false;
  async function claimWork() {
    if (workBusy) return;
    workBusy = true;
    try {
      await window.electronAPI.pokeparkSaveNow(state); // el servidor mira el equipo de ahora
      const res = await econ("econ/work", {});
      if (!res.ok) return showNotification(res.error, "error");
      if (econState) econState.work = res.work;
      setMoney(res);
      showNotification(res.amount ? `Tu equipo ha ganado ${fmtMoney(res.amount)} trabajando.` : "Tu equipo todavía no ha ganado nada.");
      renderEcon();
    } finally {
      workBusy = false;
    }
  }

  // ---------------- Pokédex
  // Vistos y capturados (y variocolor) por especie, como en los juegos. Va
  // en el parque (state.dex) y viaja con la cuenta. El servidor paga cada
  // especie capturada nueva (y los hitos y variocolor) una sola vez.
  let dexSets = null;
  const DEX_MAX = 1025;
  const validSp = (sp) => Number.isInteger(Number(sp)) && sp >= 1 && sp <= DEX_MAX;
  const ownedMons = () => [...state.party, ...boxedMons(), ...(state.box || [])];
  // Preevoluciones (para la primera vez: lo que evolucionó, ya lo viste).
  let prevoMap = null;
  function prevosOf(sp) {
    if (!prevoMap) {
      prevoMap = new Map();
      for (const s of dex.species) for (const d of s.evo || []) if (!prevoMap.has(d.to)) prevoMap.set(d.to, s.id);
    }
    const out = [];
    let cur = prevoMap.get(Number(sp));
    while (cur && !out.includes(cur) && out.length < 4) {
      out.push(cur);
      cur = prevoMap.get(cur);
    }
    return out;
  }

  function dexInit() {
    const d = state.dex && typeof state.dex === "object" ? state.dex : null;
    const set = (k) => new Set((Array.isArray(d?.[k]) ? d[k] : []).map(Number).filter(validSp));
    dexSets = { seen: set("seen"), caught: set("caught"), seenShiny: set("seenShiny"), caughtShiny: set("caughtShiny") };
    if (!d) for (const m of ownedMons()) for (const p of prevosOf(m.sp)) dexSets.seen.add(p);
    dexSweep(true);
    dexWrite();
  }

  function dexWrite() {
    const arr = (s) => [...s].sort((a, b) => a - b);
    state.dex = { seen: arr(dexSets.seen), caught: arr(dexSets.caught), seenShiny: arr(dexSets.seenShiny), caughtShiny: arr(dexSets.caughtShiny) };
  }

  const dexAdd = (set, sp) => {
    sp = Number(sp);
    if (!validSp(sp) || set.has(sp)) return false;
    set.add(sp);
    return true;
  };

  // Repasa lo que hay en el parque: lo tuyo cuenta como capturado y lo que
  // anda por ahí (salvajes, visitante), como visto.
  function dexSweep(quiet) {
    if (!dexSets) return false;
    let changed = false;
    let caughtNew = false;
    for (const m of ownedMons()) {
      if (dexAdd(dexSets.caught, m.sp)) changed = caughtNew = true;
      if (dexAdd(dexSets.seen, m.sp)) changed = true;
      if (m.shiny) {
        if (dexAdd(dexSets.caughtShiny, m.sp)) changed = caughtNew = true;
        if (dexAdd(dexSets.seenShiny, m.sp)) changed = true;
      }
    }
    for (const m of [...state.wild, ...(state.visitor ? [state.visitor] : [])]) {
      if (dexAdd(dexSets.seen, m.sp)) changed = true;
      if (m.shiny && dexAdd(dexSets.seenShiny, m.sp)) changed = true;
    }
    if (changed) dexWrite();
    if (caughtNew && !quiet) scheduleDexClaim();
    return changed;
  }

  // Visto fuera del parque (respuesta del Pokédle, oferta de intercambio...).
  function dexSee(sp, shiny = false) {
    if (!dexSets) return;
    let changed = dexAdd(dexSets.seen, sp);
    if (shiny && dexAdd(dexSets.seenShiny, sp)) changed = true;
    if (changed) {
      dexWrite();
      save();
    }
  }

  let dexClaimTimer = null;
  function scheduleDexClaim() {
    clearTimeout(dexClaimTimer);
    dexClaimTimer = setTimeout(() => claimDex(), 2500);
  }

  async function claimDex() {
    clearTimeout(dexClaimTimer);
    await window.electronAPI.pokeparkSaveNow(state);
    const res = await econ("econ/dex", {});
    if (!res.ok || !res.dex) return;
    setMoney(res);
    const d = res.dex;
    if (econState?.dex) econState.dex.registered = d.registered;
    if (d.species) {
      const names = d.ids.slice(0, 3).map((id) => speciesName(id)).join(", ") + (d.ids.length > 3 ? ` y ${d.ids.length - 3} más` : "");
      showNotification(`¡Nuevo en la Pokédex! ${names}: +${fmtMoney(d.species * (econState?.dex?.species || 300))}.`);
    }
    if (d.shiny) showNotification(`¡Variocolor nuevo en la Pokédex! +${fmtMoney(d.shiny * (econState?.dex?.shiny || 2000))}.`);
    if (d.milestones) showNotification(`¡${d.registered} especies en la Pokédex! Premio: +${fmtMoney(d.milestones * (econState?.dex?.milestone || 5000))}.`);
    if (d.pending) showNotification(`Hoy ya has cobrado el máximo de la Pokédex. Las ${d.pending} que faltan se pagan mañana.`);
  }

  // Generaciones por número de la Pokédex nacional.
  const DEX_GENS = [
    [1, 151], [152, 251], [252, 386], [387, 493], [494, 649], [650, 721], [722, 809], [810, 905], [906, 1025],
  ];
  const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
  let dexGen = 0;
  let dexSel = 1;

  function dexSprite(s, shiny) {
    const fb = s.sprite ? (shiny ? s.sprite.replace("/pokemon/", "/pokemon/shiny/") : s.sprite) : "";
    const src = s.sd ? SPRITE_PNG(s.sd, shiny) : fb;
    return `<img class="dex-spr" src="${src}" alt="" loading="lazy" draggable="false" onerror="this.onerror=null;${fb && s.sd ? `this.src='${fb}'` : "this.style.visibility='hidden'"}">`;
  }

  const dexNo = (id) => String(id).padStart(4, "0").replace(/^0(?=\d{3})/, "");

  function openPokedex() {
    dexSweep(true);
    const r = econState?.dex;

    function cell(s) {
      const cogido = dexSets.caught.has(s.id);
      const visto = cogido || dexSets.seen.has(s.id);
      return `<button type="button" class="pk-dex-mon${visto ? "" : " is-sin-ver"}${s.id === dexSel ? " is-on" : ""}" data-dex="${s.id}" title="${visto ? esc(s.n) : "Sin ver"}">
        ${dexSprite(s, dexSets.caughtShiny.has(s.id))}<small>${dexNo(s.id)}</small>
        ${cogido ? `<i class="pk-cogido">${POKEBALL_IMG}</i>` : ""}${dexSets.seenShiny.has(s.id) ? SHINY_MARK : ""}
      </button>`;
    }

    function detalle(el) {
      const s = species(dexSel);
      if (!s) return;
      const cogido = dexSets.caught.has(s.id);
      const visto = cogido || dexSets.seen.has(s.id);
      const brilla = dexSets.caughtShiny.has(s.id) ? " Variocolor capturado." : dexSets.seenShiny.has(s.id) ? " Variocolor visto." : "";
      el.querySelector(".pk-detalle").innerHTML = `
        <div class="pk-dex-grande${visto ? "" : " is-sin-ver"}">${dexSprite(s, dexSets.caughtShiny.has(s.id))}</div>
        <h2>${visto ? esc(s.n) : "Sin ver"}</h2>
        ${visto ? tiposHtml(s.id) : ""}
        <p class="o-gris">Número ${s.id}. ${cogido ? "Capturado." : visto ? "Visto, sin capturar." : ""}${brilla}</p>
        <p class="o-gris">Cada especie nueva te da ${fmtMoney(r?.species || 300)}, cada ${r?.every || 50} especies ${fmtMoney(r?.milestone || 5000)} y cada variocolor nuevo ${fmtMoney(r?.shiny || 2000)}.</p>`;
    }

    function grid(el) {
      const [a, b] = DEX_GENS[dexGen];
      if (dexSel < a || dexSel > b) dexSel = a;
      const list = [];
      for (let id = a; id <= b; id++) if (species(id)) list.push(species(id));
      const box = el.querySelector(".pk-dex");
      box.innerHTML = list.map(cell).join("");
      box.scrollTop = 0;
      nota(el, `${list.filter((s) => dexSets.caught.has(s.id)).length} de ${list.length} en esta generación. En total, ${dexSets.seen.size} vistos y ${dexSets.caught.size} capturados.`);
      detalle(el);
    }

    pagina({
      id: "pokedex",
      titulo: "Pokédex",
      html: `<div class="pk-dos"><div class="pk-dex"></div><aside class="pk-detalle"></aside></div>`,
      rueda: () => ({
        tipo: "bola",
        paso: 6.2,
        clase: "is-chica",
        items: ROMAN.map((g, i) => ({ id: i, label: `Gen. ${g}` })),
        on: dexGen,
        onPick: (id) => {
          dexGen = Number(id);
          grid(pag.el);
        },
      }),
      didOpen: (el) => {
        grid(el);
        el.addEventListener("click", (e) => {
          const c = e.target.closest("[data-dex]");
          if (!c) return;
          dexSel = Number(c.dataset.dex);
          el.querySelector(".pk-dex-mon.is-on")?.classList.remove("is-on");
          c.classList.add("is-on");
          detalle(el);
        });
      },
    });
  }

  // ---------------- Encargos
  // 3 diarios y 1 semanal, los mismos para todos (los elige el servidor).
  // Capturas, bayas, cepillados, objetos recogidos y evoluciones los cuenta
  // el parque (state.tasks, que se sube con la cuenta); Pokédle, Voltorb y
  // Blackjack los cuenta el servidor.
  function bump(kind) {
    const day = econDay();
    const week = econWeek(day);
    const t = state.tasks && typeof state.tasks === "object" ? state.tasks : {};
    if (t.day !== day) Object.assign(t, { day, d: {} });
    if (t.week !== week) Object.assign(t, { week, w: {} });
    t.d[kind] = (t.d[kind] || 0) + 1;
    t.w[kind] = (t.w[kind] || 0) + 1;
    state.tasks = t;
    renderEcon();
  }

  function taskList() {
    if (!econState?.tasks) return [];
    const t = state.tasks || {};
    return econState.tasks.map((x) => {
      let progress = x.progress;
      if (!x.srv) {
        progress = x.weekly ? (t.week === econState.week ? t.w?.[x.kind] || 0 : 0) : t.day === econState.day ? t.d?.[x.kind] || 0 : 0;
      }
      progress = Math.min(progress, x.target);
      return { ...x, progress, done: progress >= x.target };
    });
  }

  const TASK_SVG = {
    catch: () => POKEBALL_IMG,
    feed: () => itemImg("oran-berry"),
    clean: () => `<img src="${combSrc()}" alt="" draggable="false">`,
    pickup: () => BAG_SVG,
    evolve: () => icon("sparkles"),
    pokedle: () => '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>',
    voltorb: () => `<img src="assets/pokepark/voltorb/icon.png" alt="" draggable="false">`,
    bj: () => GAMES_SVG,
  };

  async function openTasks() {
    let popupEl = null;
    let busy = false;
    // Si ha cambiado el día desde la última vez, se piden los nuevos.
    const pide = refreshEcon().then(() => popupEl && paint());
    if (!econState || econState.day !== econDay()) await pide;

    function row(t) {
      const ic = TASK_SVG[t.kind];
      return `<div class="pk-enc${t.claimed ? " is-off" : ""}">
          <i>${typeof ic === "function" ? ic() : ic || ""}</i>
          <div><b>${esc(t.text)}</b><div class="pk-barra"><i style="width:${Math.round((t.progress / t.target) * 100)}%"></i></div></div>
          <span>${t.progress} de ${t.target}</span>
          <b>${fmtMoney(t.reward)}</b>
          ${t.claimed ? "<span>Cobrado</span>" : t.done ? `<button type="button" class="o-jugar is-media" data-task="${t.key}" ${busy ? "disabled" : ""}>Cobrar</button>` : "<span></span>"}
        </div>`;
    }

    function paint() {
      const body = popupEl?.querySelector(".pk-encargos");
      if (!body) return;
      if (!econState) {
        body.innerHTML = `<p class="o-nada">Necesitas conexión para ver los encargos.</p>`;
        return;
      }
      const list = taskList();
      const since = (Date.now() - econAt) / 1000;
      const dayLeft = Math.max(0, econState.dayEndsIn - since) * 1000;
      const weekLeft = Math.max(0, econState.weekEndsIn - since) * 1000;
      const days = Math.floor(weekLeft / 86400000);
      body.innerHTML = `
        <h2>Hoy<small>Cambian dentro de ${fmtDuration(dayLeft)}</small></h2>
        ${list.filter((t) => !t.weekly).map(row).join("")}
        <h2>Esta semana<small>Quedan ${days >= 1 ? `${days} ${days === 1 ? "día" : "días"}` : fmtDuration(weekLeft)}</small></h2>
        ${list.filter((t) => t.weekly).map(row).join("")}
        <h2>Trabajo<small>Cada Pokémon gana más cuanto más nivel y amistad tiene</small></h2>
        <div class="pk-enc pk-trabajo"></div>`;
      renderWork();
    }

    await pagina({
      id: "tasks",
      titulo: "Encargos",
      html: `<div class="pk-encargos"><p class="o-nada">Cargando…</p></div>`,
      didOpen: (popup) => {
        popupEl = popup;
        paint();
        popup.addEventListener("click", async (e) => {
          const b = e.target.closest("[data-task]");
          if (!b || busy) return;
          busy = true;
          paint();
          await window.electronAPI.pokeparkSaveNow(state);
          const res = await econ("econ/task", { key: b.dataset.task });
          busy = false;
          if (!res.ok) showNotification(res.error, "error");
          else {
            econState.tasks = res.tasks;
            setMoney(res);
            showNotification(`Encargo cumplido: +${fmtMoney(res.amount)}.`);
          }
          renderEcon();
          paint();
        });
      },
      willClose: () => {
        popupEl = null;
      },
    });
  }

  // ------------------------------------------------------------ Minijuegos
  // Pokédle, Voltorb Flip y Blackjack. Se juegan en el servidor (econ/* de la
  // API, a través de minigames.js en main): él guarda la partida, cobra la
  // apuesta y paga el premio en el dinero de la cuenta. Aquí solo se pinta lo
  // que llega y se apunta el saldo nuevo.
  const mg = (action, ...args) =>
    window.electronAPI.minigames(action, ...args).catch(() => ({ ok: false, error: "Algo ha fallado. Prueba otra vez." }));
  const gameBets = { voltorb: 500, bj: 500 };
  const betTouched = { voltorb: false, bj: false }; // la primera ficha sustituye a la apuesta por defecto
  const VOLTORB_MULTS = [1.1, 1.25, 1.5, 1.85, 2.5, 2.6, 3.5, 3.5]; // los de pokepark_econ.php

  // El saldo lo decide el servidor: cada respuesta trae "money" y aquí solo
  // se apunta para enseñarlo (también sin conexión, el último conocido).
  function setMoney(res) {
    if (!res || typeof res.money !== "number") return;
    state.money = res.money;
    save();
    renderMoney();
  }

  const SUIT_SVG = {
    s: '<path d="M12 2C9 6 4 9 4 13.5A4 4 0 0 0 11 16l-1.5 5h5L13 16a4 4 0 0 0 7-2.5C20 9 15 6 12 2Z"/>',
    h: '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11Z"/>',
    d: '<path d="M12 2 20 12 12 22 4 12Z"/>',
    c: '<path d="M12 2.5a4 4 0 0 1 3.6 5.7A4 4 0 1 1 13 15l1.5 6h-5L11 15a4 4 0 1 1-2.6-6.8A4 4 0 0 1 12 2.5Z"/>',
  };
  const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const cardHtml = (c, i = 0, fresh = true) =>
    c
      ? `<span class="pk-carta${fresh ? " is-nueva" : ""}${c.s === "h" || c.s === "d" ? " is-roja" : ""}" style="--i:${i}"><b>${RANKS[c.r]}</b><svg viewBox="0 0 24 24" aria-hidden="true">${SUIT_SVG[c.s]}</svg></span>`
      : `<span class="pk-carta is-dorso${fresh ? " is-nueva" : ""}" style="--i:${i}">${window.Rueda.bolaSvg()}</span>`;

  // La apuesta: el importe se puede escribir o sumar.
  function betPanel(game, label) {
    const max = unlimited() ? Infinity : state.money;
    return `
      <div class="pk-apuesta" data-game="${game}">
        <label><span>Apuesta</span><span class="pk-importe"><input type="number" class="mg-bet-val" min="100" step="100" value="${gameBets[game]}" aria-label="Apuesta">₽</span></label>
        <p>${[100, 500, 1000, 5000].map((n) => `<button type="button" class="o-link" data-bet-add="${n}" ${n > max ? "disabled" : ""}>+${fmtNum(n)}</button>`).join("")}${Number.isFinite(max) && max >= 100 ? `<button type="button" class="o-link" data-bet="${Math.floor(max)}">Todo</button>` : ""}<button type="button" class="o-link" data-bet="100">Borrar</button></p>
        <button type="button" class="o-jugar is-media" data-mg="${game}-start">${label}</button>
      </div>`;
  }

  // Marcas de Voltorb Flip (clic derecho), como las notas del juego
  // original. Solo son una ayuda visual: viven en la interfaz, van por
  // tablero (su firma son las pistas) y sobreviven a cerrar los minijuegos.
  const vfMarks = { key: "", set: new Set() };
  const vfMarksFor = (v) => {
    const key = v?.clues ? JSON.stringify(v.clues) : "";
    if (key !== vfMarks.key) vfMarks.key = key, vfMarks.set.clear();
    return vfMarks.set;
  };

  async function openGames(start = "pokedle") {
    let tab = start;
    let popupEl = null;
    let busy = false;
    let pk = null; // Pokédle de hoy
    let pkIdx = 0;
    const pkImgs = new Map();
    let pkMsg = "";
    let vt = null; // Voltorb Flip
    let vtSeen = new Set(); // casillas ya pintadas destapadas (solo se anima la nueva)
    let bjSeen = { player: [], dealer: [] }; // cartas ya pintadas (solo se reparte la nueva)
    let bjv = null; // Blackjack
    const names = [...new Set(dex.species.filter((s) => s.id <= 1025).map((s) => s.n))].sort((a, b) => a.localeCompare(b, "es"));

    const TABS = [["pokedle", "Pokédle"], ["voltorb", "Voltorb"], ["bj", "Blackjack"]];

    // ---------------- Pokédle
    function pokedleHtml() {
      const tabs = `<div class="o-tabs">${TABS.map(([id, label]) => `<button type="button" class="${id === tab ? "is-on" : ""}" data-tab="${id}">${label}</button>`).join("")}</div>`;
      if (!pk) return `${tabs}<p class="o-nada">Cargando…</p>`;
      if (pk.error) return `${tabs}<p class="o-nada">${esc(pk.error)}</p>`;
      const slot = pk.slots[pkIdx];
      const allDone = pk.slots.every((s) => s.state !== "open");
      const won = pk.slots.filter((s) => s.state === "win").length;
      const left = Math.max(0, pk.nextIn - (Date.now() - pk.at));
      const pistas = slot.hints.length ? ` ${slot.hints.length === 1 ? "Pista" : "Pistas"}: ${slot.hints.map((h) => esc(h.v)).join(", ")}.` : "";
      return `${tabs}
        <h1>${slot.answer ? (slot.state === "win" ? `¡Es ${esc(slot.answer.name)}!` : `Era ${esc(slot.answer.name)}`) : "¿Quién es ese Pokémon?"}</h1>
        <div class="pk-siluetas">${pk.slots
          .map((s, i) => `<button type="button" class="is-${s.state}${i === pkIdx ? " is-on" : ""}" data-pk="${i}" aria-label="Silueta ${i + 1}">${s.state === "win" ? icon("check") : s.state === "fail" ? icon("x") : i + 1}</button>`)
          .join("")}<span>${won} de ${pk.slots.length} acertados</span></div>
        ${
          slot.state === "open"
            ? `<form class="mg-pk-form" autocomplete="off"><div class="o-busca"><input type="search" class="mg-pk-input" list="mgNames" placeholder="Escribe su nombre" spellcheck="false" maxlength="30"></div>
                <div class="o-acc"><button type="submit" class="o-jugar" ${busy ? "disabled" : ""}>Adivinar</button><span>${slot.left === 1 ? "Te queda 1 intento" : `Te quedan ${slot.left} intentos`}.${pistas}</span></div></form>
                ${slot.guesses.length ? `<p class="o-gris">No es ${slot.guesses.map(esc).join(", ")}.</p>` : ""}`
            : `<p class="pk-premio">${slot.state === "win" ? `Has ganado ${fmtMoney(pk.reward)}.` : "Sin premio esta vez."}</p>${
                allDone ? `<p class="o-gris">Mañana hay siluetas nuevas, dentro de ${fmtDuration(left)}.</p>` : `<div class="o-acc"><button type="button" class="o-jugar" data-pk-next>Siguiente silueta</button></div>`
              }`
        }
        ${pkMsg ? `<p class="pk-aviso">${esc(pkMsg)}</p>` : ""}
        <datalist id="mgNames">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>`;
    }

    async function loadPokedle() {
      const res = await mg("pokedleToday");
      if (!res.ok) {
        pk = { error: res.error };
        return paint();
      }
      pk = { ...res, at: Date.now() };
      setMoney(res);
      for (const sl of pk.slots) if (sl.answer) dexSee(sl.answer.id);
      const firstOpen = pk.slots.findIndex((s) => s.state === "open");
      pkIdx = firstOpen >= 0 ? firstOpen : 0;
      paint();
      loadSilhouette(pkIdx);
    }

    async function loadSilhouette(i) {
      if (pkImgs.has(i)) return;
      const res = await mg("pokedleSilhouette", i);
      if (res.ok && res.img) {
        pkImgs.set(i, res.img);
        if (tab === "pokedle" && pkIdx === i) paint();
      }
    }

    async function guess(text) {
      if (busy || !text.trim()) return;
      busy = true;
      pkMsg = "";
      const res = await mg("pokedleGuess", pkIdx, text);
      busy = false;
      if (!res.ok) {
        pkMsg = res.error;
        return paint(true);
      }
      pk.slots[pkIdx] = res.slot;
      if (res.slot.answer) dexSee(res.slot.answer.id);
      setMoney(res);
      if (res.reward) {
        window.Achievements?.track("pokedle");
        refreshEcon();
      }
      paint(res.slot.state === "open");
    }

    // ---------------- Voltorb Flip
    // Tablero como en HeartGold/SoulSilver: gráficos originales (assets/
    // pokepark/voltorb) escalados sin suavizar y las líneas de color que unen
    // cada fila y columna con su pista.
    const VF = "assets/pokepark/voltorb/";
    const vfImg = (name, cls = "") => `<img class="${cls}" src="${VF}${name}.png" alt="" draggable="false">`;
    const vfClue = (cl, cls) => `<span class="pk-pista ${cls}"><b>${cl.sum}</b><em><img src="${VF}icon.png" alt="Voltorb" draggable="false">${cl.vol}</em></span>`;
    const mult = (m) => String(m).replace(".", ",");

    function voltorbRules() {
      return `
        <div class="pk-reglas">
          <div><span>${vfImg("1")}${vfImg("2")}${vfImg("3")}${vfImg("voltorb")}</span><p><b>Voltea casillas.</b> Cada una esconde un 1, un 2, un 3 o un Voltorb. Limpias el tablero cuando no queda ningún 2 ni ningún 3.</p></div>
          <div><span>${vfClue({ sum: 5, vol: 1 }, "is-c0")}</span><p><b>Usa las pistas.</b> Arriba, lo que suma esa fila o columna. Abajo, cuántos Voltorb esconde.</p></div>
          <div><span><span class="pk-casilla">${vfImg("hidden")}<img class="is-marca" src="${VF}icon.png" alt="" draggable="false"></span></span><p><b>Marca con clic derecho</b> donde creas que hay un Voltorb. Una casilla marcada no se voltea.</p></div>
          <p class="o-gris">Una línea con 0 Voltorb es segura. Si la suma y los Voltorb dan 5, ahí solo hay 1 y Voltorb.</p>
          <ol class="pk-niveles">${VOLTORB_MULTS.map((m, i) => `<li class="${i + 1 === vt.level ? "is-on" : ""}"><span>Nivel ${i + 1}</span><b>x${mult(m)}</b></li>`).join("")}</ol>
        </div>`;
    }

    function voltorbHtml() {
      if (!vt) return `<p class="o-nada">Cargando…</p>`;
      let board = "";
      const marks = vfMarksFor(vt);
      if (vt.revealed) {
        const cells = [];
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 5; c++) {
            const i = r * 5 + c;
            const v = vt.revealed[i];
            if (v === null) {
              const marked = marks.has(i);
              cells.push(`<button type="button" class="pk-casilla" data-vf="${i}" ${vt.active && !busy ? "" : "disabled"} aria-label="${marked ? "Marcada como Voltorb" : "Voltear"}">${vfImg("hidden")}${marked ? `<img class="is-marca" src="${VF}icon.png" alt="" draggable="false">` : ""}</button>`);
            } else {
              const fresh = !vtSeen.has(i);
              vtSeen.add(i);
              cells.push(`<span class="pk-casilla${fresh ? " is-nueva" : ""}">${vfImg(v === 0 ? "voltorb" : String(v))}</span>`);
            }
          }
          cells.push(vfClue(vt.clues.rows[r], `is-c${r}`));
        }
        for (let c = 0; c < 5; c++) cells.push(vfClue(vt.clues.cols[c], `is-c${c}`));
        board = `<div class="pk-tablero${vt.active ? "" : " is-fin"}">${cells.join("")}</div>`;
      }
      const lado = vt.active
        ? `<h2>Nivel ${vt.level}</h2>
           <p>Has apostado ${fmtMoney(vt.bet)}. Si limpias el tablero te llevas ${fmtMoney(vt.prize)}.</p>
           <div class="pk-lineas"><div><b>Monedas</b><span>${vt.coins} de ${vt.maxCoins}</span></div><div><b>Si te sale un Voltorb</b><span>Pierdes ${fmtMoney(vt.bet)}</span></div></div>
           <button type="button" class="o-jugar is-media" data-mg="voltorb-retire" ${busy ? "disabled" : ""}>Retirarse${vt.retireNow ? ` con ${fmtMoney(vt.retireNow)}` : ""}</button>
           <p class="o-gris">Clic derecho para marcar un Voltorb.</p>`
        : `<h2>${vt.result === "won" ? "¡Tablero limpio!" : vt.result === "retired" ? "Te retiras" : vt.result ? "¡Voltorb!" : `Nivel ${vt.level}`}</h2>
           <p>${
             vt.result === "won"
               ? `Ganas ${fmtMoney(vt.payout)}. `
               : vt.result === "retired"
                 ? vt.payout ? `Te llevas ${fmtMoney(vt.payout)}. ` : "Sin premio. "
                 : vt.result ? `Pierdes ${fmtMoney(vt.bet)}. ` : ""
           }${vt.result ? `Ahora estás en el nivel ${vt.level}: si` : "Si"} limpias el tablero, ganas ${mult(vt.mult)} veces la apuesta.</p>
           ${betPanel("voltorb", vt.result ? "Otra partida" : "Jugar")}`;
      return `<div class="pk-dos pk-vf">${board || voltorbRules()}<aside class="pk-detalle">${lado}</aside></div>`;
    }

    async function voltorbStart() {
      const bet = Math.floor(Number(gameBets.voltorb));
      if (!(bet >= 100)) return showNotification("La apuesta mínima es de 100 ₽.", "error");
      if (!unlimited() && state.money < bet) return showNotification("No tienes Pokédólares suficientes.", "error");
      busy = true;
      const res = await mg("voltorbStart", bet);
      busy = false;
      if (!res.ok) return showNotification(res.error, "error");
      setMoney(res);
      vt = res;
      vtSeen = new Set();
      paint();
    }

    async function voltorbAct(action, arg) {
      if (busy) return;
      busy = true;
      const res = await mg(action, arg);
      busy = false;
      if (!res.ok) return showNotification(res.error, "error"), paint();
      vt = res;
      setMoney(res);
      if (res.result === "won") {
        window.Achievements?.track("voltorbWins");
        refreshEcon();
      }
      paint();
    }

    // ---------------- Blackjack
    function bjHtml() {
      if (!bjv) return `<p class="o-nada">Cargando…</p>`;
      const has = !!bjv.player;
      // Solo se anima la carta que no estaba (o la del crupier al destaparse).
      const hand = (who, cards) => {
        const prev = bjSeen[who];
        let k = 0;
        const html = cards
          .map((c, i) => {
            const key = c ? `${c.r}${c.s}` : "back";
            const fresh = prev[i] !== key;
            return cardHtml(c, fresh ? k++ : 0, fresh);
          })
          .join("");
        bjSeen[who] = cards.map((c) => (c ? `${c.r}${c.s}` : "back"));
        return html;
      };
      const bet = has ? bjv.bet * (bjv.doubled ? 2 : 1) : 0;
      const lado = bjv.active
        ? `<h2>Tu turno</h2><p>Has apostado ${fmtMoney(bet)}.</p>
           <button type="button" class="o-jugar is-media" data-mg="bj-hit" ${busy ? "disabled" : ""}>Pedir carta</button>
           <button type="button" class="o-link" data-mg="bj-stand" ${busy ? "disabled" : ""}>Plantarse</button>
           <button type="button" class="o-link" data-mg="bj-double" ${bjv.canDouble && !busy && (unlimited() || state.money >= bjv.bet) ? "" : "disabled"} title="Doblas la apuesta y recibes una sola carta más">Doblar</button>`
        : `<h2>${{ blackjack: "¡Blackjack!", win: "¡Ganas!", push: "Empate", lose: "Gana la banca" }[bjv.result] || "Llega a 21 sin pasarte"}</h2>
           <p>${bjv.result === "blackjack" || bjv.result === "win" ? `Te llevas ${fmtMoney(bjv.payout)}.` : bjv.result === "push" ? "Recuperas la apuesta." : bjv.result === "lose" ? `Pierdes ${fmtMoney(bet)}.` : "El blackjack paga 2 a 1. La banca pide con 17 blando y gana los empates a 17."}</p>
           ${betPanel("bj", has ? "Otra mano" : "Repartir")}`;
      return `<div class="pk-dos pk-bj"><div>
          <div class="pk-mano"><span>La banca${has ? `<b>${bjv.dealerTotal}${bjv.active ? "+" : ""}</b>` : ""}</span>${has ? hand("dealer", bjv.dealer) : cardHtml(null, 0, false) + cardHtml(null, 1, false)}</div>
          <div class="pk-mano"><span>Tú${has ? `<b>${bjv.playerTotal}</b>` : ""}</span>${has ? hand("player", bjv.player) : ""}</div>
        </div><aside class="pk-detalle">${lado}</aside></div>`;
    }

    async function bjDeal() {
      const bet = Math.floor(Number(gameBets.bj));
      if (!(bet >= 100)) return showNotification("La apuesta mínima es de 100 ₽.", "error");
      if (!unlimited() && state.money < bet) return showNotification("No tienes Pokédólares suficientes.", "error");
      busy = true;
      const res = await mg("bjDeal", bet);
      busy = false;
      if (!res.ok) return showNotification(res.error, "error");
      bjv = res;
      bjSeen = { player: [], dealer: [] };
      setMoney(res);
      paint();
    }

    async function bjAct(action) {
      if (busy || !bjv?.active) return;
      if (action === "bjDouble" && !unlimited() && state.money < bjv.bet) return showNotification("No tienes Pokédólares suficientes para doblar.", "error");
      busy = true;
      paint();
      const res = await mg(action);
      busy = false;
      if (!res.ok) {
        showNotification(res.error, "error");
        return paint();
      }
      bjv = res;
      setMoney(res);
      if (res.result === "win" || res.result === "blackjack") {
        window.Achievements?.track("bjWins");
        refreshEcon();
      }
      paint();
    }

    // ---------------- Página
    // Voltorb y Blackjack se eligen en la rueda. En el Pokédle la Poké Ball es
    // enorme y la silueta va en su botón.
    function rueda() {
      if (tab !== "pokedle")
        return { tipo: "bola", items: TABS.map(([id, label]) => ({ id, label })), on: tab, onPick: cambia };
      const slot = pk?.slots?.[pkIdx];
      const img = pkImgs.get(pkIdx);
      return {
        tipo: "bola",
        boton: 128,
        cx: 265,
        disco: 450,
        items: [],
        lleno: true,
        centro: img ? `<img class="pk-silueta${slot?.state === "open" ? "" : " is-vista"}" src="${img}" alt="" draggable="false">` : "",
      };
    }
    function cambia(id) {
      tab = id;
      paint();
      if (tab === "pokedle" && pk?.slots) loadSilhouette(pkIdx);
    }

    function paint(keepFocus) {
      const p = popupEl;
      if (!p) return;
      const typed = p.querySelector(".mg-pk-input")?.value || "";
      p.classList.toggle("is-pokedle", tab === "pokedle");
      p.querySelector(".o-cab h1 span").textContent = tab === "voltorb" ? "Voltorb Flip" : TABS.find((t) => t[0] === tab)[1];
      nota(p, tienes());
      p.querySelector(".pk-juego").innerHTML = tab === "pokedle" ? pokedleHtml() : tab === "voltorb" ? voltorbHtml() : bjHtml();
      window.Rueda?.pinta();
      const input = p.querySelector(".mg-pk-input");
      if (input && keepFocus) {
        input.value = typed;
        input.focus();
        input.select();
      }
    }

    await pagina({
      id: "games",
      clase: "pk-juegos",
      titulo: "Minijuegos",
      rueda,
      html: `<div class="pk-juego"></div>`,
      didOpen: async (popup) => {
        popupEl = popup;
        paint();
        popup.addEventListener("click", (e) => {
          const t = e.target.closest("[data-tab]");
          if (t) return cambia(t.dataset.tab);
          const chip = e.target.closest("[data-bet], [data-bet-add]");
          if (chip) {
            const game = chip.closest("[data-game]").dataset.game;
            const max = unlimited() ? Infinity : Math.floor(state.money);
            gameBets[game] = chip.dataset.betAdd
              ? Math.min(max, (betTouched[game] ? gameBets[game] : 0) + Number(chip.dataset.betAdd))
              : Number(chip.dataset.bet);
            gameBets[game] = Math.max(100, gameBets[game]);
            betTouched[game] = true;
            return paint();
          }
          const dot = e.target.closest("[data-pk]");
          if (dot && pk?.slots) {
            pkIdx = Number(dot.dataset.pk);
            pkMsg = "";
            paint();
            return loadSilhouette(pkIdx);
          }
          if (e.target.closest("[data-pk-next]") && pk?.slots) {
            const next = pk.slots.findIndex((s, i) => i > pkIdx && s.state === "open");
            pkIdx = next >= 0 ? next : pk.slots.findIndex((s) => s.state === "open");
            pkMsg = "";
            paint();
            return loadSilhouette(pkIdx);
          }
          const tile = e.target.closest("[data-vf]");
          if (tile) {
            if (vfMarks.set.has(Number(tile.dataset.vf))) return; // marcada: no se voltea
            return voltorbAct("voltorbFlip", Number(tile.dataset.vf));
          }
          const a = e.target.closest("[data-mg]")?.dataset.mg;
          if (a === "voltorb-start") voltorbStart();
          else if (a === "voltorb-retire") voltorbAct("voltorbRetire");
          else if (a === "bj-start") bjDeal();
          else if (a === "bj-hit") bjAct("bjHit");
          else if (a === "bj-stand") bjAct("bjStand");
          else if (a === "bj-double") bjAct("bjDouble");
        });
        popup.addEventListener("contextmenu", (e) => {
          const tile = e.target.closest("[data-vf]");
          if (!tile) return;
          e.preventDefault();
          if (tile.disabled) return;
          const i = Number(tile.dataset.vf);
          const marks = vfMarksFor(vt);
          if (marks.has(i)) marks.delete(i);
          else marks.add(i);
          paint();
        });
        popup.addEventListener("input", (e) => {
          if (!e.target.matches(".mg-bet-val")) return;
          const game = e.target.closest("[data-game]").dataset.game;
          gameBets[game] = Math.max(0, Math.floor(Number(e.target.value) || 0));
        });
        popup.addEventListener("submit", (e) => {
          if (!e.target.matches(".mg-pk-form")) return;
          e.preventDefault();
          guess(popup.querySelector(".mg-pk-input").value);
        });
        // Una partida a medias (p. ej. tras recargar) se retoma.
        const [v, b] = await Promise.all([mg("voltorbState"), mg("bjState")]);
        vt = v.ok ? v : { level: 1, mult: 1.1 };
        bjv = b.ok ? b : {};
        paint();
        loadPokedle();
      },
      willClose: () => {
        popupEl = null;
      },
    });

    // Cerrar con una partida a medias la resuelve: en Voltorb te retiras y en
    // Blackjack te plantas (así no se puede escapar de una mala mano).
    if (vt?.active) {
      const r = await mg("voltorbRetire");
      setMoney(r);
      if (r.ok && r.payout) showNotification(`Te has retirado de Voltorb Flip con ${fmtMoney(r.payout)}.`);
    }
    if (bjv?.active) {
      const r = await mg("bjStand");
      if (r.ok) {
        setMoney(r);
        showNotification(
          r.result === "win" ? `Blackjack: te has plantado y ganas ${fmtMoney(r.payout)}.` : r.result === "push" ? "Blackjack: empate, recuperas la apuesta." : "Blackjack: te has plantado y pierdes la mano."
        );
      }
    }
  }

  // ------------------------------------------------------------ SVG
  // Símbolo de la megaevolución (simplificado).
  const MEGA_SVG =
    '<svg class="pp-mega-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.2 6.4c4.6 1.4 7.2 4.4 7.6 9.6M15.8 6.4c-1.6 1.2-2.5 2.4-3 3.6M8.2 17.6c1.4-1 2.4-2.1 3-3.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/></svg>';
  // Fuerte Afecto: el remolino de agua de Greninja Ash.
  const BOND_SVG =
    '<svg class="pp-mega-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c3.6 4.2 6 7.6 6 10.8a6 6 0 0 1-12 0c0-3.2 2.4-6.6 6-10.8Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 14.2c.5 1.7 1.9 2.8 3.6 2.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  // Género (Marte / Venus), en vez de los símbolos de texto.
  const GAMES_SVG =
    '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><circle cx="16" cy="8" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="8" cy="16" r="1.2" fill="currentColor"/><circle cx="16" cy="16" r="1.2" fill="currentColor"/></svg>';
  const POKEBALL_IMG = `<img src="assets/pokepark/items/poke-ball.png" alt="" draggable="false">`;
  // Maletín (trabajo del equipo), portapapeles (encargos) y Pokédex.
  // Brillos de variocolor de la Pokédex (dos estrellas de cuatro puntas).
  const BAG_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l1 12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M5 13h14"/><path d="M11 13v2h2v-2"/></svg>';

  // ------------------------------------------------------------ Init
  async function init() {
    root = document.getElementById("ppRoot");
    if (!root) return;
    try {
      dex = await window.electronAPI.pokeparkDex();
    } catch (err) {
      console.error("No se pudo cargar la Pokédex", err);
      root.innerHTML = `<p class="sl-hint">No se pudo cargar el PokéPark.</p>`;
      return;
    }
    for (const s of dex.species) {
      byId.set(s.id, s);
      bySlug.set(s.slug, s);
      for (const d of s.evo || []) {
        if (d.item) useItems.add(d.item);
        if (d.held) heldItems.add(d.held);
      }
    }
    // Formas mega: especies "virtuales" con id propio para sprites, tipos y stats.
    megas = (dex.megas || []).map((m, i) => ({ ...m, id: 20000 + i }));
    for (const m of megas) {
      const base = species(m.sp);
      byId.set(m.id, { id: m.id, n: m.n, slug: `${base.slug}-mega${m.id}`, t: m.t, s: m.s, g: base.g, sd: m.sd, a: m.a, w: m.w, sprite: m.sprite, mega: true, base: m.sp });
    }
    megaStones = new Set(megas.filter((m) => m.stone).map((m) => m.stone));
    // Objetos solo de legendarios/formas regionales fuera del reparto.
    useItems = new Set([...useItems].filter((s) => !ITEM_BLOCKLIST.has(s)));
    heldItems = new Set([...heldItems].filter((s) => !ITEM_BLOCKLIST.has(s) && !useItems.has(s)));

    const saved = await window.electronAPI.pokeparkGet().catch(() => null);
    state = normalizeState(saved);
    ready = true;
    shell();
    checkVisitorLeave();
    expireGround();
    if (state.starter && state.party.length) refreshWild();
    dexInit();
    save();
    render();
    syncTrades();
    // El saldo, el trabajo y los encargos los da el servidor; de paso se
    // cobra lo que haya pendiente de la Pokédex.
    refreshEcon().then((r) => r && claimDex());
    setInterval(tick, TICK_MS);
    // Con ofertas propias pendientes se mira cada 5 s, para ver el
    // intercambio casi a la vez que quien lo acepta.
    setInterval(() => state.party.some((m) => m.trade) && syncTrades(), 5000);
    setInterval(updateClock, 30 * 1000);
  }

  let cursorTimer = null;
  document.addEventListener("mousemove", () => {
    const park = root?.querySelector(".pp-park");
    if (!park) return;
    park.classList.remove("hide-cursor");
    clearTimeout(cursorTimer);
    if (document.fullscreenElement === park) cursorTimer = setTimeout(() => park.classList.add("hide-cursor"), 3000);
  });

  window.PokePark = {
    // Atajos de teclado: abrir cada cosa del dock sin el ratón.
    open(what, extra) {
      if (!ready) return;
      const run = {
        shop: openShop,
        games: () => openGames(),
        tasks: openTasks,
        pokedex: openPokedex,
        bag: openBag,
        box: openBox,
        trades: () => openTrades(null, extra),
        work: claimWork,
        fullscreen: () => {
          const park = root.querySelector(".pp-park");
          if (document.fullscreenElement) document.exitFullscreen();
          else park?.requestFullscreen?.().catch(() => {});
        },
      }[what];
      if (run) {
        if (Swal.isVisible() && what !== "work" && what !== "fullscreen") Swal.close();
        setTimeout(run, Swal.isVisible() ? 250 : 0);
      }
    },
    onShow() {
      if (!ready) return;
      if (!rafId) rafId = requestAnimationFrame(frame); // la animación vuelve
      cierra(); // volver a pulsar PokéPark enseña el parque
      if (!selected() && state.party.length) selectedUid = state.party[0].uid;
      render();
      syncTrades();
      if (!econState || Date.now() - econAt > 60 * 1000) refreshEcon();
      if (state.visitor && !state.visitor.seen) setTimeout(announceVisitor, 400);
    },
    // Al irse a otra pantalla se cierra lo que hubiera abierto (una partida
    // a medias se resuelve, como al volver al parque).
    onHide() {
      cierra();
    },
    _spriteError: spriteError,
    // El equipo de otra persona, para su perfil
    equipoHtml: (team) =>
      ready
        ? team
            .filter((m) => species(m.sp))
            .map((m) => `<div>${thumbHtml(m)}<b>${esc(m.nick || speciesName(m.sp))}</b><small>Nivel ${Number(m.lv) || 1}</small></div>`)
            .join("")
        : "",
    snapshot() {
      return ready ? { party: state.party, box: [...boxedMons(), ...(state.box || [])], legends: state.legends || {}, shinyCharm: !!state.shinyCharm } : null;
    },
    // La cuenta ha traído otro parque: se recarga desde disco.
    async reload() {
      if (!ready) return;
      const saved = await window.electronAPI.pokeparkGet().catch(() => undefined);
      if (saved === undefined) return;
      // Sin parque guardado (otra cuenta que aún no tiene): parque nuevo.
      state = normalizeState(saved && Array.isArray(saved.party) ? saved : null);
      dexInit();
      econState = null;
      if (state.starter && state.party.length) refreshWild();
      selectedUid = null;
      for (const a of actors.values()) a.el.remove();
      actors.clear();
      render();
      syncTrades(); // los intercambios también son de la cuenta
      refreshEcon().then((r) => r && claimDex()); // y el dinero
    },
    // Depuración: traer un visitante (id de especie opcional) o que se vaya ya.
    _summon(sp) {
      if (state.visitor) {
        state.visitor.leaves = 0;
        checkVisitorLeave();
      }
      summonVisitor(sp);
    },
    _leave() {
      if (state.visitor) state.visitor.leaves = 0;
      checkVisitorLeave();
    },
    // Depuración / pruebas.
    _state: () => state,
    _openTrades: () => openTrades(),
    _openGames: (tab) => openGames(tab),
    _tick: () => tick(),
    _syncTrades: () => syncTrades(),
    _trades: () => trades,
    _econ: () => econState,
    _refreshEcon: () => refreshEcon(),
    _bump: (kind) => bump(kind),
  };

  init();
})();
