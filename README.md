# KasirKuy

Sistem kasir online untuk **TOKO ELSEA — ELSEA GROSIR**, grosir beras
dan sembako di Jl. Balai Desa Kepuharjo, Ngijo, Karangploso, Malang.

KasirKuy dibuat mengikuti cara kerja grosir yang sebenarnya: transaksi
bernilai besar, pelanggan reseller yang dapat potongan, nota yang
belum selesai dibayar, stok gudang yang harus selalu cocok, dan
printer struk dot matrix lama yang masih dipakai toko. Satu web untuk
satu toko, data toko terpisah total dari toko lain.

Tanpa scanner barcode, tanpa payment gateway (pembayaran manual
tunai/transfer), dan tanpa piutang atau tempo. Internet toko wajib
ada, tetapi katalog produk tersimpan di browser kasir supaya
pencarian tetap instan walau internet lambat.

## Kasir

Layar utama untuk melayani pembeli. Semua serba klik dan tombol,
tanpa shortcut keyboard, supaya gampang dipakai siapa pun yang jaga.

- Cari produk dengan mengetik nama, atau pilih dari daftar per
  kategori lewat tombol **Daftar**.
- Qty diatur dengan tombol −/+ atau diketik langsung.
- **Harga terkunci ke data produk.** Kasir tidak bisa mengubah harga
  saat transaksi; potongan hanya lewat diskon, jadi tidak ada harga
  yang berubah diam-diam.
- Pelanggan dibedakan **Umum** dan **Reseller**. Diskon per barang
  dan diskon total hanya bisa diberikan ke reseller, pelanggan umum
  tidak bisa diberi diskon.
- Transaksi yang belum selesai bisa disimpan sebagai **nota
  pending** lalu dilanjutkan nanti, misalnya pembeli masih ambil
  barang tambahan. Selama pending, stok barang di nota itu
  **ditahan** dan tidak bisa terjual ke pembeli lain, jadi barang
  yang sudah dijanjikan tidak kehabisan di tengah jalan.
- Sesudah bayar, kembalian terhitung otomatis. Dari laptop/desktop
  struk langsung tercetak otomatis sekali; dari HP tidak otomatis,
  kasir menitipkannya manual lewat tombol Cetak di Toko. Tombol
  Cetak Nota tetap ada untuk cetak ulang. Nomor invoice urut per
  hari dengan format yang sama seperti aplikasi lama toko.

## Produk

Tempat mengelola semua barang yang dijual: nama, merk, kategori,
harga jual, harga beli, dan stok. Margin keuntungan tiap produk
langsung kelihatan.

- Kategori barang dikelola dari halaman ini juga.
- Ratusan produk bisa dimasukkan sekaligus lewat **import Excel**,
  dan daftar produk bisa di-export kembali ke Excel.
- Produk yang sudah tidak dijual cukup **dinonaktifkan**: hilang
  dari kasir, tetapi riwayat penjualan lamanya tetap utuh. Bisa
  diaktifkan lagi kapan saja.
- Produk kemasan besar bisa dihubungkan ke produk ecerannya,
  misalnya 1 dus terhubung ke 40 pcs, untuk fitur buka eceran di
  gudang.

## Barang Masuk

Untuk mencatat barang datang dari supplier. Satu pengiriman bisa
berisi banyak barang sekaligus dan disimpan sekali, stok langsung
bertambah sesuai isinya.

Harga beli produk menyesuaikan otomatis menjadi rata-rata tertimbang
antara stok lama dan barang yang baru masuk, jadi perhitungan laba
tetap masuk akal walau harga dari supplier naik-turun. Riwayat
pengiriman bisa difilter berdasarkan tanggal dan supplier.

## Stok Gudang

Pusat kendali persediaan, terbagi empat tab:

- **Ringkasan** — jumlah produk aktif, total stok baik dan rusak,
  nilai stok dalam rupiah (harga jual dan modal), daftar stok
  menipis, dan **peringatan stok & saran order**: aplikasi menghitung
  laju penjualan tiap barang dan memperkirakan kapan habis, lalu
  menyarankan berapa yang perlu dipesan lagi.
- **Opname** — mencocokkan stok di aplikasi dengan hitungan fisik di
  gudang; selisihnya tercatat sebagai koreksi.
- **Buka Eceran** — membuka kemasan besar menjadi eceran. Stok
  kemasan berkurang, stok eceran bertambah, dan harga beli eceran
  terhitung sendiri dari harga kemasannya.
- **Mutasi** — riwayat semua pergerakan stok: masuk, terjual,
  koreksi, pindah ke rusak, dan buka eceran.

Stok dibedakan **baik** dan **rusak**, dan stok tidak akan pernah
minus: penjualan yang melebihi stok tersedia ditolak aplikasi.

## Pelanggan

Daftar pelanggan bernama selain pembeli umum, lengkap dengan tipe
Umum atau Reseller. Pelanggan bertipe reseller otomatis membuka
fitur diskon saat dipilih di kasir, dan badge Reseller-nya tampil di
kasir maupun riwayat transaksi.

## Riwayat Transaksi

Semua penjualan yang selesai dan yang dibatalkan, lengkap dengan
isi barangnya langsung di tabel, jadi tidak perlu membuka satu-satu
untuk tahu transaksi itu isinya apa.

- Pencarian bisa memakai **nomor invoice, nama pelanggan, atau nama
  barang** di dalam transaksi.
- Filter berdasarkan rentang tanggal.
- Klik transaksi untuk melihat detail dan mencetak ulang struknya.
- Transaksi tidak bisa dihapus. Kalau salah, transaksi di-**void**:
  stok kembali seperti semula, tetapi catatannya tetap ada sebagai
  jejak, jadi penjualan tidak bisa dihilangkan diam-diam.

## Laporan

Laporan penjualan harian untuk owner: omzet, **laba hari ini**, dan
**laba per produk** supaya kelihatan barang mana yang paling
menguntungkan. Laba dihitung dari harga beli pada saat barang
terjual, bukan harga beli terbaru, jadi angkanya tidak berubah
belakangan.

## Pengaturan

Nama toko, alamat, nomor telepon, dan pengaturan struk untuk kop
nota.

## Akun dan keamanan

Ada dua jenis akun. **Owner** membuka semua menu, melihat semua
transaksi dari akun mana pun, melihat laporan laba dan harga beli,
dan bisa membatalkan transaksi. **Kasir** hanya membuka layar kasir
dan riwayat transaksinya sendiri. Di ELSEA GROSIR, keempat admin
keluarga semuanya owner supaya bisa gantian pegang kasir, gudang,
dan laporan.

Demi keamanan, **menutup tab atau browser otomatis logout** dan
wajib login lagi untuk lanjut jualan. Memuat ulang halaman tidak
membuat logout, dan laptop yang tertidur tetap dalam keadaan login.
Tampilan bisa diganti mode terang atau gelap sesuai selera yang
jaga.

## Struk dan printer

Struk dirancang untuk printer dot matrix **Epson TM-U220B** kertas
roll 76mm yang sudah ada di toko: teks rapi 40 kolom, nama produk
panjang dibungkus otomatis, angka rata kanan, dan disobek manual
karena autocutter tidak dipakai. Aplikasi lama toko tidak diganggu;
KasirKuy berjalan berdampingan selama masa uji coba.

Pilihan alat cetak hanya tampil di komputer kasir. Di HP pilihan itu
disembunyikan karena memang tidak bisa mencetak dari sana, tetapi
semua menu lain tetap bisa dibuka dari HP untuk memantau toko.
Titipan cetak dari HP hanya diambil perangkat yang saklar
"Perangkat ini laptop toko" di lipatan Cetak dinyalakan sekali di
laptop toko yang tersambung printer; perangkat lain tidak ikut
mengambil antrean, dan cetak tidak pernah jatuh ke printer default.
