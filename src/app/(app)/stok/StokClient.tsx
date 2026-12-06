"use client";

import { useMemo, useState } from "react";
import {
  ErrorBanner,
  Field,
  PageHeader,
  SuccessBanner,
} from "@/components/AdminUi";
import Spinner from "@/components/Spinner";
import { formatAngka, formatRupiah, formatTanggalJam } from "@/lib/format";
import {
  perluKonfirmasiOpname,
  ringkasanStok,
  selisihOpname,
  stokMenipis,
} from "@/lib/gudang";
import { pesanError } from "@/lib/errors";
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
  buka_eceran_keluar: "Buka eceran (keluar)",
  buka_eceran_masuk: "Buka eceran (masuk)",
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
  const [opnameId, setOpnameId] = useState("");
  const [opnameFisik, setOpnameFisik] = useState("");
  const [opnameKonfirmasi, setOpnameKonfirmasi] = useState(false);
  const [qty, setQty] = useState("");
  const [catatan, setCatatan] = useState("");
  const [eceranId, setEceranId] = useState("");
  const [eceranQty, setEceranQty] = useState("1");

  const tampil = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, search]);

  const ringkasan = useMemo(() => ringkasanStok(products), [products]);
  const menipis = useMemo(() => stokMenipis(products), [products]);
  const opnameProduk = products.find((p) => p.id === opnameId) ?? null;
  const opnameFisikAngka =
    opnameFisik === "" ? null : Number(opnameFisik.replace(/[^\d]/g, ""));
  const opnameSelisih =
    opnameProduk && opnameFisikAngka !== null
      ? selisihOpname(opnameProduk.stock_good, opnameFisikAngka)
      : null;

  const produkKemasan = useMemo(
    () =>
      products.filter(
        (p) => p.retail_product_id && p.retail_qty_per_unit,
      ),
    [products],
  );
  const eceranBesar = products.find((p) => p.id === eceranId) ?? null;
  const eceranKecil = eceranBesar?.retail_product_id
    ? (products.find((p) => p.id === eceranBesar.retail_product_id) ?? null)
    : null;
  const eceranQtyAngka =
    eceranQty === "" ? 0 : Number(eceranQty.replace(/[^\d]/g, ""));
  const eceranHasil =
    eceranBesar?.retail_qty_per_unit && eceranQtyAngka > 0
      ? eceranQtyAngka * eceranBesar.retail_qty_per_unit
      : 0;
  const eceranHargaBeli =
    eceranBesar && eceranBesar.cost_price > 0 && eceranBesar.retail_qty_per_unit
      ? Math.round(eceranBesar.cost_price / eceranBesar.retail_qty_per_unit)
      : 0;

  async function muatUlang() {
    try {
    const supabase = createClient();
    const [produkRes, mutasiRes] = await Promise.all([
      supabase
        .from("products")
        .select("*, categories(name)")
        .eq("is_active", true)
        .order("name"),
      supabase
        .from("stock_movements")
        .select("*, products(name), profiles:profiles!stock_movements_user_id_fkey(name)")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (produkRes.error) setError(produkRes.error.message);
    else setProducts((produkRes.data ?? []) as Product[]);
    if (mutasiRes.error) setError(mutasiRes.error.message);
    else setMovements((mutasiRes.data ?? []) as StockMovement[]);
    } catch (err) {
      setError(pesanError(err));
    }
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
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    ({ error: err } = await supabase.rpc("adjust_stock", {
      p_product_id: aksi.product.id,
      p_type: aksi.type,
      p_qty: jumlah,
      p_note: catatan.trim() || null,
    }));
    } catch (err) {
      setBusy(false);
      setError(pesanError(err));
      return;
    }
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

  async function simpanOpname(e: React.FormEvent) {
    e.preventDefault();
    if (!opnameProduk || opnameFisikAngka === null || opnameSelisih === null) {
      setError("Pilih produk dan isi stok fisik hasil hitung dulu.");
      return;
    }
    if (opnameSelisih === 0) {
      setError(null);
      setInfo(
        `Opname ${opnameProduk.name}: stok fisik cocok dengan sistem (${formatAngka(opnameFisikAngka)}), tidak ada koreksi.`,
      );
      return;
    }
    if (perluKonfirmasiOpname(opnameSelisih) && !opnameKonfirmasi) {
      setOpnameKonfirmasi(true);
      return;
    }
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    ({ error: err } = await supabase.rpc("adjust_stock", {
      p_product_id: opnameProduk.id,
      p_type: "correction",
      p_qty: opnameSelisih,
      p_note: `Opname: sistem ${opnameProduk.stock_good} \u2192 fisik ${opnameFisikAngka}`,
    }));
    } catch (err) {
      setBusy(false);
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setInfo(
      `Opname ${opnameProduk.name} tercatat: sistem ${formatAngka(opnameProduk.stock_good)} menjadi fisik ${formatAngka(opnameFisikAngka)} (selisih ${opnameSelisih > 0 ? "+" : ""}${formatAngka(opnameSelisih)}).`,
    );
    setOpnameId("");
    setOpnameFisik("");
    setOpnameKonfirmasi(false);
    await muatUlang();
  }

  async function simpanEceran(e: React.FormEvent) {
    e.preventDefault();
    if (!eceranBesar || !eceranKecil) {
      setError("Pilih produk kemasan yang terhubung ke produk eceran dulu.");
      return;
    }
    if (eceranQtyAngka <= 0) {
      setError("Qty kemasan yang dibuka harus lebih dari 0.");
      return;
    }
    if (eceranQtyAngka > eceranBesar.stock_good) {
      setError(
        `Stok ${eceranBesar.name} tidak cukup: tersedia ${formatAngka(eceranBesar.stock_good)}, diminta ${formatAngka(eceranQtyAngka)}.`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.rpc("buka_eceran", {
        p_product_id: eceranBesar.id,
        p_qty: eceranQtyAngka,
      });
      if (err) throw err;
    } catch (err) {
      setBusy(false);
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    setInfo(
      `Buka eceran tercatat: ${formatAngka(eceranQtyAngka)} ${eceranBesar.name} menjadi ${formatAngka(eceranHasil)} ${eceranKecil.name}.`,
    );
    setEceranQty("1");
    await muatUlang();
  }

  return (
    <div>
      <PageHeader
        title="Stok Gudang"
        description="Ringkasan gudang, stok produk aktif, opname, dan riwayat mutasi terakhir"
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card px-4 py-3">
          <p className="text-xs font-bold tracking-wide text-ink-soft uppercase">
            Produk Aktif
          </p>
          <p className="mt-1 text-2xl font-extrabold">
            {formatAngka(ringkasan.totalProduk)}
          </p>
        </div>
        <div className="card px-4 py-3">
          <p className="text-xs font-bold tracking-wide text-ink-soft uppercase">
            Total Stok Baik
          </p>
          <p className="mt-1 text-2xl font-extrabold">
            {formatAngka(ringkasan.totalGood)}
          </p>
        </div>
        <div className="card px-4 py-3">
          <p className="text-xs font-bold tracking-wide text-ink-soft uppercase">
            Total Stok Rusak
          </p>
          <p className="mt-1 text-2xl font-extrabold">
            {formatAngka(ringkasan.totalBad)}
          </p>
        </div>
        <div className="card px-4 py-3">
          <p className="text-xs font-bold tracking-wide text-ink-soft uppercase">
            Nilai Stok
          </p>
          <p className="mt-1 text-2xl font-extrabold text-pine">
            {formatRupiah(ringkasan.nilaiStok)}
          </p>
          <p className="text-xs text-ink-soft">
            Harga jual x stok baik · modal{" "}
            {formatRupiah(ringkasan.nilaiModal)}
          </p>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="card px-4 py-4">
          <h2 className="mb-2 text-sm font-bold">Stok Menipis</h2>
          {menipis.length === 0 ? (
            <p className="text-sm text-ink-soft">
              Tidak ada stok menipis. Semua produk stok baiknya di atas 10.
            </p>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th className="num">Stok Baik</th>
                </tr>
              </thead>
              <tbody>
                {menipis.map((p) => (
                  <tr key={p.id}>
                    <td className="font-medium">
                      {p.name}
                      {p.merk && (
                        <span className="text-ink-soft"> · {p.merk}</span>
                      )}
                    </td>
                    <td
                      className={`num font-bold ${p.stock_good <= 0 ? "text-danger" : "text-amber-warn"}`}
                    >
                      {formatAngka(p.stock_good)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <form onSubmit={simpanOpname} className="card px-4 py-4">
          <h2 className="mb-1 text-sm font-bold">Stok Opname</h2>
          <p className="mb-3 text-sm text-ink-soft">
            Hitung stok fisik di gudang, isi hasilnya, selisihnya dicatat
            sebagai koreksi.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Produk">
              <select
                className="input"
                value={opnameId}
                onChange={(e) => {
                  setOpnameId(e.target.value);
                  setOpnameKonfirmasi(false);
                }}
                required
              >
                <option value="">Pilih produk...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (sistem {formatAngka(p.stock_good)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Stok fisik hasil hitung">
              <input
                className="input text-right"
                inputMode="numeric"
                placeholder="0"
                value={opnameFisik}
                onChange={(e) => {
                  setOpnameFisik(e.target.value.replace(/[^\d]/g, ""));
                  setOpnameKonfirmasi(false);
                }}
                required
              />
            </Field>
          </div>
          {opnameProduk && opnameSelisih !== null && (
            <p className="mt-3 text-sm">
              Sistem {formatAngka(opnameProduk.stock_good)} · fisik{" "}
              {formatAngka(opnameFisikAngka ?? 0)} · selisih{" "}
              <span
                className={`font-bold ${opnameSelisih === 0 ? "text-accent-dark" : opnameSelisih < 0 ? "text-danger" : "text-amber-warn"}`}
              >
                {opnameSelisih > 0 ? "+" : ""}
                {formatAngka(opnameSelisih)}
              </span>
              {opnameSelisih === 0 && " (cocok, tidak ada koreksi)"}
            </p>
          )}
          {opnameKonfirmasi && opnameSelisih !== null && (
            <p className="mt-3 rounded-md border border-amber-warn/50 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-warn">
              Selisihnya besar ({opnameSelisih > 0 ? "+" : ""}
              {formatAngka(opnameSelisih)}). Pastikan hitungan fisik sudah
              benar, lalu klik tombol konfirmasi di bawah untuk menyimpan.
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? <><Spinner /> Menyimpan…</> : opnameKonfirmasi ? "Ya, Simpan Koreksi Opname" : "Simpan Opname"}
            </button>
            {opnameKonfirmasi && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => setOpnameKonfirmasi(false)}
              >
                Periksa Lagi
              </button>
            )}
          </div>
        </form>
      </div>

      <form onSubmit={simpanEceran} className="card mb-4 px-4 py-4">
        <h2 className="mb-1 text-sm font-bold">Buka Eceran</h2>
        <p className="mb-3 text-sm text-ink-soft">
          Buka kemasan besar menjadi eceran, mis. 1 dus Indomie menjadi 40
          pcs. Stok kemasan berkurang, stok eceran bertambah, harga beli
          eceran terhitung dari kemasan. Hubungan kemasan diatur di halaman
          Produk.
        </p>
        {produkKemasan.length === 0 ? (
          <p className="text-sm text-ink-soft">
            Belum ada produk kemasan yang terhubung ke produk eceran. Buka
            halaman Produk, edit produk kemasan besar, lalu pilih produk
            eceran dan isi per kemasannya.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Produk kemasan">
                <select
                  className="input"
                  value={eceranId}
                  onChange={(e) => setEceranId(e.target.value)}
                  required
                >
                  <option value="">Pilih kemasan...</option>
                  {produkKemasan.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (stok {formatAngka(p.stock_good)})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Qty kemasan dibuka">
                <input
                  className="input text-right"
                  inputMode="numeric"
                  placeholder="1"
                  value={eceranQty}
                  onChange={(e) =>
                    setEceranQty(e.target.value.replace(/[^\d]/g, ""))
                  }
                  required
                />
              </Field>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="btn btn-primary w-full"
                  disabled={busy || !eceranBesar || eceranQtyAngka <= 0}
                >
                  {busy ? <><Spinner /> Memproses…</> : "Buka Eceran"}
                </button>
              </div>
            </div>
            {eceranBesar && eceranKecil && eceranQtyAngka > 0 && (
              <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg bg-paper px-3 py-2 text-sm sm:grid-cols-3">
                <p>
                  {eceranBesar.name}:{" "}
                  <span className="font-bold">
                    {formatAngka(eceranBesar.stock_good)} menjadi{" "}
                    {formatAngka(eceranBesar.stock_good - eceranQtyAngka)}
                  </span>
                  {eceranQtyAngka > eceranBesar.stock_good && (
                    <span className="block font-bold text-danger">
                      Stok kemasan tidak cukup
                    </span>
                  )}
                </p>
                <p>
                  {eceranKecil.name}:{" "}
                  <span className="font-bold">
                    {formatAngka(eceranKecil.stock_good)} menjadi{" "}
                    {formatAngka(eceranKecil.stock_good + eceranHasil)}
                  </span>
                </p>
                <p>
                  Harga beli eceran:{" "}
                  <span className="font-bold">
                    {eceranHargaBeli > 0
                      ? formatRupiah(eceranHargaBeli)
                      : "mengikuti data lama"}
                  </span>
                </p>
              </div>
            )}
          </>
        )}
      </form>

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
              {busy ? <><Spinner /> Menyimpan…</> : "Simpan"}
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
