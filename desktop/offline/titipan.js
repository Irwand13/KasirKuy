// Pengambil titipan cetak dari HP di proses utama Electron.
// Dipakai selagi layar Kasir Offline tampil, karena pendengar
// antrean di halaman web tidak jalan di layar lokal. Sesi/token
// tetap di proses utama (mesin sinkron), tidak pernah dikirim ke
// renderer. Hanya jalan bila saklar "Perangkat ini laptop toko"
// menyala dan mode cetak jembatan, sama gerbangnya dengan web;
// printer belum siap berarti titipan tidak diklaim dulu supaya
// tidak ditandai gagal.

const logika = require("./logika");

function buatPengambilTitipan({ mesin, klien, cetakRaw, printerSiap, bolehAmbil }) {
  let sibuk = false;

  async function periksaSekali() {
    if (sibuk) return { diambil: false, alasan: "sibuk" };
    if (!bolehAmbil()) return { diambil: false, alasan: "saklar-mati" };
    if (!mesin.sesi) return { diambil: false, alasan: "belum-login" };
    sibuk = true;
    try {
      if (!(await printerSiap()))
        return { diambil: false, alasan: "printer-belum-siap" };
      const token = await mesin.tokenSegar();
      const job = await klien.claimPrintJob(token);
      if (!job || !job.id) return { diambil: false, alasan: "kosong" };
      const kopSudahTercetak =
        mesin.data.kopSudahTercetak === logika.sidikKop(job.settings);
      try {
        const byte = logika.buatByteEscPos(job.settings, job.receipt_data, {
          potong: true,
          kopSudahTercetak,
        });
        await cetakRaw(Buffer.from(byte));
        mesin.data.kopSudahTercetak = logika.sidikKop(job.settings);
        mesin.penyimpanan.simpanData();
        await klien.finishPrintJob(token, job.id, true, null);
        return { diambil: true, invoice: job.invoice_no || null, ok: true };
      } catch (e) {
        mesin.data.kopSudahTercetak = null;
        mesin.penyimpanan.simpanData();
        await klien
          .finishPrintJob(token, job.id, false, e.message)
          .catch(() => {});
        return {
          diambil: true,
          invoice: job.invoice_no || null,
          ok: false,
          error: e.message,
        };
      }
    } catch (e) {
      // Jaringan putus / sesi mati: diam, titipan tetap antre dan
      // dicoba lagi putaran berikutnya. Sesi mati sudah ditandai
      // perlu login ulang oleh tokenSegar.
      return { diambil: false, alasan: e.jenis || "galat", error: e.message };
    } finally {
      sibuk = false;
    }
  }

  return { periksaSekali };
}

module.exports = { buatPengambilTitipan };
