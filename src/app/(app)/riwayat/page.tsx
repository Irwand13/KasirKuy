import { requireProfile } from "@/lib/auth";
import { hariIniWib } from "@/lib/format";
import { hariBerikutnya } from "@/lib/tanggal";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import type { Transaction } from "@/lib/types";
import RiwayatClient from "./RiwayatClient";

export default async function RiwayatPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const [txRes, settings] = await Promise.all([
    supabase
      .from("transactions")
      .select("*, customers(name, type), profiles:profiles!transactions_user_id_fkey(name), transaction_items(*)", { count: "exact" })
      .in("status", ["completed", "void"])
      // Langsung per hari ini (WIB), sama dengan filter awal klien.
      .gte("created_at", `${hariIniWib()}T00:00:00+07:00`)
      .lt("created_at", `${hariBerikutnya(hariIniWib())}T00:00:00+07:00`)
      .order("created_at", { ascending: false })
      .range(0, 24),
    getSettings(),
  ]);
  return (
    <RiwayatClient
      initialTransactions={(txRes.data ?? []) as Transaction[]}
      initialTotal={txRes.count ?? 0}
      settings={settings}
      role={profile.role}
      initialError={txRes.error?.message ?? null}
    />
  );
}
