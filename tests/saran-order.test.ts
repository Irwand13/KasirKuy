import { describe, expect, it } from "vitest";
import {
  hitungSaranOrder,
  supplierTerakhirPerProduk,
  totalTerjualPerProduk,
  type MasukanSaranOrder,
} from "../src/lib/saran-order";

function masukan(
  sebagian: Partial<MasukanSaranOrder> & { nama: string },
): MasukanSaranOrder {
  return {
    productId: sebagian.nama,
    stokBaik: 0,
    terjual: 0,
    ...sebagian,
  };
}

describe("hitungSaranOrder", () => {
  it("produk tanpa penjualan 30 hari tidak disarankan", () => {
    expect(
      hitungSaranOrder([
        masukan({ nama: "DIAM", stokBaik: 0, terjual: 0 }),
        masukan({ nama: "DIAM2", stokBaik: 3, terjual: 0 }),
      ]),
    ).toEqual([]);
  });

  it("laju, perkiraan habis, dan saran qty cukup 14 hari", () => {
    // Terjual 300/30 hari = 10/hari; stok 50 habis dalam 5 hari;
    // kebutuhan 14 hari = 140, saran order 140 - 50 = 90.
    const [s] = hitungSaranOrder([
      masukan({ nama: "WAROK BIRU 5KG", stokBaik: 50, terjual: 300 }),
    ]);
    expect(s.lajuPerHari).toBe(10);
    expect(s.hariSampaiHabis).toBe(5);
    expect(s.saranQty).toBe(90);
    expect(s.supplierTerakhir).toBeNull();
  });

  it("stok 0 yang masih laku paling mendesak, saran = kebutuhan penuh", () => {
    const [s] = hitungSaranOrder([
      masukan({ nama: "HABIS", stokBaik: 0, terjual: 60 }),
    ]);
    expect(s.hariSampaiHabis).toBe(0);
    expect(s.saranQty).toBe(28); // laju 2/hari x 14 hari
  });

  it("perkiraan habis di atas 14 hari tidak masuk daftar", () => {
    // Laju 1/hari, stok 20 = cukup 20 hari.
    expect(
      hitungSaranOrder([masukan({ nama: "AMAN", stokBaik: 20, terjual: 30 })]),
    ).toEqual([]);
  });

  it("perkiraan habis tepat 14 hari masuk, saran minimal 1", () => {
    const [s] = hitungSaranOrder([
      masukan({ nama: "PAS", stokBaik: 14, terjual: 30 }),
    ]);
    expect(s.hariSampaiHabis).toBe(14);
    expect(s.saranQty).toBe(1);
  });

  it("saran qty dibulatkan ke atas", () => {
    // Laju 10/30 = 0,333/hari; kebutuhan 14 hari = 4,67;
    // stok 2, kekurangan 2,67 dibulatkan ke atas jadi 3.
    const [s] = hitungSaranOrder([
      masukan({ nama: "ECERAN", stokBaik: 2, terjual: 10 }),
    ]);
    expect(s.hariSampaiHabis).toBeCloseTo(6);
    expect(s.saranQty).toBe(3);
  });

  it("urut paling mendesak dulu, seri menurut nama", () => {
    const hasil = hitungSaranOrder([
      masukan({ nama: "LAMBAT", stokBaik: 100, terjual: 300 }), // 10 hari
      masukan({ nama: "HABIS", stokBaik: 0, terjual: 30 }), // 0 hari
      masukan({ nama: "BETA", stokBaik: 5, terjual: 30 }), // 5 hari
      masukan({ nama: "ALFA", stokBaik: 5, terjual: 30 }), // 5 hari
      masukan({ nama: "AMAN", stokBaik: 500, terjual: 30 }), // 500 hari, keluar
    ]);
    expect(hasil.map((s) => s.nama)).toEqual([
      "HABIS",
      "ALFA",
      "BETA",
      "LAMBAT",
    ]);
  });

  it("supplier terakhir dan merk diteruskan", () => {
    const [s] = hitungSaranOrder([
      masukan({
        nama: "MINYAK",
        merk: "KITA",
        stokBaik: 1,
        terjual: 90,
        supplierTerakhir: "CV Sumber Pangan",
      }),
    ]);
    expect(s.merk).toBe("KITA");
    expect(s.supplierTerakhir).toBe("CV Sumber Pangan");
  });

  it("jendela dan horizon bisa diganti lewat opsi", () => {
    // Jendela 7 hari: terjual 70 = 10/hari; horizon 7 hari:
    // stok 30 habis 3 hari, kebutuhan 70, saran 40.
    const [s] = hitungSaranOrder(
      [masukan({ nama: "MINGGUAN", stokBaik: 30, terjual: 70 })],
      { jendelaHari: 7, horizonHari: 7 },
    );
    expect(s.lajuPerHari).toBe(10);
    expect(s.hariSampaiHabis).toBe(3);
    expect(s.saranQty).toBe(40);
  });
});

describe("totalTerjualPerProduk", () => {
  it("menjumlah qty per produk", () => {
    expect(
      totalTerjualPerProduk([
        { product_id: "a", qty: 2 },
        { product_id: "b", qty: 5 },
        { product_id: "a", qty: 3 },
      ]),
    ).toEqual({ a: 5, b: 5 });
  });

  it("kosong menghasilkan objek kosong", () => {
    expect(totalTerjualPerProduk([])).toEqual({});
  });
});

describe("saran order memakai stok tersedia sesudah tahanan pending", () => {
  it("fisik 105 tertahan 100 dihitung tersedia 5", () => {
    const hasil = hitungSaranOrder([
      masukan({ nama: "BERAS", stokBaik: 105, stokTertahan: 100, terjual: 300 }),
    ]);
    expect(hasil).toHaveLength(1);
    expect(hasil[0].stokTersedia).toBe(5);
    expect(hasil[0].hariSampaiHabis).toBeCloseTo(0.5);
    expect(hasil[0].saranQty).toBe(135);
  });
});

describe("supplierTerakhirPerProduk", () => {
  it("mengambil penerimaan paling baru per produk", () => {
    expect(
      supplierTerakhirPerProduk([
        { productId: "a", namaSupplier: "Lama", waktu: "2026-11-01" },
        { productId: "a", namaSupplier: "Baru", waktu: "2026-12-01" },
        { productId: "a", namaSupplier: "Tengah", waktu: "2026-11-15" },
        { productId: "b", namaSupplier: "Satu-satunya", waktu: "2026-10-01" },
      ]),
    ).toEqual({ a: "Baru", b: "Satu-satunya" });
  });

  it("kosong menghasilkan objek kosong", () => {
    expect(supplierTerakhirPerProduk([])).toEqual({});
  });
});
