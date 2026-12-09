# Aplikasi Desktop KasirKuy

Aplikasi untuk **laptop toko**: membuka KasirKuy seperti website, tapi
jembatan cetak printer sudah menyatu di dalam aplikasi. Tidak perlu
agen terpisah, tidak perlu terminal. Wifi/internet toko mati pun
tetap bisa kasiran lewat **Kasir Offline** (tahap 2): nota tercetak,
transaksi antre di laptop dan terkirim sendiri begitu internet balik.

- **Website** (kasirelsea.vercel.app) tetap dipakai dari **HP**: pantau
  transaksi, laporan, stok, titip cetak nota.
- **Aplikasi desktop** dipakai di **laptop toko**: kasiran dan cetak
  nota langsung.
- **Data satu** di server yang sama. Transaksi dari laptop langsung
  muncul di HP, stok berkurang sama, titip cetak dari HP dicetak
  aplikasi desktop ini.

## Cara pasang di laptop toko

1. Unduh installer `KasirKuy-Setup-....exe` (dari GitHub Actions,
   artifact **KasirKuy-Setup**).
2. Klik dua kali installernya. Windows mungkin menampilkan peringatan
   biru **"Windows protected your PC"** karena aplikasi belum punya
   sertifikat berbayar. Klik **More info**, lalu **Run anyway**. Ini
   hanya sekali saat pasang pertama.
3. Ikuti pemasangan, selesai. Shortcut **KasirKuy** muncul di Desktop
   dan Start Menu.
4. Buka aplikasi, login. Selama aplikasi tinggal di tray (tutup
   jendela), login tetap awet dan antrean cetak jalan di latar.
   Kalau aplikasi dikeluarkan beneran (menu tray → **Keluar**),
   sesi mode online dihapus (dibuka lagi mode online wajib login),
   tetapi sesi Kasir Offline tersimpan permanen: login offline
   cuma sekali, dibuka lagi langsung kasiran offline. Antrean
   offline yang belum terkirim tidak ikut terhapus. Sesi offline
   hanya terhapus oleh log out eksplisit.
5. Di KasirKuy, mode Cetak pilih **Jembatan lokal**. Status harus
   terbaca **"Agen hidup: (nama printer)"**. Tes satu transaksi kecil:
   nota harus keluar sendiri sesudah bayar.
6. Di lipatan Cetak yang sama, nyalakan saklar **"Perangkat ini
   laptop toko"** sekali di laptop toko ini. Hanya perangkat yang
   saklarnya menyala yang mengambil titipan cetak dari HP; jangan
   nyalakan di laptop/HP lain. Cetak hanya ke printer Epson
   TM-U220 yang ditemukan, tidak pernah jatuh ke printer default.

Aplikasi jalan otomatis setiap login Windows. Menutup jendela hanya
menyembunyikannya ke tray (ikon kecil dekat jam) supaya antrean cetak
dari HP tetap jalan walau jendela ditutup atau diminimize.

## Berhenti / keluar

- Sembunyi sementara: tutup jendela seperti biasa, aplikasi tetap
  jalan di tray.
- Keluar beneran: klik kanan ikon KasirKuy di tray, pilih **Keluar**.
  Sesi mode online dihapus; sesi Kasir Offline tetap, dibuka lagi
  langsung kasiran offline tanpa login. Selama aplikasi
  keluar, titip cetak dari HP menunggu di antrean dan tercetak
  begitu aplikasi dibuka lagi.
- Matikan jalan otomatis: klik kanan ikon tray, hilangkan centang
  **Jalan otomatis saat login Windows**.
- Hapus permanen: Settings → Apps → KasirKuy → Uninstall.

## Pindah dari agen cetak lama

Kalau agen PowerShell lama (KasirKuy Print Bridge) masih jalan, ia
memakai port yang sama. Aplikasi desktop akan menunggu dan mengambil
alih sendiri begitu agen lama dimatikan. Sesudah aplikasi desktop
terbukti mencetak, hapus shortcut agen lama di Desktop dan folder
Startup (`shell:startup`) supaya tidak jalan lagi.

## Kasir Offline (wifi mati tetap kasiran)

Syarat sekali di awal, saat internet ada:

1. Jalankan migrasi `supabase/migrations/0011_checkout_offline.sql`
   sekali di Supabase SQL Editor. Urutannya aman sebelum atau
   sesudah aplikasi dipasang: sebelum migrasi jalan, transaksi
   offline hanya menunggu di antrean lokal, tidak hilang.
2. Buka **Mode Offline** (klik kanan ikon tray → Mode Offline),
   login dengan akun KasirKuy yang sama seperti website. Katalog
   produk, pelanggan, dan kop toko tersimpan di laptop; layar
   menunjukkan "Data per HH:MM". Katalog disegarkan otomatis
   berkala dan lewat tombol **Segarkan Katalog**.

Saat wifi mati:

- Mode online yang gagal dimuat otomatis beralih ke layar Kasir
  Offline di jendela aplikasi yang sama. Begitu online lagi,
  aplikasi langsung pindah sendiri ke mode online (tanpa tombol),
  asal keranjang kosong; keranjang berisi ditunda dengan
  pemberitahuan sampai kosong. Pindah manual lewat menu tray
  (**Mode Online** / **Mode Offline**). Muat mode online yang
  gagal atau terlalu lama kembali ke layar offline dengan pesan,
  tidak macet, dan dicoba lagi otomatis.
- Kasiran seperti biasa: cari produk, keranjang, pilih pelanggan
  tersimpan, diskon per pcs + diskon total hanya reseller, harga
  terkunci master, qty melebihi stok ditolak dengan peringatan
  sisa, uang diterima terisi harga pas dan bisa diedit, metode
  tunai/transfer/EDC. Klik **Bayar**, nota langsung tercetak.
- Nomor di nota offline adalah nomor sementara **OFL-YYMMDD-0001**.
  Begitu internet balik, antrean terkirim berurutan sendiri (atau
  tombol **Kirim Sekarang**) dan server memberi nomor invoice final
  **PJF1-...**; pasangan OFL → PJF1 tampil di daftar antrean.
  Kirim ulang tidak menggandakan transaksi: stok hanya berkurang
  sekali walau jawaban server sempat tidak sampai.
- Sesi terakhir yang pernah login boleh kasiran offline. Tombol
  **Keluar** di layar offline menghapus sesi itu; antrean yang
  belum terkirim tetap tersimpan dan terkirim sesudah login lagi.

Bila pengiriman ditolak server (mis. stok di server ternyata
kurang), transaksi berstatus **Gagal** beserta alasannya dan tidak
dicoba ulang sendiri. Owner memutuskan: **Coba Lagi** sesudah stok
dibetulkan di web, atau **Buang** (stok lokal dikembalikan).
Transaksi tidak pernah hilang diam-diam.

Batas mode offline:

- Hanya penjualan. Simpan pending offline dan tambah pelanggan
  offline tidak termasuk; produk, gudang, pelanggan baru, dan
  laporan tetap lewat web saat online.
- Stok dan harga mengikuti katalog tersimpan terakhir. Barang yang
  stoknya berubah sesudah katalog disegarkan bisa ditolak server
  saat sinkron, lalu masuk daftar Gagal di atas.
- Printer tetap Epson TM-U220B lewat driver Windows yang ada; driver
  tidak diganti, aplikasi vendor lama tetap bisa mencetak.
- Data, antrean, dan login tidak hilang saat aplikasi diperbarui.
- Sesi login berakhir saat sinkron: antrean berhenti dalam keadaan
  menunggu (bukan gagal), kasiran offline tetap jalan dengan
  identitas terakhir, panel login muncul lagi untuk login ulang
  saat online, dan antrean terkirim sendiri sesudah login. Server sibuk/jaringan putus
  dicoba lagi otomatis dengan jadwal yang tampil di layar.
- Berkas data offline disimpan dua generasi (utama + cadangan
  .bak). Berkas utama rusak dipulihkan dari cadangan dengan
  peringatan di layar; berkas rusak disimpan untuk diperiksa.
- Titipan cetak dari HP tetap diambil selagi layar Kasir Offline
  tampil, dan layar yang terbuka karena wifi mati kembali ke web
  sendiri saat internet balik bila keranjang kosong.

## Update otomatis

Mulai versi 0.3.0 aplikasi memeriksa versi baru sendiri saat mulai
dan tiap 4 jam, lalu mengunduhnya di latar dari GitHub Releases
repo KasirKuy. Sesudah unduhan siap muncul pertanyaan
**"Restart sekarang"** atau **"Nanti"**: restart memasang update,
Nanti berarti update terpasang saat aplikasi dikeluarkan beneran.
Aplikasi tidak pernah restart sendiri di tengah kasiran. Gagal
memeriksa (mis. internet mati) diam saja dan dicoba lagi nanti.
Menu tray juga ada **Periksa update** manual dan nomor versi
aplikasi yang sedang jalan.

Pasang 0.3.0 adalah install manual terakhir: sesudah itu update
aplikasi desktop datang sendiri seperti di atas. Update website
(tampilan dan fitur kasir web) tetap langsung live tanpa install
ulang apa pun, aplikasi desktop ikut karena membuka web yang sama.
Karena aplikasi belum punya sertifikat berbayar, Windows mungkin
tetap menampilkan peringatan SmartScreen saat update memasang;
klik **More info** lalu **Run anyway** bila muncul.
