import { requireProfile } from "@/lib/auth";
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
      .select("*, customers(name, type), profiles:profiles!transactions_user_id_fkey(name), transaction_items(*)")
      .in("status", ["completed", "void"])
      .order("created_at", { ascending: false })
      .limit(200),
    getSettings(),
  ]);
  return (
    <RiwayatClient
      initialTransactions={(txRes.data ?? []) as Transaction[]}
      settings={settings}
      role={profile.role}
      initialError={txRes.error?.message ?? null}
    />
  );
}
