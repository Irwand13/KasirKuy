"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  findPairedUsbPrinter,
  isWebUsbAvailable,
  pairUsbPrinter,
  printReceiptUsb,
  type UsbPrinterDevice,
} from "@/lib/escpos";
import { pingPrintBridge, printReceiptBridge } from "@/lib/print-bridge";
import {
  bacaModeTersimpan,
  cetakStrukSesuaiMode,
  PRINT_MODE_STORAGE_KEY,
  type HasilCetakStruk,
  type PrintMode,
} from "@/lib/cetak-struk";
import type { ReceiptData } from "@/lib/receipt";
import type { StoreSettings } from "@/lib/types";

export type { PrintMode };

const STORAGE_KEY = PRINT_MODE_STORAGE_KEY;

// Mode cetak struk: Browser (default, lewat driver Windows), USB
// langsung (raw ESC/POS via WebUSB), atau Jembatan lokal (agen
// PowerShell di laptop toko mencetak RAW lewat Windows spooler,
// driver tidak diganti sehingga aplikasi lama tetap bisa print).
export function usePrintMode() {
  const [mode, setModeState] = useState<PrintMode>("browser");
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [pairing, setPairing] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<
    "cek" | "hidup" | "mati" | null
  >(null);
  const [bridgePrinter, setBridgePrinter] = useState<string | null>(null);
  const deviceRef = useRef<UsbPrinterDevice | null>(null);

  useEffect(() => {
    setModeState(bacaModeTersimpan());
    // Reconnect otomatis ke printer yang sudah pernah dipasangkan.
    void findPairedUsbPrinter().then((device) => {
      if (device) {
        deviceRef.current = device;
        setDeviceName(device.productName ?? "Epson TM-U220B");
      }
    });
  }, []);

  const setMode = useCallback((next: PrintMode) => {
    setModeState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  }, []);

  // Harus dipanggil dari klik kasir (syarat WebUSB).
  const pair = useCallback(async (): Promise<string | null> => {
    setPairing(true);
    try {
      const device = await pairUsbPrinter();
      deviceRef.current = device;
      setDeviceName(device.productName ?? "Epson TM-U220B");
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Gagal menghubungkan printer.";
    } finally {
      setPairing(false);
    }
  }, []);

  // Kembalikan pesan error bila gagal; null bila tercetak.
  const printUsb = useCallback(
    async (
      settings: StoreSettings,
      data: ReceiptData,
    ): Promise<string | null> => {
      try {
        const device = await printReceiptUsb(
          settings,
          data,
          deviceRef.current,
        );
        deviceRef.current = device;
        setDeviceName(device.productName ?? "Epson TM-U220B");
        return null;
      } catch (err) {
        return err instanceof Error
          ? err.message
          : "Gagal mencetak via USB.";
      }
    },
    [],
  );

  // Status agen jembatan dicek saat mode dipilih.
  useEffect(() => {
    if (mode !== "bridge") return;
    let batal = false;
    setBridgeStatus("cek");
    void pingPrintBridge().then((status) => {
      if (batal) return;
      setBridgeStatus(status.ok ? "hidup" : "mati");
      setBridgePrinter(status.printer ?? null);
    });
    return () => {
      batal = true;
    };
  }, [mode]);

  const printBridge = useCallback(
    async (
      settings: StoreSettings,
      data: ReceiptData,
    ): Promise<string | null> => {
      try {
        await printReceiptBridge(settings, data);
        setBridgeStatus("hidup");
        return null;
      } catch (err) {
        setBridgeStatus("mati");
        return err instanceof Error
          ? err.message
          : "Gagal mencetak via jembatan lokal.";
      }
    },
    [],
  );

  // Cetak struk sesuai mode tersimpan, dibaca segar saat ditekan agar
  // tidak memakai state awal "browser" sebelum pemulihan localStorage
  // selesai. Dipakai checkout Kasir dan cetak ulang Riwayat supaya
  // kedua jalur selalu sama. Jalur browser dikembalikan ke pemanggil
  // untuk window.print() sesudah struk ter-render.
  const cetakStruk = useCallback(
    async (
      settings: StoreSettings,
      data: ReceiptData,
    ): Promise<HasilCetakStruk> => {
      const modeSegar = bacaModeTersimpan();
      setModeState(modeSegar);
      return cetakStrukSesuaiMode(modeSegar, settings, data, {
        printUsb,
        printBridge,
      });
    },
    [printUsb, printBridge],
  );

  return {
    mode,
    setMode,
    deviceName,
    pairing,
    pair,
    printUsb,
    bridgeStatus,
    bridgePrinter,
    printBridge,
    cetakStruk,
  };
}

export default function PrintModeToggle({
  mode,
  onChange,
  deviceName,
  pairing,
  onPair,
  bridgeStatus,
  bridgePrinter,
}: {
  mode: PrintMode;
  onChange: (mode: PrintMode) => void;
  deviceName: string | null;
  pairing: boolean;
  onPair: () => void;
  bridgeStatus?: "cek" | "hidup" | "mati" | null;
  bridgePrinter?: string | null;
}) {
  // WebUSB hanya ada di browser; mulai false supaya render server dan
  // client sama (tidak hydration mismatch), lalu cek sesudah mount.
  const [webUsb, setWebUsb] = useState(false);
  useEffect(() => {
    setWebUsb(isWebUsbAvailable());
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="font-semibold text-ink-soft">Cetak:</span>
      <button
        type="button"
        className={mode === "browser" ? "btn btn-primary btn-kecil" : "btn btn-kecil"}
        onClick={() => onChange("browser")}
        aria-pressed={mode === "browser"}
      >
        Browser
      </button>
      <button
        type="button"
        className={mode === "usb" ? "btn btn-primary btn-kecil" : "btn btn-kecil"}
        onClick={() => onChange("usb")}
        aria-pressed={mode === "usb"}
        disabled={!webUsb}
        title={
          webUsb
            ? "Cetak raw ESC/POS langsung ke printer USB"
            : "WebUSB hanya ada di Chrome/Edge"
        }
      >
        USB langsung
      </button>
      <button
        type="button"
        className={mode === "bridge" ? "btn btn-primary btn-kecil" : "btn btn-kecil"}
        onClick={() => onChange("bridge")}
        aria-pressed={mode === "bridge"}
        title="Cetak teks langsung lewat agen lokal di laptop toko"
      >
        Jembatan lokal
      </button>
      {mode === "bridge" &&
        (bridgeStatus === "hidup" ? (
          <span className="text-xs font-medium text-accent-dark">
            Agen hidup{bridgePrinter ? `: ${bridgePrinter}` : ""}
          </span>
        ) : bridgeStatus === "mati" ? (
          <span className="text-xs font-medium text-danger">
            Agen tidak menjawab. Jalankan KasirKuy Print Bridge di laptop ini.
          </span>
        ) : (
          <span className="text-xs text-ink-soft">Mengecek agen...</span>
        ))}
      {mode === "usb" &&
        (deviceName ? (
          <span className="text-xs font-medium text-accent-dark">
            Terhubung: {deviceName}
          </span>
        ) : (
          <button
            type="button"
            className="btn btn-kecil"
            onClick={onPair}
            disabled={pairing}
          >
            {pairing ? "Menghubungkan..." : "Hubungkan Printer"}
          </button>
        ))}
      {!webUsb && (
        <span className="text-xs text-ink-soft">
          USB langsung butuh Chrome/Edge.
        </span>
      )}
    </div>
  );
}
