export interface BarisBelanja {
  customer_id: string | null;
  total: number;
}

// Total belanja per pelanggan dari transaksi selesai saja; void dan
// pending tidak masuk karena query-nya menyaring status completed.
export function totalBelanjaPerPelanggan(
  baris: BarisBelanja[],
): Record<string, number> {
  const hasil: Record<string, number> = {};
  for (const b of baris) {
    if (!b.customer_id) continue;
    hasil[b.customer_id] = (hasil[b.customer_id] ?? 0) + (b.total ?? 0);
  }
  return hasil;
}

export interface KlienTransaksi {
  from: (tabel: string) => {
    select: (kolom: string) => {
      eq: (
        kolom: string,
        nilai: string,
      ) => {
        not: (
          kolom: string,
          operator: string,
          nilai: null,
        ) => {
          order: (
            kolom: string,
            opsi: { ascending: boolean },
          ) => {
            range: (
              dari: number,
              sampai: number,
            ) => PromiseLike<{
              data: BarisBelanja[] | null;
              error: { message: string } | null;
            }>;
          };
        };
      };
    };
  };
}

const UKURAN_HALAMAN = 1000;

// Ambil semua transaksi selesai berhalaman supaya totalnya utuh walau
// transaksinya sudah lebih dari batas satu query PostgREST.
export async function ambilTotalBelanja(
  supabase: KlienTransaksi,
): Promise<{ total: Record<string, number>; error: string | null }> {
  const semua: BarisBelanja[] = [];
  for (let dari = 0; ; dari += UKURAN_HALAMAN) {
    const { data, error } = await supabase
      .from("transactions")
      .select("customer_id, total")
      .eq("status", "completed")
      .not("customer_id", "is", null)
      .order("created_at", { ascending: true })
      .range(dari, dari + UKURAN_HALAMAN - 1);
    if (error) return { total: {}, error: error.message };
    semua.push(...(data ?? []));
    if (!data || data.length < UKURAN_HALAMAN) break;
  }
  return { total: totalBelanjaPerPelanggan(semua), error: null };
}
