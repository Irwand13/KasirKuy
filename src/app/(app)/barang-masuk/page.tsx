import { requireOwner } from "@/lib/auth";
import { hariIniWib } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { Product, StockReceipt, Supplier } from "@/lib/types";
import BarangMasukClient from "./BarangMasukClient";

const SELECT_RECEIPTS =
  "*, suppliers(name), profiles:profiles!stock_receipts_created_by_fkey(name), stock_movements(*, products(name))";

export default async function BarangMasukPage() {
  await requireOwner();
  const supabase = await createClient();
  const [produkRes, supplierRes, receiptRes] = await Promise.all([
    supabase
      .from("products")
      .select("*, categories(name)")
      .eq("is_active", true)
      .order("name")
      .limit(2000),
    supabase.from("suppliers").select("*").order("name").limit(500),
    // Riwayat pengiriman langsung per hari ini (WIB).
    supabase
      .from("stock_receipts")
      .select(SELECT_RECEIPTS)
      .eq("receipt_date", hariIniWib())
      .order("receipt_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  return (
    <BarangMasukClient
      initialProducts={(produkRes.data ?? []) as Product[]}
      initialSuppliers={(supplierRes.data ?? []) as Supplier[]}
      initialReceipts={(receiptRes.data ?? []) as unknown as StockReceipt[]}
      initialError={
        produkRes.error?.message ??
        supplierRes.error?.message ??
        receiptRes.error?.message ??
        null
      }
    />
  );
}
