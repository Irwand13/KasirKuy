# KasirKuy

Sistem kasir online untuk **ELSEA GROSIR** (grosir beras, Karangploso Malang).
Next.js + Supabase (Postgres + Auth) + Vercel.

Fitur: layar kasir klik/tombol (cari produk, diskon, pending, pelanggan,
bayar — tanpa shortcut keyboard), harga nego per item untuk semua
pelanggan, diskon item + total khusus pelanggan bertipe reseller
(pelanggan umum tidak bisa diberi diskon; tipe diatur di menu
Pelanggan, badge Reseller tampil di kasir dan riwayat), stok good/bad,
manajemen gudang (barang masuk per supplier: satu pengiriman berisi
banyak barang sekaligus, riwayat per pengiriman + filter tanggal/
supplier, ringkasan nilai stok jual dan modal, peringatan stok
menipis, stok opname), master produk (kategori dikelola dari card di
halaman Produk, bukan menu terpisah) dan pelanggan, harga beli +
harga jual per produk dengan margin, import & export Excel, riwayat
transaksi berpaginasi dengan filter tanggal dan pencarian invoice/
pelanggan + cetak ulang struk, laporan penjualan harian dengan laba
hari ini dan laba per produk, void transaksi khusus owner, buka
eceran (kemasan besar dibuka menjadi eceran, mis. 1 dus = 40 pcs,
stok dan harga beli eceran terhitung otomatis), dan cache katalog
lokal di browser supaya pencarian kasir instan di internet lambat
(transaksi tetap online; stok di cache hanya tampilan, keputusan
stok tetap server saat checkout).

Laba dihitung dari snapshot harga beli saat checkout:
(harga jual nego − harga beli) × qty − diskon item − diskon total.
Harga beli produk diperbarui otomatis dari pengiriman supplier
terakhir (atau diisi manual di halaman Produk / kolom `harga_beli`
saat import Excel). Transaksi sebelum fitur harga beli snapshot
modalnya 0, jadi laba tanggal-tanggal lama tidak akurat dan tampil
apa adanya (sebesar omzet).
Tanpa scanner barcode, tanpa payment gateway, tanpa piutang.

## Go-live (sekali saja)

### 1. Buat project Supabase BARU

- Buka https://supabase.com/dashboard, buat project baru, region
  **Southeast Asia (Singapore)**.
- **JANGAN pakai project ThinkCook** — KasirKuy harus project sendiri,
  supaya data toko tidak tercampur dan limit free tier tidak rebutan.
- Catat database password-nya di tempat aman.

### 2. Jalankan SQL

Di Supabase Dashboard > **SQL Editor**, jalankan berurutan (copy-paste
isi file, Run, tunggu sukses, lanjut berikutnya):

1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_rls.sql`
3. `supabase/migrations/0003_functions.sql`
4. `supabase/migrations/0004_adjust_stock_tanggal.sql` — barang masuk
   bisa dicatat dengan tanggal selain hari ini
5. `supabase/migrations/0005_pelanggan_reseller.sql` — tipe pelanggan
   umum/reseller; diskon hanya untuk reseller (ditegakkan di checkout
   dan save_pending). Pelanggan lama otomatis bertipe umum; tandai
   yang reseller lewat menu Pelanggan sesudah migrasi ini jalan
6. `supabase/migrations/0006_harga_beli_supplier.sql` — harga beli
   produk + snapshot modal per item transaksi (dasar laba), tabel
   supplier + pengiriman, RPC `receive_stock`. Jalankan migrasi ini
   SEBELUM deploy versi aplikasi yang memakainya, karena halaman
   Produk/Barang Masuk/Laporan membaca kolom barunya
7. `supabase/migrations/0007_buka_eceran.sql` — hubungan produk
   kemasan besar ke produk eceran + RPC `buka_eceran`. Jalankan
   SEBELUM deploy versi aplikasi yang memakainya, karena halaman
   Produk/Stok Gudang membaca kolom barunya
8. `supabase/migrations/0008_modal_rata_rata.sql` — harga beli
   produk menjadi rata-rata tertimbang stok lama dan barang masuk
   (bukan ditimpa harga masuk terakhir). Hanya mengganti isi RPC
   `receive_stock`; aman dijalankan kapan saja sesudah 0006
9. `supabase/seed.sql` — data awal ELSEA GROSIR (5 produk WAROK,
   pelanggan UMUM + BERKAH JAYA, pengaturan toko)

### 3. Buat user owner & kasir

Di Dashboard > **Authentication > Users > Add user** (centang
"Auto Confirm User"), buat dua user, misalnya:

- `owner@elseagrosir.local` — kata sandi kuat, hanya owner yang tahu
- `kasir@elseagrosir.local` — kata sandi untuk kasir di toko

Lalu jalankan `supabase/create-profiles.sql` di SQL Editor (sesuaikan
emailnya bila berbeda). Hasilnya harus 2 baris: Owner/owner dan
ADMIN/kasir. Tanpa langkah ini user bisa login tapi tidak punya role,
dan aplikasi akan menolak masuk.

### 4. Deploy ke Vercel

1. Push repo ini ke GitHub.
2. Buka https://vercel.com, **Add New > Project**, import repo KasirKuy.
3. Di **Environment Variables**, isi dari Supabase Dashboard >
   Project Settings > API:
   - `NEXT_PUBLIC_SUPABASE_URL` — Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — anon public key
4. Deploy. Buka URL-nya, login sebagai owner, cek produk WAROK muncul,
   lalu coba satu transaksi kecil sebagai kasir dan cetak struknya.

Anon key aman ditaruh di browser karena semua tabel dilindungi Row Level
Security; yang tidak boleh bocor adalah `service_role` key — aplikasi ini
tidak memakainya sama sekali.

## Catatan jujur free tier

- **Supabase free**: project **pause otomatis bila sekitar 1 minggu tidak
  ada aktivitas**. Toko yang buka tiap hari tidak akan kena; kalau toko
  libur panjang, buka dashboard Supabase dan klik Restore sebelum kasir
  dipakai lagi. Selama pause, aplikasi tidak bisa login/transaksi.
- **Tidak ada backup otomatis di free tier.** Backup manual berkala itu
  wajib, bukan opsional: Dashboard > Database > Backups tidak tersedia di
  free, jadi export sendiri — cara paling sederhana: Table Editor >
  pilih tabel > Export > CSV untuk `products`, `customers`,
  `transactions`, `transaction_items` seminggu sekali, simpan di luar
  Supabase (laptop/Drive). Atau pakai `pg_dump` dengan connection string
  dari Project Settings > Database.
- **Vercel Hobby** gratis untuk penggunaan non-komersial/pribadi. Untuk
  uji coba satu toko ini cukup; kalau nanti KasirKuy dijual ke toko lain,
  naik ke Vercel Pro dan Supabase Pro (backup otomatis + tidak pause).
- Biaya uji coba: **Rp0/bulan** di luar internet toko yang sudah ada.

## Printer struk (Epson TM-U220B)

Printer asli toko: **Epson TM-U220B** dot matrix, kertas roll **76mm**,
area cetak ±63mm, **40 kolom** karakter Font A, ESC/POS. Autocutter tidak dipakai: struk disobek manual.
Format struk KasirKuy sudah dirancang untuk itu: teks monospace tepat
40 kolom (nama produk panjang dibungkus, harga/qty/subtotal rata kanan,
garis pemisah 40 karakter). Pengaturan di aplikasi (halaman Pengaturan):
lebar kertas **76** mm, kolom struk **40** — ubah hanya bila ganti
printer/kertas.

Pasang di laptop kasir (Windows), sekali saja:

1. Unduh **Epson Advanced Printer Driver (APD)** untuk TM-U220 dari situs
   resmi Epson (epson.co.id / epson.com, cari "TM-U220 APD"), install,
   lalu sambungkan printer (USB) dan nyalakan. Pilih model **TM-U220B**
   saat installer menanyakan model/port.
2. Di **Settings > Bluetooth & devices > Printers & scanners**, jadikan
   TM-U220B sebagai **printer default** (matikan "Let Windows manage my
   default printer" bila perlu supaya tidak berpindah sendiri).
3. Di **Printing preferences** printer itu, set ukuran kertas/paper size
   ke **76mm** (roll paper / receipt) dan matikan paper cut /
   autocutter (struk disobek manual).
4. Tes cetak dari Windows (Print test page), lalu tes satu struk dari
   KasirKuy.

Ada **dua mode cetak**, dipilih di layar kasir / detail riwayat
(pilihan tersimpan di browser laptop kasir):

1. **Browser (default)** — memakai **driver Windows** lewat dialog
   print browser: pastikan printer TM-U220B yang terpilih, skala
   **100%**, margin **None/Tidak ada**, dan header/footer browser
   **dimatikan**.
2. **USB langsung (cetak cepat)** — raw ESC/POS via WebUSB langsung ke
   printer, tanpa dialog print: font bawaan printer persis 40 kolom,
   nama toko dan TOTAL bold, di akhir kertas diumpan untuk disobek manual.
   Sekali klik **Hubungkan Printer** dan pilih Epson TM-U220B; sesudah
   itu browser mengingatnya dan reconnect otomatis.

Struk tercetak otomatis sesudah pembayaran selesai sesuai mode terpilih
dan bisa dicetak ulang dari Riwayat. Bila mode USB gagal (printer mati,
kabel lepas, belum terhubung), transaksi tetap selesai — aplikasi
menampilkan pesan jelas dan menawarkan tombol **Cetak via Browser**
sebagai fallback.

Catatan jujur mode USB langsung:

- Hanya **Chrome/Edge** (WebUSB tidak ada di Firefox/Safari), dan
  halaman harus HTTPS (Vercel sudah HTTPS) atau localhost.
- Di **Windows**, WebUSB mungkin tidak bisa mengakses interface printer
  selama driver Epson APD yang memegangnya. Mengatasinya butuh mengganti
  driver interface itu ke **WinUSB** (mis. pakai Zadig) — dan sesudah
  itu printer **tidak bisa lagi dipakai print biasa dari Windows**
  (mode Browser ikut mati) sampai driver dikembalikan. Jadi aktifkan
  mode USB hanya bila kasir memang mau dan paham konsekuensinya; untuk
  uji coba, mode Browser adalah jalur aman.

## Jalan lokal (pengembangan)

```bash
npm install
cp .env.example .env.local   # isi URL + anon key project Supabase
npm run dev                  # http://localhost:3000
```

Verifikasi:

```bash
npm run typecheck   # tsc --noEmit
npm test            # unit test keranjang, gudang, format struk (vitest)
npm run test:sql    # uji migrations + RPC di Postgres WASM lokal (PGlite)
npm run build
```

## Struktur

- `src/app/(app)/kasir` — layar kasir klik/tombol
- `src/app/(app)/...` — produk (termasuk card kategori), barang masuk
  per supplier, stok gudang, pelanggan, riwayat, laporan,
  pengaturan; route `/kategori` lama redirect ke `/produk`
- `src/lib/cart.ts` — logika keranjang murni (teruji unit test)
- `src/lib/katalog-cache.ts` — cache katalog kasir di localStorage
  (pencarian lokal instan, penyegaran berkala/manual; teruji unit
  test)
- `src/lib/receipt.ts` — format struk teks 40 kolom TM-U220B (teruji
  unit test)
- `supabase/migrations/` — skema, RLS, RPC checkout/pending/void/stok
  (atomik di database; stok dan nomor invoice tidak bisa balapan)
- `supabase/seed.sql` — data awal toko

Nomor invoice format `PJF1-YYMMDD-#####` urut per hari (WIB), sama
seperti aplikasi vendor lama.
