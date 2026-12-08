import { describe, expect, it } from "vitest";
import {
  cariPelangganSamaNama,
  pesanGagalSimpanPelanggan,
  rapikanNamaPelanggan,
  validasiPelangganBaru,
} from "../src/lib/pelanggan-baru";
import type { KatalogPelanggan } from "../src/lib/katalog-cache";

const daftar: KatalogPelanggan[] = [
  { id: "1", name: "UMUM", type: "umum", phone: null, address: null },
  {
    id: "2",
    name: "TOKO IFA",
    type: "reseller",
    phone: "0812",
    address: null,
  },
];

describe("pelanggan baru dari kasir", () => {
  it("merapikan spasi nama", () => {
    expect(rapikanNamaPelanggan("  Budi   Santoso ")).toBe("Budi Santoso");
  });

  it("menemukan duplikat tanpa peduli huruf besar/kecil dan spasi", () => {
    expect(cariPelangganSamaNama(daftar, " toko  ifa ")?.id).toBe("2");
    expect(cariPelangganSamaNama(daftar, "Budi")).toBeNull();
  });

  it("nama kosong ditolak", () => {
    expect(
      validasiPelangganBaru(
        { nama: "  ", tipe: "umum", telepon: "" },
        daftar,
      ),
    ).toMatch(/wajib diisi/);
  });

  it("duplikat ditolak dengan pesan menyebut tipe terdaftar", () => {
    expect(
      validasiPelangganBaru(
        { nama: "Toko Ifa", tipe: "umum", telepon: "" },
        daftar,
      ),
    ).toMatch(/sudah terdaftar \(Reseller\)/);
  });

  it("nama baru lolos validasi", () => {
    expect(
      validasiPelangganBaru(
        { nama: "Budi", tipe: "reseller", telepon: "0813" },
        daftar,
      ),
    ).toBeNull();
  });

  it("error RLS diterjemahkan jadi pesan owner", () => {
    expect(
      pesanGagalSimpanPelanggan({
        code: "42501",
        message: "new row violates row-level security policy",
      }),
    ).toMatch(/hanya owner/);
  });
});
