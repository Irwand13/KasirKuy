import type { ReceiptData } from "./receipt";
import type { StoreSettings } from "./types";

// Satu jalur keputusan cetak untuk checkout Kasir dan cetak ulang
// Riwayat. Dulu kedua halaman menyalin logika yang sama dan membaca
// mode dari state React yang awalnya "browser" lalu dipulihkan dari
// localStorage sesudah mount; cetak ulang bisa jatuh ke jalur Browser
// (driver APD mencetak header tersimpan printer, TOTAL kecil) padahal
// checkout tercetak RAW lewat jembatan. Mode dibaca segar dari
// localStorage tepat saat cetak ditekan supaya tidak pernah basi.

export type PrintMode = "browser" | "usb" | "bridge";

export const PRINT_MODE_STORAGE_KEY = "kasirkuy-print-mode";

export function parsePrintMode(value: string | null): PrintMode {
  return value === "usb" || value === "bridge" ? value : "browser";
}

export function bacaModeTersimpan(
  storage?: Pick<Storage, "getItem"> | null,
): PrintMode {
  const sumber =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : null);
  if (!sumber) return "browser";
  try {
    return parsePrintMode(sumber.getItem(PRINT_MODE_STORAGE_KEY));
  } catch {
    return "browser";
  }
}

// Cetak otomatis sesudah checkout hanya di laptop/desktop (layar
// lebar, pola yang sama seperti AntreanCetakListener): nota langsung
// tercetak sekali. Dari HP tetap manual lewat tombol Cetak di Toko,
// tidak ada cetak/antre otomatis. Penanda invoice terakhir mencegah
// dobel cetak bila fungsi terpanggil dua kali untuk transaksi sama.
export const LEBAR_MIN_CETAK_OTOMATIS = 1024;

export function perluCetakOtomatis(
  lebarLayar: number,
  invoiceNo: string,
  invoiceTerakhirOtomatis: string | null,
): boolean {
  return (
    lebarLayar >= LEBAR_MIN_CETAK_OTOMATIS &&
    invoiceNo !== "" &&
    invoiceNo !== invoiceTerakhirOtomatis
  );
}

export interface HasilCetakStruk {
  jalur: PrintMode;
  // Pesan error bila jalur RAW gagal; null bila tercetak atau jalur
  // browser (pemanggil yang menjalankan window.print()).
  error: string | null;
}

// Kirim struk lewat jalur RAW sesuai mode; mode browser dikembalikan
// apa adanya agar pemanggil mencetak DOM struknya sendiri. Byte yang
// dikirim USB dan jembatan sama persis (buildEscPosBytes).
export async function cetakStrukSesuaiMode(
  mode: PrintMode,
  settings: StoreSettings,
  data: ReceiptData,
  pengirim: {
    printUsb: (
      settings: StoreSettings,
      data: ReceiptData,
    ) => Promise<string | null>;
    printBridge: (
      settings: StoreSettings,
      data: ReceiptData,
    ) => Promise<string | null>;
  },
): Promise<HasilCetakStruk> {
  if (mode === "usb" || mode === "bridge") {
    const kirim = mode === "usb" ? pengirim.printUsb : pengirim.printBridge;
    return { jalur: mode, error: await kirim(settings, data) };
  }
  return { jalur: "browser", error: null };
}
