import type { Workbook } from "exceljs";
import { tebalkanHeader, teksAmanExcel } from "./excel";
import { formatTanggalJam } from "./format";
import { labaItem, type RingkasanLaba } from "./laba";
import type { PaymentMethod, Transaction } from "./types";

export const LABEL_METODE: Record<PaymentMethod, string> = {
  tunai: "Tunai",
  transfer: "Transfer",
  edc: "EDC",
};

export const METODE: PaymentMethod[] = ["tunai", "transfer", "edc"];

export interface AgregatLaporan {
  jumlah: number;
  nilai: number;
}

export interface DataLaporan {
  labelRentang: string;
  selesai: Transaction[];
  voids: Transaction[];
  omzet: number;
  totQty: number;
  perMetode: Map<PaymentMethod, AgregatLaporan>;
  perKasir: [string, AgregatLaporan][];
  terlaris: { nama: string; qty: number; nilai: number }[];
  laba: RingkasanLaba;
  nilaiVoid: number;
}

// Isi workbook laporan keuangan dari data yang sama persis dengan yang
// tampil di layar untuk rentang terpilih. Angka rupiah ditulis sebagai
// angka (bukan teks) supaya bisa dijumlah lagi di Excel.
export function isiWorkbookLaporan(wb: Workbook, d: DataLaporan): void {
  const wsRingkasan = wb.addWorksheet("Ringkasan");
  wsRingkasan.columns = [
    { header: "keterangan", key: "keterangan", width: 36 },
    { header: "jumlah_transaksi", key: "jumlah", width: 18 },
    { header: "nilai", key: "nilai", width: 18 },
  ];
  tebalkanHeader(wsRingkasan, 3);
  const barisRingkasan: (string | number)[][] = [
    ["Rentang", "", d.labelRentang],
    ["Omzet", d.selesai.length, d.omzet],
    ["Modal terjual", "", d.laba.modal],
    ["Laba item", "", d.laba.labaItem],
    ["Diskon total transaksi", "", d.laba.diskonTotal],
    ["Laba bersih", "", d.laba.laba],
    ["Total qty terjual", "", d.totQty],
    ...METODE.map((m) => {
      const agg = d.perMetode.get(m) ?? { jumlah: 0, nilai: 0 };
      return [`Metode ${LABEL_METODE[m]}`, agg.jumlah, agg.nilai];
    }),
    ...d.perKasir.map(([kasir, agg]) => [
      `Kasir ${kasir}`,
      agg.jumlah,
      agg.nilai,
    ]),
    ["Transaksi void (tidak masuk omzet)", d.voids.length, d.nilaiVoid],
  ];
  for (const baris of barisRingkasan) {
    const row = wsRingkasan.addRow(baris);
    row.getCell(3).numFmt = "#,##0";
  }

  const wsTx = wb.addWorksheet("Transaksi");
  wsTx.columns = [
    { header: "invoice", key: "invoice", width: 20 },
    { header: "waktu", key: "waktu", width: 22 },
    { header: "pelanggan", key: "pelanggan", width: 24 },
    { header: "kasir", key: "kasir", width: 18 },
    { header: "metode", key: "metode", width: 12 },
    { header: "subtotal", key: "subtotal", width: 14 },
    { header: "diskon", key: "diskon", width: 14 },
    { header: "total", key: "total", width: 14 },
    { header: "bayar", key: "bayar", width: 14 },
    { header: "kembali", key: "kembali", width: 14 },
    { header: "laba", key: "laba", width: 14 },
  ];
  tebalkanHeader(wsTx, 11);
  for (const tx of d.selesai) {
    const row = wsTx.addRow([
      tx.invoice_no ?? "",
      tx.completed_at ? formatTanggalJam(tx.completed_at) : "",
      teksAmanExcel(tx.customers?.name ?? "Umum"),
      teksAmanExcel(tx.profiles?.name ?? ""),
      tx.payment_method ? LABEL_METODE[tx.payment_method] : "",
      tx.subtotal,
      tx.discount_total,
      tx.total,
      tx.paid,
      tx.change_amount,
      (tx.transaction_items ?? []).reduce(
        (sum, item) => sum + labaItem(item),
        0,
      ) - tx.discount_total,
    ]);
    for (let c = 6; c <= 11; c++) row.getCell(c).numFmt = "#,##0";
  }

  const wsTerlaris = wb.addWorksheet("Produk Terlaris");
  wsTerlaris.columns = [
    { header: "produk", key: "produk", width: 36 },
    { header: "qty", key: "qty", width: 12 },
    { header: "nilai", key: "nilai", width: 18 },
  ];
  tebalkanHeader(wsTerlaris, 3);
  for (const p of d.terlaris) {
    const row = wsTerlaris.addRow([teksAmanExcel(p.nama), p.qty, p.nilai]);
    row.getCell(3).numFmt = "#,##0";
  }

  const wsLaba = wb.addWorksheet("Laba per Produk");
  wsLaba.columns = [
    { header: "produk", key: "produk", width: 36 },
    { header: "qty", key: "qty", width: 12 },
    { header: "omzet", key: "omzet", width: 18 },
    { header: "modal", key: "modal", width: 18 },
    { header: "laba", key: "laba", width: 18 },
  ];
  tebalkanHeader(wsLaba, 5);
  for (const p of d.laba.perProduk) {
    const row = wsLaba.addRow([
      teksAmanExcel(p.nama),
      p.qty,
      p.omzet,
      p.modal,
      p.laba,
    ]);
    for (let c = 3; c <= 5; c++) row.getCell(c).numFmt = "#,##0";
  }
  const rowDiskon = wsLaba.addRow([
    "Diskon total transaksi",
    "",
    "",
    "",
    -d.laba.diskonTotal,
  ]);
  rowDiskon.getCell(5).numFmt = "#,##0";
  const rowLaba = wsLaba.addRow([
    "Laba bersih",
    "",
    d.omzet,
    d.laba.modal,
    d.laba.laba,
  ]);
  for (let c = 3; c <= 5; c++) rowLaba.getCell(c).numFmt = "#,##0";
}
