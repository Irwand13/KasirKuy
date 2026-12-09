// Penyimpanan lokal aplikasi desktop di folder userData Electron:
// katalog, pelanggan, pengaturan kop, antrean transaksi offline,
// urutan nomor sementara, dan sesi login. JSON ditulis atomik
// (berkas sementara + fsync lalu rename) dan generasi sebelumnya
// disimpan sebagai .bak, supaya mati listrik di tengah simpan
// tidak menghapus antrean yang belum terkirim. Berkas utama rusak
// dipulihkan dari .bak dengan peringatan keras di layar; berkas
// rusak disimpan apa adanya untuk diperiksa, tidak dibuang.
// Token sesi dienkripsi safeStorage bila tersedia; codec-nya
// disuntikkan dari proses utama.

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

function normalisasiData(mentah) {
  if (!mentah || typeof mentah !== "object") throw new Error("bukan objek");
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
}

function fsyncBerkas(berkas) {
  const fd = fs.openSync(berkas, "r");
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function fsyncFolder(folder) {
  try {
    const fd = fs.openSync(folder, "r");
    try {
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // Windows tidak selalu mengizinkan fsync folder; berkasnya
    // sendiri sudah di-fsync, itu yang utama.
  }
}

class Penyimpanan {
  constructor(folder, codec) {
    this.folder = folder;
    this.codec = codec || null;
    this.berkasData = path.join(folder, "data-offline.json");
    this.berkasSesi = path.join(folder, "sesi-offline.json");
    // Diisi bila berkas utama rusak: {sumber, pada, berkasRusak}.
    this.pemulihan = null;
    // Dua-duanya rusak: kasiran diblokir sampai owner mengakui,
    // supaya nomor OFL tidak mulai lagi dari nol diam-diam.
    this.dataRusakBelumDiakui = false;
    this.data = this.bacaData();
    this.sesi = this.bacaSesi();
  }

  karantina(berkas) {
    const cap = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\..+$/, "")
      .replace("T", "-");
    const tujuan = berkas.replace(/\.json$/, "") + ".rusak-" + cap + ".json";
    try {
      fs.renameSync(berkas, tujuan);
      return path.basename(tujuan);
    } catch {
      return path.basename(berkas);
    }
  }

  bacaData() {
    let mentahUtama;
    try {
      mentahUtama = fs.readFileSync(this.berkasData, "utf8");
    } catch (e) {
      if (e.code === "ENOENT") {
        // Belum pernah ada data: coba cadangan (mis. utama terhapus),
        // kalau tidak ada juga memang instalasi baru.
        return this.pulihkanDariCadangan(null) || keadaanBawaan();
      }
      throw e;
    }
    try {
      return normalisasiData(JSON.parse(mentahUtama));
    } catch {
      const berkasRusak = this.karantina(this.berkasData);
      const pulih = this.pulihkanDariCadangan(berkasRusak);
      if (pulih) return pulih;
      this.pemulihan = {
        sumber: "gagal",
        pada: null,
        berkasRusak,
      };
      this.dataRusakBelumDiakui = true;
      return keadaanBawaan();
    }
  }

  pulihkanDariCadangan(berkasRusak) {
    const berkasBak = this.berkasData + ".bak";
    let isiBak;
    try {
      isiBak = fs.readFileSync(berkasBak, "utf8");
    } catch {
      return null;
    }
    let data;
    try {
      data = normalisasiData(JSON.parse(isiBak));
    } catch {
      this.karantina(berkasBak);
      return null;
    }
    // Kembalikan cadangan jadi berkas utama tanpa menimpa .bak,
    // supaya generasi baiknya tetap ada dua salinan.
    const sementara = this.berkasData + ".tmp";
    fs.mkdirSync(this.folder, { recursive: true });
    fs.writeFileSync(sementara, isiBak, "utf8");
    fsyncBerkas(sementara);
    fs.renameSync(sementara, this.berkasData);
    fsyncFolder(this.folder);
    let pada = null;
    try {
      pada = fs.statSync(berkasBak).mtime.toISOString();
    } catch {
      // abaikan, peringatannya tetap tampil tanpa jam
    }
    this.pemulihan = { sumber: "cadangan", pada, berkasRusak };
    return data;
  }

  akuiDataRusak() {
    this.dataRusakBelumDiakui = false;
    return this.pemulihan;
  }

  tulisAtomik(berkas, isi) {
    fs.mkdirSync(this.folder, { recursive: true });
    const sementara = berkas + ".tmp";
    fs.writeFileSync(sementara, isi, "utf8");
    fsyncBerkas(sementara);
    // Generasi sebelumnya jadi cadangan sebelum diganti.
    if (fs.existsSync(berkas)) {
      fs.copyFileSync(berkas, berkas + ".bak");
      fsyncBerkas(berkas + ".bak");
    }
    fs.renameSync(sementara, berkas);
    fsyncBerkas(berkas);
    fsyncFolder(this.folder);
  }

  simpanData() {
    this.tulisAtomik(this.berkasData, JSON.stringify(this.data));
  }

  bacaSesiDari(berkas) {
    const mentah = JSON.parse(fs.readFileSync(berkas, "utf8"));
    if (mentah.terenkripsi && this.codec?.buka) {
      return JSON.parse(this.codec.buka(mentah.isi));
    }
    if (mentah.isi && typeof mentah.isi === "object") return mentah.isi;
    return null;
  }

  bacaSesi() {
    try {
      return this.bacaSesiDari(this.berkasSesi);
    } catch {
      try {
        return this.bacaSesiDari(this.berkasSesi + ".bak");
      } catch {
        return null;
      }
    }
  }

  simpanSesi(sesi) {
    this.sesi = sesi;
    if (!sesi) {
      for (const berkas of [this.berkasSesi, this.berkasSesi + ".bak"]) {
        try {
          fs.unlinkSync(berkas);
        } catch {
          // sudah tidak ada, abaikan
        }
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
