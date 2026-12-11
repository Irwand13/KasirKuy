import { requireOwner } from "@/lib/auth";
import { hariIniWib } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { rentangHariWib } from "@/lib/tanggal";
import type { Transaction } from "@/lib/types";
import LaporanClient from "./LaporanClient";

export default async function LaporanPage() {
  await requireOwner();
  const tanggal = hariIniWib();
  const { mulai, selesai } = rentangHariWib(tanggal);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .select(
      "id, invoice_no, user_id, customer_id, status, subtotal, discount_total, total, paid, change_amount, payment_method, created_at, completed_at, customers(name, type), profiles:profiles!transactions_user_id_fkey(name), transaction_items(id, transaction_id, product_id, product_name, price_master, price_sold, cost_price, qty, discount, subtotal)",
    )
    .in("status", ["completed", "void"])
    .gte("completed_at", mulai)
    .lt("completed_at", selesai)
    .order("completed_at", { ascending: true })
    .limit(2000);
  return (
    <LaporanClient
      initialTanggal={tanggal}
      initialTransactions={(data ?? []) as unknown as Transaction[]}
      initialError={error?.message ?? null}
      settings={await getSettings()}
    />
  );
}
