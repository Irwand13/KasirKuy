"use client";

import { useCallback, useEffect, useState } from "react";
import { formatTanggalJam } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

interface PrintJobRow {
  id: string;
  invoice_no: string | null;
  status: "pending" | "printing" | "printed" | "failed" | "cancelled";
  error: string | null;
  created_at: string;
  printed_at: string | null;
}

const LABEL_STATUS: Record<PrintJobRow["status"], string> = {
  pending: "Menunggu",
  printing: "Mencetak",
  printed: "Tercetak",
  failed: "Gagal",
  cancelled: "Dibatalkan",
};

const KELAS_STATUS: Record<PrintJobRow["status"], string> = {
  pending: "bg-amber/20 text-ink",
  printing: "bg-accent/15 text-accent",
  printed: "bg-accent/15 text-accent",
  failed: "bg-danger/10 text-danger",
  cancelled: "bg-ink/10 text-ink-soft",
};

// Kartu riwayat antrean cetak di toko: status titipan struk permanen,
// tidak hilang seperti banner pemberitahuan. Menyegarkan sendiri tiap
// 5 detik selama ada yang menunggu/mencetak.
export default function AntreanCetakCard() {
  const [jobs, setJobs] = useState<PrintJobRow[] | null>(null);

  const muat = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("print_jobs")
      .select("id, invoice_no, status, error, created_at, printed_at")
      .order("created_at", { ascending: false })
      .limit(10);
    if (!error && data) setJobs(data as PrintJobRow[]);
  }, []);

  useEffect(() => {
    void muat();
    const interval = setInterval(() => void muat(), 5000);
    return () => clearInterval(interval);
  }, [muat]);

  async function batalkan(id: string) {
    const supabase = createClient();
    await supabase
      .from("print_jobs")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("status", "pending");
    void muat();
  }

  return (
    <section className="card p-4" aria-label="Antrean cetak di toko">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-base font-bold">
          Antrean Cetak di Toko
        </h2>
        <p className="text-xs text-ink-soft">
          Struk titipan dari HP/perangkat lain, dicetak laptop kasir.
        </p>
      </div>
      {jobs === null ? (
        <p className="mt-3 text-sm text-ink-soft">Memuat antrean…</p>
      ) : jobs.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">
          Belum ada struk yang dititipkan. Checkout dari HP atau tombol
          Cetak di Toko akan masuk ke sini.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Dititipkan</th>
                <th>Status</th>
                <th>Tercetak</th>
                <th aria-label="Aksi" />
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td className="font-semibold">{job.invoice_no ?? "—"}</td>
                  <td className="whitespace-nowrap">
                    {formatTanggalJam(job.created_at)}
                  </td>
                  <td>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${KELAS_STATUS[job.status]}`}
                    >
                      {LABEL_STATUS[job.status]}
                    </span>
                    {job.status === "failed" && job.error && (
                      <span className="mt-1 block max-w-xs text-xs text-danger">
                        {job.error}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    {job.printed_at
                      ? formatTanggalJam(job.printed_at)
                      : "—"}
                  </td>
                  <td className="text-right">
                    {job.status === "pending" && (
                      <button
                        type="button"
                        className="btn btn-kecil"
                        onClick={() => void batalkan(job.id)}
                      >
                        Batalkan
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
