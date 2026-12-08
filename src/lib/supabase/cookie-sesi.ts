// Cookie auth dibuat cookie sesi (tanpa maxAge/expires): menutup browser
// mengakhiri sesi, membuka lagi wajib login ulang. Refresh tetap login.
// @supabase/ssr memaksa maxAge 400 hari di setItem-nya, jadi masa berlaku
// dibuang di setAll kita. Penghapusan cookie (maxAge 0) diteruskan apa
// adanya supaya logout tetap bisa membersihkan cookie.
export function opsiCookieSesi<T extends { maxAge?: number; expires?: Date }>(
  options: T,
): T {
  if (options.maxAge === 0) return options;
  const hasil = { ...options };
  delete hasil.maxAge;
  delete hasil.expires;
  return hasil;
}

type OpsiSerialize = {
  maxAge?: number;
  expires?: Date;
  path?: string;
  domain?: string;
  sameSite?: boolean | "lax" | "strict" | "none";
  secure?: boolean;
};

export function serializeCookieSesi(
  name: string,
  value: string,
  options: OpsiSerialize,
): string {
  let hasil = `${name}=${value}`;
  if (options.maxAge != null) hasil += `; Max-Age=${options.maxAge}`;
  if (options.expires) hasil += `; Expires=${options.expires.toUTCString()}`;
  hasil += `; Path=${options.path ?? "/"}`;
  if (options.domain) hasil += `; Domain=${options.domain}`;
  if (options.sameSite) {
    const sameSite =
      options.sameSite === true
        ? "Strict"
        : options.sameSite.charAt(0).toUpperCase() + options.sameSite.slice(1);
    hasil += `; SameSite=${sameSite}`;
  }
  if (options.secure) hasil += "; Secure";
  return hasil;
}
