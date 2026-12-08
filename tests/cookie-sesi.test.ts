import { describe, expect, it } from "vitest";
import {
  opsiCookieSesi,
  serializeCookieSesi,
} from "../src/lib/supabase/cookie-sesi";

describe("opsiCookieSesi", () => {
  it("membuang maxAge dan expires, mempertahankan opsi lain", () => {
    const hasil = opsiCookieSesi({
      path: "/",
      sameSite: "lax" as const,
      httpOnly: false,
      maxAge: 400 * 24 * 60 * 60,
      expires: new Date("2027-01-01"),
    });
    expect(hasil).toEqual({ path: "/", sameSite: "lax", httpOnly: false });
  });

  it("meneruskan penghapusan cookie (maxAge 0) apa adanya", () => {
    const opsi = { path: "/", sameSite: "lax" as const, maxAge: 0 };
    expect(opsiCookieSesi(opsi)).toBe(opsi);
  });
});

describe("serializeCookieSesi", () => {
  it("cookie sesi tanpa Max-Age/Expires", () => {
    expect(
      serializeCookieSesi("sb-x-auth-token", "abc", {
        path: "/",
        sameSite: "lax",
      }),
    ).toBe("sb-x-auth-token=abc; Path=/; SameSite=Lax");
  });

  it("penghapusan cookie tetap membawa Max-Age=0", () => {
    expect(
      serializeCookieSesi("sb-x-auth-token", "", { path: "/", maxAge: 0 }),
    ).toBe("sb-x-auth-token=; Max-Age=0; Path=/");
  });
});
