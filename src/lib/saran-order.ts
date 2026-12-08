// Peringatan stok menipis + saran order berdasarkan laju penjualan.
//
// Dasar hitung: total qty terjual dari transaksi completed selama
// jendela pengamatan (30 hari terakhir). Laju jual per hari =
// terjual / jendela. Perkiraan hari sampai habis = stok baik / laju.
// Produk masuk daftar peringatan bila perkiraan habisnya <= horizon
// order (14 hari) — stok 0 yang masih laku otomatis masuk karena
// hari sampai habisnya 0. Saran qty order = kebutuhan horizon
// (laju x 14 hari) dikurangi stok baik saat ini, dibulatkan ke atas,
// minimal 1. Produk tanpa penjualan dalam jendela tidak disarankan:
// tidak ada laju untuk dihitung, dan stok diam bukan alasan order.

export const JENDELA_PENJUALAN_HARI = 30;
export const HORIZON_ORDER_HARI = 14;

export interface MasukanSaranOrder {
  productId: string;
  nama: string;
  merk?: string | null;
  // Stok fisik bagus; stokTertahan = ditahan nota pending.
  // Perkiraan habis + saran order memakai stok TERSEDIA
  // (fisik - tertahan), karena yang tertahan tidak bisa dijual lagi.
  stokBaik: number;
  stokTertahan?: number;
  // Total qty terjual (transaksi completed) dalam jendela pengamatan.
  terjual: number;
  supplierTerakhir?: string | null;
}

export interface SaranOrder {
  productId: string;
  nama: string;
  merk: string | null;
  stokBaik: number;
  stokTertahan: number;
  stokTersedia: number;
  terjual: number;
  lajuPerHari: number;
  // 0 berarti stok sudah habis padahal masih laku.
  hariSampaiHabis: number;
  saranQty: number;
  supplierTerakhir: string | null;
}

export interface OpsiSaranOrder {
  jendelaHari?: number;
  horizonHari?: number;
}

// Daftar saran order urut paling mendesak (hari sampai habis terkecil;
// seri diurutkan stok terkecil lalu nama).
export function hitungSaranOrder(
  masukan: MasukanSaranOrder[],
  opsi: OpsiSaranOrder = {},
): SaranOrder[] {
  const jendela = opsi.jendelaHari ?? JENDELA_PENJUALAN_HARI;
  const horizon = opsi.horizonHari ?? HORIZON_ORDER_HARI;
  const hasil: SaranOrder[] = [];
  for (const m of masukan) {
    if (m.terjual <= 0) continue;
    const stokBaik = Math.max(0, m.stokBaik);
    const stokTertahan = Math.max(0, m.stokTertahan ?? 0);
    const stokTersedia = Math.max(0, stokBaik - stokTertahan);
    const lajuPerHari = m.terjual / jendela;
    const hariSampaiHabis = stokTersedia / lajuPerHari;
    if (hariSampaiHabis > horizon) continue;
    const kebutuhan = lajuPerHari * horizon;
    const saranQty = Math.max(1, Math.ceil(kebutuhan - stokTersedia));
    hasil.push({
      productId: m.productId,
      nama: m.nama,
      merk: m.merk ?? null,
      stokBaik,
      stokTertahan,
      stokTersedia,
      terjual: m.terjual,
      lajuPerHari,
      hariSampaiHabis,
      saranQty,
      supplierTerakhir: m.supplierTerakhir ?? null,
    });
  }
  return hasil.sort(
    (a, b) =>
      a.hariSampaiHabis - b.hariSampaiHabis ||
      a.stokTersedia - b.stokTersedia ||
      a.nama.localeCompare(b.nama),
  );
}

// Total qty terjual per produk dari baris transaction_items transaksi
// completed dalam jendela pengamatan.
export function totalTerjualPerProduk(
  items: { product_id: string; qty: number }[],
): Record<string, number> {
  const total: Record<string, number> = {};
  for (const item of items) {
    total[item.product_id] = (total[item.product_id] ?? 0) + item.qty;
  }
  return total;
}

// Supplier dari penerimaan barang (stock_receipts) paling baru per
// produk. Baris boleh datang urutan apa pun; yang dipakai yang
// waktunya paling akhir (perbandingan string ISO/tanggal).
export function supplierTerakhirPerProduk(
  baris: { productId: string; namaSupplier: string; waktu: string }[],
): Record<string, string> {
  const terbaru = new Map<string, { namaSupplier: string; waktu: string }>();
  for (const b of baris) {
    const lama = terbaru.get(b.productId);
    if (!lama || b.waktu > lama.waktu) {
      terbaru.set(b.productId, {
        namaSupplier: b.namaSupplier,
        waktu: b.waktu,
      });
    }
  }
  const hasil: Record<string, string> = {};
  for (const [productId, v] of terbaru) hasil[productId] = v.namaSupplier;
  return hasil;
}
