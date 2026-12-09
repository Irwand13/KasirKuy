import { describe, expect, it } from "vitest";
import {
  ambilTotalBelanja,
  totalBelanjaPerPelanggan,
  type BarisBelanja,
} from "../src/lib/total-belanja";

describe("totalBelanjaPerPelanggan", () => {
  it("menjumlahkan per pelanggan dan melewati tanpa pelanggan", () => {
    expect(
      totalBelanjaPerPelanggan([
        { customer_id: "a", total: 265000 },
        { customer_id: "b", total: 52000 },
        { customer_id: "a", total: 372500 },
        { customer_id: null, total: 999000 },
      ]),
    ).toEqual({ a: 637500, b: 52000 });
  });

  it("kosong menghasilkan peta kosong", () => {
    expect(totalBelanjaPerPelanggan([])).toEqual({});
  });
});

function klienPalsu(halaman: BarisBelanja[][]) {
  let panggilan = 0;
  const saringan: string[] = [];
  const klien = {
    from: () => ({
      select: () => ({
        eq: (kolom: string, nilai: string) => {
          saringan.push(`${kolom}=${nilai}`);
          return {
            not: () => ({
              order: () => ({
                range: async () => ({
                  data: halaman[panggilan++] ?? [],
                  error: null,
                }),
              }),
            }),
          };
        },
      }),
    }),
  };
  return { klien, saringan };
}

describe("ambilTotalBelanja", () => {
  it("hanya transaksi selesai dan lanjut ke halaman berikut", async () => {
    const halaman1 = Array.from({ length: 1000 }, () => ({
      customer_id: "a",
      total: 1000,
    }));
    const { klien, saringan } = klienPalsu([
      halaman1,
      [{ customer_id: "a", total: 5000 }],
    ]);
    const hasil = await ambilTotalBelanja(klien);
    expect(saringan).toEqual(["status=completed", "status=completed"]);
    expect(hasil.error).toBeNull();
    expect(hasil.total).toEqual({ a: 1005000 });
  });

  it("galat query diteruskan, total kosong", async () => {
    const klien = {
      from: () => ({
        select: () => ({
          eq: () => ({
            not: () => ({
              order: () => ({
                range: async () => ({
                  data: null,
                  error: { message: "gagal" },
                }),
              }),
            }),
          }),
        }),
      }),
    };
    expect(await ambilTotalBelanja(klien)).toEqual({
      total: {},
      error: "gagal",
    });
  });
});
