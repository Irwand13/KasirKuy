"use client";

import { useEffect, useRef, useState } from "react";
import { bacaModeTersimpan } from "@/lib/cetak-struk";
import { printReceiptBridge } from "@/lib/print-bridge";
import type { ReceiptData } from "@/lib/receipt";
import { createClient } from "@/lib/supabase/client";
import type { StoreSettings } from "@/lib/types";

interface PrintJob {
  id: string;
  invoice_no: string | null;
  settings: StoreSettings;
  receipt_data: ReceiptData;
}

// Pendengar antrean cetak jarak jauh, dipasang di Shell. Hanya aktif
// di perangkat yang mode cetaknya jembatan lokal (laptop toko) dan
// layar lebar, supaya HP tidak ikut mengklaim pekerjaan. Memeriksa
// antrean tiap 5 detik; claim atomik di database mencegah dobel cetak
// bila dua laptop toko terbuka bersamaan.
export default function AntreanCetakListener() {
  const [pesan, setPesan] = useState<string | null>(null);
  const sibukRef = useRef(false);

  useEffect(() => {
    if (bacaModeTersimpan() !== "bridge") return;
    if (window.innerWidth < 1024) return;
    const supabase = createClient();
    let berhenti = false;
    let timerPesan: ReturnType<typeof setTimeout> | undefined;

    async function periksa() {
      if (berhenti || sibukRef.current || document.hidden) return;
      sibukRef.current = true;
      try {
        const { data, error } = await supabase.rpc("claim_print_job");
        if (error || !data) return;
        const job = data as PrintJob;
        if (!job.id) return;
        setPesan(`Mencetak struk titipan ${job.invoice_no ?? ""}…`);
        try {
          await printReceiptBridge(job.settings, job.receipt_data, { potong: true });
          await supabase.rpc("finish_print_job", {
            p_job_id: job.id,
            p_ok: true,
          });
          setPesan(`Struk titipan ${job.invoice_no ?? ""} tercetak.`);
        } catch (err) {
          const teks =
            err instanceof Error ? err.message : "Cetak titipan gagal.";
          await supabase.rpc("finish_print_job", {
            p_job_id: job.id,
            p_ok: false,
            p_error: teks,
          });
          setPesan(`Struk titipan ${job.invoice_no ?? ""} gagal: ${teks}`);
        }
        clearTimeout(timerPesan);
        timerPesan = setTimeout(() => setPesan(null), 8000);
      } catch {
        // Jaringan putus sesaat: diam, coba lagi putaran berikutnya.
      } finally {
        sibukRef.current = false;
      }
    }

    void periksa();
    const interval = setInterval(() => void periksa(), 5000);
    return () => {
      berhenti = true;
      clearInterval(interval);
      clearTimeout(timerPesan);
    };
  }, []);

  if (!pesan) return null;
  return (
    <p
      role="status"
      className="fixed bottom-4 left-4 z-50 max-w-sm rounded-lg border border-line bg-panel px-3.5 py-2.5 text-sm font-medium shadow-lg"
    >
      {pesan}
    </p>
  );
}
