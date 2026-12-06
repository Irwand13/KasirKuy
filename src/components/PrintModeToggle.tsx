"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  findPairedUsbPrinter,
  isWebUsbAvailable,
  pairUsbPrinter,
  printReceiptUsb,
  type UsbPrinterDevice,
} from "@/lib/escpos";
import type { ReceiptData } from "@/lib/receipt";
import type { StoreSettings } from "@/lib/types";

export type PrintMode = "browser" | "usb";

const STORAGE_KEY = "kasirkuy-print-mode";

// Mode cetak struk: Browser (default, lewat driver Windows) atau
// USB langsung (raw ESC/POS via WebUSB ke Epson TM-U220B).
export function usePrintMode() {
  const [mode, setModeState] = useState<PrintMode>("browser");
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [pairing, setPairing] = useState(false);
  const deviceRef = useRef<UsbPrinterDevice | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "usb" || saved === "browser") setModeState(saved);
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

  return { mode, setMode, deviceName, pairing, pair, printUsb };
}

export default function PrintModeToggle({
  mode,
  onChange,
  deviceName,
  pairing,
  onPair,
}: {
  mode: PrintMode;
  onChange: (mode: PrintMode) => void;
  deviceName: string | null;
  pairing: boolean;
  onPair: () => void;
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
