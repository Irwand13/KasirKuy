// Aturan tab ditutup = logout. Tab yang sudah dikenal (id di
// sessionStorage, bertahan saat refresh/navigasi) selalu lanjut.
// Tab baru hanya memaksa logout bila masih ada cookie auth tetapi
// tidak ada tab lain yang hidup (detak jantungnya segar) — artinya
// tab sebelumnya sudah ditutup. Tab kedua saat tab pertama masih
// terbuka tidak mengganggu sesi.
export const KUNCI_TAB = "kasirkuy:tab-id";
export const KUNCI_DETAK = "kasirkuy:tab-aktif";
export const DETAK_SEGAR_MS = 8_000;

export function putuskanTab(input: {
  tabSudahDikenal: boolean;
  adaCookieAuth: boolean;
  tabLainAktif: boolean;
}): "lanjut" | "logout" {
  if (input.tabSudahDikenal) return "lanjut";
  if (!input.adaCookieAuth) return "lanjut";
  if (input.tabLainAktif) return "lanjut";
  return "logout";
}

export function detakSegar(
  raw: string | null,
  sekarang: number,
  idSendiri: string,
): boolean {
  if (!raw) return false;
  try {
    const d = JSON.parse(raw) as { id?: string; ts?: number };
    return Boolean(
      d.id &&
        d.id !== idSendiri &&
        typeof d.ts === "number" &&
        sekarang - d.ts < DETAK_SEGAR_MS,
    );
  } catch {
    return false;
  }
}
