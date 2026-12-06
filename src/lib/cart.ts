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
  return item.priceSold * item.qty - item.discount;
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

export function toRpcItems(items: CartItem[]) {
  return items.map((item) => ({
    product_id: item.productId,
    price_sold: item.priceSold,
    qty: item.qty,
    discount: item.discount,
  }));
}
