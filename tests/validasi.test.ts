import { describe, expect, it } from "vitest";
import { validateCart, type CartItem } from "../src/lib/cart";
import { pesanError } from "../src/lib/errors";
import { teksAmanExcel } from "../src/lib/excel";

const item = (patch: Partial<CartItem>): CartItem => ({
  productId: "p1",
  name: "WAROK BIRU 5KG",
  priceMaster: 79000,
  priceSold: 79000,
  qty: 1,
  discount: 0,
  stockGood: 924,
  ...patch,
});

describe("validateCart", () => {
  it("keranjang normal lolos, termasuk diskon penuh reseller (bonus)", () => {
    expect(validateCart([item({ qty: 2 })], 0)).toBeNull();
    expect(
      validateCart([item({ qty: 1, discount: 79000 })], 0, "reseller"),
    ).toBeNull();
  });

  it("diskon hanya untuk reseller", () => {
    const pesan = /Diskon hanya berlaku untuk pelanggan reseller/;
    // Umum: diskon item dan diskon total sama-sama ditolak.
    expect(validateCart([item({ discount: 1000 })], 0, "umum")).toMatch(pesan);
    expect(validateCart([item({})], 1000, "umum")).toMatch(pesan);
    // Default tanpa tipe = umum (aman).
    expect(validateCart([item({ discount: 1000 })], 0)).toMatch(pesan);
    // Reseller: keduanya lolos.
    expect(validateCart([item({ discount: 1000 })], 0, "reseller")).toBeNull();
    expect(validateCart([item({})], 1000, "reseller")).toBeNull();
    // Umum tanpa diskon lolos.
    expect(validateCart([item({})], 0, "umum")).toBeNull();
  });

  it("harga menyimpang dari master ditolak, potongan lewat diskon", () => {
    expect(validateCart([item({ priceSold: 78000 })], 0)).toMatch(/terkunci/);
    expect(validateCart([item({ priceSold: 0 })], 0)).toMatch(/terkunci/);
    expect(
      validateCart([item({ discount: 1000 })], 0, "reseller"),
    ).toBeNull();
  });

  it("qty 0, negatif, dan desimal ditolak", () => {
    expect(validateCart([item({ qty: 0 })], 0)).toMatch(/Qty/);
    expect(validateCart([item({ qty: -2 })], 0)).toMatch(/Qty/);
    expect(validateCart([item({ qty: 1.5 })], 0)).toMatch(/Qty/);
  });

  it("diskon item dan diskon total melebihi nilai ditolak", () => {
    expect(validateCart([item({ discount: 80000 })], 0, "reseller")).toMatch(
      /Diskon/,
    );
    expect(validateCart([item({})], 80000, "reseller")).toMatch(
      /Diskon total/,
    );
    expect(validateCart([item({})], -1000)).toMatch(/negatif/);
  });
});

describe("pesanError", () => {
  it("error embed PostgREST jadi pesan umum, bukan mentah", () => {
    const mentah =
      "Could not embed because more than one relationship was found for 'transactions' and 'profiles'";
    expect(pesanError({ message: mentah })).toMatch(/Data gagal dimuat/);
    expect(pesanError({ message: mentah })).not.toMatch(/embed/);
  });

  it("error jaringan jadi pesan koneksi yang jelas", () => {
    expect(pesanError(new Error("Failed to fetch"))).toMatch(/Koneksi/);
    expect(pesanError({ message: "fetch failed" })).toMatch(/Koneksi/);
  });

  it("error bisnis RPC diteruskan apa adanya", () => {
    expect(
      pesanError({ message: "Stok WAROK tidak cukup: tersedia 2, diminta 5" }),
    ).toBe("Stok WAROK tidak cukup: tersedia 2, diminta 5");
  });

  it("sesi kedaluwarsa diarahkan login ulang", () => {
    expect(pesanError({ message: "JWT expired" })).toMatch(/Sesi login/);
  });
});

describe("teksAmanExcel", () => {
  it("teks diawali karakter rumus dinetralkan", () => {
    expect(teksAmanExcel("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)");
    expect(teksAmanExcel("+62-812")).toBe("'+62-812");
    expect(teksAmanExcel("@nama")).toBe("'@nama");
  });

  it("teks biasa tidak berubah", () => {
    expect(teksAmanExcel("WAROK BIRU 5KG")).toBe("WAROK BIRU 5KG");
    expect(teksAmanExcel("")).toBe("");
  });
});
