// Bawaan kolom login: akun toko yang dipakai sehari-hari, supaya
// kasir tinggal isi kata sandi. Kata sandi tidak pernah diisi
// atau ditanam di mana pun. Email terakhir yang berhasil login
// di perangkat ini didahulukan dari bawaan.
export const EMAIL_LOGIN_BAWAAN = "admin@elsea.com";
export const KUNCI_EMAIL_TERAKHIR = "kasirkuy-email-terakhir";

export function pilihEmailLogin(terakhir: string | null | undefined): string {
  const bersih = terakhir?.trim();
  return bersih ? bersih : EMAIL_LOGIN_BAWAAN;
}
