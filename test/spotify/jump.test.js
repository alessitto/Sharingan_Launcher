// Ir a una canción desde la cola, contra un Spotify de mentira que, como el de
// verdad, tarda un momento en enseñar en la cola lo que se le añade.
const test = require("node:test");
const assert = require("node:assert");
const { createSpotify } = require("../../spotify.js");

const uri = (x) => `spotify:track:${x}`;

function monta({ mano = [], lista = [], retraso = 600, nuncaSale = false }) {
  const s = { suena: "S", mano: [...mano], lista: [...lista], puestas: [] };
  let visto = [...s.mano, ...s.lista];
  const pista = (x) => ({ uri: uri(x), name: x, type: "track" });
  global.fetch = async (url, { method }) => {
    const u = new URL(url);
    const ruta = u.pathname.replace("/v1", "");
    const ok = (j) => new Response(j ? JSON.stringify(j) : null, { status: j ? 200 : 204 });
    if (ruta === "/me/player/queue" && method === "GET") return ok({ currently_playing: pista(s.suena), queue: visto.map(pista) });
    if (ruta === "/me/player/queue") {
      s.mano.push(u.searchParams.get("uri").split(":")[2]);
      if (!nuncaSale) setTimeout(() => (visto = [...s.mano, ...s.lista]), retraso);
      return ok();
    }
    if (ruta === "/me/player/next") {
      s.suena = s.mano.length ? s.mano.shift() : s.lista.shift();
      s.puestas.push(s.suena);
      visto = [...s.mano, ...s.lista];
      return ok();
    }
    throw new Error(`${method} ${ruta}`);
  };
  const id = "a".repeat(32);
  const auth = { clientId: id, access: "x", refresh: "r", expiresAt: Date.now() + 3600e3, scope: "" };
  const { ipc } = createSpotify({
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from(t), decryptString: (b) => b.toString() },
    settings: { spotifyClientId: id, spotifyAuth: Buffer.from(JSON.stringify(auth)).toString("base64") },
    saveSettings() {},
    shell: {},
    ownerClientId: async () => null,
  });
  return { s, ipc };
}

test("una ya escuchada suena del tirón y la cola sigue igual", async () => {
  const { s, ipc } = monta({ lista: ["A", "B", "C"] });
  assert.deepEqual(await ipc.jump(uri("V"), true), { ok: true });
  assert.equal(s.suena, "V");
  assert.deepEqual([...s.mano, ...s.lista], ["A", "B", "C"]);
});

test("lo añadido a mano que iba delante no se pierde", async () => {
  const { s, ipc } = monta({ mano: ["M", "N"], lista: ["A", "B"] });
  assert.equal((await ipc.jump(uri("V"), true)).ok, true);
  assert.equal(s.suena, "V");
  assert.deepEqual([...s.mano, ...s.lista], ["M", "N", "A", "B"]);
});

test("si además estaba más adelante, no se salta hasta allí", async () => {
  const { s, ipc } = monta({ lista: ["A", "V", "B"] });
  assert.equal((await ipc.jump(uri("V"), true)).ok, true);
  assert.deepEqual(s.puestas, ["V"]);
  assert.deepEqual([...s.mano, ...s.lista], ["A", "V", "B"]);
});

test("si Spotify no la enseña nunca, se pone igual y sin quejarse", async () => {
  const { s, ipc } = monta({ lista: ["A"], nuncaSale: true });
  assert.deepEqual(await ipc.jump(uri("V"), true), { ok: true });
  assert.equal(s.suena, "V");
});

test("una de las que vienen: se pasa hasta ella", async () => {
  const { s, ipc } = monta({ lista: ["A", "B", "C"] });
  assert.equal((await ipc.jump(uri("B"), false)).ok, true);
  assert.equal(s.suena, "B");
  assert.deepEqual(s.lista, ["C"]);
});
