export interface CartItem {
  productId: string;
  name: string;
  priceMaster: number;
  priceSold: number;
  qty: number;
  discount: number;
  stockGood: number;
}

export function lineSubtotal(item: CartItem): number {
  return item.priceMaster * item.qty - item.discount;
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
    discountTotal > 0 || items.some((item) => item.discount > 0);
  if (adaDiskon && customerType !== "reseller")
    return "Diskon hanya berlaku untuk pelanggan reseller.";
  for (const item of items) {
    if (!Number.isInteger(item.qty) || item.qty < 1)
      return `Qty ${item.name} harus bilangan bulat minimal 1.`;
    if (item.priceMaster < 1)
      return `Harga ${item.name} belum diisi di menu Produk.`;
    if (item.priceSold !== item.priceMaster)
      return `Harga ${item.name} terkunci ke harga master. Potongan hanya lewat diskon.`;
    if (item.discount < 0 || item.discount > item.priceMaster * item.qty)
      return `Diskon ${item.name} melebihi nilai item.`;
  }
  if (discountTotal < 0) return "Diskon total tidak boleh negatif.";
  if (discountTotal > cartSubtotal(items))
    return "Diskon total melebihi subtotal.";
  return null;
}

export function toRpcItems(items: CartItem[]) {
  return items.map((item) => ({
    product_id: item.productId,
    price_sold: item.priceMaster,
    qty: item.qty,
    discount: item.discount,
  }));
}
