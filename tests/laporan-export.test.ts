import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { isiWorkbookLaporan } from "../src/lib/laporan-export";
import { ringkasanLaba } from "../src/lib/laba";
import type { Transaction } from "../src/lib/types";

function tx(partial: Partial<Transaction>): Transaction {
  return {
    id: "1",
    invoice_no: "PJF1-261211-00001",
    user_id: "u1",
    customer_id: null,
    status: "completed",
    subtotal: 100000,
    discount_total: 5000,
    total: 95000,
    paid: 100000,
    change_amount: 5000,
    payment_method: "tunai",
    created_at: "2026-12-11T02:00:00Z",
    completed_at: "2026-12-11T02:00:00Z",
    customers: { name: "=Budi", type: "umum" },
    profiles: { name: "Irwand" },
    transaction_items: [
      {
        id: "i1",
        transaction_id: "1",
        product_id: "p1",
        product_name: "Beras Premium",
        price_master: 100000,
        price_sold: 100000,
        cost_price: 80000,
        qty: 1,
        discount: 0,
        subtotal: 100000,
      },
    ],
    ...partial,
  } as Transaction;
}

describe("export Excel laporan keuangan", () => {
  it("isi file sama dengan data layar, rupiah sebagai angka", async () => {
    const selesai = [tx({})];
    const voids = [tx({ id: "2", status: "void", total: 50000 })];
    const wb = new ExcelJS.Workbook();
    isiWorkbookLaporan(wb, {
      labelRentang: "11 Des 2026",
      selesai,
      voids,
      omzet: 95000,
      totQty: 1,
      perMetode: new Map([
        ["tunai", { jumlah: 1, nilai: 95000 }],
        ["transfer", { jumlah: 0, nilai: 0 }],
        ["edc", { jumlah: 0, nilai: 0 }],
      ]),
      perKasir: [["Irwand", { jumlah: 1, nilai: 95000 }]],
      terlaris: [{ nama: "Beras Premium", qty: 1, nilai: 100000 }],
      laba: ringkasanLaba(selesai),
      nilaiVoid: 50000,
    });

    // Tulis lalu baca ulang seperti file .xlsx yang diunduh.
    const buffer = await wb.xlsx.writeBuffer();
    const baca = new ExcelJS.Workbook();
    await baca.xlsx.load(buffer as ArrayBuffer);

    expect(baca.worksheets.map((ws) => ws.name)).toEqual([
      "Ringkasan",
      "Transaksi",
      "Produk Terlaris",
      "Laba per Produk",
    ]);

    const ringkasan = baca.worksheets.find((ws) => ws.name === "Ringkasan")!;
    // Baris 3 = Omzet: jumlah transaksi dan nilai harus angka.
    expect(ringkasan.getCell("B3").value).toBe(1);
    expect(ringkasan.getCell("C3").value).toBe(95000);
    expect(typeof ringkasan.getCell("C3").value).toBe("number");

    const transaksi = baca.worksheets.find((ws) => ws.name === "Transaksi")!;
    expect(transaksi.getCell("A2").value).toBe("PJF1-261211-00001");
    // Nama pelanggan diawali "=" dinetralkan, bukan rumus.
    expect(transaksi.getCell("C2").value).toBe("'=Budi");
    expect(transaksi.getCell("H2").value).toBe(95000);
    expect(typeof transaksi.getCell("H2").value).toBe("number");
    // Laba transaksi: (100000-80000) - diskon total 5000.
    expect(transaksi.getCell("K2").value).toBe(15000);

    const laba = baca.worksheets.find((ws) => ws.name === "Laba per Produk")!;
    expect(laba.getCell("A2").value).toBe("Beras Premium");
    expect(laba.getCell("E2").value).toBe(20000);
    // Baris terakhir laba bersih.
    const barisTerakhir = laba.rowCount;
    expect(laba.getCell(`A${barisTerakhir}`).value).toBe("Laba bersih");
    expect(laba.getCell(`E${barisTerakhir}`).value).toBe(15000);
  });
});
