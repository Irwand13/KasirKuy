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

// Laporan Irwand 9 Des 2026 23:24 WIB: Ctrl+ tidak bisa zoom,
// Ctrl- bisa; minta animasi keranjang + daftar semua produk di
// mode offline seperti mode online.
test("zoom keyboard kedua mode, animasi keranjang, daftar produk offline", () => {
  const { levelZoomBerikutnya, batasiZoom } = require("../zoom");
  const tekan = (key, code) => ({ type: "keyDown", key, code, control: true });
  assert.equal(levelZoomBerikutnya(0, tekan("=", "Equal")), 0.5);
  assert.equal(levelZoomBerikutnya(0, tekan("+", "Equal")), 0.5);
  assert.equal(levelZoomBerikutnya(0.5, tekan("-", "Minus")), 0);
  assert.equal(levelZoomBerikutnya(1.5, tekan("0", "Digit0")), 0);
  assert.equal(levelZoomBerikutnya(3, tekan("=", "Equal")), 3);
  assert.equal(levelZoomBerikutnya(-3, tekan("-", "Minus")), -3);
  assert.equal(levelZoomBerikutnya(0, { type: "keyDown", key: "=", control: false }), null);
  assert.equal(levelZoomBerikutnya(0, tekan("a", "KeyA")), null);
  assert.equal(batasiZoom(99), 3);

  const main = baca("main.js");
  assert.match(main, /before-input-event/);
  assert.match(main, /setZoomLevel/);
  assert.match(main, /levelZoomBerikutnya/);

  const html = baca("layar", "kasir.html");
  assert.match(html, /id="tombol-daftar"/);
  assert.match(html, /id="panel-daftar-latar"/);
  assert.match(html, /Daftar Produk/);

  const js = baca("layar", "kasir.js");
  assert.match(js, /gambarDaftar/);
  assert.match(js, /di keranjang/);
  assert.match(js, /baris-baru/);
  assert.match(js, /baris-berubah/);
  assert.match(js, /Tanpa kategori/);

  const css = baca("layar", "kasir.css");
  assert.match(css, /@keyframes baris-keranjang-masuk/);
  assert.match(css, /prefers-reduced-motion/);

  const pkg = JSON.parse(baca("package.json"));
  assert.equal(pkg.version, "0.3.12");
  assert.ok(pkg.build.files.includes("zoom.js"));
});

// Tambahan Irwand 9 Des 2026 malam: default login + awal terang.
test("offline: email bawaan akun toko, layar mulai terang, sandi kosong", () => {
  const html = baca("layar", "kasir.html");
  assert.match(html, /id="login-email"[^>]*value="admin@elsea\.com"/);
  assert.doesNotMatch(html, /id="login-sandi"[^>]*value=/);

  const js = baca("layar", "kasir.js");
  assert.match(js, /kasirkuy-email-terakhir/);
  assert.match(js, /keadaan\.sesi\?\.email/);
  assert.match(js, /dataset\.diubah/);

  const css = baca("layar", "kasir.css");
  assert.match(css, /color-scheme: light/);
  assert.doesNotMatch(css, /prefers-color-scheme: dark/);
});
