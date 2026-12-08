"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { KUNCI_DETAK, KUNCI_TAB, detakSegar, putuskanTab } from "@/lib/tab-sesi";

// Menjaga aturan: tab ditutup = logout, buka lagi wajib login ulang.
// Refresh/navigasi aman (id tab di sessionStorage bertahan), tab kedua
// saat tab pertama masih terbuka juga aman (detak jantungnya segar).
export default function PenjagaTab() {
  useEffect(() => {
    let idTab = sessionStorage.getItem(KUNCI_TAB);
    const tabSudahDikenal = Boolean(idTab);
    if (!idTab) {
      idTab = Math.random().toString(36).slice(2);
      sessionStorage.setItem(KUNCI_TAB, idTab);
    }

    const adaCookieAuth = document.cookie
      .split("; ")
      .some((c) => c.startsWith("sb-") && c.includes("-auth-token"));
    const keputusan = putuskanTab({
      tabSudahDikenal,
      adaCookieAuth,
      tabLainAktif: detakSegar(
        localStorage.getItem(KUNCI_DETAK),
        Date.now(),
        idTab,
      ),
    });

    if (keputusan === "logout") {
      createClient()
        .auth.signOut()
        .finally(() => {
          if (window.location.pathname !== "/login") {
            window.location.replace("/login");
          }
        });
      return;
    }

    const detak = () =>
      localStorage.setItem(
        KUNCI_DETAK,
        JSON.stringify({ id: idTab, ts: Date.now() }),
      );
    detak();
    const timer = setInterval(detak, 3_000);
    const saatTutup = () => {
      try {
        const raw = localStorage.getItem(KUNCI_DETAK);
        if (raw && (JSON.parse(raw) as { id?: string }).id === idTab) {
          localStorage.removeItem(KUNCI_DETAK);
        }
      } catch {
        // abaikan
      }
    };
    window.addEventListener("pagehide", saatTutup);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", saatTutup);
    };
  }, []);

  return null;
}
