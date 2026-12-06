"use client";

import { useMemo, useRef, useState } from "react";
import type { CellValue } from "exceljs";
import {
  ErrorBanner,
  Field,
  PageHeader,
  StatusBadge,
  SuccessBanner,
} from "@/components/AdminUi";
import Spinner from "@/components/Spinner";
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
import { createClient } from "@/lib/supabase/client";
import type { Category, Product } from "@/lib/types";

interface LaporanImpor {
  berhasil: number;
  gagal: { baris: number; nama: string; alasan: string }[];
}

const KOLOM_EXCEL = [
  { header: "nama", key: "nama", width: 36 },
  { header: "kategori", key: "kategori", width: 20 },
  { header: "merk", key: "merk", width: 20 },
  { header: "harga", key: "harga", width: 16 },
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
  const fileRef = useRef<HTMLInputElement>(null);

  // Form tambah/edit
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [nama, setNama] = useState("");
  const [kategoriId, setKategoriId] = useState("");
  const [merk, setMerk] = useState("");
  const [barcode, setBarcode] = useState("");
  const [harga, setHarga] = useState(0);
  const [stokGood, setStokGood] = useState("0");
  const [stokBad, setStokBad] = useState("0");

  const tampil = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (filterKategori === "none") return p.category_id === null;
      if (filterKategori) return p.category_id === filterKategori;
      return true;
    });
  }, [products, search, filterKategori]);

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
    setFormOpen(true);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!nama.trim()) {
      setError("Nama produk wajib diisi.");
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
      setBusy(false); setAksi(null);
      setError(pesanError(err));
      return;
    }
    setBusy(false); setAksi(null);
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
          p.stock_good,
          p.stock_bad,
        ]);
        row.getCell(4).numFmt = "#,##0";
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
        10,
        0,
      ]);
      contoh.getCell(4).numFmt = "#,##0";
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
        const goodBaris = angkaSel(sel(r, "stok_good"));
        const badBaris = angkaSel(sel(r, "stok_bad"));

        const kosong =
          !namaBaris &&
          !kategoriNama &&
          !merkBaris &&
          (hargaBaris === 0 || hargaBaris === null) &&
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
      setBusy(false); setAksi(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div>
      <PageHeader
        title="Produk"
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
            if (file) void impor(file);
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
        <button
          type="button"
          className="btn btn-primary"
          onClick={bukaTambah}
          disabled={busy}
        >
          Tambah Produk
        </button>
      </PageHeader>

      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      {laporanImpor && (
        <div className="card mb-4 px-4 py-3">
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
        <form onSubmit={simpan} className="card mb-4 px-4 py-4">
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
            <Field label="Harga (Rp)">
              <input
                className="input text-right"
                inputMode="numeric"
                value={harga === 0 ? "" : formatAngka(harga)}
                placeholder="0"
                onChange={(e) => setHarga(parseRupiahInput(e.target.value))}
              />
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

      <div className="mb-3 flex flex-wrap gap-2">
        <input
          className="input max-w-xs"
          placeholder="Cari nama produk..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input max-w-52"
          value={filterKategori}
          onChange={(e) => setFilterKategori(e.target.value)}
        >
          <option value="">Semua kategori</option>
          <option value="none">Tanpa kategori</option>
          {categories.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </div>

      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Kategori</th>
              <th>Merk</th>
              <th className="num">Harga</th>
              <th className="num">Stok Baik</th>
              <th className="num">Stok Rusak</th>
              <th>Status</th>
              <th className="num">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.map((p) => (
              <tr key={p.id} className={p.is_active ? "" : "opacity-55"}>
                <td className="font-medium">{p.name}</td>
                <td>{p.categories?.name ?? "—"}</td>
                <td>{p.merk ?? "—"}</td>
                <td className="num">{formatRupiah(p.price)}</td>
                <td className="num">{formatAngka(p.stock_good)}</td>
                <td className="num">{formatAngka(p.stock_bad)}</td>
                <td>
                  <StatusBadge aktif={p.is_active} />
                </td>
                <td className="num whitespace-nowrap">
                  <button
                    type="button"
                    className="btn mr-1 px-2 py-1 text-xs"
                    onClick={() => bukaEdit(p)}
                    disabled={busy}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className={`btn px-2 py-1 text-xs ${p.is_active ? "text-danger" : ""}`}
                    onClick={() => void toggleAktif(p)}
                    disabled={busy}
                  >
                    {p.is_active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </td>
              </tr>
            ))}
            {tampil.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-ink-soft">
                  Tidak ada produk yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
