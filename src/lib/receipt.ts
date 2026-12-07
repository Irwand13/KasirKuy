import { formatAngka, formatTanggalJam } from "./format";
import type { StoreSettings, Transaction } from "./types";

// Format struk teks monospace untuk printer dot matrix Epson TM-U220B:
// kertas roll 76mm, area cetak ±63mm, Font A = 40 kolom karakter.
// Semua baris dirancang pas dalam jumlah kolom, bukan lebar fleksibel,
// supaya hasil cetak rapi dan pratinjau di layar sama persis.

export interface ReceiptData {
  invoiceNo: string;
  customerName: string;
  cashierName: string;
  dateIso: string;
  items: {
    name: string;
    priceSold: number;
    qty: number;
    discount: number;
    subtotal: number;
  }[];
  subtotal: number;
  discountTotal: number;
  total: number;
  // null = data bayar tidak tercatat (transaksi lama/void): struk
  // menampilkan "-" apa adanya, bukan 0 yang menyesatkan.
  paid: number | null;
  change: number | null;
}

// Data struk dari transaksi tersimpan (cetak ulang Riwayat). Bentuknya
// sama persis dengan data struk checkout supaya byte ESC/POS kedua
// jalur identik untuk transaksi yang sama.
export function receiptDataDariTransaksi(tx: Transaction): ReceiptData {
  return {
    invoiceNo: tx.invoice_no ?? "-",
    customerName: tx.customers?.name ?? "Umum",
    cashierName: tx.profiles?.name ?? "-",
    dateIso: tx.completed_at ?? tx.created_at,
    items: (tx.transaction_items ?? []).map((i) => ({
      name: i.product_name,
      priceSold: i.price_sold,
      qty: i.qty,
      discount: i.discount,
      subtotal: i.subtotal,
    })),
    subtotal: tx.subtotal,
    discountTotal: tx.discount_total,
    total: tx.total,
    // paid/change_amount memang tersimpan di transaksi (RPC checkout
    // menulis keduanya). paid 0 pada transaksi selesai berarti data
    // bayar tidak tercatat, jadi tampilkan "-" bukan 0.
    paid: tx.paid > 0 ? tx.paid : null,
    change: tx.paid > 0 ? tx.change_amount : null,
  };
}

export interface ReceiptLine {
  text: string;
  bold?: boolean;
  // Huruf lebih besar (nama toko, TOTAL): lebar karakternya ikut membesar,
  // jadi barisnya dirancang dengan kolom efektif yang lebih sedikit.
  big?: boolean;
  // Baris tengah (kop, INVOICE, footer): ESC/POS memakai perintah
  // justification ESC a 1 supaya printer sendiri yang menengahkan,
  // bukan mengandalkan spasi awal yang lebarnya berubah mengikuti
  // mode huruf dobel. Teks tetap dipadatkan centerLine untuk
  // pratinjau/browser.
  align?: "center";
}

// Rasio ukuran huruf besar terhadap huruf biasa di CSS print.
export const RECEIPT_BIG_SCALE = 4 / 3;

export function bigColumns(
  columns: number,
  scale: number = RECEIPT_BIG_SCALE,
): number {
  return Math.max(10, Math.floor(columns / scale));
}

// Potong teks jadi baris-baris selebar kolom, utamakan batas kata.
export function wrapText(text: string, columns: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (word.length > columns) {
      if (current) lines.push(current);
      for (let i = 0; i < word.length; i += columns) {
        const chunk = word.slice(i, i + columns);
        if (chunk.length === columns) lines.push(chunk);
        else current = chunk;
      }
      if (word.length % columns === 0) current = "";
      continue;
    }
    if (current === "") current = word;
    else if (current.length + 1 + word.length <= columns) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

export function centerLine(text: string, columns: number): string {
  const trimmed = text.slice(0, columns);
  const left = Math.floor((columns - trimmed.length) / 2);
  const right = columns - trimmed.length - left;
  return " ".repeat(left) + trimmed + " ".repeat(right);
}

// Label rata kiri, nilai rata kanan, total tepat selebar kolom.
// Label yang kepanjangan dibungkus; nilai menempel di baris terakhir
// bila muat, kalau tidak nilai turun ke baris sendiri rata kanan.
export function rowLines(
  label: string,
  value: string,
  columns: number,
): string[] {
  if (label.length + 1 + value.length <= columns) {
    return [label + " ".repeat(columns - label.length - value.length) + value];
  }
  const wrapped = wrapText(label, columns);
  const valueLines = wrapText(value, columns);
  const last = wrapped[wrapped.length - 1];
  if (valueLines.length === 1 && last.length + 1 + value.length <= columns) {
    wrapped[wrapped.length - 1] =
      last + " ".repeat(columns - last.length - value.length) + value;
  } else {
    for (const chunk of valueLines) wrapped.push(chunk.padStart(columns));
  }
  return wrapped;
}

export function buildReceiptLines(
  settings: StoreSettings,
  data: ReceiptData,
  // ESC/POS memakai huruf dobel lebar+tinggi (ESC ! TM-U220), jadi
  // bigScale 2. Browser print memakai skala RECEIPT_BIG_SCALE.
  opts?: { bigScale?: number },
): ReceiptLine[] {
  const columns = settings.receipt_columns;
  const bigCols = bigColumns(columns, opts?.bigScale);
  const lines: ReceiptLine[] = [];
  const push = (text: string, opts?: Partial<ReceiptLine>) =>
    lines.push({ text, ...opts });
  const separator = () => push("-".repeat(columns));

  // Kop: nama toko huruf besar tebal, alamat/telepon normal.
  for (const line of wrapText(settings.store_name, bigCols)) {
    push(centerLine(line, bigCols), { bold: true, big: true, align: "center" });
  }
  for (const line of wrapText(settings.store_address, columns)) {
    push(centerLine(line, columns), { align: "center" });
  }
  if (settings.store_phone) {
    push(centerLine(settings.store_phone, columns), { align: "center" });
  }
  push(centerLine("INVOICE", columns), { bold: true, align: "center" });
  for (const line of rowLines(data.invoiceNo, data.customerName, columns)) {
    push(line);
  }
  for (const line of rowLines(
    data.cashierName,
    formatTanggalJam(data.dateIso),
    columns,
  )) {
    push(line);
  }
  separator();

  for (const item of data.items) {
    for (const line of wrapText(item.name, columns)) push(line);
    const detail = `  ${formatAngka(item.priceSold)} x ${formatAngka(item.qty)}`;
    for (const line of rowLines(
      detail,
      formatAngka(item.priceSold * item.qty),
      columns,
    )) {
      push(line);
    }
    if (item.discount > 0) {
      for (const line of rowLines(
        "  Diskon:",
        `(${formatAngka(item.discount)})`,
        columns,
      )) {
        push(line);
      }
    }
  }
  separator();

  const totQty = data.items.reduce((sum, i) => sum + i.qty, 0);
  for (const line of rowLines("Sub Total :", formatAngka(data.subtotal), columns)) {
    push(line);
  }
  for (const line of rowLines("Tot Qty :", formatAngka(totQty), columns)) {
    push(line);
  }
  if (data.discountTotal > 0) {
    for (const line of rowLines("Diskon :", formatAngka(data.discountTotal), columns)) {
      push(line);
    }
  }
  for (const line of rowLines("TOTAL :", formatAngka(data.total), bigCols)) {
    push(line, { bold: true, big: true });
  }
  for (const line of rowLines(
    "BAYAR :",
    data.paid === null ? "-" : formatAngka(data.paid),
    columns,
  )) {
    push(line);
  }
  for (const line of rowLines(
    "KEMBALI :",
    data.change === null ? "-" : formatAngka(data.change),
    columns,
  )) {
    push(line);
  }
  separator();

  for (const footer of [settings.receipt_footer_1, settings.receipt_footer_2]) {
    if (!footer) continue;
    for (const line of wrapText(footer, columns)) {
      push(centerLine(line, columns), { align: "center" });
    }
  }
  return lines;
}
