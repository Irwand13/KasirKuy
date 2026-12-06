// Ubah error Supabase/jaringan menjadi pesan yang bisa dipahami kasir.
// Error bisnis dari RPC (stok kurang, dll.) diteruskan apa adanya karena
// pesannya memang ditulis untuk pengguna.
export function pesanError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : String(err ?? "");
  if (
    /failed to fetch|fetch failed|network|load failed|timed out|timeout|abort/i.test(
      message,
    )
  ) {
    return "Koneksi ke server gagal. Periksa internet toko, lalu coba lagi. Data yang belum tersimpan tidak hilang dari layar ini.";
  }
  if (/jwt expired|invalid.*token|not authenticated|tidak terautentikasi/i.test(message)) {
    return "Sesi login sudah berakhir. Keluar lalu masuk lagi.";
  }
  return message || "Terjadi kesalahan. Coba lagi.";
}
