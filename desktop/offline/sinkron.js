// Mesin sinkron mode offline: login, segarkan katalog, buat
// transaksi lokal, dan kirim antrean berurutan begitu internet
// balik. Transaksi yang ditolak server (mis. stok kurang) tidak
// hilang dan tidak dicoba ulang membabi buta: statusnya "gagal"
// menunggu keputusan owner (coba lagi / buang).

const crypto = require("node:crypto");
const logika = require("./logika");

class MesinSinkron {
  constructor({ penyimpanan, klien, sekarang, buatUuid }) {
    this.penyimpanan = penyimpanan;
    this.klien = klien;
    this.sekarang = sekarang || (() => new Date());
    this.buatUuid = buatUuid || (() => crypto.randomUUID());
    this.sedangKirim = false;
    this.sedangSegarkan = false;
    this.terakhirGalat = null;
    // Sesi mati saat sinkron: antrean berhenti dalam keadaan
    // menunggu dan layar minta login ulang, bukan gagal satu-satu.
    this.perluLoginUlang = false;
    // Server sibuk/jaringan putus: kapan percobaan berikut dan
    // alasannya, supaya antrean tidak macet tanpa kabar.
    this.cobaLagiPada = null;
    this.alasanTunda = null;
    this.perbaikiAntreanLama();
  }

  // Nota antrean lama (sebelum penanda idempotency ada, atau
  // penandanya rusak) diberi clientUuid sekali di sini lalu
  // disimpan, supaya setiap kirim ulang memakai penanda yang sama
  // dan server mengenali nota yang sama (migrasi 0011). Nota yang
  // sudah terkirim tidak diubah: penandanya sudah tercatat server.
  perbaikiAntreanLama() {
    const polaUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let berubah = false;
    for (const tx of this.data.antrean) {
      if (tx.status === "terkirim") continue;
      if (!tx.clientUuid || !polaUuid.test(tx.clientUuid)) {
        tx.clientUuid = this.buatUuid();
        berubah = true;
      }
    }
    if (berubah) {
      try {
        this.penyimpanan.simpanData();
      } catch (e) {
        // Penanda tetap dipakai sesi ini; simpan berikutnya
        // (buat transaksi/kirim antrean) mencoba lagi.
        this.terakhirGalat = e.message;
      }
    }
  }

  // Simpan yang tidak melempar: kegagalan simpan sesudah server
  // mencatat transaksi tidak boleh terbaca sebagai transaksi
  // gagal, dan kirim ulang aman karena clientUuid sama.
  simpanAman() {
    try {
      this.penyimpanan.simpanData();
      return true;
    } catch (e) {
      this.terakhirGalat = e.message;
      return false;
    }
  }

  get data() {
    return this.penyimpanan.data;
  }

  get sesi() {
    return this.penyimpanan.sesi;
  }

  keadaan() {
    return {
      sesi: this.sesi
        ? {
            email: this.sesi.email,
            nama: this.sesi.profil?.name || this.sesi.email,
            role: this.sesi.profil?.role || null,
          }
        : null,
      katalog: this.data.katalog,
      pengaturan: this.data.pengaturan,
      antrean: this.data.antrean,
      terakhirGalat: this.terakhirGalat,
      perluLoginUlang:
        this.perluLoginUlang ||
        (!this.sesi &&
          this.data.antrean.some((t) => t.status === "menunggu")),
      cobaLagiPada: this.cobaLagiPada,
      alasanTunda: this.alasanTunda,
      pemulihan: this.penyimpanan.pemulihan || null,
    };
  }

  async login(email, password) {
    const sesi = await this.klien.login(email, password);
    const profil = await this.klien.profil(sesi.accessToken, sesi.userId);
    if (!profil)
      throw new Error(
        "Akun ini belum punya profil KasirKuy. Minta owner membuatkannya dulu.",
      );
    sesi.profil = profil;
    try {
      this.penyimpanan.simpanSesi(sesi);
    } catch (e) {
      // Login ke server berhasil; yang gagal menyimpan sesi di
      // perangkat. Jangan terbaca sebagai tidak tersambung.
      const galat = new Error(
        "Login berhasil, tapi sesi gagal disimpan di perangkat ini. " + e.message,
      );
      galat.jenis = "simpan";
      throw galat;
    }
    this.terakhirGalat = null;
    this.perluLoginUlang = false;
    this.cobaLagiPada = null;
    this.alasanTunda = null;
    await this.segarkanKatalog().catch(() => {});
    return this.keadaan();
  }

  keluar() {
    // Log out EKSPLISIT satu-satunya yang menghapus sesi offline
    // permanen; antrean yang belum terkirim tetap tersimpan dan
    // terkirim sesudah login lagi. Keluar aplikasi dari tray
    // tidak lewat sini.
    this.penyimpanan.simpanSesi(null);
    return this.keadaan();
  }

  // Token segar untuk panggilan server. Gagal jaringan saat refresh
  // tidak menghapus sesi: kasiran offline tetap boleh jalan dengan
  // sesi terakhir, kirim antrean menunggu internet balik.
  async tokenSegar() {
    const sesi = this.sesi;
    if (!sesi) throw new Error("Belum login.");
    if (sesi.expiresAt - Date.now() > 60000) return sesi.accessToken;
    try {
      const baru = await this.klien.segarkanToken(sesi.refreshToken);
      baru.profil = sesi.profil;
      baru.email = baru.email || sesi.email;
      baru.userId = baru.userId || sesi.userId;
      this.penyimpanan.simpanSesi(baru);
      return baru.accessToken;
    } catch (e) {
      if (e.jenis === "sementara" || e.jaringan) throw e;
      // Refresh token ditolak server (401/403): token memang sudah
      // mati, TAPI sesi/identitas terakhir TIDAK dihapus (login
      // offline cuma sekali): kasiran offline tetap jalan dengan
      // identitas terakhir, antrean menunggu. Panel login muncul
      // lagi hanya untuk login ulang saat online supaya antrean
      // terkirim; bukan syarat kasiran.
      this.perluLoginUlang = true;
      const galat = new Error(
        "Sesi login sudah berakhir. Kasiran offline tetap jalan dengan identitas terakhir; login lagi saat internet ada supaya antrean terkirim.",
      );
      galat.jenis = "sesi";
      throw galat;
    }
  }

  // Stok tersedia katalog = fisik server - tertahan pending -
  // qty transaksi antrean lokal yang belum tercatat di server
  // (menunggu/gagal). Tanpa ini stok yang sudah terjual offline
  // muncul lagi sesudah katalog disegarkan.
  terapkanAntreanKeKatalog() {
    const belumTercatat = {};
    for (const tx of this.data.antrean) {
      if (tx.status === "terkirim") continue;
      for (const item of tx.items) {
        belumTercatat[item.productId] =
          (belumTercatat[item.productId] || 0) + item.qty;
      }
    }
    for (const p of this.data.katalog.products) {
      p.stock_tersedia = Math.max(
        0,
        p.stock_good - (p.stock_held || 0) - (belumTercatat[p.id] || 0),
      );
    }
  }

  async segarkanKatalog() {
    if (this.sedangSegarkan) return this.keadaan();
    this.sedangSegarkan = true;
    try {
      const token = await this.tokenSegar();
      const hasil = await this.klien.katalog(token);
      this.data.katalog = {
        savedAt: this.sekarang().getTime(),
        products: hasil.products,
        customers: hasil.customers,
      };
      const mentah = hasil.pengaturanMentah || {};
      const p = this.data.pengaturan;
      for (const kunci of [
        "store_name",
        "store_address",
        "store_phone",
        "receipt_header_1",
        "receipt_header_2",
        "receipt_font_header",
        "receipt_font_items",
        "receipt_font_total",
        "receipt_footer_1",
        "receipt_footer_2",
      ]) {
        if (mentah[kunci] !== undefined) p[kunci] = mentah[kunci];
      }
      if (Number(mentah.receipt_columns))
        p.receipt_columns = Number(mentah.receipt_columns);
      if (Number(mentah.paper_width_mm))
        p.paper_width_mm = Number(mentah.paper_width_mm);
      this.terapkanAntreanKeKatalog();
      this.penyimpanan.simpanData();
      this.terakhirGalat = null;
      return this.keadaan();
    } catch (e) {
      this.terakhirGalat = e.message;
      if (e.jenis === "sesi") this.perluLoginUlang = true;
      throw e;
    } finally {
      this.sedangSegarkan = false;
    }
  }

  // Buat transaksi penjualan lokal. Validasi sama web; stok katalog
  // lokal langsung berkurang; nota dicetak pemanggil dari hasil ini.
  buatTransaksi(isian) {
    if (this.penyimpanan.dataRusakBelumDiakui)
      throw new Error(
        "Berkas data offline rusak dan cadangan juga tidak terbaca. Periksa peringatan di layar dan konfirmasi sebagai owner sebelum kasiran lagi, supaya nomor OFL tidak terulang diam-diam.",
      );
    if (!this.sesi)
      throw new Error("Belum login. Login sekali saat internet ada, sesudah itu kasiran offline bisa jalan.");
    const katalog = this.data.katalog;
    const produkById = new Map(katalog.products.map((p) => [p.id, p]));
    const items = (isian.items || []).map((i) => {
      const produk = produkById.get(i.productId);
      if (!produk) throw new Error("Produk tidak ada di katalog lokal. Segarkan katalog saat internet ada.");
      return {
        productId: produk.id,
        name: produk.name,
        priceMaster: produk.price,
        qty: i.qty,
        discountPerUnit: i.discountPerUnit || 0,
        stokTersedia: logika.stokTersediaProduk(produk),
      };
    });
    const pelanggan = isian.customerId
      ? katalog.customers.find((c) => c.id === isian.customerId)
      : null;
    if (isian.customerId && !pelanggan)
      throw new Error("Pelanggan tidak ada di data lokal. Pilih dari daftar yang tersimpan.");
    const tipe = pelanggan?.type || "umum";
    const galat = logika.validasiKeranjang(items, isian.discountTotal || 0, tipe);
    if (galat) throw new Error(galat);
    const total = logika.totalKeranjang(items, isian.discountTotal || 0);
    if (!["tunai", "transfer", "edc"].includes(isian.paymentMethod))
      throw new Error("Metode bayar tidak valid.");
    if ((isian.paid || 0) < total)
      throw new Error(
        "Uang diterima kurang " + logika.formatRupiah(total - (isian.paid || 0)) + ".",
      );

    const kini = this.sekarang();
    const kunci = logika.kunciHariWib(kini);
    const urutan = (this.data.urutanOfl[kunci] || 0) + 1;
    this.data.urutanOfl[kunci] = urutan;

    const tx = logika.buatTransaksiAntrean({
      clientUuid: this.buatUuid(),
      nomorSementara: logika.nomorSementara(kini, urutan),
      dibuatPada: kini.toISOString(),
      customerId: pelanggan?.id || null,
      customerName: pelanggan?.name || "Umum",
      customerType: tipe,
      cashierName: this.sesi.profil?.name || this.sesi.email || "-",
      items,
      discountTotal: isian.discountTotal || 0,
      paid: isian.paid,
      paymentMethod: isian.paymentMethod,
    });

    const stokSebelum = items.map((item) => {
      const produk = produkById.get(item.productId);
      return {
        produk,
        stock_good: produk.stock_good,
        stock_tersedia: produk.stock_tersedia,
      };
    });
    for (const item of items) {
      const produk = produkById.get(item.productId);
      produk.stock_good = Math.max(0, produk.stock_good - item.qty);
      produk.stock_tersedia = Math.max(
        0,
        logika.stokTersediaProduk(produk) - item.qty,
      );
    }
    this.data.antrean.push(tx);
    try {
      this.penyimpanan.simpanData();
    } catch (e) {
      // Simpan gagal: nota belum tercatat di perangkat. Batalkan
      // seluruhnya (antrean, stok, urutan OFL) supaya kasir yang
      // menekan Bayar lagi tidak membuat nota kedua untuk
      // penjualan yang sama sementara nota pertama masih hidup
      // di memori dan ikut terkirim nanti.
      this.data.antrean.pop();
      for (const s of stokSebelum) {
        s.produk.stock_good = s.stock_good;
        s.produk.stock_tersedia = s.stock_tersedia;
      }
      if (urutan <= 1) delete this.data.urutanOfl[kunci];
      else this.data.urutanOfl[kunci] = urutan - 1;
      throw e;
    }
    return tx;
  }

  // Kirim antrean berurutan. Sesi mati (401/403) berhenti dan
  // antrean tetap menunggu login ulang. Jaringan putus / server
  // sibuk (429/5xx) berhenti dengan jadwal coba lagi. Penolakan
  // bisnis server menandai transaksi itu gagal lalu lanjut.
  async kirimAntrean(opsi) {
    if (this.sedangKirim) return this.keadaan();
    if (!this.sesi) {
      if (this.data.antrean.some((t) => t.status === "menunggu"))
        this.perluLoginUlang = true;
      return this.keadaan();
    }
    if (
      !opsi?.paksa &&
      this.cobaLagiPada &&
      this.sekarang().getTime() < this.cobaLagiPada
    )
      return this.keadaan();
    this.sedangKirim = true;
    let adaTerkirim = false;
    let simpanGagal = false;
    // Entri antrean ganda ber-clientUuid sama (mis. berkas data
    // tersalin) adalah nota yang sama: yang kedua tidak dikirim
    // lagi, cukup disamakan statusnya dengan yang pertama.
    const sudahTerkirim = new Map(
      this.data.antrean
        .filter((t) => t.status === "terkirim" && t.clientUuid)
        .map((t) => [t.clientUuid, t]),
    );
    try {
      for (const tx of this.data.antrean) {
        if (tx.status !== "menunggu") continue;
        const kembar = tx.clientUuid && sudahTerkirim.get(tx.clientUuid);
        if (kembar) {
          tx.status = "terkirim";
          tx.invoiceFinal = kembar.invoiceFinal;
          tx.transactionId = kembar.transactionId;
          tx.alasanGagal = null;
          adaTerkirim = true;
          this.simpanAman();
          continue;
        }
        tx.percobaan += 1;
        tx.terakhirCoba = this.sekarang().toISOString();
        // Catat percobaan ke disk sebelum mengirim. Gagal simpan
        // berarti keadaan lokal tidak bisa dipercaya: berhenti,
        // nota tetap menunggu, jangan kirim dalam keadaan buta.
        if (!this.simpanAman()) break;
        try {
          const token = await this.tokenSegar();
          const hasil = await this.klien.checkout(token, tx);
          tx.status = "terkirim";
          tx.invoiceFinal = hasil.invoice_no;
          tx.transactionId = hasil.transaction_id;
          tx.alasanGagal = null;
          adaTerkirim = true;
          if (tx.clientUuid) sudahTerkirim.set(tx.clientUuid, tx);
        } catch (e) {
          if (e.jenis === "sesi") {
            // Bukan salah transaksinya: tetap menunggu, berhenti
            // supaya sisa antrean tidak ikut ditandai gagal.
            this.perluLoginUlang = true;
            this.terakhirGalat =
              "Sesi login sudah berakhir. Kasiran offline tetap jalan; login lagi saat internet ada, antrean tetap menunggu dan terkirim sesudah login.";
            this.simpanAman();
            break;
          }
          if (e.jenis === "sementara" || e.jaringan) {
            const jedaMs = Math.min(
              300000,
              30000 * Math.pow(2, Math.min(tx.percobaan - 1, 4)),
            );
            this.cobaLagiPada = this.sekarang().getTime() + jedaMs;
            this.alasanTunda = e.message;
            this.terakhirGalat =
              e.message +
              " Antrean tetap menunggu, dicoba lagi otomatis pukul " +
              new Date(this.cobaLagiPada).toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Asia/Jakarta",
              }) +
              " WIB.";
            this.simpanAman();
            break;
          }
          tx.status = "gagal";
          tx.alasanGagal = e.message;
        }
        // Gagal simpan sesudah server menjawab tidak melempar:
        // status di memori tetap benar, dan bila aplikasi dibuka
        // lagi nota terkirim ulang dengan clientUuid yang sama
        // sehingga server mengembalikan invoice yang sama.
        if (!this.simpanAman()) simpanGagal = true;
      }
      if (adaTerkirim) {
        if (!simpanGagal) {
          this.terakhirGalat = null;
          this.cobaLagiPada = null;
          this.alasanTunda = null;
        }
        // Samakan stok lokal dengan server sesudah terkirim.
        // Pesan gagal simpan jangan tertimpa hasil segarkan.
        const galatSimpan = simpanGagal ? this.terakhirGalat : null;
        await this.segarkanKatalog().catch(() => {});
        if (galatSimpan) this.terakhirGalat = galatSimpan;
      }
      return this.keadaan();
    } finally {
      this.sedangKirim = false;
    }
  }

  cobaLagi(clientUuid) {
    if (!clientUuid) return this.keadaan();
    const tx = this.data.antrean.find((t) => t.clientUuid === clientUuid);
    if (tx && tx.status === "gagal") {
      tx.status = "menunggu";
      tx.alasanGagal = null;
      this.penyimpanan.simpanData();
    }
    return this.keadaan();
  }

  // Buang transaksi gagal atas keputusan owner: stok lokal yang
  // sempat berkurang dikembalikan ke katalog.
  buangGagal(clientUuid) {
    if (!clientUuid) return this.keadaan();
    const idx = this.data.antrean.findIndex((t) => t.clientUuid === clientUuid);
    if (idx < 0) return this.keadaan();
    const tx = this.data.antrean[idx];
    if (tx.status !== "gagal") return this.keadaan();
    const produkById = new Map(
      this.data.katalog.products.map((p) => [p.id, p]),
    );
    for (const item of tx.items) {
      const produk = produkById.get(item.productId);
      if (!produk) continue;
      produk.stock_good += item.qty;
      produk.stock_tersedia =
        logika.stokTersediaProduk(produk) + item.qty;
    }
    this.data.antrean.splice(idx, 1);
    this.penyimpanan.simpanData();
    return this.keadaan();
  }

  cariAntrean(clientUuid) {
    return this.data.antrean.find((t) => t.clientUuid === clientUuid) || null;
  }
}

module.exports = { MesinSinkron };
