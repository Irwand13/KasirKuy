"use client";

import { useMemo, useState } from "react";
import {
  ErrorBanner,
  Field,
  PageHeader,
  SuccessBanner,
} from "@/components/AdminUi";
import { formatAngka, formatRupiah } from "@/lib/format";
import { pesanError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import CustomerBadge from "@/components/CustomerBadge";
import Ikon from "@/components/Ikon";
import KonfirmasiDialog from "@/components/KonfirmasiDialog";
import { ThUrut, useUrutan } from "@/components/KolomUrut";
import { urutkanBaris } from "@/lib/urutan";
import {
  ambilTotalBelanja,
  type KlienTransaksi,
} from "@/lib/total-belanja";
import Spinner from "@/components/Spinner";
import type { Customer, CustomerType } from "@/lib/types";

export default function PelangganClient({
  initialCustomers,
  initialTotalBelanja,
  initialError,
}: {
  initialCustomers: Customer[];
  initialTotalBelanja: Record<string, number>;
  initialError: string | null;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [totalBelanja, setTotalBelanja] = useState(initialTotalBelanja);
  const [search, setSearch] = useState("");
  const [filterTipe, setFilterTipe] = useState<"semua" | CustomerType>(
    "semua",
  );
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [konfirmasiHapus, setKonfirmasiHapus] = useState<Customer | null>(
    null,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [nama, setNama] = useState("");
  const [telepon, setTelepon] = useState("");
  const [alamat, setAlamat] = useState("");
  const [tipe, setTipe] = useState<CustomerType>("umum");

  const { urutan, klik: klikKolom } =
    useUrutan<"nama" | "tipe" | "telepon" | "alamat" | "totalBelanja">();
  const tampil = useMemo(() => {
    const q = search.trim().toLowerCase();
    const tersaring = customers.filter(
      (c) =>
        (filterTipe === "semua" || c.type === filterTipe) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          (c.phone ?? "").toLowerCase().includes(q)),
    );
    return urutkanBaris(tersaring, urutan, (c, kolom) => {
      switch (kolom) {
        case "nama":
          return c.name;
        case "tipe":
          return c.type === "reseller" ? "Reseller" : "Umum";
        case "telepon":
          return c.phone;
        case "alamat":
          return c.address;
        case "totalBelanja":
          return totalBelanja[c.id] ?? 0;
      }
    });
  }, [customers, search, filterTipe, urutan, totalBelanja]);
  const jumlahReseller = customers.filter((c) => c.type === "reseller").length;

  async function muatUlang() {
    try {
    const supabase = createClient();
    const [{ data, error: err }, belanja] = await Promise.all([
      supabase.from("customers").select("*").order("name"),
      ambilTotalBelanja(supabase as unknown as KlienTransaksi),
    ]);
    if (err) setError(err.message);
    else setCustomers((data ?? []) as Customer[]);
    if (belanja.error) setError(belanja.error);
    else setTotalBelanja(belanja.total);
    } catch (err) {
      setError(pesanError(err));
    }
  }

  function bukaTambah() {
    setEditing(null);
    setNama("");
    setTelepon("");
    setAlamat("");
    setTipe("umum");
    setFormOpen(true);
  }

  function bukaEdit(c: Customer) {
    setEditing(c);
    setNama(c.name);
    setTelepon(c.phone ?? "");
    setAlamat(c.address ?? "");
    setTipe(c.type ?? "umum");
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
      type: tipe,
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
      setKonfirmasiHapus(null);
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    setKonfirmasiHapus(null);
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
        description={`${formatAngka(customers.length)} pelanggan terdaftar, ${formatAngka(jumlahReseller)} reseller. Diskon hanya berlaku untuk reseller.`}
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
        <form onSubmit={simpan} className="sheet mb-4 px-4 py-4">
          <div className="section-head">
            <h2>
              {editing ? `Edit Pelanggan: ${editing.name}` : "Tambah Pelanggan"}
            </h2>
          </div>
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
            <Field label="Tipe pelanggan">
              <select
                className="input"
                value={tipe}
                onChange={(e) => setTipe(e.target.value as CustomerType)}
              >
                <option value="umum">Umum</option>
                <option value="reseller">Reseller (boleh diskon)</option>
              </select>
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
              {busy ? <><Spinner /> Menyimpan…</> : editing ? "Simpan Perubahan" : "Tambah Pelanggan"}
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
          className="input min-w-44 flex-1"
          aria-label="Cari pelanggan berdasarkan nama atau telepon"
          autoComplete="off"
          placeholder="Cari nama atau telepon..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input basis-36"
          aria-label="Filter tipe pelanggan"
          value={filterTipe}
          onChange={(e) =>
            setFilterTipe(e.target.value as "semua" | CustomerType)
          }
        >
          <option value="semua">Semua tipe</option>
          <option value="reseller">Reseller</option>
          <option value="umum">Umum</option>
        </select>
      </div>

      <div className="sheet overflow-x-auto">
        <table className="tbl tbl-lebar">
          <thead>
            <tr>
              <ThUrut label="Nama" kolom="nama" urutan={urutan} onKlik={klikKolom} />
              <ThUrut label="Tipe" kolom="tipe" urutan={urutan} onKlik={klikKolom} />
              <ThUrut label="Telepon" kolom="telepon" urutan={urutan} onKlik={klikKolom} />
              <ThUrut label="Alamat" kolom="alamat" urutan={urutan} onKlik={klikKolom} />
              <ThUrut label="Total Belanja" kolom="totalBelanja" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
              <th className="num">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.map((c) => (
              <tr key={c.id}>
                <td className="font-medium">{c.name}</td>
                <td>
                  <CustomerBadge type={c.type} />
                </td>
                <td className="whitespace-nowrap">{c.phone ?? "—"}</td>
                <td>{c.address ?? "—"}</td>
                <td className="num whitespace-nowrap tabular-nums">
                  {formatRupiah(totalBelanja[c.id] ?? 0)}
                </td>
                <td className="num whitespace-nowrap">
                  <button
                    type="button"
                    className="btn btn-kecil mr-1"
                    onClick={() => bukaEdit(c)}
                    disabled={busy}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-kecil text-danger"
                    aria-label={`Hapus pelanggan ${c.name}`}
                    title="Hapus"
                    onClick={() => setKonfirmasiHapus(c)}
                    disabled={busy}
                  >
                    <Ikon nama="sampah" ukuran={16} />
                  </button>
                </td>
              </tr>
            ))}
            {tampil.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-ink-soft">
                  {customers.length === 0 ? (
                    "Belum ada pelanggan terdaftar. Tekan Tambah Pelanggan untuk mencatat yang pertama."
                  ) : (
                    <>
                      Tidak ada pelanggan yang cocok dengan pencarian/filter.{" "}
                      <button
                        type="button"
                        className="cursor-pointer font-semibold text-pine underline decoration-accent/50 underline-offset-2 hover:decoration-accent"
                        onClick={() => {
                          setSearch("");
                          setFilterTipe("semua");
                        }}
                      >
                        Reset pencarian
                      </button>
                    </>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <KonfirmasiDialog
        terbuka={konfirmasiHapus !== null}
        judul="Hapus pelanggan?"
        keterangan="Data pelanggan dibuang permanen. Riwayat transaksinya tetap ada."
        baris={
          konfirmasiHapus
            ? [
                { label: "Pelanggan", nilai: konfirmasiHapus.name },
                {
                  label: "Tipe",
                  nilai:
                    konfirmasiHapus.type === "reseller" ? "Reseller" : "Umum",
                  tebal: true,
                },
              ]
            : []
        }
        labelKonfirmasi="Ya, hapus pelanggan"
        labelProses="Menghapus…"
        bahaya
        sibuk={busy}
        onBatal={() => setKonfirmasiHapus(null)}
        onKonfirmasi={() => {
          if (konfirmasiHapus) void hapus(konfirmasiHapus);
        }}
      />
    </div>
  );
}
