import { requireOwner } from "@/lib/auth";
import {
  JENDELA_PENJUALAN_HARI,
  supplierTerakhirPerProduk,
  totalTerjualPerProduk,
} from "@/lib/saran-order";
import { createClient } from "@/lib/supabase/server";
import { ambilTahananPending } from "@/lib/stok-pending";
import type { Product, StockMovement } from "@/lib/types";
import StokClient from "./StokClient";

const UKURAN_HALAMAN = 1000;

interface BarisPenerimaan {
  product_id: string;
  created_at: string;
  stock_receipts: {
    receipt_date: string;
    suppliers: { name: string } | null;
  } | null;
}

export default async function StokPage() {
  await requireOwner();
  const supabase = await createClient();
  // Awal jendela penjualan untuk saran order: 30 hari terakhir.
  const sejak = new Date(
    Date.now() - JENDELA_PENJUALAN_HARI * 24 * 60 * 60 * 1000,
  ).toISOString();

  const [produkRes, mutasiRes, terjualRes, penerimaanRes, tertahan] =
    await Promise.all([
      supabase
        .from("products")
        .select("*, categories(name)")
        .eq("is_active", true)
        .order("name")
        .limit(2000),
      // Mutasi hanya barang masuk + buka eceran (penjualan di Riwayat).
      supabase
        .from("stock_movements")
        .select("*, products(name), profiles:profiles!stock_movements_user_id_fkey(name)")
        .in("type", ["in", "buka_eceran_keluar", "buka_eceran_masuk"])
        .order("created_at", { ascending: false })
        .limit(50),
      // Penjualan selesai 30 hari terakhir per baris item, untuk laju
      // jual saran order. Diambil per halaman sampai habis.
      (async () => {
        const items: { product_id: string; qty: number }[] = [];
        for (let mulai = 0; ; mulai += UKURAN_HALAMAN) {
          const res = await supabase
            .from("transaction_items")
            .select("product_id, qty, transactions!inner(status, completed_at)")
            .eq("transactions.status", "completed")
            .gte("transactions.completed_at", sejak)
            .range(mulai, mulai + UKURAN_HALAMAN - 1);
          if (res.error) return { items, error: res.error };
          const baris = (res.data ?? []) as {
            product_id: string;
            qty: number;
          }[];
          items.push(...baris);
          if (baris.length < UKURAN_HALAMAN) break;
        }
        return { items, error: null };
      })(),
      // Penerimaan supplier paling baru per produk: mutasi barang masuk
      // yang terhubung ke stock_receipts, urut terbaru. Cukup ambil
      // 5000 baris terakhir; produk yang penerimaan terakhirnya lebih
      // lama dari itu suppliernya tampil kosong.
      supabase
        .from("stock_movements")
        .select(
          "product_id, created_at, stock_receipts(receipt_date, suppliers(name))",
        )
        .not("receipt_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(5000),
      ambilTahananPending(supabase),
    ]);

  const penerimaan = (penerimaanRes.data ?? []) as unknown as BarisPenerimaan[];
  const supplierTerakhir = supplierTerakhirPerProduk(
    penerimaan.flatMap((b) => {
      const nama = b.stock_receipts?.suppliers?.name;
      if (!nama) return [];
      return [
        {
          productId: b.product_id,
          namaSupplier: nama,
          // Tanggal penerimaan menentukan urutan; created_at mutasi
          // untuk tanggal lampau dicatat tengah hari tanggal itu,
          // jadi keduanya sejalan. Pakai receipt_date bila ada.
          waktu: b.stock_receipts?.receipt_date ?? b.created_at,
        },
      ];
    }),
  );

  return (
    <StokClient
      initialProducts={(produkRes.data ?? []) as Product[]}
      initialMovements={(mutasiRes.data ?? []) as StockMovement[]}
      initialTerjual={totalTerjualPerProduk(terjualRes.items)}
      initialSupplierTerakhir={supplierTerakhir}
      initialTertahan={tertahan}
      initialError={
        produkRes.error?.message ??
        mutasiRes.error?.message ??
        terjualRes.error?.message ??
        penerimaanRes.error?.message ??
        null
      }
    />
  );
}
