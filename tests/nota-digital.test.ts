import { describe, expect, it } from "vitest";
import { barisNotaDigital, namaFileNota } from "../src/lib/nota-digital";
import type { ReceiptData } from "../src/lib/receipt";
import { DEFAULT_SETTINGS } from "../src/lib/types";

const data: ReceiptData = {
  invoiceNo: "PJF1-261208-00007",
  customerName: "TOKO IFA",
  cashierName: "ADMIN",
  dateIso: "2026-12-08T05:30:00.000Z",
  items: [
    {
      name: "Air Mineral 600ML Dus Isi 24",
      priceSold: 48000,
      qty: 50,
      discount: 50_000,
      discountPerUnit: 1000,
      subtotal: 2_350_000,
    },
    {
      name: "Beras Ketan 1KG",
      priceSold: 21000,
      qty: 5,
      discount: 0,
      subtotal: 105_000,
    },
  ],
  subtotal: 2_505_000,
  discountTotal: 0,
  total: 2_455_000,
  paid: 2_500_000,
  change: 45_000,
};

describe("nota digital", () => {
  it("nama file dari invoice", () => {
    expect(namaFileNota("PJF1-261208-00007")).toBe("nota-PJF1-261208-00007.png");
    expect(namaFileNota("-")).toBe("nota-transaksi.png");
  });

  it("isi nota sama dengan data struk: kop, item, diskon per pcs, total", () => {
    const teks = barisNotaDigital(DEFAULT_SETTINGS, data)
      .map((b) =>
        b.jenis === "pasangan" ? `${b.kiri} ${b.kanan}` : "teks" in b ? b.teks : "",
      )
      .join("\n");
    expect(teks).toContain("ELSEA GROSIR");
    expect(teks).toContain("PJF1-261208-00007 TOKO IFA");
    expect(teks).toContain("Air Mineral 600ML Dus Isi 24");
    expect(teks).toContain("48.000 x 50 2.400.000");
    expect(teks).toContain("Diskon 1.000/pcs: (50.000)");
    expect(teks).toContain("TOTAL : 2.455.000");
    expect(teks).toContain("BAYAR : 2.500.000");
    expect(teks).toContain("KEMBALI : 45.000");
    expect(teks).toContain("Terimakasih Atas Kunjungan Anda");
  });
});

describe("header nota digital", () => {
  it("header baris 1-2 tampil sesudah nama toko", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      receipt_header_1: "Bersama Membangun Kehidupan",
      receipt_header_2: "Grosir Beras dan Sembako",
    };
    const teks = barisNotaDigital(settings, data)
      .map((b) => ("teks" in b ? b.teks : ""))
      .filter(Boolean);
    expect(teks.slice(0, 3)).toEqual([
      "ELSEA GROSIR",
      "Bersama Membangun Kehidupan",
      "Grosir Beras dan Sembako",
    ]);
  });
});
