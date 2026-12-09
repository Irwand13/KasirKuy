"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorBanner, PageHeader, SuccessBanner } from "@/components/AdminUi";
import CustomerBadge from "@/components/CustomerBadge";
import KonfirmasiDialog from "@/components/KonfirmasiDialog";
import { ThUrut, useUrutan } from "@/components/KolomUrut";
import Spinner from "@/components/Spinner";
import TombolAntreanCetak from "@/components/TombolAntreanCetak";
import PrintModeToggle, { usePrintMode } from "@/components/PrintModeToggle";
import Receipt from "@/components/Receipt";
import TombolDownloadNota from "@/components/TombolDownloadNota";
import { pantauTitipan, titipCetakDiToko } from "@/lib/antrean-cetak";
import { bacaPerangkatToko, titipKeAntreanToko } from "@/lib/cetak-struk";
import { receiptDataDariTransaksi } from "@/lib/receipt";
import {
  formatAngka,
  formatRupiah,
  formatTanggalJam,
  hariIniWib,
} from "@/lib/format";
import { hariBerikutnya } from "@/lib/tanggal";
import { pesanError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import type {
  PaymentMethod,
  Role,
  StoreSettings,
  Transaction,
} from "@/lib/types";

const LABEL_METODE: Record<PaymentMethod, string> = {
  tunai: "Tunai",
  transfer: "Transfer",
  edc: "EDC",
};

const keReceiptData = receiptDataDariTransaksi;

export const PER_HALAMAN = 25;

// Kolom yang bisa diurutkan di server (paginasi server-side, jadi
// urutan harus dari query, bukan menyaring halaman yang tampil).
// Pelanggan/Kasir hasil join tidak diurutkan dari sini.
type KolomRiwayat = "invoice" | "waktu" | "metode" | "total" | "status";
const KOLOM_SERVER: Record<KolomRiwayat, string> = {
  invoice: "invoice_no",
  waktu: "created_at",
  metode: "payment_method",
  total: "total",
  status: "status",
};

export default function RiwayatClient({
  initialTransactions,
  initialTotal,
  settings,
  role,
  initialError,
}: {
  initialTransactions: Transaction[];
  initialTotal: number;
  settings: StoreSettings;
  role: Role;
  initialError: string | null;
}) {
  const [transactions, setTransactions] = useState(initialTransactions);
  const [total, setTotal] = useState(initialTotal);
  const [halaman, setHalaman] = useState(0);
  const [search, setSearch] = useState("");
  // Langsung per hari ini; tombol Semua membuka seluruh riwayat.
  const [dari, setDari] = useState(hariIniWib());
  const [sampai, setSampai] = useState(hariIniWib());
  const [memuat, setMemuat] = useState(false);
  const { urutan, klik: klikKolomDasar } = useUrutan<KolomRiwayat>({
    kolom: "waktu",
    arah: "turun",
  });
  const urutanRef = useRef(urutan);
  urutanRef.current = urutan;
  const filterTerakhir = useRef<string | null>(null);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [printJob, setPrintJob] = useState<{
    tx: Transaction;
    n: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [konfirmasiVoid, setKonfirmasiVoid] = useState<Transaction | null>(
    null,
  );
  const printer = usePrintMode();
  const [printError, setPrintError] = useState<string | null>(null);

  // Detail transaksi bisa ditutup dengan Escape.
  useEffect(() => {
    if (!selected) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSelected(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  // Cetak setelah struk ter-render di DOM.
  useEffect(() => {
    if (printJob) window.print();
  }, [printJob]);

  function cetakBrowser(tx: Transaction) {
    setPrintJob((prev) => ({ tx, n: (prev?.n ?? 0) + 1 }));
  }

  async function cetakDiToko(tx: Transaction) {
    setPrintError(null);
    const hasil = await titipCetakDiToko(settings, keReceiptData(tx));
    if (hasil.error || !hasil.jobId) {
      setPrintError(hasil.error);
      return;
    }
    setInfo(
      `Struk ${tx.invoice_no ?? ""} dititipkan, menunggu dicetak di toko…`,
    );
    void pantauTitipan(hasil.jobId, (status, err) => {
      if (status === "printed")
        setInfo(`Struk ${tx.invoice_no ?? ""} sudah tercetak di toko.`);
      else if (status === "failed")
        setPrintError(
          `Struk ${tx.invoice_no ?? ""} gagal dicetak di toko: ${err ?? "tidak diketahui"}`,
        );
      else if (status === "tidak-diketahui")
        setInfo(
          `Struk ${tx.invoice_no ?? ""} masih antre. Cek laptop toko menyala dan KasirKuy terbuka.`,
        );
    });
  }

  async function cetakUlang(tx: Transaction) {
    setPrintError(null);
    // Dari HP tidak ada printer: titipkan ke antrean cetak toko.
    // Laptop toko jendela kecil/zoom besar tetap cetak langsung.
    if (
      titipKeAntreanToko({
        lebarLayar: window.innerWidth,
        perangkatToko: bacaPerangkatToko(),
      })
    ) {
      await cetakDiToko(tx);
      return;
    }
    // Jalur cetak sama persis dengan checkout Kasir: mode dibaca segar
    // dari localStorage di dalam cetakStruk, byte ESC/POS identik.
    const hasil = await printer.cetakStruk(settings, keReceiptData(tx));
    if (hasil.jalur === "browser") {
      cetakBrowser(tx);
      return;
    }
    if (hasil.error) {
      setPrintError(hasil.error);
    } else {
      setInfo(
        `Struk ${tx.invoice_no ?? ""} tercetak via ${hasil.jalur === "usb" ? "USB" : "jembatan lokal"}.`,
      );
    }
  }


  // Paginasi + filter tanggal + pencarian invoice/pelanggan/barang di server.
  // RLS tetap berlaku: kasir hanya melihat transaksinya sendiri.
  const muat = useCallback(
    async (
      hal: number,
      q: string,
      tglDari: string,
      tglSampai: string,
    ): Promise<Transaction[]> => {
      setMemuat(true);
      try {
        const supabase = createClient();
        let query = supabase
          .from("transactions")
          .select(
            "*, customers(name, type), profiles:profiles!transactions_user_id_fkey(name), transaction_items(*)",
            { count: "exact" },
          )
          .in("status", ["completed", "void"]);
        if (tglDari) query = query.gte("created_at", `${tglDari}T00:00:00+07:00`);
        if (tglSampai)
          query = query.lt(
            "created_at",
            `${hariBerikutnya(tglSampai)}T00:00:00+07:00`,
          );
        // Buang karakter yang merusak sintaks filter PostgREST.
        const kata = q.trim().replace(/[,()%]/g, " ").trim();
        if (kata) {
          // Cari juga nama barang di item transaksi, bukan hanya
          // invoice dan pelanggan.
          const [custRes, itemRes] = await Promise.all([
            supabase
              .from("customers")
              .select("id")
              .ilike("name", `%${kata}%`)
              .limit(50),
            supabase
              .from("transaction_items")
              .select("transaction_id")
              .ilike("product_name", `%${kata}%`)
              .limit(1000),
          ]);
          const custIds = (custRes.data ?? []).map((c) => c.id as string);
          const txIds = [
            ...new Set(
              (itemRes.data ?? []).map((i) => i.transaction_id as string),
            ),
          ].slice(0, 500);
          const syarat = [`invoice_no.ilike.%${kata}%`];
          if (custIds.length > 0)
            syarat.push(`customer_id.in.(${custIds.join(",")})`);
          if (txIds.length > 0) syarat.push(`id.in.(${txIds.join(",")})`);
          query = query.or(syarat.join(","));
        }
        const urut = urutanRef.current;
        let queryUrut = query.order(
          urut ? KOLOM_SERVER[urut.kolom] : "created_at",
          {
            ascending: urut ? urut.arah === "naik" : false,
            nullsFirst: false,
          },
        );
        if (!urut || urut.kolom !== "waktu") {
          queryUrut = queryUrut.order("created_at", { ascending: false });
        }
        const { data, count, error: err } = await queryUrut.range(
          hal * PER_HALAMAN,
          hal * PER_HALAMAN + PER_HALAMAN - 1,
        );
        if (err) {
          setError(err.message);
          return transactions;
        }
        const list = (data ?? []) as Transaction[];
        setTransactions(list);
        setTotal(count ?? list.length);
        setHalaman(hal);
        return list;
      } catch (err) {
        setError(pesanError(err));
        return transactions;
      } finally {
        setMemuat(false);
      }
    },
    // transactions hanya cadangan saat gagal; jangan picu muat ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Pencarian/filter berubah: kembali ke halaman pertama (debounce).
  useEffect(() => {
    const tanda = `${search}|${dari}|${sampai}`;
    if (filterTerakhir.current === null) {
      filterTerakhir.current = tanda;
      return;
    }
    if (filterTerakhir.current === tanda) return;
    filterTerakhir.current = tanda;
    const t = setTimeout(() => void muat(0, search, dari, sampai), 400);
    return () => clearTimeout(t);
  }, [search, dari, sampai, muat]);

  function klikKolom(kolom: KolomRiwayat, arahAwal?: "naik" | "turun") {
    klikKolomDasar(kolom, arahAwal);
    // urutanRef diperbarui saat render; hitung nilai barunya di sini
    // supaya query langsung memakai urutan yang baru diklik.
    const sekarang = urutanRef.current;
    urutanRef.current =
      sekarang && sekarang.kolom === kolom
        ? { kolom, arah: sekarang.arah === "naik" ? "turun" : "naik" }
        : { kolom, arah: arahAwal ?? "naik" };
    void muat(0, search, dari, sampai);
  }

  async function voidTransaksi(tx: Transaction) {
    setBusy(true);
    let err: { message: string } | null = null;
    try {
    setError(null);
    setInfo(null);
    const supabase = createClient();
    ({ error: err } = await supabase.rpc("void_transaction", {
      p_transaction_id: tx.id,
    }));
    } catch (err) {
      setBusy(false);
      setKonfirmasiVoid(null);
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    setKonfirmasiVoid(null);
    if (err) {
      setError(err.message);
      return;
    }
    setInfo(`Transaksi ${tx.invoice_no ?? ""} berhasil di-void.`);
    const list = await muat(halaman, search, dari, sampai);
    setSelected(list.find((t) => t.id === tx.id) ?? null);
  }

  return (
    <div>
      <PageHeader
        title="Riwayat Transaksi"
        description={
          role === "owner"
            ? "Semua penjualan yang sudah selesai atau di-void. Klik baris untuk detail dan cetak ulang struk."
            : "Penjualan Anda yang sudah selesai atau di-void. Klik baris untuk detail dan cetak ulang struk."
        }
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <label className="block basis-full sm:w-64 sm:basis-auto">
          <span className="mb-1 block text-[0.83rem] font-semibold">
            Cari invoice / pelanggan / nama barang
          </span>
          <input
            className="input"
            placeholder="mis. PJF1-261206, BERKAH, atau Beras"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="block min-w-36 flex-1 sm:w-40 sm:flex-none">
          <span className="mb-1 block text-[0.83rem] font-semibold">Dari</span>
          <input
            type="date"
            className="input"
            value={dari}
            onChange={(e) => setDari(e.target.value)}
          />
        </label>
        <label className="block min-w-36 flex-1 sm:w-40 sm:flex-none">
          <span className="mb-1 block text-[0.83rem] font-semibold">Sampai</span>
          <input
            type="date"
            className="input"
            value={sampai}
            onChange={(e) => setSampai(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const hariIni = hariIniWib();
            setDari(hariIni);
            setSampai(hariIni);
          }}
        >
          Hari Ini
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setDari("");
            setSampai("");
          }}
        >
          Semua
        </button>
        {(search ||
          dari !== hariIniWib() ||
          sampai !== hariIniWib()) && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              const hariIni = hariIniWib();
              setSearch("");
              setDari(hariIni);
              setSampai(hariIni);
            }}
          >
            Reset filter
          </button>
        )}
        {memuat && (
          <span className="flex items-center gap-2 pb-2 text-sm text-ink-soft" role="status">
            <Spinner /> Memuat…
          </span>
        )}
      </div>

      <div className="sheet overflow-x-auto" aria-busy={memuat}>
        <table className="tbl tbl-lebar">
          <thead>
            <tr>
              <ThUrut label="Invoice" kolom="invoice" urutan={urutan} onKlik={klikKolom} arahAwal="turun" />
              <ThUrut label="Waktu" kolom="waktu" urutan={urutan} onKlik={klikKolom} arahAwal="turun" />
              <th>Pelanggan</th>
              <th style={{ minWidth: 220 }}>Barang</th>
              <th>Kasir</th>
              <ThUrut label="Metode" kolom="metode" urutan={urutan} onKlik={klikKolom} />
              <ThUrut label="Total" kolom="total" urutan={urutan} onKlik={klikKolom} arahAwal="turun" className="num" />
              <ThUrut label="Status" kolom="status" urutan={urutan} onKlik={klikKolom} />
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr
                key={tx.id}
                className="cursor-pointer hover:bg-paper/60"
                onClick={() => setSelected(tx)}
              >
                <td className="whitespace-nowrap">
                  <button
                    type="button"
                    className="cursor-pointer font-semibold text-pine underline decoration-accent/50 underline-offset-2 hover:decoration-accent"
                    aria-label={`Lihat detail transaksi ${tx.invoice_no ?? ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected(tx);
                    }}
                  >
                    {tx.invoice_no ?? "—"}
                  </button>
                </td>
                <td className="whitespace-nowrap">
                  {formatTanggalJam(tx.completed_at ?? tx.created_at)}
                </td>
                <td>
                  <span className="flex flex-wrap items-center gap-2">
                    {tx.customers?.name ?? "Umum"}
                    {tx.customers?.type === "reseller" && (
                      <CustomerBadge type="reseller" />
                    )}
                  </span>
                </td>
                <td>
                  {tx.transaction_items?.length ? (
                    <span
                      className="line-clamp-2 text-[0.83rem]"
                      title={tx.transaction_items
                        .map(
                          (i) =>
                            `${i.product_name} ×${formatAngka(i.qty)}`,
                        )
                        .join(", ")}
                    >
                      {tx.transaction_items
                        .slice(0, 3)
                        .map(
                          (i) =>
                            `${i.product_name} ×${formatAngka(i.qty)}`,
                        )
                        .join(", ")}
                      {tx.transaction_items.length > 3 &&
                        `, +${formatAngka(tx.transaction_items.length - 3)} barang lain`}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td>{tx.profiles?.name ?? "—"}</td>
                <td>
                  {tx.payment_method ? LABEL_METODE[tx.payment_method] : "—"}
                </td>
                <td className="num font-semibold">{formatRupiah(tx.total)}</td>
                <td>
                  {tx.status === "void" ? (
                    <span className="inline-block rounded-[3px] bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                      Void
                    </span>
                  ) : (
                    <span className="inline-block rounded-[3px] bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent-dark">
                      Selesai
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {transactions.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-ink-soft">
                  Tidak ada transaksi yang cocok. Coba rentang tanggal lain, atau tekan Semua.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-pine px-3 py-2.5 text-sm">
          <p className="text-ink-soft">
            {total === 0
              ? "Tidak ada transaksi"
              : `Menampilkan ${formatAngka(halaman * PER_HALAMAN + 1)}–${formatAngka(
                  halaman * PER_HALAMAN + transactions.length,
                )} dari ${formatAngka(total)} transaksi`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-kecil"
              disabled={halaman === 0 || memuat}
              onClick={() => void muat(halaman - 1, search, dari, sampai)}
            >
              Sebelumnya
            </button>
            <span className="font-semibold whitespace-nowrap">
              Halaman {formatAngka(halaman + 1)} dari{" "}
              {formatAngka(Math.max(1, Math.ceil(total / PER_HALAMAN)))}
            </span>
            <button
              type="button"
              className="btn btn-kecil"
              disabled={(halaman + 1) * PER_HALAMAN >= total || memuat}
              onClick={() => void muat(halaman + 1, search, dari, sampai)}
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      <TombolAntreanCetak />

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/50 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Detail transaksi ${selected.invoice_no ?? ""}`}
            className="sheet w-full max-w-2xl px-5 py-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-extrabold">
                  {selected.invoice_no ?? "Transaksi"}
                </h2>
                <p className="text-sm text-ink-soft">
                  {formatTanggalJam(selected.completed_at ?? selected.created_at)}
                  {" · "}
                  {selected.customers?.name ?? "Umum"}
                  {selected.customers?.type === "reseller" && (
                    <>
                      {" "}
                      <CustomerBadge type="reseller" />
                    </>
                  )}
                  {" · Kasir "}
                  {selected.profiles?.name ?? "—"}
                  {" · "}
                  {selected.payment_method
                    ? LABEL_METODE[selected.payment_method]
                    : "—"}
                  {selected.status === "void" && (
                    <span className="ml-2 rounded-[3px] bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                      Void
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                autoFocus
                className="btn btn-kecil"
                onClick={() => setSelected(null)}
              >
                Tutup
              </button>
            </div>

            <div className="mt-2 overflow-x-auto">
            <table className="tbl tbl-rapat">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th className="num mobile-hidden">Harga</th>
                  <th className="num">Qty</th>
                  <th className="num mobile-hidden">Diskon</th>
                  <th className="num">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {(selected.transaction_items ?? []).map((item) => (
                  <tr key={item.id}>
                    <td className="font-medium">{item.product_name}</td>
                    <td className="num mobile-hidden">{formatRupiah(item.price_sold)}</td>
                    <td className="num">{formatAngka(item.qty)}</td>
                    <td className="num mobile-hidden">
                      {item.discount > 0 ? (
                        <>
                          {formatRupiah(item.discount)}
                          {item.qty > 1 && item.discount % item.qty === 0 && (
                            <span className="block text-xs text-ink-soft">
                              {formatRupiah(item.discount / item.qty)}/pcs
                            </span>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="num">{formatRupiah(item.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>

            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-soft">Subtotal</dt>
                <dd>{formatRupiah(selected.subtotal)}</dd>
              </div>
              {selected.discount_total > 0 && (
                <div className="flex justify-between">
                  <dt className="text-ink-soft">Diskon</dt>
                  <dd>-{formatRupiah(selected.discount_total)}</dd>
                </div>
              )}
              <div className="total-line mt-1 flex justify-between pt-1.5 text-base font-extrabold">
                <dt>Total</dt>
                <dd>{formatRupiah(selected.total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-soft">Bayar</dt>
                <dd>{formatRupiah(selected.paid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-soft">Kembali</dt>
                <dd>{formatRupiah(selected.change_amount)}</dd>
              </div>
            </dl>

            {/* Alat cetak tidak ditampilkan di HP. */}
            <div className="mt-4 hidden lg:block">
              <PrintModeToggle
                mode={printer.mode}
                onChange={printer.setMode}
                deviceName={printer.deviceName}
                pairing={printer.pairing}
                onPair={() => {
                  void printer.pair().then((err) => setPrintError(err));
                }}
                bridgeStatus={printer.bridgeStatus}
                bridgePrinter={printer.bridgePrinter}
                menyalakanJembatan={printer.menyalakanJembatan}
                onNyalakanJembatan={printer.nyalakanJembatan}
              />
            </div>

            {printError && (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-medium text-danger"
              >
                <span>{printError}</span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    cetakBrowser(selected);
                    setPrintError(null);
                  }}
                >
                  Cetak via Browser
                </button>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void cetakUlang(selected)}
                disabled={busy}
              >
                {busy ? (
                  <>
                    <Spinner /> Memproses…
                  </>
                ) : (
                  "Cetak Ulang Struk"
                )}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void cetakDiToko(selected)}
                disabled={busy}
              >
                Cetak di Toko
              </button>
              <TombolDownloadNota
                settings={settings}
                data={keReceiptData(selected)}
                onError={setPrintError}
              />
              {role === "owner" && selected.status === "completed" && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setKonfirmasiVoid(selected)}
                  disabled={busy}
                >
                  {busy ? (
                    <>
                      <Spinner /> Memproses…
                    </>
                  ) : (
                    "Void Transaksi"
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <KonfirmasiDialog
        terbuka={konfirmasiVoid !== null}
        judul="Void transaksi ini?"
        keterangan="Transaksi dibatalkan dan stok barangnya dikembalikan ke gudang."
        baris={
          konfirmasiVoid
            ? [
                {
                  label: "Invoice",
                  nilai: konfirmasiVoid.invoice_no ?? "-",
                },
                {
                  label: "Pelanggan",
                  nilai: konfirmasiVoid.customers?.name ?? "Umum",
                },
                {
                  label: "Jumlah barang",
                  nilai: `${formatAngka(
                    (konfirmasiVoid.transaction_items ?? []).reduce(
                      (sum, item) => sum + item.qty,
                      0,
                    ),
                  )} item`,
                },
                {
                  label: "Total",
                  nilai: formatRupiah(konfirmasiVoid.total),
                  tebal: true,
                },
              ]
            : []
        }
        labelKonfirmasi="Ya, void transaksi"
        labelProses="Memproses…"
        bahaya
        sibuk={busy}
        onBatal={() => setKonfirmasiVoid(null)}
        onKonfirmasi={() => {
          if (konfirmasiVoid) void voidTransaksi(konfirmasiVoid);
        }}
      />

      {printJob && (
        <Receipt settings={settings} data={keReceiptData(printJob.tx)} />
      )}
    </div>
  );
}
