import type { KatalogPelanggan } from "./katalog-cache";
import type { CustomerType } from "./types";

// Pelanggan baru dari pemilih pelanggan di Kasir: validasi ringkas dan
// cek nama duplikat sebelum insert, supaya kasir tidak membuat data
// ganda untuk orang yang sama.

export function rapikanNamaPelanggan(nama: string): string {
  return nama.trim().replace(/\s+/g, " ");
}

export function cariPelangganSamaNama(
  customers: KatalogPelanggan[],
  nama: string,
): KatalogPelanggan | null {
  const target = rapikanNamaPelanggan(nama).toLowerCase();
  if (!target) return null;
  return (
    customers.find(
      (c) => rapikanNamaPelanggan(c.name).toLowerCase() === target,
    ) ?? null
  );
}

export function pesanPelangganDuplikat(c: KatalogPelanggan): string {
  const tipe = c.type === "reseller" ? "Reseller" : "Umum";
  return `Pelanggan "${c.name}" sudah terdaftar (${tipe}). Pilih dari daftar di atas, tidak perlu ditambah lagi.`;
}

export interface IsianPelangganBaru {
  nama: string;
  tipe: CustomerType;
  telepon: string;
}

// Kembalikan pesan error, atau null bila isian boleh disimpan.
export function validasiPelangganBaru(
  isian: IsianPelangganBaru,
  customers: KatalogPelanggan[],
): string | null {
  const nama = rapikanNamaPelanggan(isian.nama);
  if (!nama) return "Nama pelanggan wajib diisi.";
  const sama = cariPelangganSamaNama(customers, nama);
  if (sama) return pesanPelangganDuplikat(sama);
  return null;
}

// Error insert dari server diterjemahkan ke bahasa kasir. Tulis data
// pelanggan hanya boleh owner (RLS customers_write_owner).
export function pesanGagalSimpanPelanggan(error: {
  code?: string;
  message?: string;
}): string {
  const pesan = error.message ?? "";
  if (
    error.code === "42501" ||
    /row-level security|permission denied/i.test(pesan)
  ) {
    return "Akun ini tidak boleh menambah pelanggan (hanya owner). Minta owner menambahkannya dari tab Pelanggan.";
  }
  if (error.code === "23505" || /duplicate|unique/i.test(pesan)) {
    return "Nama pelanggan itu sudah terdaftar. Pilih dari daftar di atas.";
  }
  return pesan || "Menyimpan pelanggan gagal.";
}
