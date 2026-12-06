"use client";

import { useEffect, useRef } from "react";
import Spinner from "@/components/Spinner";

export interface BarisKonfirmasi {
  label: string;
  nilai: string;
  tebal?: boolean;
  merah?: boolean;
}

// Dialog konfirmasi bersama untuk aksi krusial (bayar, simpan barang
// masuk, buka eceran, void, opname, hapus, nonaktifkan). Satu bahasa
// visual dengan panel kasir/modal pembayaran: lembar nota, rincian
// berpemimpin titik, total bergaris ganda. Di HP jadi bottom sheet.
// Batal (tombol, klik luar, Esc) tidak menjalankan apa pun; selama
// proses berjalan semua tombol mati agar tidak dobel klik.
export default function KonfirmasiDialog({
  terbuka,
  judul,
  keterangan,
  baris = [],
  catatan,
  labelKonfirmasi,
  labelProses = "Memproses…",
  bahaya = false,
  sibuk = false,
  onBatal,
  onKonfirmasi,
}: {
  terbuka: boolean;
  judul: string;
  keterangan?: string;
  baris?: BarisKonfirmasi[];
  catatan?: string;
  labelKonfirmasi: string;
  labelProses?: string;
  bahaya?: boolean;
  sibuk?: boolean;
  onBatal: () => void;
  onKonfirmasi: () => void;
}) {
  const tombolKonfirmasiRef = useRef<HTMLButtonElement | null>(null);
  const tombolBatalRef = useRef<HTMLButtonElement | null>(null);
  const sibukRef = useRef(sibuk);
  sibukRef.current = sibuk;
  const onBatalRef = useRef(onBatal);
  onBatalRef.current = onBatal;

  useEffect(() => {
    if (!terbuka) return;
    // Aksi berbahaya: fokus awal di Batal agar Enter tidak sengaja
    // mengeksekusi. Aksi biasa: fokus di tombol konfirmasi.
    const target = bahaya
      ? tombolBatalRef.current
      : tombolKonfirmasiRef.current;
    target?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        // Jebakan fokus: Tab berputar di antara Batal dan konfirmasi.
        const tombol = [tombolBatalRef.current, tombolKonfirmasiRef.current].filter(
          (t): t is HTMLButtonElement => !!t && !t.disabled,
        );
        if (tombol.length === 0) return;
        const aktif = document.activeElement;
        const idx = tombol.indexOf(aktif as HTMLButtonElement);
        e.preventDefault();
        const berikut = e.shiftKey
          ? tombol[(idx <= 0 ? tombol.length : idx) - 1]
          : tombol[(idx + 1) % tombol.length];
        berikut.focus();
        return;
      }
      if (e.key === "Escape" && !sibukRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onBatalRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [terbuka, bahaya]);

  if (!terbuka) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/45 md:items-center md:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !sibuk) onBatal();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={judul}
        className="sheet w-full max-w-md rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-b-[7px] md:pb-5"
      >
        <h2 className="font-display text-lg leading-tight font-extrabold">{judul}</h2>
        {keterangan && (
          <p className="pt-1 text-sm text-ink-soft">{keterangan}</p>
        )}

        {baris.length > 0 && (
          <div className="mt-3 border-t border-dashed border-line pt-3">
            {baris.map((b, i) => (
              <div
                key={`${b.label}-${i}`}
                className={`flex items-baseline py-0.5 ${
                  b.tebal ? "total-line mt-2 pt-2.5" : ""
                }`}
              >
                <span
                  className={`text-sm ${
                    b.tebal ? "font-bold" : "font-semibold text-ink-soft"
                  }`}
                >
                  {b.label}
                </span>
                <span className="nota-leader" aria-hidden="true" />
                <span
                  className={`text-right tabular-nums ${
                    b.tebal
                      ? "font-display text-2xl font-extrabold tracking-tight text-pine"
                      : "font-bold"
                  } ${b.merah ? "text-danger" : ""}`}
                >
                  {b.nilai}
                </span>
              </div>
            ))}
          </div>
        )}

        {catatan && (
          <p className="mt-3 rounded-md border border-amber-warn/50 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-warn">
            {catatan}
          </p>
        )}

        <div className="mt-4 flex items-center gap-2">
          <button
            ref={tombolBatalRef}
            type="button"
            className="aksi-teks px-3"
            disabled={sibuk}
            onClick={onBatal}
          >
            Batal
          </button>
          <button
            ref={tombolKonfirmasiRef}
            type="button"
            className={`btn flex-1 ${bahaya ? "btn-danger" : "btn-primary"}`}
            style={{
              minHeight: 52,
              padding: "0.8rem 1rem",
              fontSize: "1.05rem",
            }}
            disabled={sibuk}
            onClick={onKonfirmasi}
          >
            {sibuk ? (
              <>
                <Spinner /> {labelProses}
              </>
            ) : (
              labelKonfirmasi
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
