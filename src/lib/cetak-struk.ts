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

// Penanda laptop toko: hanya perangkat yang saklarnya dinyalakan
// manual yang boleh mengambil titipan cetak dari HP. Tanpa penanda
// ini, laptop mana pun yang mode jembatan + layar lebar ikut
// mengklaim antrean (kejadian 9 Des 2026: laptop pribadi mengambil
// titipan dan melapor Tercetak padahal printer toko tidak mencetak).
// Mati secara bawaan di perangkat baru; cetak langsung sesudah
// transaksi di perangkat itu sendiri tidak digerbangi penanda ini.
export const PERANGKAT_TOKO_STORAGE_KEY = "kasirkuy:perangkat-toko";

export function bacaPerangkatToko(
  storage?: Pick<Storage, "getItem"> | null,
): boolean {
  const sumber =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : null);
  if (!sumber) return false;
  try {
    return sumber.getItem(PERANGKAT_TOKO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function simpanPerangkatToko(
  aktif: boolean,
  storage?: Pick<Storage, "setItem" | "removeItem"> | null,
): void {
  const sumber =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : null);
  if (!sumber) return;
  try {
    if (aktif) sumber.setItem(PERANGKAT_TOKO_STORAGE_KEY, "1");
    else sumber.removeItem(PERANGKAT_TOKO_STORAGE_KEY);
  } catch {
    // localStorage penuh/diblokir: saklar tidak tersimpan, antrean
    // tetap tidak diambil perangkat ini (aman, bukan dobel cetak).
  }
}

// Gerbang ambil titipan hanya saklar perangkat toko + mode
// jembatan, TIDAK lebar jendela: jendela laptop toko yang
// dikecilkan atau zoom besar (innerWidth < 1024) tetap harus
// mengambil titipan. Lebar hanya urusan tampilan. HP/laptop lain
// saklarnya mati secara bawaan, tetap tidak mengambil.
export function bolehAmbilAntreanCetak(opsi: {
  mode: PrintMode;
  perangkatToko: boolean;
}): boolean {
  return opsi.mode === "bridge" && opsi.perangkatToko;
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
  perangkatToko = false,
): boolean {
  return (
    (lebarLayar >= LEBAR_MIN_CETAK_OTOMATIS || perangkatToko) &&
    invoiceNo !== "" &&
    invoiceNo !== invoiceTerakhirOtomatis
  );
}

// Tombol cetak manual: titip ke antrean toko hanya dari perangkat
// sempit yang BUKAN laptop toko (HP). Laptop toko jendela kecil /
// zoom besar mencetak langsung, tidak menitip ke dirinya sendiri.
export function titipKeAntreanToko(opsi: {
  lebarLayar: number;
  perangkatToko: boolean;
}): boolean {
  return opsi.lebarLayar < LEBAR_MIN_CETAK_OTOMATIS && !opsi.perangkatToko;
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
