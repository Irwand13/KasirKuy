"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import PrintModeToggle, { usePrintMode } from "@/components/PrintModeToggle";
import Receipt, { type ReceiptData } from "@/components/Receipt";
import {
  cartQty,
  cartSubtotal,
  cartTotal,
  changeAmount,
  isPaidEnough,
  lineSubtotal,
  quickCashAmounts,
  toRpcItems,
  type CartItem,
} from "@/lib/cart";
import {
  formatAngka,
  formatRupiah,
  formatTanggalJam,
  parseRupiahInput,
} from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type {
  Customer,
  PaymentMethod,
  Product,
  Profile,
  StoreSettings,
  Transaction,
} from "@/lib/types";

interface CheckoutResult {
  transaction_id: string;
  invoice_no: string;
  subtotal: number;
  discount_total: number;
  total: number;
  paid: number;
  change_amount: number;
}

type ModalKind = "none" | "pay" | "customer" | "pending";

interface Notice {
  kind: "ok" | "error";
  text: string;
}

const PRODUCT_COLUMNS =
  "id, category_id, name, merk, barcode, price, stock_good, stock_bad, is_active, categories(name)";

const METHOD_LABELS: { value: PaymentMethod; label: string }[] = [
  { value: "tunai", label: "Tunai" },
  { value: "transfer", label: "Transfer" },
  { value: "edc", label: "EDC" },
];

const SHORTCUTS: { key: string; label: string }[] = [
  { key: "F2", label: "Cari produk" },
  { key: "F3", label: "Diskon item terpilih" },
  { key: "*", label: "Qty item terpilih" },
  { key: "F4", label: "Simpan / buka pending" },
  { key: "F5", label: "Pilih pelanggan" },
  { key: "End", label: "Bayar" },
  { key: "Del", label: "Hapus item terpilih" },
  { key: "↑↓", label: "Pindah baris" },
  { key: "Esc", label: "Tutup panel" },
];

function escapeIlike(text: string): string {
  return text.replace(/[%_\\]/g, "\\$&");
}

export default function KasirClient({
  profile,
  settings,
}: {
  profile: Profile;
  settings: StoreSettings;
}) {
  const supabase = useMemo(() => createClient(), []);

  const [items, setItems] = useState<CartItem[]>([]);
  const [selected, setSelected] = useState(0);
  const [discountTotal, setDiscountTotal] = useState(0);
  const [customer, setCustomer] = useState<{ id: string | null; name: string }>(
    { id: null, name: "UMUM" },
  );
  const [umum, setUmum] = useState<{ id: string | null; name: string }>({
    id: null,
    name: "UMUM",
  });
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const printer = usePrintMode();
  const [printError, setPrintError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalKind>("none");

  // Pencarian produk
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [highlight, setHighlight] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  // Modal bayar
  const [method, setMethod] = useState<PaymentMethod>("tunai");
  const [paid, setPaid] = useState(0);
  const [payError, setPayError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  // Modal pelanggan
  const [custQuery, setCustQuery] = useState("");
  const [custResults, setCustResults] = useState<Customer[]>([]);
  const [custHighlight, setCustHighlight] = useState(0);
  const [custLoading, setCustLoading] = useState(false);

  // Panel pending
  const [pendingList, setPendingList] = useState<Transaction[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pendingBusyId, setPendingBusyId] = useState<string | null>(null);
  const [savingPending, setSavingPending] = useState(false);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const qtyRefs = useRef<(HTMLInputElement | null)[]>([]);
  const discountRefs = useRef<(HTMLInputElement | null)[]>([]);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const paidRef = useRef<HTMLInputElement | null>(null);
  const bayarRef = useRef<HTMLButtonElement | null>(null);
  const customerTouchedRef = useRef(false);
  const payingRef = useRef(false);

  // Nilai turunan dihitung saat render, tidak disimpan di state.
  const subtotal = cartSubtotal(items);
  const total = cartTotal(items, discountTotal);
  const totQty = cartQty(items);
  const sel =
    items.length === 0 ? -1 : Math.min(Math.max(selected, 0), items.length - 1);
  const change = changeAmount(paid, total);

  const validationError = ((): string | null => {
    for (const item of items) {
      if (item.qty < 1) return `Qty ${item.name} harus minimal 1.`;
      if (item.discount > item.priceSold * item.qty)
        return `Diskon ${item.name} melebihi nilai item (${formatRupiah(item.priceSold * item.qty)}).`;
    }
    if (discountTotal > subtotal) return "Diskon total melebihi subtotal.";
    return null;
  })();

  function focusSearch() {
    searchRef.current?.focus();
    searchRef.current?.select();
  }

  function focusSearchSoon() {
    setTimeout(() => focusSearch(), 0);
  }

  // Pelanggan default UMUM + fokus awal ke pencarian.
  useEffect(() => {
    focusSearch();
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("customers")
        .select("id, name, phone, address")
        .eq("name", "UMUM")
        .limit(1)
        .maybeSingle();
      if (cancelled || !data) return;
      const found = { id: (data as Customer).id, name: (data as Customer).name };
      setUmum(found);
      if (!customerTouchedRef.current) setCustomer(found);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  // Pencarian produk, debounce ~200ms.
  useEffect(() => {
    const q = query.trim();
    if (q === "") {
      setResults([]);
      setDropdownOpen(false);
      setSearching(false);
      return;
    }
    setSearching(true);
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_COLUMNS)
        .eq("is_active", true)
        .ilike("name", `%${escapeIlike(q)}%`)
        .order("name")
        .limit(30);
      if (cancelled) return;
      setSearching(false);
      if (error) {
        setResults([]);
        setNotice({ kind: "error", text: `Pencarian gagal: ${error.message}` });
        return;
      }
      setResults((data ?? []) as unknown as Product[]);
      setHighlight(0);
      setDropdownOpen(true);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, supabase]);

  // Daftar pelanggan di modal, debounce ~200ms.
  useEffect(() => {
    if (modal !== "customer") return;
    let cancelled = false;
    setCustLoading(true);
    const timer = setTimeout(async () => {
      let request = supabase
        .from("customers")
        .select("id, name, phone, address")
        .order("name")
        .limit(50);
      const q = custQuery.trim();
      if (q !== "") request = request.ilike("name", `%${escapeIlike(q)}%`);
      const { data, error } = await request;
      if (cancelled) return;
      setCustLoading(false);
      if (error) {
        setCustResults([]);
        setNotice({
          kind: "error",
          text: `Memuat pelanggan gagal: ${error.message}`,
        });
        return;
      }
      setCustResults((data ?? []) as unknown as Customer[]);
      setCustHighlight(0);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [modal, custQuery, supabase]);

  // Baris terpilih selalu terlihat.
  useEffect(() => {
    if (sel >= 0) rowRefs.current[sel]?.scrollIntoView({ block: "nearest" });
  }, [sel, items.length]);

  function addProduct(product: Product) {
    const existingIndex = items.findIndex(
      (item) =>
        item.productId === product.id && item.priceSold === product.price,
    );
    if (existingIndex >= 0) {
      setItems(
        items.map((item, i) =>
          i === existingIndex
            ? {
                ...item,
                qty: item.qty + 1,
                priceMaster: product.price,
                stockGood: product.stock_good,
              }
            : item,
        ),
      );
      setSelected(existingIndex);
    } else {
      setItems([
        ...items,
        {
          productId: product.id,
          name: product.name,
          priceMaster: product.price,
          priceSold: product.price,
          qty: 1,
          discount: 0,
          stockGood: product.stock_good,
        },
      ]);
      setSelected(items.length);
    }
    setQuery("");
    setResults([]);
    setDropdownOpen(false);
    focusSearch();
  }

  function updateItem(index: number, patch: Partial<CartItem>) {
    setItems(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function deleteItem(index: number) {
    const next = items.filter((_, i) => i !== index);
    setItems(next);
    setSelected(Math.max(0, Math.min(index, next.length - 1)));
  }

  function resetCart() {
    setItems([]);
    setSelected(0);
    setDiscountTotal(0);
    setPendingId(null);
    customerTouchedRef.current = false;
    setCustomer(umum);
    setQuery("");
    setResults([]);
    setDropdownOpen(false);
  }

  function closeModal() {
    setModal("none");
    setConfirmDeleteId(null);
    focusSearchSoon();
  }

  function openPay() {
    if (items.length === 0) {
      setNotice({ kind: "error", text: "Keranjang kosong, belum bisa bayar." });
      focusSearch();
      return;
    }
    if (validationError) {
      setNotice({ kind: "error", text: validationError });
      return;
    }
    setNotice(null);
    setMethod("tunai");
    setPaid(0);
    setPayError(null);
    setModal("pay");
  }

  function openCustomer() {
    setCustQuery("");
    setCustHighlight(0);
    setModal("customer");
  }

  function chooseCustomer(c: Customer) {
    customerTouchedRef.current = true;
    setCustomer({ id: c.id, name: c.name });
    closeModal();
  }

  async function loadPendingList() {
    setPendingLoading(true);
    setPendingError(null);
    const { data, error } = await supabase
      .from("transactions")
      .select(
        "id, invoice_no, user_id, customer_id, status, subtotal, discount_total, total, paid, change_amount, payment_method, created_at, completed_at, customers(name), profiles(name), transaction_items(*)",
      )
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    setPendingLoading(false);
    if (error) {
      setPendingList([]);
      setPendingError(`Memuat daftar pending gagal: ${error.message}`);
      return;
    }
    setPendingList((data ?? []) as unknown as Transaction[]);
  }

  // F4: simpan keranjang saat ini sebagai pending (bila ada isi), lalu buka daftar.
  async function openPending() {
    if (savingPending) return;
    if (items.length > 0) {
      if (validationError) {
        setNotice({ kind: "error", text: validationError });
        return;
      }
      setSavingPending(true);
      const { error } = await supabase.rpc("save_pending", {
        p_customer_id: customer.id,
        p_items: toRpcItems(items),
        p_discount_total: discountTotal,
        p_pending_id: pendingId,
      });
      setSavingPending(false);
      if (error) {
        setNotice({
          kind: "error",
          text: `Gagal menyimpan pending: ${error.message}`,
        });
        return;
      }
      resetCart();
      setNotice({
        kind: "ok",
        text: "Keranjang disimpan sebagai transaksi pending.",
      });
    }
    setConfirmDeleteId(null);
    setModal("pending");
    await loadPendingList();
  }

  async function resumePending(tx: Transaction) {
    const txItems = tx.transaction_items ?? [];
    setPendingBusyId(tx.id);
    setPendingError(null);
    // Harga master & stok diambil ulang agar segar.
    const ids = [...new Set(txItems.map((item) => item.product_id))];
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .in("id", ids);
    setPendingBusyId(null);
    if (error) {
      setPendingError(`Memuat produk pending gagal: ${error.message}`);
      return;
    }
    const fresh = new Map(
      ((data ?? []) as unknown as Product[]).map((p) => [p.id, p]),
    );
    const loaded: CartItem[] = txItems.map((item) => {
      const product = fresh.get(item.product_id);
      return {
        productId: item.product_id,
        name: product?.name ?? item.product_name,
        priceMaster: product?.price ?? item.price_master,
        priceSold: item.price_sold,
        qty: item.qty,
        discount: item.discount,
        stockGood: product?.stock_good ?? 0,
      };
    });
    setItems(loaded);
    setSelected(0);
    setDiscountTotal(tx.discount_total);
    setPendingId(tx.id);
    customerTouchedRef.current = true;
    setCustomer({
      id: tx.customer_id,
      name: tx.customers?.name ?? "UMUM",
    });
    setNotice({
      kind: "ok",
      text: `Transaksi pending ${tx.customers?.name ?? "UMUM"} dilanjutkan.`,
    });
    closeModal();
  }

  async function deletePending(tx: Transaction) {
    setPendingBusyId(tx.id);
    setPendingError(null);
    const { error } = await supabase
      .from("transactions")
      .delete()
      .eq("id", tx.id);
    setPendingBusyId(null);
    setConfirmDeleteId(null);
    if (error) {
      setPendingError(`Gagal menghapus pending: ${error.message}`);
      return;
    }
    setPendingList(pendingList.filter((row) => row.id !== tx.id));
  }

  async function doCheckout() {
    if (payingRef.current) return;
    if (items.length === 0 || validationError) {
      setPayError(validationError ?? "Keranjang kosong.");
      return;
    }
    if (!isPaidEnough(paid, total)) {
      setPayError(`Uang diterima kurang ${formatRupiah(total - paid)}.`);
      return;
    }
    payingRef.current = true;
    setPaying(true);
    setPayError(null);
    const cartSnapshot = items;
    const customerSnapshot = customer;
    const { data, error } = await supabase.rpc("checkout", {
      p_customer_id: customer.id,
      p_items: toRpcItems(items),
      p_discount_total: discountTotal,
      p_paid: paid,
      p_payment_method: method,
      p_pending_id: pendingId,
    });
    payingRef.current = false;
    setPaying(false);
    if (error) {
      // Keranjang tidak hilang, modal tetap terbuka.
      setPayError(error.message);
      return;
    }
    const result = data as unknown as CheckoutResult;
    const receiptData: ReceiptData = {
      invoiceNo: result.invoice_no,
      customerName: customerSnapshot.name,
      cashierName: profile.name,
      dateIso: new Date().toISOString(),
      items: cartSnapshot.map((item) => ({
        name: item.name,
        priceSold: item.priceSold,
        qty: item.qty,
        discount: item.discount,
        subtotal: lineSubtotal(item),
      })),
      subtotal: result.subtotal,
      discountTotal: result.discount_total,
      total: result.total,
      paid: result.paid,
      change: result.change_amount,
    };
    setReceipt(receiptData);
    setModal("none");
    resetCart();
    setNotice({
      kind: "ok",
      text: `Transaksi ${result.invoice_no} selesai. Kembalian ${formatRupiah(result.change_amount)}.`,
    });
    setPrintError(null);
    if (printer.mode === "usb") {
      // Cetak gagal tidak membatalkan transaksi; tawarkan fallback browser.
      void printer.printUsb(settings, receiptData).then((err) => {
        if (err) setPrintError(err);
      });
      focusSearch();
    } else {
      // Beri waktu struk ter-render sebelum print.
      setTimeout(() => {
        focusSearch();
        window.print();
      }, 80);
    }
  }

  function focusRowInput(refs: (HTMLInputElement | null)[]) {
    if (sel < 0) return;
    const input = refs[sel];
    input?.focus();
    input?.select();
  }

  // Shortcut global. Handler terbaru disimpan di ref agar listener cukup sekali.
  const handlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const handleGlobalKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const inInput = Boolean(
      target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable),
    );

    if (modal !== "none") {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!payingRef.current) closeModal();
      } else if (modal === "pay" && e.key === "Enter") {
        // Enter pada tombol biarkan perilaku bawaan (pilih metode/nominal/bayar).
        if (target?.tagName !== "BUTTON") {
          e.preventDefault();
          void doCheckout();
        }
      } else if (["F2", "F3", "F4", "F5"].includes(e.key)) {
        e.preventDefault();
      }
      return;
    }

    switch (e.key) {
      case "F2":
        e.preventDefault();
        focusSearch();
        break;
      case "F3":
        e.preventDefault();
        focusRowInput(discountRefs.current);
        break;
      case "F4":
        e.preventDefault();
        void openPending();
        break;
      case "F5":
        e.preventDefault();
        openCustomer();
        break;
      case "End":
        e.preventDefault();
        openPay();
        break;
      case "Delete":
        if (!inInput && sel >= 0) {
          e.preventDefault();
          deleteItem(sel);
        }
        break;
      case "*":
        if (!inInput) {
          e.preventDefault();
          focusRowInput(qtyRefs.current);
        }
        break;
      case "ArrowDown":
        if (!inInput && items.length > 0) {
          e.preventDefault();
          setSelected(Math.min(sel + 1, items.length - 1));
        }
        break;
      case "ArrowUp":
        if (!inInput && items.length > 0) {
          e.preventDefault();
          setSelected(Math.max(sel - 1, 0));
        }
        break;
      default:
        break;
    }
  };

  useEffect(() => {
    handlerRef.current = handleGlobalKey;
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => handlerRef.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.length > 0) {
        setDropdownOpen(true);
        setHighlight(Math.min(highlight + 1, results.length - 1));
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight(Math.max(highlight - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const product = results[highlight] ?? results[0];
      if (dropdownOpen && product) addProduct(product);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setDropdownOpen(false);
    }
  }

  function onCustomerKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCustHighlight(Math.min(custHighlight + 1, custResults.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCustHighlight(Math.max(custHighlight - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = custResults[custHighlight] ?? custResults[0];
      if (chosen) chooseCustomer(chosen);
    }
  }

  function moneyValue(value: number): string {
    return value === 0 ? "" : formatAngka(value);
  }

  const rowInputStyle: React.CSSProperties = {
    textAlign: "right",
    padding: "0.3rem 0.45rem",
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-xl font-extrabold tracking-tight">Kasir</h1>
        {pendingId && (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-warn">
            Melanjutkan transaksi pending
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={focusSearch}>
            Cari <span className="kbd">F2</span>
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => focusRowInput(discountRefs.current)}
          >
            Diskon <span className="kbd">F3</span>
          </button>
          <button
            type="button"
            className="btn"
            disabled={savingPending}
            onClick={() => void openPending()}
          >
            {savingPending ? "Menyimpan..." : "Pending"}{" "}
            <span className="kbd">F4</span>
          </button>
          <button type="button" className="btn" onClick={openCustomer}>
            Pelanggan <span className="kbd">F5</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={openPay}>
            Bayar <span className="kbd">End</span>
          </button>
        </div>
      </div>

      <div className="flex justify-end">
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

      {notice && (
        <div
          role="status"
          className={
            notice.kind === "ok"
              ? "rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-sm font-medium text-accent-dark"
              : "rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-medium text-danger"
          }
        >
          {notice.text}
        </div>
      )}

      {printError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-medium text-danger"
        >
          <span>{printError}</span>
          {receipt && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                window.print();
                setPrintError(null);
              }}
            >
              Cetak via Browser
            </button>
          )}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
        {/* Kiri: pencarian + keranjang */}
        <section className="card p-3">
          <div className="relative">
            <input
              ref={searchRef}
              className="input"
              style={{ fontSize: "1rem", padding: "0.6rem 0.75rem" }}
              placeholder="Cari produk... (F2)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKeyDown}
              onFocus={() => {
                if (results.length > 0) setDropdownOpen(true);
              }}
              onBlur={() => setTimeout(() => setDropdownOpen(false), 120)}
              autoComplete="off"
            />
            {dropdownOpen && (
              <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-md border border-line bg-panel shadow-lg">
                {searching && results.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-ink-soft">Mencari...</p>
                ) : results.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-ink-soft">
                    Produk tidak ditemukan.
                  </p>
                ) : (
                  results.map((product, i) => (
                    <button
                      key={product.id}
                      type="button"
                      className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm ${
                        i === highlight ? "bg-accent/10" : "hover:bg-paper"
                      }`}
                      onMouseEnter={() => setHighlight(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        addProduct(product);
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">
                          {product.name}
                        </span>
                        <span className="block text-xs text-ink-soft">
                          {[
                            product.categories?.name,
                            product.merk,
                            `Stok ${formatAngka(product.stock_good)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className="font-bold">
                        {formatRupiah(product.price)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="mt-2 overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: 36 }}>No</th>
                  <th>Nama</th>
                  <th className="num" style={{ width: 110 }}>
                    Harga master
                  </th>
                  <th className="num" style={{ width: 130 }}>
                    Harga jual
                  </th>
                  <th className="num" style={{ width: 84 }}>
                    Qty
                  </th>
                  <th className="num" style={{ width: 120 }}>
                    Diskon
                  </th>
                  <th className="num" style={{ width: 120 }}>
                    Subtotal
                  </th>
                  <th style={{ width: 64 }} />
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-8 text-center text-ink-soft"
                      style={{ textAlign: "center" }}
                    >
                      Keranjang kosong. Tekan <span className="kbd">F2</span>{" "}
                      lalu ketik nama produk, Enter untuk menambahkan.
                    </td>
                  </tr>
                ) : (
                  items.map((item, i) => {
                    const nego = item.priceSold !== item.priceMaster;
                    const overStock = item.qty > item.stockGood;
                    return (
                      <tr
                        key={`${item.productId}-${i}`}
                        ref={(el) => {
                          rowRefs.current[i] = el;
                        }}
                        onClick={() => setSelected(i)}
                        className={
                          i === sel ? "bg-accent/10" : "hover:bg-paper"
                        }
                        style={
                          i === sel
                            ? { boxShadow: "inset 3px 0 0 var(--color-accent)" }
                            : undefined
                        }
                      >
                        <td>{i + 1}</td>
                        <td>
                          <span className="font-semibold">{item.name}</span>
                          <span
                            className={`block text-xs ${
                              overStock
                                ? "font-bold text-amber-warn"
                                : "text-ink-soft"
                            }`}
                          >
                            Stok {formatAngka(item.stockGood)}
                            {overStock ? " — qty melebihi stok" : ""}
                          </span>
                        </td>
                        <td className="num text-ink-soft">
                          {formatAngka(item.priceMaster)}
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{
                              ...rowInputStyle,
                              width: 118,
                              ...(nego
                                ? {
                                    borderColor: "var(--color-amber-warn)",
                                    background: "#fffbeb",
                                    fontWeight: 700,
                                  }
                                : {}),
                            }}
                            inputMode="numeric"
                            placeholder="0"
                            title={
                              nego
                                ? `Harga nego, master ${formatRupiah(item.priceMaster)}`
                                : undefined
                            }
                            value={moneyValue(item.priceSold)}
                            onFocus={(e) => {
                              setSelected(i);
                              e.target.select();
                            }}
                            onChange={(e) =>
                              updateItem(i, {
                                priceSold: parseRupiahInput(e.target.value),
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === "Escape") {
                                e.preventDefault();
                                focusSearch();
                              }
                            }}
                          />
                          {nego && (
                            <span className="block text-right text-xs font-bold text-amber-warn">
                              nego
                            </span>
                          )}
                        </td>
                        <td>
                          <input
                            ref={(el) => {
                              qtyRefs.current[i] = el;
                            }}
                            className="input"
                            style={{ ...rowInputStyle, width: 72 }}
                            inputMode="numeric"
                            placeholder="0"
                            value={moneyValue(item.qty)}
                            onFocus={(e) => {
                              setSelected(i);
                              e.target.select();
                            }}
                            onChange={(e) =>
                              updateItem(i, {
                                qty: parseRupiahInput(e.target.value),
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === "Escape") {
                                e.preventDefault();
                                focusSearch();
                              }
                            }}
                          />
                        </td>
                        <td>
                          <input
                            ref={(el) => {
                              discountRefs.current[i] = el;
                            }}
                            className="input"
                            style={{ ...rowInputStyle, width: 108 }}
                            inputMode="numeric"
                            placeholder="0"
                            value={moneyValue(item.discount)}
                            onFocus={(e) => {
                              setSelected(i);
                              e.target.select();
                            }}
                            onChange={(e) =>
                              updateItem(i, {
                                discount: parseRupiahInput(e.target.value),
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === "Escape") {
                                e.preventDefault();
                                focusSearch();
                              }
                            }}
                          />
                        </td>
                        <td className="num font-bold">
                          {formatAngka(lineSubtotal(item))}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="text-sm font-semibold text-danger hover:underline"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteItem(i);
                              focusSearch();
                            }}
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Kanan: ringkasan + shortcut */}
        <aside className="space-y-4">
          <section className="card space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold tracking-wide text-ink-soft uppercase">
                  Pelanggan
                </p>
                <p className="text-base font-extrabold">{customer.name}</p>
              </div>
              <button type="button" className="btn" onClick={openCustomer}>
                Ganti <span className="kbd">F5</span>
              </button>
            </div>

            <div className="space-y-1.5 border-t border-line pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-soft">Subtotal</span>
                <span className="font-semibold">{formatRupiah(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="diskon-total" className="text-ink-soft">
                  Diskon total
                </label>
                <input
                  id="diskon-total"
                  className="input"
                  style={{ width: 130, textAlign: "right" }}
                  inputMode="numeric"
                  placeholder="0"
                  value={moneyValue(discountTotal)}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setDiscountTotal(parseRupiahInput(e.target.value))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") {
                      e.preventDefault();
                      focusSearch();
                    }
                  }}
                />
              </div>
              <div className="flex justify-between">
                <span className="text-ink-soft">Tot qty</span>
                <span className="font-semibold">{formatAngka(totQty)}</span>
              </div>
            </div>

            <div className="border-t border-line pt-3">
              <p className="text-xs font-bold tracking-wide text-ink-soft uppercase">
                Total
              </p>
              <p className="text-4xl font-extrabold tracking-tight text-pine">
                {formatRupiah(total)}
              </p>
            </div>

            {items.length > 0 && validationError && (
              <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-medium text-danger">
                {validationError}
              </p>
            )}

            <button
              type="button"
              className="btn btn-primary w-full"
              style={{ padding: "0.75rem 1rem", fontSize: "1rem" }}
              onClick={openPay}
            >
              Bayar <span className="kbd">End</span>
            </button>
          </section>

          <section className="card p-4">
            <h2 className="mb-2 text-xs font-bold tracking-wide text-ink-soft uppercase">
              Shortcut keyboard
            </h2>
            <ul className="space-y-1.5 text-sm">
              {SHORTCUTS.map((s) => (
                <li key={s.key} className="flex items-center gap-2">
                  <span className="kbd" style={{ minWidth: 34, textAlign: "center" }}>
                    {s.key}
                  </span>
                  <span className="text-ink-soft">{s.label}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      {/* Modal bayar */}
      {modal === "pay" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !paying) closeModal();
          }}
        >
          <div className="card w-full max-w-md space-y-4 p-5">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-extrabold">Pembayaran</h2>
                <p className="text-sm text-ink-soft">
                  {customer.name} · {formatAngka(totQty)} item
                </p>
              </div>
              <p className="text-2xl font-extrabold text-pine">
                {formatRupiah(total)}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {METHOD_LABELS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={method === m.value ? "btn btn-primary" : "btn"}
                  onClick={() => {
                    setMethod(m.value);
                    if (m.value !== "tunai") {
                      setPaid(total);
                      setTimeout(() => bayarRef.current?.focus(), 0);
                    } else {
                      setTimeout(() => paidRef.current?.focus(), 0);
                    }
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div>
              <label
                htmlFor="uang-diterima"
                className="mb-1 block text-sm font-semibold"
              >
                Uang diterima
              </label>
              <input
                ref={paidRef}
                id="uang-diterima"
                className="input"
                style={{
                  fontSize: "1.25rem",
                  fontWeight: 700,
                  textAlign: "right",
                  padding: "0.6rem 0.75rem",
                }}
                inputMode="numeric"
                placeholder="0"
                autoFocus
                disabled={method !== "tunai"}
                value={moneyValue(paid)}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setPaid(parseRupiahInput(e.target.value))}
              />
              {method === "tunai" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {quickCashAmounts(total).map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      className="btn"
                      onClick={() => {
                        setPaid(amount);
                        paidRef.current?.focus();
                      }}
                    >
                      {amount === total
                        ? `Pas ${formatAngka(amount)}`
                        : formatAngka(amount)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-end justify-between border-t border-line pt-3">
              <span className="text-sm font-semibold text-ink-soft">
                {change < 0 ? "Kurang" : "Kembalian"}
              </span>
              <span
                className={`text-3xl font-extrabold tracking-tight ${
                  change < 0 ? "text-danger" : "text-accent-dark"
                }`}
              >
                {formatRupiah(Math.abs(change))}
              </span>
            </div>

            {payError && (
              <p
                role="alert"
                className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger"
              >
                {payError}
              </p>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                className="btn flex-1"
                disabled={paying}
                onClick={closeModal}
              >
                Batal <span className="kbd">Esc</span>
              </button>
              <button
                ref={bayarRef}
                type="button"
                className="btn btn-primary flex-1"
                style={{ padding: "0.7rem 1rem", fontSize: "1rem" }}
                disabled={paying || !isPaidEnough(paid, total)}
                onClick={() => void doCheckout()}
              >
                {paying ? "Memproses..." : "Bayar"} <span className="kbd">Enter</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal pelanggan */}
      {modal === "customer" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="card w-full max-w-md space-y-3 p-5">
            <h2 className="text-lg font-extrabold">Pilih pelanggan</h2>
            <input
              className="input"
              placeholder="Cari nama pelanggan..."
              autoFocus
              value={custQuery}
              onChange={(e) => setCustQuery(e.target.value)}
              onKeyDown={onCustomerKeyDown}
              autoComplete="off"
            />
            <div className="max-h-80 overflow-y-auto rounded-md border border-line">
              {custLoading && custResults.length === 0 ? (
                <p className="px-3 py-2 text-sm text-ink-soft">Memuat...</p>
              ) : custResults.length === 0 ? (
                <p className="px-3 py-2 text-sm text-ink-soft">
                  Pelanggan tidak ditemukan.
                </p>
              ) : (
                custResults.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`block w-full px-3 py-2 text-left text-sm ${
                      i === custHighlight ? "bg-accent/10" : "hover:bg-paper"
                    }`}
                    onMouseEnter={() => setCustHighlight(i)}
                    onClick={() => chooseCustomer(c)}
                  >
                    <span className="block font-semibold">{c.name}</span>
                    {(c.phone || c.address) && (
                      <span className="block text-xs text-ink-soft">
                        {[c.phone, c.address].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
            <p className="text-xs text-ink-soft">
              Panah atas/bawah untuk memilih, Enter untuk konfirmasi, Esc untuk
              batal.
            </p>
          </div>
        </div>
      )}

      {/* Panel pending */}
      {modal === "pending" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="card w-full max-w-2xl space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">Transaksi pending</h2>
              <button type="button" className="btn" onClick={closeModal}>
                Tutup <span className="kbd">Esc</span>
              </button>
            </div>

            {pendingError && (
              <p
                role="alert"
                className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger"
              >
                {pendingError}
              </p>
            )}

            <div className="max-h-[60vh] overflow-y-auto">
              {pendingLoading ? (
                <p className="py-6 text-center text-sm text-ink-soft">
                  Memuat daftar pending...
                </p>
              ) : pendingList.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-soft">
                  Tidak ada transaksi pending.
                </p>
              ) : (
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Waktu</th>
                      <th>Pelanggan</th>
                      <th>Kasir</th>
                      <th className="num">Item</th>
                      <th className="num">Total</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {pendingList.map((tx) => {
                      const qty = (tx.transaction_items ?? []).reduce(
                        (sum, item) => sum + item.qty,
                        0,
                      );
                      const busy = pendingBusyId === tx.id;
                      return (
                        <tr key={tx.id}>
                          <td className="whitespace-nowrap">
                            {formatTanggalJam(tx.created_at)}
                          </td>
                          <td className="font-semibold">
                            {tx.customers?.name ?? "UMUM"}
                          </td>
                          <td>{tx.profiles?.name ?? "-"}</td>
                          <td className="num">{formatAngka(qty)}</td>
                          <td className="num font-bold">
                            {formatRupiah(tx.total)}
                          </td>
                          <td>
                            {confirmDeleteId === tx.id ? (
                              <span className="flex items-center justify-end gap-2 whitespace-nowrap">
                                <span className="text-sm font-semibold text-danger">
                                  Yakin hapus?
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-danger"
                                  disabled={busy}
                                  onClick={() => void deletePending(tx)}
                                >
                                  Ya, hapus
                                </button>
                                <button
                                  type="button"
                                  className="btn"
                                  disabled={busy}
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Batal
                                </button>
                              </span>
                            ) : (
                              <span className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={busy}
                                  onClick={() => void resumePending(tx)}
                                >
                                  {busy ? "Memuat..." : "Lanjutkan"}
                                </button>
                                <button
                                  type="button"
                                  className="btn"
                                  disabled={busy}
                                  onClick={() => setConfirmDeleteId(tx.id)}
                                >
                                  Hapus
                                </button>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {receipt && <Receipt settings={settings} data={receipt} />}
    </div>
  );
}
