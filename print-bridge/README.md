# Jembatan Cetak KasirKuy

Agen kecil di laptop toko supaya KasirKuy mencetak struk **teks langsung**
(cepat dan jelas seperti aplikasi lama) tanpa mengganti driver Windows.
Aplikasi vendor lama tetap bisa memakai printer Epson TM-U220B yang sama.

Agen jalan **tersembunyi total**: tanpa jendela terminal dan tanpa ikon
taskbar. Sesudah dipasang sekali, agen hidup sendiri setiap login Windows,
dan kalau suatu saat mati bisa dinyalakan lagi dari tombol di web KasirKuy.

## Cara pasang (sekali saja, di laptop toko)

1. Pastikan printer Epson TM-U220B menyala, kabel USB terpasang, dan
   printer muncul di Windows (Settings → Printers).
2. Salin folder ini ke laptop toko (flashdisk/WhatsApp/Drive).
3. Klik dua kali **Pasang-Jembatan-Cetak.bat**. Bila Windows bertanya,
   izinkan menjalankan. Tidak perlu akses admin dan tidak perlu mengetik
   apa pun di terminal.
4. Agen terpasang, langsung dijalankan, dan jalan otomatis tersembunyi
   setiap login Windows. Installer juga mendaftarkan protokol
   `kasirkuy-print://` supaya tombol di web bisa menghidupkan agen.
5. Buka KasirKuy di Chrome, klik lipatan **Cetak** di kanan atas,
   pilih **Jembatan lokal**. Status harus terbaca
   **"Agen hidup: (nama printer)"**.
6. Di lipatan Cetak yang sama, nyalakan saklar **"Perangkat ini
   laptop toko"** sekali di laptop toko ini. Hanya perangkat yang
   saklarnya menyala yang mengambil titipan cetak dari HP; jangan
   nyalakan di laptop/HP lain. Agen hanya mencetak ke printer Epson
   TM-U220 yang ditemukan, tidak pernah jatuh ke printer default.
7. Tes satu transaksi kecil. Selesai bayar, struk langsung tercetak
   tanpa dialog print.

## Kalau agen mati: nyalakan dari web

Di KasirKuy, mode **Jembatan lokal** menampilkan tombol
**Nyalakan Jembatan** bila agen tidak menjawab. Klik tombol itu, agen
hidup lagi di latar dan status berubah menjadi "Agen hidup" dalam
beberapa detik.

Pada klik pertama Chrome bertanya izin membuka aplikasi; izinkan dan
centang **selalu izinkan** supaya klik berikutnya langsung jalan.
Tombol ini hanya bekerja di laptop yang sudah pernah menjalankan
Pasang-Jembatan-Cetak.bat sekali.

## Cara cek agen hidup

- Di KasirKuy: status pada mode Jembatan lokal.
- Manual: buka `http://127.0.0.1:8917/ping` di browser laptop toko.
  Jawaban sehat: `{"ok":true,"printer":"..."}`.

## Cara berhenti / menghapus

Agen tidak punya jendela, jadi berhenti sementara lewat Task Manager:
tekan Ctrl+Shift+Esc, cari proses **Windows PowerShell** yang menjalankan
KasirKuyPrintBridge, lalu End task. Agen hidup lagi pada login Windows
berikutnya, atau kapan saja lewat tombol **Nyalakan Jembatan** di web.

Hapus permanen:

1. Hapus shortcut **KasirKuy Print Bridge** di Desktop dan di folder
   Startup (tekan Win+R, ketik `shell:startup`).
2. Hapus folder `%LOCALAPPDATA%\KasirKuyPrintBridge`.
3. Hapus kunci registry `HKCU\Software\Classes\kasirkuy-print`
   (buka Registry Editor, cari kunci itu, klik kanan → Delete).

## Bila gagal

- **"Agen tidak menjawab"** — klik tombol **Nyalakan Jembatan** di
  KasirKuy. Bila tombol tidak bereaksi apa pun, protokolnya belum
  terdaftar: jalankan Pasang-Jembatan-Cetak.bat sekali lagi.
- **"Printer tidak ditemukan"** — periksa kabel USB, printer menyala,
  dan nama printer di Windows mengandung EPSON/TM-U220. Bila nama
  printernya lain, jalankan agen dengan parameter:
  `powershell -ExecutionPolicy Bypass -File KasirKuyPrintBridge.ps1 -PrinterName "Nama Printer Di Windows"`.
- **Struk tidak keluar tapi tidak ada error** — periksa antrean cetak
  Windows dan kertas/ribbon printer.
- Cetak gagal tidak membatalkan transaksi; KasirKuy menawarkan tombol
  **Cetak via Browser** sebagai cadangan.

## Keamanan

Agen hanya mendengarkan `127.0.0.1` (laptop itu sendiri), hanya menerima
permintaan dari `https://kasirelsea.vercel.app`, dan payload dibatasi
64 KB. Tidak ada data yang dikirim keluar. Protokol `kasirkuy-print://`
hanya menjalankan agen yang sama; situs lain yang mencoba membukanya
tetap harus melewati izin Chrome, dan agennya sendiri tetap menolak
permintaan cetak dari origin selain KasirKuy.
