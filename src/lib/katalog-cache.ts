import type { SupabaseClient } from "@supabase/supabase-js";
import type { CustomerType } from "@/lib/types";
import { ambilTahananPending } from "./stok-pending";

// Cache katalog kasir di browser (localStorage).
//
// Internet toko stabil tapi lambat, jadi pencarian produk/pelanggan di
// layar kasir berjalan lokal dari cache ini (instan), bukan query
// server tiap ketikan. Cache disegarkan saat halaman kasir dibuka,
// sesudah checkout/pending berhasil, berkala, dan lewat tombol manual.
//
// Stok & harga di cache hanya untuk tampilan dan harga awal keranjang.
// Keputusan stok tetap di server saat checkout (tidak ada stok minus),
// dan checkout tetap divalidasi server seperti biasa.

export interface KatalogProduk {
  id: string;
  name: string;
  merk: string | null;
  category: string | null;
  price: number;
  // stock_good = stok fisik; stock_held = qty tertahan nota pending.
  // Tersedia untuk transaksi baru = stock_good - stock_held.
  stock_good: number;
  stock_held: number;
  // Hasil buka kemasan besar (renteng/pcs), untuk saringan Eceran.
  eceran: boolean;
}

export interface KatalogPelanggan {
  id: string;
  name: string;
  type: CustomerType;
  phone: string | null;
  address: string | null;
}

export interface Katalog {
  // Waktu data diambil dari server (epoch ms).
  savedAt: number;
  products: KatalogProduk[];
  customers: KatalogPelanggan[];
}

const KUNCI = "kasirkuy:katalog:v1";

export const INTERVAL_SEGARKAN_MS = 5 * 60 * 1000;

function angka(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function teksAtauNull(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

// Validasi bentuk cache dari localStorage; data rusak = tidak ada cache.
export function parseKatalog(raw: string | null): Katalog | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<Katalog>;
    if (
      typeof data.savedAt !== "number" ||
      !Array.isArray(data.products) ||
      !Array.isArray(data.customers)
    ) {
      return null;
    }
    const products: KatalogProduk[] = [];
    for (const p of data.products as Partial<KatalogProduk>[]) {
      if (typeof p?.id !== "string" || typeof p?.name !== "string") continue;
      products.push({
        id: p.id,
        name: p.name,
        merk: teksAtauNull(p.merk),
        category: teksAtauNull(p.category),
        price: angka(p.price),
        stock_good: angka(p.stock_good),
        stock_held: angka(p.stock_held),
        eceran: p.eceran === true,
      });
    }
    const customers: KatalogPelanggan[] = [];
    for (const c of data.customers as Partial<KatalogPelanggan>[]) {
      if (typeof c?.id !== "string" || typeof c?.name !== "string") continue;
      customers.push({
        id: c.id,
        name: c.name,
        type: c.type === "reseller" ? "reseller" : "umum",
        phone: teksAtauNull(c.phone),
        address: teksAtauNull(c.address),
      });
    }
    return { savedAt: data.savedAt, products, customers };
  } catch {
    return null;
  }
}

export function bacaCacheKatalog(): Katalog | null {
  try {
    return parseKatalog(window.localStorage.getItem(KUNCI));
  } catch {
    return null;
  }
}

export function simpanCacheKatalog(katalog: Katalog): void {
  try {
    window.localStorage.setItem(KUNCI, JSON.stringify(katalog));
  } catch {
    // localStorage penuh/dinonaktifkan: cache di memori tetap dipakai
    // selama halaman terbuka, kasir tidak boleh macet karenanya.
  }
}

// Skor kecocokan sederhana: awalan nama paling relevan, lalu kata yang
// diawali query, lalu mengandung query di nama/merk/kategori.
function skorCocok(teks: string, q: string): number {
  const t = teks.toLowerCase();
  if (t.startsWith(q)) return 3;
  if (t.split(/\s+/).some((kata) => kata.startsWith(q))) return 2;
  if (t.includes(q)) return 1;
  return 0;
}

export function cariProdukKatalog(
  products: KatalogProduk[],
  query: string,
  limit = 30,
): KatalogProduk[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return products
    .map((p) => ({
      p,
      skor: Math.max(
        skorCocok(p.name, q),
        p.merk ? skorCocok(p.merk, q) : 0,
        p.category ? skorCocok(p.category, q) : 0,
      ),
    }))
    .filter((row) => row.skor > 0)
    .sort((a, b) => b.skor - a.skor || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map((row) => row.p);
}

export function cariPelangganKatalog(
  customers: KatalogPelanggan[],
  query: string,
  limit = 50,
): KatalogPelanggan[] {
  const q = query.trim().toLowerCase();
  const cocok = q
    ? customers
        .map((c) => ({ c, skor: skorCocok(c.name, q) }))
        .filter((row) => row.skor > 0)
        .sort((a, b) => b.skor - a.skor || a.c.name.localeCompare(b.c.name))
        .map((row) => row.c)
    : [...customers].sort((a, b) => a.name.localeCompare(b.name));
  return cocok.slice(0, limit);
}

// Ambil katalog segar dari server (dua query paralel, kolom seperlunya)
// lalu simpan ke localStorage. Melempar error bila salah satu gagal,
// supaya pemanggil bisa mempertahankan cache lama.
export async function segarkanKatalog(
  supabase: SupabaseClient,
): Promise<Katalog> {
  const [produkRes, pelangganRes, tahanan] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, merk, price, stock_good, retail_product_id, categories(name)")
      .eq("is_active", true)
      .order("name")
      .limit(2000),
    supabase
      .from("customers")
      .select("id, name, type, phone, address")
      .order("name")
      .limit(1000),
    ambilTahananPending(supabase),
  ]);
  if (produkRes.error) throw produkRes.error;
  if (pelangganRes.error) throw pelangganRes.error;

  const products: KatalogProduk[] = (
    (produkRes.data ?? []) as unknown as {
      id: string;
      name: string;
      merk: string | null;
      price: number;
      stock_good: number;
      retail_product_id: string | null;
      categories: { name: string } | null;
    }[]
  ).map((p, _i, semua) => ({
    id: p.id,
    name: p.name,
    merk: p.merk,
    category: p.categories?.name ?? null,
    price: angka(p.price),
    stock_good: angka(p.stock_good),
    stock_held: tahanan[p.id] ?? 0,
    eceran: semua.some((x) => x.retail_product_id === p.id),
  }));
  const customers: KatalogPelanggan[] = (
    (pelangganRes.data ?? []) as unknown as {
      id: string;
      name: string;
      type: string | null;
      phone: string | null;
      address: string | null;
    }[]
  ).map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type === "reseller" ? "reseller" : "umum",
    phone: c.phone,
    address: c.address,
  }));

  const katalog: Katalog = { savedAt: Date.now(), products, customers };
  simpanCacheKatalog(katalog);
  return katalog;
}
