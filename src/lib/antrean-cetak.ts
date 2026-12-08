import type { ReceiptData } from "./receipt";
import { createClient } from "./supabase/client";
import type { StoreSettings } from "./types";

// Antrean cetak jarak jauh: perangkat yang tidak terhubung printer
// (mis. HP dari rumah) menitipkan struk ke tabel print_jobs; laptop
// toko yang membuka KasirKuy mengambil dan mencetaknya lewat
// jembatan lokal (lihat komponen AntreanCetakListener).

export async function titipCetakDiToko(
  settings: StoreSettings,
  data: ReceiptData,
): Promise<string | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Sesi login tidak ditemukan, struk tidak dititipkan.";
  const { error } = await supabase.from("print_jobs").insert({
    invoice_no: data.invoiceNo,
    settings,
    receipt_data: data,
    requested_by: user.id,
  });
  if (error) {
    return `Gagal menitipkan struk ke antrean cetak toko: ${error.message}`;
  }
  return null;
}
