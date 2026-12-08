import type { ReceiptData } from "./receipt";
import { createClient } from "./supabase/client";
import type { StoreSettings } from "./types";

// Antrean cetak jarak jauh: perangkat yang tidak terhubung printer
// (mis. HP dari rumah) menitipkan struk ke tabel print_jobs; laptop
// toko yang membuka KasirKuy mengambil dan mencetaknya lewat
// jembatan lokal (lihat komponen AntreanCetakListener).

export interface HasilTitip {
  jobId: string | null;
  error: string | null;
}

export async function titipCetakDiToko(
  settings: StoreSettings,
  data: ReceiptData,
): Promise<HasilTitip> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      jobId: null,
      error: "Sesi login tidak ditemukan, struk tidak dititipkan.",
    };
  }
  const { data: job, error } = await supabase
    .from("print_jobs")
    .insert({
      invoice_no: data.invoiceNo,
      settings,
      receipt_data: data,
      requested_by: user.id,
    })
    .select("id")
    .single();
  if (error) {
    return {
      jobId: null,
      error: `Gagal menitipkan struk ke antrean cetak toko: ${error.message}`,
    };
  }
  return { jobId: job.id as string, error: null };
}

export type StatusTitipan =
  | "pending"
  | "printing"
  | "printed"
  | "failed"
  | "cancelled"
  | "tidak-diketahui";

// Pantau titipan sampai tercetak/gagal, supaya pengirim di HP tahu
// struknya benar-benar keluar di printer toko. Berhenti sesudah
// batas waktu; titipan tetap antre di database.
export async function pantauTitipan(
  jobId: string,
  onStatus: (status: StatusTitipan, error: string | null) => void,
  batasMs = 90_000,
): Promise<void> {
  const supabase = createClient();
  const mulai = Date.now();
  while (Date.now() - mulai < batasMs) {
    const { data, error } = await supabase
      .from("print_jobs")
      .select("status, error")
      .eq("id", jobId)
      .single();
    if (!error && data) {
      const status = data.status as StatusTitipan;
      onStatus(status, (data.error as string | null) ?? null);
      if (status === "printed" || status === "failed" || status === "cancelled") {
        return;
      }
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  onStatus("tidak-diketahui", null);
}
