// Perpindahan layar web <-> Kasir Offline dengan batas waktu.
// loadURL tanpa batas bisa menggantung lama saat jaringan setengah
// mati: halaman lama berhenti merespons klik dan aplikasi terasa
// macet. Di sini muat web yang gagal/terlalu lama dihentikan lalu
// kembali ke layar offline dengan pesan, jendela selalu bisa diklik.

function buatPemindahLayar({
  ambilJendela,
  urlWeb,
  berkasOffline,
  batasMs = 15000,
  tampilkan = () => {},
  catat = () => {},
  saatGagalOffline = () => {},
}) {
  let nomorPindah = 0;

  function denganBatas(janji, label) {
    return Promise.race([
      janji,
      new Promise((_, tolak) =>
        setTimeout(
          () => tolak(new Error(`${label} melewati batas ${batasMs / 1000} detik`)),
          batasMs,
        ),
      ),
    ]);
  }

  async function muatOffline(jendela, nomor, query) {
    await denganBatas(
      jendela.loadFile(berkasOffline, query ? { query } : undefined),
      "Layar Kasir Offline",
    );
    if (nomor !== nomorPindah) return { ok: false, digantikan: true };
    tampilkan();
    return { ok: true, layar: "offline" };
  }

  async function bukaKasirOffline(otomatis = false) {
    const jendela = ambilJendela();
    if (!jendela) return { ok: false };
    const nomor = ++nomorPindah;
    tampilkan();
    try {
      return await muatOffline(
        jendela,
        nomor,
        otomatis ? { otomatis: "1" } : undefined,
      );
    } catch (err) {
      catat(`Layar Kasir Offline gagal dimuat: ${err.message}`);
      tampilkan();
      saatGagalOffline(err);
      return { ok: false, layar: "offline", error: err };
    }
  }

  async function bukaWeb() {
    const jendela = ambilJendela();
    if (!jendela) return { ok: false };
    const nomor = ++nomorPindah;
    tampilkan();
    try {
      await denganBatas(jendela.loadURL(urlWeb), "Web KasirKuy");
      if (nomor !== nomorPindah) return { ok: false, digantikan: true };
      tampilkan();
      return { ok: true, layar: "web" };
    } catch (err) {
      if (nomor !== nomorPindah) return { ok: false, digantikan: true };
      catat(`Web gagal dimuat, kembali ke Kasir Offline: ${err.message}`);
      // Hentikan navigasi yang menggantung supaya halaman lama
      // tidak membeku, lalu tampilkan layar offline + pesan.
      try {
        jendela.webContents.stop();
      } catch {
        // jendela sudah tertutup, abaikan
      }
      try {
        const hasil = await muatOffline(jendela, nomor, {
          otomatis: "1",
          pesan:
            "Mode online tidak bisa dimuat (internet belum pulih). Tetap kasiran di sini; aplikasi mencoba lagi otomatis, atau pindah lewat menu tray.",
        });
        return { ...hasil, ok: false, layar: "offline", error: err };
      } catch (errOffline) {
        tampilkan();
        saatGagalOffline(errOffline);
        return { ok: false, layar: "offline", error: errOffline };
      }
    }
  }

  return { bukaWeb, bukaKasirOffline };
}

module.exports = { buatPemindahLayar };
