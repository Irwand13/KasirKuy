import type { Transaction, TransactionItem } from "@/lib/types";

// Laba satu item transaksi selesai:
// (harga jual tersimpan - snapshot harga beli) x qty - diskon item.
// Kolom discount menyimpan total diskon baris (diskon per pcs x qty).
// Transaksi lama bisa berisi harga nego; transaksi baru terkunci master.
export function labaItem(
  item: Pick<TransactionItem, "price_sold" | "cost_price" | "qty" | "discount">,
): number {
  return (item.price_sold - (item.cost_price ?? 0)) * item.qty - item.discount;
}

export interface LabaProduk {
  productId: string;
  nama: string;
  qty: number;
  omzet: number;
  modal: number;
  laba: number;
}

export interface RingkasanLaba {
  // Laba kotor dari item saja (sebelum diskon total transaksi).
  labaItem: number;
  // Total diskon total transaksi selesai, dikurangkan dari laba.
  diskonTotal: number;
  // Laba bersih hari itu: labaItem - diskonTotal.
  laba: number;
  modal: number;
  perProduk: LabaProduk[];
}

// Ringkasan laba dari transaksi selesai saja (void/pending diabaikan).
// Transaksi lama sebelum fitur harga beli cost_price-nya 0, jadi
// labanya tampil apa adanya (sebesar omzet item).
export function ringkasanLaba(transactions: Transaction[]): RingkasanLaba {
  let totalLabaItem = 0;
  let diskonTotal = 0;
  let modal = 0;
  const perProduk = new Map<string, LabaProduk>();
  for (const tx of transactions) {
    if (tx.status !== "completed") continue;
    diskonTotal += tx.discount_total;
    for (const item of tx.transaction_items ?? []) {
      const laba = labaItem(item);
      totalLabaItem += laba;
      modal += (item.cost_price ?? 0) * item.qty;
      const agg = perProduk.get(item.product_id) ?? {
        productId: item.product_id,
        nama: item.product_name,
        qty: 0,
        omzet: 0,
        modal: 0,
        laba: 0,
      };
      agg.qty += item.qty;
      agg.omzet += item.subtotal;
      agg.modal += (item.cost_price ?? 0) * item.qty;
      agg.laba += laba;
      perProduk.set(item.product_id, agg);
    }
  }
  return {
    labaItem: totalLabaItem,
    diskonTotal,
    laba: totalLabaItem - diskonTotal,
    modal,
    perProduk: [...perProduk.values()].sort(
      (a, b) => b.laba - a.laba || b.omzet - a.omzet,
    ),
  };
}

// Margin per unit produk: harga jual master - harga beli.
// persen terhadap harga jual; null bila harga jual 0.
export function marginProduk(
  hargaJual: number,
  hargaBeli: number,
): { margin: number; persen: number | null } {
  const margin = hargaJual - hargaBeli;
  return {
    margin,
    persen: hargaJual > 0 ? (margin / hargaJual) * 100 : null,
  };
}
