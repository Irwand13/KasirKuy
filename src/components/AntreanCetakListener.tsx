"use client";

import { useEffect, useRef, useState } from "react";
import {
  bacaModeTersimpan,
  bacaPerangkatToko,
  bolehAmbilAntreanCetak,
} from "@/lib/cetak-struk";
import { printReceiptBridge } from "@/lib/print-bridge";
import type { ReceiptData } from "@/lib/receipt";
import { createClient } from "@/lib/supabase/client";
import { mulaiTimerLatar } from "@/lib/timer-latar";
import type { StoreSettings } from "@/lib/types";

interface PrintJob {
  id: string;
  invoice_no: string | null;
  settings: StoreSettings;
  receipt_data: ReceiptData;
}

// Pendengar antrean cetak jarak jauh, dipasang di Shell. Hanya
// mengambil antrean di perangkat yang ditandai laptop toko (saklar
// "Perangkat ini laptop toko" di lipatan Cetak), mode cetaknya
// jembatan lokal, dan layar lebar, supaya HP dan laptop lain tidak
// ikut mengklaim pekerjaan. Syarat dibaca segar tiap pemeriksaan,
// jadi menyalakan/mematikan saklar berlaku tanpa muat ulang.
// Memeriksa antrean tiap 5 detik, termasuk saat tab
// tersembunyi/jendela diminimize (timer Web Worker, lihat
// timer-latar); claim atomik di database mencegah dobel cetak bila
// dua laptop toko terbuka bersamaan. Tab ditutup atau laptop sleep
// tetap tidak bisa mencetak sampai dibuka lagi, antreannya menunggu.
export default function AntreanCetakListener() {
  const [pesan, setPesan] = useState<string | null>(null);
  const sibukRef = useRef(false);

  useEffect(() => {
    const supabase = createClient();
    let berhenti = false;
    let timerPesan: ReturnType<typeof setTimeout> | undefined;

    async function periksa() {
      if (berhenti || sibukRef.current) return;
      if (
        !bolehAmbilAntreanCetak({
          mode: bacaModeTersimpan(),
          lebarLayar: window.innerWidth,
          perangkatToko: bacaPerangkatToko(),
        })
      ) {
        return;
      }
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
    const hentikanTimer = mulaiTimerLatar(5000, () => void periksa());
    // Tab baru disembunyikan/ditampilkan lagi: periksa langsung,
    // tidak menunggu detak berikutnya.
    const saatVisibilitasBerubah = () => void periksa();
    document.addEventListener("visibilitychange", saatVisibilitasBerubah);
    return () => {
      berhenti = true;
      hentikanTimer();
      document.removeEventListener(
        "visibilitychange",
        saatVisibilitasBerubah,
      );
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
