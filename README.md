# KasirKuy

Sistem kasir online untuk **TOKO ELSEA — ELSEA GROSIR** (grosir beras
dan sembako, Jl. Balai Desa Kepuharjo, Ngijo, Karangploso, Malang).
Dibangun khusus untuk alur grosir: transaksi besar, pelanggan reseller,
nota pending, dan printer dot matrix lama yang masih dipakai toko.

**Stack:** Next.js + Supabase (Postgres + Auth, Row Level Security,
RPC atomik) + Vercel. Satu web untuk satu toko — data tiap toko
terpisah total di database dan deployment sendiri-sendiri.

Tanpa scanner barcode, tanpa payment gateway (bayar manual), tanpa
piutang/tempo. Internet toko wajib ada; katalog kasir di-cache lokal
di browser supaya pencarian instan walau internet lambat.

## Fitur per menu

### Kasir

- Layar kasir klik/tombol, tanpa shortcut keyboard; qty pakai tombol
  −/+ dan input angka.
- Cari produk dari katalog lokal (instan), tombol **Daftar** untuk
  memilih dari daftar per kategori.
- **Harga terkunci ke master Produk** — tidak bisa diubah saat
  transaksi. Potongan harga hanya lewat diskon.
- Pelanggan **Umum** dan **Reseller** (badge tampil di kasir dan
  riwayat). Diskon per item dan diskon total **khusus reseller**,
  dikunci di tampilan dan ditegakkan ulang di server.
- **Nota pending**: transaksi bisa disimpan dulu dan dilanjutkan
  nanti. Stok nota pending **ditahan** — barang yang sudah dijanjikan
  ke nota pending tidak bisa terjual ke pembeli lain sampai pending
  dibayar atau dihapus.
- Bayar tunai/transfer, kembalian terhitung, struk tercetak otomatis
  sesudah pembayaran.
- Pilihan alat cetak hanya tampil di desktop; di HP disembunyikan
  karena memang tidak bisa print dari sana.

### Produk

- Master produk: nama, merk, barcode (boleh kosong), kategori,
  harga jual, harga beli, margin, stok baik dan stok rusak.
- Kategori dikelola dari halaman Produk (bukan menu terpisah).
- **Import & export Excel** untuk memasukkan ratusan produk sekaligus.
- Produk tidak dihapus permanen, hanya **dinonaktifkan** supaya
  riwayat transaksi lama tetap utuh; bisa diaktifkan lagi kapan saja.
- Hubungan **buka eceran** diatur di sini: produk kemasan besar
  terhubung ke produk ecerannya (mis. 1 dus = 40 pcs).

### Barang Masuk

- Catat pengiriman per supplier: satu pengiriman berisi banyak
  barang, disimpan sekali, stok langsung bertambah.
- Harga beli produk menjadi **rata-rata tertimbang** stok lama dan
  barang yang baru masuk.
- Riwayat pengiriman dengan filter tanggal dan supplier, plus panel
  ringkasan pengiriman yang sedang diisi.

### Stok Gudang

Segmen tab **Ringkasan / Opname / Buka Eceran / Mutasi**:

- Ringkasan: produk aktif, total stok baik/rusak, nilai stok (harga
  jual dan modal), stok menipis dengan bar level, **peringatan stok
  & saran order** dari laju penjualan 30 hari terakhir, dan tabel
  stok semua produk (fisik, tertahan pending, tersedia).
- **Stok opname**: isi hasil hitung fisik, selisihnya dicatat sebagai
  koreksi.
- **Buka eceran**: kemasan besar dibuka menjadi eceran, stok dan
  harga beli eceran terhitung otomatis.
- Riwayat mutasi stok terakhir dengan filter jenis mutasi.

### Pelanggan

- Daftar pelanggan bernama selain pelanggan umum, tipe Umum/Reseller.
  Tipe reseller membuka diskon di kasir.

### Riwayat Transaksi

- Semua penjualan selesai dan void, berpaginasi, filter tanggal.
- Pencarian bisa **nomor invoice, nama pelanggan, atau nama barang**
  di dalam transaksinya.
- Kolom **Barang** menampilkan isi transaksi (nama + qty) langsung di
  tabel; klik baris untuk detail dan cetak ulang struk.
- Transaksi tidak bisa dihapus, hanya **void** khusus owner (stok
  kembali, jejak audit tetap ada).

### Laporan

- Laporan penjualan harian, **laba hari ini**, dan **laba per
  produk**.
- Laba dihitung dari snapshot harga beli saat checkout:
  (harga jual − harga beli) × qty − diskon item − diskon total.
  Transaksi lama sebelum fitur snapshot modalnya 0, jadi laba
  tanggal-tanggal lama tampil apa adanya.

### Pengaturan

- Nama toko, alamat, telepon, dan pengaturan struk (lebar kertas,
  kolom) untuk kop nota.

## Akun & keamanan

- Dua role: **owner** dan **kasir**. Owner membuka semua menu,
  melihat semua transaksi, dan bisa void. Kasir hanya Kasir dan
  Riwayat miliknya sendiri — dikunci Row Level Security di database,
  bukan hanya disembunyikan di tampilan.
- Di ELSEA GROSIR keempat admin keluarga semuanya owner.
- **Tutup tab atau browser = logout**, wajib login lagi. Refresh dan
  tab kedua saat tab pertama masih terbuka tetap login. Laptop sleep
  tetap login; tidak ada batas diam/idle timeout.
- Mode gelap/terang dengan tombol ganti tema, pilihan tersimpan di
  browser.
- Anon key aman di browser karena semua tabel dilindungi RLS;
  `service_role` key tidak dipakai aplikasi sama sekali dan tidak
  boleh bocor.
- Stok tidak pernah negatif dan nomor invoice tidak bisa balapan:
  checkout, pending, void, dan mutasi stok berjalan atomik lewat RPC
  di database. Format invoice `PJF1-YYMMDD-#####` urut per hari
  (WIB), sama seperti aplikasi vendor lama.

## Go-live (sekali saja)

### 1. Buat project Supabase BARU

- Buka https://supabase.com/dashboard, buat project baru, region
  **Southeast Asia (Singapore)**.
- Satu toko satu project — jangan dicampur dengan project lain,
  supaya data tidak tercampur dan limit free tier tidak rebutan.
- Catat database password-nya di tempat aman.

### 2. Jalankan SQL

Di Supabase Dashboard > **SQL Editor**, jalankan berurutan
(copy-paste isi file, Run, tunggu sukses, lanjut berikutnya):

1. `supabase/migrations/0001_schema.sql` — skema tabel
2. `supabase/migrations/0002_rls.sql` — Row Level Security
3. `supabase/migrations/0003_functions.sql` — RPC checkout/pending/void
4. `supabase/migrations/0004_adjust_stock_tanggal.sql` — barang masuk
   bisa dicatat dengan tanggal selain hari ini
5. `supabase/migrations/0005_pelanggan_reseller.sql` — tipe pelanggan
   umum/reseller; diskon hanya untuk reseller
6. `supabase/migrations/0006_harga_beli_supplier.sql` — harga beli,
   snapshot modal, supplier + pengiriman, RPC `receive_stock`.
   Jalankan SEBELUM deploy aplikasi yang memakainya
7. `supabase/migrations/0007_buka_eceran.sql` — hubungan kemasan ke
   eceran + RPC `buka_eceran`
8. `supabase/migrations/0008_modal_rata_rata.sql` — harga beli
   rata-rata tertimbang
9. `supabase/migrations/0009_pending_tahan_stok.sql` — nota pending
   menahan stok
10. `supabase/seed.sql` — data awal ELSEA GROSIR (produk WAROK,
    pelanggan UMUM + BERKAH JAYA, pengaturan toko)

### 3. Buat akun

Di Dashboard > **Authentication > Users > Add user** (centang
"Auto Confirm User"). Email tidak harus email asli, yang penting
formatnya email dan diingat buat login, misalnya
`ade@elseagrosir.local`. Kata sandi beda tiap orang, minimal
6 karakter, jangan dibagikan lewat grup chat.

Lalu jadikan owner lewat SQL Editor, satu blok per orang:

```sql
insert into public.profiles (id, name, role)
select id, 'Nama Orang', 'owner'
from auth.users
where email = 'nama@elseagrosir.local'
on conflict (id) do update set role = 'owner', name = excluded.name;
```

Nama di situ yang tampil di aplikasi. Tanpa baris profil ini user
bisa login tapi tidak punya role, dan aplikasi menolak masuk. Untuk
kasir karyawan, pakai role `'kasir'`. Lupa kata sandi direset dari
dashboard Authentication (email `.local` tidak menerima email reset).

### 4. Deploy ke Vercel

1. Push repo ini ke GitHub.
2. Buka https://vercel.com, **Add New > Project**, import repo
   KasirKuy.
3. Di **Environment Variables**, isi dari Supabase Dashboard >
   Project Settings > API:
   - `NEXT_PUBLIC_SUPABASE_URL` — Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — anon public key
4. Deploy, buka URL-nya, login sebagai owner, cek produk muncul,
   lalu coba satu transaksi kecil dan cetak struknya.

## Printer struk (Epson TM-U220B)

Printer asli toko: **Epson TM-U220B** dot matrix USB, kertas roll
**76mm**, area cetak ±63mm, **40 kolom** karakter Font A, ESC/POS.
Autocutter tidak dipakai, struk disobek manual. Format struk sudah
dirancang untuk itu: teks monospace tepat 40 kolom, nama produk
panjang dibungkus, angka rata kanan. Di halaman Pengaturan: lebar
kertas **76** mm, kolom struk **40** — ubah hanya bila ganti
printer/kertas.

Header tersimpan di printer dari program lama **jangan dimatikan** —
itu bukan error, kop struk memang diatur dari sana.

Tiga mode cetak, dipilih di layar kasir / detail riwayat desktop
(pilihan tersimpan di browser laptop kasir):

1. **Jembatan lokal** — agen kecil di laptop toko mencetak teks
   langsung lewat driver Windows, tanpa dialog print, dan aplikasi
   lama tidak disentuh. Ini jalur yang dipakai di ELSEA.
2. **Browser** — dialog print browser lewat driver Windows:
   pastikan TM-U220B terpilih, skala **100%**, margin **None**, dan
   header/footer browser dimatikan.
3. **USB langsung** — raw ESC/POS via WebUSB (Chrome/Edge, HTTPS).
   Di Windows driver Epson bisa memegang interface printer; mengganti
   ke WinUSB membuat printer tidak bisa lagi dipakai print biasa
   sampai driver dikembalikan, jadi aktifkan hanya bila paham
   konsekuensinya.

Struk tercetak otomatis sesudah pembayaran dan bisa dicetak ulang
dari Riwayat. Bila mode terpilih gagal (printer mati, kabel lepas),
transaksi tetap selesai dan aplikasi menawarkan cetak via Browser
sebagai fallback.

## Catatan jujur free tier

- **Supabase free**: project **pause otomatis bila sekitar 1 minggu
  tidak ada aktivitas**. Toko yang buka tiap hari tidak kena; kalau
  libur panjang, klik Restore di dashboard sebelum kasir dipakai.
- **Tidak ada backup otomatis di free tier.** Backup manual berkala
  itu wajib: export CSV tabel `products`, `customers`,
  `transactions`, `transaction_items` seminggu sekali dan simpan di
  luar Supabase, atau `pg_dump` dari connection string.
- **Vercel Hobby** gratis untuk penggunaan non-komersial/pribadi.
  Kalau KasirKuy dijual ke toko lain, naik ke Vercel Pro dan
  Supabase Pro (backup otomatis, tidak pause).
- Biaya uji coba satu toko: **Rp0/bulan** di luar internet toko.

## Jalan lokal (pengembangan)

```bash
npm install
cp .env.example .env.local   # isi URL + anon key project Supabase
npm run dev                  # http://localhost:3000
```

Verifikasi:

```bash
npm run typecheck   # tsc --noEmit
npm test            # unit test (vitest)
npm run test:sql    # uji migrations + RPC di Postgres WASM lokal (PGlite)
npm run build
```

## Struktur

- `src/app/(app)/kasir` — layar kasir klik/tombol
- `src/app/(app)/produk` — master produk + kategori + import/export
- `src/app/(app)/barang-masuk` — pengiriman per supplier
- `src/app/(app)/stok` — stok gudang (tab Ringkasan/Opname/Buka
  Eceran/Mutasi)
- `src/app/(app)/pelanggan`, `riwayat`, `laporan`, `pengaturan`
- `src/lib/cart.ts` — logika keranjang murni (teruji unit test)
- `src/lib/katalog-cache.ts` — cache katalog kasir di localStorage
- `src/lib/receipt.ts` — format struk teks 40 kolom TM-U220B
- `src/lib/supabase/cookie-sesi.ts` + `src/lib/tab-sesi.ts` — sesi
  login: tutup tab/browser otomatis logout
- `supabase/migrations/` — skema, RLS, RPC atomik
- `supabase/seed.sql` — data awal toko
