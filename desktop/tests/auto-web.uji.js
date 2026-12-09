const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { putuskanAutoWeb } = require("../auto-web");
const { bersihkanSesiSaatKeluar } = require("../keluar-aplikasi");
const { Penyimpanan } = require("../offline/penyimpanan");
const { MesinSinkron } = require("../offline/sinkron");

const dasar = { online: true, sesiAda: true, keranjangIsi: 0 };

test("online + keranjang kosong: pindah mode online otomatis", () => {
  assert.equal(putuskanAutoWeb(dasar).aksi, "pindah");
});

test("online + keranjang berisi: ditunda sampai kosong", () => {
  assert.equal(putuskanAutoWeb({ ...dasar, keranjangIsi: 2 }).aksi, "tunda-keranjang");
  // Begitu keranjang kosong, keputusan berikutnya langsung pindah.
  assert.equal(putuskanAutoWeb({ ...dasar, keranjangIsi: 0 }).aksi, "pindah");
});

test("offline / belum login / data rusak terkunci: tetap di layar offline", () => {
  assert.equal(putuskanAutoWeb({ ...dasar, online: false }).aksi, "diam");
  assert.equal(putuskanAutoWeb({ ...dasar, sesiAda: false }).aksi, "diam");
  assert.equal(putuskanAutoWeb({ ...dasar, terkunciDataRusak: true }).aksi, "diam");
});

test("mode online gagal dimuat: jeda sebelum mencoba lagi, tidak berputar", () => {
  const sekarang = 1_000_000;
  const keputusan = putuskanAutoWeb({
    ...dasar,
    sekarang,
    gagalTerakhirPada: sekarang - 10000,
  });
  assert.equal(keputusan.aksi, "diam");
  assert.equal(keputusan.cobaLagiMs, 50000);
  assert.equal(
    putuskanAutoWeb({ ...dasar, sekarang, gagalTerakhirPada: sekarang - 61000 }).aksi,
    "pindah",
  );
});

test("keluar aplikasi: sesi web bersih, sesi offline permanen, antrean + katalog utuh", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kasirkuy-keluar-"));
  const penyimpanan = new Penyimpanan(folder, null);
  penyimpanan.simpanSesi({
    accessToken: "token",
    refreshToken: "refresh",
    expiresAt: Date.now() + 3600000,
    userId: "u1",
    email: "kasir@elsea.local",
    profil: { name: "ADMIN", role: "owner" },
  });
  const mesin = new MesinSinkron({ penyimpanan, klien: {} });
  mesin.data.katalog = { savedAt: 123, products: [{ id: "p1" }], customers: [] };
  mesin.data.antrean = [
    { clientUuid: "a1", nomorSementara: "OFL-261209-0001", status: "menunggu" },
    { clientUuid: "a2", nomorSementara: "OFL-261209-0002", status: "terkirim" },
  ];
  penyimpanan.simpanData();

  let webDibersihkan = 0;
  const sesiWeb = {
    clearStorageData: async () => { webDibersihkan += 1; },
    clearCache: async () => {},
    clearAuthCache: async () => {},
  };
  const hasil = await bersihkanSesiSaatKeluar({ mesin, sesiWeb });

  assert.equal(webDibersihkan, 1);
  assert.equal(hasil.antreanMenunggu, 1);
  assert.equal(hasil.sesiOfflineTetap, true);
  // Sesi offline TIDAK ikut terhapus keluar aplikasi.
  assert.equal(mesin.sesi.profil.name, "ADMIN");
  assert.equal(fs.existsSync(path.join(folder, "sesi-offline.json")), true);

  // Dibuka lagi: langsung kasiran offline tanpa login, antrean +
  // katalog tetap.
  const penyimpananBaru = new Penyimpanan(folder, null);
  assert.equal(penyimpananBaru.sesi.profil.name, "ADMIN");
  assert.equal(penyimpananBaru.data.antrean.length, 2);
  assert.equal(penyimpananBaru.data.antrean[0].status, "menunggu");
  assert.equal(penyimpananBaru.data.katalog.products.length, 1);

  // Log out eksplisit satu-satunya yang menghapus sesi offline.
  const mesinBaru = new MesinSinkron({ penyimpanan: penyimpananBaru, klien: {} });
  mesinBaru.keluar();
  assert.equal(mesinBaru.sesi, null);
  assert.equal(fs.existsSync(path.join(folder, "sesi-offline.json")), false);
  assert.equal(fs.existsSync(path.join(folder, "sesi-offline.json.bak")), false);
  assert.equal(fs.existsSync(path.join(folder, "sesi-offline.json.tmp")), false);
  assert.equal(new Penyimpanan(folder, null).sesi, null);
});
