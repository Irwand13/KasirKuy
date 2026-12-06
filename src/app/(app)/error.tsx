"use client";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="card mx-auto max-w-md p-6 text-center">
      <h1 className="font-display text-xl font-extrabold tracking-tight">
        Halaman gagal dimuat
      </h1>
      <p className="mt-2 text-sm text-ink-soft">
        Server atau koneksi sedang bermasalah. Data yang sudah tersimpan
        tidak hilang. Periksa internet toko, lalu coba lagi — atau pilih menu
        lain di samping.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="btn btn-primary mt-4 w-full"
      >
        Coba Lagi
      </button>
    </div>
  );
}
