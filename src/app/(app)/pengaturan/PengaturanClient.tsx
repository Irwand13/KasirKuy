"use client";

import { useState } from "react";
import {
  ErrorBanner,
  Field,
  PageHeader,
  SuccessBanner,
} from "@/components/AdminUi";
import Spinner from "@/components/Spinner";
import { pesanError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import type { StoreSettings } from "@/lib/types";

export default function PengaturanClient({
  initialSettings,
}: {
  initialSettings: StoreSettings;
}) {
  const [form, setForm] = useState(initialSettings);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function ubah<K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setInfo(null);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!form.store_name.trim()) {
      setError("Nama toko wajib diisi.");
      return;
    }
    if (
      !Number.isFinite(form.paper_width_mm) ||
      form.paper_width_mm < 40 ||
      form.paper_width_mm > 120
    ) {
      setError("Lebar kertas harus antara 40 dan 120 mm (printer toko 76).");
      return;
    }
    if (
      !Number.isInteger(form.receipt_columns) ||
      form.receipt_columns < 20 ||
      form.receipt_columns > 64
    ) {
      setError("Kolom struk harus bilangan bulat 20–64 (printer toko 40).");
      return;
    }
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    const rows = [
      { key: "store_name", value: form.store_name.trim() },
      { key: "store_address", value: form.store_address.trim() },
      { key: "store_phone", value: form.store_phone.trim() },
      { key: "receipt_footer_1", value: form.receipt_footer_1.trim() },
      { key: "receipt_footer_2", value: form.receipt_footer_2.trim() },
      { key: "paper_width_mm", value: String(form.paper_width_mm) },
      { key: "receipt_columns", value: String(form.receipt_columns) },
    ];
    ({ error: err } = await supabase
      .from("settings")
      .upsert(rows, { onConflict: "key" }));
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
    setInfo("Pengaturan tersimpan. Struk berikutnya memakai pengaturan baru ini.");
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Pengaturan Toko"
        description="Nama toko dan tampilan struk"
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      <form onSubmit={simpan} className="sheet px-4 py-4">
        <div className="section-head">
          <h2>Identitas Toko</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nama toko">
            <input
              className="input"
              value={form.store_name}
              onChange={(e) => ubah("store_name", e.target.value)}
              required
            />
          </Field>
          <Field label="Telepon toko">
            <input
              className="input"
              type="tel"
              autoComplete="tel"
              value={form.store_phone}
              onChange={(e) => ubah("store_phone", e.target.value)}
              inputMode="tel"
            />
          </Field>
          <Field label="Alamat toko" className="sm:col-span-2">
            <textarea
              className="input"
              rows={2}
              value={form.store_address}
              onChange={(e) => ubah("store_address", e.target.value)}
            />
          </Field>
        </div>
        <div className="section-head mt-5">
          <h2>Struk</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Footer struk baris 1">
            <input
              className="input"
              value={form.receipt_footer_1}
              onChange={(e) => ubah("receipt_footer_1", e.target.value)}
            />
          </Field>
          <Field label="Footer struk baris 2">
            <input
              className="input"
              value={form.receipt_footer_2}
              onChange={(e) => ubah("receipt_footer_2", e.target.value)}
            />
          </Field>
          <Field label="Lebar kertas struk (mm)" hint="Printer toko: 76 mm (area cetak ±63 mm).">
            <input
              className="input"
              type="number"
              min={40}
              max={120}
              value={form.paper_width_mm}
              onChange={(e) =>
                ubah("paper_width_mm", Number(e.target.value))
              }
            />
          </Field>
          <Field label="Kolom karakter struk" hint="Printer toko: 40 kolom Font A.">
            <input
              className="input"
              type="number"
              min={20}
              max={64}
              value={form.receipt_columns}
              onChange={(e) =>
                ubah("receipt_columns", Number(e.target.value))
              }
            />
          </Field>
        </div>
        <p className="mt-2 text-xs text-ink-soft">
          Printer toko Epson TM-U220B dot matrix. Ubah lebar kertas/kolom
          hanya bila ganti printer atau kertas.
        </p>
        <div className="mt-4">
          <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={busy}>
            {busy ? <><Spinner /> Menyimpan…</> : "Simpan Pengaturan"}
          </button>
        </div>
      </form>
    </div>
  );
}
