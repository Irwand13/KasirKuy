"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ErrorBanner,
  Field,
  PageHeader,
  SuccessBanner,
} from "@/components/AdminUi";
import KonfirmasiDialog from "@/components/KonfirmasiDialog";
import Ikon from "@/components/Ikon";
import Spinner from "@/components/Spinner";
import {
  formatAngka,
  formatRupiah,
  formatTanggal,
  formatTanggalJam,
  hariIniWib,
  parseRupiahInput,
} from "@/lib/format";
import { pesanError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import { hariBerikutnya } from "@/lib/tanggal";
import type { Product, StockMovement, StockReceipt, Supplier } from "@/lib/types";

const SELECT_RECEIPTS =
  "*, suppliers(name), profiles:profiles!stock_receipts_created_by_fkey(name), stock_movements(*, products(name))";
const SELECT_LEGACY =
  "*, products(name), profiles:profiles!stock_movements_user_id_fkey(name)";

interface Baris {
  key: number;
  product: Product | null;
  cari: string;
  qty: string;
  hargaBeli: number;
}

let barisKey = 0;
function barisKosong(): Baris {
  return {
    key: ++barisKey,
    product: null,
    cari: "",
    qty: "",
    hargaBeli: 0,
  };
}

export default function BarangMasukClient({
  initialProducts,
  initialSuppliers,
  initialReceipts,
  initialLegacy,
  initialError,
}: {
  initialProducts: Product[];
  initialSuppliers: Supplier[];
  initialReceipts: StockReceipt[];
  initialLegacy: StockMovement[];
  initialError: string | null;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [receipts, setReceipts] = useState(initialReceipts);
  const [legacy, setLegacy] = useState(initialLegacy);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aksi, setAksi] = useState<string | null>(null);
  const [konfirmasi, setKonfirmasi] = useState<
    | { jenis: "simpan" }
    | { jenis: "supplier"; supplier: Supplier }
    | null
  >(null);

  // Form pengiriman: supplier dulu, lalu banyak baris barang.
  const [supplierId, setSupplierId] = useState("");
  const [tanggal, setTanggal] = useState(hariIniWib());
  const [catatan, setCatatan] = useState("");
  // Kunci baris awal tetap 0 supaya HTML server dan klien sama
  // (counter global barisKey berubah tiap render server).
  const [baris, setBaris] = useState<Baris[]>([
    { key: 0, product: null, cari: "", qty: "", hargaBeli: 0 },
  ]);

  // Tambah supplier cepat + kelola supplier
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [namaSupplier, setNamaSupplier] = useState("");
  const [telpSupplier, setTelpSupplier] = useState("");
  const [catatanSupplier, setCatatanSupplier] = useState("");
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);

  // Dropdown hasil pencarian produk dirender lewat portal dengan posisi
  // fixed: dropdown absolute di dalam tabel terpotong wadah
  // overflow-x-auto (overflow-y ikut jadi auto), pilihan tidak kelihatan.
  const [dropdownKey, setDropdownKey] = useState<number | null>(null);
  const [dropdownRect, setDropdownRect] = useState<DOMRect | null>(null);
  // Indeks hasil pencarian yang tersorot untuk navigasi keyboard.
  const [sorot, setSorot] = useState(0);
  const inputCariRefs = useRef(new Map<number, HTMLInputElement>());
  const inputQtyRefs = useRef(new Map<number, HTMLInputElement>());
  const supplierRef = useRef<HTMLSelectElement>(null);
  const tanggalRef = useRef<HTMLInputElement>(null);
  const namaSupplierRef = useRef<HTMLInputElement>(null);
  // Error validasi tampil di dekat field-nya, bukan hanya banner atas.
  const [galat, setGalat] = useState<{
    supplier?: string;
    tanggal?: string;
    umum?: string;
    supplierBaru?: string;
    baris?: { key: number; kolom: "produk" | "qty"; pesan: string };
  }>({});

  function bukaDropdown(key: number) {
    setDropdownKey(key);
    setSorot(0);
    const el = inputCariRefs.current.get(key);
    if (el) setDropdownRect(el.getBoundingClientRect());
  }

  function tutupDropdown(key: number) {
    setDropdownKey((prev) => (prev === key ? null : prev));
  }

  // Ikuti posisi input saat halaman/tabel digeser atau jendela berubah.
  useEffect(() => {
    if (dropdownKey === null) return;
    const perbarui = () => {
      const el = inputCariRefs.current.get(dropdownKey);
      if (el) setDropdownRect(el.getBoundingClientRect());
    };
    window.addEventListener("scroll", perbarui, true);
    window.addEventListener("resize", perbarui);
    return () => {
      window.removeEventListener("scroll", perbarui, true);
      window.removeEventListener("resize", perbarui);
    };
  }, [dropdownKey]);

  // Filter + detail riwayat: langsung per hari ini.
  const [dari, setDari] = useState(hariIniWib());
  const [sampai, setSampai] = useState(hariIniWib());
  const [filterSupplierId, setFilterSupplierId] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const filterRef = useRef(0);

  const supplierAktif = useMemo(
    () => suppliers.filter((s) => s.is_active),
    [suppliers],
  );

  const totalQty = baris.reduce(
    (sum, b) => sum + Number(b.qty.replace(/[^\d]/g, "") || 0),
    0,
  );
  const totalBelanja = baris.reduce(
    (sum, b) => sum + Number(b.qty.replace(/[^\d]/g, "") || 0) * b.hargaBeli,
    0,
  );

  function hasilCari(cari: string): Product[] {
    const q = cari.trim().toLowerCase();
    const daftar = q
      ? products.filter((p) => p.name.toLowerCase().includes(q))
      : products;
    return daftar.slice(0, 30);
  }

  function ubahBaris(key: number, patch: Partial<Baris>) {
    setBaris((prev) =>
      prev.map((b) => (b.key === key ? { ...b, ...patch } : b)),
    );
  }

  function pilihProduk(key: number, p: Product) {
    ubahBaris(key, {
      product: p,
      cari: p.name,
      hargaBeli: p.cost_price ?? 0,
    });
    tutupDropdown(key);
  }

  async function muatProduk() {
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from("products")
      .select("*, categories(name)")
      .eq("is_active", true)
      .order("name")
      .limit(2000);
    if (err) setError(pesanError(err));
    else setProducts((data ?? []) as Product[]);
  }

  async function muatSupplier() {
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from("suppliers")
      .select("*")
      .order("name")
      .limit(500);
    if (err) setError(pesanError(err));
    else setSuppliers((data ?? []) as Supplier[]);
  }

  async function muatRiwayat(
    dariTgl: string,
    sampaiTgl: string,
    supplier: string,
  ) {
    const supabase = createClient();
    let receiptReq = supabase
      .from("stock_receipts")
      .select(SELECT_RECEIPTS)
      .order("receipt_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100);
    if (dariTgl) receiptReq = receiptReq.gte("receipt_date", dariTgl);
    if (sampaiTgl) receiptReq = receiptReq.lte("receipt_date", sampaiTgl);
    if (supplier) receiptReq = receiptReq.eq("supplier_id", supplier);

    let legacyReq = supabase
      .from("stock_movements")
      .select(SELECT_LEGACY)
      .eq("type", "in")
      .is("receipt_id", null)
      .order("created_at", { ascending: false })
      .limit(100);
    if (dariTgl)
      legacyReq = legacyReq.gte("created_at", `${dariTgl}T00:00:00+07:00`);
    if (sampaiTgl)
      legacyReq = legacyReq.lt(
        "created_at",
        `${hariBerikutnya(sampaiTgl)}T00:00:00+07:00`,
      );

    const [receiptRes, legacyRes] = await Promise.all([
      receiptReq,
      // Entri satuan lama tidak punya supplier; sembunyikan saat
      // filter supplier aktif.
      supplier
        ? Promise.resolve({ data: [], error: null })
        : legacyReq,
    ]);
    if (receiptRes.error) setError(pesanError(receiptRes.error));
    else setReceipts((receiptRes.data ?? []) as unknown as StockReceipt[]);
    if (legacyRes.error) setError(pesanError(legacyRes.error));
    else setLegacy((legacyRes.data ?? []) as StockMovement[]);
  }

  async function simpanSupplier() {
    const nama = namaSupplier.trim();
    if (!nama) {
      setGalat((g) => ({ ...g, supplierBaru: "Nama supplier wajib diisi." }));
      namaSupplierRef.current?.focus();
      return;
    }
    setGalat((g) => ({ ...g, supplierBaru: undefined }));
    setAksi("supplier");
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const supabase = createClient();
      const payload = {
        name: nama,
        phone: telpSupplier.trim() || null,
        note: catatanSupplier.trim() || null,
      };
      if (editingSupplier) {
        const { error: err } = await supabase
          .from("suppliers")
          .update(payload)
          .eq("id", editingSupplier.id);
        if (err) throw err;
        setInfo(`Supplier "${nama}" diperbarui.`);
      } else {
        const { data, error: err } = await supabase
          .from("suppliers")
          .insert(payload)
          .select()
          .single();
        if (err) throw err;
        setSupplierId((data as Supplier).id);
        setInfo(`Supplier "${nama}" ditambahkan dan dipilih.`);
      }
      setNamaSupplier("");
      setTelpSupplier("");
      setCatatanSupplier("");
      setEditingSupplier(null);
      setSupplierFormOpen(false);
      await muatSupplier();
    } catch (err) {
      setError(pesanError(err));
    } finally {
      setBusy(false);
      setAksi(null);
    }
  }

  function bukaEditSupplier(s: Supplier) {
    setEditingSupplier(s);
    setNamaSupplier(s.name);
    setTelpSupplier(s.phone ?? "");
    setCatatanSupplier(s.note ?? "");
    setSupplierFormOpen(true);
  }

  async function toggleAktifSupplier(s: Supplier) {
    setAksi("supplier");
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase
        .from("suppliers")
        .update({ is_active: !s.is_active })
        .eq("id", s.id);
      if (err) throw err;
      if (s.is_active && supplierId === s.id) setSupplierId("");
      setInfo(
        s.is_active
          ? `Supplier "${s.name}" dinonaktifkan.`
          : `Supplier "${s.name}" diaktifkan kembali.`,
      );
      await muatSupplier();
    } catch (err) {
      setError(pesanError(err));
    } finally {
      setBusy(false);
      setAksi(null);
      setKonfirmasi(null);
    }
  }

  // Simpan pengiriman tidak langsung jalan: validasi dulu, lalu card
  // konfirmasi menyebut supplier, jenis, unit, dan total belanja.
  function mintaKonfirmasiSimpan(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const hasil = validasiPengiriman();
    if (hasil) {
      setGalat(hasil.galat);
      hasil.fokus?.();
      return;
    }
    setGalat({});
    setError(null);
    setKonfirmasi({ jenis: "simpan" });
  }

  function validasiPengiriman(): {
    galat: typeof galat;
    fokus?: () => void;
  } | null {
    if (!supplierId)
      return {
        galat: { supplier: "Pilih supplier dulu." },
        fokus: () => supplierRef.current?.focus(),
      };
    if (!tanggal)
      return {
        galat: { tanggal: "Tanggal pengiriman wajib diisi." },
        fokus: () => tanggalRef.current?.focus(),
      };
    if (tanggal > hariIniWib())
      return {
        galat: {
          tanggal: "Tanggal pengiriman tidak boleh di masa depan.",
        },
        fokus: () => tanggalRef.current?.focus(),
      };
    const terisi = baris.filter((b) => b.product || b.qty || b.cari.trim());
    if (terisi.length === 0)
      return {
        galat: { umum: "Isi minimal satu barang." },
        fokus: () => inputCariRefs.current.get(baris[0]?.key)?.focus(),
      };
    const terlihat = new Set<string>();
    for (const b of terisi) {
      if (!b.product)
        return {
          galat: {
            baris: {
              key: b.key,
              kolom: "produk",
              pesan:
                "Produk baris ini belum dipilih dari hasil pencarian. Klik salah satu hasil di bawah ketikan.",
            },
          },
          fokus: () => inputCariRefs.current.get(b.key)?.focus(),
        };
      const jumlah = Number(b.qty.replace(/[^\d]/g, ""));
      if (!jumlah || jumlah <= 0)
        return {
          galat: {
            baris: {
              key: b.key,
              kolom: "qty",
              pesan: `Qty ${b.product.name} harus lebih dari 0.`,
            },
          },
          fokus: () => inputQtyRefs.current.get(b.key)?.focus(),
        };
      if (terlihat.has(b.product.id))
        return {
          galat: {
            baris: {
              key: b.key,
              kolom: "produk",
              pesan: `Produk ${b.product.name} muncul dua kali. Gabungkan qty-nya dalam satu baris.`,
            },
          },
          fokus: () => inputCariRefs.current.get(b.key)?.focus(),
        };
      terlihat.add(b.product.id);
    }
    return null;
  }

  async function simpan() {
    const terisi = baris.filter((b) => b.product || b.qty || b.cari.trim());

    setAksi("simpan");
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase.rpc("receive_stock", {
        p_supplier_id: supplierId,
        p_date: tanggal,
        p_note: catatan.trim() || null,
        p_items: terisi.map((b) => ({
          product_id: b.product!.id,
          qty: Number(b.qty.replace(/[^\d]/g, "")),
          unit_cost: b.hargaBeli,
        })),
      });
      if (err) throw err;
      const hasil = data as {
        total_qty: number;
        total_cost: number;
        item_count: number;
      } | null;
      const namaSupplierTerpilih =
        suppliers.find((s) => s.id === supplierId)?.name ?? "supplier";
      setInfo(
        `Pengiriman dari ${namaSupplierTerpilih} tercatat: ${formatAngka(hasil?.item_count ?? terisi.length)} jenis barang, total ${formatAngka(hasil?.total_qty ?? totalQty)} unit, belanja ${formatRupiah(hasil?.total_cost ?? totalBelanja)}. Stok bertambah dan harga beli produk menjadi rata-rata tertimbang.`,
      );
      setBaris([barisKosong()]);
      setCatatan("");
      setTanggal(hariIniWib());
      await Promise.all([
        muatProduk(),
        muatRiwayat(dari, sampai, filterSupplierId),
      ]);
    } catch (err) {
      setError(pesanError(err));
    } finally {
      setBusy(false);
      setAksi(null);
      setKonfirmasi(null);
    }
  }

  async function terapkanFilter(
    dariBaru = dari,
    sampaiBaru = sampai,
    supplierBaru = filterSupplierId,
  ) {
    if (dariBaru && sampaiBaru && dariBaru > sampaiBaru) {
      setError("Tanggal awal filter tidak boleh sesudah tanggal akhir.");
      return;
    }
    setError(null);
    const requestId = ++filterRef.current;
    setAksi("filter");
    setBusy(true);
    try {
      await muatRiwayat(dariBaru, sampaiBaru, supplierBaru);
    } catch (err) {
      setError(pesanError(err));
    } finally {
      if (requestId === filterRef.current) {
        setBusy(false);
        setAksi(null);
      }
    }
  }

  async function resetFilter() {
    const hariIni = hariIniWib();
    setDari(hariIni);
    setSampai(hariIni);
    setFilterSupplierId("");
    setError(null);
    setAksi("filter");
    setBusy(true);
    try {
      await muatRiwayat(hariIni, hariIni, "");
    } catch (err) {
      setError(pesanError(err));
    } finally {
      setBusy(false);
      setAksi(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Barang Masuk"
        description="Catat satu pengiriman supplier berisi banyak barang, sekali simpan"
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      <div className="mb-5 grid items-start gap-4 lg:grid-cols-[1.55fr_1fr]">
      <form onSubmit={mintaKonfirmasiSimpan} className="sheet min-w-0 px-4 py-4">
        <div className="section-head">
          <h2>Pengiriman Baru</h2>
          <span className="text-xs text-ink-soft">Satu supplier, banyak barang, sekali simpan</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Supplier" className="sm:col-span-2">
            <div className="flex gap-2">
              <select
                ref={supplierRef}
                className="input min-w-0"
                value={supplierId}
                onChange={(e) => {
                  setSupplierId(e.target.value);
                  setGalat((g) => ({ ...g, supplier: undefined }));
                }}
                aria-invalid={galat.supplier ? true : undefined}
                aria-describedby={galat.supplier ? "galat-supplier" : undefined}
              >
                <option value="">Pilih supplier...</option>
                {supplierAktif.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.phone ? ` · ${s.phone}` : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn shrink-0"
                disabled={busy}
                onClick={() => {
                  setEditingSupplier(null);
                  setNamaSupplier("");
                  setTelpSupplier("");
                  setCatatanSupplier("");
                  setSupplierFormOpen((open) => !open);
                }}
              >
                Supplier Baru
              </button>
            </div>
            {galat.supplier && (
              <p
                id="galat-supplier"
                role="alert"
                className="mt-1 text-xs font-semibold text-danger"
              >
                {galat.supplier}
              </p>
            )}
            {supplierAktif.length === 0 && (
              <p className="mt-1 text-xs text-ink-soft">
                Belum ada supplier aktif. Tambahkan lewat tombol Supplier Baru.
              </p>
            )}
            {supplierId &&
              (() => {
                const terpilih = suppliers.find((x) => x.id === supplierId);
                if (!terpilih) return null;
                return (
                  <p className="-mb-2 flex flex-wrap gap-x-2 text-[0.83rem]">
                    <button
                      type="button"
                      className="inline-flex min-h-11 items-center rounded px-1.5 md:min-h-9 font-semibold text-accent-dark hover:underline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
                      disabled={busy}
                      onClick={() => bukaEditSupplier(terpilih)}
                    >
                      Edit supplier ini
                    </button>
                    <button
                      type="button"
                      className="inline-flex min-h-11 items-center rounded px-1.5 md:min-h-9 font-semibold text-danger hover:underline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
                      disabled={busy}
                      onClick={() => setKonfirmasi({ jenis: "supplier", supplier: terpilih })}
                    >
                      Nonaktifkan
                    </button>
                  </p>
                );
              })()}
            {suppliers.some((x) => !x.is_active) && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-soft">
                <span>Supplier nonaktif:</span>
                {suppliers
                  .filter((x) => !x.is_active)
                  .map((x) => (
                    <span key={x.id} className="inline-flex items-center">
                      {x.name}
                      <button
                        type="button"
                        className="inline-flex min-h-11 items-center rounded px-1.5 md:min-h-9 text-[0.83rem] font-semibold text-accent-dark hover:underline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
                        disabled={busy}
                        onClick={() => setKonfirmasi({ jenis: "supplier", supplier: x })}
                      >
                        Aktifkan
                      </button>
                    </span>
                  ))}
              </p>
            )}
          </Field>
          <Field label="Tanggal pengiriman">
            <input
              ref={tanggalRef}
              type="date"
              className="input"
              value={tanggal}
              max={hariIniWib()}
              onChange={(e) => {
                setTanggal(e.target.value);
                setGalat((g) => ({ ...g, tanggal: undefined }));
              }}
              aria-invalid={galat.tanggal ? true : undefined}
              aria-describedby={galat.tanggal ? "galat-tanggal" : undefined}
            />
            {galat.tanggal && (
              <p
                id="galat-tanggal"
                role="alert"
                className="mt-1 text-xs font-semibold text-danger"
              >
                {galat.tanggal}
              </p>
            )}
          </Field>
          <Field label="Catatan pengiriman">
            <input
              className="input"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Mis. nomor surat jalan / nota"
            />
          </Field>
        </div>


        {supplierFormOpen && (
          <div
            className="mt-3 grid grid-cols-1 gap-3 rounded-md border border-line px-3 py-3 sm:grid-cols-3"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void simpanSupplier();
              }
            }}
          >
            <Field label="Nama supplier">
              <input
                ref={namaSupplierRef}
                className="input"
                value={namaSupplier}
                onChange={(e) => {
                  setNamaSupplier(e.target.value);
                  setGalat((g) => ({ ...g, supplierBaru: undefined }));
                }}
                aria-invalid={galat.supplierBaru ? true : undefined}
                aria-describedby={
                  galat.supplierBaru ? "galat-supplier-baru" : undefined
                }
                autoFocus
              />
              {galat.supplierBaru && (
                <p
                  id="galat-supplier-baru"
                  role="alert"
                  className="mt-1 text-xs font-semibold text-danger"
                >
                  {galat.supplierBaru}
                </p>
              )}
            </Field>
            <Field label="Telepon (opsional)">
              <input
                type="tel"
                autoComplete="tel"
                className="input"
                value={telpSupplier}
                onChange={(e) => setTelpSupplier(e.target.value)}
              />
            </Field>
            <Field label="Catatan (opsional)">
              <input
                className="input"
                value={catatanSupplier}
                onChange={(e) => setCatatanSupplier(e.target.value)}
                placeholder="Mis. alamat, jadwal kirim"
              />
            </Field>
            <div className="flex gap-2 sm:col-span-3">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void simpanSupplier()}
              >
                {aksi === "supplier" ? (
                  <>
                    <Spinner /> Menyimpan…
                  </>
                ) : editingSupplier ? (
                  "Simpan Perubahan Supplier"
                ) : (
                  "Tambah Supplier"
                )}
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  setSupplierFormOpen(false);
                  setEditingSupplier(null);
                }}
              >
                Batal
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="tbl tbl-lebar">
            <caption className="sr-only">
              Baris barang pengiriman. Ketik nama produk lalu pilih dari
              hasil pencarian.
            </caption>
            <thead>
              <tr>
                <th style={{ width: 36 }}>No</th>
                <th style={{ minWidth: 230 }}>Produk</th>
                <th className="num" style={{ width: 110 }}>Qty Masuk</th>
                <th className="num" style={{ width: 160 }}>Harga Beli / Unit</th>
                <th className="num" style={{ width: 160 }}>Subtotal</th>
                <th style={{ width: 76 }}><span className="sr-only">Aksi baris</span></th>
              </tr>
            </thead>
            <tbody>
          {baris.map((b, index) => {
            const jumlah = Number(b.qty.replace(/[^\d]/g, "") || 0);
            return (
              <tr key={b.key}>
                <td>{index + 1}</td>
                <td>
                  <input
                    ref={(el) => {
                      if (el) inputCariRefs.current.set(b.key, el);
                      else inputCariRefs.current.delete(b.key);
                    }}
                    className="input"
                    placeholder="Ketik nama produk, lalu pilih hasilnya..."
                    aria-label={`Produk baris ${index + 1}`}
                    role="combobox"
                    aria-expanded={dropdownKey === b.key}
                    aria-controls={`hasil-produk-${b.key}`}
                    aria-activedescendant={
                      dropdownKey === b.key &&
                      hasilCari(b.cari)[sorot]
                        ? `hasil-${b.key}-${hasilCari(b.cari)[sorot].id}`
                        : undefined
                    }
                    aria-invalid={
                      galat.baris?.key === b.key &&
                      galat.baris.kolom === "produk"
                        ? true
                        : undefined
                    }
                    value={b.cari}
                    onChange={(e) => {
                      ubahBaris(b.key, {
                        cari: e.target.value,
                        product: null,
                      });
                      setGalat((g) => ({ ...g, baris: undefined, umum: undefined }));
                      bukaDropdown(b.key);
                    }}
                    onFocus={() => bukaDropdown(b.key)}
                    onBlur={() =>
                      setTimeout(() => tutupDropdown(b.key), 120)
                    }
                    onKeyDown={(e) => {
                      const hasil = hasilCari(b.cari);
                      if (e.key === "Escape") {
                        tutupDropdown(b.key);
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        if (dropdownKey !== b.key) bukaDropdown(b.key);
                        else
                          setSorot((v) =>
                            hasil.length ? (v + 1) % hasil.length : 0,
                          );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setSorot((v) =>
                          hasil.length
                            ? (v - 1 + hasil.length) % hasil.length
                            : 0,
                        );
                      } else if (
                        e.key === "Enter" &&
                        dropdownKey === b.key &&
                        hasil[sorot]
                      ) {
                        e.preventDefault();
                        pilihProduk(b.key, hasil[sorot]);
                      }
                    }}
                    autoComplete="off"
                  />
                  {galat.baris?.key === b.key &&
                    galat.baris.kolom === "produk" && (
                      <p
                        role="alert"
                        className="mt-1 text-xs font-semibold text-danger"
                      >
                        {galat.baris.pesan}
                      </p>
                    )}
                  {b.product && (
                    <p className="mt-1 text-xs text-ink-soft">
                      Stok baik saat ini {formatAngka(b.product.stock_good)}
                      {jumlah > 0 &&
                        `, menjadi ${formatAngka(b.product.stock_good + jumlah)}`}
                    </p>
                  )}
                </td>
                <td>
                  <input
                    ref={(el) => {
                      if (el) inputQtyRefs.current.set(b.key, el);
                      else inputQtyRefs.current.delete(b.key);
                    }}
                    className="input text-right"
                    inputMode="numeric"
                    placeholder="0"
                    aria-label={`Qty masuk baris ${index + 1}`}
                    aria-invalid={
                      galat.baris?.key === b.key && galat.baris.kolom === "qty"
                        ? true
                        : undefined
                    }
                    value={b.qty}
                    onChange={(e) => {
                      ubahBaris(b.key, {
                        qty: e.target.value.replace(/[^\d]/g, ""),
                      });
                      setGalat((g) => ({ ...g, baris: undefined, umum: undefined }));
                    }}
                  />
                  {galat.baris?.key === b.key &&
                    galat.baris.kolom === "qty" && (
                      <p
                        role="alert"
                        className="mt-1 text-xs font-semibold text-danger"
                      >
                        {galat.baris.pesan}
                      </p>
                    )}
                </td>
                <td>
                  <input
                    className="input text-right"
                    inputMode="numeric"
                    placeholder="0"
                    aria-label={`Harga beli per unit baris ${index + 1}`}
                    value={b.hargaBeli === 0 ? "" : formatAngka(b.hargaBeli)}
                    onChange={(e) =>
                      ubahBaris(b.key, {
                        hargaBeli: parseRupiahInput(e.target.value),
                      })
                    }
                  />
                </td>
                <td className="num font-bold whitespace-nowrap">
                  {jumlah * b.hargaBeli > 0
                    ? formatRupiah(jumlah * b.hargaBeli)
                    : "—"}
                </td>
                <td>
                  <button
                    type="button"
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded px-2 md:min-h-9 text-sm font-semibold text-danger hover:underline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
                    aria-label={`Hapus baris ${index + 1}`}
                    title="Hapus"
                    disabled={busy || baris.length === 1}
                    onClick={() =>
                      setBaris((prev) => prev.filter((x) => x.key !== b.key))
                    }
                  >
                    <Ikon nama="sampah" ukuran={18} />
                  </button>
                </td>
              </tr>
            );
          })}
            </tbody>
          </table>
        </div>

        {galat.umum && (
          <p role="alert" className="mt-3 text-sm font-semibold text-danger">
            {galat.umum}
          </p>
        )}
        <div className="total-line mt-3 flex flex-wrap items-center gap-3 pt-3">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => setBaris((prev) => [...prev, barisKosong()])}
          >
            Tambah Baris
          </button>
          <p className="text-sm">
            Total{" "}
            <span className="font-bold">{formatAngka(totalQty)} unit</span>{" "}
            · belanja{" "}
            <span className="font-bold">{formatRupiah(totalBelanja)}</span>
          </p>
          <button
            type="submit"
            className="btn btn-primary ml-auto"
            disabled={busy}
          >
            {aksi === "simpan" ? (
              <>
                <Spinner /> Menyimpan…
              </>
            ) : (
              "Simpan Pengiriman"
            )}
          </button>
        </div>
        <p className="mt-2 text-xs text-ink-soft">
          Harga beli produk menjadi rata-rata tertimbang stok lama dan
          barang masuk ini (dasar hitung laba). Isi 0 bila harga beli belum
          diketahui, harga beli lama tidak berubah.
        </p>
      </form>

      <div className="grid gap-4">
        <section className="sheet px-4 py-4" aria-label="Ringkasan pengiriman baru">
          <div className="section-head">
            <h2>Ringkasan</h2>
          </div>
          <dl className="text-sm">
            <div className="flex items-baseline justify-between gap-3 border-b border-dotted border-line py-2">
              <dt className="text-ink-soft">Total unit</dt>
              <dd className="font-bold">{formatAngka(totalQty)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-b border-dotted border-line py-2">
              <dt className="text-ink-soft">Jenis barang</dt>
              <dd className="font-bold">
                {formatAngka(baris.filter((b) => b.product).length)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-ink-soft">Total belanja</dt>
              <dd className="font-display text-lg font-extrabold text-accent-dark">
                {formatRupiah(totalBelanja)}
              </dd>
            </div>
          </dl>
        </section>

        <section className="sheet px-4 py-4" aria-label="Filter riwayat pengiriman">
          <div className="section-head">
            <h2>Riwayat Pengiriman</h2>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn rounded-full"
              disabled={busy}
              onClick={() => {
                const hariIni = hariIniWib();
                setDari(hariIni);
                setSampai(hariIni);
                void terapkanFilter(hariIni, hariIni, filterSupplierId);
              }}
            >
              Hari Ini
            </button>
            <button
              type="button"
              className="btn rounded-full"
              disabled={busy}
              onClick={() => {
                setDari("");
                setSampai("");
                void terapkanFilter("", "", filterSupplierId);
              }}
            >
              Semua
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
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
            <Field label="Supplier" className="col-span-2">
              <select
                className="input min-w-0"
                value={filterSupplierId}
                onChange={(e) => setFilterSupplierId(e.target.value)}
              >
                <option value="">Semua supplier</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={busy}
              onClick={() => void terapkanFilter()}
            >
              {aksi === "filter" ? (
                <>
                  <Spinner /> Memuat…
                </>
              ) : (
                "Terapkan Filter"
              )}
            </button>
            {(dari || sampai || filterSupplierId) && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void resetFilter()}
              >
                Reset
              </button>
            )}
          </div>
        </section>
      </div>
      </div>

      <div className="sheet mb-5 overflow-x-auto" aria-busy={aksi === "filter"}>
        <table className="tbl tbl-lebar-xl">
          <caption className="sr-only">Riwayat pengiriman supplier</caption>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Supplier</th>
              <th className="num">Jenis Barang</th>
              <th className="num">Total Qty</th>
              <th className="num">Total Belanja</th>
              <th>Catatan</th>
              <th>Oleh</th>
              <th className="num">Detail</th>
            </tr>
          </thead>
          <tbody>
            {receipts.map((r) => {
              const detail = r.stock_movements ?? [];
              const terbuka = expandedId === r.id;
              return [
                <tr key={r.id}>
                  <td className="whitespace-nowrap">
                    {formatTanggal(`${r.receipt_date}T00:00:00+07:00`)}
                  </td>
                  <td className="font-medium">{r.suppliers?.name ?? "—"}</td>
                  <td className="num">{formatAngka(detail.length)}</td>
                  <td className="num font-semibold">
                    +{formatAngka(r.total_qty)}
                  </td>
                  <td className="num">{formatRupiah(r.total_cost)}</td>
                  <td>{r.note ?? "—"}</td>
                  <td>{r.profiles?.name ?? "—"}</td>
                  <td className="num">
                    <button
                      type="button"
                      className="btn btn-kecil"
                      aria-expanded={terbuka}
                      aria-controls={`detail-pengiriman-${r.id}`}
                      aria-label={`${terbuka ? "Tutup" : "Lihat"} barang pengiriman ${r.suppliers?.name ?? ""}`}
                      onClick={() => setExpandedId(terbuka ? null : r.id)}
                    >
                      {terbuka ? "Tutup" : "Lihat Barang"}
                    </button>
                  </td>
                </tr>,
                terbuka ? (
                  <tr key={`${r.id}-detail`} id={`detail-pengiriman-${r.id}`}>
                    <td colSpan={8} className="bg-paper px-4 py-3">
                      {detail.length === 0 ? (
                        <p className="text-sm text-ink-soft">
                          Detail barang tidak tersedia.
                        </p>
                      ) : (
                        <table className="tbl">
                          <thead>
                            <tr>
                              <th>Produk</th>
                              <th className="num">Qty</th>
                              <th className="num">Harga Beli</th>
                              <th className="num">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detail.map((m) => (
                              <tr key={m.id}>
                                <td className="font-medium">
                                  {m.products?.name ?? "—"}
                                </td>
                                <td className="num">
                                  +{formatAngka(m.qty)}
                                </td>
                                <td className="num">
                                  {m.unit_cost
                                    ? formatRupiah(m.unit_cost)
                                    : "—"}
                                </td>
                                <td className="num">
                                  {formatRupiah(m.qty * (m.unit_cost ?? 0))}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </td>
                  </tr>
                ) : null,
              ];
            })}
            {receipts.length === 0 && (
              <tr>
                <td colSpan={8} className="py-8 text-center text-ink-soft">
                  <div
                    className="sticky left-0"
                    style={{
                      width: "min(24rem, calc(100vw - 4rem))",
                      marginLeft:
                        "min(calc((100% - min(24rem, calc(100vw - 4rem))) / 2), max(0px, calc(100vw - 28rem)))",
                    }}
                  >
                  {dari || sampai || filterSupplierId ? (
                    <>
                      <p>Tidak ada pengiriman pada filter itu.</p>
                      <button
                        type="button"
                        className="btn mt-3"
                        disabled={busy}
                        onClick={() => void resetFilter()}
                      >
                        Reset Filter ke Hari Ini
                      </button>
                    </>
                  ) : (
                    <p>
                      Belum ada pengiriman supplier tercatat. Catat lewat
                      form Pengiriman Baru di atas.
                    </p>
                  )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {legacy.length > 0 && (
        <>
          <h2 className="mb-2 text-[1.05rem] font-extrabold">
            Barang Masuk Satuan (catatan lama)
          </h2>
          <div className="sheet overflow-x-auto">
            <table className="tbl tbl-lebar">
              <caption className="sr-only">
                Barang masuk satuan catatan lama
              </caption>
              <thead>
                <tr>
                  <th style={{ width: 160 }}>Tanggal</th>
                  <th style={{ minWidth: 190 }}>Produk</th>
                  <th className="num" style={{ width: 120 }}>
                    Qty Masuk
                  </th>
                  <th style={{ width: 220 }}>Catatan</th>
                  <th style={{ width: 140 }}>Oleh</th>
                </tr>
              </thead>
              <tbody>
                {legacy.map((m) => (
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
              </tbody>
            </table>
          </div>
        </>
      )}

      {dropdownKey !== null &&
        dropdownRect &&
        (() => {
          const barisAktif = baris.find((b) => b.key === dropdownKey);
          if (!barisAktif) return null;
          const hasil = hasilCari(barisAktif.cari);
          const ruangBawah = window.innerHeight - dropdownRect.bottom;
          const bukaKeAtas = ruangBawah < 200 && dropdownRect.top > ruangBawah;
          const lebar = Math.min(dropdownRect.width, window.innerWidth - 16);
          const kiri = Math.max(
            8,
            Math.min(dropdownRect.left, window.innerWidth - lebar - 8),
          );
          return createPortal(
            <div
              className="fixed z-50 overflow-y-auto rounded-md border border-line bg-panel shadow-lg"
              style={{
                left: kiri,
                width: lebar,
                maxHeight: Math.max(
                  120,
                  Math.min(288, (bukaKeAtas ? dropdownRect.top : ruangBawah) - 12),
                ),
                ...(bukaKeAtas
                  ? { bottom: window.innerHeight - dropdownRect.top + 4 }
                  : { top: dropdownRect.bottom + 4 }),
              }}
              role="listbox"
              id={`hasil-produk-${barisAktif.key}`}
              aria-label="Hasil pencarian produk"
            >
              {hasil.length === 0 ? (
                <p className="px-3 py-2.5 text-sm text-ink-soft">
                  Produk tidak ditemukan. Periksa ejaannya, atau{" "}
                  <Link
                    href="/produk"
                    className="font-semibold text-accent-dark underline"
                  >
                    tambah produk di halaman Produk
                  </Link>
                  .
                </p>
              ) : (
                hasil.map((prod, idx) => (
                  <button
                    key={prod.id}
                    id={`hasil-${barisAktif.key}-${prod.id}`}
                    type="button"
                    role="option"
                    aria-selected={idx === sorot}
                    tabIndex={-1}
                    className={`flex min-h-11 w-full items-center gap-3 border-b border-line/60 px-3 py-2 text-left text-sm last:border-b-0 hover:bg-paper ${
                      idx === sorot
                        ? "bg-paper shadow-[inset_3px_0_0_var(--color-accent)]"
                        : ""
                    }`}
                    onMouseEnter={() => setSorot(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pilihProduk(barisAktif.key, prod);
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {prod.name}
                      </span>
                      <span className="block text-xs text-ink-soft">
                        {[
                          prod.categories?.name,
                          prod.merk,
                          `Stok baik ${formatAngka(prod.stock_good)}`,
                          prod.cost_price > 0
                            ? `Harga beli ${formatRupiah(prod.cost_price)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>,
            document.body,
          );
        })()}

      <KonfirmasiDialog
        terbuka={konfirmasi?.jenis === "simpan"}
        judul="Simpan pengiriman ini?"
        keterangan="Stok bertambah dan harga beli produk menjadi rata-rata tertimbang."
        baris={[
          {
            label: "Supplier",
            nilai: suppliers.find((x) => x.id === supplierId)?.name ?? "-",
          },
          { label: "Tanggal", nilai: formatTanggal(tanggal) },
          {
            label: "Jenis barang",
            nilai: `${formatAngka(baris.filter((b) => b.product).length)} jenis`,
          },
          { label: "Total unit", nilai: `${formatAngka(totalQty)} unit` },
          {
            label: "Total belanja",
            nilai: formatRupiah(totalBelanja),
            tebal: true,
          },
        ]}
        labelKonfirmasi="Ya, simpan pengiriman"
        labelProses="Menyimpan…"
        sibuk={busy && aksi === "simpan"}
        onBatal={() => setKonfirmasi(null)}
        onKonfirmasi={() => void simpan()}
      />

      <KonfirmasiDialog
        terbuka={konfirmasi?.jenis === "supplier"}
        judul={
          konfirmasi?.jenis === "supplier" && konfirmasi.supplier.is_active
            ? "Nonaktifkan supplier?"
            : "Aktifkan supplier?"
        }
        keterangan={
          konfirmasi?.jenis === "supplier" && konfirmasi.supplier.is_active
            ? "Supplier tidak bisa dipilih untuk pengiriman baru sampai diaktifkan lagi. Riwayat pengirimannya tetap ada."
            : "Supplier bisa dipilih lagi untuk pengiriman baru."
        }
        baris={
          konfirmasi?.jenis === "supplier"
            ? [{ label: "Supplier", nilai: konfirmasi.supplier.name, tebal: true }]
            : []
        }
        labelKonfirmasi={
          konfirmasi?.jenis === "supplier" && konfirmasi.supplier.is_active
            ? "Ya, nonaktifkan"
            : "Ya, aktifkan"
        }
        labelProses="Memproses…"
        bahaya={
          konfirmasi?.jenis === "supplier" && konfirmasi.supplier.is_active
        }
        sibuk={busy && aksi === "supplier"}
        onBatal={() => setKonfirmasi(null)}
        onKonfirmasi={() => {
          if (konfirmasi?.jenis === "supplier")
            void toggleAktifSupplier(konfirmasi.supplier);
        }}
      />
    </div>
  );
}
