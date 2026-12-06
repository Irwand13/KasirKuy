"use client";

// Empty state keranjang: ilustrasi garis keranjang belanja kosong yang
// bergoyang halus. Tanpa emoji; animasi mati di prefers-reduced-motion
// (lihat .keranjang-kosong-anim di globals.css).
export default function KeranjangKosong({ petunjuk }: { petunjuk: string }) {
  return (
    <div className="py-6 text-center text-ink-soft">
      <svg
        className="keranjang-kosong-anim mx-auto block"
        width="132"
        height="96"
        viewBox="0 0 132 96"
        fill="none"
        stroke="var(--color-pine)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="Keranjang kosong"
      >
        {/* gagang */}
        <path d="M8 14h14l6 12" stroke="var(--color-accent)" />
        {/* keranjang */}
        <path d="M28 26h88l-10 40H40L28 26Z" fill="rgb(23 114 69 / 0.06)" />
        {/* bilah keranjang */}
        <path d="M46 26l4 40" stroke="var(--color-line)" strokeWidth="2.5" />
        <path d="M66 26v40" stroke="var(--color-line)" strokeWidth="2.5" />
        <path d="M86 26l-4 40" stroke="var(--color-line)" strokeWidth="2.5" />
        <path d="M32 40h80" stroke="var(--color-line)" strokeWidth="2.5" />
        <path d="M36 53h72" stroke="var(--color-line)" strokeWidth="2.5" />
        {/* rangka bawah */}
        <path d="M40 66l6 10h52" />
        {/* roda */}
        <g className="keranjang-roda">
          <circle cx="50" cy="84" r="6" fill="#fff" />
          <path d="M50 80v8M46 84h8" strokeWidth="2" />
        </g>
        <g className="keranjang-roda">
          <circle cx="94" cy="84" r="6" fill="#fff" />
          <path d="M94 80v8M90 84h8" strokeWidth="2" />
        </g>
        {/* tanda kosong di dalam keranjang */}
        <circle
          cx="72"
          cy="46"
          r="7"
          stroke="var(--color-accent)"
          strokeWidth="2.5"
          strokeDasharray="3 4"
        />
      </svg>
      <span className="mt-2 block text-base font-bold text-ink">
        Keranjang masih kosong
      </span>
      <span className="mx-auto mt-1 block max-w-md text-sm">{petunjuk}</span>
    </div>
  );
}
