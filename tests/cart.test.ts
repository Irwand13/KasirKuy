import { describe, expect, it } from "vitest";
import {
  cekQtyStok,
  cartQty,
  cartSubtotal,
  cartTotal,
  changeAmount,
  isPaidEnough,
  lineSubtotal,
  quickCashAmounts,
  toRpcItems,
  type CartItem,
} from "../src/lib/cart";
import { formatAngka, formatRupiah, parseRupiahInput } from "../src/lib/format";

const item = (patch: Partial<CartItem>): CartItem => ({
  productId: "p1",
  name: "WAROK BIRU 5KG",
  priceMaster: 79000,
  priceSold: 79000,
  qty: 1,
  discountPerUnit: 0,
  stockGood: 924,
  ...patch,
});

describe("keranjang", () => {
  it("harga terkunci ke master, priceSold menyimpang diabaikan", () => {
    const items = [item({ priceSold: 78000, qty: 400 })];
    expect(lineSubtotal(items[0])).toBe(31_600_000);
    expect(cartSubtotal(items)).toBe(31_600_000);
  });

  it("diskon per pcs: 48.000 diskon 1.000 qty 50 = 2.350.000", () => {
    // Koreksi Irwand 2026-12-07: diskon per satuan, bukan total baris.
    const items = [
      item({ name: "Air Mineral 600ML Dus Isi 24", priceMaster: 48000, priceSold: 48000, qty: 50, discountPerUnit: 1000 }),
    ];
    expect(lineSubtotal(items[0])).toBe(2_350_000);
    expect(cartSubtotal(items)).toBe(2_350_000);
    expect(cartTotal(items, 0)).toBe(2_350_000);
  });

  it("total = subtotal - diskon total, tidak negatif", () => {
    const items = [item({ qty: 2 }), item({ productId: "p2", priceMaster: 1000, priceSold: 1000 })];
    expect(cartSubtotal(items)).toBe(159_000);
    expect(cartTotal(items, 9000)).toBe(150_000);
    expect(cartTotal(items, 999_999)).toBe(0);
  });

  it("tot qty menjumlah semua baris", () => {
    expect(cartQty([item({ qty: 400 }), item({ qty: 20 }), item({ qty: 40 })])).toBe(460);
  });

  it("kembalian dan kecukupan bayar", () => {
    expect(changeAmount(100_000, 79_000)).toBe(21_000);
    expect(isPaidEnough(79_000, 79_000)).toBe(true);
    expect(isPaidEnough(78_999, 79_000)).toBe(false);
  });

  it("nominal cepat mulai dari pas lalu pembulatan naik", () => {
    const amounts = quickCashAmounts(78_500);
    expect(amounts[0]).toBe(78_500);
    expect(amounts).toContain(79_000);
    expect(amounts).toContain(80_000);
    expect(amounts.length).toBeLessThanOrEqual(5);
    expect(quickCashAmounts(0)).toEqual([0]);
  });

  it("payload RPC hanya field yang dibutuhkan server", () => {
    // Kolom discount di database = total diskon baris (per pcs x qty).
    expect(toRpcItems([item({ priceSold: 78000, qty: 3, discountPerUnit: 1000 })])).toEqual([
      { product_id: "p1", price_sold: 79000, qty: 3, discount: 3000 },
    ]);
    expect(
      toRpcItems([
        item({ priceMaster: 48000, priceSold: 48000, qty: 50, discountPerUnit: 1000 }),
      ])[0].discount,
    ).toBe(50_000);
  });
});

describe("cekQtyStok terhadap stok", () => {
  it("stok 5 dimasukkan 7 langsung ditolak, qty lama dipertahankan", () => {
    // Dari qty sah 1, input 7 ditolak: qty tetap 1, bukan diclamp ke 5.
    const hasil = cekQtyStok("Cabai Merah 1KG", 7, 5, 1);
    expect(hasil.qty).toBe(1);
    expect(hasil.pesan).toBe("Stok Cabai Merah 1KG sisa 5.");
  });

  it("tambah barang baru melebihi stok ditolak, qty tetap 0", () => {
    const hasil = cekQtyStok("Cabai Merah 1KG", 7, 5);
    expect(hasil.qty).toBe(0);
    expect(hasil.pesan).toBe("Stok Cabai Merah 1KG sisa 5.");
  });

  it("qty dalam stok lolos tanpa pesan, termasuk tepat di stok", () => {
    expect(cekQtyStok("Cabai Merah 1KG", 1, 5)).toEqual({
      qty: 1,
      pesan: null,
    });
    expect(cekQtyStok("Cabai Merah 1KG", 5, 5)).toEqual({
      qty: 5,
      pesan: null,
    });
    // Input dikosongkan sementara tidak memicu pesan stok.
    expect(cekQtyStok("Cabai Merah 1KG", 0, 5)).toEqual({
      qty: 0,
      pesan: null,
    });
  });

  it("tombol + saat sudah mencapai stok ditolak, qty tidak naik", () => {
    const hasil = cekQtyStok("Cabai Merah 1KG", 6, 5, 5);
    expect(hasil.qty).toBe(5);
    expect(hasil.pesan).toBe("Stok Cabai Merah 1KG sisa 5.");
  });

  it("stok habis ditolak, qty 0, warning menyebut sisa 0", () => {
    const hasil = cekQtyStok("Cabai Merah 1KG", 1, 0);
    expect(hasil.qty).toBe(0);
    expect(hasil.pesan).toBe("Stok Cabai Merah 1KG sisa 0 — habis untuk transaksi baru.");
  });

  it("tertahan pending: tersedia 5 dari fisik 105, qty 10 ditolak", () => {
    const hasil = cekQtyStok("Beras", 10, 5, 0, 100);
    expect(hasil.qty).toBe(0);
    expect(hasil.pesan).toBe("Stok Beras sisa 5 (tertahan pending 100).");
  });

  it("mengurangi qty berlebih tetap diterima, pesan tetap tampil", () => {
    const hasil = cekQtyStok("Cabai Merah 1KG", 29, 7, 30);
    expect(hasil.qty).toBe(29);
    expect(hasil.pesan).toMatch(/sisa 7.*kurangi sampai 7/);
    expect(cekQtyStok("Cabai Merah 1KG", 7, 7, 8)).toEqual({
      qty: 7,
      pesan: null,
    });
    // Menambah lagi saat qty sudah di atas stok tetap ditolak.
    const naik = cekQtyStok("Cabai Merah 1KG", 31, 7, 30);
    expect(naik.qty).toBe(30);
    expect(naik.pesan).toBe("Stok Cabai Merah 1KG sisa 7.");
  });
});

describe("format rupiah", () => {
  it("format id-ID tanpa desimal", () => {
    expect(formatAngka(53_660_000)).toBe("53.660.000");
    expect(formatRupiah(79000)).toContain("79.000");
  });

  it("parse input kasir mengambil digit saja", () => {
    expect(parseRupiahInput("78.000")).toBe(78000);
    expect(parseRupiahInput("Rp 1.500.000")).toBe(1_500_000);
    expect(parseRupiahInput("")).toBe(0);
  });
});
