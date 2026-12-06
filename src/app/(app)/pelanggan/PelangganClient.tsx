"use client";

import { useMemo, useState } from "react";
import {
  ErrorBanner,
  Field,
  PageHeader,
  SuccessBanner,
} from "@/components/AdminUi";
import { formatAngka } from "@/lib/format";
import { pesanError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import type { Customer } from "@/lib/types";

export default function PelangganClient({
  initialCustomers,
  initialError,
}: {
  initialCustomers: Customer[];
  initialError: string | null;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [nama, setNama] = useState("");
  const [telepon, setTelepon] = useState("");
  const [alamat, setAlamat] = useState("");

  const tampil = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q),
    );
  }, [customers, search]);

  async function muatUlang() {
    try {
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from("customers")
      .select("*")
      .order("name");
    if (err) setError(err.message);
    else setCustomers((data ?? []) as Customer[]);
    } catch (err) {
      setError(pesanError(err));
    }
  }

  function bukaTambah() {
    setEditing(null);
    setNama("");
    setTelepon("");
    setAlamat("");
    setFormOpen(true);
  }

  function bukaEdit(c: Customer) {
    setEditing(c);
    setNama(c.name);
    setTelepon(c.phone ?? "");
    setAlamat(c.address ?? "");
    setFormOpen(true);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!nama.trim()) {
      setError("Nama pelanggan wajib diisi.");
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
      phone: telepon.trim() || null,
      address: alamat.trim() || null,
    };
    ({ error: err } = editing
      ? await supabase.from("customers").update(payload).eq("id", editing.id)
      : await supabase.from("customers").insert(payload));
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
    setFormOpen(false);
    setInfo(editing ? "Data pelanggan diperbarui." : "Pelanggan ditambahkan.");
    await muatUlang();
  }

  async function hapus(c: Customer) {
    if (!window.confirm(`Hapus pelanggan "${c.name}"?`)) return;
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    ({ error: err } = await supabase
      .from("customers")
      .delete()
      .eq("id", c.id));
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
    setInfo(`Pelanggan "${c.name}" dihapus.`);
    await muatUlang();
  }

  return (
    <div>
      <PageHeader
        title="Pelanggan"
        description={`${formatAngka(customers.length)} pelanggan terdaftar`}
      >
        <button
          type="button"
          className="btn btn-primary"
          onClick={bukaTambah}
          disabled={busy}
        >
          Tambah Pelanggan
        </button>
      </PageHeader>

      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      {formOpen && (
        <form onSubmit={simpan} className="card mb-4 px-4 py-4">
          <h2 className="mb-3 text-sm font-bold">
            {editing ? `Edit Pelanggan: ${editing.name}` : "Tambah Pelanggan"}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nama">
              <input
                className="input"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                required
                autoFocus
              />
            </Field>
            <Field label="Telepon">
              <input
                className="input"
                value={telepon}
                onChange={(e) => setTelepon(e.target.value)}
                inputMode="tel"
              />
            </Field>
            <Field label="Alamat" className="sm:col-span-2">
              <textarea
                className="input"
                rows={2}
                value={alamat}
                onChange={(e) => setAlamat(e.target.value)}
              />
            </Field>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {editing ? "Simpan Perubahan" : "Tambah Pelanggan"}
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

      <div className="mb-3">
        <input
          className="input max-w-xs"
          placeholder="Cari nama atau telepon..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Telepon</th>
              <th>Alamat</th>
              <th className="num">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.map((c) => (
              <tr key={c.id}>
                <td className="font-medium">{c.name}</td>
                <td>{c.phone ?? "—"}</td>
                <td>{c.address ?? "—"}</td>
                <td className="num whitespace-nowrap">
                  <button
                    type="button"
                    className="btn mr-1 px-2 py-1 text-xs"
                    onClick={() => bukaEdit(c)}
                    disabled={busy}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn px-2 py-1 text-xs text-danger"
                    onClick={() => void hapus(c)}
                    disabled={busy}
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
            {tampil.length === 0 && (
              <tr>
                <td colSpan={4} className="py-6 text-center text-ink-soft">
                  Tidak ada pelanggan yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
