// Keluar beneran dari aplikasi (tray Keluar / restart update):
// sesi mode ONLINE dihapus (aturan lama Irwand 9 Des 2026, dibuka
// lagi mode online wajib login), tetapi sesi Kasir OFFLINE
// DIPERTAHANKAN permanen di perangkat (perintah Irwand 9 Des 2026
// malam: login offline cuma sekali). Buka aplikasi lagi langsung
// bisa kasiran offline dengan identitas terakhir, antrean dan
// katalog utuh. Sesi offline hanya terhapus oleh log out
// eksplisit (tombol Keluar di layar offline / log out mode
// online). Tutup jendela ke tray bukan keluar, tidak lewat sini.

async function bersihkanSesiSaatKeluar({ mesin, sesiWeb }) {
  const antreanMenunggu = mesin
    ? mesin.data.antrean.filter((t) => t.status === "menunggu").length
    : 0;
  // Sesi offline sengaja TIDAK disentuh: berkas sesi (token
  // terenkripsi safeStorage bila tersedia), antrean, dan katalog
  // tetap di perangkat untuk pembukaan berikutnya.
  const sesiOfflineTetap = Boolean(mesin && mesin.sesi);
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
  return { antreanMenunggu, sesiOfflineTetap };
}

module.exports = { bersihkanSesiSaatKeluar };
