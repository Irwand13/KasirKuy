import { describe, expect, it } from "vitest";
import { detakSegar, putuskanTab } from "../src/lib/tab-sesi";

describe("putuskanTab", () => {
  it("refresh/navigasi (tab dikenal) selalu lanjut", () => {
    expect(
      putuskanTab({
        tabSudahDikenal: true,
        adaCookieAuth: true,
        tabLainAktif: false,
      }),
    ).toBe("lanjut");
  });

  it("tab baru sesudah tab lama ditutup: logout", () => {
    expect(
      putuskanTab({
        tabSudahDikenal: false,
        adaCookieAuth: true,
        tabLainAktif: false,
      }),
    ).toBe("logout");
  });

  it("tab kedua saat tab pertama masih terbuka: lanjut", () => {
    expect(
      putuskanTab({
        tabSudahDikenal: false,
        adaCookieAuth: true,
        tabLainAktif: true,
      }),
    ).toBe("lanjut");
  });

  it("belum login (tidak ada cookie): lanjut ke halaman login", () => {
    expect(
      putuskanTab({
        tabSudahDikenal: false,
        adaCookieAuth: false,
        tabLainAktif: false,
      }),
    ).toBe("lanjut");
  });
});

describe("detakSegar", () => {
  const sekarang = 1_000_000;

  it("detak tab lain yang baru: segar", () => {
    const raw = JSON.stringify({ id: "tab-lain", ts: sekarang - 2_000 });
    expect(detakSegar(raw, sekarang, "tab-saya")).toBe(true);
  });

  it("detak lama (tab sudah ditutup/crash): tidak segar", () => {
    const raw = JSON.stringify({ id: "tab-lain", ts: sekarang - 60_000 });
    expect(detakSegar(raw, sekarang, "tab-saya")).toBe(false);
  });

  it("detak sendiri dan data rusak: tidak segar", () => {
    const raw = JSON.stringify({ id: "tab-saya", ts: sekarang });
    expect(detakSegar(raw, sekarang, "tab-saya")).toBe(false);
    expect(detakSegar("bukan-json", sekarang, "tab-saya")).toBe(false);
    expect(detakSegar(null, sekarang, "tab-saya")).toBe(false);
  });
});
