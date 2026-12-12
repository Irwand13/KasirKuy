import { describe, expect, it } from "vitest";
import {
  buildReceiptLines,
  centerLine,
  rowLines,
  wrapText,
  type ReceiptData,
} from "../src/lib/receipt";
import { DEFAULT_SETTINGS } from "../src/lib/types";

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

describe("diskon per pcs di struk", () => {
  it("48.000 diskon 1.000/pcs qty 50: label per pcs, total (50.000)", () => {
    const contoh: ReceiptData = {
      ...data,
      items: [
        {
          name: "Air Mineral 600ML Dus Isi 24",
          priceSold: 48000,
          qty: 50,
          discount: 50_000,
          discountPerUnit: 1000,
          subtotal: 2_350_000,
        },
      ],
      subtotal: 2_350_000,
      discountTotal: 0,
      total: 2_350_000,
      paid: 2_400_000,
      change: 50_000,
    };
    const teks = buildReceiptLines(DEFAULT_SETTINGS, contoh).map((l) => l.text);
    const barisDiskon = teks.find((t) => t.includes("Diskon"));
    expect(barisDiskon).toContain("Diskon 1.000/pcs:");
    expect(barisDiskon?.trimEnd().endsWith("(50.000)")).toBe(true);
    expect(barisDiskon).toHaveLength(40);
    expect(teks.some((t) => t.includes("2.350.000"))).toBe(true);
  });
});

describe("default printer TM-U220B", () => {
  it("kertas 76mm dan 40 kolom", () => {
    expect(DEFAULT_SETTINGS.paper_width_mm).toBe(76);
    expect(DEFAULT_SETTINGS.receipt_columns).toBe(40);
  });
});

describe("format struk 40 kolom", () => {
  const lines = buildReceiptLines(DEFAULT_SETTINGS, data);

  it("kop nama toko tebal center pad simetris, footer tetap ada", () => {
    expect(lines[0].text.trim()).toBe("ELSEA GROSIR");
    expect(lines[0].bold).toBe(true);
    expect(lines[0].text).toHaveLength(33);
    const padKiri = lines[0].text.length - lines[0].text.trimStart().length;
    const padKanan = lines[0].text.length - lines[0].text.trimEnd().length;
    expect(Math.abs(padKiri - padKanan)).toBeLessThanOrEqual(1);
    const gabungan = lines.map((l) => l.text).join(" ");
    expect(gabungan).toContain("Terimakasih Atas Kunjungan Anda");
  });

  it("kop dan INVOICE sangat besar tebal center meniru nota lama", () => {
    const invoice = lines.find((l) => l.text.trim() === "I N V O I C E");
    expect(lines[0].bold).toBe(true);
    expect(lines[0].size).toBe("sangat_besar");
    expect(invoice?.bold).toBe(true);
    expect(invoice?.text).toHaveLength(33);
  });

  it("semua baris muat dalam kolomnya", () => {
    for (const line of lines) {
      expect(line.text.length).toBeLessThanOrEqual(40);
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

  it("TOTAL sangat besar rata kanan kolom 33, BAYAR/KEMBALI normal 40", () => {
    const total = lines.find((l) => l.text.startsWith("TOTAL"));
    expect(total?.bold).toBe(true);
    expect(total?.size).toBe("sangat_besar");
    expect(total?.text).toHaveLength(33);
    expect(total?.text.endsWith("53.658.000")).toBe(true);
    const bayar = lines.find((l) => l.text.startsWith("BAYAR"));
    expect(bayar?.text).toHaveLength(40);
    expect(bayar?.text.endsWith("53.660.000")).toBe(true);
    const kembali = lines.find((l) => l.text.startsWith("KEMBALI"));
    expect(kembali?.text).toHaveLength(40);
    expect(kembali?.text.endsWith("2.000")).toBe(true);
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
      expect(line.text.length).toBeLessThanOrEqual(40);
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

describe("header dan ukuran huruf nota", () => {
  it("header baris 1-2 tampil di bawah nama toko", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      receipt_header_1: "Bersama Membangun Kehidupan",
      receipt_header_2: "Grosir Beras dan Sembako",
    };
    const teks = buildReceiptLines(settings, data).map((l) => l.text.trim());
    expect(teks[0]).toBe("ELSEA GROSIR");
    expect(teks[1]).toBe("Bersama Membangun Kehidupan");
    expect(teks[2]).toBe("Grosir Beras dan Sembako");
  });

  it("ukuran besar/sangat besar memformat ulang kolom efektif", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      receipt_font_header: "sangat_besar" as const,
      receipt_font_items: "besar" as const,
      receipt_font_total: "besar" as const,
    };
    const lines = buildReceiptLines(settings, data);
    const kop = lines[0];
    expect(kop.size).toBe("sangat_besar");
    expect(kop.text.length).toBeLessThanOrEqual(33);
    const item = lines.find((l) => l.text.includes("WAROK BIRU 5KG"));
    expect(item?.size).toBe("besar");
    expect(item?.text.length).toBeLessThanOrEqual(33);
    const total = lines.find((l) => l.text.startsWith("TOTAL"));
    expect(total?.size).toBe("besar");
    expect(total?.text).toHaveLength(33);
    expect(total?.text.endsWith("53.658.000")).toBe(true);
  });
});
