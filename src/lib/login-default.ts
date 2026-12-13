// Kolom login mulai kosong saat pertama kali dibuka. Email terakhir
// yang berhasil login di perangkat ini boleh terisi lagi; kata
// sandi tidak pernah diisi atau ditanam di mana pun.
export const KUNCI_EMAIL_TERAKHIR = "kasirkuy-email-terakhir";

export function pilihEmailLogin(terakhir: string | null | undefined): string {
  return terakhir?.trim() ?? "";
}
