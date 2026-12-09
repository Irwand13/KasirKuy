"use client";

import { useEffect, useState } from "react";

// Indikator online/offline kecil di pojok kanan atas. Berubah
// langsung dari peristiwa online/offline browser, ditambah cek
// berkala ringan ke server sendiri supaya wifi tersambung tapi
// internet mati tetap terbaca Offline (navigator.onLine saja
// menganggap wifi tersambung = online). Kecil, tidak bisa diklik,
// tidak menutupi tombol Bayar/nota di bawah.
export default function IndikatorKoneksi() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let berhenti = false;
    async function cekServer() {
      if (!navigator.onLine) {
        if (!berhenti) setOnline(false);
        return;
      }
      try {
        await fetch(`${window.location.origin}/login`, {
          method: "HEAD",
          cache: "no-store",
        });
        if (!berhenti) setOnline(true);
      } catch {
        if (!berhenti) setOnline(false);
      }
    }
    const saatOnline = () => void cekServer();
    const saatOffline = () => setOnline(false);
    setOnline(navigator.onLine);
    void cekServer();
    window.addEventListener("online", saatOnline);
    window.addEventListener("offline", saatOffline);
    const timer = setInterval(() => void cekServer(), 30000);
    return () => {
      berhenti = true;
      window.removeEventListener("online", saatOnline);
      window.removeEventListener("offline", saatOffline);
      clearInterval(timer);
    };
  }, []);

  return (
    <span
      role="status"
      aria-label={online ? "Koneksi online" : "Koneksi offline"}
      className="pointer-events-none fixed right-2 z-40 flex items-center gap-1.5 rounded-full border border-line bg-panel/90 px-2 py-0.5 text-[11px] font-medium shadow-sm backdrop-blur"
      style={{ top: "calc(env(safe-area-inset-top, 0px) + 8px)" }}
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${online ? "bg-accent" : "bg-danger"}`}
      />
      {online ? "Online" : "Offline"}
    </span>
  );
}
