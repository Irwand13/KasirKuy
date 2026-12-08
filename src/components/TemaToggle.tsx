"use client";

import { useEffect, useState } from "react";
import Ikon from "@/components/Ikon";

// Tombol ganti mode terang/gelap. Kelas .dark di <html> membalik
// token warna di globals.css; pilihan disimpan per perangkat.
// Skrip kecil di layout memasang kelasnya sebelum halaman tampil,
// jadi tidak ada kedip terang saat mode gelap aktif.
export default function TemaToggle({
  varian = "sidebar",
}: {
  varian?: "sidebar" | "kop";
}) {
  const [gelap, setGelap] = useState(false);

  useEffect(() => {
    setGelap(document.documentElement.classList.contains("dark"));
  }, []);

  function ganti() {
    const berikut = !gelap;
    setGelap(berikut);
    document.documentElement.classList.toggle("dark", berikut);
    try {
      localStorage.setItem("kasirkuy-tema", berikut ? "gelap" : "terang");
    } catch {
      // Penyimpanan penuh/diblokir: tema tetap jalan sesi ini.
    }
  }

  const label = gelap ? "Mode terang" : "Mode gelap";
  if (varian === "kop") {
    return (
      <button
        type="button"
        onClick={ganti}
        aria-label={label}
        title={label}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-white/85 hover:bg-white/10 hover:text-white"
      >
        <Ikon nama={gelap ? "matahari" : "bulan"} ukuran={19} />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={ganti}
      aria-label={label}
      className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white"
    >
      <Ikon nama={gelap ? "matahari" : "bulan"} ukuran={19} />
      {label}
    </button>
  );
}
