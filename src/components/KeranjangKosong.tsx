"use client";

// Empty state keranjang: ilustrasi garis keranjang belanja sederhana,
// bergoyang halus seperti didorong pelan. Tanpa emoji; animasi mati di
// prefers-reduced-motion (lihat .keranjang-kosong-anim di globals.css).
export default function KeranjangKosong({ petunjuk }: { petunjuk: string }) {
  return (
    <div className="py-6 text-center text-ink-soft">
      <svg
        className="keranjang-kosong-anim mx-auto block h-auto w-[168px]"
        width="168"
        height="118"
        viewBox="0 0 168 118"
        fill="none"
        stroke="var(--color-pine)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="Keranjang kosong"
      >
        {/* gagang */}
        <path d="M10 20h16l7 14" stroke="var(--color-accent)" />
        {/* keranjang */}
        <path d="M33 34h102l-11 44H46L33 34Z" fill="rgb(23 114 69 / 0.06)" />
        {/* bilah keranjang */}
        <path d="M54 34l4.5 44" stroke="var(--color-line)" strokeWidth="2.5" />
        <path d="M78 34v44" stroke="var(--color-line)" strokeWidth="2.5" />
        <path d="M102 34l-4.5 44" stroke="var(--color-line)" strokeWidth="2.5" />
        <path d="M38 49h92" stroke="var(--color-line)" strokeWidth="2.5" />
        <path d="M42 64h84" stroke="var(--color-line)" strokeWidth="2.5" />
        {/* rangka bawah */}
        <path d="M46 78l7 11h60" />
        {/* roda */}
        <g className="keranjang-roda">
          <circle cx="58" cy="98" r="6.5" fill="#fff" />
          <path d="M58 93.5v9M53.5 98h9" strokeWidth="2" />
        </g>
        <g className="keranjang-roda">
          <circle cx="108" cy="98" r="6.5" fill="#fff" />
          <path d="M108 93.5v9M103.5 98h9" strokeWidth="2" />
        </g>
      </svg>
      <span className="mt-2 block text-base font-bold text-ink">
        Keranjang masih kosong
      </span>
      <span className="mx-auto mt-1 block max-w-md text-sm leading-snug">{petunjuk}</span>
    </div>
  );
}
