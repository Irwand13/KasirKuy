"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatAngka, formatTanggalJam, hariIniWib } from "@/lib/format";
import { rentangHariWib } from "@/lib/tanggal";
import Ikon from "@/components/Ikon";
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
  printing: "bg-accent/10 text-accent-dark",
  printed: "bg-accent/10 text-accent-dark",
  failed: "bg-danger/10 text-danger",
  cancelled: "bg-ink/10 text-ink-soft",
};

const URUTAN_STATUS: PrintJobRow["status"][] = [
  "pending",
  "printing",
  "printed",
  "failed",
  "cancelled",
];

// Kartu riwayat antrean cetak di toko, tata letak mengikuti Daftar
// Produk di tab Kasir: kepala bergaris pine, saringan, lalu daftar
// berkelompok status. Status permanen, menyegarkan tiap 5 detik.
export default function AntreanCetakCard({ onTutup }: { onTutup?: () => void }) {
  const [jobs, setJobs] = useState<PrintJobRow[] | null>(null);
  const [tanggal, setTanggal] = useState(hariIniWib());
  const [semua, setSemua] = useState(false);
  const [cari, setCari] = useState("");

  const muat = useCallback(async () => {
    const supabase = createClient();
    let query = supabase
      .from("print_jobs")
      .select("id, invoice_no, status, error, created_at, printed_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (!semua) {
      const { mulai, selesai } = rentangHariWib(tanggal);
      query = query.gte("created_at", mulai).lt("created_at", selesai);
    }
    const { data, error } = await query;
    if (!error && data) setJobs(data as PrintJobRow[]);
  }, [tanggal, semua]);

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

  const grup = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    const tersaring = (jobs ?? []).filter(
      (job) =>
        !kata || (job.invoice_no ?? "").toLowerCase().includes(kata),
    );
    return URUTAN_STATUS.map((status) => ({
      status,
      jobs: tersaring.filter((job) => job.status === status),
    })).filter((g) => g.jobs.length > 0);
  }, [jobs, cari]);

  const total = jobs?.length ?? 0;

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-panel"
      aria-label="Antrean cetak di toko"
    >
      <div className="border-b-2 border-pine px-4 pt-3 pb-2.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-display text-base font-extrabold whitespace-nowrap">
            Antrean Cetak di Toko
          </h2>
          <span className="text-xs text-ink-soft">
            {jobs === null
              ? "Memuat antrean…"
              : `${formatAngka(total)} titipan${semua ? "" : " pada tanggal ini"}`}
            <span className="max-md:hidden">
              {" "}
              · struk titipan dicetak laptop kasir
            </span>
          </span>
          {onTutup && (
            <button
              type="button"
              className="aksi-teks ml-auto min-w-11 justify-center"
              aria-label="Tutup antrean cetak"
              onClick={onTutup}
            >
              <Ikon nama="tutup" ukuran={16} />
            </button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[0.83rem] font-semibold">
              Tanggal
            </span>
            <input
              type="date"
              className="input"
              value={tanggal}
              disabled={semua}
              onChange={(e) => setTanggal(e.target.value)}
            />
          </label>
          <button
            type="button"
            className={!semua ? "btn btn-primary" : "btn"}
            onClick={() => {
              setSemua(false);
              setTanggal(hariIniWib());
            }}
          >
            Hari Ini
          </button>
          <button
            type="button"
            className={semua ? "btn btn-primary" : "btn"}
            onClick={() => setSemua(true)}
          >
            Semua
          </button>
          <input
            className="input w-full basis-full"
            placeholder="Saring nomor invoice…"
            aria-label="Saring antrean cetak"
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            autoComplete="off"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
        {jobs === null ? (
          <p className="py-8 text-sm text-ink-soft" role="status">
            Memuat antrean…
          </p>
        ) : grup.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-soft">
            {total === 0
              ? semua
                ? "Belum ada struk yang dititipkan. Checkout dari HP atau tombol Cetak di Toko akan masuk ke sini."
                : "Tidak ada titipan pada tanggal ini."
              : "Tidak ada titipan yang cocok dengan saringan."}
          </p>
        ) : (
          grup.map((g) => (
            <section key={g.status} className="py-1.5">
              <h3 className="flex items-baseline gap-2 border-b border-line pb-1 text-[0.78rem] font-extrabold tracking-wide text-pine uppercase">
                {LABEL_STATUS[g.status]}
                <span className="font-semibold text-ink-soft normal-case">
                  {formatAngka(g.jobs.length)} titipan
                </span>
              </h3>
              <ul>
                {g.jobs.map((job) => (
                  <li
                    key={job.id}
                    className="flex min-h-11 items-center gap-3 border-b border-[#e3e9e4] px-1 py-1.5 text-sm"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 truncate font-semibold">
                          {job.invoice_no ?? "Tanpa invoice"}
                        </span>
                        <span
                          className={`flex-none rounded px-1.5 py-0.5 text-xs font-bold whitespace-nowrap ${KELAS_STATUS[job.status]}`}
                        >
                          {LABEL_STATUS[job.status]}
                        </span>
                      </span>
                      <span className="block text-xs text-ink-soft">
                        Dititipkan {formatTanggalJam(job.created_at)}
                        {job.printed_at
                          ? ` · tercetak ${formatTanggalJam(job.printed_at)}`
                          : ""}
                      </span>
                      {job.status === "failed" && job.error && (
                        <span className="block text-xs font-bold text-danger">
                          {job.error}
                        </span>
                      )}
                    </span>
                    {job.status === "pending" && (
                      <button
                        type="button"
                        className="btn btn-kecil flex-none"
                        onClick={() => void batalkan(job.id)}
                      >
                        Batalkan
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </section>
  );
}
