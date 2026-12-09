// Jembatan IPC sempit khusus layar kasir lokal. Di halaman web
// KasirKuy tidak ada yang dibuka: preload hanya mengekspos API
// bila halamannya berkas lokal aplikasi sendiri.

const { contextBridge, ipcRenderer } = require("electron");

if (window.location.protocol === "https:" && window.location.hostname === "kasirelsea.vercel.app") {
  // Halaman web hanya boleh melaporkan saklar perangkat toko +
  // mode cetak ke proses utama. Tidak ada API data/token di sini.
  contextBridge.exposeInMainWorld("kasirDesktop", {
    laporPerangkatToko: (aktif, mode) =>
      ipcRenderer.invoke("desktop:lapor-perangkat-toko", aktif, mode),
    // Logout mode online ikut menghapus sesi mode offline.
    // Antrean offline yang belum terkirim tidak disentuh.
    keluarSesi: () => ipcRenderer.invoke("desktop:keluar-sesi"),
  });
}

if (window.location.protocol === "file:") {
  contextBridge.exposeInMainWorld("kasirOffline", {
    keadaan: () => ipcRenderer.invoke("offline:keadaan"),
    cekKoneksi: () => ipcRenderer.invoke("offline:cek-koneksi"),
    login: (email, sandi) => ipcRenderer.invoke("offline:login", email, sandi),
    keluar: () => ipcRenderer.invoke("offline:keluar"),
    segarkan: () => ipcRenderer.invoke("offline:segarkan"),
    kirim: () => ipcRenderer.invoke("offline:kirim"),
    buatTransaksi: (isian) => ipcRenderer.invoke("offline:buat-transaksi", isian),
    cobaLagi: (clientUuid) => ipcRenderer.invoke("offline:coba-lagi", clientUuid),
    buangGagal: (clientUuid) => ipcRenderer.invoke("offline:buang-gagal", clientUuid),
    cetakUlang: (clientUuid) => ipcRenderer.invoke("offline:cetak-ulang", clientUuid),
    akuiDataRusak: () => ipcRenderer.invoke("offline:akui-data-rusak"),
    pindahModeOnlineOtomatis: () =>
      ipcRenderer.invoke("offline:pindah-mode-online-otomatis"),
    onPerubahan: (cb) => {
      ipcRenderer.on("offline:perubahan", (_e, keadaan) => cb(keadaan));
    },
  });
}
