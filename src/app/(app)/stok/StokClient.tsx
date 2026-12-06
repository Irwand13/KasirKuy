"use client";

import { useMemo, useState } from "react";
import {
  ErrorBanner,
  Field,
  PageHeader,
  SuccessBanner,
} from "@/components/AdminUi";
import { formatAngka, formatTanggalJam } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { Product, StockMovement } from "@/lib/types";

type AksiStok = "in" | "to_bad" | "correction";

const LABEL_AKSI: Record<AksiStok, string> = {
  in: "Stok Masuk",
  to_bad: "Pindah ke Rusak",
  correction: "Koreksi Stok",
};

const LABEL_MUTASI: Record<StockMovement["type"], string> = {
  in: "Masuk",
  to_bad: "Pindah ke rusak",
  correction: "Koreksi",
  sale: "Penjualan",
  void_in: "Void",
};

// Qty bertanda: "-5" -> -5, "12" -> 12, "" -> 0.
function parseQtyBertanda(teks: string): number {
  const t = teks.trim();
  const digits = t.replace(/[^\d]/g, "");
  if (digits === "") return 0;
  const n = Number(digits);
  return t.startsWith("-") ? -n : n;
}

export default function StokClient({
  initialProducts,
  initialMovements,
  initialError,
}: {
  initialProducts: Product[];
  initialMovements: StockMovement[];
  initialError: string | null;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [movements, setMovements] = useState(initialMovements);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [aksi, setAksi] = useState<{ product: Product; type: AksiStok } | null>(
    null,
  );
  const [qty, setQty] = useState("");
  const [catatan, setCatatan] = useState("");

  const tampil = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, search]);

  async function muatUlang() {
    const supabase = createClient();
    const [produkRes, mutasiRes] = await Promise.all([
      supabase
        .from("products")
        .select("*, categories(name)")
        .eq("is_active", true)
        .order("name"),
      supabase
        .from("stock_movements")
        .select("*, products(name), profiles(name)")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (produkRes.error) setError(produkRes.error.message);
    else setProducts((produkRes.data ?? []) as Product[]);
    if (mutasiRes.error) setError(mutasiRes.error.message);
    else setMovements((mutasiRes.data ?? []) as StockMovement[]);
  }

  function bukaAksi(product: Product, type: AksiStok) {
    setAksi({ product, type });
    setQty("");
    setCatatan("");
    setError(null);
    setInfo(null);
  }

  async function simpanAksi(e: React.FormEvent) {
    e.preventDefault();
    if (!aksi) return;
    const jumlah = parseQtyBertanda(qty);
    if (aksi.type === "correction" && jumlah === 0) {
      setError("Qty koreksi tidak boleh 0. Isi positif untuk menambah, negatif untuk mengurangi.");
      return;
    }
    if (aksi.type !== "correction" && jumlah <= 0) {
      setError("Qty harus lebih dari 0.");
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    const supabase = createClient();
    const { error: err } = await supabase.rpc("adjust_stock", {
      p_product_id: aksi.product.id,
      p_type: aksi.type,
      p_qty: jumlah,
      p_note: catatan.trim() || null,
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setInfo(
      `${LABEL_AKSI[aksi.type]}: ${aksi.product.name} (${jumlah > 0 ? "+" : ""}${formatAngka(jumlah)}) tercatat.`,
    );
    setAksi(null);
    await muatUlang();
  }

  return (
    <div>
      <PageHeader
        title="Stok"
        description="Stok produk aktif dan riwayat mutasi terakhir"
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      {aksi && (
        <form onSubmit={simpanAksi} className="card mb-4 px-4 py-4">
          <h2 className="mb-1 text-sm font-bold">
            {LABEL_AKSI[aksi.type]}: {aksi.product.name}
          </h2>
          <p className="mb-3 text-sm text-ink-soft">
            Stok baik saat ini {formatAngka(aksi.product.stock_good)}, stok
            rusak {formatAngka(aksi.product.stock_bad)}.
            {aksi.type === "correction" &&
              " Qty positif menambah stok baik, negatif mengurangi."}
            {aksi.type === "to_bad" &&
              " Qty dipindah dari stok baik ke stok rusak."}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={aksi.type === "correction" ? "Qty (boleh negatif)" : "Qty"}>
              <input
                className="input text-right"
                inputMode="numeric"
                value={qty}
                onChange={(e) =>
                  setQty(e.target.value.replace(/[^\d-]/g, ""))
                }
                autoFocus
                required
              />
            </Field>
            <Field label="Catatan" className="sm:col-span-2">
              <input
                className="input"
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Mis. kiriman supplier, barang pecah, selisih opname"
              />
            </Field>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Simpan
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setAksi(null)}
              disabled={busy}
            >
              Batal
            </button>
          </div>
        </form>
      )}

      <div className="mb-3">
        <input
          className="input max-w-xs"
          placeholder="Cari nama produk..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card mb-6 overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Produk</th>
              <th>Kategori</th>
              <th className="num">Stok Baik</th>
              <th className="num">Stok Rusak</th>
              <th className="num">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.map((p) => (
              <tr key={p.id}>
                <td className="font-medium">
                  {p.name}
                  {p.merk && (
                    <span className="text-ink-soft"> · {p.merk}</span>
                  )}
                </td>
                <td>{p.categories?.name ?? "—"}</td>
                <td
                  className={`num font-semibold ${p.stock_good <= 0 ? "text-danger" : ""}`}
                >
                  {formatAngka(p.stock_good)}
                </td>
                <td className="num">{formatAngka(p.stock_bad)}</td>
                <td className="num whitespace-nowrap">
                  <button
                    type="button"
                    className="btn mr-1 px-2 py-1 text-xs"
                    onClick={() => bukaAksi(p, "in")}
                    disabled={busy}
                  >
                    Stok Masuk
                  </button>
                  <button
                    type="button"
                    className="btn mr-1 px-2 py-1 text-xs"
                    onClick={() => bukaAksi(p, "to_bad")}
                    disabled={busy}
                  >
                    Pindah ke Rusak
                  </button>
                  <button
                    type="button"
                    className="btn px-2 py-1 text-xs"
                    onClick={() => bukaAksi(p, "correction")}
                    disabled={busy}
                  >
                    Koreksi
                  </button>
                </td>
              </tr>
            ))}
            {tampil.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-ink-soft">
                  Tidak ada produk aktif yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h2 className="mb-2 text-base font-bold">Riwayat Mutasi Terakhir</h2>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Waktu</th>
              <th>Produk</th>
              <th>Jenis</th>
              <th className="num">Qty</th>
              <th>Catatan</th>
              <th>Oleh</th>
            </tr>
          </thead>
          <tbody>
            {movements.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap">
                  {formatTanggalJam(m.created_at)}
                </td>
                <td className="font-medium">{m.products?.name ?? "—"}</td>
                <td>{LABEL_MUTASI[m.type]}</td>
                <td className="num">
                  {m.qty > 0 ? `+${formatAngka(m.qty)}` : formatAngka(m.qty)}
                </td>
                <td>{m.note ?? "—"}</td>
                <td>{m.profiles?.name ?? "—"}</td>
              </tr>
            ))}
            {movements.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-ink-soft">
                  Belum ada mutasi stok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
