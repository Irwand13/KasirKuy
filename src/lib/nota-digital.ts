import { formatAngka, formatTanggalJam } from "./format";
import type { ReceiptData } from "./receipt";
import type { StoreSettings, UkuranHurufNota } from "./types";

const SKALA: Record<UkuranHurufNota, number> = {
  normal: 1,
  besar: 1.2,
  sangat_besar: 1.6,
};

// Nota digital PNG untuk dikirim ke pelanggan (WhatsApp). Datanya
// ReceiptData yang sama dengan struk cetak; gambarnya digambar ulang
// dengan canvas bawaan browser, tanpa library tambahan.

export function namaFileNota(invoiceNo: string): string {
  const aman = invoiceNo.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return `nota-${aman || "transaksi"}.png`;
}

type BarisNota =
  | { jenis: "kop"; teks: string; skala?: number }
  | { jenis: "tengah"; teks: string; tebal?: boolean; skala?: number }
  | { jenis: "pasangan"; kiri: string; kanan: string; tebal?: boolean; besar?: boolean; skala?: number }
  | { jenis: "item"; teks: string; skala?: number }
  | { jenis: "garis" }
  | { jenis: "jarak"; tinggi: number };

// Susunan baris nota; dipisah dari gambar canvas supaya isinya bisa
// dites tanpa browser.
export function barisNotaDigital(
  settings: StoreSettings,
  data: ReceiptData,
): BarisNota[] {
  const skalaHeader = SKALA[settings.receipt_font_header];
  const skalaItem = SKALA[settings.receipt_font_items];
  const skalaTotal = SKALA[settings.receipt_font_total];
  const baris: BarisNota[] = [
    { jenis: "kop", teks: settings.store_name, skala: skalaHeader },
  ];
  for (const header of [settings.receipt_header_1, settings.receipt_header_2]) {
    if (header) baris.push({ jenis: "tengah", teks: header, skala: skalaHeader });
  }
  if (settings.store_address)
    baris.push({ jenis: "tengah", teks: settings.store_address, skala: skalaHeader });
  if (settings.store_phone)
    baris.push({ jenis: "tengah", teks: settings.store_phone, skala: skalaHeader });
  baris.push({ jenis: "jarak", tinggi: 10 });
  baris.push({ jenis: "tengah", teks: "INVOICE", tebal: true, skala: skalaHeader });
  baris.push({ jenis: "garis" });
  baris.push({ jenis: "pasangan", kiri: data.invoiceNo, kanan: data.customerName });
  baris.push({
    jenis: "pasangan",
    kiri: data.cashierName,
    kanan: formatTanggalJam(data.dateIso),
  });
  baris.push({ jenis: "garis" });

  for (const item of data.items) {
    baris.push({ jenis: "item", teks: item.name, skala: skalaItem });
    baris.push({
      jenis: "pasangan",
      kiri: `  ${formatAngka(item.priceSold)} x ${formatAngka(item.qty)}`,
      kanan: formatAngka(item.priceSold * item.qty),
      skala: skalaItem,
    });
    if (item.discount > 0) {
      baris.push({
        jenis: "pasangan",
        kiri:
          item.discountPerUnit && item.qty > 1
            ? `  Diskon ${formatAngka(item.discountPerUnit)}/pcs:`
            : "  Diskon:",
        kanan: `(${formatAngka(item.discount)})`,
        skala: skalaItem,
      });
    }
  }
  baris.push({ jenis: "garis" });

  const totQty = data.items.reduce((sum, i) => sum + i.qty, 0);
  baris.push({ jenis: "pasangan", kiri: "Sub Total :", kanan: formatAngka(data.subtotal), skala: skalaTotal });
  baris.push({ jenis: "pasangan", kiri: "Tot Qty :", kanan: formatAngka(totQty), skala: skalaTotal });
  if (data.discountTotal > 0)
    baris.push({
      jenis: "pasangan",
      kiri: "Diskon :",
      kanan: formatAngka(data.discountTotal),
      skala: skalaTotal,
    });
  baris.push({
    jenis: "pasangan",
    kiri: "TOTAL :",
    kanan: formatAngka(data.total),
    tebal: true,
    besar: true,
    skala: skalaTotal,
  });
  baris.push({ jenis: "pasangan", kiri: "BAYAR :", kanan: formatAngka(data.paid), skala: skalaTotal });
  baris.push({ jenis: "pasangan", kiri: "KEMBALI :", kanan: formatAngka(data.change), skala: skalaTotal });
  baris.push({ jenis: "garis" });

  for (const footer of [settings.receipt_footer_1, settings.receipt_footer_2]) {
    if (footer) baris.push({ jenis: "tengah", teks: footer });
  }
  return baris;
}

const LEBAR = 720;
const PADDING = 44;
const FONT = '"Plus Jakarta Sans", Inter, system-ui, sans-serif';
const FONT_ANGKA = 'Inter, system-ui, sans-serif';

// Bungkus teks selebar area nota memakai ukuran font aktif di ctx.
function bungkus(ctx: CanvasRenderingContext2D, teks: string, lebarMaks: number): string[] {
  const kata = teks.trim().split(/\s+/).filter(Boolean);
  if (kata.length === 0) return [""];
  const hasil: string[] = [];
  let kini = "";
  for (const k of kata) {
    if (kini === "") kini = k;
    else if (ctx.measureText(`${kini} ${k}`).width <= lebarMaks) kini += ` ${k}`;
    else {
      hasil.push(kini);
      kini = k;
    }
  }
  if (kini) hasil.push(kini);
  return hasil;
}

interface BarisGambar {
  gambar: (ctx: CanvasRenderingContext2D, y: number) => void;
  tinggi: number;
}

export function gambarNotaDigital(
  settings: StoreSettings,
  data: ReceiptData,
): HTMLCanvasElement {
  const ukur = document.createElement("canvas").getContext("2d");
  if (!ukur) throw new Error("Canvas tidak tersedia di browser ini.");
  const lebarIsi = LEBAR - PADDING * 2;
  const barisGambar: BarisGambar[] = [];

  for (const baris of barisNotaDigital(settings, data)) {
    if (baris.jenis === "jarak") {
      barisGambar.push({ tinggi: baris.tinggi, gambar: () => {} });
    } else if (baris.jenis === "garis") {
      barisGambar.push({
        tinggi: 26,
        gambar: (ctx, y) => {
          ctx.save();
          ctx.strokeStyle = "#7e9486";
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 7]);
          ctx.beginPath();
          ctx.moveTo(PADDING, y + 13);
          ctx.lineTo(LEBAR - PADDING, y + 13);
          ctx.stroke();
          ctx.restore();
        },
      });
    } else if (baris.jenis === "kop") {
      const ukuranKop = Math.round(44 * (baris.skala ?? 1));
      ukur.font = `800 ${ukuranKop}px ${FONT}`;
      for (const teks of bungkus(ukur, baris.teks, lebarIsi)) {
        barisGambar.push({
          tinggi: ukuranKop + 10,
          gambar: (ctx, y) => {
            ctx.font = `800 ${ukuranKop}px ${FONT}`;
            ctx.fillStyle = "#17352a";
            ctx.textAlign = "center";
            ctx.fillText(teks, LEBAR / 2, y + ukuranKop - 2);
          },
        });
      }
    } else if (baris.jenis === "tengah") {
      const ukuran = Math.round((baris.tebal ? 30 : 25) * (baris.skala ?? 1));
      ukur.font = `${baris.tebal ? 800 : 500} ${ukuran}px ${FONT}`;
      for (const teks of bungkus(ukur, baris.teks, lebarIsi)) {
        barisGambar.push({
          tinggi: ukuran + 12,
          gambar: (ctx, y) => {
            ctx.font = `${baris.tebal ? 800 : 500} ${ukuran}px ${FONT}`;
            ctx.fillStyle = baris.tebal ? "#17352a" : "#43554d";
            ctx.textAlign = "center";
            ctx.fillText(teks, LEBAR / 2, y + ukuran);
          },
        });
      }
    } else if (baris.jenis === "item") {
      const ukuranItem = Math.round(27 * (baris.skala ?? 1));
      ukur.font = `700 ${ukuranItem}px ${FONT}`;
      for (const teks of bungkus(ukur, baris.teks, lebarIsi)) {
        barisGambar.push({
          tinggi: ukuranItem + 11,
          gambar: (ctx, y) => {
            ctx.font = `700 ${ukuranItem}px ${FONT}`;
            ctx.fillStyle = "#1c2b26";
            ctx.textAlign = "left";
            ctx.fillText(teks, PADDING, y + ukuranItem + 1);
          },
        });
      }
    } else {
      const ukuran = Math.round((baris.besar ? 36 : 27) * (baris.skala ?? 1));
      const berat = baris.tebal ? 800 : 500;
      barisGambar.push({
        tinggi: ukuran + 14,
        gambar: (ctx, y) => {
          ctx.fillStyle = baris.tebal ? "#17352a" : "#1c2b26";
          ctx.font = `${berat} ${ukuran}px ${FONT_ANGKA}`;
          ctx.textAlign = "left";
          ctx.fillText(baris.kiri, PADDING, y + ukuran);
          ctx.textAlign = "right";
          ctx.fillText(baris.kanan, LEBAR - PADDING, y + ukuran);
        },
      });
    }
  }

  const tinggiIsi = barisGambar.reduce((sum, b) => sum + b.tinggi, 0);
  const canvas = document.createElement("canvas");
  canvas.width = LEBAR;
  canvas.height = PADDING + tinggiIsi + PADDING;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak tersedia di browser ini.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Garis kepala nota, sama seperti kop lembar di aplikasi.
  ctx.fillStyle = "#17352a";
  ctx.fillRect(0, 0, canvas.width, 10);
  let y = PADDING;
  for (const baris of barisGambar) {
    baris.gambar(ctx, y);
    y += baris.tinggi;
  }
  return canvas;
}

export async function unduhNotaDigital(
  settings: StoreSettings,
  data: ReceiptData,
): Promise<void> {
  const canvas = gambarNotaDigital(settings, data);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("Gagal membuat gambar nota.");
  const url = URL.createObjectURL(blob);
  try {
    const tautan = document.createElement("a");
    tautan.href = url;
    tautan.download = namaFileNota(data.invoiceNo);
    document.body.appendChild(tautan);
    tautan.click();
    tautan.remove();
  } finally {
    // Beri waktu browser memulai unduhan sebelum URL dicabut.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
