import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Category, Product } from "@/lib/types";
import ProdukClient from "./ProdukClient";

export default async function ProdukPage() {
  await requireOwner();
  const supabase = await createClient();
  const [produkRes, kategoriRes] = await Promise.all([
    supabase
      .from("products")
      .select("*, categories(name)")
      .order("name")
      .limit(2000),
    supabase.from("categories").select("*").order("name").limit(500),
  ]);
  return (
    <ProdukClient
      initialProducts={(produkRes.data ?? []) as Product[]}
      initialCategories={(kategoriRes.data ?? []) as Category[]}
      initialError={produkRes.error?.message ?? kategoriRes.error?.message ?? null}
    />
  );
}
