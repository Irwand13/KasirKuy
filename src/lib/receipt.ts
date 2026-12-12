import { formatAngka, formatTanggalJam } from "./format";
import type {
  StoreSettings,
  Transaction,
  UkuranHurufNota,
} from "./types";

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
    // Total diskon baris (diskon per pcs x qty), sama seperti kolom
    // discount di database.
    discount: number;
    // Diskon per satuan bila diketahui persis; struk menampilkannya
    // di label supaya pelanggan melihat potongan per pcs-nya.
    discountPerUnit?: number;
    subtotal: number;
  }[];
  subtotal: number;
  discountTotal: number;
  total: number;
  paid: number;
  change: number;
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
      // Per pcs hanya ditampilkan bila totalnya habis dibagi qty;
      // data lama yang tidak habis dibagi tampil sebagai total saja.
      discountPerUnit:
        i.qty > 1 && i.discount > 0 && i.discount % i.qty === 0
          ? i.discount / i.qty
          : undefined,
      subtotal: i.subtotal,
    })),
    subtotal: tx.subtotal,
    discountTotal: tx.discount_total,
    total: tx.total,
    paid: tx.paid,
    change: tx.change_amount,
  };
}

export interface ReceiptLine {
  text: string;
  bold?: boolean;
  size?: UkuranHurufNota;
}

// Kolom efektif per ukuran huruf di TM-U220B kertas 76mm:
// normal = Font B 40 kolom, besar = Font A 33 kolom,
// sangat besar = Font B dobel lebar+tinggi 20 kolom. Baris selalu
// diformat ulang selebar kolom efektifnya supaya tidak meluber.
export function kolomUntukUkuran(
  ukuran: UkuranHurufNota,
  kolomNormal: number,
): number {
  if (ukuran === "besar") return Math.max(20, Math.round((kolomNormal * 33) / 40));
  if (ukuran === "sangat_besar")
    return Math.max(20, Math.round((kolomNormal * 33) / 40));
  return kolomNormal;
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

// Tata letak murni pad spasi dalam kolom efektif tiap ukuran huruf.
// Justification (ESC a) tidak dipakai; tata letak cukup pad spasi.
// Ukuran besar/sangat besar diformat ulang dengan kolom lebih sedikit
// (lihat kolomUntukUkuran) supaya baris tidak menggeser baris lain.
export function buildReceiptLines(
  settings: StoreSettings,
  data: ReceiptData,
  opsi?: { lewatiKop?: boolean },
): ReceiptLine[] {
  const columns = settings.receipt_columns;
  const lines: ReceiptLine[] = [];
  const push = (text: string, opts?: Partial<ReceiptLine>) =>
    lines.push({ text, ...opts });
  const separator = () => push("-".repeat(columns));
  const kolom = (ukuran: UkuranHurufNota) => kolomUntukUkuran(ukuran, columns);
  const tengah = (
    teks: string,
    ukuran: UkuranHurufNota,
    bold = false,
  ) => {
    for (const line of wrapText(teks, kolom(ukuran))) {
      push(centerLine(line, kolom(ukuran)), { bold, size: ukuran });
    }
  };
  const pasangan = (
    label: string,
    nilai: string,
    ukuran: UkuranHurufNota,
    bold = false,
  ) => {
    for (const line of rowLines(label, nilai, kolom(ukuran))) {
      push(line, { bold, size: ukuran });
    }
  };

  // Kop meniru nota program lama: nama toko dan INVOICE besar,
  // header bebas, alamat (huruf kapital), dan telepon ukuran normal.
  // lewatiKop dipakai nota titipan yang kopnya sudah tercetak di
  // ujung nota sebelumnya (hemat kertas, lihat escpos.ts).
  if (!opsi?.lewatiKop) lines.push(...buildKopLines(settings));
  pasangan(data.invoiceNo, data.customerName, "normal");
  pasangan(data.cashierName, formatTanggalJam(data.dateIso), "normal");
  separator();

  const ukuranItem = settings.receipt_font_items;
  for (const item of data.items) {
    for (const line of wrapText(item.name, kolom(ukuranItem))) {
      push(line, { size: ukuranItem });
    }
    const detail = `  ${formatAngka(item.priceSold)} x ${formatAngka(item.qty)}`;
    pasangan(detail, formatAngka(item.priceSold * item.qty), ukuranItem);
    if (item.discount > 0) {
      const label =
        item.discountPerUnit && item.qty > 1
          ? `  Diskon ${formatAngka(item.discountPerUnit)}/pcs:`
          : "  Diskon:";
      pasangan(label, `(${formatAngka(item.discount)})`, ukuranItem);
    }
  }
  separator();

  const ukuranTotal = settings.receipt_font_total;
  const totQty = data.items.reduce((sum, i) => sum + i.qty, 0);
  // Meniru nota lama: hanya baris TOTAL yang besar, rincian lain normal.
  pasangan("Sub Total :", formatAngka(data.subtotal), "normal");
  pasangan("Tot Qty :", formatAngka(totQty), "normal");
  if (data.discountTotal > 0) {
    pasangan("Diskon :", formatAngka(data.discountTotal), "normal");
  }
  pasangan("TOTAL :", formatAngka(data.total), ukuranTotal, true);
  pasangan("BAYAR :", formatAngka(data.paid), "normal");
  pasangan("KEMBALI :", formatAngka(data.change), "normal");
  separator();

  for (const footer of [settings.receipt_footer_1, settings.receipt_footer_2]) {
    if (footer) tengah(footer, "normal");
  }
  return lines;
}

// Kop statis nota: nama toko, header bebas, alamat, telepon, INVOICE.
// Dipakai awal nota dan dicetak duluan di ujung nota titipan
// sebelumnya supaya ruang umpan pisau tidak kosong.
export function buildKopLines(settings: StoreSettings): ReceiptLine[] {
  const columns = settings.receipt_columns;
  const lines: ReceiptLine[] = [];
  const tengah = (teks: string, ukuran: UkuranHurufNota, bold = false) => {
    const kolom = kolomUntukUkuran(ukuran, columns);
    for (const line of wrapText(teks, kolom)) {
      lines.push({ text: centerLine(line, kolom), bold, size: ukuran });
    }
  };
  tengah(settings.store_name, settings.receipt_font_header, true);
  for (const header of [settings.receipt_header_1, settings.receipt_header_2]) {
    if (header) tengah(header, "normal");
  }
  if (settings.store_address)
    tengah(settings.store_address.toUpperCase(), "normal");
  if (settings.store_phone) tengah(settings.store_phone, "normal");
  tengah(
    settings.receipt_font_header === "sangat_besar" ? "I N V O I C E" : "INVOICE",
    settings.receipt_font_header,
    true,
  );
  return lines;
}

// Sidik jari kop untuk penanda "kop sudah tercetak" di perangkat toko.
export function sidikKop(settings: StoreSettings): string {
  return JSON.stringify([
    settings.store_name,
    settings.receipt_header_1,
    settings.receipt_header_2,
    settings.store_address,
    settings.store_phone,
    settings.receipt_font_header,
    settings.receipt_columns,
  ]);
}
