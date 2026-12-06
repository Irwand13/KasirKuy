"use client";

export default function RootError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-md p-6 text-center">
        <h1 className="font-display text-xl font-extrabold tracking-tight">
          Halaman gagal dimuat
        </h1>
        <p className="mt-2 text-sm text-ink-soft">
          Server atau koneksi sedang bermasalah. Transaksi yang sudah
          tersimpan tidak hilang. Periksa internet toko, lalu coba lagi.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="btn btn-primary mt-4 w-full"
        >
          Coba Lagi
        </button>
      </div>
    </main>
  );
}
