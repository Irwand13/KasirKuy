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
  bacaPerangkatToko,
  cetakStrukSesuaiMode,
  PRINT_MODE_STORAGE_KEY,
  simpanPerangkatToko,
  type HasilCetakStruk,
  type PrintMode,
} from "@/lib/cetak-struk";
import { sidikKop, type ReceiptData } from "@/lib/receipt";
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
    "cek" | "hidup" | "mati" | "tanpa-printer" | null
  >(null);
  const [bridgePrinter, setBridgePrinter] = useState<string | null>(null);
  const [menyalakanJembatan, setMenyalakanJembatan] = useState(false);
  const deviceRef = useRef<UsbPrinterDevice | null>(null);
  const nyalakanRef = useRef(false);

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

  // Semua cetak fisik di laptop ini (langsung maupun titipan antrean)
  // memakai penanda kop yang sama: sesudah footer + 3 baris kosong,
  // header nota berikutnya langsung tercetak; transaksi berikutnya
  // tinggal lanjut dari nomor invoice sampai footer + header lagi.
  const opsiKop = (settings: StoreSettings) => ({
    potong: true,
    kopSudahTercetak:
      window.localStorage.getItem("kasirkuy:kop-sudah-tercetak") ===
      sidikKop(settings),
  });
  const tandaiKop = (settings: StoreSettings) =>
    window.localStorage.setItem(
      "kasirkuy:kop-sudah-tercetak",
      sidikKop(settings),
    );
  const hapusTandaKop = () =>
    window.localStorage.removeItem("kasirkuy:kop-sudah-tercetak");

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
          opsiKop(settings),
        );
        tandaiKop(settings);
        deviceRef.current = device;
        setDeviceName(device.productName ?? "Epson TM-U220B");
        return null;
      } catch (err) {
        hapusTandaKop();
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
      setBridgeStatus(
        status.ok ? "hidup" : status.menjawab ? "tanpa-printer" : "mati",
      );
      setBridgePrinter(status.printer ?? null);
    });
    return () => {
      batal = true;
    };
  }, [mode]);

  // Nyalakan agen dari web lewat protokol kasirkuy-print:// yang
  // didaftarkan installer jembatan di laptop toko. Browser tidak bisa
  // menjalankan program lokal sendiri, jadi klik ini meminta Windows
  // membuka agen; Chrome bertanya izin pada klik pertama. Sesudahnya
  // status diperiksa ulang tiap 2 detik sampai agen menjawab.
  const nyalakanJembatan = useCallback(() => {
    if (nyalakanRef.current) return;
    nyalakanRef.current = true;
    setMenyalakanJembatan(true);
    window.location.href = "kasirkuy-print://start";
    void (async () => {
      try {
        for (let i = 0; i < 5; i++) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const status = await pingPrintBridge();
          if (status.ok) {
            setBridgeStatus("hidup");
            setBridgePrinter(status.printer ?? null);
            return;
          }
          if (status.menjawab) {
            setBridgeStatus("tanpa-printer");
            setBridgePrinter(status.printer ?? null);
            return;
          }
        }
        setBridgeStatus("mati");
      } finally {
        nyalakanRef.current = false;
        setMenyalakanJembatan(false);
      }
    })();
  }, []);

  const printBridge = useCallback(
    async (
      settings: StoreSettings,
      data: ReceiptData,
    ): Promise<string | null> => {
      try {
        await printReceiptBridge(settings, data, opsiKop(settings));
        tandaiKop(settings);
        setBridgeStatus("hidup");
        return null;
      } catch (err) {
        hapusTandaKop();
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
    menyalakanJembatan,
    nyalakanJembatan,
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
  menyalakanJembatan,
  onNyalakanJembatan,
}: {
  mode: PrintMode;
  onChange: (mode: PrintMode) => void;
  deviceName: string | null;
  pairing: boolean;
  onPair: () => void;
  bridgeStatus?: "cek" | "hidup" | "mati" | "tanpa-printer" | null;
  bridgePrinter?: string | null;
  menyalakanJembatan?: boolean;
  onNyalakanJembatan?: () => void;
}) {
  // WebUSB hanya ada di browser; mulai false supaya render server dan
  // client sama (tidak hydration mismatch), lalu cek sesudah mount.
  const [webUsb, setWebUsb] = useState(false);
  const [perangkatToko, setPerangkatToko] = useState(false);
  useEffect(() => {
    setWebUsb(isWebUsbAvailable());
    setPerangkatToko(bacaPerangkatToko());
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
        ) : bridgeStatus === "tanpa-printer" ? (
          <span className="text-xs font-medium text-danger">
            Agen hidup, tapi printer toko (Epson TM-U220) tidak ditemukan
            di perangkat ini.
          </span>
        ) : bridgeStatus === "mati" ? (
          <>
            <span className="text-xs font-medium text-danger">
              Agen tidak menjawab.
            </span>
            {onNyalakanJembatan && (
              <button
                type="button"
                className="btn btn-primary btn-kecil"
                onClick={onNyalakanJembatan}
                disabled={menyalakanJembatan}
              >
                {menyalakanJembatan ? "Menyalakan..." : "Nyalakan Jembatan"}
              </button>
            )}
            <span className="w-full text-xs text-ink-soft">
              Tombol ini bekerja sesudah file Pasang-Jembatan-Cetak pernah
              dijalankan sekali di laptop ini. Bila Chrome bertanya izin,
              izinkan dan centang selalu izinkan.
            </span>
          </>
        ) : (
          <span className="text-xs text-ink-soft">Mengecek agen...</span>
        ))}
      {mode === "bridge" && (
        <label className="flex w-full cursor-pointer items-start gap-2 pt-1">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#228e71]"
            checked={perangkatToko}
            onChange={(e) => {
              setPerangkatToko(e.target.checked);
              simpanPerangkatToko(e.target.checked);
            }}
          />
          <span>
            <span className="block text-xs font-semibold text-ink">
              Perangkat ini laptop toko
            </span>
            <span className="block text-xs text-ink-soft">
              Hanya perangkat yang saklar ini menyala yang mengambil
              titipan cetak dari HP. Nyalakan hanya di laptop toko yang
              tersambung printer, jangan di laptop/HP lain.
            </span>
          </span>
        </label>
      )}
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
