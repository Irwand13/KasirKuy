import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Product, StockMovement, StockReceipt, Supplier } from "@/lib/types";
import BarangMasukClient from "./BarangMasukClient";

const SELECT_RECEIPTS =
  "*, suppliers(name), profiles:profiles!stock_receipts_created_by_fkey(name), stock_movements(*, products(name))";
const SELECT_LEGACY =
  "*, products(name), profiles:profiles!stock_movements_user_id_fkey(name)";

export default async function BarangMasukPage() {
  await requireOwner();
  const supabase = await createClient();
  const [produkRes, supplierRes, receiptRes, legacyRes] = await Promise.all([
    supabase
      .from("products")
      .select("*, categories(name)")
      .eq("is_active", true)
      .order("name")
      .limit(2000),
    supabase.from("suppliers").select("*").order("name").limit(500),
    supabase
      .from("stock_receipts")
      .select(SELECT_RECEIPTS)
      .order("receipt_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("stock_movements")
      .select(SELECT_LEGACY)
      .eq("type", "in")
      .is("receipt_id", null)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  return (
    <BarangMasukClient
      initialProducts={(produkRes.data ?? []) as Product[]}
      initialSuppliers={(supplierRes.data ?? []) as Supplier[]}
      initialReceipts={(receiptRes.data ?? []) as unknown as StockReceipt[]}
      initialLegacy={(legacyRes.data ?? []) as StockMovement[]}
      initialError={
        produkRes.error?.message ??
        supplierRes.error?.message ??
        receiptRes.error?.message ??
        legacyRes.error?.message ??
        null
      }
    />
  );
}
