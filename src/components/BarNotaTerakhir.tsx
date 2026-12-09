"use client";

import Ikon from "@/components/Ikon";
import TombolDownloadNota from "@/components/TombolDownloadNota";
import type { ReceiptData } from "@/components/Receipt";
import type { StoreSettings } from "@/lib/types";

// Keadaan cetak otomatis nota sesudah checkout di laptop/desktop.
// Di HP tidak ada cetak otomatis, status ini selalu null.
export type StatusCetakOtomatis = "mencetak" | "tercetak" | "gagal";

// Bar nota transaksi terakhir: tetap tampil sampai ditutup kasir
// (pesan sukses hilang sendiri). Berisi status cetak otomatis (bila
// dari laptop), tombol cetak manual untuk cetak ulang, dan unduh
// nota digital.
export default function BarNotaTerakhir({
  settings,
  receipt,
  statusOtomatis,
  mencetakManual,
  onCetakManual,
  onTutup,
  onErrorDownload,
}: {
  settings: StoreSettings;
  receipt: ReceiptData;
  statusOtomatis: StatusCetakOtomatis | null;
  mencetakManual: boolean;
  onCetakManual: () => void;
  onTutup: () => void;
  onErrorDownload: (pesan: string) => void;
}) {
  const sedangMencetak = mencetakManual || statusOtomatis === "mencetak";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-panel px-3 py-2 text-sm">
      <span className="min-w-0 flex-1">
        Nota <strong>{receipt.invoiceNo}</strong> untuk {receipt.customerName}
      </span>
      <button
        type="button"
        className="btn"
        disabled={sedangMencetak}
        onClick={onCetakManual}
      >
        <Ikon nama="cetak" ukuran={16} />
        <span className="lg:hidden">
          {mencetakManual ? "Menitipkan…" : "Cetak di Toko"}
        </span>
        <span className="hidden lg:inline">
          {mencetakManual ? "Mencetak…" : "Cetak Nota"}
        </span>
      </button>
      <TombolDownloadNota
        settings={settings}
        data={receipt}
        onError={onErrorDownload}
      />
      <button
        type="button"
        aria-label="Tutup nota transaksi terakhir"
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md hover:bg-black/5 focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2"
        onClick={onTutup}
      >
        <Ikon nama="tutup" ukuran={16} />
      </button>
      {statusOtomatis && (
        <p
          role="status"
          className={`flex w-full items-center gap-1.5 text-[0.85rem] font-medium ${
            statusOtomatis === "gagal"
              ? "text-danger"
              : "text-accent-dark"
          }`}
        >
          <Ikon
            nama={statusOtomatis === "tercetak" ? "centang" : "cetak"}
            ukuran={15}
          />
          {statusOtomatis === "mencetak" &&
            "Mencetak nota otomatis…"}
          {statusOtomatis === "tercetak" &&
            "Nota sudah tercetak otomatis."}
          {statusOtomatis === "gagal" &&
            "Cetak otomatis gagal. Tekan Cetak Nota untuk coba lagi."}
        </p>
      )}
    </div>
  );
}
