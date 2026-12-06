import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Product, StockMovement } from "@/lib/types";
import StokClient from "./StokClient";

export default async function StokPage() {
  await requireOwner();
  const supabase = await createClient();
  const [produkRes, mutasiRes] = await Promise.all([
    supabase
      .from("products")
      .select("*, categories(name)")
      .eq("is_active", true)
      .order("name")
      .limit(2000),
    // Mutasi hanya barang masuk + buka eceran (penjualan di Riwayat).
    supabase
      .from("stock_movements")
      .select("*, products(name), profiles:profiles!stock_movements_user_id_fkey(name)")
      .in("type", ["in", "buka_eceran_keluar", "buka_eceran_masuk"])
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  return (
    <StokClient
      initialProducts={(produkRes.data ?? []) as Product[]}
      initialMovements={(mutasiRes.data ?? []) as StockMovement[]}
      initialError={produkRes.error?.message ?? mutasiRes.error?.message ?? null}
    />
  );
}
