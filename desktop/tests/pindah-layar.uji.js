const test = require("node:test");
const assert = require("node:assert/strict");
const { buatPemindahLayar } = require("../pindah-layar");

function jendelaPalsu(perilaku) {
  const panggilan = [];
  return {
    panggilan,
    webContents: {
      stop: () => panggilan.push("stop"),
      getURL: () => "file:///kasir.html",
    },
    loadURL: (url) => { panggilan.push(["loadURL", url]); return perilaku.web(); },
    loadFile: (berkas, opsi) => { panggilan.push(["loadFile", berkas, opsi]); return perilaku.offline(); },
  };
}
const buat = (jendela, batasMs = 50) => buatPemindahLayar({
  ambilJendela: () => jendela,
  urlWeb: "https://kasirelsea.vercel.app",
  berkasOffline: "/layar/kasir.html",
  batasMs,
});

test("buka web berhasil tetap di web", async () => {
  const j = jendelaPalsu({ web: async () => {}, offline: async () => {} });
  const hasil = await buat(j).bukaWeb();
  assert.deepEqual(hasil, { ok: true, layar: "web" });
});

test("muat web menggantung dihentikan, kembali offline + pesan", async () => {
  const j = jendelaPalsu({
    web: () => new Promise(() => {}),
    offline: async () => {},
  });
  const hasil = await buat(j).bukaWeb();
  assert.equal(hasil.ok, false);
  assert.equal(hasil.layar, "offline");
  assert.ok(j.panggilan.includes("stop"));
  const muatOffline = j.panggilan.find((p) => Array.isArray(p) && p[0] === "loadFile");
  assert.match(muatOffline[2].query.pesan, /Mode online tidak bisa dimuat/);
});

test("muat web gagal langsung kembali offline", async () => {
  const j = jendelaPalsu({
    web: async () => { throw new Error("ERR_INTERNET_DISCONNECTED"); },
    offline: async () => {},
  });
  const hasil = await buat(j).bukaWeb();
  assert.equal(hasil.ok, false);
  assert.equal(hasil.layar, "offline");
});

test("buka kasir offline dari tray", async () => {
  const j = jendelaPalsu({ web: async () => {}, offline: async () => {} });
  const hasil = await buat(j).bukaKasirOffline(false);
  assert.deepEqual(hasil, { ok: true, layar: "offline" });
});
