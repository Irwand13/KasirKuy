import { buildReceiptLines, type ReceiptData } from "./receipt";
import type { StoreSettings } from "./types";

// Cetak raw ESC/POS ke Epson TM-U220B lewat WebUSB (opsi "cetak cepat").
// Browser print tetap default/fallback; modul ini hanya dipakai bila
// kasir memilih mode "USB langsung". Chrome/Edge saja.

export const EPSON_VENDOR_ID = 0x04b8;

// Tipe WebUSB minimal (hindari dependensi @types/w3c-web-usb).
interface UsbEndpoint {
  endpointNumber: number;
  direction: "in" | "out";
  type: string;
}
interface UsbAlternate {
  interfaceClass: number;
  endpoints: UsbEndpoint[];
}
interface UsbInterface {
  interfaceNumber: number;
  alternate: UsbAlternate;
}
interface UsbConfiguration {
  interfaces: UsbInterface[];
}
export interface UsbPrinterDevice {
  vendorId: number;
  productName?: string;
  configuration: UsbConfiguration | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  transferOut(
    endpointNumber: number,
    data: BufferSource,
  ): Promise<{ status: string; bytesWritten: number }>;
}
interface UsbApi {
  getDevices(): Promise<UsbPrinterDevice[]>;
  requestDevice(options: {
    filters: { vendorId: number }[];
  }): Promise<UsbPrinterDevice>;
}

function usbApi(): UsbApi | null {
  if (typeof navigator === "undefined") return null;
  return (navigator as Navigator & { usb?: UsbApi }).usb ?? null;
}

export function isWebUsbAvailable(): boolean {
  return usbApi() !== null;
}

// Pasangkan printer sekali klik (harus dari gestur kasir, mis. tombol).
export async function pairUsbPrinter(): Promise<UsbPrinterDevice> {
  const usb = usbApi();
  if (!usb) {
    throw new Error(
      "WebUSB tidak tersedia di browser ini. Pakai Chrome/Edge, atau cetak lewat Browser.",
    );
  }
  try {
    return await usb.requestDevice({
      filters: [{ vendorId: EPSON_VENDOR_ID }],
    });
  } catch {
    throw new Error(
      "Printer USB tidak dipilih. Klik Hubungkan Printer lalu pilih Epson TM-U220B.",
    );
  }
}

// Printer yang sudah pernah dipasangkan bisa diambil lagi tanpa prompt.
export async function findPairedUsbPrinter(): Promise<UsbPrinterDevice | null> {
  const usb = usbApi();
  if (!usb) return null;
  try {
    const devices = await usb.getDevices();
    return devices.find((d) => d.vendorId === EPSON_VENDOR_ID) ?? null;
  } catch {
    return null;
  }
}

// Teks aman ASCII untuk printer dot matrix: — jadi -, × jadi x, dst.
export function toAscii(text: string): string {
  return text
    .replace(/[—–]/g, "-")
    .replace(/×/g, "x")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e]/g, "?");
}

// Bangun byte ESC/POS dari format struk 40 kolom yang sama dengan
// browser print. Huruf besar = dobel lebar+tinggi lewat ESC !
// (bit 4+5; bit 3 = emphasized). TM-U220 TIDAK mendukung GS !
// (perintah ukuran huruf printer thermal) — memakainya membuat
// kop/TOTAL tidak membesar dan nilai baris berikutnya bergeser
// naik menimpa baris TOTAL (terbukti di hasil cetak 2026-12-07).
// Kolom efektif huruf besar separuh (20) agar tidak meluber.
export function buildEscPosBytes(
  settings: StoreSettings,
  data: ReceiptData,
): Uint8Array {
  const lines = buildReceiptLines(settings, data, { bigScale: 2 });
  const bytes: number[] = [];
  const push = (...values: number[]) => bytes.push(...values);
  const pushText = (text: string) => {
    for (const ch of toAscii(text)) push(ch.charCodeAt(0));
  };

  push(0x1b, 0x40); // ESC @ inisialisasi
  // Justification kiri eksplisit: state printer bisa tertinggal dari
  // job sebelumnya (header program lama), dan baris rata kanan
  // (BAYAR/KEMBALI) mengandalkan spasi dalam 40 kolom dari kiri.
  push(0x1b, 0x61, 0); // ESC a 0: rata kiri
  let bold = false;
  for (const line of lines) {
    const centered = line.align === "center";
    if (centered) push(0x1b, 0x61, 1); // ESC a 1: printer menengahkan
    const wantBold = Boolean(line.bold);
    if (wantBold !== bold) {
      push(0x1b, 0x45, wantBold ? 1 : 0); // ESC E bold on/off
      bold = wantBold;
    }
    const wantBig = Boolean(line.big);
    if (wantBig) {
      // ESC ! : dobel tinggi (0x10) + dobel lebar (0x20),
      // emphasized (0x08) mengikuti bold baris ini.
      push(0x1b, 0x21, 0x30 | (wantBold ? 0x08 : 0x00));
    }
    // Baris tengah dikirim tanpa pad spasi: printer yang
    // menengahkan teksnya, termasuk kop huruf dobel lebar.
    pushText(centered ? line.text.trim() : line.text.replace(/\s+$/, ""));
    if (wantBig) {
      // Kembalikan mode normal SEBELUM LF supaya umpan baris
      // berikutnya normal dan nilainya tidak bergeser naik.
      // ESC ! 0x00 sekaligus mematikan emphasized.
      push(0x1b, 0x21, 0x00);
      bold = false;
    }
    if (centered) push(0x1b, 0x61, 0); // kembali rata kiri
    push(0x0a); // LF
  }
  if (bold) push(0x1b, 0x45, 0);
  // Umpan 8 baris sebelum potong: jarak kepala cetak ke pisau
  // TM-U220B lebih dari 4 baris, feed 4 memotong footer struk
  // (terbukti di hasil cetak 2026-12-07).
  push(0x1b, 0x64, 8); // ESC d 8: feed 8 baris sebelum potong
  push(0x1d, 0x56, 0x00); // GS V 0: potong kertas (autocutter)
  return new Uint8Array(bytes);
}

// Kirim struk ke printer USB. Melempar Error berbahasa jelas bila gagal;
// pemanggil wajib menawarkan fallback browser print. Transaksi yang
// sudah selesai tidak boleh dianggap gagal hanya karena cetak gagal.
export async function printReceiptUsb(
  settings: StoreSettings,
  data: ReceiptData,
  paired?: UsbPrinterDevice | null,
): Promise<UsbPrinterDevice> {
  if (!isWebUsbAvailable()) {
    throw new Error(
      "WebUSB tidak tersedia di browser ini. Pakai Chrome/Edge, atau cetak lewat Browser.",
    );
  }
  const device = paired ?? (await findPairedUsbPrinter());
  if (!device) {
    throw new Error(
      "Printer USB belum terhubung. Klik Hubungkan Printer sekali, lalu cetak lagi.",
    );
  }

  const bytes = buildEscPosBytes(settings, data);
  let claimedInterface: number | null = null;
  try {
    await device.open();
    if (!device.configuration) await device.selectConfiguration(1);
    const interfaces = device.configuration?.interfaces ?? [];
    // Interface printer = class 7; bila tidak ketemu, pakai yang pertama.
    const iface =
      interfaces.find((i) => i.alternate.interfaceClass === 7) ??
      interfaces[0];
    if (!iface) throw new Error("Interface printer USB tidak ditemukan.");
    const endpoint = iface.alternate.endpoints.find(
      (e) => e.direction === "out" && e.type === "bulk",
    );
    if (!endpoint) throw new Error("Endpoint OUT printer USB tidak ditemukan.");
    await device.claimInterface(iface.interfaceNumber);
    claimedInterface = iface.interfaceNumber;
    const chunkSize = 4096;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const result = await device.transferOut(
        endpoint.endpointNumber,
        bytes.slice(offset, offset + chunkSize),
      );
      if (result.status !== "ok") {
        throw new Error(`Kirim ke printer gagal (status ${result.status}).`);
      }
    }
    return device;
  } catch (err) {
    if (err instanceof Error && /Printer USB|WebUSB|Interface|Endpoint/.test(err.message)) {
      throw err;
    }
    throw new Error(
      "Gagal mencetak via USB. Periksa printer menyala dan kabel terpasang, " +
        "atau cetak lewat Browser. Di Windows mode ini mungkin butuh driver WinUSB (Zadig).",
    );
  } finally {
    if (claimedInterface !== null) {
      await device.releaseInterface(claimedInterface).catch(() => {});
    }
    await device.close().catch(() => {});
  }
}
