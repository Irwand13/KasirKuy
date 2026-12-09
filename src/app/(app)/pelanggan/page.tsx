import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  ambilTotalBelanja,
  type KlienTransaksi,
} from "@/lib/total-belanja";
import type { Customer } from "@/lib/types";
import PelangganClient from "./PelangganClient";

export default async function PelangganPage() {
  await requireOwner();
  const supabase = await createClient();
  const [{ data, error }, belanja] = await Promise.all([
    supabase.from("customers").select("*").order("name").limit(1000),
    ambilTotalBelanja(supabase as unknown as KlienTransaksi),
  ]);
  return (
    <PelangganClient
      initialCustomers={(data ?? []) as Customer[]}
      initialTotalBelanja={belanja.total}
      initialError={error?.message ?? belanja.error ?? null}
    />
  );
}
