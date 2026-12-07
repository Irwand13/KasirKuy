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
// browser print. Perintahnya hanya ESC @, ESC E (bold), ESC d
// (feed), plus ESC ! dobel tinggi khusus baris kop nama toko dan
// INVOICE. Justification (ESC a), GS !, dan dobel lebar terbukti
// menggeser baris di TM-U220B, jadi tidak dipakai; tata letak
// cukup pad spasi formatter. Tanpa perintah potong: autocutter
// dimatikan atas permintaan toko, struk disobek manual.
export function buildEscPosBytes(
  settings: StoreSettings,
  data: ReceiptData,
): Uint8Array {
  const lines = buildReceiptLines(settings, data);
  const bytes: number[] = [];
  const push = (...values: number[]) => bytes.push(...values);
  const pushText = (text: string) => {
    for (const ch of toAscii(text)) push(ch.charCodeAt(0));
  };

  push(0x1b, 0x40); // ESC @ inisialisasi
  let bold = false;
  for (const line of lines) {
    const wantBold = Boolean(line.bold);
    if (wantBold !== bold) {
      push(0x1b, 0x45, wantBold ? 1 : 0); // ESC E bold on/off
      bold = wantBold;
    }
    if (line.doubleHeight) {
      // ESC ! bit double-height (0x10) saja, tanpa double-width:
      // lebar huruf tetap 40 kolom, pad center tidak berubah.
      // Bit emphasized (0x08) ikut supaya tebal ESC E tidak mati.
      push(0x1b, 0x21, 0x10 | (wantBold ? 0x08 : 0x00));
    }
    pushText(line.text.replace(/\s+$/, ""));
    if (line.doubleHeight) {
      // Reset ukuran SEBELUM LF agar umpan baris berikutnya normal
      // dan tidak ada baris lain yang ikut membesar/bergeser.
      push(0x1b, 0x21, 0x00);
    }
    push(0x0a); // LF
  }
  if (bold) push(0x1b, 0x45, 0);
  // Umpan 8 baris di akhir: footer keluar penuh dari kepala cetak
  // dan ada ruang kertas untuk menyobek manual di tepi printer.
  // Tanpa GS V: autocutter tidak dipakai.
  push(0x1b, 0x64, 8); // ESC d 8: feed 8 baris, sobek manual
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
