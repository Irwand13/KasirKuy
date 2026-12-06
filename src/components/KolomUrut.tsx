"use client";

import { useState } from "react";
import {
  klikUrutan,
  type ArahUrutan,
  type Urutan,
} from "@/lib/urutan";

// State urutan satu tabel: kolom aktif + arah, klik membalik arah.
export function useUrutan<K extends string>(awal: Urutan<K> | null = null) {
  const [urutan, setUrutan] = useState<Urutan<K> | null>(awal);
  function klik(kolom: K, arahAwal: ArahUrutan = "naik") {
    setUrutan((sekarang) => klikUrutan(sekarang, kolom, arahAwal));
  }
  return { urutan, setUrutan, klik };
}

// Header kolom yang bisa diklik untuk mengurutkan. Panah tampil tegas
// di kolom aktif, samar di kolom lain sebagai petunjuk bisa diklik.
export function ThUrut<K extends string>({
  label,
  kolom,
  urutan,
  onKlik,
  arahAwal = "naik",
  className = "",
  style,
}: {
  label: string;
  kolom: K;
  urutan: Urutan<K> | null;
  onKlik: (kolom: K, arahAwal?: ArahUrutan) => void;
  arahAwal?: ArahUrutan;
  className?: string;
  style?: React.CSSProperties;
}) {
  const aktif = urutan?.kolom === kolom;
  const naik = urutan?.arah === "naik";
  return (
    <th
      className={className}
      style={style}
      aria-sort={aktif ? (naik ? "ascending" : "descending") : undefined}
    >
      <button
        type="button"
        className={`th-urut ${aktif ? "th-urut--aktif" : ""}`}
        title={`Urutkan menurut ${label.toLowerCase()}`}
        onClick={() => onKlik(kolom, arahAwal)}
      >
        <span>{label}</span>
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="th-urut__panah"
          style={
            aktif && !naik ? { transform: "rotate(180deg)" } : undefined
          }
        >
          {aktif ? (
            <path d="M12 19V5m-6 6 6-6 6 6" />
          ) : (
            <>
              <path d="m8 9 4-4 4 4" />
              <path d="m8 15 4 4 4-4" />
            </>
          )}
        </svg>
      </button>
    </th>
  );
}
