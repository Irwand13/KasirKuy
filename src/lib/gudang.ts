import type { Product } from "@/lib/types";

// Batas stok menipis: stok good segini atau kurang masuk daftar peringatan.
export const BATAS_STOK_MENIPIS = 10;

// Selisih opname sebesar ini atau lebih wajib konfirmasi sebelum disimpan.
export const BATAS_KONFIRMASI_OPNAME = 50;

export interface RingkasanStok {
  totalProduk: number;
  totalGood: number;
  totalBad: number;
  nilaiStok: number;
  nilaiModal: number;
}

// Ringkasan gudang dari produk aktif: jumlah produk, total stok good/bad,
// nilai stok (harga jual master x stok good), dan nilai modal
// (harga beli x stok good).
export function ringkasanStok(products: Product[]): RingkasanStok {
  let totalGood = 0;
  let totalBad = 0;
  let nilaiStok = 0;
  let nilaiModal = 0;
  for (const p of products) {
    totalGood += p.stock_good;
    totalBad += p.stock_bad;
    nilaiStok += p.price * p.stock_good;
    nilaiModal += (p.cost_price ?? 0) * p.stock_good;
  }
  return {
    totalProduk: products.length,
    totalGood,
    totalBad,
    nilaiStok,
    nilaiModal,
  };
}

// Produk yang stok good-nya menipis, urut dari yang paling sedikit.
export function stokMenipis(
  products: Product[],
  batas: number = BATAS_STOK_MENIPIS,
): Product[] {
  return products
    .filter((p) => p.stock_good <= batas)
    .sort((a, b) => a.stock_good - b.stock_good || a.name.localeCompare(b.name));
}

// Selisih opname: positif berarti fisik lebih banyak dari catatan sistem,
// negatif berarti fisik lebih sedikit. Nilai ini yang dikirim sebagai qty
// koreksi ke adjust_stock.
export function selisihOpname(stokSistem: number, stokFisik: number): number {
  return stokFisik - stokSistem;
}

export function perluKonfirmasiOpname(selisih: number): boolean {
  return Math.abs(selisih) >= BATAS_KONFIRMASI_OPNAME;
}
