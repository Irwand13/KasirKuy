"use client";

import { useMemo, useRef, useState } from "react";
import {
  ErrorBanner,
  Field,
  PageHeader,
  SuccessBanner,
} from "@/components/AdminUi";
import KonfirmasiDialog from "@/components/KonfirmasiDialog";
import { ThUrut, useUrutan } from "@/components/KolomUrut";
import { urutkanBaris } from "@/lib/urutan";
import Spinner from "@/components/Spinner";
import { formatAngka, formatRupiah, formatTanggalJam } from "@/lib/format";
import {
  perluKonfirmasiOpname,
  ringkasanStok,
  selisihOpname,
  stokMenipis,
} from "@/lib/gudang";
import {
  HORIZON_ORDER_HARI,
  JENDELA_PENJUALAN_HARI,
  hitungSaranOrder,
} from "@/lib/saran-order";
import { pesanError } from "@/lib/errors";
import { stokTersedia } from "@/lib/stok-pending";
import { createClient } from "@/lib/supabase/client";
import type { Product, StockMovement } from "@/lib/types";

type AksiStok = "in" | "to_bad" | "correction";

// Daftar mutasi di Stok Gudang hanya barang masuk + buka eceran;
// mutasi penjualan sudah ada di Riwayat Transaksi.
type FilterMutasi = "semua" | "masuk" | "eceran";
const TIPE_MUTASI: Record<FilterMutasi, StockMovement["type"][]> = {
  semua: ["in", "buka_eceran_keluar", "buka_eceran_masuk"],
  masuk: ["in"],
  eceran: ["buka_eceran_keluar", "buka_eceran_masuk"],
};
const LABEL_FILTER_MUTASI: Record<FilterMutasi, string> = {
  semua: "Semua",
  masuk: "Barang Masuk",
  eceran: "Buka Eceran",
};

const LABEL_AKSI: Record<AksiStok, string> = {
  in: "Stok Masuk",
  to_bad: "Pindah ke Rusak",
  correction: "Koreksi Stok",
};

const LABEL_MUTASI: Record<StockMovement["type"], string> = {
  in: "Barang masuk",
  to_bad: "Pindah ke rusak",
  correction: "Koreksi",
  sale: "Penjualan",
  void_in: "Void",
  buka_eceran_keluar: "Buka eceran (keluar)",
  buka_eceran_masuk: "Buka eceran (masuk)",
};

// Angka desimal gaya Indonesia tanpa nol ekor: 2.5 -> "2,5", 10 -> "10",
// 0.033 -> "0,03".
function formatDesimal(nilai: number): string {
  return nilai.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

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
  initialTerjual,
  initialSupplierTerakhir,
  initialTertahan,
  initialError,
}: {
  initialProducts: Product[];
  initialMovements: StockMovement[];
  // Total qty terjual (completed) 30 hari terakhir per product_id.
  initialTerjual: Record<string, number>;
  // Nama supplier penerimaan terakhir per product_id.
  initialSupplierTerakhir: Record<string, string>;
  // Qty tertahan nota pending per product_id (migrasi 0009).
  initialTertahan: Record<string, number>;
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
  const [konfirmasi, setKonfirmasi] = useState<
    "aksi" | "opname" | "eceran" | null
  >(null);
  const [qty, setQty] = useState("");
  const [catatan, setCatatan] = useState("");
  const [eceranId, setEceranId] = useState("");
  const [eceranQty, setEceranQty] = useState("1");
  const [filterMutasi, setFilterMutasi] = useState<FilterMutasi>("semua");
  // Segmen tab tata letak C: Ringkasan / Opname / Buka Eceran / Mutasi.
  const [tab, setTab] = useState<"ringkasan" | "opname" | "eceran" | "mutasi">(
    "ringkasan",
  );
  const [mutasiMemuat, setMutasiMemuat] = useState(false);
  // Error validasi tampil di dekat field-nya, bukan hanya banner atas.
  const [galat, setGalat] = useState<{
    opnameProduk?: string;
    opnameFisik?: string;
    aksiQty?: string;
    eceranKemasan?: string;
    eceranQty?: string;
  }>({});
  const opnameProdukRef = useRef<HTMLSelectElement>(null);
  const opnameFisikRef = useRef<HTMLInputElement>(null);
  const aksiQtyRef = useRef<HTMLInputElement>(null);
  const eceranQtyRef = useRef<HTMLInputElement>(null);
  const cariRef = useRef<HTMLInputElement>(null);

  const { urutan, klik: klikKolom } =
    useUrutan<"produk" | "kategori" | "stokBaik" | "stokRusak">();
  const tampil = useMemo(() => {
    const q = search.trim().toLowerCase();
    const tersaring = !q
      ? products
      : products.filter((p) => p.name.toLowerCase().includes(q));
    return urutkanBaris(tersaring, urutan, (p, kolom) => {
      switch (kolom) {
        case "produk":
          return p.name;
        case "kategori":
          return p.categories?.name ?? null;
        case "stokBaik":
          return p.stock_good;
        case "stokRusak":
          return p.stock_bad;
      }
    });
  }, [products, search, urutan]);

  const { urutan: urutanMutasi, klik: klikKolomMutasi } =
    useUrutan<"waktu" | "produk" | "jenis" | "qty" | "catatan" | "oleh">();
  const mutasiTampil = useMemo(
    () =>
      urutkanBaris(movements, urutanMutasi, (m, kolom) => {
        switch (kolom) {
          case "waktu":
            return new Date(m.created_at).getTime();
          case "produk":
            return m.products?.name ?? null;
          case "jenis":
            return LABEL_MUTASI[m.type];
          case "qty":
            return m.qty;
          case "catatan":
            return m.note;
          case "oleh":
            return m.profiles?.name ?? null;
        }
      }),
    [movements, urutanMutasi],
  );

  const ringkasan = useMemo(() => ringkasanStok(products), [products]);
  const menipis = useMemo(() => stokMenipis(products), [products]);
  // Saran order dihitung dari stok produk terkini, jadi ikut segar
  // sesudah stok masuk/opname/buka eceran tanpa muat ulang halaman.
  const saranOrder = useMemo(
    () =>
      hitungSaranOrder(
        products.map((p) => ({
          productId: p.id,
          nama: p.name,
          merk: p.merk,
          stokBaik: p.stock_good,
          stokTertahan: initialTertahan[p.id] ?? 0,
          terjual: initialTerjual[p.id] ?? 0,
          supplierTerakhir: initialSupplierTerakhir[p.id] ?? null,
        })),
      ),
    [products, initialTerjual, initialSupplierTerakhir, initialTertahan],
  );
  const saranSudahHabis = saranOrder.filter((s) => s.stokTersedia <= 0).length;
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

  async function muatMutasi(filter: FilterMutasi) {
    const supabase = createClient();
    return supabase
      .from("stock_movements")
      .select("*, products(name), profiles:profiles!stock_movements_user_id_fkey(name)")
      .in("type", TIPE_MUTASI[filter])
      .order("created_at", { ascending: false })
      .limit(50);
  }

  async function gantiFilterMutasi(filter: FilterMutasi) {
    setFilterMutasi(filter);
    setMutasiMemuat(true);
    try {
      const mutasiRes = await muatMutasi(filter);
      if (mutasiRes.error) setError(pesanError(mutasiRes.error));
      else setMovements((mutasiRes.data ?? []) as StockMovement[]);
    } catch (err) {
      setError(pesanError(err));
    } finally {
      setMutasiMemuat(false);
    }
  }

  async function muatUlang() {
    try {
    const supabase = createClient();
    const [produkRes, mutasiRes] = await Promise.all([
      supabase
        .from("products")
        .select("*, categories(name)")
        .eq("is_active", true)
        .order("name"),
      muatMutasi(filterMutasi),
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
    setGalat((g) => ({ ...g, aksiQty: undefined }));
  }

  function mintaKonfirmasiAksi(e: React.FormEvent) {
    e.preventDefault();
    if (!aksi || busy) return;
    const jumlah = parseQtyBertanda(qty);
    if (aksi.type === "correction" && jumlah === 0) {
      setGalat((g) => ({
        ...g,
        aksiQty:
          "Qty koreksi tidak boleh 0. Isi positif untuk menambah, negatif untuk mengurangi.",
      }));
      aksiQtyRef.current?.focus();
      return;
    }
    if (aksi.type !== "correction" && jumlah <= 0) {
      setGalat((g) => ({ ...g, aksiQty: "Qty harus lebih dari 0." }));
      aksiQtyRef.current?.focus();
      return;
    }
    setGalat((g) => ({ ...g, aksiQty: undefined }));
    setError(null);
    setKonfirmasi("aksi");
  }

  async function simpanAksi() {
    if (!aksi) return;
    const jumlah = parseQtyBertanda(qty);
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
      setKonfirmasi(null);
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    setKonfirmasi(null);
    if (err) {
      setError(err.message);
      return;
    }
    setInfo(
      `${LABEL_AKSI[aksi.type]}: ${aksi.product.name} (${jumlah > 0 ? "+" : ""}${formatAngka(jumlah)}) tercatat.`,
    );
    setAksi(null);
    setTimeout(() => cariRef.current?.focus(), 0);
    await muatUlang();
  }

  function mintaKonfirmasiOpname(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!opnameProduk) {
      setGalat((g) => ({ ...g, opnameProduk: "Pilih produk dulu." }));
      opnameProdukRef.current?.focus();
      return;
    }
    if (opnameFisikAngka === null || opnameSelisih === null) {
      setGalat((g) => ({
        ...g,
        opnameFisik: "Isi stok fisik hasil hitung dulu.",
      }));
      opnameFisikRef.current?.focus();
      return;
    }
    setGalat((g) => ({
      ...g,
      opnameProduk: undefined,
      opnameFisik: undefined,
    }));
    if (opnameSelisih === 0) {
      setError(null);
      setInfo(
        `Opname ${opnameProduk.name}: stok fisik cocok dengan sistem (${formatAngka(opnameFisikAngka)}), tidak ada koreksi.`,
      );
      return;
    }
    setError(null);
    setKonfirmasi("opname");
  }

  async function simpanOpname() {
    if (!opnameProduk || opnameFisikAngka === null || opnameSelisih === null)
      return;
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
      setKonfirmasi(null);
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    setKonfirmasi(null);
    if (err) {
      setError(err.message);
      return;
    }
    setInfo(
      `Opname ${opnameProduk.name} tercatat: sistem ${formatAngka(opnameProduk.stock_good)} menjadi fisik ${formatAngka(opnameFisikAngka)} (selisih ${opnameSelisih > 0 ? "+" : ""}${formatAngka(opnameSelisih)}).`,
    );
    setOpnameId("");
    setOpnameFisik("");
    await muatUlang();
  }

  function mintaKonfirmasiEceran(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!eceranBesar || !eceranKecil) {
      setGalat((g) => ({
        ...g,
        eceranKemasan:
          "Pilih produk kemasan yang terhubung ke produk eceran dulu.",
      }));
      return;
    }
    if (eceranQtyAngka <= 0) {
      setGalat((g) => ({
        ...g,
        eceranQty: "Qty kemasan yang dibuka harus lebih dari 0.",
      }));
      eceranQtyRef.current?.focus();
      return;
    }
    if (eceranQtyAngka > eceranBesar.stock_good) {
      setGalat((g) => ({
        ...g,
        eceranQty: `Stok ${eceranBesar.name} tidak cukup: tersedia ${formatAngka(eceranBesar.stock_good)}, diminta ${formatAngka(eceranQtyAngka)}.`,
      }));
      eceranQtyRef.current?.focus();
      return;
    }
    setGalat((g) => ({
      ...g,
      eceranKemasan: undefined,
      eceranQty: undefined,
    }));
    setError(null);
    setKonfirmasi("eceran");
  }

  async function simpanEceran() {
    if (!eceranBesar || !eceranKecil) return;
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
      setKonfirmasi(null);
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    setKonfirmasi(null);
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

      <div
        role="tablist"
        aria-label="Bagian stok gudang"
        className="mb-4 inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-panel"
      >
        {(
          [
            ["ringkasan", "Ringkasan"],
            ["opname", "Opname"],
            ["eceran", "Buka Eceran"],
            ["mutasi", "Mutasi"],
          ] as const
        ).map(([nilai, label]) => (
          <button
            key={nilai}
            type="button"
            role="tab"
            aria-selected={tab === nilai}
            onClick={() => setTab(nilai)}
            className={`min-h-11 px-4 text-sm font-bold whitespace-nowrap ${
              tab === nilai
                ? "bg-accent text-white"
                : "text-ink-soft hover:bg-paper hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "ringkasan" && (
      <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl border border-pine bg-pine p-3 text-white lg:grid-cols-4">
        {[
          ["Produk Aktif", formatAngka(ringkasan.totalProduk), ""],
          ["Total Stok Baik", formatAngka(ringkasan.totalGood), ""],
          ["Total Stok Rusak", formatAngka(ringkasan.totalBad), ""],
          [
            "Nilai Stok",
            formatRupiah(ringkasan.nilaiStok),
            `Harga jual · modal ${formatRupiah(ringkasan.nilaiModal)}`,
          ],
        ].map(([label, nilai, sub], i) => (
          <div
            key={label}
            className="min-w-0 rounded-lg bg-white/10 px-4 py-3"
          >
            <p className="text-[0.72rem] font-bold tracking-[0.1em] whitespace-nowrap text-white/65 uppercase">
              {label}
            </p>
            <p
              className={`mt-0.5 text-[1.4rem] leading-tight font-extrabold break-words ${label === "Nilai Stok" ? "text-[#e8a33d]" : ""}`}
            >
              {nilai}
            </p>
            {sub && <p className="text-xs text-white/60">{sub}</p>}
          </div>
        ))}
      </div>
      )}

      <div className="mb-4 grid grid-cols-1 items-start gap-4">
        {tab === "ringkasan" && (
        <section className="sheet px-4 py-4">
          <div className="section-head">
            <h2>Stok Menipis</h2>
            <span className="text-xs text-ink-soft">
              {formatAngka(menipis.length)} produk · stok baik 10 ke bawah
            </span>
          </div>
          {menipis.length === 0 ? (
            <p className="text-sm text-ink-soft">
              {products.length === 0
                ? "Belum ada produk aktif."
                : "Tidak ada stok menipis. Semua produk stok baiknya di atas 10."}
            </p>
          ) : (
            <div className="max-h-80 overflow-y-auto">
            <table className="tbl">
              <caption className="sr-only">
                Produk dengan stok baik 10 ke bawah
              </caption>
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
                      <span
                        aria-hidden="true"
                        className="mt-1.5 block h-1.5 max-w-56 overflow-hidden rounded-full bg-line/40"
                      >
                        <span
                          className={`block h-full rounded-full ${p.stock_good <= 0 ? "bg-danger" : "bg-amber-warn"}`}
                          style={{
                            width: `${Math.min(100, Math.max(4, p.stock_good * 10))}%`,
                          }}
                        />
                      </span>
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
            </div>
          )}
        </section>
        )}

        {tab === "opname" && (
        <form onSubmit={mintaKonfirmasiOpname} className="sheet px-4 py-4">
          <div className="section-head"><h2>Stok Opname</h2></div>
          <p className="mb-3 text-sm text-ink-soft">
            Hitung stok fisik di gudang, isi hasilnya, selisihnya dicatat
            sebagai koreksi.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Produk">
              <select
                ref={opnameProdukRef}
                className="input min-w-0"
                value={opnameId}
                onChange={(e) => {
                  setOpnameId(e.target.value);
                  setGalat((g) => ({ ...g, opnameProduk: undefined }));
                }}
                aria-invalid={galat.opnameProduk ? true : undefined}
                aria-describedby={
                  galat.opnameProduk ? "galat-opname-produk" : undefined
                }
              >
                <option value="">Pilih produk...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (sistem {formatAngka(p.stock_good)})
                  </option>
                ))}
              </select>
              {galat.opnameProduk && (
                <p
                  id="galat-opname-produk"
                  role="alert"
                  className="mt-1 text-xs font-semibold text-danger"
                >
                  {galat.opnameProduk}
                </p>
              )}
            </Field>
            <Field label="Stok fisik hasil hitung">
              <input
                ref={opnameFisikRef}
                className="input text-right"
                inputMode="numeric"
                placeholder="0"
                value={opnameFisik}
                onChange={(e) => {
                  setOpnameFisik(e.target.value.replace(/[^\d]/g, ""));
                  setGalat((g) => ({ ...g, opnameFisik: undefined }));
                }}
                aria-invalid={galat.opnameFisik ? true : undefined}
                aria-describedby={
                  galat.opnameFisik ? "galat-opname-fisik" : undefined
                }
              />
              {galat.opnameFisik && (
                <p
                  id="galat-opname-fisik"
                  role="alert"
                  className="mt-1 text-xs font-semibold text-danger"
                >
                  {galat.opnameFisik}
                </p>
              )}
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
          <div className="mt-4 flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? <><Spinner /> Menyimpan…</> : "Simpan Opname"}
            </button>
          </div>
        </form>
        )}
      </div>

      {tab === "ringkasan" && (
      <section className="sheet mb-4 px-4 py-4">
        <div className="section-head">
          <h2>Peringatan Stok &amp; Saran Order</h2>
          <span className="text-xs text-ink-soft">
            {saranOrder.length === 0
              ? `Tidak ada produk perlu order`
              : `${formatAngka(saranOrder.length)} produk perlu order${saranSudahHabis > 0 ? ` · ${formatAngka(saranSudahHabis)} sudah habis` : ""}`}
          </span>
        </div>
        <p className="mb-3 text-sm text-ink-soft">
          Dihitung dari penjualan selesai {JENDELA_PENJUALAN_HARI} hari
          terakhir. Yang tampil hanya produk yang perkiraan stoknya habis
          dalam {HORIZON_ORDER_HARI} hari ke depan, urut paling mendesak.
          Saran order cukup untuk {HORIZON_ORDER_HARI} hari.
        </p>
        {saranOrder.length === 0 ? (
          <p className="text-sm text-ink-soft">
            {products.length === 0
              ? "Belum ada produk aktif."
              : `Stok semua produk yang laku masih cukup untuk lebih dari ${HORIZON_ORDER_HARI} hari ke depan.`}
          </p>
        ) : (
          <div className="max-h-[28rem] overflow-auto">
            <table className="tbl tbl-lebar">
              <caption className="sr-only">
                Produk yang perlu diorder berdasarkan laju penjualan{" "}
                {JENDELA_PENJUALAN_HARI} hari terakhir, urut paling mendesak
              </caption>
              <thead>
                <tr>
                  <th style={{ minWidth: 200 }}>Produk</th>
                  <th className="num">Tersedia</th>
                  <th className="num">Fisik / Tertahan</th>
                  <th className="num">
                    Terjual {JENDELA_PENJUALAN_HARI} Hari
                  </th>
                  <th className="num">Laju per Hari</th>
                  <th className="num">Perkiraan Habis</th>
                  <th className="num">Saran Order</th>
                  <th style={{ minWidth: 140 }}>Supplier Terakhir</th>
                </tr>
              </thead>
              <tbody>
                {saranOrder.map((s) => (
                  <tr key={s.productId}>
                    <td className="font-medium">
                      {s.nama}
                      {s.merk && (
                        <span className="text-ink-soft"> · {s.merk}</span>
                      )}
                    </td>
                    <td
                      className={`num font-semibold ${s.stokTersedia <= 0 ? "text-danger" : ""}`}
                    >
                      {formatAngka(s.stokTersedia)}
                    </td>
                    <td className="num">
                      {formatAngka(s.stokBaik)} / {formatAngka(s.stokTertahan)}
                    </td>
                    <td className="num">{formatAngka(s.terjual)}</td>
                    <td className="num">{formatDesimal(s.lajuPerHari)}</td>
                    <td
                      className={`num font-semibold whitespace-nowrap ${
                        s.hariSampaiHabis <= 3
                          ? "text-danger"
                          : s.hariSampaiHabis <= 7
                            ? "text-amber-warn"
                            : ""
                      }`}
                    >
                      {s.stokTersedia <= 0
                        ? "Sudah habis"
                        : `± ${formatDesimal(s.hariSampaiHabis)} hari`}
                    </td>
                    <td className="num font-extrabold">
                      {formatAngka(s.saranQty)}
                    </td>
                    <td>{s.supplierTerakhir ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}

      {tab === "eceran" && (
      <form onSubmit={mintaKonfirmasiEceran} className="sheet mb-4 px-4 py-4">
        <div className="section-head"><h2>Buka Eceran</h2></div>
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
                  className="input min-w-0"
                  value={eceranId}
                  onChange={(e) => {
                    setEceranId(e.target.value);
                    setGalat((g) => ({ ...g, eceranKemasan: undefined }));
                  }}
                  aria-invalid={galat.eceranKemasan ? true : undefined}
                  aria-describedby={
                    galat.eceranKemasan ? "galat-eceran-kemasan" : undefined
                  }
                >
                  <option value="">Pilih kemasan...</option>
                  {produkKemasan.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (stok {formatAngka(p.stock_good)})
                    </option>
                  ))}
                </select>
                {galat.eceranKemasan && (
                  <p
                    id="galat-eceran-kemasan"
                    role="alert"
                    className="mt-1 text-xs font-semibold text-danger"
                  >
                    {galat.eceranKemasan}
                  </p>
                )}
              </Field>
              <Field label="Qty kemasan dibuka">
                <input
                  ref={eceranQtyRef}
                  className="input text-right"
                  inputMode="numeric"
                  placeholder="1"
                  value={eceranQty}
                  onChange={(e) => {
                    setEceranQty(e.target.value.replace(/[^\d]/g, ""));
                    setGalat((g) => ({ ...g, eceranQty: undefined }));
                  }}
                  aria-invalid={galat.eceranQty ? true : undefined}
                  aria-describedby={
                    galat.eceranQty ? "galat-eceran-qty" : undefined
                  }
                />
                {galat.eceranQty && (
                  <p
                    id="galat-eceran-qty"
                    role="alert"
                    className="mt-1 text-xs font-semibold text-danger"
                  >
                    {galat.eceranQty}
                  </p>
                )}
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
            {!eceranBesar && (
              <p className="mt-2 text-xs text-ink-soft">
                Pilih produk kemasan dulu untuk mengaktifkan tombol Buka
                Eceran.
              </p>
            )}
            {eceranBesar && eceranQtyAngka <= 0 && (
              <p className="mt-2 text-xs text-ink-soft">
                Isi qty kemasan lebih dari 0 untuk mengaktifkan tombol Buka
                Eceran.
              </p>
            )}
            {eceranBesar && eceranKecil && eceranQtyAngka > 0 && (
              <div className="mt-3 grid grid-cols-1 gap-2 rounded-md border border-line bg-paper/60 px-3 py-2 text-sm sm:grid-cols-3">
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
      )}

      {aksi && (
        <form onSubmit={mintaKonfirmasiAksi} className="sheet mb-4 px-4 py-4">
          <div className="section-head">
            <h2>
              {LABEL_AKSI[aksi.type]}: {aksi.product.name}
            </h2>
            <span className="text-xs text-ink-soft">
              Stok baik {formatAngka(aksi.product.stock_good)} · rusak{" "}
              {formatAngka(aksi.product.stock_bad)}
            </span>
          </div>
          {aksi.type !== "in" && (
            <p className="mb-3 text-sm text-ink-soft">
              {aksi.type === "correction"
                ? "Qty positif menambah stok baik, negatif mengurangi."
                : "Qty dipindah dari stok baik ke stok rusak."}
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={aksi.type === "correction" ? "Qty (boleh negatif)" : "Qty"}>
              <input
                ref={aksiQtyRef}
                className="input text-right"
                inputMode="numeric"
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value.replace(/[^\d-]/g, ""));
                  setGalat((g) => ({ ...g, aksiQty: undefined }));
                }}
                aria-invalid={galat.aksiQty ? true : undefined}
                aria-describedby={galat.aksiQty ? "galat-aksi-qty" : undefined}
                autoFocus
              />
              {galat.aksiQty && (
                <p
                  id="galat-aksi-qty"
                  role="alert"
                  className="mt-1 text-xs font-semibold text-danger"
                >
                  {galat.aksiQty}
                </p>
              )}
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
              onClick={() => {
                setAksi(null);
                setTimeout(() => cariRef.current?.focus(), 0);
              }}
              disabled={busy}
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {tab === "ringkasan" && (
      <>
      <div className="mb-3">
        <input
          ref={cariRef}
          type="search"
          autoComplete="off"
          className="input"
          placeholder="Cari nama produk..."
          aria-label="Cari nama produk"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {search.trim() && (
        <p aria-live="polite" className="mb-2 text-xs text-ink-soft">
          Menampilkan {formatAngka(tampil.length)} dari{" "}
          {formatAngka(products.length)} produk aktif · pencarian "
          {search.trim()}"
        </p>
      )}

      <div className="sheet mb-5 overflow-x-auto">
        <table className="tbl tbl-lebar">
          <caption className="sr-only">
            Stok produk aktif. Klik kepala kolom untuk mengurutkan.
          </caption>
          <thead>
            <tr>
              <ThUrut label="Produk" kolom="produk" urutan={urutan} onKlik={klikKolom} style={{ minWidth: 200 }} />
              <ThUrut label="Kategori" kolom="kategori" urutan={urutan} onKlik={klikKolom} style={{ minWidth: 120 }} />
              <ThUrut label="Stok Fisik" kolom="stokBaik" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
              <th className="num">Tertahan Pending</th>
              <th className="num">Tersedia</th>
              <ThUrut label="Stok Rusak" kolom="stokRusak" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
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
                <td className="num">{formatAngka(p.stock_good)}</td>
                <td
                  className={`num ${(initialTertahan[p.id] ?? 0) > 0 ? "font-semibold text-amber-warn" : ""}`}
                >
                  {formatAngka(initialTertahan[p.id] ?? 0)}
                </td>
                <td
                  className={`num font-semibold ${stokTersedia(p.stock_good, initialTertahan[p.id] ?? 0) <= 0 ? "text-danger" : ""}`}
                >
                  {formatAngka(
                    stokTersedia(p.stock_good, initialTertahan[p.id] ?? 0),
                  )}
                </td>
                <td
                  className={`num ${p.stock_bad > 0 ? "font-semibold text-amber-warn" : ""}`}
                >
                  {formatAngka(p.stock_bad)}
                </td>
                <td className="num whitespace-nowrap">
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      className="btn btn-kecil"
                      aria-label={`Stok masuk ${p.name}`}
                      onClick={() => bukaAksi(p, "in")}
                      disabled={busy}
                    >
                      Stok Masuk
                    </button>
                    <button
                      type="button"
                      className="btn btn-kecil"
                      aria-label={`Pindah ke rusak ${p.name}`}
                      onClick={() => bukaAksi(p, "to_bad")}
                      disabled={busy}
                    >
                      Pindah ke Rusak
                    </button>
                    <button
                      type="button"
                      className="btn btn-kecil"
                      aria-label={`Koreksi stok ${p.name}`}
                      onClick={() => bukaAksi(p, "correction")}
                      disabled={busy}
                    >
                      Koreksi
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {tampil.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-ink-soft">
                  <div
                    className="sticky left-0"
                    style={{
                      width: "min(24rem, calc(100vw - 4rem))",
                      marginLeft:
                        "min(calc((100% - min(24rem, calc(100vw - 4rem))) / 2), max(0px, calc(100vw - 28rem)))",
                    }}
                  >
                  {products.length === 0 ? (
                    <p>
                      Belum ada produk aktif. Tambahkan produk lewat halaman
                      Produk.
                    </p>
                  ) : (
                    <>
                      <p>Tidak ada produk aktif yang cocok dengan pencarian itu.</p>
                      <button
                        type="button"
                        className="btn mt-3"
                        onClick={() => setSearch("")}
                      >
                        Bersihkan Pencarian
                      </button>
                    </>
                  )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      </>
      )}

      {tab === "mutasi" && (
      <>
      <div className="mb-3 flex flex-wrap items-center gap-2 border-b-[3px] border-pine pb-2.5">
        <h2 className="mr-1 text-[1.05rem] font-extrabold">
          Riwayat Mutasi Terakhir
        </h2>
        {(Object.keys(LABEL_FILTER_MUTASI) as FilterMutasi[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filterMutasi === f}
            className={`btn btn-kecil ${filterMutasi === f ? "btn-primary" : ""}`}
            disabled={mutasiMemuat}
            onClick={() => void gantiFilterMutasi(f)}
          >
            {LABEL_FILTER_MUTASI[f]}
          </button>
        ))}
        {mutasiMemuat && (
          <span className="flex items-center gap-2 text-sm text-ink-soft" role="status">
            <Spinner /> Memuat…
          </span>
        )}
        <span className="text-xs text-ink-soft">
          Hanya barang masuk dan buka eceran; penjualan ada di Riwayat
          Transaksi.
        </span>
      </div>
      <div
        className={`sheet overflow-x-auto transition-opacity ${mutasiMemuat ? "opacity-60" : ""}`}
        aria-busy={mutasiMemuat}
      >
        <table className="tbl tbl-lebar">
          <caption className="sr-only">
            Riwayat mutasi barang masuk dan buka eceran terakhir
          </caption>
          <thead>
            <tr>
              <ThUrut label="Waktu" kolom="waktu" urutan={urutanMutasi} onKlik={klikKolomMutasi} arahAwal="turun" />
              <ThUrut label="Produk" kolom="produk" urutan={urutanMutasi} onKlik={klikKolomMutasi} style={{ minWidth: 180 }} />
              <ThUrut label="Jenis" kolom="jenis" urutan={urutanMutasi} onKlik={klikKolomMutasi} />
              <ThUrut label="Qty" kolom="qty" urutan={urutanMutasi} onKlik={klikKolomMutasi} arahAwal="turun" className="num" />
              <ThUrut label="Catatan" kolom="catatan" urutan={urutanMutasi} onKlik={klikKolomMutasi} />
              <ThUrut label="Oleh" kolom="oleh" urutan={urutanMutasi} onKlik={klikKolomMutasi} />
            </tr>
          </thead>
          <tbody>
            {mutasiTampil.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap">
                  {formatTanggalJam(m.created_at)}
                </td>
                <td className="font-medium">{m.products?.name ?? "—"}</td>
                <td>{LABEL_MUTASI[m.type]}</td>
                <td className="num font-semibold whitespace-nowrap">
                  {m.qty > 0 ? `+${formatAngka(m.qty)}` : formatAngka(m.qty)}
                </td>
                <td>{m.note ?? "—"}</td>
                <td>{m.profiles?.name ?? "—"}</td>
              </tr>
            ))}
            {mutasiTampil.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-ink-soft">
                  <div
                    className="sticky left-0"
                    style={{
                      width: "min(24rem, calc(100vw - 4rem))",
                      marginLeft:
                        "min(calc((100% - min(24rem, calc(100vw - 4rem))) / 2), max(0px, calc(100vw - 28rem)))",
                    }}
                  >
                  {filterMutasi === "masuk"
                    ? "Belum ada mutasi barang masuk."
                    : filterMutasi === "eceran"
                      ? "Belum ada mutasi buka eceran."
                      : "Belum ada mutasi barang masuk atau buka eceran."}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      </>
      )}

      <KonfirmasiDialog
        terbuka={konfirmasi === "aksi" && aksi !== null}
        judul={aksi ? `${LABEL_AKSI[aksi.type]}?` : ""}
        keterangan="Perubahan stok langsung tercatat di mutasi."
        baris={
          aksi
            ? [
                { label: "Produk", nilai: aksi.product.name },
                {
                  label: "Qty",
                  nilai: `${parseQtyBertanda(qty) > 0 ? "+" : ""}${formatAngka(parseQtyBertanda(qty))}`,
                },
                {
                  label: "Stok baik",
                  nilai: `${formatAngka(aksi.product.stock_good)} menjadi ${formatAngka(
                    aksi.type === "to_bad"
                      ? aksi.product.stock_good - parseQtyBertanda(qty)
                      : aksi.product.stock_good + parseQtyBertanda(qty),
                  )}`,
                  tebal: true,
                },
                ...(aksi.type === "to_bad"
                  ? [
                      {
                        label: "Stok rusak",
                        nilai: `${formatAngka(aksi.product.stock_bad)} menjadi ${formatAngka(aksi.product.stock_bad + parseQtyBertanda(qty))}`,
                      },
                    ]
                  : []),
                ...(catatan.trim()
                  ? [{ label: "Catatan", nilai: catatan.trim() }]
                  : []),
              ]
            : []
        }
        labelKonfirmasi={aksi ? `Ya, ${LABEL_AKSI[aksi.type].toLowerCase()}` : ""}
        labelProses="Menyimpan…"
        sibuk={busy}
        onBatal={() => setKonfirmasi(null)}
        onKonfirmasi={() => void simpanAksi()}
      />

      <KonfirmasiDialog
        terbuka={konfirmasi === "opname"}
        judul="Simpan koreksi opname?"
        keterangan="Stok sistem disesuaikan ke hasil hitung fisik dan selisihnya tercatat sebagai koreksi."
        baris={
          opnameProduk && opnameSelisih !== null
            ? [
                { label: "Produk", nilai: opnameProduk.name },
                {
                  label: "Stok sistem",
                  nilai: formatAngka(opnameProduk.stock_good),
                },
                {
                  label: "Stok fisik",
                  nilai: formatAngka(opnameFisikAngka ?? 0),
                },
                {
                  label: "Selisih",
                  nilai: `${opnameSelisih > 0 ? "+" : ""}${formatAngka(opnameSelisih)}`,
                  tebal: true,
                  merah: opnameSelisih < 0,
                },
              ]
            : []
        }
        catatan={
          opnameSelisih !== null && perluKonfirmasiOpname(opnameSelisih)
            ? "Selisihnya besar. Pastikan hitungan fisik sudah benar sebelum menyimpan."
            : undefined
        }
        labelKonfirmasi="Ya, simpan koreksi"
        labelProses="Menyimpan…"
        sibuk={busy}
        onBatal={() => setKonfirmasi(null)}
        onKonfirmasi={() => void simpanOpname()}
      />

      <KonfirmasiDialog
        terbuka={konfirmasi === "eceran"}
        judul="Buka eceran ini?"
        keterangan="Stok kemasan berkurang, stok eceran bertambah, harga beli eceran terhitung dari kemasan."
        baris={
          eceranBesar && eceranKecil
            ? [
                {
                  label: eceranBesar.name,
                  nilai: `${formatAngka(eceranBesar.stock_good)} menjadi ${formatAngka(eceranBesar.stock_good - eceranQtyAngka)}`,
                },
                {
                  label: "Qty dibuka",
                  nilai: `${formatAngka(eceranQtyAngka)} kemasan`,
                },
                {
                  label: eceranKecil.name,
                  nilai: `${formatAngka(eceranKecil.stock_good)} menjadi ${formatAngka(eceranKecil.stock_good + eceranHasil)}`,
                  tebal: true,
                },
              ]
            : []
        }
        labelKonfirmasi="Ya, buka eceran"
        labelProses="Memproses…"
        sibuk={busy}
        onBatal={() => setKonfirmasi(null)}
        onKonfirmasi={() => void simpanEceran()}
      />
    </div>
  );
}
