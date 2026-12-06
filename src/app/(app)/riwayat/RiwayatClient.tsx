"use client";

import { useEffect, useMemo, useState } from "react";
import { ErrorBanner, PageHeader, SuccessBanner } from "@/components/AdminUi";
import CustomerBadge from "@/components/CustomerBadge";
import Spinner from "@/components/Spinner";
import PrintModeToggle, { usePrintMode } from "@/components/PrintModeToggle";
import Receipt, { type ReceiptData } from "@/components/Receipt";
import { formatAngka, formatRupiah, formatTanggalJam } from "@/lib/format";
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

function keReceiptData(tx: Transaction): ReceiptData {
  return {
    invoiceNo: tx.invoice_no ?? "-",
    customerName: tx.customers?.name ?? "Umum",
    cashierName: tx.profiles?.name ?? "-",
    dateIso: tx.completed_at ?? tx.created_at,
    items: (tx.transaction_items ?? []).map((i) => ({
      name: i.product_name,
      priceSold: i.price_sold,
      qty: i.qty,
      discount: i.discount,
      subtotal: i.subtotal,
    })),
    subtotal: tx.subtotal,
    discountTotal: tx.discount_total,
    total: tx.total,
    paid: tx.paid,
    change: tx.change_amount,
  };
}

export default function RiwayatClient({
  initialTransactions,
  settings,
  role,
  initialError,
}: {
  initialTransactions: Transaction[];
  settings: StoreSettings;
  role: Role;
  initialError: string | null;
}) {
  const [transactions, setTransactions] = useState(initialTransactions);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [printJob, setPrintJob] = useState<{
    tx: Transaction;
    n: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const printer = usePrintMode();
  const [printError, setPrintError] = useState<string | null>(null);

  // Cetak setelah struk ter-render di DOM.
  useEffect(() => {
    if (printJob) window.print();
  }, [printJob]);

  function cetakBrowser(tx: Transaction) {
    setPrintJob((prev) => ({ tx, n: (prev?.n ?? 0) + 1 }));
  }

  async function cetakUlang(tx: Transaction) {
    setPrintError(null);
    if (printer.mode === "usb") {
      const err = await printer.printUsb(settings, keReceiptData(tx));
      if (err) {
        setPrintError(err);
      } else {
        setInfo(`Struk ${tx.invoice_no ?? ""} tercetak via USB.`);
      }
      return;
    }
    cetakBrowser(tx);
  }

  const tampil = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter(
      (tx) =>
        (tx.invoice_no ?? "").toLowerCase().includes(q) ||
        (tx.customers?.name ?? "").toLowerCase().includes(q),
    );
  }, [transactions, search]);

  async function muatUlang(): Promise<Transaction[]> {
    try {
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from("transactions")
      .select("*, customers(name, type), profiles:profiles!transactions_user_id_fkey(name), transaction_items(*)")
      .in("status", ["completed", "void"])
      .order("created_at", { ascending: false })
      .limit(200);
    if (err) {
      setError(err.message);
      return transactions;
    }
    const list = (data ?? []) as Transaction[];
    setTransactions(list);
    return list;
    } catch (err) {
      setError(pesanError(err));
      return transactions;
    }
  }

  async function voidTransaksi(tx: Transaction) {
    if (
      !window.confirm(
        `Void transaksi ${tx.invoice_no ?? ""} senilai ${formatRupiah(tx.total)}? Stok akan dikembalikan.`,
      )
    ) {
      return;
    }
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
      setError(pesanError(err));
      return;
    }
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setInfo(`Transaksi ${tx.invoice_no ?? ""} berhasil di-void.`);
    const list = await muatUlang();
    setSelected(list.find((t) => t.id === tx.id) ?? null);
  }

  return (
    <div>
      <PageHeader
        title="Riwayat Transaksi"
        description={
          role === "owner"
            ? "200 transaksi terakhir semua kasir. Klik baris untuk detail."
            : "200 transaksi terakhir Anda. Klik baris untuk detail."
        }
      />
      <ErrorBanner message={error} />
      <SuccessBanner message={info} />

      <div className="mb-3">
        <input
          className="input max-w-xs"
          placeholder="Cari invoice atau pelanggan..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Waktu</th>
              <th>Pelanggan</th>
              <th>Kasir</th>
              <th>Metode</th>
              <th className="num">Total</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {tampil.map((tx) => (
              <tr
                key={tx.id}
                className="cursor-pointer hover:bg-paper/60"
                onClick={() => setSelected(tx)}
              >
                <td className="font-medium">{tx.invoice_no ?? "—"}</td>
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
                <td>{tx.profiles?.name ?? "—"}</td>
                <td>
                  {tx.payment_method ? LABEL_METODE[tx.payment_method] : "—"}
                </td>
                <td className="num font-semibold">{formatRupiah(tx.total)}</td>
                <td>
                  {tx.status === "void" ? (
                    <span className="inline-block rounded-full bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                      Void
                    </span>
                  ) : (
                    <span className="inline-block rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent-dark">
                      Selesai
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {tampil.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-ink-soft">
                  Tidak ada transaksi yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-ink/50 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="card w-full max-w-2xl px-5 py-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold">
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
                    <span className="ml-2 rounded-full bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                      Void
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                className="btn px-2 py-1 text-xs"
                onClick={() => setSelected(null)}
              >
                Tutup
              </button>
            </div>

            <table className="tbl mt-2">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th className="num">Harga</th>
                  <th className="num">Qty</th>
                  <th className="num">Diskon</th>
                  <th className="num">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {(selected.transaction_items ?? []).map((item) => (
                  <tr key={item.id}>
                    <td className="font-medium">{item.product_name}</td>
                    <td className="num">{formatRupiah(item.price_sold)}</td>
                    <td className="num">{formatAngka(item.qty)}</td>
                    <td className="num">
                      {item.discount > 0 ? formatRupiah(item.discount) : "—"}
                    </td>
                    <td className="num">{formatRupiah(item.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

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
              <div className="flex justify-between text-base font-extrabold">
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

            <div className="mt-4">
              <PrintModeToggle
                mode={printer.mode}
                onChange={printer.setMode}
                deviceName={printer.deviceName}
                pairing={printer.pairing}
                onPair={() => {
                  void printer.pair().then((err) => setPrintError(err));
                }}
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
              {role === "owner" && selected.status === "completed" && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => void voidTransaksi(selected)}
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

      {printJob && (
        <Receipt settings={settings} data={keReceiptData(printJob.tx)} />
      )}
    </div>
  );
}
