// Sistem ikon KasirKuy: satu gaya garis, satu ketebalan, sewarna teks.
// SVG inline sendiri (tanpa library ikon, tanpa emoji) supaya ringan
// di internet toko yang lambat dan konsisten dengan kontrak nota.

export type NamaIkon =
  | "kasir"
  | "riwayat"
  | "produk"
  | "barang-masuk"
  | "stok"
  | "pelanggan"
  | "laporan"
  | "pengaturan"
  | "lainnya"
  | "keluar"
  | "cari"
  | "diskon"
  | "persen"
  | "pending"
  | "orang"
  | "ganti"
  | "tag"
  | "jumlah"
  | "dompet"
  | "daftar"
  | "cetak"
  | "unduh"
  | "segarkan"
  | "tutup"
  | "pensil"
  | "sampah"
  | "tambah"
  | "uang"
  | "tukar"
  | "kartu"
  | "panah-bawah"
  | "lipat-kiri"
  | "lipat-kanan"
  | "mata"
  | "mata-tutup"
  | "bulan"
  | "matahari"
  | "centang";

const JALUR: Record<NamaIkon, React.ReactNode> = {
  // Keranjang belanja.
  kasir: (
    <>
      <path d="M3 4h2l2.4 12.2A1.6 1.6 0 0 0 9 17.5h8.7a1.6 1.6 0 0 0 1.6-1.3L21 8H6" />
      <circle cx="9.5" cy="20.6" r="1.4" />
      <circle cx="17.5" cy="20.6" r="1.4" />
    </>
  ),
  // Jam berputar mundur: riwayat.
  riwayat: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
      <path d="M3.5 3.5v5h5" />
      <path d="M12 8v4.5l3 1.8" />
    </>
  ),
  // Dus produk.
  produk: (
    <>
      <path d="M12 3l8 4v10l-8 4-8-4V7z" />
      <path d="M4 7l8 4 8-4M12 11v10" />
    </>
  ),
  // Panah turun masuk ke nampan: barang masuk.
  "barang-masuk": (
    <>
      <path d="M12 3v10M7.5 8.5L12 13l4.5-4.5" />
      <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </>
  ),
  // Gudang: bangunan dengan pintu.
  stok: (
    <>
      <path d="M4 21V9.5L12 4l8 5.5V21" />
      <path d="M9 21v-6.5h6V21" />
      <path d="M2.5 21h19" />
    </>
  ),
  // Dua orang: pelanggan.
  pelanggan: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5" />
      <path d="M15.8 4.9a3.5 3.5 0 0 1 0 6.2" />
      <path d="M17.3 15.4c2 .7 3.7 2.3 3.7 4.6" />
    </>
  ),
  // Batang grafik: laporan.
  laporan: (
    <>
      <path d="M6 20v-6M12 20V6M18 20v-9" />
      <path d="M3 21.5h18" />
    </>
  ),
  // Gerigi: pengaturan.
  pengaturan: (
    <>
      <circle cx="12" cy="12" r="5.6" />
      <circle cx="12" cy="12" r="1.8" />
      <path d="M12 3.4v3M12 17.6v3M3.4 12h3M17.6 12h3M5.9 5.9l2.1 2.1M16 16l2.1 2.1M18.1 5.9L16 8M8 16l-2.1 2.1" />
    </>
  ),
  // Empat kotak: menu lainnya.
  lainnya: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1" />
      <rect x="13" y="4" width="7" height="7" rx="1" />
      <rect x="4" y="13" width="7" height="7" rx="1" />
      <rect x="13" y="13" width="7" height="7" rx="1" />
    </>
  ),
  keluar: (
    <>
      <path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3" />
      <path d="M16 17l5-5-5-5M21 12H9" />
    </>
  ),
  cari: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  // Label harga miring: diskon.
  diskon: (
    <>
      <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9z" />
      <circle cx="7.5" cy="7.5" r="1.4" />
    </>
  ),
  persen: (
    <>
      <path d="M19 5 5 19" />
      <circle cx="6.5" cy="6.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
    </>
  ),
  // Jam: transaksi pending.
  pending: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  orang: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
    </>
  ),
  // Panah tukar bolak-balik: ganti pelanggan.
  ganti: (
    <>
      <path d="m17 3 4 4-4 4" />
      <path d="M21 7H8a4 4 0 0 0-4 4" />
      <path d="m7 21-4-4 4-4" />
      <path d="M3 13a4 4 0 0 0 4 4h13" />
    </>
  ),
  // Label harga tegak: subtotal.
  tag: (
    <>
      <path d="M4 4h7l9 9-7 7-9-9z" />
      <circle cx="8" cy="8" r="1.4" />
    </>
  ),
  // Tumpukan lapis: jumlah barang.
  jumlah: (
    <>
      <path d="M12 3l9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  // Dompet: total bayar.
  dompet: (
    <>
      <path d="M20 7H5a2 2 0 0 1 0-4h13v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5" />
      <path d="M16.5 14.5h.01" strokeWidth="2.6" />
    </>
  ),
  daftar: (
    <>
      <path d="M8.5 6h12M8.5 12h12M8.5 18h12" />
      <path d="M3.8 6h.01M3.8 12h.01M3.8 18h.01" strokeWidth="2.8" />
    </>
  ),
  cetak: (
    <>
      <path d="M6 9V3h12v6" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="7" />
    </>
  ),
  // Panah turun ke garis alas: unduh berkas.
  unduh: (
    <>
      <path d="M12 3v12" />
      <path d="m6.5 10 5.5 5.5L17.5 10" />
      <path d="M4 20h16" />
    </>
  ),
  segarkan: (
    <>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </>
  ),
  tutup: <path d="M6 6l12 12M18 6L6 18" />,
  pensil: (
    <>
      <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" />
      <path d="m15 5 4 4" />
    </>
  ),
  sampah: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  tambah: <path d="M12 5v14M5 12h14" />,
  // Uang kertas: tunai.
  uang: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  // Panah transfer dua arah.
  tukar: (
    <>
      <path d="M4 7h13M13 3l4 4-4 4" />
      <path d="M20 17H7M11 13l-4 4 4 4" />
    </>
  ),
  kartu: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </>
  ),
  "panah-bawah": <path d="m6 9 6 6 6-6" />,
  // Chevron ganda: lipat / munculkan sidebar.
  "lipat-kiri": <path d="m11 6-6 6 6 6M18 6l-6 6 6 6" />,
  "lipat-kanan": <path d="m6 6 6 6-6 6M13 6l6 6-6 6" />,
  // Mata: tampilkan kata sandi di login.
  mata: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  // Mata dicoret: sembunyikan kata sandi.
  "mata-tutup": (
    <>
      <path d="M4 4l16 16" />
      <path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-2.9 3.5M6.6 8A16.9 16.9 0 0 0 2.5 12S6 18 12 18c1.5 0 2.9-.4 4.1-1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  // Bulan: ganti ke mode gelap.
  bulan: <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" />,
  // Centang dalam lingkaran: pesan sukses. Kelas di jalurnya dipakai
  // animasi gambar-sendiri di globals.css (.ikon-sukses).
  centang: (
    <>
      <circle className="sukses-lingkaran" cx="12" cy="12" r="9" />
      <path className="sukses-centang" d="m8 12.5 2.7 2.7L16.5 9" />
    </>
  ),
  // Matahari: ganti ke mode terang.
  matahari: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2L19 19M19 5l-1.8 1.8M6.8 17.2L5 19" />
    </>
  ),
};

export default function Ikon({
  nama,
  ukuran = 18,
  className,
}: {
  nama: NamaIkon;
  ukuran?: number;
  className?: string;
}) {
  return (
    <svg
      width={ukuran}
      height={ukuran}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-ikon={nama}
      className={className}
      style={{ flex: "none" }}
    >
      {JALUR[nama]}
    </svg>
  );
}

// Logo KasirKuy: tas belanja bercentang, sewarna teks induknya
// (putih di sidebar pine, pine di lembar putih login).
export function LogoKasirKuy({
  ukuran = 34,
  className,
}: {
  ukuran?: number;
  className?: string;
}) {
  return (
    <svg
      width={ukuran}
      height={ukuran}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Logo KasirKuy"
      className={className}
      style={{ flex: "none" }}
    >
      <path d="M5.5 8h13l-1.1 11a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8z" />
      <path d="M9 10.5V6.8a3 3 0 0 1 6 0v3.7" />
      <path className="logo-centang" d="m9.3 14.6 2 2 3.6-3.8" />
    </svg>
  );
}
