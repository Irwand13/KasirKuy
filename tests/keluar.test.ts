import { describe, expect, it } from "vitest";
import { denganBatasWaktu, namaCookieAuth } from "../src/lib/keluar";

describe("logout mode online", () => {
  it("cookie auth Supabase dikenali untuk dibersihkan", () => {
    expect(
      namaCookieAuth(
        "sb-abc-auth-token=xyz; tema=terang; sb-abc-auth-token.1=potongan",
      ),
    ).toEqual(["sb-abc-auth-token", "sb-abc-auth-token.1"]);
    expect(namaCookieAuth("tema=terang")).toEqual([]);
  });

  it("signOut menggantung tidak menahan logout", async () => {
    const hasil = await denganBatasWaktu(new Promise(() => {}), 20);
    expect(hasil).toBeNull();
  });

  it("signOut gagal tidak menahan logout", async () => {
    const hasil = await denganBatasWaktu(
      Promise.reject(new Error("jaringan mati")),
      1000,
    );
    expect(hasil).toBeNull();
  });
});
