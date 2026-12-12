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
      // ESC @/ESC i = 2 byte; ESC !/d + parameter = 3 byte.
      i += bytes[i + 1] === 0x40 || bytes[i + 1] === 0x69 ? 1 : 2;
    } else if (b === 0x1d) {
      // GS ! + parameter = 3 byte; GS V 66 0 = 4 byte.
      i += bytes[i + 1] === 0x56 ? 3 : 2;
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

  it("nota kasir diawali ESC @, diakhiri feed sobek manual tanpa potong", () => {
    expect([...bytes.slice(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...bytes.slice(-3)]).toEqual([0x1b, 0x64, 5]);
    expect(Buffer.from(bytes).toString("latin1")).toContain("\x1b!\x18"); // ESC ! sangat besar + bold
  });

  it("nota antrean: kop berikutnya tercetak sesudah footer, lalu potong", () => {
    const antrean = buildEscPosBytes(DEFAULT_SETTINGS, data, { potong: true });
    // Kop berikutnya mepet sesudah footer (7 satuan, tanpa umpan
    // tambahan), lalu ESC i + GS V 0 memotong di antara footer
    // dan kop itu.
    expect([...antrean.slice(-5)]).toEqual([0x1b, 0x69, 0x1d, 0x56, 0]);
    const teks = textLines(antrean).join("\n");
    expect(teks.match(/ELSEA GROSIR/g)).toHaveLength(2);
    expect(teks.lastIndexOf("ELSEA GROSIR")).toBeGreaterThan(
      teks.indexOf("Terimakasih"),
    );
  });

  it("nota antrean berikutnya melewati kop yang sudah tercetak", () => {
    const antrean = buildEscPosBytes(DEFAULT_SETTINGS, data, {
      potong: true,
      kopSudahTercetak: true,
    });
    const teks = textLines(antrean).join("\n");
    // Kop hanya sekali: yang dicetak duluan untuk nota sesudahnya.
    expect(teks.match(/ELSEA GROSIR/g)).toHaveLength(1);
    expect(teks.indexOf("ELSEA GROSIR")).toBeGreaterThan(
      teks.indexOf("Terimakasih"),
    );
  });

  it("semua baris teks maks 40 kolom, pemisah tepat 40", () => {
    const lines = textLines(bytes);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(40);
    const separators = lines.filter((l) => /^-+$/.test(l));
    expect(separators).toHaveLength(3);
    for (const sep of separators) expect(sep).toHaveLength(40);
  });

  it("kop besar center pad spasi meniru nota lama, ESC ! TM-U220", () => {
    const raw = Buffer.from(bytes).toString("latin1");
    expect(raw).toContain("\x1b!\x18"); // Font B dobel lebar + emphasized
    expect(raw).not.toContain("\x1ba");
    expect(raw).not.toContain("\x1d!");
    expect(raw).toContain(`${" ".repeat(10)}ELSEA GROSIR\n`);
    expect(raw).toContain("I N V O I C E");
    const kop = textLines(bytes)[0];
    expect(kop.trim()).toBe("ELSEA GROSIR");
    const padKiri = kop.length - kop.trimStart().length;
    expect(padKiri).toBe(10);
    const totalLine = textLines(bytes).find((l) => l.startsWith("TOTAL"));
    expect(totalLine).toHaveLength(33);
    expect(totalLine?.endsWith("15.198.000")).toBe(true);
    const bayar = textLines(bytes).find((l) => l.startsWith("BAYAR"));
    expect(bayar).toHaveLength(40);
    expect(bayar?.endsWith("15.200.000")).toBe(true);
    const kembali = textLines(bytes).find((l) => l.startsWith("KEMBALI"));
    expect(kembali).toHaveLength(40);
    expect(kembali?.endsWith("2.000")).toBe(true);
  });

  it("footer tercetak sebelum feed akhir", () => {
    const lines = textLines(bytes);
    const footerAt = lines.findIndex((l) =>
      l.includes("Terimakasih Atas Kunjungan Anda"),
    );
    expect(footerAt).toBeGreaterThan(-1);
    expect(lines[footerAt + 1]).toContain("Brg Yg Sdh Dibeli");
  });

  it("teks murni ASCII, karakter khusus ditransliterasi", () => {
    for (const b of bytes) {
      expect(b === 0x0a || b === 0x1b || b === 0x1d || (b >= 0x20 && b <= 0x7e) || b === 0x00 || b === 0x01 || b === 0x05 || b === 0x08 || b === 0x09 || b === 0x18 || b === 0x21 || b === 0x69).toBe(true);
    }
    expect(toAscii("25KG — EDISI × PANEN é")).toBe("25KG - EDISI x PANEN e");
    const gabungan = textLines(bytes).join(" ");
    expect(gabungan).toContain("25KG - EDISI x PANEN");
  });
});

describe("ukuran huruf ESC/POS", () => {
  it("semua normal: tanpa perintah ukuran, byte lama persis", () => {
    const normal = {
      ...DEFAULT_SETTINGS,
      receipt_font_header: "normal" as const,
      receipt_font_total: "normal" as const,
    };
    const raw = Buffer.from(buildEscPosBytes(normal, data)).toString("latin1");
    expect(raw).toContain("\x1b!\x09"); // Font B + emphasized kop
    expect(raw).not.toContain("\x1d!");
  });

  it("besar/sangat besar: ESC ! terbit dan dikembalikan normal", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      receipt_header_1: "Bersama Membangun Kehidupan",
      receipt_font_header: "sangat_besar" as const,
      receipt_font_total: "besar" as const,
    };
    const raw = Buffer.from(buildEscPosBytes(settings, data)).toString("latin1");
    expect(raw).toContain("\x1b!\x08"); // besar: Font A + emphasized
    expect(raw).toContain("\x1b!\x18"); // sangat besar kop
    expect(raw).toContain("\x1b!\x01"); // kembali Font B normal
    expect(raw).toContain("Bersama");
  });
});
