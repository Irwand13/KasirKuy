import { requireOwner } from "@/lib/auth";
import { hariIniWib } from "@/lib/format";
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
    .select("*, customers(name), profiles(name), transaction_items(*)")
    .in("status", ["completed", "void"])
    .gte("completed_at", mulai)
    .lt("completed_at", selesai)
    .order("completed_at", { ascending: true });
  return (
    <LaporanClient
      initialTanggal={tanggal}
      initialTransactions={(data ?? []) as Transaction[]}
      initialError={error?.message ?? null}
    />
  );
}
