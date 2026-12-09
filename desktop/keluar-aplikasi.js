// Keluar beneran dari aplikasi = wajib login ulang saat dibuka
// lagi (perintah Irwand 9 Des 2026). Sesi web (cookies/local
// storage partisi Electron) dan sesi Kasir Offline dihapus.
// Antrean offline yang belum terkirim dan katalog tersimpan
// TIDAK ikut terhapus: antrean menunggu dan terkirim sesudah
// login lagi. Tutup jendela ke tray bukan keluar, tidak lewat
// sini, sesi tetap supaya antrean cetak jalan di latar.

async function bersihkanSesiSaatKeluar({ mesin, sesiWeb }) {
  const antreanMenunggu = mesin
    ? mesin.data.antrean.filter((t) => t.status === "menunggu").length
    : 0;
  // Sesi offline: berkas sesi + cadangannya dihapus, data
  // (antrean + katalog) tidak disentuh.
  if (mesin) mesin.keluar();
  // Sesi web: cookies, local storage (tempat token Supabase),
  // indexedDB, service worker partisi aplikasi.
  if (sesiWeb) {
    await sesiWeb.clearStorageData();
    if (typeof sesiWeb.clearCache === "function") {
      await sesiWeb.clearCache().catch(() => {});
    }
    if (typeof sesiWeb.clearAuthCache === "function") {
      await sesiWeb.clearAuthCache().catch(() => {});
    }
  }
  return { antreanMenunggu };
}

module.exports = { bersihkanSesiSaatKeluar };
