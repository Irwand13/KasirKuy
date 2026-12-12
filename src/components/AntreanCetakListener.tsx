"use client";

import { useEffect, useRef, useState } from "react";
import {
  bacaModeTersimpan,
  bacaPerangkatToko,
  bolehAmbilAntreanCetak,
} from "@/lib/cetak-struk";
import { pingPrintBridge, printReceiptBridge } from "@/lib/print-bridge";
import { sidikKop, type ReceiptData } from "@/lib/receipt";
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
// "Perangkat ini laptop toko" di lipatan Cetak) dan mode cetaknya
// jembatan lokal, supaya HP dan laptop lain tidak ikut mengklaim
// pekerjaan. Lebar jendela tidak lagi jadi syarat: jendela laptop
// toko yang dikecilkan atau zoom besar tetap mengambil titipan.
// Syarat dibaca segar tiap pemeriksaan, jadi menyalakan/mematikan
// saklar berlaku tanpa muat ulang. Saklar + mode juga dilaporkan ke
// aplikasi desktop (bila halaman ini dibuka di dalamnya) supaya
// proses utama bisa tetap mengambil titipan selagi layar Kasir
// Offline tampil. Saklar menyala tapi jembatan/printer belum siap
// ditampilkan sebagai peringatan dan titipan tidak diklaim dulu,
// supaya tidak ditandai gagal padahal printer cuma belum siap.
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
      const mode = bacaModeTersimpan();
      const perangkatToko = bacaPerangkatToko();
      const desktop = (
        window as unknown as {
          kasirDesktop?: {
            laporPerangkatToko: (aktif: boolean, mode: string) => void;
          };
        }
      ).kasirDesktop;
      desktop?.laporPerangkatToko(perangkatToko, mode);
      if (!perangkatToko) return;
      if (!bolehAmbilAntreanCetak({ mode, perangkatToko })) {
        setPesan(
          "Saklar Perangkat ini laptop toko menyala, tapi mode cetak bukan Jembatan lokal. Titipan dari HP tidak diambil. Ubah mode cetak di lipatan Cetak.",
        );
        return;
      }
      sibukRef.current = true;
      try {
        const statusJembatan = await pingPrintBridge();
        if (!statusJembatan.ok) {
          setPesan(
            statusJembatan.menjawab
              ? "Saklar Perangkat ini laptop toko menyala, tapi printer toko (Epson TM-U220) tidak ditemukan di perangkat ini. Titipan dari HP menunggu, belum diambil."
              : "Saklar Perangkat ini laptop toko menyala, tapi jembatan cetak tidak menjawab. Titipan dari HP menunggu, belum diambil.",
          );
          return;
        }
      } finally {
        sibukRef.current = false;
      }
      if (berhenti || sibukRef.current) return;
      sibukRef.current = true;
      try {
        const { data, error } = await supabase.rpc("claim_print_job");
        if (error) return;
        if (!data) {
          setPesan(null);
          return;
        }
        const job = data as PrintJob;
        if (!job.id) return;
        setPesan(`Mencetak struk titipan ${job.invoice_no ?? ""}…`);
        // Kop nota ini mungkin sudah tercetak di ujung nota titipan
        // sebelumnya; penandanya sidik kop di perangkat ini.
        const kunciKop = "kasirkuy:kop-sudah-tercetak";
        const kopSudahTercetak =
          window.localStorage.getItem(kunciKop) === sidikKop(job.settings);
        try {
          await printReceiptBridge(job.settings, job.receipt_data, {
            potong: true,
            kopSudahTercetak,
          });
          // Kop nota berikutnya kini tercetak di ujung nota ini.
          window.localStorage.setItem(kunciKop, sidikKop(job.settings));
          await supabase.rpc("finish_print_job", {
            p_job_id: job.id,
            p_ok: true,
          });
          setPesan(`Struk titipan ${job.invoice_no ?? ""} tercetak.`);
        } catch (err) {
          // Hasil cetak tidak pasti: hapus penanda supaya nota
          // berikutnya mencetak kopnya sendiri (dobel lebih aman
          // daripada kop hilang).
          window.localStorage.removeItem(kunciKop);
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
    // Muat ulang sendiri bila ada deployment baru, supaya laptop
    // toko tidak mencetak dengan kode lama berhari-hari.
    let versiAwal: string | null = null;
    const periksaVersi = async () => {
      try {
        const res = await fetch("/api/versi", { cache: "no-store" });
        const { versi } = (await res.json()) as { versi?: string };
        if (!versi) return;
        if (versiAwal === null) versiAwal = versi;
        else if (versi !== versiAwal && !sibukRef.current)
          window.location.reload();
      } catch {
        // Jaringan putus sesaat: coba lagi putaran berikutnya.
      }
    };
    void periksaVersi();
    const hentikanTimerVersi = mulaiTimerLatar(60_000, () => void periksaVersi());
    // Tab baru disembunyikan/ditampilkan lagi: periksa langsung,
    // tidak menunggu detak berikutnya.
    const saatVisibilitasBerubah = () => void periksa();
    document.addEventListener("visibilitychange", saatVisibilitasBerubah);
    return () => {
      berhenti = true;
      hentikanTimer();
      hentikanTimerVersi();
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
