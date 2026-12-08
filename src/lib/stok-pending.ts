import type { SupabaseClient } from "@supabase/supabase-js";

// Tahanan stok nota pending (keputusan Irwand 2026-12-07): selama
// pending, stok yang dipesan tidak dijual ke transaksi lain.
// Stok tersedia = stok fisik (stock_good) - qty tertahan pending.
// Angka tahanan diambil dari RPC stok_tertahan_pending (migrasi
// 0009) karena RLS membuat kasir tidak bisa membaca pending kasir
// lain. Sebelum migrasi dijalankan RPC belum ada: fungsi ini
// mengembalikan peta kosong supaya web tetap jalan seperti sebelum
// migrasi (tahanan baru menegak sesudah 0009 dijalankan).

export function stokTersedia(stockGood: number, tertahan: number): number {
  return Math.max(0, Math.floor(stockGood) - Math.max(0, Math.floor(tertahan)));
}

export async function ambilTahananPending(
  supabase: SupabaseClient,
): Promise<Record<string, number>> {
  try {
    const { data, error } = await supabase.rpc("stok_tertahan_pending");
    if (error || !Array.isArray(data)) return {};
    const hasil: Record<string, number> = {};
    for (const row of data as { product_id: string; qty_tertahan: number }[]) {
      const qty = Number(row.qty_tertahan) || 0;
      if (qty > 0) hasil[row.product_id] = qty;
    }
    return hasil;
  } catch {
    return {};
  }
}
