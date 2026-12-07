import { describe, expect, it } from "vitest";
import {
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
  discount: 0,
  stockGood: 924,
  ...patch,
});

describe("keranjang", () => {
  it("harga terkunci ke master, priceSold menyimpang diabaikan", () => {
    const items = [item({ priceSold: 78000, qty: 400 })];
    expect(lineSubtotal(items[0])).toBe(31_600_000);
    expect(cartSubtotal(items)).toBe(31_600_000);
  });

  it("diskon item mengurangi subtotal baris", () => {
    const items = [
      item({ name: "WAROK HIJAU 25KG", priceMaster: 363000, priceSold: 363000, qty: 20, discount: 2000 }),
    ];
    expect(lineSubtotal(items[0])).toBe(7_260_000 - 2000);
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
    expect(toRpcItems([item({ priceSold: 78000, qty: 3, discount: 1000 })])).toEqual([
      { product_id: "p1", price_sold: 79000, qty: 3, discount: 1000 },
    ]);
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
