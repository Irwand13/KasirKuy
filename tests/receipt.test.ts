import { describe, expect, it } from "vitest";
import {
  bigColumns,
  buildReceiptLines,
  centerLine,
  receiptDataDariTransaksi,
  rowLines,
  wrapText,
  type ReceiptData,
} from "../src/lib/receipt";
import { DEFAULT_SETTINGS, type Transaction } from "../src/lib/types";

// Contoh meniru struk asli ELSEA GROSIR (transaksi grosir besar).
const data: ReceiptData = {
  invoiceNo: "PJF1-261205-00089",
  customerName: "BERKAH JAYA",
  cashierName: "ADMIN",
  dateIso: "2026-12-05T07:29:00.000Z",
  items: [
    {
      name: "WAROK BIRU 5KG",
      priceSold: 78000,
      qty: 400,
      discount: 0,
      subtotal: 31_200_000,
    },
    {
      name: "WAROK HIJAU 25KG",
      priceSold: 363000,
      qty: 20,
      discount: 2000,
      subtotal: 7_258_000,
    },
    {
      name: "WAROK BIRU 25KG",
      priceSold: 380000,
      qty: 40,
      discount: 0,
      subtotal: 15_200_000,
    },
  ],
  subtotal: 53_660_000,
  discountTotal: 2000,
  total: 53_658_000,
  paid: 53_660_000,
  change: 2000,
};

describe("default printer TM-U220B", () => {
  it("kertas 76mm dan 40 kolom", () => {
    expect(DEFAULT_SETTINGS.paper_width_mm).toBe(76);
    expect(DEFAULT_SETTINGS.receipt_columns).toBe(40);
    expect(bigColumns(40)).toBe(30);
  });
});

describe("format struk 40 kolom", () => {
  const lines = buildReceiptLines(DEFAULT_SETTINGS, data);

  it("kop nama toko huruf besar, footer tetap ada", () => {
    expect(lines[0].text.trim()).toBe("ELSEA GROSIR");
    expect(lines[0].big).toBe(true);
    expect(lines[0].bold).toBe(true);
    // Kop center: pad kiri/kanan simetris dalam kolom efektif huruf
    // besar, dan ditandai align center untuk ESC a di printer.
    expect(lines[0].align).toBe("center");
    const padKiri = lines[0].text.length - lines[0].text.trimStart().length;
    const padKanan = lines[0].text.length - lines[0].text.trimEnd().length;
    expect(Math.abs(padKiri - padKanan)).toBeLessThanOrEqual(1);
    const gabungan = lines.map((l) => l.text).join(" ");
    expect(gabungan).toContain("Terimakasih Atas Kunjungan Anda");
  });

  it("semua baris muat dalam kolomnya", () => {
    for (const line of lines) {
      const limit = line.big ? bigColumns(40) : 40;
      expect(line.text.length).toBeLessThanOrEqual(limit);
    }
  });

  it("garis pemisah tepat 40 karakter", () => {
    const separators = lines.filter((l) => /^-+$/.test(l.text));
    expect(separators).toHaveLength(3);
    for (const sep of separators) expect(sep.text).toHaveLength(40);
  });

  it("subtotal item rata kanan di kolom 40", () => {
    const detail = lines.find((l) => l.text.includes("78.000 x 400"));
    expect(detail?.text).toHaveLength(40);
    expect(detail?.text.endsWith("31.200.000")).toBe(true);
  });

  it("diskon item tampil dalam kurung rata kanan", () => {
    const diskon = lines.find((l) => l.text.includes("Diskon:"));
    expect(diskon?.text).toHaveLength(40);
    expect(diskon?.text.endsWith("(2.000)")).toBe(true);
  });

  it("TOTAL huruf besar rata kanan dalam kolom efektifnya", () => {
    const total = lines.find((l) => l.text.startsWith("TOTAL"));
    expect(total?.big).toBe(true);
    expect(total?.text).toHaveLength(bigColumns(40));
    expect(total?.text.endsWith("53.658.000")).toBe(true);
  });

  it("BAYAR/KEMBALI dari data, kosong tampil - bukan 0", () => {
    const bayar = lines.find((l) => l.text.startsWith("BAYAR"));
    const kembali = lines.find((l) => l.text.startsWith("KEMBALI"));
    expect(bayar?.text).toHaveLength(40);
    expect(bayar?.text.endsWith("53.660.000")).toBe(true);
    expect(kembali?.text).toHaveLength(40);
    expect(kembali?.text.endsWith("2.000")).toBe(true);
    const kosong = buildReceiptLines(DEFAULT_SETTINGS, {
      ...data,
      paid: null,
      change: null,
    });
    expect(
      kosong.find((l) => l.text.startsWith("BAYAR"))?.text.endsWith("-"),
    ).toBe(true);
    expect(
      kosong.find((l) => l.text.startsWith("KEMBALI"))?.text.endsWith("-"),
    ).toBe(true);
  });

  it("data cetak ulang membawa paid/change tersimpan", () => {
    const tx = {
      invoice_no: "PJF1-261207-00005",
      subtotal: 129700,
      discount_total: 0,
      total: 129700,
      paid: 130000,
      change_amount: 300,
      created_at: "2026-12-07T03:00:00.000Z",
      completed_at: "2026-12-07T03:00:00.000Z",
      customers: { name: "Umum" },
      profiles: { name: "Ade" },
      transaction_items: [],
    } as unknown as Transaction;
    const hasil = receiptDataDariTransaksi(tx);
    expect(hasil.paid).toBe(130000);
    expect(hasil.change).toBe(300);
    const tanpaBayar = receiptDataDariTransaksi({
      ...tx,
      paid: 0,
      change_amount: 0,
    });
    expect(tanpaBayar.paid).toBeNull();
    expect(tanpaBayar.change).toBeNull();
  });

  it("nama produk panjang dibungkus rapi tanpa hilang", () => {
    const panjang: ReceiptData = {
      ...data,
      items: [
        {
          name: "BERAS PREMIUM WAROK BIRU KEMASAN KHUSUS 25KG EDISI PANEN RAYA",
          priceSold: 383000,
          qty: 2,
          discount: 0,
          subtotal: 766000,
        },
      ],
    };
    const hasil = buildReceiptLines(DEFAULT_SETTINGS, panjang);
    for (const line of hasil) {
      expect(line.text.length).toBeLessThanOrEqual(line.big ? 30 : 40);
    }
    const gabungan = hasil.map((l) => l.text.trim()).join(" ");
    expect(gabungan).toContain("BERAS PREMIUM WAROK BIRU KEMASAN KHUSUS");
    expect(gabungan).toContain("25KG EDISI PANEN RAYA");
  });
});

describe("helper teks", () => {
  it("wrapText memotong kata yang lebih panjang dari kolom", () => {
    expect(wrapText("ABCDEFGHIJ", 4)).toEqual(["ABCD", "EFGH", "IJ"]);
    expect(wrapText("satu dua tiga", 7)).toEqual(["satu", "dua", "tiga"]);
  });

  it("centerLine menengahkan dalam kolom", () => {
    expect(centerLine("INVOICE", 40)).toHaveLength(40);
    expect(centerLine("INVOICE", 40).trim()).toBe("INVOICE");
  });

  it("rowLines membungkus label panjang, nilai tetap rata kanan", () => {
    const hasil = rowLines(
      "PJF1-261205-00089",
      "PELANGGAN DENGAN NAMA SANGAT PANJANG SEKALI",
      40,
    );
    for (const line of hasil) expect(line.length).toBeLessThanOrEqual(40);
    expect(hasil[hasil.length - 1].endsWith("SEKALI")).toBe(true);
  });
});
