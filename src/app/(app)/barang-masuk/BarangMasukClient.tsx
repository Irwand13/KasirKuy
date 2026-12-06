"use client";

import { useMemo, useState } from "react";
import {
  ErrorBanner,
  Field,
  PageHeader,
  SuccessBanner,
} from "@/components/AdminUi";
import Spinner from "@/components/Spinner";
import { formatAngka, formatTanggalJam, hariIniWib } from "@/lib/format";
import { pesanError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import { hariBerikutnya } from "@/lib/tanggal";
import type { Product, StockMovement } from "@/lib/types";

export default function BarangMasukClient({
  initialProducts,
  initialRiwayat,
  initialError,
}: {
  initialProducts: Product[];
  initialRiwayat: StockMovement[];
  initialError: string | null;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [riwayat, setRiwayat] = useState(initialRiwayat);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Form barang masuk
  const [cari, setCari] = useState("");
  const [terpilih, setTerpilih] = useState<Product | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [qty, setQty] = useState("");
  const [catatan, setCatatan] = useState("");
  const [tanggal, setTanggal] = useState(hariIniWib());

  // Filter riwayat
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [filterBusy, setFilterBusy] = useState(false);

  const hasilCari = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return products.slice(0, 30);
    return products
      .filter((p) => p.name.toLowerCase().includes(q))
      .slice(0, 30);
  }, [products, cari]);

  async function muatRiwayat(dariTgl: string, sampaiTgl: string) {
    try {
    const supabase = createClient();
    let request = supabase
      .from("stock_movements")
      .select("*, products(name), profiles:profiles!stock_movements_user_id_fkey(name)")
      .eq("type", "in")
      .order("created_at", { ascending: false })
      .limit(100);
    if (dariTgl) request = request.gte("created_at", `${dariTgl}T00:00:00+07:00`);
    if (sampaiTgl)
      request = request.lt(
        "created_at",
        `${hariBerikutnya(sampaiTgl)}T00:00:00+07:00`,
      );
    const { data, error: err } = await request;
    if (err) {
      setError(err.message);
      return;
    }
    setRiwayat((data ?? []) as StockMovement[]);
    } catch (err) {
      setError(pesanError(err));
    }
  }

  async function muatProduk() {
    try {
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from("products")
      .select("*, categories(name)")
      .eq("is_active", true)
      .order("name");
    if (err) {
      setError(err.message);
      return;
    }
    setProducts((data ?? []) as Product[]);
    } catch (err) {
      setError(pesanError(err));
    }
  }

  function pilihProduk(p: Product) {
    setTerpilih(p);
    setCari(p.name);
    setDropdownOpen(false);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!terpilih) {
      setError("Pilih produk dulu dari hasil pencarian.");
      return;
    }
    const jumlah = Number(qty.replace(/[^\d]/g, ""));
    if (!jumlah || jumlah <= 0) {
      setError("Qty barang masuk harus lebih dari 0.");
      return;
    }
    if (!tanggal) {
      setError("Tanggal barang masuk wajib diisi.");
      return;
    }
    if (tanggal > hariIniWib()) {
      setError("Tanggal barang masuk tidak boleh di masa depan.");
      return;
    }
    setBusy(true);
    let err: { message: string } | null = null;
    let args: Record<string, unknown> = {};
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    // Tanggal hari ini: panggil RPC seperti biasa. Tanggal lain memakai
    // parameter p_created_at dari migrasi 0004.
    args = {
      p_product_id: terpilih.id,
      p_type: "in",
      p_qty: jumlah,
      p_note: catatan.trim() || null,
    };
    if (tanggal !== hariIniWib()) {
      args.p_created_at = `${tanggal}T12:00:00+07:00`;
    }
    ({ error: err } = await supabase.rpc("adjust_stock", args));
    } catch (err) {
      setBusy(false);
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    if (err) {
      setError(
        args.p_created_at
          ? `${err.message} Bila migrasi 0004 belum dijalankan di Supabase, tanggal selain hari ini belum bisa dipakai.`
          : err.message,
      );
      return;
    }
    setInfo(
      `Barang masuk tercatat: ${terpilih.name} +${formatAngka(jumlah)} (stok baik sekarang ${formatAngka(terpilih.stock_good + jumlah)}).`,
    );
    setTerpilih(null);
    setCari("");
    setQty("");
    setCatatan("");
    setTanggal(hariIniWib());
    await Promise.all([muatProduk(), muatRiwayat(dari, sampai)]);
  }

  async function terapkanFilter() {
    if (dari && sampai && dari > sampai) {
      setError("Tanggal awal filter tidak boleh sesudah tanggal akhir.");
      return;
    }
    setError(null);
    setFilterBusy(true);
    try {
      await muatRiwayat(dari, sampai);
    } finally {
      setFilterBusy(false);
    }
  }

  async function resetFilter() {
    setDari("");
    setSampai("");
    setError(null);
    setFilterBusy(true);
    try {
      await muatRiwayat("", "");
    } finally {
      setFilterBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Barang Masuk"
        description="Catat kiriman barang ke gudang dan lihat riwayatnya"
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      <form onSubmit={simpan} className="card mb-6 px-4 py-4">
        <h2 className="mb-3 text-sm font-bold">Catat Barang Masuk</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Produk" className="lg:col-span-2">
            <div className="relative">
              <input
                className="input"
                placeholder="Ketik nama produk, lalu klik untuk memilih..."
                value={cari}
                onChange={(e) => {
                  setCari(e.target.value);
                  setTerpilih(null);
                  setDropdownOpen(true);
                }}
                onFocus={() => setDropdownOpen(true)}
                onBlur={() => setTimeout(() => setDropdownOpen(false), 120)}
                autoComplete="off"
              />
              {dropdownOpen && (
                <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-md border border-line bg-panel shadow-lg">
                  {hasilCari.length === 0 ? (
                    <p className="px-3 py-2 text-sm text-ink-soft">
                      Produk tidak ditemukan.
                    </p>
                  ) : (
                    hasilCari.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-paper"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          pilihProduk(p);
                        }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">
                            {p.name}
                          </span>
                          <span className="block text-xs text-ink-soft">
                            {[
                              p.categories?.name,
                              p.merk,
                              `Stok baik ${formatAngka(p.stock_good)}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            {terpilih && (
              <p className="mt-1 text-xs text-ink-soft">
                Terpilih: {terpilih.name} · stok baik saat ini{" "}
                {formatAngka(terpilih.stock_good)}
              </p>
            )}
          </Field>
          <Field label="Qty masuk">
            <input
              className="input text-right"
              inputMode="numeric"
              placeholder="0"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ""))}
              required
            />
          </Field>
          <Field label="Tanggal">
            <input
              type="date"
              className="input"
              value={tanggal}
              max={hariIniWib()}
              onChange={(e) => setTanggal(e.target.value)}
              required
            />
          </Field>
          <Field label="Catatan" className="sm:col-span-2 lg:col-span-4">
            <input
              className="input"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Mis. supplier, nomor surat jalan, nomor nota"
            />
          </Field>
        </div>
        <div className="mt-4">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? <><Spinner /> Menyimpan…</> : "Simpan Barang Masuk"}
          </button>
        </div>
      </form>

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <h2 className="mr-2 text-base font-bold">Riwayat Barang Masuk</h2>
        <Field label="Dari tanggal">
          <input
            type="date"
            className="input"
            value={dari}
            onChange={(e) => setDari(e.target.value)}
          />
        </Field>
        <Field label="Sampai tanggal">
          <input
            type="date"
            className="input"
            value={sampai}
            onChange={(e) => setSampai(e.target.value)}
          />
        </Field>
        <button
          type="button"
          className="btn"
          disabled={filterBusy}
          onClick={() => void terapkanFilter()}
        >
          {filterBusy ? <><Spinner /> Memuat…</> : "Terapkan Filter"}
        </button>
        {(dari || sampai) && (
          <button
            type="button"
            className="btn"
            disabled={filterBusy}
            onClick={() => void resetFilter()}
          >
            Reset
          </button>
        )}
      </div>

      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Produk</th>
              <th className="num">Qty Masuk</th>
              <th>Catatan</th>
              <th>Oleh</th>
            </tr>
          </thead>
          <tbody>
            {riwayat.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap">
                  {formatTanggalJam(m.created_at)}
                </td>
                <td className="font-medium">{m.products?.name ?? "—"}</td>
                <td className="num font-semibold">
                  +{formatAngka(m.qty)}
                </td>
                <td>{m.note ?? "—"}</td>
                <td>{m.profiles?.name ?? "—"}</td>
              </tr>
            ))}
            {riwayat.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-ink-soft">
                  {dari || sampai
                    ? "Tidak ada barang masuk pada rentang tanggal itu."
                    : "Belum ada riwayat barang masuk."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
