// Logika kasir offline murni: validasi keranjang, nomor sementara,
// format nota 40 kolom, dan byte ESC/POS. Aturannya sama persis web
// (src/lib/cart.ts, receipt.ts, escpos.ts) supaya nota dan keputusan
// kasir tidak beda antara online dan offline. Dipakai layar lokal
// dan tes Node, jadi bentuknya UMD tanpa dependensi.

(function (akar, pabrik) {
  const isi = pabrik();
  if (typeof module === "object" && module.exports) module.exports = isi;
  else akar.LogikaOffline = isi;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const PENGATURAN_BAWAAN = {
    store_name: "ELSEA GROSIR",
    store_address: "Jl Balai Desa Kepuharjo Ds. Ngijo Karangploso Malang",
    store_phone: "085854634726",
    receipt_header_1: "",
    receipt_header_2: "",
    receipt_font_header: "sangat_besar",
    receipt_font_items: "normal",
    receipt_font_total: "sangat_besar",
    receipt_footer_1: "Terimakasih Atas Kunjungan Anda",
    receipt_footer_2: "Brg Yg Sdh Dibeli Tdk Dpt Dikembalikan",
    paper_width_mm: 76,
    receipt_columns: 40,
  };

  function formatAngka(nilai) {
    return new Intl.NumberFormat("id-ID").format(Number(nilai) || 0);
  }

  function formatRupiah(nilai) {
    return "Rp" + formatAngka(nilai);
  }

  function formatTanggalJam(iso) {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(new Date(iso));
  }

  function parseRupiahInput(teks) {
    const digit = String(teks || "").replace(/[^\d]/g, "");
    return digit === "" ? 0 : Number(digit);
  }

  // Stok yang boleh dijual dari katalog lokal: tersedia hasil sinkron
  // (fisik - tertahan pending - antrean offline) bila ada, kalau
  // tidak fisik - tertahan.
  function stokTersediaProduk(produk) {
    if (typeof produk.stock_tersedia === "number")
      return Math.max(0, produk.stock_tersedia);
    return Math.max(
      0,
      (produk.stock_good || 0) - (produk.stock_held || 0),
    );
  }

  // Sama seperti cekQtyStok web: qty melebihi stok langsung ditolak,
  // qty tidak berubah, peringatan menyebut stok sisa.
  function cekQtyStok(nama, qtyDiminta, stok, qtySekarang) {
    const tersedia = Math.max(0, Math.floor(stok) || 0);
    const diminta = Math.max(0, Math.floor(qtyDiminta) || 0);
    const sekarang = qtySekarang || 0;
    if (diminta <= tersedia) return { qty: diminta, pesan: null };
    if (diminta < sekarang)
      return {
        qty: diminta,
        pesan:
          "Stok " + nama + " sisa " + tersedia + " — qty " + diminta +
          " masih melebihi stok, kurangi sampai " + tersedia + ".",
      };
    return {
      qty: sekarang,
      pesan:
        tersedia === 0
          ? "Stok " + nama + " sisa 0 — habis untuk transaksi baru."
          : "Stok " + nama + " sisa " + tersedia + ".",
    };
  }

  function subtotalBaris(item) {
    return (item.priceMaster - item.discountPerUnit) * item.qty;
  }

  function subtotalKeranjang(items) {
    return items.reduce((j, i) => j + subtotalBaris(i), 0);
  }

  function totalKeranjang(items, diskonTotal) {
    return Math.max(0, subtotalKeranjang(items) - (diskonTotal || 0));
  }

  // items: [{productId, name, priceMaster, qty, discountPerUnit,
  // stokTersedia}] — stokTersedia dari katalog lokal saat itu.
  function validasiKeranjang(items, diskonTotal, tipePelanggan) {
    if (!items || items.length === 0) return "Keranjang kosong.";
    const adaDiskon =
      diskonTotal > 0 || items.some((i) => i.discountPerUnit > 0);
    if (adaDiskon && tipePelanggan !== "reseller")
      return "Diskon hanya berlaku untuk pelanggan reseller.";
    for (const item of items) {
      if (!Number.isInteger(item.qty) || item.qty < 1)
        return "Qty " + item.name + " harus bilangan bulat minimal 1.";
      if (item.qty > item.stokTersedia)
        return (
          "Stok " + item.name + " tidak cukup: tersedia " +
          item.stokTersedia + ", qty di keranjang " + item.qty +
          ". Kurangi qty sebelum bayar."
        );
      if (item.priceMaster < 1)
        return "Harga " + item.name + " belum diisi di menu Produk.";
      if (item.discountPerUnit < 0 || item.discountPerUnit > item.priceMaster)
        return "Diskon per pcs " + item.name + " melebihi harga satuan.";
    }
    if (diskonTotal < 0) return "Diskon total tidak boleh negatif.";
    if (diskonTotal > subtotalKeranjang(items))
      return "Diskon total melebihi subtotal.";
    return null;
  }

  function skorCocok(teks, q) {
    const t = String(teks || "").toLowerCase();
    if (!t) return 0;
    if (t.startsWith(q)) return 3;
    if (t.split(/\s+/).some((kata) => kata.startsWith(q))) return 2;
    if (t.includes(q)) return 1;
    return 0;
  }

  function cariProduk(products, query, batas) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return [];
    return products
      .map((p) => ({
        p,
        skor: Math.max(
          skorCocok(p.name, q),
          skorCocok(p.merk, q),
          skorCocok(p.category, q),
        ),
      }))
      .filter((r) => r.skor > 0)
      .sort((a, b) => b.skor - a.skor || a.p.name.localeCompare(b.p.name))
      .slice(0, batas || 30)
      .map((r) => r.p);
  }

  function cariPelanggan(customers, query, batas) {
    const q = String(query || "").trim().toLowerCase();
    const cocok = q
      ? customers
          .map((c) => ({ c, skor: skorCocok(c.name, q) }))
          .filter((r) => r.skor > 0)
          .sort((a, b) => b.skor - a.skor || a.c.name.localeCompare(b.c.name))
          .map((r) => r.c)
      : [...customers].sort((a, b) => a.name.localeCompare(b.name));
    return cocok.slice(0, batas || 50);
  }

  // Nomor sementara nota offline: OFL-YYMMDD-0001, urutan lokal per
  // hari WIB. Invoice final PJF1-... diberikan server saat sinkron.
  function kunciHariWib(tanggal) {
    const bagian = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(tanggal);
    return bagian.replace(/-/g, "");
  }

  function nomorSementara(tanggal, urutan) {
    const hari = kunciHariWib(tanggal);
    return (
      "OFL-" + hari.slice(2) + "-" + String(urutan).padStart(4, "0")
    );
  }

  // Bentuk transaksi antrean dari isian kasir yang sudah divalidasi.
  function buatTransaksiAntrean(isian) {
    const items = isian.items.map((i) => ({
      productId: i.productId,
      name: i.name,
      priceMaster: i.priceMaster,
      qty: i.qty,
      discountPerUnit: i.discountPerUnit || 0,
    }));
    const subtotal = subtotalKeranjang(items);
    const total = totalKeranjang(items, isian.discountTotal || 0);
    return {
      clientUuid: isian.clientUuid,
      nomorSementara: isian.nomorSementara,
      dibuatPada: isian.dibuatPada,
      customerId: isian.customerId || null,
      customerName: isian.customerName || "Umum",
      customerType: isian.customerType || "umum",
      cashierName: isian.cashierName || "-",
      items,
      discountTotal: isian.discountTotal || 0,
      subtotal,
      total,
      paid: isian.paid,
      change: isian.paid - total,
      paymentMethod: isian.paymentMethod,
      status: "menunggu",
      invoiceFinal: null,
      transactionId: null,
      alasanGagal: null,
      percobaan: 0,
      terakhirCoba: null,
    };
  }

  function dataNotaDariAntrean(tx) {
    return {
      invoiceNo: tx.invoiceFinal || tx.nomorSementara,
      customerName: tx.customerName,
      cashierName: tx.cashierName,
      dateIso: tx.dibuatPada,
      items: tx.items.map((i) => ({
        name: i.name,
        priceSold: i.priceMaster,
        qty: i.qty,
        discount: i.discountPerUnit * i.qty,
        discountPerUnit: i.discountPerUnit,
        subtotal: subtotalBaris(i),
      })),
      subtotal: tx.subtotal,
      discountTotal: tx.discountTotal,
      total: tx.total,
      paid: tx.paid,
      change: tx.change,
    };
  }

  // --- Format nota 40 kolom, sama dengan src/lib/receipt.ts ---

  function bungkusTeks(teks, kolom) {
    const kata = String(teks).trim().split(/\s+/).filter(Boolean);
    if (kata.length === 0) return [""];
    const baris = [];
    let kini = "";
    for (const k of kata) {
      if (k.length > kolom) {
        if (kini) baris.push(kini);
        for (let i = 0; i < k.length; i += kolom) {
          const potong = k.slice(i, i + kolom);
          if (potong.length === kolom) baris.push(potong);
          else kini = potong;
        }
        if (k.length % kolom === 0) kini = "";
        continue;
      }
      if (kini === "") kini = k;
      else if (kini.length + 1 + k.length <= kolom) kini += " " + k;
      else {
        baris.push(kini);
        kini = k;
      }
    }
    if (kini) baris.push(kini);
    return baris.length > 0 ? baris : [""];
  }

  function barisTengah(teks, kolom) {
    const potong = String(teks).slice(0, kolom);
    const kiri = Math.floor((kolom - potong.length) / 2);
    const kanan = kolom - potong.length - kiri;
    return " ".repeat(kiri) + potong + " ".repeat(kanan);
  }

  function barisLabelNilai(label, nilai, kolom) {
    if (label.length + 1 + nilai.length <= kolom)
      return [label + " ".repeat(kolom - label.length - nilai.length) + nilai];
    const terbungkus = bungkusTeks(label, kolom);
    const nilaiBaris = bungkusTeks(nilai, kolom);
    const terakhir = terbungkus[terbungkus.length - 1];
    if (nilaiBaris.length === 1 && terakhir.length + 1 + nilai.length <= kolom) {
      terbungkus[terbungkus.length - 1] =
        terakhir + " ".repeat(kolom - terakhir.length - nilai.length) + nilai;
    } else {
      for (const potong of nilaiBaris) terbungkus.push(potong.padStart(kolom));
    }
    return terbungkus;
  }

  function kolomUntukUkuran(ukuran, kolomNormal) {
    if (ukuran === "besar")
      return Math.max(20, Math.round((kolomNormal * 33) / 40));
    if (ukuran === "sangat_besar")
      return Math.max(12, Math.floor(kolomNormal / 2));
    return kolomNormal;
  }

  function buatBarisKop(pengaturan) {
    const kolom = pengaturan.receipt_columns || 40;
    const baris = [];
    const ukuranHeader = pengaturan.receipt_font_header || "normal";
    const tengah = (teks, ukuran, tebal) => {
      const k = kolomUntukUkuran(ukuran, kolom);
      for (const b of bungkusTeks(teks, k))
        baris.push({ text: barisTengah(b, k), bold: !!tebal, size: ukuran });
    };
    tengah(pengaturan.store_name, ukuranHeader, true);
    for (const header of [
      pengaturan.receipt_header_1,
      pengaturan.receipt_header_2,
    ]) {
      if (header) tengah(header, "normal");
    }
    if (pengaturan.store_address)
      tengah(String(pengaturan.store_address).toUpperCase(), "normal");
    if (pengaturan.store_phone) tengah(pengaturan.store_phone, "normal");
    tengah(
      ukuranHeader === "sangat_besar" ? "I N V O I C E" : "INVOICE",
      ukuranHeader,
      true,
    );
    return baris;
  }

  function sidikKop(pengaturan) {
    return JSON.stringify([
      pengaturan.store_name,
      pengaturan.receipt_header_1,
      pengaturan.receipt_header_2,
      pengaturan.store_address,
      pengaturan.store_phone,
      pengaturan.receipt_font_header,
      pengaturan.receipt_columns,
    ]);
  }

  function buatBarisNota(pengaturan, data, opsi) {
    const kolom = pengaturan.receipt_columns || 40;
    const baris = [];
    const dorong = (teks, tebal, ukuran) =>
      baris.push({ text: teks, bold: !!tebal, size: ukuran || "normal" });
    const pemisah = () => dorong("-".repeat(kolom));
    const kolomUkuran = (ukuran) => kolomUntukUkuran(ukuran, kolom);
    const tengah = (teks, ukuran, tebal) => {
      for (const b of bungkusTeks(teks, kolomUkuran(ukuran)))
        dorong(barisTengah(b, kolomUkuran(ukuran)), tebal, ukuran);
    };
    const pasangan = (label, nilai, ukuran, tebal) => {
      for (const b of barisLabelNilai(label, nilai, kolomUkuran(ukuran)))
        dorong(b, tebal, ukuran);
    };

    const ukuranHeader = pengaturan.receipt_font_header || "normal";
    const ukuranItem = pengaturan.receipt_font_items || "normal";
    const ukuranTotal = pengaturan.receipt_font_total || "normal";

    if (!(opsi && opsi.lewatiKop)) baris.push(...buatBarisKop(pengaturan));
    pasangan(data.invoiceNo, data.customerName, "normal");
    pasangan(data.cashierName, formatTanggalJam(data.dateIso), "normal");
    pemisah();

    for (const item of data.items) {
      for (const b of bungkusTeks(item.name, kolomUkuran(ukuranItem)))
        dorong(b, false, ukuranItem);
      const detail =
        "  " + formatAngka(item.priceSold) + " x " + formatAngka(item.qty);
      pasangan(detail, formatAngka(item.priceSold * item.qty), ukuranItem);
      if (item.discount > 0) {
        const label =
          item.discountPerUnit && item.qty > 1
            ? "  Diskon " + formatAngka(item.discountPerUnit) + "/pcs:"
            : "  Diskon:";
        pasangan(label, "(" + formatAngka(item.discount) + ")", ukuranItem);
      }
    }
    pemisah();

    const totQty = data.items.reduce((j, i) => j + i.qty, 0);
    pasangan("Sub Total :", formatAngka(data.subtotal), "normal");
    pasangan("Tot Qty :", formatAngka(totQty), "normal");
    if (data.discountTotal > 0)
      pasangan("Diskon :", formatAngka(data.discountTotal), "normal");
    pasangan("TOTAL :", formatAngka(data.total), ukuranTotal, true);
    pasangan("BAYAR :", formatAngka(data.paid), "normal");
    pasangan("KEMBALI :", formatAngka(data.change), "normal");
    pemisah();

    for (const kaki of [pengaturan.receipt_footer_1, pengaturan.receipt_footer_2]) {
      if (kaki) tengah(kaki, "normal");
    }
    return baris;
  }

  function keAscii(teks) {
    return String(teks)
      .replace(/[—–]/g, "-")
      .replace(/×/g, "x")
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^\x20-\x7e]/g, "?");
  }

  // Byte ESC/POS sama web: ESC @, ESC E, ESC M + GS ! untuk ukuran
  // huruf per bagian (baris diformat ulang selebar kolom efektif),
  // ESC d. Tanpa ESC a. Semua normal = byte lama persis.
  // Kasir langsung sobek manual; autocutter (GS V) hanya nota
  // titipan antrean, opsi potong, sama seperti web.
  function buatByteEscPos(pengaturan, data, opsi) {
    const barisNota = buatBarisNota(pengaturan, data, {
      lewatiKop: Boolean(opsi && opsi.potong && opsi.kopSudahTercetak),
    });
    const kopBerikutnya = opsi && opsi.potong ? buatBarisKop(pengaturan) : [];
    const baris = [...barisNota, ...kopBerikutnya];
    const byte = [];
    const dorongTeks = (teks) => {
      for (const ch of keAscii(teks)) byte.push(ch.charCodeAt(0));
    };
    byte.push(0x1b, 0x40);
    let tebal = false;
    let ukuran = "normal";
    for (const b of baris) {
      const mauUkuran = b.size || "normal";
      if (mauUkuran !== ukuran) {
        byte.push(0x1b, 0x4d, mauUkuran === "besar" ? 0 : 1);
        byte.push(0x1d, 0x21, mauUkuran === "sangat_besar" ? 0x11 : 0x00);
        ukuran = mauUkuran;
      }
      const mauTebal = Boolean(b.bold);
      if (mauTebal !== tebal) {
        byte.push(0x1b, 0x45, mauTebal ? 1 : 0);
        tebal = mauTebal;
      }
      dorongTeks(b.text.replace(/\s+$/, ""));
      byte.push(0x0a);
    }
    if (tebal) byte.push(0x1b, 0x45, 0);
    if (ukuran !== "normal") {
      byte.push(0x1b, 0x4d, 1);
      byte.push(0x1d, 0x21, 0x00);
    }
    if (opsi?.potong) {
      const satuanKop = kopBerikutnya.reduce(
        (jumlah, b) => jumlah + (b.size === "sangat_besar" ? 2 : 1),
        0,
      );
      const umpan = Math.max(0, 8 - satuanKop);
      if (umpan > 0) byte.push(0x1b, 0x64, umpan);
      byte.push(0x1d, 0x56, 0);
    } else {
      byte.push(0x1b, 0x64, 5);
    }
    return new Uint8Array(byte);
  }

  return {
    PENGATURAN_BAWAAN,
    formatAngka,
    formatRupiah,
    formatTanggalJam,
    parseRupiahInput,
    stokTersediaProduk,
    cekQtyStok,
    subtotalBaris,
    subtotalKeranjang,
    totalKeranjang,
    validasiKeranjang,
    cariProduk,
    cariPelanggan,
    kunciHariWib,
    nomorSementara,
    buatTransaksiAntrean,
    dataNotaDariAntrean,
    kolomUntukUkuran,
    buatBarisKop,
    sidikKop,
    buatBarisNota,
    buatByteEscPos,
  };
});
