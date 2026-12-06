import { describe, expect, it } from "vitest";
import { labaItem, marginProduk, ringkasanLaba } from "../src/lib/laba";
import type { Transaction } from "../src/lib/types";

function tx(partial: Partial<Transaction>): Transaction {
  return {
    id: "tx",
    invoice_no: "PJF1-261206-00001",
    user_id: "u",
    customer_id: null,
    status: "completed",
    subtotal: 0,
    discount_total: 0,
    total: 0,
    paid: 0,
    change_amount: 0,
    payment_method: "tunai",
    created_at: "2026-12-06T00:00:00Z",
    completed_at: "2026-12-06T00:00:00Z",
    transaction_items: [],
    ...partial,
  };
}

describe("labaItem", () => {
  it("harga nego dan diskon item mengurangi laba", () => {
    // Jual nego 78.000, beli 70.000, qty 10, diskon item 2.000.
    expect(
      labaItem({ price_sold: 78000, cost_price: 70000, qty: 10, discount: 2000 }),
    ).toBe(78000);
  });

  it("rugi bila harga jual di bawah harga beli", () => {
    expect(
      labaItem({ price_sold: 65000, cost_price: 70000, qty: 2, discount: 0 }),
    ).toBe(-10000);
  });
});

describe("ringkasanLaba", () => {
  it("diskon total dikurangkan, void diabaikan, per produk teragregat", () => {
    const r = ringkasanLaba([
      tx({
        discount_total: 4000,
        transaction_items: [
          {
            id: "1", transaction_id: "tx", product_id: "biru",
            product_name: "WAROK BIRU 5KG", price_master: 79000,
            price_sold: 78000, cost_price: 70000, qty: 10,
            discount: 0, subtotal: 780000,
          },
          {
            id: "2", transaction_id: "tx", product_id: "hijau",
            product_name: "WAROK HIJAU 25KG", price_master: 363000,
            price_sold: 363000, cost_price: 340000, qty: 2,
            discount: 2000, subtotal: 724000,
          },
        ],
      }),
      tx({
        status: "void",
        discount_total: 999999,
        transaction_items: [
          {
            id: "3", transaction_id: "tx", product_id: "biru",
            product_name: "WAROK BIRU 5KG", price_master: 79000,
            price_sold: 79000, cost_price: 70000, qty: 5,
            discount: 0, subtotal: 395000,
          },
        ],
      }),
    ]);
    // Item: (78-70)*10 + ((363-340)*2 - 2) ribu = 80.000 + 44.000.
    expect(r.labaItem).toBe(124000);
    expect(r.diskonTotal).toBe(4000);
    expect(r.laba).toBe(120000);
    expect(r.modal).toBe(70000 * 10 + 340000 * 2);
    expect(r.perProduk.map((p) => p.nama)).toEqual([
      "WAROK BIRU 5KG",
      "WAROK HIJAU 25KG",
    ]);
    expect(r.perProduk[0]).toMatchObject({
      qty: 10, omzet: 780000, modal: 700000, laba: 80000,
    });
  });

  it("transaksi lama cost_price 0: laba sebesar omzet item", () => {
    const r = ringkasanLaba([
      tx({
        transaction_items: [
          {
            id: "1", transaction_id: "tx", product_id: "biru",
            product_name: "WAROK BIRU 5KG", price_master: 79000,
            price_sold: 79000, cost_price: 0, qty: 1,
            discount: 0, subtotal: 79000,
          },
        ],
      }),
    ]);
    expect(r.laba).toBe(79000);
    expect(r.modal).toBe(0);
  });
});

describe("marginProduk", () => {
  it("margin dan persen terhadap harga jual", () => {
    expect(marginProduk(79000, 70000)).toEqual({
      margin: 9000,
      persen: (9000 / 79000) * 100,
    });
  });

  it("harga jual 0 persennya null", () => {
    expect(marginProduk(0, 70000).persen).toBeNull();
  });
});
