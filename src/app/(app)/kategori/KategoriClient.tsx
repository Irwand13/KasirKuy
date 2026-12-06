"use client";

import { useState } from "react";
import { ErrorBanner, PageHeader, SuccessBanner } from "@/components/AdminUi";
import Spinner from "@/components/Spinner";
import { formatAngka } from "@/lib/format";
import { pesanError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import type { Category } from "@/lib/types";

export interface KategoriRow extends Category {
  jumlahProduk: number;
}

export default function KategoriClient({
  initialRows,
  initialError,
}: {
  initialRows: KategoriRow[];
  initialError: string | null;
}) {
  const [rows, setRows] = useState(initialRows);
  const [namaBaru, setNamaBaru] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [namaEdit, setNamaEdit] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function muatUlang() {
    try {
    const supabase = createClient();
    const [kategoriRes, produkRes] = await Promise.all([
      supabase.from("categories").select("*").order("name"),
      supabase.from("products").select("category_id"),
    ]);
    if (kategoriRes.error) {
      setError(kategoriRes.error.message);
      return;
    }
    const jumlah = new Map<string, number>();
    for (const p of produkRes.data ?? []) {
      if (p.category_id)
        jumlah.set(p.category_id, (jumlah.get(p.category_id) ?? 0) + 1);
    }
    setRows(
      ((kategoriRes.data ?? []) as Category[]).map((k) => ({
        ...k,
        jumlahProduk: jumlah.get(k.id) ?? 0,
      })),
    );
    } catch (err) {
      setError(pesanError(err));
    }
  }

  async function tambah(e: React.FormEvent) {
    e.preventDefault();
    const nama = namaBaru.trim();
    if (!nama) return;
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    ({ error: err } = await supabase
      .from("categories")
      .insert({ name: nama }));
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
    setNamaBaru("");
    setInfo(`Kategori "${nama}" ditambahkan.`);
    await muatUlang();
  }

  async function simpanEdit(id: string) {
    const nama = namaEdit.trim();
    if (!nama) {
      setError("Nama kategori wajib diisi.");
      return;
    }
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    ({ error: err } = await supabase
      .from("categories")
      .update({ name: nama })
      .eq("id", id));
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
    setEditingId(null);
    setInfo("Nama kategori diperbarui.");
    await muatUlang();
  }

  async function hapus(row: KategoriRow) {
    const pesan =
      row.jumlahProduk > 0
        ? `Hapus kategori "${row.name}"? Kategori ini dipakai ${row.jumlahProduk} produk.`
        : `Hapus kategori "${row.name}"?`;
    if (!window.confirm(pesan)) return;
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    ({ error: err } = await supabase
      .from("categories")
      .delete()
      .eq("id", row.id));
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
    setInfo(`Kategori "${row.name}" dihapus.`);
    await muatUlang();
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Kategori"
        description={`${formatAngka(rows.length)} kategori terdaftar`}
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      <form onSubmit={tambah} className="card mb-4 flex gap-2 px-4 py-3">
        <input
          className="input"
          placeholder="Nama kategori baru..."
          value={namaBaru}
          onChange={(e) => setNamaBaru(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <><Spinner /> Menyimpan…</> : "Tambah"}
        </button>
      </form>

      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Nama Kategori</th>
              <th className="num">Jumlah Produk</th>
              <th className="num">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="font-medium">
                  {editingId === row.id ? (
                    <input
                      className="input max-w-64"
                      value={namaEdit}
                      onChange={(e) => setNamaEdit(e.target.value)}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void simpanEdit(row.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                  ) : (
                    row.name
                  )}
                </td>
                <td className="num">{formatAngka(row.jumlahProduk)}</td>
                <td className="num whitespace-nowrap">
                  {editingId === row.id ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary mr-1 px-2 py-1 text-xs"
                        onClick={() => void simpanEdit(row.id)}
                        disabled={busy}
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        className="btn px-2 py-1 text-xs"
                        onClick={() => setEditingId(null)}
                        disabled={busy}
                      >
                        Batal
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn mr-1 px-2 py-1 text-xs"
                        onClick={() => {
                          setEditingId(row.id);
                          setNamaEdit(row.name);
                        }}
                        disabled={busy}
                      >
                        Ubah Nama
                      </button>
                      <button
                        type="button"
                        className="btn px-2 py-1 text-xs text-danger"
                        onClick={() => void hapus(row)}
                        disabled={busy}
                      >
                        Hapus
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="py-6 text-center text-ink-soft">
                  Belum ada kategori.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
