// Keluar harus selalu sampai layar login. signOut Supabase bisa
// menggantung/gagal saat jaringan setengah mati; tombol Keluar
// lama menunggu signOut tanpa batas sehingga terasa tidak bisa
// diklik dan sesi tidak bersih. Di sini signOut berbatas waktu,
// cookie auth + penanda tab dibersihkan sendiri, aplikasi
// desktop diberi tahu supaya sesi mode offline ikut dihapus
// (antrean offline tidak disentuh), lalu pindah keras ke /login.

import { KUNCI_DETAK, KUNCI_TAB } from "./tab-sesi";

export function namaCookieAuth(cookieMentah: string): string[] {
  return cookieMentah
    .split("; ")
    .map((pair) => pair.slice(0, pair.indexOf("=")))
    .filter((nama) => nama.startsWith("sb-") && nama.includes("-auth-token"));
}

export async function denganBatasWaktu<T>(
  janji: Promise<T>,
  batasMs: number,
): Promise<T | null> {
  return Promise.race([
    janji.catch(() => null),
    new Promise<null>((selesai) => setTimeout(() => selesai(null), batasMs)),
  ]);
}

type JembatanDesktop = {
  keluarSesi?: () => Promise<unknown>;
};

export async function keluarDariAplikasi(signOut: () => Promise<unknown>) {
  await denganBatasWaktu(signOut(), 5000);
  try {
    for (const nama of namaCookieAuth(document.cookie)) {
      document.cookie = `${nama}=; Max-Age=0; Path=/`;
    }
  } catch {
    // cookie sudah bersih / tidak terbaca, lanjut
  }
  try {
    sessionStorage.removeItem(KUNCI_TAB);
    localStorage.removeItem(KUNCI_DETAK);
  } catch {
    // abaikan
  }
  try {
    const desktop = (window as unknown as { kasirDesktop?: JembatanDesktop })
      .kasirDesktop;
    if (desktop?.keluarSesi) {
      await denganBatasWaktu(desktop.keluarSesi(), 3000);
    }
  } catch {
    // bukan aplikasi desktop / jembatan tidak ada, lanjut
  }
  window.location.replace("/login");
}
