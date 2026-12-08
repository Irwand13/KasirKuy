"use client";

import { useCallback, useEffect, useState } from "react";
import AntreanCetakCard from "@/components/AntreanCetakCard";
import Ikon from "@/components/Ikon";
import { createClient } from "@/lib/supabase/client";

// Tombol melayang Antrean Cetak, tampil di semua halaman aplikasi.
// Klik membuka panel kartu antrean nota dari kanan; lencana angka
// menunjukkan titipan yang masih menunggu dicetak.
export default function TombolAntreanCetak() {
  const [terbuka, setTerbuka] = useState(false);
  const [menunggu, setMenunggu] = useState(0);

  const hitung = useCallback(async () => {
    const supabase = createClient();
    const { count, error } = await supabase
      .from("print_jobs")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    if (!error && count !== null) setMenunggu(count);
  }, []);

  useEffect(() => {
    void hitung();
    const interval = setInterval(() => void hitung(), 10000);
    return () => clearInterval(interval);
  }, [hitung]);

  useEffect(() => {
    if (!terbuka) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTerbuka(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [terbuka]);

  return (
    <>
      <button
        type="button"
        onClick={() => setTerbuka(true)}
        className="fixed right-4 bottom-20 z-40 lg:bottom-4 flex min-h-11 items-center gap-2 rounded-full bg-pine px-4 py-2.5 text-sm font-bold text-white shadow-lg hover:bg-pine-deep"
        aria-label="Buka antrean cetak di toko"
      >
        <Ikon nama="cetak" ukuran={18} />
        Antrean Cetak
        {menunggu > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1 text-xs font-extrabold text-ink">
            {menunggu}
          </span>
        )}
      </button>

      {terbuka && (
        <div
          className="panel-katalog-latar"
          role="dialog"
          aria-modal="true"
          aria-label="Antrean cetak di toko"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setTerbuka(false);
          }}
        >
          <div className="panel-katalog">
            <AntreanCetakCard onTutup={() => setTerbuka(false)} />
          </div>
        </div>
      )}
    </>
  );
}
