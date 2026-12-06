"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CellValue } from "exceljs";
import {
  ErrorBanner,
  Field,
  PageHeader,
  StatusBadge,
  SuccessBanner,
} from "@/components/AdminUi";
import KonfirmasiDialog from "@/components/KonfirmasiDialog";
import { ThUrut, useUrutan } from "@/components/KolomUrut";
import Spinner from "@/components/Spinner";
import Ikon from "@/components/Ikon";
import {
  buatWorkbook,
  tebalkanHeader,
  teksAmanExcel,
  unduhExcel,
} from "@/lib/excel";
import {
  formatAngka,
  formatRupiah,
  hariIniWib,
  parseRupiahInput,
} from "@/lib/format";
import { pesanError } from "@/lib/errors";
import { urutkanBaris } from "@/lib/urutan";
import { marginProduk } from "@/lib/laba";
import { createClient } from "@/lib/supabase/client";
import type { Category, Product } from "@/lib/types";

interface LaporanImpor {
  berhasil: number;
  gagal: { baris: number; nama: string; alasan: string }[];
}

type KolomProduk =
  | "nama"
  | "kategori"
  | "merk"
  | "harga"
  | "hargaBeli"
  | "margin"
  | "stokBaik"
  | "stokRusak"
  | "status";


const KOLOM_EXCEL = [
  { header: "nama", key: "nama", width: 36 },
  { header: "kategori", key: "kategori", width: 20 },
  { header: "merk", key: "merk", width: 20 },
  { header: "harga", key: "harga", width: 16 },
  { header: "harga_beli", key: "harga_beli", width: 16 },
  { header: "stok_good", key: "stok_good", width: 12 },
  { header: "stok_bad", key: "stok_bad", width: 12 },
];

// Nilai sel Excel -> teks polos (tangani rich text & hasil formula).
function teksSel(value: CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  if (value instanceof Date) return value.toISOString();
  if (value.richText) return value.richText.map((r) => r.text).join("");
  if (value.text) return value.text;
  if (value.result !== undefined) return String(value.result);
  return "";
}

// Nilai sel Excel -> bilangan bulat; kosong = 0; bukan angka = null.
function angkaSel(value: CellValue): number | null {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number")
    return Number.isFinite(value) ? Math.round(value) : null;
  if (typeof value === "object" && !(value instanceof Date)) {
    return value.result !== undefined ? angkaSel(value.result) : null;
  }
  const teks = teksSel(value).trim();
  if (teks === "") return 0;
  if (!/\d/.test(teks)) return null;
  const n = parseRupiahInput(teks);
  return teks.startsWith("-") ? -n : n;
}

export default function ProdukClient({
  initialProducts,
  initialCategories,
  initialError,
}: {
  initialProducts: Product[];
  initialCategories: Category[];
  initialError: string | null;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [categories, setCategories] = useState(initialCategories);
  const [search, setSearch] = useState("");
  const [filterKategori, setFilterKategori] = useState(""); // "" semua, "none" tanpa kategori
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aksi, setAksi] = useState<string | null>(null);
  const [laporanImpor, setLaporanImpor] = useState<LaporanImpor | null>(null);
  const [konfirmasi, setKonfirmasi] = useState<
    | { jenis: "toggle"; produk: Product }
    | { jenis: "kategori"; kategori: Category }
    | { jenis: "impor"; file: File }
    | null
  >(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Form tambah/edit
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [nama, setNama] = useState("");
  const [kategoriId, setKategoriId] = useState("");
  const [merk, setMerk] = useState("");
  const [barcode, setBarcode] = useState("");
  const [harga, setHarga] = useState(0);
  const [hargaBeli, setHargaBeli] = useState(0);
  const [stokGood, setStokGood] = useState("0");
  const [retailId, setRetailId] = useState("");
  const [retailQty, setRetailQty] = useState("");
  // Kategori dikelola dari dropdown toolbar (card kategori dihapus).
  const [dropdownKategori, setDropdownKategori] = useState(false);
  const [tambahKategoriOpen, setTambahKategoriOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [namaKategoriBaru, setNamaKategoriBaru] = useState("");
  const [editingKategoriId, setEditingKategoriId] = useState<string | null>(null);
  const [namaKategoriEdit, setNamaKategoriEdit] = useState("");
  const [stokBad, setStokBad] = useState("0");

  const { urutan, klik: klikKolom } = useUrutan<KolomProduk>();

  const tampil = useMemo(() => {
    const q = search.trim().toLowerCase();
    const tersaring = products.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (filterKategori === "none") return p.category_id === null;
      if (filterKategori) return p.category_id === filterKategori;
      return true;
    });
    return urutkanBaris(tersaring, urutan, (p, kolom) => {
      switch (kolom) {
        case "nama":
          return p.name;
        case "kategori":
          return p.categories?.name ?? null;
        case "merk":
          return p.merk;
        case "harga":
          return p.price;
        case "hargaBeli":
          return p.cost_price > 0 ? p.cost_price : null;
        case "margin":
          return p.cost_price > 0
            ? marginProduk(p.price, p.cost_price).margin
            : null;
        case "stokBaik":
          return p.stock_good;
        case "stokRusak":
          return p.stock_bad;
        case "status":
          return p.is_active ? "Aktif" : "Nonaktif";
      }
    });
  }, [products, search, filterKategori, urutan]);

  const labelFilterKategori =
    filterKategori === ""
      ? "Semua kategori"
      : filterKategori === "none"
        ? "Tanpa kategori"
        : (categories.find((k) => k.id === filterKategori)?.name ??
          "Kategori");
  const jumlahTanpaKategori = products.filter(
    (p) => p.category_id === null,
  ).length;

  // Dropdown kategori tertutup saat klik di luar / Escape.
  useEffect(() => {
    if (!dropdownKategori) return;
    function onPointer(e: MouseEvent) {
      if (!dropdownRef.current?.contains(e.target as Node)) {
        setDropdownKategori(false);
        setEditingKategoriId(null);
        setTambahKategoriOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDropdownKategori(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [dropdownKategori]);

  const jumlahPerKategori = useMemo(() => {
    const jumlah = new Map<string, number>();
    for (const prod of products) {
      if (prod.category_id)
        jumlah.set(prod.category_id, (jumlah.get(prod.category_id) ?? 0) + 1);
    }
    return jumlah;
  }, [products]);

  async function muatUlang() {
    try {
    const supabase = createClient();
    const [produkRes, kategoriRes] = await Promise.all([
      supabase.from("products").select("*, categories(name)").order("name"),
      supabase.from("categories").select("*").order("name"),
    ]);
    if (produkRes.error) setError(produkRes.error.message);
    else setProducts((produkRes.data ?? []) as Product[]);
    if (kategoriRes.error) setError(kategoriRes.error.message);
    else setCategories((kategoriRes.data ?? []) as Category[]);
    } catch (err) {
      setError(pesanError(err));
    }
  }

  function bukaTambah() {
    setEditing(null);
    setNama("");
    setKategoriId("");
    setMerk("");
    setBarcode("");
    setHarga(0);
    setHargaBeli(0);
    setRetailId("");
    setRetailQty("");
    setStokGood("0");
    setStokBad("0");
    setFormOpen(true);
  }

  function bukaEdit(p: Product) {
    setEditing(p);
    setNama(p.name);
    setKategoriId(p.category_id ?? "");
    setMerk(p.merk ?? "");
    setBarcode(p.barcode ?? "");
    setHarga(p.price);
    setHargaBeli(p.cost_price ?? 0);
    setRetailId(p.retail_product_id ?? "");
    setRetailQty(
      p.retail_qty_per_unit ? String(p.retail_qty_per_unit) : "",
    );
    setFormOpen(true);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!nama.trim()) {
      setError("Nama produk wajib diisi.");
      return;
    }
    const isiEceran = parseRupiahInput(retailQty);
    if (retailId && isiEceran <= 0) {
      setError("Isi per kemasan harus lebih dari 0 bila produk eceran dipilih.");
      return;
    }
    if (!retailId && isiEceran > 0) {
      setError("Pilih produk ecerannya dulu, atau kosongkan isi per kemasan.");
      return;
    }
    if (editing && retailId === editing.id) {
      setError("Produk tidak bisa terhubung ke dirinya sendiri.");
      return;
    }
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    const payload = {
      name: nama.trim(),
      category_id: kategoriId || null,
      merk: merk.trim() || null,
      barcode: barcode.trim() || null,
      price: harga,
      cost_price: hargaBeli,
      retail_product_id: retailId || null,
      retail_qty_per_unit: retailId ? isiEceran : null,
    };
    ({ error: err } = editing
      ? await supabase.from("products").update(payload).eq("id", editing.id)
      : await supabase.from("products").insert({
          ...payload,
          stock_good: parseRupiahInput(stokGood),
          stock_bad: parseRupiahInput(stokBad),
          is_active: true,
        }));
    } catch (err) {
      setBusy(false); setAksi(null);
      setError(pesanError(err));
      return;
    }
    setBusy(false); setAksi(null);
    if (err) {
      setError(err.message);
      return;
    }
    setFormOpen(false);
    setInfo(editing ? "Produk diperbarui." : "Produk ditambahkan.");
    await muatUlang();
  }

  async function toggleAktif(p: Product) {
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    ({ error: err } = await supabase
      .from("products")
      .update({ is_active: !p.is_active })
      .eq("id", p.id));
    } catch (err) {
      setBusy(false); setAksi(null); setKonfirmasi(null);
      setError(pesanError(err));
      return;
    }
    setBusy(false); setAksi(null); setKonfirmasi(null);
    if (err) {
      setError(err.message);
      return;
    }
    setInfo(
      p.is_active
        ? `Produk "${p.name}" dinonaktifkan.`
        : `Produk "${p.name}" diaktifkan kembali.`,
    );
    await muatUlang();
  }

  async function tambahKategori() {
    const nama = namaKategoriBaru.trim();
    if (!nama) return;
    setAksi("kategori");
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase
        .from("categories")
        .insert({ name: nama });
      if (err) throw err;
      setNamaKategoriBaru("");
      setTambahKategoriOpen(false);
      setInfo(`Kategori "${nama}" ditambahkan.`);
      await muatUlang();
    } catch (err) {
      setError(pesanError(err));
    } finally {
      setBusy(false);
      setAksi(null);
    }
  }

  async function simpanEditKategori(id: string) {
    const nama = namaKategoriEdit.trim();
    if (!nama) {
      setError("Nama kategori wajib diisi.");
      return;
    }
    setAksi("kategori");
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase
        .from("categories")
        .update({ name: nama })
        .eq("id", id);
      if (err) throw err;
      setEditingKategoriId(null);
      setInfo("Nama kategori diperbarui.");
      await muatUlang();
    } catch (err) {
      setError(pesanError(err));
    } finally {
      setBusy(false);
      setAksi(null);
    }
  }

  function mintaHapusKategori(k: Category) {
    setDropdownKategori(false);
    const jumlah = jumlahPerKategori.get(k.id) ?? 0;
    if (jumlah > 0) {
      setError(
        `Kategori "${k.name}" masih dipakai ${formatAngka(jumlah)} produk, jadi tidak bisa dihapus. Pindahkan produknya ke kategori lain dulu.`,
      );
      return;
    }
    setError(null);
    setKonfirmasi({ jenis: "kategori", kategori: k });
  }

  async function hapusKategori(k: Category) {
    setAksi("kategori");
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase
        .from("categories")
        .delete()
        .eq("id", k.id);
      if (err) throw err;
      setInfo(`Kategori "${k.name}" dihapus.`);
      await muatUlang();
    } catch (err) {
      setError(pesanError(err));
    } finally {
      setBusy(false);
      setAksi(null);
      setKonfirmasi(null);
    }
  }

  async function exportExcel() {
    setAksi("export");
    setBusy(true);
    setError(null);
    try {
      const wb = await buatWorkbook();
      const ws = wb.addWorksheet("Produk");
      ws.columns = KOLOM_EXCEL;
      tebalkanHeader(ws, KOLOM_EXCEL.length);
      for (const p of products) {
        const row = ws.addRow([
          teksAmanExcel(p.name),
          teksAmanExcel(p.categories?.name ?? ""),
          teksAmanExcel(p.merk ?? ""),
          p.price,
          p.cost_price ?? 0,
          p.stock_good,
          p.stock_bad,
        ]);
        row.getCell(4).numFmt = "#,##0";
        row.getCell(5).numFmt = "#,##0";
      }
      unduhExcel(await wb.xlsx.writeBuffer(), `produk-${hariIniWib()}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false); setAksi(null);
    }
  }

  async function unduhTemplate() {
    setAksi("template");
    setBusy(true);
    setError(null);
    try {
      const wb = await buatWorkbook();
      const ws = wb.addWorksheet("Produk");
      ws.columns = KOLOM_EXCEL;
      tebalkanHeader(ws, KOLOM_EXCEL.length);
      const contoh = ws.addRow([
        "Contoh Produk",
        "Umum",
        "Merk Contoh",
        10000,
        8000,
        10,
        0,
      ]);
      contoh.getCell(4).numFmt = "#,##0";
      contoh.getCell(5).numFmt = "#,##0";
      unduhExcel(await wb.xlsx.writeBuffer(), "template-produk.xlsx");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false); setAksi(null);
    }
  }

  async function impor(file: File) {
    setAksi("impor");
    setBusy(true);
    setError(null);
    setInfo(null);
    setLaporanImpor(null);
    try {
      const wb = await buatWorkbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const ws = wb.worksheets[0];
      if (!ws) throw new Error("File tidak memiliki sheet.");
      if (ws.rowCount > 2001) {
        throw new Error(
          "File terlalu besar (maksimal 2.000 baris produk per impor). Pecah file menjadi beberapa bagian.",
        );
      }

      const header = ws.getRow(1);
      const kolom = new Map<string, number>();
      for (let c = 1; c <= 20; c++) {
        const namaKolom = teksSel(header.getCell(c).value).trim().toLowerCase();
        if (namaKolom) kolom.set(namaKolom, c);
      }
      if (!kolom.has("nama")) {
        throw new Error(
          "Kolom 'nama' tidak ditemukan di baris pertama. Gunakan template yang disediakan.",
        );
      }
      // File impor lama tanpa kolom harga_beli tetap jalan:
      // produk baru harga belinya 0, produk lama tidak ditimpa.
      const adaKolomBeli = kolom.has("harga_beli");
      const sel = (baris: number, namaKolom: string): CellValue => {
        const idx = kolom.get(namaKolom);
        return idx ? ws.getRow(baris).getCell(idx).value : null;
      };

      // Data segar dari database untuk pencocokan nama+kategori.
      const supabase = createClient();
      const [produkRes, kategoriRes] = await Promise.all([
        supabase.from("products").select("*, categories(name)"),
        supabase.from("categories").select("*"),
      ]);
      if (produkRes.error) throw new Error(produkRes.error.message);
      if (kategoriRes.error) throw new Error(kategoriRes.error.message);

      const kategoriByNama = new Map<string, Category>();
      for (const k of (kategoriRes.data ?? []) as Category[]) {
        kategoriByNama.set(k.name.trim().toLowerCase(), k);
      }
      const kunciProduk = (n: string, kategori: string | null) =>
        `${n.trim().toLowerCase()}|${kategori ?? ""}`;
      const produkByKunci = new Map<string, Product>();
      for (const p of (produkRes.data ?? []) as Product[]) {
        produkByKunci.set(kunciProduk(p.name, p.category_id), p);
      }

      let berhasil = 0;
      const gagal: LaporanImpor["gagal"] = [];

      for (let r = 2; r <= ws.rowCount; r++) {
        const namaBaris = teksSel(sel(r, "nama")).trim();
        const kategoriNama = teksSel(sel(r, "kategori")).trim();
        const merkBaris = teksSel(sel(r, "merk")).trim();
        const hargaBaris = angkaSel(sel(r, "harga"));
        const hargaBeliBaris = angkaSel(sel(r, "harga_beli"));
        const goodBaris = angkaSel(sel(r, "stok_good"));
        const badBaris = angkaSel(sel(r, "stok_bad"));

        const kosong =
          !namaBaris &&
          !kategoriNama &&
          !merkBaris &&
          (hargaBaris === 0 || hargaBaris === null) &&
          (hargaBeliBaris === 0 || hargaBeliBaris === null) &&
          (goodBaris === 0 || goodBaris === null) &&
          (badBaris === 0 || badBaris === null);
        if (kosong) continue;

        if (!namaBaris) {
          gagal.push({ baris: r, nama: "(kosong)", alasan: "Nama wajib diisi" });
          continue;
        }
        if (hargaBaris === null || hargaBaris < 0) {
          gagal.push({
            baris: r,
            nama: namaBaris,
            alasan: "Harga harus angka >= 0",
          });
          continue;
        }
        if (hargaBeliBaris === null || hargaBeliBaris < 0) {
          gagal.push({
            baris: r,
            nama: namaBaris,
            alasan: "Harga beli harus angka >= 0",
          });
          continue;
        }
        if (goodBaris === null || goodBaris < 0) {
          gagal.push({
            baris: r,
            nama: namaBaris,
            alasan: "stok_good harus angka >= 0",
          });
          continue;
        }
        if (badBaris === null || badBaris < 0) {
          gagal.push({
            baris: r,
            nama: namaBaris,
            alasan: "stok_bad harus angka >= 0",
          });
          continue;
        }

        // Kategori dibuat otomatis bila belum ada.
        let categoryId: string | null = null;
        if (kategoriNama) {
          let kat = kategoriByNama.get(kategoriNama.toLowerCase());
          if (!kat) {
            const { data, error: errInsert } = await supabase
              .from("categories")
              .insert({ name: kategoriNama })
              .select()
              .single();
            if (errInsert) {
              const { data: existing } = await supabase
                .from("categories")
                .select("*")
                .ilike("name", kategoriNama)
                .maybeSingle();
              if (!existing) {
                gagal.push({
                  baris: r,
                  nama: namaBaris,
                  alasan: `Gagal membuat kategori: ${errInsert.message}`,
                });
                continue;
              }
              kat = existing as Category;
            } else {
              kat = data as Category;
            }
            kategoriByNama.set(kategoriNama.toLowerCase(), kat);
          }
          categoryId = kat.id;
        }

        const kunci = kunciProduk(namaBaris, categoryId);
        const existing = produkByKunci.get(kunci);
        if (existing) {
          const { error: err } = await supabase
            .from("products")
            .update({
              price: hargaBaris,
              ...(adaKolomBeli ? { cost_price: hargaBeliBaris } : {}),
              merk: merkBaris || null,
              stock_good: goodBaris,
              stock_bad: badBaris,
            })
            .eq("id", existing.id);
          if (err) {
            gagal.push({ baris: r, nama: namaBaris, alasan: pesanError(err) });
          } else {
            berhasil++;
          }
        } else {
          const { data, error: err } = await supabase
            .from("products")
            .insert({
              name: namaBaris,
              category_id: categoryId,
              merk: merkBaris || null,
              price: hargaBaris,
              cost_price: hargaBeliBaris,
              stock_good: goodBaris,
              stock_bad: badBaris,
              is_active: true,
            })
            .select("*, categories(name)")
            .single();
          if (err) {
            gagal.push({ baris: r, nama: namaBaris, alasan: pesanError(err) });
          } else {
            berhasil++;
            produkByKunci.set(kunci, data as Product);
          }
        }
      }

      setLaporanImpor({ berhasil, gagal });
      await muatUlang();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false); setAksi(null); setKonfirmasi(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div>
      <PageHeader
        title="Produk"
        ikon="produk"
        description={`${formatAngka(products.length)} produk terdaftar`}
      >
        <button
          type="button"
          className="btn"
          onClick={unduhTemplate}
          disabled={busy}
        >
          {aksi === "template" ? <><Spinner /> Membuat…</> : "Unduh Template"}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
        >
          {aksi === "impor" ? <><Spinner /> Mengimpor…</> : "Impor Excel"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) setKonfirmasi({ jenis: "impor", file });
          }}
        />
        <button
          type="button"
          className="btn"
          onClick={exportExcel}
          disabled={busy}
        >
          {aksi === "export" ? <><Spinner /> Mengekspor…</> : "Export Excel"}
        </button>
      </PageHeader>

      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      {laporanImpor && (
        <div className="sheet mb-4 px-4 py-3">
          <p className="text-sm font-semibold">
            Hasil impor: {formatAngka(laporanImpor.berhasil)} baris berhasil,{" "}
            {formatAngka(laporanImpor.gagal.length)} baris gagal.
          </p>
          {laporanImpor.gagal.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-danger">
              {laporanImpor.gagal.map((g) => (
                <li key={g.baris}>
                  Baris {g.baris} ({g.nama}): {g.alasan}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="btn mt-3"
            onClick={() => setLaporanImpor(null)}
          >
            Tutup Laporan
          </button>
        </div>
      )}

      {formOpen && (
        <form onSubmit={simpan} className="sheet mb-4 px-4 py-4">
          <h2 className="mb-3 text-sm font-bold">
            {editing ? `Edit Produk: ${editing.name}` : "Tambah Produk"}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Nama produk">
              <input
                className="input"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                required
                autoFocus
              />
            </Field>
            <Field label="Kategori">
              <select
                className="input"
                value={kategoriId}
                onChange={(e) => setKategoriId(e.target.value)}
              >
                <option value="">— Tanpa kategori —</option>
                {categories.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Merk">
              <input
                className="input"
                value={merk}
                onChange={(e) => setMerk(e.target.value)}
              />
            </Field>
            <Field label="Barcode (opsional)">
              <input
                className="input"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
              />
            </Field>
            <Field label="Harga Jual (Rp)">
              <input
                className="input text-right"
                inputMode="numeric"
                value={harga === 0 ? "" : formatAngka(harga)}
                placeholder="0"
                onChange={(e) => setHarga(parseRupiahInput(e.target.value))}
              />
            </Field>
            <Field label="Harga Beli (Rp)">
              <input
                className="input text-right"
                inputMode="numeric"
                value={hargaBeli === 0 ? "" : formatAngka(hargaBeli)}
                placeholder="0"
                onChange={(e) =>
                  setHargaBeli(parseRupiahInput(e.target.value))
                }
              />
              {harga > 0 && (
                <p className="mt-1 text-xs text-ink-soft">
                  Margin per unit{" "}
                  {formatRupiah(marginProduk(harga, hargaBeli).margin)}
                  {marginProduk(harga, hargaBeli).persen !== null &&
                    ` (${marginProduk(harga, hargaBeli).persen!.toFixed(1).replace(".", ",")}%)`}
                </p>
              )}
            </Field>
            <Field label="Produk eceran terhubung (opsional)">
              <select
                className="input"
                value={retailId}
                onChange={(e) => setRetailId(e.target.value)}
              >
                <option value="">— Tidak dibuka eceran —</option>
                {products
                  .filter((p) => p.is_active && p.id !== editing?.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
              <p className="mt-1 text-xs text-ink-soft">
                Untuk kemasan besar yang dibuka jadi eceran, mis. 1 dus
                menjadi 40 pcs.
              </p>
            </Field>
            <Field label="Isi per kemasan">
              <input
                className="input text-right"
                inputMode="numeric"
                placeholder="40"
                value={retailQty}
                disabled={!retailId}
                onChange={(e) =>
                  setRetailQty(e.target.value.replace(/[^\d]/g, ""))
                }
              />
              {retailId && parseRupiahInput(retailQty) > 0 && (
                <p className="mt-1 text-xs text-ink-soft">
                  1 unit produk ini = {formatAngka(parseRupiahInput(retailQty))}{" "}
                  unit{" "}
                  {products.find((p) => p.id === retailId)?.name ?? "eceran"}
                  {hargaBeli > 0 &&
                    ` · harga beli eceran ${formatRupiah(Math.round(hargaBeli / parseRupiahInput(retailQty)))}`}
                </p>
              )}
            </Field>
            {!editing && (
              <>
                <Field label="Stok awal baik">
                  <input
                    className="input text-right"
                    inputMode="numeric"
                    value={stokGood}
                    onChange={(e) =>
                      setStokGood(e.target.value.replace(/[^\d]/g, ""))
                    }
                  />
                </Field>
                <Field label="Stok awal rusak">
                  <input
                    className="input text-right"
                    inputMode="numeric"
                    value={stokBad}
                    onChange={(e) =>
                      setStokBad(e.target.value.replace(/[^\d]/g, ""))
                    }
                  />
                </Field>
              </>
            )}
          </div>
          <div className="mt-4 flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy && !aksi ? <><Spinner /> Menyimpan…</> : editing ? "Simpan Perubahan" : "Tambah Produk"}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setFormOpen(false)}
              disabled={busy}
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Toolbar pola GitHub: cari lebar, dropdown filter Kategori
          (sekalian tempat mengelola kategori), tombol hijau tambah. */}
      <div className="mb-3 flex flex-wrap gap-2">
        <input
          className="input min-w-44 flex-1"
          placeholder="Cari nama produk..."
          aria-label="Cari nama produk"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            className="btn"
            aria-haspopup="true"
            aria-expanded={dropdownKategori}
            onClick={() => setDropdownKategori((buka) => !buka)}
          >
            Kategori: {labelFilterKategori}
            <Ikon nama="panah-bawah" ukuran={14} />
          </button>
          {dropdownKategori && (
            <div className="dropdown-kategori" role="menu" aria-label="Filter dan kelola kategori">
              <div className="dropdown-kategori__baris">
                <button
                  type="button"
                  className="dropdown-kategori__pilih"
                  onClick={() => {
                    setFilterKategori("");
                    setDropdownKategori(false);
                  }}
                >
                  <span className="w-4 flex-none text-accent-dark">
                    {filterKategori === "" ? "✓" : ""}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    Semua kategori
                  </span>
                  <span className="text-xs text-ink-soft">
                    {formatAngka(products.length)}
                  </span>
                </button>
              </div>
              <div className="dropdown-kategori__baris">
                <button
                  type="button"
                  className="dropdown-kategori__pilih"
                  onClick={() => {
                    setFilterKategori("none");
                    setDropdownKategori(false);
                  }}
                >
                  <span className="w-4 flex-none text-accent-dark">
                    {filterKategori === "none" ? "✓" : ""}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    Tanpa kategori
                  </span>
                  <span className="text-xs text-ink-soft">
                    {formatAngka(jumlahTanpaKategori)}
                  </span>
                </button>
              </div>
              <div className="my-1 border-t border-line" />
              {categories.length === 0 && (
                <p className="px-2 py-1.5 text-sm text-ink-soft">
                  Belum ada kategori.
                </p>
              )}
              {categories.map((k) =>
                editingKategoriId === k.id ? (
                  <div key={k.id} className="px-1 py-1">
                    <input
                      className="input"
                      value={namaKategoriEdit}
                      onChange={(e) => setNamaKategoriEdit(e.target.value)}
                      autoFocus
                      aria-label={`Nama baru kategori ${k.name}`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void simpanEditKategori(k.id);
                        if (e.key === "Escape") setEditingKategoriId(null);
                      }}
                    />
                    <div className="mt-1.5 flex gap-1.5">
                      <button
                        type="button"
                        className="btn btn-primary btn-kecil flex-1"
                        onClick={() => void simpanEditKategori(k.id)}
                        disabled={busy}
                      >
                        {aksi === "kategori" ? (
                          <>
                            <Spinner /> Menyimpan…
                          </>
                        ) : (
                          "Simpan"
                        )}
                      </button>
                      <button
                        type="button"
                        className="btn btn-kecil flex-1"
                        onClick={() => setEditingKategoriId(null)}
                        disabled={busy}
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div key={k.id} className="dropdown-kategori__baris">
                    <button
                      type="button"
                      className="dropdown-kategori__pilih"
                      onClick={() => {
                        setFilterKategori(k.id);
                        setDropdownKategori(false);
                      }}
                    >
                      <span className="w-4 flex-none text-accent-dark">
                        {filterKategori === k.id ? "✓" : ""}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{k.name}</span>
                      <span className="text-xs text-ink-soft">
                        {formatAngka(jumlahPerKategori.get(k.id) ?? 0)}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="dropdown-kategori__ikon"
                      title={`Edit nama kategori ${k.name}`}
                      aria-label={`Edit nama kategori ${k.name}`}
                      onClick={() => {
                        setEditingKategoriId(k.id);
                        setNamaKategoriEdit(k.name);
                        setTambahKategoriOpen(false);
                      }}
                      disabled={busy}
                    >
                      <Ikon nama="pensil" ukuran={15} />
                    </button>
                    <button
                      type="button"
                      className="dropdown-kategori__ikon dropdown-kategori__ikon--bahaya"
                      title={`Hapus kategori ${k.name}`}
                      aria-label={`Hapus kategori ${k.name}`}
                      onClick={() => mintaHapusKategori(k)}
                      disabled={busy}
                    >
                      <Ikon nama="sampah" ukuran={15} />
                    </button>
                  </div>
                ),
              )}
              <div className="my-1 border-t border-line" />
              {tambahKategoriOpen ? (
                <div className="px-1 py-1">
                  <input
                    className="input"
                    placeholder="Nama kategori baru..."
                    aria-label="Nama kategori baru"
                    value={namaKategoriBaru}
                    onChange={(e) => setNamaKategoriBaru(e.target.value)}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void tambahKategori();
                      if (e.key === "Escape") setTambahKategoriOpen(false);
                    }}
                  />
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      className="btn btn-primary btn-kecil flex-1"
                      onClick={() => void tambahKategori()}
                      disabled={busy || !namaKategoriBaru.trim()}
                    >
                      {aksi === "kategori" ? (
                        <>
                          <Spinner /> Menyimpan…
                        </>
                      ) : (
                        "Tambah Kategori"
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-kecil flex-1"
                      onClick={() => setTambahKategoriOpen(false)}
                      disabled={busy}
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="dropdown-kategori__pilih font-semibold text-accent-dark"
                  onClick={() => {
                    setTambahKategoriOpen(true);
                    setEditingKategoriId(null);
                  }}
                >
                  <span className="w-4 flex-none text-center font-bold">+</span>
                  Kategori
                </button>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={bukaTambah}
          disabled={busy}
        >
          <span aria-hidden="true" className="font-bold">+</span> Produk
        </button>
      </div>

      <div className="sheet overflow-x-auto">
        <table className="tbl tbl-lebar-xl">
          <thead>
            <tr>
              <ThUrut label="Nama" kolom="nama" urutan={urutan} onKlik={klikKolom} style={{ minWidth: 190 }} />
              <ThUrut label="Kategori" kolom="kategori" urutan={urutan} onKlik={klikKolom} style={{ minWidth: 130 }} />
              <ThUrut label="Merk" kolom="merk" urutan={urutan} onKlik={klikKolom} />
              <ThUrut label="Harga Jual" kolom="harga" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
              <ThUrut label="Harga Beli" kolom="hargaBeli" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
              <ThUrut label="Margin" kolom="margin" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
              <ThUrut label="Stok Baik" kolom="stokBaik" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
              <ThUrut label="Stok Rusak" kolom="stokRusak" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
              <ThUrut label="Status" kolom="status" urutan={urutan} onKlik={klikKolom} />
              <th className="num">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.map((p) => (
              <tr key={p.id} className={p.is_active ? "" : "opacity-55"}>
                <td className="font-medium">
                  {p.name}
                  {p.retail_product_id && p.retail_qty_per_unit && (
                    <span className="block text-xs font-semibold text-accent-dark">
                      1 kemasan = {formatAngka(p.retail_qty_per_unit)} ×{" "}
                      {products.find((x) => x.id === p.retail_product_id)
                        ?.name ?? "produk eceran"}
                    </span>
                  )}
                </td>
                <td>{p.categories?.name ?? "—"}</td>
                <td>{p.merk ?? "—"}</td>
                <td className="num">{formatRupiah(p.price)}</td>
                <td className="num">
                  {p.cost_price > 0 ? formatRupiah(p.cost_price) : "—"}
                </td>
                <td className="num">
                  {p.cost_price > 0 ? (
                    <>
                      {formatRupiah(marginProduk(p.price, p.cost_price).margin)}
                      {marginProduk(p.price, p.cost_price).persen !== null && (
                        <span className="text-ink-soft">
                          {" "}
                          (
                          {marginProduk(p.price, p.cost_price)
                            .persen!.toFixed(1)
                            .replace(".", ",")}
                          %)
                        </span>
                      )}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="num">{formatAngka(p.stock_good)}</td>
                <td className="num">{formatAngka(p.stock_bad)}</td>
                <td>
                  <StatusBadge aktif={p.is_active} />
                </td>
                <td className="num whitespace-nowrap">
                  <button
                    type="button"
                    className="btn btn-kecil mr-1"
                    onClick={() => bukaEdit(p)}
                    disabled={busy}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className={`btn btn-kecil ${p.is_active ? "text-danger" : ""}`}
                    onClick={() => setKonfirmasi({ jenis: "toggle", produk: p })}
                    disabled={busy}
                  >
                    {p.is_active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </td>
              </tr>
            ))}
            {tampil.length === 0 && (
              <tr>
                <td colSpan={10} className="py-6 text-center text-ink-soft">
                  Tidak ada produk yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <KonfirmasiDialog
        terbuka={konfirmasi?.jenis === "toggle"}
        judul={
          konfirmasi?.jenis === "toggle" && konfirmasi.produk.is_active
            ? "Nonaktifkan produk?"
            : "Aktifkan produk?"
        }
        keterangan={
          konfirmasi?.jenis === "toggle" && konfirmasi.produk.is_active
            ? "Produk tidak muncul di pencarian kasir sampai diaktifkan lagi. Stok dan riwayatnya tetap ada."
            : "Produk muncul lagi di pencarian kasir."
        }
        baris={
          konfirmasi?.jenis === "toggle"
            ? [
                { label: "Produk", nilai: konfirmasi.produk.name },
                {
                  label: "Stok baik",
                  nilai: formatAngka(konfirmasi.produk.stock_good),
                  tebal: true,
                },
              ]
            : []
        }
        labelKonfirmasi={
          konfirmasi?.jenis === "toggle" && konfirmasi.produk.is_active
            ? "Ya, nonaktifkan"
            : "Ya, aktifkan"
        }
        labelProses="Memproses…"
        bahaya={
          konfirmasi?.jenis === "toggle" && konfirmasi.produk.is_active
        }
        sibuk={busy}
        onBatal={() => setKonfirmasi(null)}
        onKonfirmasi={() => {
          if (konfirmasi?.jenis === "toggle")
            void toggleAktif(konfirmasi.produk);
        }}
      />

      <KonfirmasiDialog
        terbuka={konfirmasi?.jenis === "kategori"}
        judul="Hapus kategori?"
        keterangan="Kategori dibuang permanen. Produk di dalamnya tidak ikut terhapus."
        baris={
          konfirmasi?.jenis === "kategori"
            ? [{ label: "Kategori", nilai: konfirmasi.kategori.name, tebal: true }]
            : []
        }
        labelKonfirmasi="Ya, hapus kategori"
        labelProses="Menghapus…"
        bahaya
        sibuk={busy && aksi === "kategori"}
        onBatal={() => setKonfirmasi(null)}
        onKonfirmasi={() => {
          if (konfirmasi?.jenis === "kategori")
            void hapusKategori(konfirmasi.kategori);
        }}
      />

      <KonfirmasiDialog
        terbuka={konfirmasi?.jenis === "impor"}
        judul="Impor Excel ini?"
        keterangan="Produk yang namanya cocok diperbarui harga dan stoknya mengikuti file. Produk baru ditambahkan."
        baris={
          konfirmasi?.jenis === "impor"
            ? [{ label: "File", nilai: konfirmasi.file.name, tebal: true }]
            : []
        }
        labelKonfirmasi="Ya, impor sekarang"
        labelProses="Mengimpor…"
        sibuk={busy && aksi === "impor"}
        onBatal={() => {
          setKonfirmasi(null);
          if (fileRef.current) fileRef.current.value = "";
        }}
        onKonfirmasi={() => {
          if (konfirmasi?.jenis === "impor") void impor(konfirmasi.file);
        }}
      />
    </div>
  );
}
