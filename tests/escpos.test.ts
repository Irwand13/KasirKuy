import { describe, expect, it } from "vitest";
import { buildEscPosBytes, toAscii } from "../src/lib/escpos";
import type { ReceiptData } from "../src/lib/receipt";
import { DEFAULT_SETTINGS } from "../src/lib/types";

const data: ReceiptData = {
  invoiceNo: "PJF1-261205-00089",
  customerName: "BERKAH JAYA",
  cashierName: "ADMIN",
  dateIso: "2026-12-05T07:29:00.000Z",
  items: [
    {
      name: "BERAS PREMIUM WAROK BIRU KEMASAN KHUSUS 25KG — EDISI × PANEN",
      priceSold: 380000,
      qty: 40,
      discount: 2000,
      subtotal: 15_198_000,
    },
  ],
  subtotal: 15_200_000,
  discountTotal: 2000,
  total: 15_198_000,
  paid: 15_200_000,
  change: 2000,
};

// Pisahkan byte ESC/POS jadi baris teks (perintah ESC/GS dibuang).
function textLines(bytes: Uint8Array): string[] {
  const lines: string[] = [];
  let current = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x1b) {
      // ESC @ = 2 byte; ESC E/d + parameter = 3 byte.
      i += bytes[i + 1] === 0x40 ? 1 : 2;
    } else if (b === 0x1d) {
      i += 2; // GS !/V + parameter
    } else if (b === 0x0a) {
      lines.push(current);
      current = "";
    } else {
      current += String.fromCharCode(b);
    }
  }
  if (current) lines.push(current);
  return lines;
}

describe("byte ESC/POS TM-U220B", () => {
  const bytes = buildEscPosBytes(DEFAULT_SETTINGS, data);

  it("diawali inisialisasi ESC @ dan diakhiri feed + potong GS V", () => {
    expect([...bytes.slice(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...bytes.slice(-6)]).toEqual([0x1b, 0x64, 8, 0x1d, 0x56, 0x00]);
  });

  it("semua baris teks maks 40 kolom, pemisah tepat 40", () => {
    const lines = textLines(bytes);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(40);
    const separators = lines.filter((l) => /^-+$/.test(l));
    expect(separators).toHaveLength(3);
    for (const sep of separators) expect(sep).toHaveLength(40);
  });

  it("kop nama toko besar, TOTAL bold dobel lebar+tinggi", () => {
    const raw = Buffer.from(bytes).toString("latin1");
    expect(raw).toContain("ELSEA GROSIR");
    expect(textLines(bytes)[0].trim()).toBe("ELSEA GROSIR");
    expect(raw).toContain("\x1bE\x01");
    expect(raw).toContain("\x1d!\x11");
    // GS ! 0x11 (dobel lebar+tinggi) sebelum baris TOTAL.
    const totalAt = raw.indexOf("TOTAL :");
    expect(raw.slice(0, totalAt)).toContain("\x1d!\x11");
    // Kolom efektif huruf dobel = 20, nilai tetap rata kanan.
    const totalLine = textLines(bytes).find((l) => l.startsWith("TOTAL"));
    expect(totalLine).toHaveLength(20);
    expect(totalLine?.endsWith("15.198.000")).toBe(true);
  });

  it("footer tercetak sebelum feed dan potong", () => {
    const lines = textLines(bytes);
    const footerAt = lines.findIndex((l) =>
      l.includes("Terimakasih Atas Kunjungan Anda"),
    );
    expect(footerAt).toBeGreaterThan(-1);
    expect(lines[footerAt + 1]).toContain("Brg Yg Sdh Dibeli");
  });

  it("teks murni ASCII, karakter khusus ditransliterasi", () => {
    for (const b of bytes) {
      expect(b === 0x0a || b === 0x1b || b === 0x1d || (b >= 0x20 && b <= 0x7e) || b === 0x00 || b === 0x01 || b === 0x08 || b === 0x11).toBe(true);
    }
    expect(toAscii("25KG — EDISI × PANEN é")).toBe("25KG - EDISI x PANEN e");
    const gabungan = textLines(bytes).join(" ");
    expect(gabungan).toContain("25KG - EDISI x PANEN");
  });
});
