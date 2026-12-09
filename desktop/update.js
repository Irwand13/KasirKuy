// Update otomatis aplikasi desktop dari GitHub Releases. Cek saat
// mulai dan berkala, unduh di latar, restart hanya atas pilihan
// pemakai supaya tidak mengganggu kasir yang sedang dipakai.

const JEDA_CEK_MS = 4 * 60 * 60 * 1000;

function siapkanUpdateOtomatis({
  app,
  dialog,
  autoUpdater,
  catat = () => {},
  sebelumRestart = () => {},
}) {
  let versiSiap = null;
  let dialogTampilUntuk = null;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = {
    info: (pesan) => catat(`[update] ${pesan}`),
    warn: (pesan) => catat(`[update] ${pesan}`),
    error: (pesan) => catat(`[update] ${pesan}`),
    debug: () => {},
  };

  async function tawarkanRestart(info) {
    if (dialogTampilUntuk === info.version) return;
    dialogTampilUntuk = info.version;
    const hasil = await dialog.showMessageBox({
      type: "info",
      title: "Update KasirKuy siap",
      message: `Versi baru ${info.version} sudah terunduh.`,
      detail:
        "Restart sekarang untuk memasangnya, atau pilih Nanti dan " +
        "update terpasang saat aplikasi dikeluarkan. Kasir tidak " +
        "terganggu selama belum restart.",
      buttons: ["Restart sekarang", "Nanti"],
      defaultId: 1,
      cancelId: 1,
    });
    if (hasil.response === 0) {
      sebelumRestart();
      autoUpdater.quitAndInstall();
    }
  }

  autoUpdater.on("update-downloaded", (info) => {
    versiSiap = info.version;
    tawarkanRestart(info).catch((err) =>
      catat(`[update] dialog gagal: ${err.message}`),
    );
  });
  autoUpdater.on("error", (err) => {
    // Offline dan sejenisnya: diam saja, dicoba lagi putaran berikut.
    catat(`[update] gagal: ${err?.message || err}`);
  });

  async function periksa(manual = false) {
    if (!app.isPackaged) {
      if (manual) {
        await dialog.showMessageBox({
          type: "info",
          title: "Periksa update",
          message: "Mode pengembangan, update otomatis tidak jalan.",
          detail: `Versi aplikasi ${app.getVersion()}.`,
          buttons: ["Tutup"],
        });
      }
      return { status: "pengembangan" };
    }
    if (versiSiap) {
      if (manual) await tawarkanRestart({ version: versiSiap });
      return { status: "siap", versi: versiSiap };
    }
    try {
      const hasil = await autoUpdater.checkForUpdates();
      const versiBaru = hasil?.updateInfo?.version;
      if (manual && (!versiBaru || versiBaru === app.getVersion())) {
        await dialog.showMessageBox({
          type: "info",
          title: "Periksa update",
          message: "KasirKuy sudah versi terbaru.",
          detail: `Versi aplikasi ${app.getVersion()}.`,
          buttons: ["Tutup"],
        });
      }
      return { status: "diperiksa", versi: versiBaru || null };
    } catch (err) {
      catat(`[update] periksa gagal: ${err?.message || err}`);
      if (manual) {
        await dialog.showMessageBox({
          type: "warning",
          title: "Periksa update",
          message: "Tidak bisa memeriksa update sekarang.",
          detail:
            "Periksa koneksi internet, lalu coba lagi. " +
            `Versi aplikasi ${app.getVersion()} tetap bisa dipakai.`,
          buttons: ["Tutup"],
        });
      }
      return { status: "gagal" };
    }
  }

  // Cek pertama agak belakangan supaya kasir siap dulu, lalu berkala.
  const awal = setTimeout(() => periksa(false), 30000);
  const berkala = setInterval(() => periksa(false), JEDA_CEK_MS);
  awal.unref?.();
  berkala.unref?.();

  return { periksa };
}

module.exports = { siapkanUpdateOtomatis, JEDA_CEK_MS };
