import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Customer } from "@/lib/types";
import PelangganClient from "./PelangganClient";

export default async function PelangganPage() {
  await requireOwner();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .order("name")
    .limit(1000);
  return (
    <PelangganClient
      initialCustomers={(data ?? []) as Customer[]}
      initialError={error?.message ?? null}
    />
  );
}
