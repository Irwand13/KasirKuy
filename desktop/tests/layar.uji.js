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

// Perintah Irwand 9 Des 2026 malam: online = aplikasi langsung
// ke mode online di jendela yang sama, tanpa tombol; keluar
// aplikasi = wajib login ulang, tutup ke tray sesi tetap.
test("auto mode online tanpa tombol, tray Mode Online/Offline, keluar hapus sesi", () => {
  const html = baca("layar", "kasir.html");
  assert.match(html, /auto-web\.js/);
  assert.doesNotMatch(html, /Kembali ke Web/);

  const js = baca("layar", "kasir.js");
  assert.match(js, /periksaAutoModeOnline/);
  assert.match(js, /pindahModeOnlineOtomatis/);
  assert.match(js, /tunda-keranjang|keranjang ini kosong/);

  const main = baca("main.js");
  assert.match(main, /label: "Mode Online"/);
  assert.match(main, /label: "Mode Offline"/);
  assert.match(main, /offline:pindah-mode-online-otomatis/);
  assert.match(main, /bersihkanSesiSaatKeluar/);
  assert.match(main, /before-quit/);
});

// Bug Irwand 9 Des 2026 malam: tombol log out tidak bisa.
// Keluar offline tidak boleh bergantung dialog confirm bawaan;
// logout dua mode saling membersihkan sesi, antrean utuh.
test("logout dua mode: tanpa confirm bawaan, sesi saling dibersihkan", () => {
  const js = baca("layar", "kasir.js");
  assert.doesNotMatch(js, /confirm\(/);
  assert.match(js, /Yakin keluar\? Klik lagi/);
  assert.match(js, /api\.keluar\(\)/);

  const main = baca("main.js");
  assert.match(main, /offline:keluar/);
  assert.match(main, /desktop:keluar-sesi/);
  assert.match(main, /clearStorageData/);

  const preload = baca("preload.js");
  assert.match(preload, /keluarSesi/);
});
