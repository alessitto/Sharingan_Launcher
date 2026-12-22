const test = require("node:test");
const assert = require("node:assert");
const { createServidor, leer } = require("../../servidor");

const VIEJA = "https://alejandrodev.es/sharingan_api/index.php";
const NUEVA = "https://sharingan.neova.es/sharingan_api/index.php";
const ANTES = Date.parse("2026-12-23T12:00:00+01:00");
const DESPUES = Date.parse("2026-12-29T12:00:00+01:00");

function monta({ json, settings = {}, hora = ANTES }) {
  const m = { json, hora, settings, cambios: [], guardados: 0 };
  m.s = createServidor({
    settings,
    saveSettings: () => m.guardados++,
    ahora: () => m.hora,
    fetch: async () => {
      if (m.json === undefined) throw new Error("sin red");
      return { ok: true, json: async () => m.json };
    },
    alCambiar: (e, primera) => m.cambios.push([e.api, primera]),
  });
  return m;
}

test("solo acepta https en nuestros dominios", () => {
  assert.equal(leer({ api: VIEJA }).api, VIEJA);
  assert.equal(leer({ api: NUEVA }).api, NUEVA);
  for (const api of ["https://malo.es/x", "http://neova.es/x", "https://neova.es.malo.es/x", "https://falsaneova.es/x", "https://u:p@neova.es/x", "https://neova.es:8443/x", 3, "", undefined])
    assert.equal(leer({ api }), null, String(api));
  assert.deepEqual(leer({ api: null }), { api: null, web: null });
  assert.equal(leer({}), null);
});

test("sin GitHub usa el de siempre y, desde el 28, ninguno", async () => {
  const m = monta({});
  await m.s.mirar();
  assert.equal(await m.s.api(), VIEJA);
  m.hora = DESPUES;
  assert.equal(await m.s.api(), null);
});

test("lo guardado de alejandrodev.es no vale tras caducar; lo de neova.es sí", async () => {
  assert.equal(await monta({ settings: { servidor: { api: VIEJA } }, hora: DESPUES }).s.api(), null);
  assert.equal(await monta({ settings: { servidor: { api: NUEVA } }, hora: DESPUES }).s.api(), NUEVA);
});

test("«hasta» lo apaga aunque la app siga abierta", async () => {
  const m = monta({ json: { api: VIEJA, hasta: "2026-12-28T00:00:00+01:00" } });
  await m.s.mirar();
  assert.equal(await m.s.api(), VIEJA);
  m.hora = DESPUES;
  assert.equal(await m.s.api(), null);
});

test("de apagado a neova.es: avisa una vez y lo guarda", async () => {
  const m = monta({ json: { api: null }, hora: DESPUES });
  await m.s.mirar();
  assert.equal(await m.s.api(), null);
  m.json = { api: NUEVA, web: "https://sharingan.neova.es/" };
  await m.s.mirar();
  await m.s.mirar();
  assert.equal(await m.s.api(), NUEVA);
  assert.deepEqual(m.cambios, [[NUEVA, false]]);
  assert.equal(m.settings.servidor.api, NUEVA);
});

test("quien pide la dirección espera a la primera respuesta", async () => {
  const m = monta({ json: { api: NUEVA }, hora: DESPUES });
  m.s.start();
  assert.equal(await m.s.api(), NUEVA);
});

test("un archivo con otro dominio no cambia nada", async () => {
  const m = monta({ json: { api: "https://malo.es/x" } });
  await m.s.mirar();
  assert.equal(await m.s.api(), VIEJA);
});
