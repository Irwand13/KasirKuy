# Jembatan Cetak KasirKuy

Agen kecil di laptop toko supaya KasirKuy mencetak struk **teks langsung**
(cepat dan jelas seperti aplikasi lama) tanpa mengganti driver Windows.
Aplikasi vendor lama tetap bisa memakai printer Epson TM-U220B yang sama.

## Cara pasang (sekali saja, di laptop toko)

1. Pastikan printer Epson TM-U220B menyala, kabel USB terpasang, dan
   printer muncul di Windows (Settings → Printers).
2. Salin folder ini ke laptop toko (flashdisk/WhatsApp/Drive).
3. Klik dua kali **Pasang-Jembatan-Cetak.bat**. Bila Windows bertanya,
   izinkan menjalankan.
4. Agen terpasang, jalan otomatis setiap login Windows, dan langsung
   dijalankan. Jendelanya mengecil di taskbar, jangan ditutup selama
   kasir dipakai.
5. Buka KasirKuy di Chrome, klik lipatan **Cetak** di kanan atas,
   pilih **Jembatan lokal**. Status harus terbaca
   **"Agen hidup: (nama printer)"**.
6. Tes satu transaksi kecil. Selesai bayar, struk langsung tercetak
   tanpa dialog print.

## Cara cek agen hidup

- Di KasirKuy: status pada mode Jembatan lokal.
- Manual: buka `http://127.0.0.1:8917/ping` di browser laptop toko.
  Jawaban sehat: `{"ok":true,"printer":"..."}`.

## Cara berhenti / menghapus

- Berhenti sementara: tutup jendela **KasirKuy Print Bridge** di taskbar.
- Hapus permanen: hapus shortcut **KasirKuy Print Bridge** di Desktop
  dan di folder Startup (tekan Win+R, ketik `shell:startup`), lalu hapus
  folder `%LOCALAPPDATA%\KasirKuyPrintBridge`.

## Bila gagal

- **"Agen tidak menjawab"** — agen belum jalan. Klik dua kali shortcut
  **KasirKuy Print Bridge** di Desktop.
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
64 KB. Tidak ada data yang dikirim keluar.
