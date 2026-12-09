"use client";

import { useMemo, useRef, useState } from "react";
import { ErrorBanner, PageHeader } from "@/components/AdminUi";
import Spinner from "@/components/Spinner";
import {
  buatWorkbook,
  tebalkanHeader,
  teksAmanExcel,
  unduhExcel,
} from "@/lib/excel";
import { pesanError } from "@/lib/errors";
import { labaItem, ringkasanLaba } from "@/lib/laba";
import {
  hariIniWib,
  formatAngka,
  formatRupiah,
  formatTanggal,
  formatTanggalJam,
} from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import {
  rentangPreset,
  rentangWib,
  type PresetRentang,
  type RentangTanggal,
} from "@/lib/tanggal";
import type { PaymentMethod, Transaction } from "@/lib/types";

const LABEL_METODE: Record<PaymentMethod, string> = {
  tunai: "Tunai",
  transfer: "Transfer",
  edc: "EDC",
};

const METODE: PaymentMethod[] = ["tunai", "transfer", "edc"];

const PRESET: { nilai: PresetRentang; label: string }[] = [
  { nilai: "hari", label: "Hari ini" },
  { nilai: "minggu", label: "Minggu ini" },
  { nilai: "bulan", label: "Bulan ini" },
  { nilai: "bebas", label: "Bebas" },
];

function labelRentang(r: RentangTanggal): string {
  const dari = formatTanggal(`${r.dari}T00:00:00+07:00`);
  if (r.dari === r.sampai) return dari;
  return `${dari} – ${formatTanggal(`${r.sampai}T00:00:00+07:00`)}`;
}

interface Agregat {
  jumlah: number;
  nilai: number;
}

export default function LaporanClient({
  initialTanggal,
  initialTransactions,
  initialError,
}: {
  initialTanggal: string;
  initialTransactions: Transaction[];
  initialError: string | null;
}) {
  const [preset, setPreset] = useState<PresetRentang>("hari");
  const [rentang, setRentang] = useState<RentangTanggal>({
    dari: initialTanggal,
    sampai: initialTanggal,
  });
  const [transactions, setTransactions] = useState(initialTransactions);
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const requestRef = useRef(0);

  const selesai = useMemo(
    () => transactions.filter((tx) => tx.status === "completed"),
    [transactions],
  );
  const voids = useMemo(
    () => transactions.filter((tx) => tx.status === "void"),
    [transactions],
  );

  const ringkasan = useMemo(() => {
    const omzet = selesai.reduce((s, tx) => s + tx.total, 0);
    const totQty = selesai.reduce(
      (s, tx) =>
        s + (tx.transaction_items ?? []).reduce((a, i) => a + i.qty, 0),
      0,
    );
    const perMetode = new Map<PaymentMethod, Agregat>(
      METODE.map((m) => [m, { jumlah: 0, nilai: 0 }]),
    );
    const perKasir = new Map<string, Agregat>();
    const perProduk = new Map<string, { qty: number; nilai: number }>();
    for (const tx of selesai) {
      if (tx.payment_method) {
        const agg = perMetode.get(tx.payment_method);
        if (agg) {
          agg.jumlah += 1;
          agg.nilai += tx.total;
        }
      }
      const kasir = tx.profiles?.name ?? "—";
      const aggKasir = perKasir.get(kasir) ?? { jumlah: 0, nilai: 0 };
      aggKasir.jumlah += 1;
      aggKasir.nilai += tx.total;
      perKasir.set(kasir, aggKasir);
      for (const item of tx.transaction_items ?? []) {
        const agg = perProduk.get(item.product_name) ?? { qty: 0, nilai: 0 };
        agg.qty += item.qty;
        agg.nilai += item.subtotal;
        perProduk.set(item.product_name, agg);
      }
    }
    const terlaris = [...perProduk.entries()]
      .map(([nama, agg]) => ({ nama, ...agg }))
      .sort((a, b) => b.qty - a.qty || b.nilai - a.nilai)
      .slice(0, 10);
    const laba = ringkasanLaba(selesai);
    return {
      laba,
      omzet,
      totQty,
      perMetode,
      perKasir: [...perKasir.entries()].sort((a, b) => b[1].nilai - a[1].nilai),
      terlaris,
      nilaiVoid: voids.reduce((s, tx) => s + tx.total, 0),
    };
  }, [selesai, voids]);

  async function muatRentang(r: RentangTanggal) {
    if (!r.dari || !r.sampai || r.dari > r.sampai) return;
    const requestId = ++requestRef.current;
    setBusy(true);
    setError(null);
    try {
      const { mulai, selesai: akhir } = rentangWib(r);
      const supabase = createClient();
      const { data, error: err } = await supabase
        .from("transactions")
        .select(
          "id, invoice_no, user_id, customer_id, status, subtotal, discount_total, total, paid, change_amount, payment_method, created_at, completed_at, customers(name, type), profiles:profiles!transactions_user_id_fkey(name), transaction_items(id, transaction_id, product_id, product_name, price_master, price_sold, cost_price, qty, discount, subtotal)",
        )
        .in("status", ["completed", "void"])
        .gte("completed_at", mulai)
        .lt("completed_at", akhir)
        .order("completed_at", { ascending: true })
        .limit(2000);
      if (requestId !== requestRef.current) return;
      if (err) throw err;
      const rows = (data ?? []) as unknown as Transaction[];
      setTransactions(rows);
      if (rows.length >= 2000) {
        setError(
          "Transaksi pada rentang ini mencapai batas tampil 2.000 baris; angka ringkasan mungkin belum mencakup semuanya. Persempit rentang untuk angka lengkap.",
        );
      }
    } catch (err) {
      if (requestId !== requestRef.current) return;
      // Kosongkan agar angka rentang lama tidak terbaca sebagai rentang baru.
      setTransactions([]);
      setError(pesanError(err));
    } finally {
      if (requestId === requestRef.current) setBusy(false);
    }
  }

  function pilihPreset(p: PresetRentang) {
    setPreset(p);
    if (p === "bebas") return;
    const r = rentangPreset(p, hariIniWib());
    setRentang(r);
    void muatRentang(r);
  }

  function gantiBebas(r: RentangTanggal) {
    setPreset("bebas");
    setRentang(r);
    if (r.dari && r.sampai && r.dari > r.sampai) {
      setError("Tanggal Dari tidak boleh sesudah tanggal Sampai.");
      return;
    }
    setError(null);
    void muatRentang(r);
  }

  async function exportExcel() {
    setExportBusy(true);
    setBusy(true);
    setError(null);
    try {
      const wb = await buatWorkbook();

      const wsRingkasan = wb.addWorksheet("Ringkasan");
      wsRingkasan.columns = [
        { header: "keterangan", key: "keterangan", width: 36 },
        { header: "jumlah_transaksi", key: "jumlah", width: 18 },
        { header: "nilai", key: "nilai", width: 18 },
      ];
      tebalkanHeader(wsRingkasan, 3);
      const barisRingkasan: (string | number)[][] = [
        ["Rentang", "", labelRentang(rentang)],
        ["Omzet", selesai.length, ringkasan.omzet],
        ["Modal terjual", "", ringkasan.laba.modal],
        ["Laba item", "", ringkasan.laba.labaItem],
        ["Diskon total transaksi", "", ringkasan.laba.diskonTotal],
        ["Laba bersih", "", ringkasan.laba.laba],
        ["Total qty terjual", "", ringkasan.totQty],
        ...METODE.map((m) => {
          const agg = ringkasan.perMetode.get(m) ?? { jumlah: 0, nilai: 0 };
          return [`Metode ${LABEL_METODE[m]}`, agg.jumlah, agg.nilai];
        }),
        ...ringkasan.perKasir.map(([kasir, agg]) => [
          `Kasir ${kasir}`,
          agg.jumlah,
          agg.nilai,
        ]),
        ["Transaksi void (tidak masuk omzet)", voids.length, ringkasan.nilaiVoid],
      ];
      for (const baris of barisRingkasan) {
        const row = wsRingkasan.addRow(baris);
        row.getCell(3).numFmt = "#,##0";
      }

      const wsTx = wb.addWorksheet("Transaksi");
      wsTx.columns = [
        { header: "invoice", key: "invoice", width: 20 },
        { header: "waktu", key: "waktu", width: 22 },
        { header: "pelanggan", key: "pelanggan", width: 24 },
        { header: "kasir", key: "kasir", width: 18 },
        { header: "metode", key: "metode", width: 12 },
        { header: "subtotal", key: "subtotal", width: 14 },
        { header: "diskon", key: "diskon", width: 14 },
        { header: "total", key: "total", width: 14 },
        { header: "bayar", key: "bayar", width: 14 },
        { header: "kembali", key: "kembali", width: 14 },
        { header: "laba", key: "laba", width: 14 },
      ];
      tebalkanHeader(wsTx, 11);
      for (const tx of selesai) {
        const row = wsTx.addRow([
          tx.invoice_no ?? "",
          tx.completed_at ? formatTanggalJam(tx.completed_at) : "",
          teksAmanExcel(tx.customers?.name ?? "Umum"),
          teksAmanExcel(tx.profiles?.name ?? ""),
          tx.payment_method ? LABEL_METODE[tx.payment_method] : "",
          tx.subtotal,
          tx.discount_total,
          tx.total,
          tx.paid,
          tx.change_amount,
          (tx.transaction_items ?? []).reduce(
            (sum, item) => sum + labaItem(item),
            0,
          ) - tx.discount_total,
        ]);
        for (let c = 6; c <= 11; c++) row.getCell(c).numFmt = "#,##0";
      }

      const wsTerlaris = wb.addWorksheet("Produk Terlaris");
      wsTerlaris.columns = [
        { header: "produk", key: "produk", width: 36 },
        { header: "qty", key: "qty", width: 12 },
        { header: "nilai", key: "nilai", width: 18 },
      ];
      tebalkanHeader(wsTerlaris, 3);
      for (const p of ringkasan.terlaris) {
        const row = wsTerlaris.addRow([p.nama, p.qty, p.nilai]);
        row.getCell(3).numFmt = "#,##0";
      }

      const wsLaba = wb.addWorksheet("Laba per Produk");
      wsLaba.columns = [
        { header: "produk", key: "produk", width: 36 },
        { header: "qty", key: "qty", width: 12 },
        { header: "omzet", key: "omzet", width: 18 },
        { header: "modal", key: "modal", width: 18 },
        { header: "laba", key: "laba", width: 18 },
      ];
      tebalkanHeader(wsLaba, 5);
      for (const p of ringkasan.laba.perProduk) {
        const row = wsLaba.addRow([
          teksAmanExcel(p.nama),
          p.qty,
          p.omzet,
          p.modal,
          p.laba,
        ]);
        for (let c = 3; c <= 5; c++) row.getCell(c).numFmt = "#,##0";
      }
      const rowDiskon = wsLaba.addRow([
        "Diskon total transaksi",
        "",
        "",
        "",
        -ringkasan.laba.diskonTotal,
      ]);
      rowDiskon.getCell(5).numFmt = "#,##0";
      const rowLaba = wsLaba.addRow([
        "Laba bersih",
        "",
        ringkasan.omzet,
        ringkasan.laba.modal,
        ringkasan.laba.laba,
      ]);
      for (let c = 3; c <= 5; c++) rowLaba.getCell(c).numFmt = "#,##0";

      unduhExcel(
        await wb.xlsx.writeBuffer(),
        `laporan-${rentang.dari}_${rentang.sampai}.xlsx`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setExportBusy(false); setBusy(false);
    }
  }

  return (
    <div aria-busy={busy}>
      <PageHeader
        title="Laporan Keuangan"
        description={`Transaksi selesai ${labelRentang(rentang)} (WIB)`}
      >
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Rentang laporan">
          {PRESET.map((p) => (
            <button
              key={p.nilai}
              type="button"
              aria-pressed={preset === p.nilai}
              className={`btn btn-kecil ${preset === p.nilai ? "btn-primary" : ""}`}
              disabled={busy}
              onClick={() => pilihPreset(p.nilai)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-sm text-ink-soft">
          Dari
          <input
            type="date"
            aria-label="Tanggal mulai laporan"
            className="input input-auto"
            value={rentang.dari}
            max={rentang.sampai || undefined}
            onChange={(e) => gantiBebas({ ...rentang, dari: e.target.value })}
            disabled={busy}
          />
        </label>
        <label className="flex items-center gap-1.5 text-sm text-ink-soft">
          Sampai
          <input
            type="date"
            aria-label="Tanggal akhir laporan"
            className="input input-auto"
            value={rentang.sampai}
            min={rentang.dari || undefined}
            onChange={(e) => gantiBebas({ ...rentang, sampai: e.target.value })}
            disabled={busy}
          />
        </label>
        <button
          type="button"
          className="btn btn-primary"
          onClick={exportExcel}
          disabled={busy || exportBusy}
        >
          {exportBusy ? <><Spinner /> Mengekspor…</> : "Export Excel"}
        </button>
      </PageHeader>

      <ErrorBanner message={error} />
      {busy && (
        <p className="mb-3 flex items-center gap-2 text-sm text-ink-soft" role="status">
          <Spinner /> Memuat laporan rentang terpilih…
        </p>
      )}

      <div className="sheet mb-4 grid grid-cols-2 lg:grid-cols-5">
        <div className="px-4 py-3">
          <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
            Omzet
          </p>
          <p className="mt-1 font-display text-xl font-extrabold">
            {formatRupiah(ringkasan.omzet)}
          </p>
        </div>
        <div className="border-l border-line px-4 py-3">
          <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
            Laba
          </p>
          <p
            className={`mt-1 font-display text-xl font-extrabold ${ringkasan.laba.laba < 0 ? "text-danger" : "text-pine"}`}
          >
            {formatRupiah(ringkasan.laba.laba)}
          </p>
          <p className="text-xs text-ink-soft">
            Modal {formatRupiah(ringkasan.laba.modal)}
            {ringkasan.laba.diskonTotal > 0 &&
              ` · diskon total ${formatRupiah(ringkasan.laba.diskonTotal)}`}
          </p>
        </div>
        <div className="border-t border-line px-4 py-3 lg:border-t-0 lg:border-l">
          <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
            Jumlah Transaksi
          </p>
          <p className="mt-1 font-display text-xl font-extrabold">
            {formatAngka(selesai.length)}
          </p>
        </div>
        <div className="border-t border-l border-line px-4 py-3 lg:border-t-0">
          <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
            Total Qty Terjual
          </p>
          <p className="mt-1 font-display text-xl font-extrabold">
            {formatAngka(ringkasan.totQty)}
          </p>
        </div>
        <div className="col-span-2 border-t border-line px-4 py-3 lg:col-span-1 lg:border-t-0 lg:border-l">
          <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
            Transaksi Void
          </p>
          <p className={`mt-1 font-display text-xl font-extrabold ${voids.length > 0 ? "text-danger" : ""}`}>
            {formatAngka(voids.length)}
            {voids.length > 0 && (
              <span className="ml-2 text-sm font-semibold">
                ({formatRupiah(ringkasan.nilaiVoid)})
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="sheet overflow-x-auto">
          <h2 className="px-4 pt-3 pb-1 text-[0.95rem] font-extrabold">Per Metode Bayar</h2>
          <table className="tbl">
            <thead>
              <tr>
                <th>Metode</th>
                <th className="num">Transaksi</th>
                <th className="num">Nilai</th>
              </tr>
            </thead>
            <tbody>
              {METODE.map((m) => {
                const agg = ringkasan.perMetode.get(m) ?? {
                  jumlah: 0,
                  nilai: 0,
                };
                return (
                  <tr key={m}>
                    <td className="font-medium">{LABEL_METODE[m]}</td>
                    <td className="num">{formatAngka(agg.jumlah)}</td>
                    <td className="num">{formatRupiah(agg.nilai)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="sheet overflow-x-auto">
          <h2 className="px-4 pt-3 pb-1 text-[0.95rem] font-extrabold">Per Kasir</h2>
          <table className="tbl">
            <thead>
              <tr>
                <th>Kasir</th>
                <th className="num">Transaksi</th>
                <th className="num">Nilai</th>
              </tr>
            </thead>
            <tbody>
              {ringkasan.perKasir.map(([kasir, agg]) => (
                <tr key={kasir}>
                  <td className="font-medium">{kasir}</td>
                  <td className="num">{formatAngka(agg.jumlah)}</td>
                  <td className="num">{formatRupiah(agg.nilai)}</td>
                </tr>
              ))}
              {ringkasan.perKasir.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-4 text-center text-ink-soft">
                    Belum ada transaksi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="sheet overflow-x-auto">
          <h2 className="px-4 pt-3 pb-1 text-[0.95rem] font-extrabold">
            Produk Terlaris (10 besar)
          </h2>
          <table className="tbl">
            <thead>
              <tr>
                <th>Produk</th>
                <th className="num">Qty</th>
                <th className="num">Nilai</th>
              </tr>
            </thead>
            <tbody>
              {ringkasan.terlaris.map((p) => (
                <tr key={p.nama}>
                  <td className="font-medium">{p.nama}</td>
                  <td className="num">{formatAngka(p.qty)}</td>
                  <td className="num">{formatRupiah(p.nilai)}</td>
                </tr>
              ))}
              {ringkasan.terlaris.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-4 text-center text-ink-soft">
                    Belum ada penjualan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <h2 className="mb-2 text-[0.95rem] font-extrabold">Laba per Produk</h2>
      <div className="sheet mb-5 overflow-x-auto">
        <table className="tbl tbl-lebar">
          <thead>
            <tr>
              <th>Produk</th>
              <th className="num">Qty Terjual</th>
              <th className="num">Omzet</th>
              <th className="num">Modal</th>
              <th className="num">Laba</th>
            </tr>
          </thead>
          <tbody>
            {ringkasan.laba.perProduk.map((p) => (
              <tr key={p.productId}>
                <td className="font-medium">{p.nama}</td>
                <td className="num">{formatAngka(p.qty)}</td>
                <td className="num">{formatRupiah(p.omzet)}</td>
                <td className="num">{formatRupiah(p.modal)}</td>
                <td
                  className={`num font-semibold ${p.laba < 0 ? "text-danger" : ""}`}
                >
                  {formatRupiah(p.laba)}
                </td>
              </tr>
            ))}
            {ringkasan.laba.perProduk.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-ink-soft">
                  Belum ada penjualan pada rentang ini.
                </td>
              </tr>
            )}
            {ringkasan.laba.diskonTotal > 0 && (
              <tr>
                <td className="text-ink-soft" colSpan={4}>
                  Diskon total transaksi
                </td>
                <td className="num text-danger">
                  −{formatRupiah(ringkasan.laba.diskonTotal)}
                </td>
              </tr>
            )}
            {ringkasan.laba.perProduk.length > 0 && (
              <tr className="total-line font-bold">
                <td>Laba bersih</td>
                <td className="num">{formatAngka(ringkasan.totQty)}</td>
                <td className="num">{formatRupiah(ringkasan.omzet)}</td>
                <td className="num">{formatRupiah(ringkasan.laba.modal)}</td>
                <td
                  className={`num ${ringkasan.laba.laba < 0 ? "text-danger" : "text-pine"}`}
                >
                  {formatRupiah(ringkasan.laba.laba)}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h2 className="mb-2 text-[0.95rem] font-extrabold">Transaksi pada Rentang Ini</h2>
      <div className="sheet overflow-x-auto">
        <table className="tbl tbl-lebar-xl">
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Waktu</th>
              <th>Pelanggan</th>
              <th>Kasir</th>
              <th>Metode</th>
              <th className="num">Diskon</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {selesai.map((tx) => (
              <tr key={tx.id}>
                <td className="font-medium">{tx.invoice_no ?? "—"}</td>
                <td className="whitespace-nowrap">
                  {tx.completed_at ? formatTanggalJam(tx.completed_at) : "—"}
                </td>
                <td>{tx.customers?.name ?? "Umum"}</td>
                <td>{tx.profiles?.name ?? "—"}</td>
                <td>
                  {tx.payment_method ? LABEL_METODE[tx.payment_method] : "—"}
                </td>
                <td className="num">
                  {tx.discount_total > 0
                    ? formatRupiah(tx.discount_total)
                    : "—"}
                </td>
                <td className="num font-semibold">{formatRupiah(tx.total)}</td>
              </tr>
            ))}
            {selesai.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-ink-soft">
                  Tidak ada transaksi selesai pada rentang ini.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
