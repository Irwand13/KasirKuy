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

class GalatSimpan extends Error {
  constructor(pesan, sebab) {
    super(pesan);
    this.jenis = "simpan";
    this.code = sebab?.code || null;
  }
}

// fsync lewat fd baca-saja ("r") DITOLAK Windows (EPERM): itulah
// yang membuat .tmp tertinggal dan rename tidak pernah jalan di
// laptop toko, login pun terbaca gagal. Buka r+ dan fsync bersifat
// usaha terbaik: gagal fsync tidak boleh menggagalkan simpan.
function fsyncBerkas(berkas) {
  let fd;
  try {
    fd = fs.openSync(berkas, "r+");
    fs.fsyncSync(fd);
  } catch {
    // abaikan, isi berkas sudah tertulis
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function tulisDanFsync(berkas, isi) {
  const fd = fs.openSync(berkas, "w");
  try {
    fs.writeSync(fd, isi, null, "utf8");
    try { fs.fsyncSync(fd); } catch { /* Windows: abaikan */ }
  } finally {
    fs.closeSync(fd);
  }
}

// Ganti berkas utama dengan .tmp. rename di Windows bisa gagal
// EPERM/EBUSY bila berkas tujuan sedang dibuka/antivirus; coba
// ulang sebentar, lalu fallback salin+hapus yang tetap aman
// karena .bak generasi sebelumnya sudah tersimpan.
function gantiBerkas(sementara, berkas) {
  let galatTerakhir;
  for (let coba = 0; coba < 5; coba++) {
    try {
      fs.renameSync(sementara, berkas);
      return;
    } catch (e) {
      galatTerakhir = e;
      if (!["EPERM", "EACCES", "EBUSY", "EXDEV"].includes(e.code)) break;
      const tunggu = Date.now() + 50 * (coba + 1);
      while (Date.now() < tunggu) { /* jeda singkat sinkron */ }
    }
  }
  try {
    fs.copyFileSync(sementara, berkas);
    fsyncBerkas(berkas);
    fs.unlinkSync(sementara);
  } catch {
    throw galatTerakhir;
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
        // .tmp tertinggal dari simpan yang gagal rename (bug
        // Windows lama): isinya utuh, adopsi jadi berkas utama.
        try {
          const isiTmp = fs.readFileSync(this.berkasData + ".tmp", "utf8");
          const data = normalisasiData(JSON.parse(isiTmp));
          gantiBerkas(this.berkasData + ".tmp", this.berkasData);
          return data;
        } catch { /* lanjut ke cadangan */ }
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
    tulisDanFsync(sementara, isiBak);
    gantiBerkas(sementara, this.berkasData);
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
    try {
      fs.mkdirSync(this.folder, { recursive: true });
      const sementara = berkas + ".tmp";
      tulisDanFsync(sementara, isi);
      // Generasi sebelumnya jadi cadangan sebelum diganti.
      if (fs.existsSync(berkas)) {
        fs.copyFileSync(berkas, berkas + ".bak");
        fsyncBerkas(berkas + ".bak");
      }
      gantiBerkas(sementara, berkas);
      fsyncBerkas(berkas);
      fsyncFolder(this.folder);
    } catch (e) {
      throw new GalatSimpan(
        "Gagal menyimpan data di perangkat ini (" +
          (e.code || e.message) +
          "). Periksa ruang disk dan izin folder aplikasi, lalu coba lagi.",
        e,
      );
    }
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
    for (const berkas of [this.berkasSesi, this.berkasSesi + ".tmp", this.berkasSesi + ".bak"]) {
      try {
        const sesi = this.bacaSesiDari(berkas);
        if (sesi) {
          if (berkas.endsWith(".tmp")) {
            try { gantiBerkas(berkas, this.berkasSesi); } catch { /* tetap dipakai */ }
          }
          return sesi;
        }
      } catch { /* coba berkas berikutnya */ }
    }
    return null;
  }

  simpanSesi(sesi) {
    this.sesi = sesi;
    if (!sesi) {
      for (const berkas of [this.berkasSesi, this.berkasSesi + ".bak", this.berkasSesi + ".tmp"]) {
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

module.exports = { Penyimpanan, keadaanBawaan, GalatSimpan };
