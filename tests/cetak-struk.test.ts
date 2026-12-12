import { describe, expect, it, vi } from "vitest";
import {
  bacaModeTersimpan,
  bacaPerangkatToko,
  bolehAmbilAntreanCetak,
  cetakStrukSesuaiMode,
  parsePrintMode,
  perluCetakOtomatis,
  titipKeAntreanToko,
  PRINT_MODE_STORAGE_KEY,
} from "../src/lib/cetak-struk";
import { buildEscPosBytes } from "../src/lib/escpos";
import {
  receiptDataDariTransaksi,
  type ReceiptData,
} from "../src/lib/receipt";
import { DEFAULT_SETTINGS, type Transaction } from "../src/lib/types";

// Transaksi yang sama seperti foto Irwand 2026-12-07: checkout aman
// (kop satu, TOTAL besar), cetak ulang Riwayat salah jalur.
const tx: Transaction = {
  id: "tx-1",
  invoice_no: "PJF1-261207-00005",
  user_id: "user-1",
  customer_id: null,
  status: "completed",
  subtotal: 129700,
  discount_total: 0,
  total: 129700,
  paid: 129700,
  change_amount: 0,
  payment_method: "tunai",
  created_at: "2026-12-07T03:00:00.000Z",
  completed_at: "2026-12-07T03:00:00.000Z",
  customers: { name: "Umum" },
  profiles: { name: "Ade" },
  transaction_items: [
    {
      id: "item-1",
      transaction_id: "tx-1",
      product_id: "produk-1",
      product_name: "Beras Ketan 1KG",
      price_master: 21000,
      price_sold: 21000,
      cost_price: 0,
      qty: 1,
      discount: 0,
      subtotal: 21000,
    },
  ],
};

// Bentuk data struk yang dibangun checkout Kasir untuk transaksi itu.
const dataCheckout: ReceiptData = {
  invoiceNo: "PJF1-261207-00005",
  customerName: "Umum",
  cashierName: "Ade",
  dateIso: "2026-12-07T03:00:00.000Z",
  items: [
    {
      name: "Beras Ketan 1KG",
      priceSold: 21000,
      qty: 1,
      discount: 0,
      subtotal: 21000,
    },
  ],
  subtotal: 129700,
  discountTotal: 0,
  total: 129700,
  paid: 129700,
  change: 0,
};

describe("kesamaan jalur cetak checkout dan cetak ulang", () => {
  it("byte ESC/POS cetak ulang identik dengan checkout", () => {
    const byteCheckout = buildEscPosBytes(DEFAULT_SETTINGS, dataCheckout);
    const byteCetakUlang = buildEscPosBytes(
      DEFAULT_SETTINGS,
      receiptDataDariTransaksi(tx),
    );
    expect([...byteCetakUlang]).toEqual([...byteCheckout]);
    // Inisialisasi state printer di awal aliran, tanpa justification
    // dan ESC !; GS ! hanya untuk ukuran kop/TOTAL.
    expect([...byteCetakUlang.slice(0, 2)]).toEqual([0x1b, 0x40]);
    const raw = Buffer.from(byteCetakUlang).toString("latin1");
    expect(raw).not.toContain("\x1ba");
    expect(raw).toContain("\x1d!\x11");
    expect(raw).not.toContain("\x1b!");
    const barisBayar = raw.split("\n").find((l) => l.includes("BAYAR :"));
    expect(barisBayar?.replace(/\x1b[EM][\x00\x01]/g, "").replace(/\x1d![\x00\x11]/g, "")).toHaveLength(40);
    expect(barisBayar?.endsWith("129.700")).toBe(true);
  });

  it("mode tersimpan bridge/usb terbaca segar, nilai lain browser", () => {
    const storage = (nilai: string | null) => ({
      getItem: (k: string) =>
        k === PRINT_MODE_STORAGE_KEY ? nilai : null,
    });
    expect(bacaModeTersimpan(storage("bridge"))).toBe("bridge");
    expect(bacaModeTersimpan(storage("usb"))).toBe("usb");
    expect(bacaModeTersimpan(storage(null))).toBe("browser");
    expect(bacaModeTersimpan(storage("aneh"))).toBe("browser");
    expect(parsePrintMode("bridge")).toBe("bridge");
  });

  it("dispatch bridge mengirim lewat jembatan, bukan browser", async () => {
    const printUsb = vi.fn(async () => null);
    const printBridge = vi.fn(async () => null);
    const hasil = await cetakStrukSesuaiMode(
      "bridge",
      DEFAULT_SETTINGS,
      receiptDataDariTransaksi(tx),
      { printUsb, printBridge },
    );
    expect(hasil).toEqual({ jalur: "bridge", error: null });
    expect(printBridge).toHaveBeenCalledTimes(1);
    expect(printUsb).not.toHaveBeenCalled();
  });

  it("dispatch usb dan browser sesuai mode, error RAW diteruskan", async () => {
    const printUsb = vi.fn(async () => "Printer USB belum terhubung.");
    const printBridge = vi.fn(async () => null);
    expect(
      await cetakStrukSesuaiMode("usb", DEFAULT_SETTINGS, dataCheckout, {
        printUsb,
        printBridge,
      }),
    ).toEqual({ jalur: "usb", error: "Printer USB belum terhubung." });
    expect(
      await cetakStrukSesuaiMode("browser", DEFAULT_SETTINGS, dataCheckout, {
        printUsb,
        printBridge,
      }),
    ).toEqual({ jalur: "browser", error: null });
    expect(printBridge).not.toHaveBeenCalled();
  });
});

describe("cetak otomatis sesudah checkout", () => {
  it("laptop/desktop layar lebar mencetak otomatis sekali", () => {
    expect(perluCetakOtomatis(1280, "PJF1-261209-00001", null)).toBe(true);
    expect(perluCetakOtomatis(1024, "PJF1-261209-00001", null)).toBe(true);
    // Invoice yang sama tidak dicetak otomatis dua kali.
    expect(
      perluCetakOtomatis(1280, "PJF1-261209-00001", "PJF1-261209-00001"),
    ).toBe(false);
    // Transaksi berikutnya tetap dicetak otomatis.
    expect(
      perluCetakOtomatis(1280, "PJF1-261209-00002", "PJF1-261209-00001"),
    ).toBe(true);
  });

  it("HP tidak mencetak otomatis, tetap manual", () => {
    expect(perluCetakOtomatis(390, "PJF1-261209-00001", null)).toBe(false);
    expect(perluCetakOtomatis(1023, "PJF1-261209-00001", null)).toBe(false);
    expect(perluCetakOtomatis(1280, "", null)).toBe(false);
  });
});

describe("penanda perangkat toko", () => {
  it("mati secara bawaan, hanya nilai 1 yang menyala", () => {
    const buat = (nilai: string | null) => ({
      getItem: () => nilai,
    });
    expect(bacaPerangkatToko(buat(null))).toBe(false);
    expect(bacaPerangkatToko(buat("0"))).toBe(false);
    expect(bacaPerangkatToko(buat("1"))).toBe(true);
    expect(bacaPerangkatToko(null)).toBe(false);
  });

  it("antrean hanya diambil laptop toko mode jembatan, lebar jendela tidak menentukan", () => {
    expect(
      bolehAmbilAntreanCetak({ mode: "bridge", perangkatToko: true }),
    ).toBe(true);
    // Laptop pribadi tanpa penanda tidak ikut mengklaim titipan.
    expect(
      bolehAmbilAntreanCetak({ mode: "bridge", perangkatToko: false }),
    ).toBe(false);
    expect(
      bolehAmbilAntreanCetak({ mode: "browser", perangkatToko: true }),
    ).toBe(false);
  });

  it("saklar menyala lebar kecil tetap cetak otomatis dan tidak menitip ke diri sendiri", () => {
    // Jendela laptop toko dikecilkan / zoom besar: innerWidth 800.
    expect(perluCetakOtomatis(800, "PJF1-261209-00001", null, true)).toBe(true);
    expect(
      titipKeAntreanToko({ lebarLayar: 800, perangkatToko: true }),
    ).toBe(false);
    // HP saklar mati tetap manual menitip.
    expect(perluCetakOtomatis(390, "PJF1-261209-00001", null, false)).toBe(false);
    expect(
      titipKeAntreanToko({ lebarLayar: 390, perangkatToko: false }),
    ).toBe(true);
    expect(
      titipKeAntreanToko({ lebarLayar: 1280, perangkatToko: false }),
    ).toBe(false);
  });
});
