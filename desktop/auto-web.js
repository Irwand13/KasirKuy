// Keputusan kembali otomatis ke mode online (web) dari layar
// Kasir Offline. Perintah Irwand 9 Des 2026: saat online aplikasi
// langsung ke mode online, tanpa tombol. Syarat aman: keranjang
// kosong; keranjang berisi ditunda sampai kosong supaya kasiran
// yang sedang disusun tidak hilang. Belum login / data rusak
// terkunci tetap di layar offline (login sekali + konfirmasi
// owner memang harus di sini).

(function (global) {
  "use strict";

  const JEDA_GAGAL_MS = 60000;

  function putuskanAutoWeb({
    online,
    sesiAda,
    keranjangIsi,
    terkunciDataRusak = false,
    sedangPindah = false,
    sekarang = Date.now(),
    gagalTerakhirPada = 0,
    jedaGagalMs = JEDA_GAGAL_MS,
  }) {
    if (!online) return { aksi: "diam", alasan: "offline" };
    if (sedangPindah) return { aksi: "diam", alasan: "sedang-pindah" };
    if (!sesiAda) return { aksi: "diam", alasan: "belum-login" };
    if (terkunciDataRusak) return { aksi: "diam", alasan: "data-rusak" };
    if (keranjangIsi > 0) return { aksi: "tunda-keranjang", alasan: "keranjang-berisi" };
    if (gagalTerakhirPada && sekarang - gagalTerakhirPada < jedaGagalMs) {
      return {
        aksi: "diam",
        alasan: "jeda-gagal",
        cobaLagiMs: jedaGagalMs - (sekarang - gagalTerakhirPada),
      };
    }
    return { aksi: "pindah", alasan: "online-keranjang-kosong" };
  }

  const api = { putuskanAutoWeb, JEDA_GAGAL_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AutoWebOffline = api;
})(typeof window !== "undefined" ? window : globalThis);
