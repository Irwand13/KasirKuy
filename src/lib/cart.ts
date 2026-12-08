export interface CartItem {
  productId: string;
  name: string;
  priceMaster: number;
  priceSold: number;
  qty: number;
  // Diskon PER SATUAN produk (per pcs), bukan total baris: harga
  // 48.000 diskon 1.000 qty 50 -> (48.000-1.000) x 50 = 2.350.000.
  discountPerUnit: number;
  // Stok fisik bagus; tertahanPending = qty ditahan nota pending
  // LAIN (jatah pending yang sedang dilanjutkan tidak dihitung).
  // Yang boleh dijual ke keranjang ini = stockGood - tertahanPending.
  stockGood: number;
  tertahanPending?: number;
}

export function stokTersediaItem(item: CartItem): number {
  return Math.max(0, item.stockGood - (item.tertahanPending ?? 0));
}

export function lineSubtotal(item: CartItem): number {
  return (item.priceMaster - item.discountPerUnit) * item.qty;
}

export function cartSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + lineSubtotal(item), 0);
}

export function cartTotal(items: CartItem[], discountTotal: number): number {
  return Math.max(0, cartSubtotal(items) - discountTotal);
}

export function cartQty(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.qty, 0);
}

export function changeAmount(paid: number, total: number): number {
  return paid - total;
}

export function isPaidEnough(paid: number, total: number): boolean {
  return paid >= total;
}

// Penjaga qty terhadap stok bagus katalog, dipakai saat menambah
// barang (pencarian/Daftar) dan saat mengubah qty (+/input), supaya
// kasir tahu saat itu juga — bukan menunggu card pembayaran.
// Qty yang diminta melebihi stok LANGSUNG DITOLAK: qty tidak berubah
// dari nilai sah sebelumnya (bukan dibatasi/diclamp ke stok maksimum)
// dan warning menyebut stok sisa berapa. Satu-satunya pengecualian:
// mengurangi qty yang masih di atas stok (mis. pending lama sesudah
// stok berubah) tetap diterima supaya kasir bisa turun ke qty sah,
// dengan pesan tetap tampil sampai qty tidak lagi melebihi stok.
export interface HasilCekQty {
  qty: number;
  pesan: string | null;
}

export function cekQtyStok(
  name: string,
  qtyDiminta: number,
  stockGood: number,
  qtySekarang = 0,
  tertahanPending = 0,
): HasilCekQty {
  // stockGood di sini stok TERSEDIA (fisik - tertahan pending lain).
  const stok = Math.max(0, Math.floor(stockGood) || 0);
  const tertahan = Math.max(0, Math.floor(tertahanPending) || 0);
  const keteranganTertahan =
    tertahan > 0 ? ` (tertahan pending ${tertahan})` : "";
  const diminta = Math.max(0, Math.floor(qtyDiminta) || 0);
  if (diminta <= stok) return { qty: diminta, pesan: null };
  if (diminta < qtySekarang)
    return {
      qty: diminta,
      pesan: `Stok ${name} sisa ${stok}${keteranganTertahan} — qty ${diminta} masih melebihi stok, kurangi sampai ${stok}.`,
    };
  return {
    qty: qtySekarang,
    pesan:
      stok === 0
        ? `Stok ${name} sisa 0${keteranganTertahan} — habis untuk transaksi baru.`
        : `Stok ${name} sisa ${stok}${keteranganTertahan}.`,
  };
}

// Nominal cepat untuk modal bayar: pas, lalu pembulatan ke atas.
export function quickCashAmounts(total: number): number[] {
  if (total <= 0) return [0];
  const steps = [1000, 5000, 10000, 50000, 100000, 500000, 1000000];
  const amounts = new Set<number>([total]);
  for (const step of steps) {
    const rounded = Math.ceil(total / step) * step;
    if (rounded > total) amounts.add(rounded);
    if (amounts.size >= 5) break;
  }
  return [...amounts].sort((a, b) => a - b).slice(0, 5);
}

// Validasi keranjang sebelum simpan pending / checkout. Mengembalikan
// pesan kesalahan pertama, atau null bila keranjang layak diproses.
// Harga terkunci ke master Produk; potongan hanya lewat diskon.
// Diskon (item + total) hanya untuk pelanggan reseller.
// Default tipe "umum" adalah pilihan aman.
export function validateCart(
  items: CartItem[],
  discountTotal: number,
  customerType: "umum" | "reseller" = "umum",
): string | null {
  const adaDiskon =
    discountTotal > 0 || items.some((item) => item.discountPerUnit > 0);
  if (adaDiskon && customerType !== "reseller")
    return "Diskon hanya berlaku untuk pelanggan reseller.";
  for (const item of items) {
    if (!Number.isInteger(item.qty) || item.qty < 1)
      return `Qty ${item.name} harus bilangan bulat minimal 1.`;
    // Penjaga terakhir di keranjang (mis. pending lama atau stok
    // berubah): qty tidak boleh melebihi stok bagus katalog.
    // Checkout server tetap memutuskan stok sebenarnya.
    if (item.qty > stokTersediaItem(item))
      return `Stok ${item.name} tidak cukup: tersedia ${stokTersediaItem(item)}${(item.tertahanPending ?? 0) > 0 ? ` (tertahan pending ${item.tertahanPending})` : ""}, qty di keranjang ${item.qty}. Kurangi qty sebelum bayar.`;
    if (item.priceMaster < 1)
      return `Harga ${item.name} belum diisi di menu Produk.`;
    if (item.priceSold !== item.priceMaster)
      return `Harga ${item.name} terkunci ke harga master. Potongan hanya lewat diskon.`;
    if (item.discountPerUnit < 0 || item.discountPerUnit > item.priceMaster)
      return `Diskon per pcs ${item.name} melebihi harga satuan.`;
  }
  if (discountTotal < 0) return "Diskon total tidak boleh negatif.";
  if (discountTotal > cartSubtotal(items))
    return "Diskon total melebihi subtotal.";
  return null;
}

// Payload RPC: kolom discount di database menyimpan TOTAL diskon
// baris (subtotal = harga x qty - discount), jadi diskon per pcs
// dikalikan qty di sini. Data lama dan laporan tetap konsisten,
// tidak perlu migrasi.
export function toRpcItems(items: CartItem[]) {
  return items.map((item) => ({
    product_id: item.productId,
    price_sold: item.priceMaster,
    qty: item.qty,
    discount: item.discountPerUnit * item.qty,
  }));
}
