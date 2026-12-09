const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const baca = (...bagian) =>
  fs.readFileSync(path.join(__dirname, "..", ...bagian), "utf8");

// Regresi layar putih polos 21:27 WIB 9 Des 2026: layar offline
// tidak boleh kosong tanpa pesan/tombol bila render gagal.
test("layar offline punya pengaman gagal muat, bukan putih polos", () => {
  const html = baca("layar", "kasir.html");
  assert.match(html, /id="panel-gagal-muat"/);
  assert.match(html, /id="tombol-muat-ulang"/);
  assert.doesNotMatch(html, /tombol-web|tombol-gagal-ke-web|Kembali ke Web/);
  assert.match(html, /__tampilGagalMuat/);
  assert.match(html, /addEventListener\("error"/);

  const js = baca("layar", "kasir.js");
  assert.match(js, /api\.keadaan\(\)\.catch/);
  assert.match(js, /__kasirSiap = true/);
  assert.match(js, /scrollRestoration = "manual"/);

  const main = baca("main.js");
  assert.match(main, /disableHardwareAcceleration/);
  assert.match(main, /render-process-gone/);
  assert.match(main, /webContents\.invalidate\(\)/);
});
