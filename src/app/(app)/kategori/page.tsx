import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Category } from "@/lib/types";
import KategoriClient, { type KategoriRow } from "./KategoriClient";

export default async function KategoriPage() {
  await requireOwner();
  const supabase = await createClient();
  const [kategoriRes, produkRes] = await Promise.all([
    supabase.from("categories").select("*").order("name").limit(500),
    supabase.from("products").select("category_id").limit(5000),
  ]);
  const jumlah = new Map<string, number>();
  for (const p of produkRes.data ?? []) {
    if (p.category_id) jumlah.set(p.category_id, (jumlah.get(p.category_id) ?? 0) + 1);
  }
  const rows: KategoriRow[] = ((kategoriRes.data ?? []) as Category[]).map(
    (k) => ({ ...k, jumlahProduk: jumlah.get(k.id) ?? 0 }),
  );
  return (
    <KategoriClient
      initialRows={rows}
      initialError={kategoriRes.error?.message ?? produkRes.error?.message ?? null}
    />
  );
}
