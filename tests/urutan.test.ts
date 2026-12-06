import { describe, expect, it } from "vitest";
import { klikUrutan, urutkanBaris } from "../src/lib/urutan";

interface Baris {
  nama: string;
  kategori: string | null;
  harga: number;
}

const data: Baris[] = [
  { nama: "SunCo 2L", kategori: "Minyak", harga: 232000 },
  { nama: "Beras Warok", kategori: "Beras", harga: 79000 },
  { nama: "Aqua 600ml", kategori: null, harga: 45000 },
  { nama: "Gula Pasir", kategori: "Gula", harga: 79000 },
];

const nilai = (b: Baris, kolom: "nama" | "kategori" | "harga") => b[kolom];

describe("klikUrutan", () => {
  it("kolom baru mulai dari arah awal, klik lagi membalik", () => {
    const satu = klikUrutan(null, "nama");
    expect(satu).toEqual({ kolom: "nama", arah: "naik" });
    expect(klikUrutan(satu, "nama")).toEqual({ kolom: "nama", arah: "turun" });
    expect(klikUrutan(satu, "harga", "turun")).toEqual({
      kolom: "harga",
      arah: "turun",
    });
  });
});

describe("urutkanBaris", () => {
  it("teks urut abjad Indonesia", () => {
    const hasil = urutkanBaris(data, { kolom: "nama", arah: "naik" }, nilai);
    expect(hasil.map((b) => b.nama)).toEqual([
      "Aqua 600ml",
      "Beras Warok",
      "Gula Pasir",
      "SunCo 2L",
    ]);
  });

  it("angka diurutkan sebagai angka dan stabil untuk nilai sama", () => {
    const hasil = urutkanBaris(data, { kolom: "harga", arah: "turun" }, nilai);
    expect(hasil.map((b) => b.nama)).toEqual([
      "SunCo 2L",
      "Beras Warok",
      "Gula Pasir",
      "Aqua 600ml",
    ]);
  });

  it("nilai kosong selalu di bawah, naik maupun turun", () => {
    const naik = urutkanBaris(data, { kolom: "kategori", arah: "naik" }, nilai);
    expect(naik[naik.length - 1].nama).toBe("Aqua 600ml");
    const turun = urutkanBaris(
      data,
      { kolom: "kategori", arah: "turun" },
      nilai,
    );
    expect(turun[turun.length - 1].nama).toBe("Aqua 600ml");
    expect(turun[0].kategori).toBe("Minyak");
  });

  it("tanpa urutan, urutan asli dipertahankan dan array asal utuh", () => {
    const hasil = urutkanBaris(data, null, nilai);
    expect(hasil.map((b) => b.nama)).toEqual(data.map((b) => b.nama));
    expect(hasil).not.toBe(data);
  });
});
