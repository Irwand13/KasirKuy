# Aplikasi Desktop KasirKuy

Aplikasi untuk **laptop toko**: membuka KasirKuy seperti website, tapi
jembatan cetak printer sudah menyatu di dalam aplikasi. Tidak perlu
agen terpisah, tidak perlu terminal.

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
4. Buka aplikasi, login seperti di website. Selama aplikasi tinggal
   di tray, login tetap awet. Kalau aplikasi dikeluarkan beneran lalu
   dibuka lagi, mungkin diminta login lagi, mengikuti aturan website
   (tutup tab = logout).
5. Di KasirKuy, mode Cetak pilih **Jembatan lokal**. Status harus
   terbaca **"Agen hidup: (nama printer)"**. Tes satu transaksi kecil:
   nota harus keluar sendiri sesudah bayar.

Aplikasi jalan otomatis setiap login Windows. Menutup jendela hanya
menyembunyikannya ke tray (ikon kecil dekat jam) supaya antrean cetak
dari HP tetap jalan walau jendela ditutup atau diminimize.

## Berhenti / keluar

- Sembunyi sementara: tutup jendela seperti biasa, aplikasi tetap
  jalan di tray.
- Keluar beneran: klik kanan ikon KasirKuy di tray, pilih **Keluar**.
  Selama aplikasi keluar, titip cetak dari HP menunggu di antrean dan
  tercetak begitu aplikasi dibuka lagi.
- Matikan jalan otomatis: klik kanan ikon tray, hilangkan centang
  **Jalan otomatis saat login Windows**.
- Hapus permanen: Settings → Apps → KasirKuy → Uninstall.

## Pindah dari agen cetak lama

Kalau agen PowerShell lama (KasirKuy Print Bridge) masih jalan, ia
memakai port yang sama. Aplikasi desktop akan menunggu dan mengambil
alih sendiri begitu agen lama dimatikan. Sesudah aplikasi desktop
terbukti mencetak, hapus shortcut agen lama di Desktop dan folder
Startup (`shell:startup`) supaya tidak jalan lagi.

## Batas tahap 1

- **Belum bisa offline.** Wifi/internet toko mati, transaksi belum
  bisa disimpan, sama seperti website. Mode offline antre transaksi
  adalah tahap 2.
- Printer tetap Epson TM-U220B lewat driver Windows yang ada; driver
  tidak diganti, aplikasi vendor lama tetap bisa mencetak.
- Update aplikasi masih manual: unduh installer baru, pasang menimpa
  yang lama. Data dan login tidak hilang.
