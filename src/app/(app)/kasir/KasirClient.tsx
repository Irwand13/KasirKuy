"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import CustomerBadge from "@/components/CustomerBadge";
import KeranjangKosong from "@/components/KeranjangKosong";
import Ikon from "@/components/Ikon";
import KonfirmasiDialog from "@/components/KonfirmasiDialog";
import PrintModeToggle, { usePrintMode } from "@/components/PrintModeToggle";
import Spinner from "@/components/Spinner";
import Receipt, { type ReceiptData } from "@/components/Receipt";
import BarNotaTerakhir, {
  type StatusCetakOtomatis,
} from "@/components/BarNotaTerakhir";
import { pantauTitipan, titipCetakDiToko } from "@/lib/antrean-cetak";
import {
  bacaPerangkatToko,
  perluCetakOtomatis,
  titipKeAntreanToko,
} from "@/lib/cetak-struk";
import {
  cekQtyStok,
  cartQty,
  cartSubtotal,
  cartTotal,
  changeAmount,
  isPaidEnough,
  lineSubtotal,
  toRpcItems,
  validateCart,
  stokTersediaItem,
  type CartItem,
} from "@/lib/cart";
import {
  formatAngka,
  formatRupiah,
  formatTanggalJam,
  parseRupiahInput,
} from "@/lib/format";
import { pesanError } from "@/lib/errors";
import {
  bacaCacheKatalog,
  cariPelangganKatalog,
  cariProdukKatalog,
  INTERVAL_SEGARKAN_MS,
  segarkanKatalog,
  simpanCacheKatalog,
  type Katalog,
  type KatalogPelanggan,
  type KatalogProduk,
} from "@/lib/katalog-cache";
import {
  pesanGagalSimpanPelanggan,
  rapikanNamaPelanggan,
  validasiPelangganBaru,
} from "@/lib/pelanggan-baru";
import { createClient } from "@/lib/supabase/client";
import { stokTersedia } from "@/lib/stok-pending";
import type {
  CustomerType,
  PaymentMethod,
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

// Hanya untuk jalur cadangan saat cache katalog belum tersedia
// (mis. kunjungan pertama dan penyegaran gagal).
const PRODUCT_COLUMNS =
  "id, name, merk, price, stock_good, retail_product_id, categories(name)";

interface BarisProdukServer {
  id: string;
  name: string;
  merk: string | null;
  price: number;
  stock_good: number;
  retail_product_id: string | null;
  categories: { name: string } | null;
}

function keKatalogProduk(
  row: BarisProdukServer,
  _i?: number,
  semua?: BarisProdukServer[],
): KatalogProduk {
  return {
    id: row.id,
    name: row.name,
    merk: row.merk,
    category: row.categories?.name ?? null,
    price: Number(row.price) || 0,
    stock_good: Number(row.stock_good) || 0,
    stock_held: 0,
    eceran: (semua ?? []).some((x) => x.retail_product_id === row.id),
  };
}

const METHOD_LABELS: { value: PaymentMethod; label: string }[] = [
  { value: "tunai", label: "Tunai" },
  { value: "transfer", label: "Transfer" },
  { value: "edc", label: "EDC" },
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
  // Pesan batas stok per produk, tampil di baris keranjang (dan panel
  // Daftar) tepat saat qty ditolak karena melebihi stok.
  const [pesanStok, setPesanStok] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState(0);
  const [discountTotal, setDiscountTotal] = useState(0);
  const [customer, setCustomer] = useState<{
    id: string | null;
    name: string;
    type: CustomerType;
  }>({ id: null, name: "UMUM", type: "umum" });
  const [umum, setUmum] = useState<{
    id: string | null;
    name: string;
    type: CustomerType;
  }>({ id: null, name: "UMUM", type: "umum" });
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Jatah tahanan pending yang sedang dilanjutkan, per produk: qty
  // pending itu sendiri tidak dihitung melawan keranjang ini.
  const [jatahSendiri, setJatahSendiri] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const printer = usePrintMode();
  const [printError, setPrintError] = useState<string | null>(null);
  const [mencetakManual, setMencetakManual] = useState(false);
  // Status cetak otomatis nota terakhir (khusus laptop/desktop) dan
  // penanda invoice yang sudah dicetak otomatis supaya tidak dobel.
  const [statusOtomatis, setStatusOtomatis] = useState<{
    invoiceNo: string;
    keadaan: StatusCetakOtomatis;
  } | null>(null);
  const invoiceOtomatisRef = useRef<string | null>(null);
  const [modal, setModal] = useState<ModalKind>("none");

  // Cache katalog lokal: pencarian produk/pelanggan berjalan dari sini.
  const [katalog, setKatalog] = useState<Katalog | null>(null);
  const [menyegarkan, setMenyegarkan] = useState(false);
  const menyegarkanRef = useRef(false);

  // Pesan sukses hilang sendiri sesudah 15 detik; pesan error tetap
  // tampil sampai kasir menanganinya.
  useEffect(() => {
    if (notice?.kind !== "ok") return;
    const timer = setTimeout(() => setNotice(null), 15_000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Pencarian produk
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<KatalogProduk[]>([]);
  const [highlight, setHighlight] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  // Panel daftar semua produk per kategori (jelajah tanpa mengetik).
  const [panelKatalog, setPanelKatalog] = useState(false);
  const [katalogQuery, setKatalogQuery] = useState("");
  const [katalogEceran, setKatalogEceran] = useState(false);

  // Modal bayar
  const [method, setMethod] = useState<PaymentMethod>("tunai");
  const [paid, setPaid] = useState(0);
  const [payError, setPayError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  // Modal pelanggan
  const [custQuery, setCustQuery] = useState("");
  const [custResults, setCustResults] = useState<KatalogPelanggan[]>([]);
  const [custHighlight, setCustHighlight] = useState(0);
  const [custLoading, setCustLoading] = useState(false);
  // Form tambah pelanggan langsung di pemilih, tanpa pindah tab.
  const [tambahCustOpen, setTambahCustOpen] = useState(false);
  const [custBaruNama, setCustBaruNama] = useState("");
  const [custBaruTipe, setCustBaruTipe] = useState<CustomerType>("umum");
  const [custBaruTelepon, setCustBaruTelepon] = useState("");
  const [custBaruError, setCustBaruError] = useState<string | null>(null);
  const [custBaruBusy, setCustBaruBusy] = useState(false);

  // Panel pending
  const [pendingList, setPendingList] = useState<Transaction[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [konfirmasiHapusPending, setKonfirmasiHapusPending] =
    useState<Transaction | null>(null);
  const [konfirmasiBayar, setKonfirmasiBayar] = useState(false);
  const [pendingBusyId, setPendingBusyId] = useState<string | null>(null);
  const [savingPending, setSavingPending] = useState(false);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const qtyRefs = useRef<(HTMLInputElement | null)[]>([]);
  const discountRefs = useRef<(HTMLInputElement | null)[]>([]);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const paidRef = useRef<HTMLInputElement | null>(null);
  const katalogSearchRef = useRef<HTMLInputElement | null>(null);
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

  const isReseller = customer.type === "reseller";
  const validationError = validateCart(items, discountTotal, customer.type);

  function focusSearch() {
    searchRef.current?.focus();
    searchRef.current?.select();
  }

  function focusSearchSoon() {
    setTimeout(() => focusSearch(), 0);
  }

  // Segarkan cache katalog dari server di latar belakang. Gagal tidak
  // masalah: cache lama tetap dipakai, kasir tidak macet.
  async function segarkan(manual = false) {
    if (menyegarkanRef.current) return;
    menyegarkanRef.current = true;
    setMenyegarkan(true);
    try {
      const segar = await segarkanKatalog(supabase);
      setKatalog(segar);
      const umumSegar = segar.customers.find((c) => c.name === "UMUM");
      if (umumSegar) {
        const found = {
          id: umumSegar.id,
          name: umumSegar.name,
          type: umumSegar.type,
        };
        setUmum(found);
        if (!customerTouchedRef.current) setCustomer(found);
      }
      if (manual) {
        setNotice({ kind: "ok", text: "Katalog produk dan pelanggan disegarkan." });
      }
    } catch (err) {
      if (manual) {
        setNotice({
          kind: "error",
          text: `Menyegarkan katalog gagal: ${pesanError(err)} Data cache lama tetap dipakai.`,
        });
      }
    } finally {
      menyegarkanRef.current = false;
      setMenyegarkan(false);
    }
  }

  // Muat cache lokal seketika, lalu segarkan dari server; ulangi
  // berkala selama halaman kasir terbuka.
  useEffect(() => {
    focusSearch();
    const cache = bacaCacheKatalog();
    if (cache) {
      setKatalog(cache);
      const umumCache = cache.customers.find((c) => c.name === "UMUM");
      if (umumCache) {
        const found = {
          id: umumCache.id,
          name: umumCache.name,
          type: umumCache.type,
        };
        setUmum(found);
        if (!customerTouchedRef.current) setCustomer(found);
      }
    }
    void segarkan();
    const timer = setInterval(() => void segarkan(), INTERVAL_SEGARKAN_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  // Pencarian produk: lokal dari cache bila tersedia (instan), query
  // server hanya sebagai cadangan saat cache belum ada.
  useEffect(() => {
    const q = query.trim();
    if (q === "") {
      setResults([]);
      setDropdownOpen(false);
      setSearching(false);
      return;
    }
    if (katalog) {
      setResults(cariProdukKatalog(katalog.products, q));
      setHighlight(0);
      setDropdownOpen(true);
      setSearching(false);
      return;
    }
    setSearching(true);
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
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
          setNotice({
            kind: "error",
            text: `Pencarian gagal: ${pesanError(error)}`,
          });
          return;
        }
        setResults(
          ((data ?? []) as unknown as BarisProdukServer[]).map(
            keKatalogProduk,
          ),
        );
        setHighlight(0);
        setDropdownOpen(true);
      } catch (err) {
        if (cancelled) return;
        setSearching(false);
        setResults([]);
        setNotice({ kind: "error", text: `Pencarian gagal: ${pesanError(err)}` });
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, katalog, supabase]);

  // Daftar pelanggan di modal: lokal dari cache, cadangan query server.
  useEffect(() => {
    if (modal !== "customer") return;
    if (katalog) {
      setCustResults(cariPelangganKatalog(katalog.customers, custQuery));
      setCustHighlight(0);
      setCustLoading(false);
      return;
    }
    let cancelled = false;
    setCustLoading(true);
    const timer = setTimeout(async () => {
      try {
        let request = supabase
          .from("customers")
          .select("id, name, phone, address, type")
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
            text: `Memuat pelanggan gagal: ${pesanError(error)}`,
          });
          return;
        }
        setCustResults(
          ((data ?? []) as unknown as KatalogPelanggan[]).map((c) => ({
            ...c,
            type: c.type === "reseller" ? "reseller" : "umum",
          })),
        );
        setCustHighlight(0);
      } catch (err) {
        if (cancelled) return;
        setCustLoading(false);
        setCustResults([]);
        setNotice({
          kind: "error",
          text: `Memuat pelanggan gagal: ${pesanError(err)}`,
        });
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [modal, custQuery, katalog, supabase]);

  // Baris terpilih selalu terlihat.
  useEffect(() => {
    if (sel >= 0) rowRefs.current[sel]?.scrollIntoView({ block: "nearest" });
  }, [sel, items.length]);

  // Sorotan dropdown pencarian/pelanggan mengikuti panah keyboard:
  // baris tersorot digeser masuk area terlihat daftar.
  useEffect(() => {
    if (dropdownOpen)
      document
        .getElementById(`hasil-produk-${highlight}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [highlight, dropdownOpen]);
  useEffect(() => {
    if (modal === "customer")
      document
        .getElementById(`hasil-pelanggan-${custHighlight}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [custHighlight, modal]);

  // Panel daftar: fokus ke saringan hanya di layar lebar; di HP fokus
  // otomatis memunculkan keyboard yang menutupi daftar produk.
  useEffect(() => {
    if (panelKatalog && window.matchMedia("(min-width: 768px)").matches)
      katalogSearchRef.current?.focus();
  }, [panelKatalog]);

  function catatPesanStok(productId: string, pesan: string | null) {
    setPesanStok((sebelumnya) => {
      if (!pesan) {
        if (!(productId in sebelumnya)) return sebelumnya;
        const berikut = { ...sebelumnya };
        delete berikut[productId];
        return berikut;
      }
      if (sebelumnya[productId] === pesan) return sebelumnya;
      return { ...sebelumnya, [productId]: pesan };
    });
  }

  // Tambah barang dijaga stok bagus katalog saat itu juga: qty yang
  // melebihi stok langsung ditolak (qty tidak berubah), warning
  // menyebut stok sisa berapa di baris keranjang/panel.
  function addProduct(
    product: KatalogProduk,
    opsi?: { dariPanel?: boolean },
  ) {
    const existingIndex = items.findIndex(
      (item) => item.productId === product.id,
    );
    const qtySekarang =
      existingIndex >= 0 ? items[existingIndex].qty : 0;
    const tertahanLain = Math.max(
      0,
      product.stock_held - (jatahSendiri[product.id] ?? 0),
    );
    const hasil = cekQtyStok(
      product.name,
      qtySekarang + 1,
      stokTersedia(product.stock_good, tertahanLain),
      qtySekarang,
      tertahanLain,
    );
    if (hasil.qty === 0) {
      // Belum ada baris keranjang untuk ditempeli pesan.
      catatPesanStok(product.id, hasil.pesan);
      setNotice({ kind: "error", text: hasil.pesan ?? "Stok habis." });
      return;
    }
    catatPesanStok(product.id, hasil.pesan);
    setItems((sebelumnya) => {
      const idx = sebelumnya.findIndex(
        (item) => item.productId === product.id,
      );
      if (idx >= 0) {
        return sebelumnya.map((item, i) =>
          i === idx
            ? {
                ...item,
                qty: hasil.qty,
                priceMaster: product.price,
                priceSold: product.price,
                stockGood: product.stock_good,
                tertahanPending: tertahanLain,
              }
            : item,
        );
      }
      return [
        ...sebelumnya,
        {
          productId: product.id,
          name: product.name,
          priceMaster: product.price,
          priceSold: product.price,
          qty: hasil.qty,
          discountPerUnit: 0,
          stockGood: product.stock_good,
          tertahanPending: tertahanLain,
        },
      ];
    });
    setSelected(existingIndex >= 0 ? existingIndex : items.length);
    if (opsi?.dariPanel) return; // panel tetap terbuka untuk pilih banyak
    setQuery("");
    setResults([]);
    setDropdownOpen(false);
    focusSearch();
  }

  // Ubah qty lewat tombol +/− atau input: qty melebihi stok bagus
  // katalog terbaru langsung ditolak, qty lama dipertahankan dan
  // warning sisa stok tampil di baris itu juga.
  function ubahQty(index: number, qtyDiminta: number) {
    const item = items[index];
    if (!item) return;
    const produkKatalog = katalog?.products.find(
      (p) => p.id === item.productId,
    );
    const stokFisik = produkKatalog?.stock_good ?? item.stockGood;
    const tertahanLain = produkKatalog
      ? Math.max(
          0,
          produkKatalog.stock_held - (jatahSendiri[item.productId] ?? 0),
        )
      : (item.tertahanPending ?? 0);
    const hasil = cekQtyStok(
      item.name,
      qtyDiminta,
      stokTersedia(stokFisik, tertahanLain),
      item.qty,
      tertahanLain,
    );
    catatPesanStok(item.productId, hasil.pesan);
    updateItem(index, {
      qty: hasil.qty,
      stockGood: stokFisik,
      tertahanPending: tertahanLain,
    });
  }

  // Daftar panel: semua produk katalog dikelompokkan per kategori
  // (abjad Indonesia, Tanpa kategori paling bawah), tersaring kata
  // pencarian di dalam panel bila diisi.
  const grupKatalog = useMemo(() => {
    const q = katalogQuery.trim().toLowerCase();
    const cocok = (katalog?.products ?? []).filter(
      (prod) =>
        (!katalogEceran || prod.eceran) &&
        (!q ||
        prod.name.toLowerCase().includes(q) ||
        (prod.merk ?? "").toLowerCase().includes(q) ||
        (prod.category ?? "").toLowerCase().includes(q)),
    );
    const grup = new Map<string, KatalogProduk[]>();
    for (const prod of cocok) {
      const kunci = prod.category ?? "Tanpa kategori";
      const isi = grup.get(kunci);
      if (isi) isi.push(prod);
      else grup.set(kunci, [prod]);
    }
    return [...grup.entries()]
      .sort(([a], [b]) => {
        if (a === "Tanpa kategori") return 1;
        if (b === "Tanpa kategori") return -1;
        return a.localeCompare(b, "id", { sensitivity: "base" });
      })
      .map(([kategori, produk]) => ({
        kategori,
        produk: [...produk].sort((a, b) =>
          a.name.localeCompare(b.name, "id", { sensitivity: "base" }),
        ),
      }));
  }, [katalog, katalogQuery, katalogEceran]);

  const qtyDiKeranjang = useMemo(() => {
    const peta = new Map<string, number>();
    for (const item of items) {
      peta.set(item.productId, (peta.get(item.productId) ?? 0) + item.qty);
    }
    return peta;
  }, [items]);

  function updateItem(index: number, patch: Partial<CartItem>) {
    setItems(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function deleteItem(index: number) {
    const terhapus = items[index];
    if (terhapus) catatPesanStok(terhapus.productId, null);
    const next = items.filter((_, i) => i !== index);
    setItems(next);
    setSelected(Math.max(0, Math.min(index, next.length - 1)));
  }

  function resetCart() {
    setItems([]);
    setPesanStok({});
    setSelected(0);
    setDiscountTotal(0);
    setPendingId(null);
    setJatahSendiri({});
    customerTouchedRef.current = false;
    setCustomer(umum);
    setQuery("");
    setResults([]);
    setDropdownOpen(false);
  }

  function closeModal() {
    setModal("none");
    setKonfirmasiBayar(false);
    setKonfirmasiHapusPending(null);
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
    // Uang diterima langsung terisi harga pas; kasir tetap bisa
    // mengeditnya manual bila pembeli membayar lebih.
    setPaid(total);
    setPayError(null);
    setModal("pay");
  }

  function openCustomer() {
    setCustQuery("");
    setCustHighlight(0);
    setTambahCustOpen(false);
    setCustBaruError(null);
    setModal("customer");
  }

  function bukaTambahCustomer() {
    // Nama yang sudah diketik di pencarian jadi isian awal form.
    setCustBaruNama(custQuery.trim());
    setCustBaruTipe("umum");
    setCustBaruTelepon("");
    setCustBaruError(null);
    setTambahCustOpen(true);
  }

  async function simpanCustomerBaru(e: React.FormEvent) {
    e.preventDefault();
    if (custBaruBusy) return;
    const dikenal = katalog?.customers ?? custResults;
    const masalah = validasiPelangganBaru(
      { nama: custBaruNama, tipe: custBaruTipe, telepon: custBaruTelepon },
      dikenal,
    );
    if (masalah) {
      setCustBaruError(masalah);
      return;
    }
    setCustBaruBusy(true);
    setCustBaruError(null);
    try {
      const { data, error } = await supabase
        .from("customers")
        .insert({
          name: rapikanNamaPelanggan(custBaruNama),
          phone: custBaruTelepon.trim() || null,
          address: null,
          type: custBaruTipe,
        })
        .select("id, name, type, phone, address")
        .single();
      if (error) {
        setCustBaruError(pesanGagalSimpanPelanggan(error));
        return;
      }
      const baru: KatalogPelanggan = {
        id: data.id,
        name: data.name,
        type: data.type === "reseller" ? "reseller" : "umum",
        phone: data.phone,
        address: data.address,
      };
      // Masukkan ke cache katalog supaya pencarian berikutnya langsung
      // menemukannya tanpa menunggu penyegaran berkala.
      if (katalog) {
        const segar: Katalog = {
          ...katalog,
          customers: [...katalog.customers, baru].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        };
        setKatalog(segar);
        simpanCacheKatalog(segar);
      }
      setTambahCustOpen(false);
      chooseCustomer(baru);
      setNotice({
        kind: "ok",
        text: `Pelanggan "${baru.name}" ditambahkan dan langsung dipilih.`,
      });
    } catch (err) {
      setCustBaruError(`Menyimpan pelanggan gagal: ${pesanError(err)}`);
    } finally {
      setCustBaruBusy(false);
    }
  }

  function chooseCustomer(c: KatalogPelanggan) {
    customerTouchedRef.current = true;
    const type = c.type ?? "umum";
    setCustomer({ id: c.id, name: c.name, type });
    if (
      type !== "reseller" &&
      (discountTotal > 0 || items.some((item) => item.discountPerUnit > 0))
    ) {
      setItems(items.map((item) => ({ ...item, discountPerUnit: 0 })));
      setDiscountTotal(0);
      setNotice({
        kind: "error",
        text: "Diskon dihapus: diskon hanya berlaku untuk pelanggan reseller.",
      });
    }
    closeModal();
  }

  async function loadPendingList() {
    setPendingLoading(true);
    setPendingError(null);
    try {
    const { data, error } = await supabase
      .from("transactions")
      .select(
        "id, invoice_no, user_id, customer_id, status, subtotal, discount_total, total, paid, change_amount, payment_method, created_at, completed_at, customers(name, type), profiles:profiles!transactions_user_id_fkey(name), transaction_items(*)",
      )
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      setPendingList([]);
      setPendingError(`Memuat daftar pending gagal: ${pesanError(error)}`);
      return;
    }
    setPendingList((data ?? []) as unknown as Transaction[]);
    } catch (err) {
      setPendingList([]);
      setPendingError(`Memuat daftar pending gagal: ${pesanError(err)}`);
    } finally {
      setPendingLoading(false);
    }
  }

  // Simpan keranjang saat ini sebagai pending (bila ada isi), lalu buka daftar.
  async function openPending() {
    if (savingPending) return;
    if (items.length > 0) {
      if (validationError) {
        setNotice({ kind: "error", text: validationError });
        return;
      }
      setSavingPending(true);
      let saveError: string | null = null;
      try {
        const { error } = await supabase.rpc("save_pending", {
          p_customer_id: customer.id,
          p_items: toRpcItems(items),
          p_discount_total: discountTotal,
          p_pending_id: pendingId,
        });
        if (error) saveError = pesanError(error);
      } catch (err) {
        saveError = pesanError(err);
      } finally {
        setSavingPending(false);
      }
      if (saveError) {
        setNotice({
          kind: "error",
          text: `Gagal menyimpan pending: ${saveError}`,
        });
        return;
      }
      resetCart();
      setNotice({
        kind: "ok",
        text: "Keranjang disimpan sebagai transaksi pending.",
      });
      void segarkan();
    }
    setKonfirmasiHapusPending(null);
    setModal("pending");
    await loadPendingList();
  }

  async function resumePending(tx: Transaction) {
    const txItems = tx.transaction_items ?? [];
    setPendingBusyId(tx.id);
    setPendingError(null);
    // Harga Master & stok dari cache katalog; produk yang tidak ada di
    // cache (mis. baru ditambah) diambil dari server.
    const ids = [...new Set(txItems.map((item) => item.product_id))];
    const fresh = new Map<string, KatalogProduk>(
      (katalog?.products ?? [])
        .filter((p) => ids.includes(p.id))
        .map((p) => [p.id, p]),
    );
    const hilang = ids.filter((id) => !fresh.has(id));
    if (hilang.length > 0) {
      try {
        const res = await supabase
          .from("products")
          .select(PRODUCT_COLUMNS)
          .in("id", hilang);
        if (res.error) throw res.error;
        for (const row of (res.data ?? []) as unknown as BarisProdukServer[]) {
          fresh.set(row.id, keKatalogProduk(row));
        }
      } catch (err) {
        setPendingBusyId(null);
        setPendingError(`Memuat produk pending gagal: ${pesanError(err)}`);
        return;
      }
    }
    setPendingBusyId(null);
    const loaded: CartItem[] = txItems.map((item) => {
      const product = fresh.get(item.product_id);
      return {
        productId: item.product_id,
        name: product?.name ?? item.product_name,
        priceMaster: product?.price ?? item.price_master,
        priceSold: product?.price ?? item.price_master,
        qty: item.qty,
        // Tersimpan sebagai total diskon baris; keranjang memakai
        // diskon per pcs.
        discountPerUnit:
          item.qty > 0 ? Math.round(item.discount / item.qty) : 0,
        stockGood: product?.stock_good ?? 0,
        // Tahanan pending LAIN: total tertahan katalog dikurangi
        // qty pending ini sendiri (jatahnya).
        tertahanPending: Math.max(
          0,
          (product?.stock_held ?? 0) - item.qty,
        ),
      };
    });
    const custType = tx.customers?.type ?? "umum";
    const adaDiskon =
      tx.discount_total > 0 || loaded.some((item) => item.discountPerUnit > 0);
    const hapusDiskon = adaDiskon && custType !== "reseller";
    setItems(
      hapusDiskon
        ? loaded.map((item) => ({ ...item, discountPerUnit: 0 }))
        : loaded,
    );
    // Pending menahan stok: qty pending ini adalah jatahnya sendiri.
    // Bila stok fisik kini kurang dari jatah (mis. opname), tandai
    // barisnya sejak awal, bukan menunggu pembayaran.
    setJatahSendiri(
      Object.fromEntries(
        txItems.map((item) => [item.product_id, item.qty]),
      ),
    );
    setPesanStok(
      Object.fromEntries(
        loaded
          .filter((item) => item.qty > stokTersediaItem(item))
          .map((item) => [
            item.productId,
            stokTersediaItem(item) === 0
              ? `Stok ${item.name} habis — hapus baris ini atau tunggu stok masuk.`
              : `Stok ${item.name} tersedia ${stokTersediaItem(item)} — qty ${item.qty} melebihi stok, kurangi sampai ${stokTersediaItem(item)}.`,
          ]),
      ),
    );
    setSelected(0);
    setDiscountTotal(hapusDiskon ? 0 : tx.discount_total);
    setPendingId(tx.id);
    customerTouchedRef.current = true;
    setCustomer({
      id: tx.customer_id,
      name: tx.customers?.name ?? "UMUM",
      type: custType,
    });
    setNotice(
      hapusDiskon
        ? {
            kind: "error",
            text: "Transaksi pending dilanjutkan, tetapi diskonnya dihapus: diskon hanya berlaku untuk pelanggan reseller.",
          }
        : {
            kind: "ok",
            text: `Transaksi pending ${tx.customers?.name ?? "UMUM"} dilanjutkan.`,
          },
    );
    closeModal();
  }

  async function deletePending(tx: Transaction) {
    setPendingBusyId(tx.id);
    setPendingError(null);
    try {
      const { data, error } = await supabase
        .from("transactions")
        .delete()
        .eq("id", tx.id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) {
        setPendingError(
          "Pending tidak terhapus (mungkin milik kasir lain atau sudah berubah). Muat ulang daftar.",
        );
        return;
      }
      setPendingList(pendingList.filter((row) => row.id !== tx.id));
      void segarkan();
    } catch (err) {
      setPendingError(`Gagal menghapus pending: ${pesanError(err)}`);
    } finally {
      setPendingBusyId(null);
      setKonfirmasiHapusPending(null);
    }
  }

  // Bayar tidak langsung checkout: card konfirmasi dulu menyebut
  // pelanggan, item, total, metode, dan kembalian. Batal kembali ke
  // modal pembayaran dengan isian utuh.
  function mintaKonfirmasiBayar() {
    if (payingRef.current) return;
    if (items.length === 0 || validationError) {
      setPayError(validationError ?? "Keranjang kosong.");
      return;
    }
    if (!isPaidEnough(paid, total)) {
      setPayError(`Uang diterima kurang ${formatRupiah(total - paid)}.`);
      return;
    }
    setPayError(null);
    setKonfirmasiBayar(true);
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
    let data: unknown = null;
    try {
      const res = await supabase.rpc("checkout", {
        p_customer_id: customer.id,
        p_items: toRpcItems(items),
        p_discount_total: discountTotal,
        p_paid: paid,
        p_payment_method: method,
        p_pending_id: pendingId,
      });
      if (res.error) throw res.error;
      data = res.data;
    } catch (err) {
      // Keranjang tidak hilang, modal tetap terbuka. Catatan: bila jaringan
      // putus tepat sesudah server menyimpan, cek Riwayat sebelum bayar ulang
      // agar tidak terjadi transaksi ganda.
      setKonfirmasiBayar(false);
      setPayError(
        `${pesanError(err)} Bila ragu apakah transaksi sudah tersimpan, cek menu Riwayat dulu sebelum membayar ulang.`,
      );
      return;
    } finally {
      payingRef.current = false;
      setPaying(false);
    }
    if (!data) {
      setKonfirmasiBayar(false);
      setPayError(
        "Server tidak mengembalikan hasil transaksi. Cek menu Riwayat sebelum membayar ulang.",
      );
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
        priceSold: item.priceMaster,
        qty: item.qty,
        discount: item.discountPerUnit * item.qty,
        discountPerUnit: item.discountPerUnit,
        subtotal: lineSubtotal(item),
      })),
      subtotal: result.subtotal,
      discountTotal: result.discount_total,
      total: result.total,
      paid: result.paid,
      change: result.change_amount,
    };
    setReceipt(receiptData);
    setKonfirmasiBayar(false);
    setModal("none");
    // Stok tampilan cache langsung dikurangi supaya pencarian berikutnya
    // tidak menampilkan stok lama; penyegaran server menyusul di latar.
    setKatalog((prev) => {
      if (!prev) return prev;
      const kurang = new Map<string, number>();
      for (const item of cartSnapshot) {
        kurang.set(item.productId, (kurang.get(item.productId) ?? 0) + item.qty);
      }
      const next: Katalog = {
        ...prev,
        products: prev.products.map((p) =>
          kurang.has(p.id)
            ? { ...p, stock_good: Math.max(0, p.stock_good - kurang.get(p.id)!) }
            : p,
        ),
      };
      simpanCacheKatalog(next);
      return next;
    });
    void segarkan();
    resetCart();
    setNotice({
      kind: "ok",
      text: `Transaksi ${result.invoice_no} selesai. Kembalian ${formatRupiah(result.change_amount)}.`,
    });
    setPrintError(null);
    setStatusOtomatis(null);
    // Di laptop/desktop nota langsung tercetak otomatis sekali
    // (keputusan Irwand 2026-12-09). Dari HP tetap manual lewat
    // tombol Cetak di Toko, tidak ada cetak/antre otomatis.
    void cetakOtomatis(receiptData);
    focusSearch();
  }

  // Cetak otomatis sesudah checkout berhasil, khusus layar lebar.
  // Penanda invoice dipasang sebelum mencetak supaya panggilan
  // ganda tidak mencetak dua kali. Gagal cetak tidak membatalkan
  // transaksi; kasir bisa coba lagi lewat tombol Cetak Nota.
  async function cetakOtomatis(data: ReceiptData) {
    if (
      !perluCetakOtomatis(
        window.innerWidth,
        data.invoiceNo,
        invoiceOtomatisRef.current,
        bacaPerangkatToko(),
      )
    )
      return;
    invoiceOtomatisRef.current = data.invoiceNo;
    setStatusOtomatis({ invoiceNo: data.invoiceNo, keadaan: "mencetak" });
    try {
      const hasil = await printer.cetakStruk(settings, data);
      if (hasil.jalur === "browser") {
        // Beri waktu DOM struk tampil sebelum dialog cetak dibuka.
        setTimeout(() => window.print(), 200);
        setStatusOtomatis({
          invoiceNo: data.invoiceNo,
          keadaan: "tercetak",
        });
        return;
      }
      if (hasil.error) throw new Error(hasil.error);
      setStatusOtomatis({ invoiceNo: data.invoiceNo, keadaan: "tercetak" });
    } catch (err) {
      setStatusOtomatis({ invoiceNo: data.invoiceNo, keadaan: "gagal" });
      setPrintError(
        `Nota ${data.invoiceNo} gagal dicetak otomatis: ${pesanError(err)} Transaksi tetap tersimpan.`,
      );
    }
  }

  // Cetak nota transaksi terakhir dari tombol manual di bar nota
  // (cetak ulang di desktop, titip antrean dari HP). Dari HP struk
  // dititipkan ke antrean cetak toko; dari desktop dicetak langsung
  // sesuai mode cetak tersimpan.
  async function cetakManual() {
    if (!receipt || mencetakManual) return;
    if (
      statusOtomatis?.invoiceNo === receipt.invoiceNo &&
      statusOtomatis.keadaan === "mencetak"
    )
      return;
    const data = receipt;
    setMencetakManual(true);
    setPrintError(null);
    try {
      if (
        titipKeAntreanToko({
          lebarLayar: window.innerWidth,
          perangkatToko: bacaPerangkatToko(),
        })
      ) {
        const hasil = await titipCetakDiToko(settings, data);
        if (hasil.error || !hasil.jobId) {
          setPrintError(hasil.error);
          return;
        }
        setNotice({
          kind: "ok",
          text: `Struk ${data.invoiceNo} dititipkan, menunggu dicetak di toko…`,
        });
        void pantauTitipan(hasil.jobId, (status, err) => {
          if (status === "printed")
            setNotice({
              kind: "ok",
              text: `Struk ${data.invoiceNo} sudah tercetak di toko.`,
            });
          else if (status === "failed")
            setPrintError(
              `Struk ${data.invoiceNo} gagal dicetak di toko: ${err ?? "tidak diketahui"}`,
            );
          else if (status === "tidak-diketahui")
            setNotice({
              kind: "ok",
              text: `Struk ${data.invoiceNo} masih antre. Cek laptop toko menyala dan KasirKuy terbuka.`,
            });
        });
        return;
      }
      const hasil = await printer.cetakStruk(settings, data);
      if (hasil.jalur === "browser") {
        setTimeout(() => window.print(), 80);
        setStatusOtomatis({ invoiceNo: data.invoiceNo, keadaan: "tercetak" });
        return;
      }
      if (hasil.error) setPrintError(hasil.error);
      else {
        setStatusOtomatis({ invoiceNo: data.invoiceNo, keadaan: "tercetak" });
        setNotice({
          kind: "ok",
          text: `Struk ${data.invoiceNo} tercetak.`,
        });
      }
    } finally {
      setMencetakManual(false);
    }
  }

  function focusRowInput(refs: (HTMLInputElement | null)[]) {
    if (sel < 0) return;
    const input = refs[sel];
    input?.focus();
    input?.select();
  }

  // Tanpa shortcut global: semua aksi lewat tombol/klik. Yang tersisa hanya
  // perilaku form standar di dalam modal (Esc menutup, Enter membayar).
  const handlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const handleModalKey = (e: KeyboardEvent) => {
    if (panelKatalog && e.key === "Escape") {
      e.preventDefault();
      setPanelKatalog(false);
      focusSearchSoon();
      return;
    }
    if (konfirmasiBayar || konfirmasiHapusPending) return;
    if (e.key === "Tab" && (modal !== "none" || panelKatalog)) {
      // Fokus keyboard tidak boleh lolos ke halaman di belakang modal.
      const dialog = document.querySelector(
        '[role="dialog"][aria-modal="true"]',
      );
      if (dialog) {
        const fokusabel = [
          ...dialog.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), summary, [href], [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((el) => el.getClientRects().length > 0);
        if (fokusabel.length > 0) {
          const pertama = fokusabel[0];
          const terakhir = fokusabel[fokusabel.length - 1];
          const aktif = document.activeElement;
          if (e.shiftKey && (aktif === pertama || !dialog.contains(aktif))) {
            e.preventDefault();
            terakhir.focus();
          } else if (!e.shiftKey && (aktif === terakhir || !dialog.contains(aktif))) {
            e.preventDefault();
            pertama.focus();
          }
        }
      }
      return;
    }
    if (modal === "none") return;
    const target = e.target as HTMLElement | null;
    if (e.key === "Escape") {
      e.preventDefault();
      if (!payingRef.current) closeModal();
    } else if (modal === "pay" && e.key === "Enter") {
      // Enter pada tombol biarkan perilaku bawaan (pilih metode/bayar).
      if (target?.tagName !== "BUTTON") {
        e.preventDefault();
        mintaKonfirmasiBayar();
      }
    }
  };

  useEffect(() => {
    handlerRef.current = handleModalKey;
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

  // Cincin fokus untuk tombol polos di dalam wadah overflow-hidden/
  // scroll (baris dropdown, segmented metode, baris panel): outline
  // digeser ke dalam supaya tidak terpotong tepi wadah.
  const fokusInset =
    "focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2";

  return (
    <div className="space-y-3 pb-20 xl:pb-0">
      <div className="flex flex-wrap items-end gap-x-2 gap-y-1 border-b-[3px] border-pine pb-2.5">
        <h1 className="font-display mr-2 text-[1.35rem] leading-tight font-extrabold tracking-tight">Kasir</h1>
        {pendingId && (
          <span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">
            Melanjutkan transaksi pending
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-x-1">
          {/* Aksi sekunder jadi tombol teks berikon: prioritas visual
              milik keranjang dan Bayar, bukan barisan kotak sama besar
              (pola ticket panel Loyverse/Square). Di HP pencarian
              selalu terlihat dan diskon ada di tiap baris. */}
          <button
            type="button"
            className="aksi-teks mobile-hidden"
            onClick={focusSearch}
          >
            <Ikon nama="cari" ukuran={17} />
            Cari
          </button>
          <button
            type="button"
            className="aksi-teks mobile-hidden"
            disabled={!isReseller}
            title={isReseller ? undefined : "Diskon khusus reseller"}
            onClick={() => focusRowInput(discountRefs.current)}
          >
            <Ikon nama="diskon" ukuran={17} />
            Diskon
          </button>
          <button
            type="button"
            className="aksi-teks"
            disabled={savingPending}
            onClick={() => void openPending()}
          >
            {savingPending ? (
              <>
                <Spinner /> Menyimpan…
              </>
            ) : (
              <>
                <Ikon nama="pending" ukuran={17} />
                Pending
              </>
            )}
          </button>
          <button type="button" className="aksi-teks" onClick={openCustomer}>
            <Ikon nama="orang" ukuran={17} />
            Pelanggan
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-0">
        <p className="flex items-center gap-2 text-xs text-ink-soft" role="status">
          {katalog ? (
            <>
              Katalog per{" "}
              {new Intl.DateTimeFormat("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
                timeZone: "Asia/Jakarta",
              }).format(new Date(katalog.savedAt))}
              <span className="mobile-hidden">
                {" "}
                · {formatAngka(katalog.products.length)} produk tersimpan
                lokal
              </span>
            </>
          ) : (
            "Katalog lokal belum tersedia, pencarian lewat server"
          )}
          <button
            type="button"
            aria-label="Segarkan katalog"
            title="Segarkan katalog"
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-accent-dark hover:bg-accent/10 disabled:opacity-50 md:h-8 md:w-8 ${fokusInset}`}
            disabled={menyegarkan}
            onClick={() => void segarkan(true)}
          >
            <Ikon
              nama="segarkan"
              ukuran={18}
              className={menyegarkan ? "animate-spin" : undefined}
            />
          </button>
        </p>
        {/* Mode cetak diatur sekali lalu dilupakan: menyingkir ke
            lipatan kecil di semua ukuran layar, bukan segmented
            menonjol yang berebut perhatian dengan Bayar. */}
        {/* Pilihan alat cetak disembunyikan di HP: tidak bisa print dari
            sana dan panelnya tertutup kartu di bawahnya. */}
        <details className="relative ml-auto hidden lg:block">
          <summary className="aksi-teks cursor-pointer list-none text-ink-soft [&::-webkit-details-marker]:hidden">
            <Ikon nama="cetak" ukuran={16} />
            Cetak:{" "}
            {printer.mode === "usb"
              ? "USB langsung"
              : printer.mode === "bridge"
                ? "Jembatan lokal"
                : "Browser"}
            <Ikon nama="panah-bawah" ukuran={14} />
          </summary>
          <div className="sheet absolute top-full right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] p-3">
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
        </details>
      </div>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={
            notice.kind === "ok"
              ? "flex items-center gap-2 rounded-md border border-accent/40 bg-accent/10 py-1 pr-1 pl-3 text-sm font-medium text-accent-dark"
              : "flex items-center gap-2 rounded-md border border-danger/40 bg-danger/10 py-1 pr-1 pl-3 text-sm font-medium text-danger"
          }
        >
          {notice.kind === "ok" && (
            <Ikon nama="centang" ukuran={19} className="ikon-sukses" />
          )}
          <span className="min-w-0 flex-1">{notice.text}</span>
          <button
            type="button"
            aria-label="Tutup pesan"
            className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md hover:bg-black/5 ${fokusInset}`}
            onClick={() => setNotice(null)}
          >
            <Ikon nama="tutup" ukuran={16} />
          </button>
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

      {/* Nota transaksi terakhir: tetap tampil sampai ditutup kasir
          (pesan sukses hilang sendiri). Di laptop nota tercetak
          otomatis dan statusnya tampil di bar ini; tombol manual
          untuk cetak ulang, dari HP untuk titip cetak di toko. */}
      {receipt && (
        <BarNotaTerakhir
          settings={settings}
          receipt={receipt}
          statusOtomatis={
            statusOtomatis?.invoiceNo === receipt.invoiceNo
              ? statusOtomatis.keadaan
              : null
          }
          mencetakManual={mencetakManual}
          onCetakManual={() => void cetakManual()}
          onTutup={() => {
            setReceipt(null);
            setStatusOtomatis(null);
          }}
          onErrorDownload={setPrintError}
        />
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Kiri: pencarian + keranjang */}
        <section aria-label="Keranjang" className="sheet flex min-w-0 flex-col p-3 md:min-h-[72vh]">
          {/* Di HP pencarian lengket di bawah kop supaya menambah
              barang tidak perlu scroll ke atas. */}
          <div className="relative max-md:sticky max-md:top-12 max-md:z-30 max-md:-mx-3 max-md:border-b max-md:border-line max-md:bg-panel max-md:px-3 max-md:pt-1 max-md:pb-2.5">
            <label
              htmlFor="cari-produk"
              className="mb-1.5 block text-[0.95rem] font-extrabold"
            >
              Cari produk
            </label>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft"
                >
                  <Ikon nama="cari" ukuran={18} />
                </span>
                <input
                  ref={searchRef}
                  id="cari-produk"
                  className="input"
                  style={{ fontSize: "1rem", padding: "0.6rem 0.75rem 0.6rem 2.5rem" }}
                  placeholder="Ketik nama produk…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={onSearchKeyDown}
                  onFocus={() => {
                    if (results.length > 0) setDropdownOpen(true);
                  }}
                  onBlur={() =>
                    setTimeout(() => {
                      // Jangan tutup bila fokus sudah kembali ke pencarian
                      // (klik hasil memakai mousedown, bukan blur).
                      if (document.activeElement !== searchRef.current)
                        setDropdownOpen(false);
                    }, 120)
                  }
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={dropdownOpen}
                  aria-controls="hasil-cari-produk"
                  aria-autocomplete="list"
                  aria-activedescendant={
                    dropdownOpen && results[highlight]
                      ? `hasil-produk-${highlight}`
                      : undefined
                  }
                />
              </div>
              <button
                type="button"
                className="btn flex-none font-bold"
                title="Lihat semua produk per kategori"
                onClick={() => {
                  setKatalogQuery("");
                  setPanelKatalog(true);
                  if (!katalog) void segarkan();
                }}
              >
                <Ikon nama="daftar" ukuran={17} />
                Daftar
              </button>
            </div>
            {dropdownOpen && (
              <div
                id="hasil-cari-produk"
                role={results.length > 0 ? "listbox" : undefined}
                aria-label="Hasil pencarian produk"
                className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-md border border-line bg-panel shadow-lg"
              >
                {searching && (
                  <p
                    className="flex items-center gap-2 px-3 py-2 text-sm text-ink-soft"
                    role="status"
                  >
                    <Spinner /> Mencari…
                  </p>
                )}
                {!searching && results.length === 0 ? (
                  <p className="px-3 py-3 text-sm text-ink-soft">
                    Produk &ldquo;{query.trim()}&rdquo; tidak ditemukan. Coba
                    kata lain, atau buka tombol Daftar untuk melihat semua
                    produk per kategori.
                  </p>
                ) : (
                  results.map((product, i) => (
                    <button
                      key={product.id}
                      id={`hasil-produk-${i}`}
                      type="button"
                      role="option"
                      aria-selected={i === highlight}
                      className={`flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm ${fokusInset} ${
                        i === highlight ? "bg-accent/10" : "hover:bg-paper"
                      }`}
                      onMouseEnter={() => setHighlight(i)}
                      onFocus={() => setHighlight(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        addProduct(product);
                      }}
                      onClick={() => addProduct(product)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">
                          {product.name}
                        </span>
                        <span className="block text-xs text-ink-soft">
                          {[product.category, product.merk]
                            .filter(Boolean)
                            .join(" · ")}
                          {[product.category, product.merk].some(Boolean)
                            ? " · "
                            : ""}
                          <span
                            className={
                              stokTersedia(product.stock_good, product.stock_held) <= 0
                                ? "font-bold text-danger"
                                : stokTersedia(product.stock_good, product.stock_held) <= 10
                                  ? "font-bold text-amber-800"
                                  : ""
                            }
                          >
                            Tersedia{" "}
                            {formatAngka(
                              stokTersedia(product.stock_good, product.stock_held),
                            )}
                            {product.stock_held > 0
                              ? ` (fisik ${formatAngka(product.stock_good)}, tertahan pending ${formatAngka(product.stock_held)})`
                              : ""}
                            {stokTersedia(product.stock_good, product.stock_held) <= 0
                              ? " (habis)"
                              : ""}
                            {stokTersedia(product.stock_good, product.stock_held) > 0 &&
                            (qtyDiKeranjang.get(product.id) ?? 0) >=
                              stokTersedia(product.stock_good, product.stock_held)
                              ? " (sudah maks di keranjang)"
                              : ""}
                          </span>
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

          {/* Keranjang HP/tablet (<1024px): satu baris nota per barang, semua fungsi
              (harga, qty, diskon, hapus) tetap ada tanpa tabel
              yang harus digeser. */}
          <div className="mt-1 flex-1 lg:hidden">
            {items.length === 0 ? (
              <KeranjangKosong petunjuk="Ketik nama produk di kotak pencarian di atas, lalu ketuk produknya untuk menambahkan. Harga terkunci dari menu Produk; potongan lewat diskon." />
            ) : (
              <ul>
                {items.map((item, i) => {
                  const overStock = item.qty > stokTersediaItem(item);
                  return (
                    <li
                      key={`${item.productId}-${i}`}
                      onClick={() => setSelected(i)}
                      className={`scroll-mt-36 scroll-mb-28 border-b border-line py-2.5 pl-2 ${
                        i === sel ? "bg-accent/5" : ""
                      }`}
                      style={
                        i === sel
                          ? { boxShadow: "inset 3px 0 0 var(--color-accent)" }
                          : undefined
                      }
                    >
                      <div className="flex items-start gap-2">
                        <p className="min-w-0 flex-1">
                          <span className="font-semibold">
                            {i + 1}. {item.name}
                          </span>
                          <span
                            className={`block text-xs ${
                              overStock
                                ? "font-bold text-amber-800"
                                : "text-ink-soft"
                            }`}
                          >
                            Tersedia {formatAngka(stokTersediaItem(item))}
                            {(item.tertahanPending ?? 0) > 0
                              ? ` (tertahan pending ${formatAngka(item.tertahanPending ?? 0)})`
                              : ""}
                            {overStock ? " — qty melebihi stok" : ""} · Master{" "}
                            {formatAngka(item.priceMaster)}
                          </span>
                          {pesanStok[item.productId] && (
                            <span
                              id={`pesan-stok-hp-${i}`}
                              role="alert"
                              className="mt-0.5 block text-xs font-bold text-danger"
                            >
                              {pesanStok[item.productId]}
                            </span>
                          )}
                        </p>
                        <button
                          type="button"
                          className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded px-2 text-danger ${fokusInset}`}
                          aria-label={`Hapus ${item.name} dari keranjang`}
                          title="Hapus"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteItem(i);
                          }}
                        >
                          <Ikon nama="sampah" ukuran={20} />
                        </button>
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-2">
                        <div>
                          <span className="mb-0.5 block text-xs font-semibold text-ink-soft">
                            Harga
                          </span>
                          <p className="flex min-h-11 items-center justify-end rounded border border-line bg-paper px-3 font-bold">
                            {formatAngka(item.priceMaster)}
                          </p>
                        </div>
                        <label className="block">
                          <span className="mb-0.5 block text-xs font-semibold text-ink-soft">
                            Diskon/pcs{!isReseller ? " *" : ""}
                          </span>
                          <input
                            className="input"
                            style={{ textAlign: "right" }}
                            inputMode="numeric"
                            placeholder="0"
                            disabled={!isReseller}
                            title={
                              isReseller
                                ? undefined
                                : "Diskon khusus reseller"
                            }
                            aria-label={`Diskon per pcs ${item.name}`}
                            value={moneyValue(item.discountPerUnit)}
                            onFocus={(e) => {
                              setSelected(i);
                              e.target.select();
                            }}
                            onChange={(e) =>
                              updateItem(i, {
                                discountPerUnit: parseRupiahInput(e.target.value),
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            className="btn text-lg font-bold"
                            style={{ minWidth: 44, minHeight: 44, padding: 0 }}
                            aria-label={`Kurangi qty ${item.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelected(i);
                              ubahQty(i, Math.max(1, item.qty - 1));
                            }}
                          >
                            −
                          </button>
                          <input
                            className="input"
                            style={{
                              width: 64,
                              textAlign: "center",
                              fontWeight: 700,
                            }}
                            inputMode="numeric"
                            placeholder="0"
                            aria-label={`Qty ${item.name}`}
                            aria-invalid={Boolean(pesanStok[item.productId])}
                            aria-describedby={
                              pesanStok[item.productId]
                                ? `pesan-stok-hp-${i}`
                                : undefined
                            }
                            value={moneyValue(item.qty)}
                            onFocus={(e) => {
                              setSelected(i);
                              e.target.select();
                            }}
                            onChange={(e) =>
                              ubahQty(i, parseRupiahInput(e.target.value))
                            }
                          />
                          <button
                            type="button"
                            className="btn text-lg font-bold"
                            style={{ minWidth: 44, minHeight: 44, padding: 0 }}
                            aria-label={`Tambah qty ${item.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelected(i);
                              ubahQty(i, item.qty + 1);
                            }}
                          >
                            +
                          </button>
                        </div>
                        <p className="ml-auto text-right">
                          <span className="block text-xs text-ink-soft">
                            Subtotal
                          </span>
                          <span className="text-[0.95rem] font-extrabold">
                            {formatRupiah(lineSubtotal(item))}
                          </span>
                          {item.discountPerUnit > 0 && item.qty > 1 && (
                            <span className="block text-xs text-ink-soft">
                              diskon total{" "}
                              {formatRupiah(item.discountPerUnit * item.qty)}
                            </span>
                          )}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {!isReseller && items.length > 0 && (
              <p className="pt-2 text-xs text-ink-soft">
                * Diskon hanya untuk pelanggan reseller. Harga terkunci
                dari menu Produk.
              </p>
            )}
          </div>

          <div className="mt-2 hidden flex-1 overflow-x-auto lg:block">
            {/* Layout tetap: kolom angka ramping, sisa lebar milik
                Nama, supaya tabel muat tanpa geser di 1024px dan 1280px dan
                nama produk tidak patah dua baris di desktop lebar. */}
            <table className="tbl tbl-rapat min-w-[686px] table-fixed">
              <thead>
                <tr>
                  <th style={{ width: 30 }}>No</th>
                  <th>Nama</th>
                  <th className="num" style={{ width: 92 }}>
                    Harga
                  </th>
                  <th className="num" style={{ width: 130 }}>
                    Qty
                  </th>
                  <th className="num" style={{ width: 88 }}>
                    Diskon/pcs{!isReseller ? " *" : ""}
                  </th>
                  <th className="num" style={{ width: 92 }}>
                    Subtotal
                  </th>
                  <th style={{ width: 56 }}>
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="text-center text-ink-soft"
                      style={{ textAlign: "center", height: "52vh", borderBottom: "none" }}
                    >
                      <KeranjangKosong petunjuk="Ketik nama produk di kotak pencarian di atas, lalu klik produknya untuk menambahkan. Harga terkunci dari menu Produk; potongan lewat diskon." />
                    </td>
                  </tr>
                ) : (
                  items.map((item, i) => {
                    const overStock = item.qty > stokTersediaItem(item);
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
                                ? "font-bold text-amber-800"
                                : "text-ink-soft"
                            }`}
                          >
                            Tersedia {formatAngka(stokTersediaItem(item))}
                            {(item.tertahanPending ?? 0) > 0
                              ? ` (tertahan pending ${formatAngka(item.tertahanPending ?? 0)})`
                              : ""}
                            {overStock ? " — qty melebihi stok" : ""}
                          </span>
                          {pesanStok[item.productId] && (
                            <span
                              id={`pesan-stok-desktop-${i}`}
                              role="alert"
                              className="mt-0.5 block text-xs font-bold text-danger"
                            >
                              {pesanStok[item.productId]}
                            </span>
                          )}
                        </td>
                        <td className="num font-semibold">
                          {formatAngka(item.priceMaster)}
                        </td>
                        <td>
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              className="btn text-base font-bold"
                              style={{ minWidth: 30, minHeight: 40, padding: 0 }}
                              aria-label={`Kurangi qty ${item.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelected(i);
                                ubahQty(i, Math.max(1, item.qty - 1));
                              }}
                            >
                              −
                            </button>
                            <input
                              ref={(el) => {
                                qtyRefs.current[i] = el;
                              }}
                              className="input"
                              style={{ ...rowInputStyle, width: 48 }}
                            inputMode="numeric"
                            placeholder="0"
                            aria-label={`Qty ${item.name}`}
                            aria-invalid={Boolean(pesanStok[item.productId])}
                            aria-describedby={
                              pesanStok[item.productId]
                                ? `pesan-stok-desktop-${i}`
                                : undefined
                            }
                            value={moneyValue(item.qty)}
                            onFocus={(e) => {
                              setSelected(i);
                              e.target.select();
                            }}
                              onChange={(e) =>
                                ubahQty(i, parseRupiahInput(e.target.value))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === "Escape") {
                                  e.preventDefault();
                                  focusSearch();
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="btn text-base font-bold"
                              style={{ minWidth: 30, minHeight: 40, padding: 0 }}
                              aria-label={`Tambah qty ${item.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelected(i);
                                ubahQty(i, item.qty + 1);
                              }}
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td>
                          <input
                            ref={(el) => {
                              discountRefs.current[i] = el;
                            }}
                            className="input"
                            style={{ ...rowInputStyle, width: 72 }}
                            inputMode="numeric"
                            placeholder="0"
                            aria-label={`Diskon per pcs ${item.name}`}
                            disabled={!isReseller}
                            title={
                              isReseller
                                ? undefined
                                : "Diskon khusus reseller"
                            }
                            value={moneyValue(item.discountPerUnit)}
                            onFocus={(e) => {
                              setSelected(i);
                              e.target.select();
                            }}
                            onChange={(e) =>
                              updateItem(i, {
                                discountPerUnit: parseRupiahInput(e.target.value),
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
                          {item.discountPerUnit > 0 && item.qty > 1 && (
                            <span className="block text-xs font-normal text-ink-soft">
                              diskon total{" "}
                              {formatAngka(item.discountPerUnit * item.qty)}
                            </span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`inline-flex min-h-10 w-full items-center justify-center rounded text-danger ${fokusInset}`}
                            aria-label={`Hapus ${item.name} dari keranjang`}
                            title="Hapus"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteItem(i);
                              focusSearch();
                            }}
                          >
                            <Ikon nama="sampah" ukuran={19} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {!isReseller && items.length > 0 && (
              <p className="pt-2 text-xs text-ink-soft">
                * Diskon hanya untuk pelanggan reseller. Harga terkunci
                dari menu Produk.
              </p>
            )}
          </div>
        </section>

        {/* Kanan: ringkasan sebagai lembar nota. Pelanggan di kop,
            rincian bergaris pemimpin titik, total bergaris ganda di
            atas kertas — bukan blok hijau tempelan. Nominal ikut di
            tombol Bayar (pola Charge Square/Loyverse). */}
        <aside className="min-w-0 xl:sticky xl:top-5">
          <section aria-label="Ringkasan dan pembayaran" className="sheet">
            <div className="flex items-center gap-3 px-4 pt-4 pb-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-soft">Pelanggan</p>
                <p className="flex flex-wrap items-center gap-2 text-base leading-tight font-extrabold">
                  <span className="truncate" title={customer.name}>
                    {customer.name}
                  </span>
                  <CustomerBadge type={customer.type} />
                </p>
              </div>
              <button
                type="button"
                className="aksi-teks shrink-0 text-accent-dark"
                onClick={openCustomer}
              >
                <Ikon nama="ganti" ukuran={16} />
                Ganti
              </button>
            </div>

            <div className="space-y-2 border-t border-dashed border-line px-4 py-3 text-sm">
              <div className="flex items-baseline">
                <span className="flex items-center gap-2 text-ink-soft">
                  <Ikon nama="tag" ukuran={16} className="text-accent-dark" />
                  Subtotal
                </span>
                <span className="nota-leader" aria-hidden="true" />
                <span className="font-semibold">{formatRupiah(subtotal)}</span>
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="diskon-total"
                  className="flex items-start gap-2 text-ink-soft"
                >
                  <Ikon
                    nama="persen"
                    ukuran={16}
                    className="mt-0.5 text-accent-dark"
                  />
                  <span>
                    Diskon total
                    {!isReseller && (
                      <span className="block text-xs">khusus reseller</span>
                    )}
                  </span>
                </label>
                <span className="nota-leader" aria-hidden="true" />
                <span className="flex items-center gap-1">
                  {discountTotal > 0 && (
                    <span className="font-semibold text-danger">−</span>
                  )}
                  <input
                    id="diskon-total"
                    className="input"
                    style={{ width: 112, textAlign: "right" }}
                    inputMode="numeric"
                    placeholder="0"
                    disabled={!isReseller}
                    title={isReseller ? undefined : "Diskon khusus reseller"}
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
                </span>
              </div>
              <div className="flex items-baseline">
                <span className="flex items-center gap-2 text-ink-soft">
                  <Ikon nama="jumlah" ukuran={16} className="text-accent-dark" />
                  Jumlah barang
                </span>
                <span className="nota-leader" aria-hidden="true" />
                <span className="font-semibold">
                  {formatAngka(totQty)} item
                </span>
              </div>
            </div>

            {/* Di bawah xl total + Bayar tampil di bar lengket bawah. */}
            <div className="px-4 max-xl:hidden">
              <div className="total-line flex items-baseline justify-between gap-3 pt-3">
                <span className="flex items-center gap-2 text-sm font-bold whitespace-nowrap">
                  <Ikon nama="dompet" ukuran={18} className="text-accent-dark" />
                  Total bayar
                </span>
                <span
                  className={`font-display text-[1.7rem] leading-none font-extrabold tracking-tight whitespace-nowrap ${
                    items.length === 0 ? "text-ink-soft" : "text-pine"
                  }`}
                >
                  {formatRupiah(total)}
                </span>
              </div>
              <div className="pb-3" />
            </div>

            {items.length > 0 && validationError && (
              <p className="mx-4 mb-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-medium text-danger max-xl:hidden">
                {validationError}
              </p>
            )}

            <div className="px-4 pb-4 max-xl:hidden">
              <button
                type="button"
                className={`btn w-full ${items.length === 0 ? "text-ink-soft" : "btn-primary"}`}
                style={{ padding: "0.95rem 1rem", fontSize: "1.05rem" }}
                onClick={openPay}
              >
                <Ikon nama="dompet" ukuran={19} />
                {items.length === 0
                  ? "Bayar"
                  : `Bayar · ${formatRupiah(total)}`}
              </button>
            </div>
          </section>
        </aside>
      </div>

      {/* Bar Total + Bayar di bawah xl: lembar kertas bergaris ganda
          lengket di bawah layar (di HP di atas navigasi bawah, di
          tablet digeser melewati sidebar Shell w-48), selalu terlihat
          tanpa scroll. */}
      <div
        className="fixed inset-x-0 z-40 bg-panel px-3 py-2.5 md:px-4 md:left-48 shadow-[0_-2px_10px_rgb(16_38_29/0.14)] max-md:bottom-[calc(3.75rem+env(safe-area-inset-bottom))] md:bottom-0 md:pb-[max(0.625rem,env(safe-area-inset-bottom))] xl:hidden"
        style={{ borderTop: "3px double var(--color-pine)" }}
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-ink-soft">
              Total bayar · {formatAngka(totQty)} item · {customer.name}
            </p>
            <p
              className={`font-display truncate text-2xl leading-tight font-extrabold tracking-tight ${
                items.length === 0 ? "text-ink-soft" : "text-pine"
              }`}
            >
              {formatRupiah(total)}
            </p>
            {items.length > 0 && validationError && (
              <p className="text-xs font-semibold text-danger">
                {validationError}
              </p>
            )}
          </div>
          <button
            type="button"
            className={`btn shrink-0 ${items.length === 0 ? "text-ink-soft" : "btn-primary"}`}
            style={{
              minHeight: 52,
              padding: "0.8rem 1.5rem",
              fontSize: "1.05rem",
            }}
            onClick={openPay}
          >
            <Ikon nama="dompet" ukuran={19} />
            Bayar
          </button>
        </div>
      </div>

      {/* Modal bayar: lembar nota yang sama — kop pelanggan, total
          bergaris ganda, metode satu grup segmented, uang diterima
          terisi harga pas dan bisa diedit, kembalian baris nota. */}
      {modal === "pay" && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 md:items-center md:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !paying) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pembayaran"
            className="sheet w-full max-w-md rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-b-[7px] md:pb-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg leading-tight font-extrabold">
                  Pembayaran
                </h2>
                <p className="flex flex-wrap items-center gap-2 pt-0.5 text-sm text-ink-soft">
                  <span>
                    {customer.name} · {formatAngka(totQty)} item
                  </span>
                  <CustomerBadge type={customer.type} />
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup pembayaran"
                className="aksi-teks -mt-1 -mr-2 min-w-11 justify-center text-ink-soft"
                disabled={paying}
                onClick={closeModal}
              >
                <Ikon nama="tutup" ukuran={18} />
              </button>
            </div>

            <div className="total-line mt-3 flex items-baseline pt-3">
              <span className="text-sm font-bold">Total tagihan</span>
              <span className="nota-leader" aria-hidden="true" />
              <span className="font-display text-3xl font-extrabold tracking-tight text-pine">
                {formatRupiah(total)}
              </span>
            </div>

            <div
              role="group"
              aria-label="Metode bayar"
              className="mt-4 grid grid-cols-3 overflow-hidden rounded-md border border-line"
            >
              {METHOD_LABELS.map((m, i) => (
                <button
                  key={m.value}
                  type="button"
                  aria-pressed={method === m.value}
                  className={`flex min-h-11 items-center justify-center gap-1.5 px-2 text-sm font-bold transition-colors ${fokusInset} ${
                    i > 0 ? "border-l border-line" : ""
                  } ${
                    method === m.value
                      ? "bg-pine text-white"
                      : "bg-white text-ink-soft hover:bg-paper"
                  }`}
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
                  {m.value === "tunai" && (
                    <Ikon nama="uang" ukuran={17} />
                  )}
                  {m.value === "transfer" && (
                    <Ikon nama="tukar" ukuran={17} />
                  )}
                  {m.value === "edc" && (
                    <Ikon nama="kartu" ukuran={17} />
                  )}
                  {m.label}
                </button>
              ))}
            </div>

            <div className="mt-4">
              <label
                htmlFor="uang-diterima"
                className="mb-1 block text-sm font-semibold"
              >
                Uang diterima
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-lg font-bold text-ink-soft"
                >
                  Rp
                </span>
                <input
                  ref={paidRef}
                  id="uang-diterima"
                  className="input"
                  style={{
                    fontSize: "1.35rem",
                    fontWeight: 800,
                    textAlign: "right",
                    padding: "0.65rem 0.75rem 0.65rem 2.6rem",
                  }}
                  inputMode="numeric"
                  placeholder="0"
                  autoFocus
                  disabled={method !== "tunai"}
                  value={moneyValue(paid)}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setPaid(parseRupiahInput(e.target.value))}
                />
              </div>
              {method !== "tunai" && (
                <p className="pt-1.5 text-xs text-ink-soft">
                  {method === "transfer" ? "Transfer" : "EDC"} dianggap lunas
                  sebesar total tagihan, tanpa kembalian.
                </p>
              )}
            </div>

            <div className="mt-4 flex items-baseline border-t border-dashed border-line pt-3">
              <span className="text-sm font-semibold text-ink-soft">
                {change < 0 ? "Kurang" : "Kembalian"}
              </span>
              <span className="nota-leader" aria-hidden="true" />
              <span
                className={`font-display text-3xl font-extrabold tracking-tight ${
                  change < 0 ? "text-danger" : "text-accent-dark"
                }`}
              >
                {formatRupiah(Math.abs(change))}
              </span>
            </div>

            {payError && (
              <p
                role="alert"
                className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger"
              >
                {payError}
              </p>
            )}

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                className="aksi-teks px-3"
                disabled={paying}
                onClick={closeModal}
              >
                Batal
              </button>
              <button
                ref={bayarRef}
                type="button"
                className="btn btn-primary flex-1"
                style={{
                  minHeight: 52,
                  padding: "0.8rem 1rem",
                  fontSize: "1.05rem",
                }}
                disabled={paying || !isPaidEnough(paid, total)}
                onClick={mintaKonfirmasiBayar}
              >
                {paying ? (
                  <>
                    <Spinner /> Memproses…
                  </>
                ) : (
                  <>
                    <Ikon nama="dompet" ukuran={19} />
                    Bayar · {formatRupiah(total)}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal pelanggan */}
      {modal === "customer" && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 md:items-center md:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pilih pelanggan"
            className="sheet w-full max-w-md space-y-3 rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-b-[7px] md:pb-5"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-lg leading-tight font-extrabold">
                Pilih pelanggan
              </h2>
              <button
                type="button"
                aria-label="Tutup pilih pelanggan"
                className="aksi-teks -mt-1 -mr-2 min-w-11 justify-center text-ink-soft"
                onClick={closeModal}
              >
                <Ikon nama="tutup" ukuran={18} />
              </button>
            </div>
            <input
              className="input"
              placeholder="Cari nama pelanggan…"
              aria-label="Cari pelanggan"
              role="combobox"
              aria-expanded="true"
              aria-controls="daftar-pelanggan"
              aria-autocomplete="list"
              aria-activedescendant={
                custResults[custHighlight]
                  ? `hasil-pelanggan-${custHighlight}`
                  : undefined
              }
              autoFocus
              value={custQuery}
              onChange={(e) => setCustQuery(e.target.value)}
              onKeyDown={onCustomerKeyDown}
              autoComplete="off"
            />
            <div
              id="daftar-pelanggan"
              role={custResults.length > 0 ? "listbox" : undefined}
              aria-label="Daftar pelanggan"
              className="max-h-80 overflow-y-auto rounded-md border border-line"
            >
              {custLoading && (
                <p
                  className="flex items-center gap-2 px-3 py-2 text-sm text-ink-soft"
                  role="status"
                >
                  <Spinner /> Memuat pelanggan…
                </p>
              )}
              {!custLoading && custResults.length === 0 ? (
                <p className="px-3 py-3 text-sm text-ink-soft">
                  Pelanggan &ldquo;{custQuery.trim()}&rdquo; tidak ditemukan.
                  Tambahkan lewat tombol di bawah, atau tutup dan lanjutkan
                  sebagai UMUM.
                </p>
              ) : (
                custResults.map((c, i) => (
                  <button
                    key={c.id}
                    id={`hasil-pelanggan-${i}`}
                    type="button"
                    role="option"
                    aria-selected={i === custHighlight}
                    className={`block min-h-11 w-full px-3 py-2 text-left text-sm ${fokusInset} ${
                      i === custHighlight ? "bg-accent/10" : "hover:bg-paper"
                    }`}
                    onMouseEnter={() => setCustHighlight(i)}
                    onFocus={() => setCustHighlight(i)}
                    onClick={() => chooseCustomer(c)}
                  >
                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                      {c.name}
                      <CustomerBadge type={c.type} />
                    </span>
                    {(c.phone || c.address) && (
                      <span className="block text-xs text-ink-soft">
                        {[c.phone, c.address].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
            {!tambahCustOpen ? (
              <button
                type="button"
                className="btn w-full"
                onClick={bukaTambahCustomer}
              >
                + Tambah Pelanggan
              </button>
            ) : (
              <form
                onSubmit={simpanCustomerBaru}
                className="space-y-3 rounded-md border border-line bg-paper px-3 py-3"
              >
                <p className="text-sm font-bold">Pelanggan baru</p>
                {custBaruError && (
                  <p
                    role="alert"
                    className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger"
                  >
                    {custBaruError}
                  </p>
                )}
                <label className="block text-sm">
                  <span className="mb-1 block font-semibold">Nama</span>
                  <input
                    className="input"
                    value={custBaruNama}
                    onChange={(e) => setCustBaruNama(e.target.value)}
                    placeholder="Nama pelanggan"
                    autoFocus
                    required
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm">
                    <span className="mb-1 block font-semibold">Tipe</span>
                    <select
                      className="input"
                      value={custBaruTipe}
                      onChange={(e) =>
                        setCustBaruTipe(e.target.value as CustomerType)
                      }
                    >
                      <option value="umum">Umum</option>
                      <option value="reseller">Reseller</option>
                    </select>
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block font-semibold">
                      Telepon <span className="text-ink-soft">(opsional)</span>
                    </span>
                    <input
                      className="input"
                      value={custBaruTelepon}
                      onChange={(e) => setCustBaruTelepon(e.target.value)}
                      inputMode="tel"
                      placeholder="08…"
                    />
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="btn btn-primary flex-1"
                    disabled={custBaruBusy}
                  >
                    {custBaruBusy ? (
                      <>
                        <Spinner /> Menyimpan…
                      </>
                    ) : (
                      "Simpan & Pilih"
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setTambahCustOpen(false);
                      setCustBaruError(null);
                    }}
                    disabled={custBaruBusy}
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Panel pending */}
      {modal === "pending" && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 md:items-center md:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Transaksi pending"
            className="sheet max-h-[92dvh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-b-[7px] md:pb-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Transaksi pending</h2>
              <button
                type="button"
                className="btn"
                autoFocus
                onClick={closeModal}
              >
                Tutup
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

            <div className="max-h-[60vh] overflow-x-auto overflow-y-auto">
              {pendingLoading ? (
                <p
                  className="flex items-center justify-center gap-2 py-6 text-sm text-ink-soft"
                  role="status"
                >
                  <Spinner /> Memuat daftar pending…
                </p>
              ) : pendingList.length === 0 ? (
                <p className="mx-auto max-w-sm py-6 text-center text-sm text-ink-soft">
                  Tidak ada transaksi pending. Keranjang yang sedang diisi
                  tersimpan sebagai pending lewat tombol Pending di kop
                  kasir.
                </p>
              ) : (
                <table className="tbl tbl-lebar">
                  <thead>
                    <tr>
                      <th>Waktu</th>
                      <th>Pelanggan</th>
                      <th>Kasir</th>
                      <th className="num">Item</th>
                      <th className="num">Total</th>
                      <th>
                        <span className="sr-only">Aksi</span>
                      </th>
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
                            <span className="flex flex-wrap items-center gap-2">
                              {tx.customers?.name ?? "UMUM"}
                              <CustomerBadge type={tx.customers?.type} />
                            </span>
                          </td>
                          <td>{tx.profiles?.name ?? "-"}</td>
                          <td className="num">{formatAngka(qty)}</td>
                          <td className="num font-bold">
                            {formatRupiah(tx.total)}
                          </td>
                          <td>
                            {
                              <span className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={busy}
                                  onClick={() => void resumePending(tx)}
                                >
                                  {busy ? (
                                    <>
                                      <Spinner /> Memuat…
                                    </>
                                  ) : (
                                    "Lanjutkan"
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="btn text-danger"
                                  disabled={busy}
                                  aria-label="Hapus transaksi pending"
                                  title="Hapus"
                                  onClick={() => setKonfirmasiHapusPending(tx)}
                                >
                                  <Ikon nama="sampah" ukuran={18} />
                                </button>
                              </span>
                            }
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

      {panelKatalog && (
        <div
          className="panel-katalog-latar"
          role="dialog"
          aria-modal="true"
          aria-label="Daftar produk per kategori"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setPanelKatalog(false);
              focusSearchSoon();
            }
          }}
        >
          <div className="panel-katalog">
            <div className="border-b-2 border-pine px-4 pt-3 pb-2.5">
              <div className="flex items-baseline gap-2">
                <h2 className="font-display text-base font-extrabold whitespace-nowrap">Daftar Produk</h2>
                <span className="text-xs text-ink-soft">
                  {katalog ? (
                    <>
                      {formatAngka(katalog.products.length)} produk
                      <span className="max-md:hidden">
                        {" "}
                        · ketuk untuk masuk keranjang
                      </span>
                    </>
                  ) : (
                    "Memuat katalog…"
                  )}
                </span>
                <button
                  type="button"
                  className="aksi-teks ml-auto min-w-11 justify-center"
                  aria-label="Tutup daftar produk"
                  onClick={() => {
                    setPanelKatalog(false);
                    focusSearchSoon();
                  }}
                >
                  <Ikon nama="tutup" ukuran={16} />
                </button>
              </div>
              <input
                ref={katalogSearchRef}
                className="input mt-2"
                placeholder="Saring nama, merk, atau kategori…"
                aria-label="Saring daftar produk"
                value={katalogQuery}
                onChange={(e) => setKatalogQuery(e.target.value)}
                autoComplete="off"
              />
              <div className="mt-2 flex gap-2" role="tablist" aria-label="Saringan produk">
                {([["Semua", false], ["Eceran saja", true]] as const).map(([label, nilai]) => (
                  <button
                    key={label}
                    type="button"
                    role="tab"
                    aria-selected={katalogEceran === nilai}
                    className={katalogEceran === nilai ? "btn btn-primary btn-kecil" : "btn btn-kecil"}
                    onClick={() => setKatalogEceran(nilai)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
              {!katalog ? (
                <p className="flex items-center gap-2 py-8 text-sm text-ink-soft" role="status">
                  <Spinner /> Katalog belum tersedia, menyegarkan dari server…
                </p>
              ) : grupKatalog.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink-soft">
                  {katalog.products.length === 0
                    ? "Belum ada produk aktif di katalog."
                    : "Tidak ada produk yang cocok dengan saringan."}
                </p>
              ) : (
                grupKatalog.map((grup) => (
                  <section key={grup.kategori} className="py-1.5">
                    <h3 className="flex items-baseline gap-2 border-b border-line pb-1 text-[0.78rem] font-extrabold tracking-wide text-pine uppercase">
                      {grup.kategori}
                      <span className="font-semibold text-ink-soft normal-case">
                        {formatAngka(grup.produk.length)} produk
                      </span>
                    </h3>
                    <ul>
                      {grup.produk.map((product) => {
                        const diKeranjang =
                          qtyDiKeranjang.get(product.id) ?? 0;
                        const tersedia = stokTersedia(
                          product.stock_good,
                          Math.max(
                            0,
                            product.stock_held -
                              (jatahSendiri[product.id] ?? 0),
                          ),
                        );
                        const habis = tersedia <= 0;
                        const penuh = !habis && diKeranjang >= tersedia;
                        return (
                          <li key={product.id}>
                            <button
                              type="button"
                              className={`flex min-h-11 w-full items-center gap-3 border-b border-[#e3e9e4] px-1 py-1.5 text-left text-sm hover:bg-accent/5 ${fokusInset}`}
                              onClick={() =>
                                addProduct(product, { dariPanel: true })
                              }
                            >
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2">
                                  <span className="min-w-0 truncate font-semibold">
                                    {product.name}
                                  </span>
                                  {diKeranjang > 0 && (
                                    <span className="flex-none rounded bg-accent/10 px-1.5 py-0.5 text-xs font-bold whitespace-nowrap text-accent-dark">
                                      {formatAngka(diKeranjang)} di keranjang
                                    </span>
                                  )}
                                </span>
                                <span className="block text-xs text-ink-soft">
                                  {product.merk ? `${product.merk} · ` : ""}
                                  <span
                                    className={
                                      habis
                                        ? "font-bold text-danger"
                                        : tersedia <= 10
                                          ? "font-bold text-amber-800"
                                          : ""
                                    }
                                  >
                                    Tersedia {formatAngka(tersedia)}
                                    {product.stock_held > 0
                                      ? ` (tertahan pending ${formatAngka(product.stock_held)})`
                                      : ""}
                                    {habis ? " (habis)" : ""}
                                    {penuh ? " (sudah maks di keranjang)" : ""}
                                  </span>
                                </span>
                                {pesanStok[product.id] && (
                                  <span
                                    role="alert"
                                    className="block text-xs font-bold text-danger"
                                  >
                                    {pesanStok[product.id]}
                                  </span>
                                )}
                              </span>
                              <span className="flex-none font-bold">
                                {formatRupiah(product.price)}
                              </span>
                              <span
                                aria-hidden="true"
                                className="flex h-8 w-8 flex-none items-center justify-center rounded border border-line font-bold text-accent-dark"
                              >
                                +
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))
              )}
            </div>
            <div className="total-line flex flex-wrap items-center gap-3 px-4 py-3">
              <p className="text-sm">
                Keranjang{" "}
                <strong>{formatAngka(totQty)} item</strong>
                <span className="text-ink-soft"> · </span>
                <strong>{formatRupiah(total)}</strong>
              </p>
              <button
                type="button"
                className="btn btn-primary ml-auto"
                onClick={() => {
                  setPanelKatalog(false);
                  focusSearchSoon();
                }}
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      <KonfirmasiDialog
        terbuka={konfirmasiBayar}
        judul="Selesaikan transaksi?"
        keterangan="Periksa sekali lagi. Sesudah diselesaikan, stok berkurang dan struk tercetak."
        baris={[
          {
            label: "Pelanggan",
            nilai: isReseller ? `${customer.name} (Reseller)` : customer.name,
          },
          { label: "Jumlah barang", nilai: `${formatAngka(totQty)} item` },
          {
            label: "Metode bayar",
            nilai:
              METHOD_LABELS.find((m) => m.value === method)?.label ?? method,
          },
          ...(method === "tunai"
            ? [
                { label: "Uang diterima", nilai: formatRupiah(paid) },
                { label: "Kembalian", nilai: formatRupiah(change) },
              ]
            : []),
          { label: "Total bayar", nilai: formatRupiah(total), tebal: true },
        ]}
        labelKonfirmasi="Ya, selesaikan"
        labelProses="Memproses…"
        sibuk={paying}
        onBatal={() => {
          setKonfirmasiBayar(false);
          setTimeout(() => bayarRef.current?.focus(), 0);
        }}
        onKonfirmasi={() => void doCheckout()}
      />

      <KonfirmasiDialog
        terbuka={konfirmasiHapusPending !== null}
        judul="Hapus transaksi pending?"
        keterangan="Nota pending ini dibuang dan tidak bisa dilanjutkan lagi."
        baris={
          konfirmasiHapusPending
            ? [
                {
                  label: "Pelanggan",
                  nilai: konfirmasiHapusPending.customers?.name ?? "UMUM",
                },
                {
                  label: "Jumlah barang",
                  nilai: `${formatAngka(
                    (konfirmasiHapusPending.transaction_items ?? []).reduce(
                      (sum, item) => sum + item.qty,
                      0,
                    ),
                  )} item`,
                },
                {
                  label: "Total",
                  nilai: formatRupiah(konfirmasiHapusPending.total),
                  tebal: true,
                },
              ]
            : []
        }
        labelKonfirmasi="Ya, hapus pending"
        labelProses="Menghapus…"
        bahaya
        sibuk={pendingBusyId !== null}
        onBatal={() => setKonfirmasiHapusPending(null)}
        onKonfirmasi={() => {
          if (konfirmasiHapusPending)
            void deletePending(konfirmasiHapusPending);
        }}
      />

      {receipt && <Receipt settings={settings} data={receipt} />}
    </div>
  );
}
