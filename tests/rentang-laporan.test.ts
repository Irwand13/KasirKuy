import { describe, expect, it } from "vitest";
import {
  rentangBulan,
  rentangMinggu,
  rentangPreset,
  rentangWib,
} from "../src/lib/tanggal";

describe("rentang laporan", () => {
  it("hari ini satu hari", () => {
    expect(rentangPreset("hari", "2026-12-09")).toEqual({
      dari: "2026-12-09",
      sampai: "2026-12-09",
    });
  });

  it("minggu berjalan Senin sampai Minggu", () => {
    // 9 Des 2026 Rabu.
    expect(rentangMinggu("2026-12-09")).toEqual({
      dari: "2026-12-07",
      sampai: "2026-12-13",
    });
    // Hari Minggu masuk minggu yang berakhir hari itu.
    expect(rentangMinggu("2026-12-13")).toEqual({
      dari: "2026-12-07",
      sampai: "2026-12-13",
    });
    // Senin awal minggu baru, menyeberang bulan.
    expect(rentangMinggu("2026-11-30")).toEqual({
      dari: "2026-11-30",
      sampai: "2026-12-06",
    });
  });

  it("bulan kalender penuh termasuk Februari kabisat", () => {
    expect(rentangBulan("2026-12-09")).toEqual({
      dari: "2026-12-01",
      sampai: "2026-12-31",
    });
    expect(rentangBulan("2028-02-10")).toEqual({
      dari: "2028-02-01",
      sampai: "2028-02-29",
    });
  });

  it("batas query WIB inklusif sampai akhir hari terakhir", () => {
    expect(rentangWib({ dari: "2026-12-01", sampai: "2026-12-31" })).toEqual({
      mulai: "2026-12-01T00:00:00+07:00",
      selesai: "2027-01-01T00:00:00+07:00",
    });
  });
});
