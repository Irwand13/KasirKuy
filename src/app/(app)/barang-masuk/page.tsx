import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Product, StockMovement } from "@/lib/types";
import BarangMasukClient from "./BarangMasukClient";

export default async function BarangMasukPage() {
  await requireOwner();
  const supabase = await createClient();
  const [produkRes, riwayatRes] = await Promise.all([
    supabase
      .from("products")
      .select("*, categories(name)")
      .eq("is_active", true)
      .order("name")
      .limit(2000),
    supabase
      .from("stock_movements")
      .select("*, products(name), profiles:profiles!stock_movements_user_id_fkey(name)")
      .eq("type", "in")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  return (
    <BarangMasukClient
      initialProducts={(produkRes.data ?? []) as Product[]}
      initialRiwayat={(riwayatRes.data ?? []) as StockMovement[]}
      initialError={produkRes.error?.message ?? riwayatRes.error?.message ?? null}
    />
  );
}
