import { describe, expect, it } from "vitest";
import {
  cariPelangganKatalog,
  cariProdukKatalog,
  parseKatalog,
  type KatalogPelanggan,
  type KatalogProduk,
} from "../src/lib/katalog-cache";

const produk: KatalogProduk[] = [
  { id: "1", name: "Indomie Goreng Dus", merk: "Indomie", category: "Mie", price: 118000, stock_good: 10, stock_held: 0, eceran: false },
  { id: "2", name: "Indomie Goreng Pcs", merk: "Indomie", category: "Mie", price: 3200, stock_good: 240, stock_held: 0, eceran: true },
  { id: "3", name: "Beras Warok Biru 5KG", merk: "Warok", category: "Beras", price: 79000, stock_good: 924, stock_held: 0, eceran: false },
  { id: "4", name: "Minyak Goreng SunCo 1L", merk: "SunCo", category: "Minyak", price: 22000, stock_good: 8, stock_held: 0, eceran: false },
];

const pelanggan: KatalogPelanggan[] = [
  { id: "a", name: "UMUM", type: "umum", phone: null, address: null },
  { id: "b", name: "BERKAH JAYA", type: "reseller", phone: null, address: null },
  { id: "c", name: "Berkah Abadi", type: "umum", phone: null, address: null },
];

describe("cariProdukKatalog", () => {
  it("awalan nama paling relevan, dus dan pcs sama-sama ketemu", () => {
    const hasil = cariProdukKatalog(produk, "indomie");
    expect(hasil.map((p) => p.id)).toEqual(["1", "2"]);
  });

  it("cocok lewat merk dan kategori", () => {
    expect(cariProdukKatalog(produk, "sunco").map((p) => p.id)).toEqual(["4"]);
    expect(cariProdukKatalog(produk, "beras").map((p) => p.id)).toEqual(["3"]);
  });

  it("query kosong atau tidak cocok menghasilkan kosong", () => {
    expect(cariProdukKatalog(produk, "")).toEqual([]);
    expect(cariProdukKatalog(produk, "semen")).toEqual([]);
  });

  it("limit dihormati", () => {
    expect(cariProdukKatalog(produk, "goreng", 1)).toHaveLength(1);
  });
});

describe("cariPelangganKatalog", () => {
  it("query kosong menampilkan semua urut nama", () => {
    expect(cariPelangganKatalog(pelanggan, "").map((c) => c.id)).toEqual([
      "c",
      "b",
      "a",
    ]);
  });

  it("tipe reseller terbawa di hasil", () => {
    const hasil = cariPelangganKatalog(pelanggan, "berkah jaya");
    expect(hasil).toHaveLength(1);
    expect(hasil[0].type).toBe("reseller");
  });
});

describe("parseKatalog", () => {
  it("data rusak menjadi null", () => {
    expect(parseKatalog(null)).toBeNull();
    expect(parseKatalog("bukan json")).toBeNull();
    expect(parseKatalog('{"savedAt":"x"}')).toBeNull();
  });

  it("baris tidak valid dibuang, tipe selain reseller jadi umum", () => {
    const katalog = parseKatalog(
      JSON.stringify({
        savedAt: 123,
        products: [
          { id: "1", name: "A", price: "5000", stock_good: 3, stock_held: 0, eceran: false },
          { name: "tanpa id" },
        ],
        customers: [{ id: "a", name: "X", type: "aneh" }],
      }),
    );
    expect(katalog?.products).toHaveLength(1);
    expect(katalog?.products[0].price).toBe(5000);
    expect(katalog?.customers[0].type).toBe("umum");
  });
});
