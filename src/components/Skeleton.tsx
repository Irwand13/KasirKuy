// Potongan skeleton untuk loading.tsx per halaman, menyerupai bentuk
// halaman aslinya. Animasi pulse dimatikan oleh prefers-reduced-motion
// di globals.css.
export function SkeletonBar({ className = "" }: { className?: string }) {
  return (
    <div className={`animate-pulse rounded-md bg-line/60 ${className}`} />
  );
}

export function SkeletonHeader({ tombol = 1 }: { tombol?: number }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-2">
        <SkeletonBar className="h-7 w-48" />
        <SkeletonBar className="h-4 w-72 max-w-full" />
      </div>
      <div className="flex gap-2">
        {Array.from({ length: tombol }).map((_, i) => (
          <SkeletonBar key={i} className="h-10 w-32" />
        ))}
      </div>
    </div>
  );
}

export function SkeletonTable({ baris = 6 }: { baris?: number }) {
  return (
    <div className="card space-y-2.5 p-4">
      <SkeletonBar className="h-5 w-full" />
      {Array.from({ length: baris }).map((_, i) => (
        <SkeletonBar
          key={i}
          className={`h-4 ${i % 3 === 0 ? "w-11/12" : i % 3 === 1 ? "w-full" : "w-4/5"}`}
        />
      ))}
    </div>
  );
}

export function SkeletonCards({ jumlah = 4 }: { jumlah?: number }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: jumlah }).map((_, i) => (
        <div key={i} className="card space-y-2 px-4 py-3">
          <SkeletonBar className="h-3 w-20" />
          <SkeletonBar className="h-7 w-28" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonForm({ kolom = 2 }: { kolom?: number }) {
  return (
    <div className="card mb-4 space-y-3 px-4 py-4">
      <SkeletonBar className="h-5 w-44" />
      <div
        className={`grid grid-cols-1 gap-3 ${kolom === 2 ? "sm:grid-cols-2" : ""}`}
      >
        {Array.from({ length: kolom * 2 }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <SkeletonBar className="h-3 w-24" />
            <SkeletonBar className="h-10 w-full" />
          </div>
        ))}
      </div>
      <SkeletonBar className="h-10 w-40" />
    </div>
  );
}

export function MemuatLabel() {
  return (
    <p className="mt-3 text-sm text-ink-soft" role="status">
      Memuat data...
    </p>
  );
}
