// Penyimpanan lokal aplikasi desktop di folder userData Electron:
// katalog, pelanggan, pengaturan kop, antrean transaksi offline,
// urutan nomor sementara, dan sesi login. JSON ditulis atomik
// (berkas sementara lalu rename) supaya mati listrik di tengah
// simpan tidak merusak data. Token sesi dienkripsi safeStorage
// bila tersedia; codec-nya disuntikkan dari proses utama.

const fs = require("node:fs");
const path = require("node:path");
const { PENGATURAN_BAWAAN } = require("./logika");

function keadaanBawaan() {
  return {
    katalog: { savedAt: 0, products: [], customers: [] },
    pengaturan: { ...PENGATURAN_BAWAAN },
    antrean: [],
    urutanOfl: {},
  };
}

class Penyimpanan {
  constructor(folder, codec) {
    this.folder = folder;
    this.codec = codec || null;
    this.berkasData = path.join(folder, "data-offline.json");
    this.berkasSesi = path.join(folder, "sesi-offline.json");
    this.data = this.bacaData();
    this.sesi = this.bacaSesi();
  }

  bacaData() {
    try {
      const mentah = JSON.parse(fs.readFileSync(this.berkasData, "utf8"));
      const bawaan = keadaanBawaan();
      return {
        katalog: {
          savedAt: Number(mentah.katalog?.savedAt) || 0,
          products: Array.isArray(mentah.katalog?.products)
            ? mentah.katalog.products
            : [],
          customers: Array.isArray(mentah.katalog?.customers)
            ? mentah.katalog.customers
            : [],
        },
        pengaturan: { ...bawaan.pengaturan, ...(mentah.pengaturan || {}) },
        antrean: Array.isArray(mentah.antrean) ? mentah.antrean : [],
        urutanOfl:
          mentah.urutanOfl && typeof mentah.urutanOfl === "object"
            ? mentah.urutanOfl
            : {},
      };
    } catch {
      return keadaanBawaan();
    }
  }

  tulisAtomik(berkas, isi) {
    fs.mkdirSync(this.folder, { recursive: true });
    const sementara = berkas + ".tmp";
    fs.writeFileSync(sementara, isi, "utf8");
    fs.renameSync(sementara, berkas);
  }

  simpanData() {
    this.tulisAtomik(this.berkasData, JSON.stringify(this.data));
  }

  bacaSesi() {
    try {
      const mentah = JSON.parse(fs.readFileSync(this.berkasSesi, "utf8"));
      if (mentah.terenkripsi && this.codec?.buka) {
        return JSON.parse(this.codec.buka(mentah.isi));
      }
      if (mentah.isi && typeof mentah.isi === "object") return mentah.isi;
      return null;
    } catch {
      return null;
    }
  }

  simpanSesi(sesi) {
    this.sesi = sesi;
    if (!sesi) {
      try {
        fs.unlinkSync(this.berkasSesi);
      } catch {
        // sudah tidak ada, abaikan
      }
      return;
    }
    if (this.codec?.kunci) {
      this.tulisAtomik(
        this.berkasSesi,
        JSON.stringify({ terenkripsi: true, isi: this.codec.kunci(JSON.stringify(sesi)) }),
      );
    } else {
      this.tulisAtomik(
        this.berkasSesi,
        JSON.stringify({ terenkripsi: false, isi: sesi }),
      );
    }
  }
}

module.exports = { Penyimpanan, keadaanBawaan };
