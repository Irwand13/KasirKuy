import { describe, expect, it } from "vitest";
import {
  perluKonfirmasiOpname,
  ringkasanStok,
  selisihOpname,
  stokMenipis,
} from "../src/lib/gudang";
import type { Product } from "../src/lib/types";

function produk(
  name: string,
  price: number,
  stock_good: number,
  stock_bad: number,
  cost_price = 0,
): Product {
  return {
    id: name,
    category_id: null,
    name,
    merk: null,
    barcode: null,
    price,
    cost_price,
    stock_good,
    stock_bad,
    is_active: true,
    retail_product_id: null,
    retail_qty_per_unit: null,
  };
}

const daftar = [
  produk("WAROK BIRU 5KG", 79000, 924, 3, 70000),
  produk("WAROK BIRU 25KG", 383000, 176, 0),
  produk("WAROK 3 KG", 45000, 0, 2),
  produk("WAROK HIJAU 5KG", 73500, 8, 1),
  produk("WAROK HIJAU 25KG", 363000, 64, 0),
];

describe("ringkasanStok", () => {
  it("menghitung total produk, good, bad, dan nilai stok", () => {
    const r = ringkasanStok(daftar);
    expect(r.totalProduk).toBe(5);
    expect(r.totalGood).toBe(924 + 176 + 0 + 8 + 64);
    expect(r.totalBad).toBe(6);
    expect(r.nilaiStok).toBe(
      79000 * 924 + 383000 * 176 + 45000 * 0 + 73500 * 8 + 363000 * 64,
    );
    expect(r.nilaiModal).toBe(70000 * 924);
  });

  it("daftar kosong menghasilkan nol semua", () => {
    expect(ringkasanStok([])).toEqual({
      totalProduk: 0,
      totalGood: 0,
      totalBad: 0,
      nilaiStok: 0,
      nilaiModal: 0,
    });
  });
});

describe("stokMenipis", () => {
  it("mengambil stok good <= 10 urut terkecil", () => {
    expect(stokMenipis(daftar).map((p) => p.name)).toEqual([
      "WAROK 3 KG",
      "WAROK HIJAU 5KG",
    ]);
  });

  it("kosong bila semua stok di atas batas", () => {
    expect(stokMenipis([produk("A", 1000, 11, 0)])).toEqual([]);
  });

  it("stok tepat di batas ikut masuk", () => {
    expect(stokMenipis([produk("A", 1000, 10, 0)])).toHaveLength(1);
  });
});

describe("opname", () => {
  it("selisih positif bila fisik lebih banyak", () => {
    expect(selisihOpname(924, 930)).toBe(6);
  });

  it("selisih negatif bila fisik lebih sedikit", () => {
    expect(selisihOpname(924, 900)).toBe(-24);
  });

  it("selisih nol bila cocok", () => {
    expect(selisihOpname(64, 64)).toBe(0);
  });

  it("konfirmasi hanya untuk selisih besar", () => {
    expect(perluKonfirmasiOpname(49)).toBe(false);
    expect(perluKonfirmasiOpname(50)).toBe(true);
    expect(perluKonfirmasiOpname(-50)).toBe(true);
    expect(perluKonfirmasiOpname(0)).toBe(false);
  });
});
