"use client";

import { useState } from "react";
import Ikon from "@/components/Ikon";
import Spinner from "@/components/Spinner";
import { unduhNotaDigital } from "@/lib/nota-digital";
import type { ReceiptData } from "@/lib/receipt";
import type { StoreSettings } from "@/lib/types";

// Unduh nota digital PNG dari data transaksi yang sama dengan struk
// cetak, siap dikirim ke pelanggan via WhatsApp.
export default function TombolDownloadNota({
  settings,
  data,
  className = "btn",
  onError,
}: {
  settings: StoreSettings;
  data: ReceiptData;
  className?: string;
  onError?: (pesan: string) => void;
}) {
  const [sibuk, setSibuk] = useState(false);

  async function unduh() {
    if (sibuk) return;
    setSibuk(true);
    try {
      await unduhNotaDigital(settings, data);
    } catch {
      onError?.("Gagal membuat nota digital. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  }

  return (
    <button
      type="button"
      className={className}
      onClick={() => void unduh()}
      disabled={sibuk}
    >
      {sibuk ? (
        <>
          <Spinner /> Membuat nota…
        </>
      ) : (
        <>
          <Ikon nama="unduh" ukuran={16} /> Download Nota
        </>
      )}
    </button>
  );
}
