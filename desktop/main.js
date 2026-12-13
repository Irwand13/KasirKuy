// Aplikasi desktop KasirKuy untuk laptop toko: membuka web KasirKuy
// apa adanya (data satu di server, sama dengan HP) plus jembatan
// cetak lokal menyatu, jadi tidak perlu agen terpisah lagi. Tahap 2
// menambah layar kasir lokal: wifi mati tetap bisa kasiran, nota
// tercetak, transaksi antre dan terkirim sendiri saat internet balik.

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  net,
  safeStorage,
  session,
  shell,
} = require("electron");
const { autoUpdater } = require("electron-updater");
const { siapkanUpdateOtomatis } = require("./update");
const fs = require("node:fs");
const path = require("node:path");
const { mulaiJembatan, berhentiJembatan, namaPrinter } = require("./jembatan");
const { cetakRaw } = require("./cetak-windows");
const { SUPABASE_URL, SUPABASE_ANON_KEY, URL_WEB } = require("./konfigurasi");
const { Penyimpanan } = require("./offline/penyimpanan");
const { buatKlien } = require("./offline/supabase");
const { MesinSinkron } = require("./offline/sinkron");
const { buatPengambilTitipan } = require("./offline/titipan");
const logika = require("./offline/logika");
const { buatPemindahLayar } = require("./pindah-layar");
const { bersihkanSesiSaatKeluar } = require("./keluar-aplikasi");
const { batasiZoom, levelZoomBerikutnya } = require("./zoom");

// Akselerasi GPU di sebagian laptop Windows membuat jendela
// Electron tampil putih polos sesudah disembunyikan ke tray /
// dimaksimalkan, walau halamannya sehat. Kasir tidak butuh GPU,
// jadi matikan demi layar yang selalu tercat.
app.disableHardwareAcceleration();

const HOST_DIIZINKAN = new Set(["kasirelsea.vercel.app"]);
const BERKAS_LAYAR_OFFLINE = path.join(__dirname, "layar", "kasir.html");

if (process.env.KASIRKUY_USERDATA) {
  app.setPath("userData", process.env.KASIRKUY_USERDATA);
}

let jendela = null;
let tray = null;
let benarBenarKeluar = false;
let mesin = null;
let updateOtomatis = null;

function berkasPengaturan() {
  return path.join(app.getPath("userData"), "pengaturan.json");
}

function bacaPengaturan() {
  try {
    return JSON.parse(fs.readFileSync(berkasPengaturan(), "utf8"));
  } catch {
    return { jalanOtomatis: true };
  }
}

function simpanPengaturan(pengaturan) {
  fs.mkdirSync(path.dirname(berkasPengaturan()), { recursive: true });
  const gabungan = { ...bacaPengaturan(), ...pengaturan };
  fs.writeFileSync(berkasPengaturan(), JSON.stringify(gabungan), "utf8");
  return gabungan;
}

function terapkanJalanOtomatis(aktif) {
  if (process.platform !== "win32" && process.platform !== "darwin") return;
  app.setLoginItemSettings({ openAtLogin: aktif, openAsHidden: false });
}

// Ikon bag yang sama dengan web; PNG-nya tertanam di dalam icon.svg.
function ikonAplikasi() {
  try {
    const svg = fs.readFileSync(path.join(__dirname, "assets", "icon.svg"), "utf8");
    const cocok = svg.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/);
    if (cocok) return nativeImage.createFromBuffer(Buffer.from(cocok[1], "base64"));
  } catch {
    // tanpa ikon pun aplikasi tetap jalan
  }
  return nativeImage.createEmpty();
}

function tampilkanJendela() {
  if (!jendela) return;
  if (jendela.isMinimized()) jendela.restore();
  jendela.show();
  jendela.focus();
  // Paksa cat ulang: jendela yang lama di tray kadang kembali
  // putih polos walau halamannya sehat.
  jendela.webContents.invalidate();
}

// Perpindahan mode online/offline tetap di jendela aplikasi
// yang sama, bukan membuka browser. Muat mode online berbatas
// waktu: gagal/terlalu lama kembali ke layar offline + pesan,
// tidak menggantung membuat jendela tidak bisa diklik. Saat
// online aplikasi pindah ke mode online otomatis (tanpa
// tombol, keranjang harus kosong); menu tray untuk manual.
const pemindahLayar = buatPemindahLayar({
  ambilJendela: () => jendela,
  urlWeb: URL_WEB,
  berkasOffline: BERKAS_LAYAR_OFFLINE,
  tampilkan: tampilkanJendela,
  catat: (pesan) => console.log(pesan),
  saatGagalOffline: () => {
    dialog
      .showMessageBox(jendela, {
        type: "error",
        title: "KasirKuy — Kasir Offline",
        message: "Layar Kasir Offline gagal dimuat.",
        detail: "Klik Muat Ulang untuk mencoba lagi.",
        buttons: ["Muat Ulang"],
        defaultId: 0,
      })
      .then(() => pemindahLayar.bukaKasirOffline(false));
  },
});
const bukaKasirOffline = (otomatis) =>
  pemindahLayar.bukaKasirOffline(otomatis);
const bukaWeb = () => pemindahLayar.bukaWeb();

function siarkanKeadaan() {
  if (!jendela || jendela.isDestroyed() || !mesin) return;
  if (jendela.webContents.getURL().startsWith("file:")) {
    jendela.webContents.send("offline:perubahan", mesin.keadaan());
  }
}

// Cetak nota antrean lewat cetak menyatu internal, bukan port 8917.
async function cetakNotaAntrean(tx) {
  const pengaturan = mesin.data.pengaturan;
  const byte = logika.buatByteEscPos(
    pengaturan,
    logika.dataNotaDariAntrean(tx),
    {
      potong: true,
      kopSudahTercetak:
        mesin.data.kopSudahTercetak === logika.sidikKop(pengaturan),
    },
  );
  try {
    await cetakRaw(Buffer.from(byte));
    mesin.data.kopSudahTercetak = logika.sidikKop(pengaturan);
  } catch (err) {
    mesin.data.kopSudahTercetak = null;
    throw err;
  }
}

function siapkanMesinOffline() {
  const codec =
    safeStorage.isEncryptionAvailable()
      ? {
          kunci: (teks) => safeStorage.encryptString(teks).toString("base64"),
          buka: (b64) =>
            safeStorage.decryptString(Buffer.from(b64, "base64")),
        }
      : null;
  const penyimpanan = new Penyimpanan(app.getPath("userData"), codec);
  mesin = new MesinSinkron({
    penyimpanan,
    // Pakai jaringan Chromium (net.fetch), bukan fetch Node proses
    // utama: jalur yang sama dengan web yang terbukti jalan di
    // laptop toko (proxy/sertifikat sistem ikut terbaca). Fetch
    // Node pernah gagal tersambung padahal internet ada.
    klien: buatKlien({
      url: SUPABASE_URL,
      anonKey: SUPABASE_ANON_KEY,
      fetchFn: (...args) => net.fetch(...args),
    }),
  });

  // Data contoh hanya untuk screenshot verifikasi tampilan.
  if (process.env.KASIRKUY_CONTOH === "1" && !mesin.sesi) {
    penyimpanan.simpanSesi({
      accessToken: "contoh",
      refreshToken: "contoh",
      expiresAt: Date.now() + 3600000,
      userId: "contoh",
      email: "kasir@elsea.local",
      profil: { name: "ADMIN", role: "owner" },
    });
    mesin.data.katalog = {
      savedAt: Date.now(),
      products: [
        { id: "p1", name: "WAROK BIRU 5KG", merk: "WAROK", category: "LUSIA PONOROGO", price: 78000, stock_good: 120, stock_held: 0, stock_tersedia: 118 },
        { id: "p2", name: "WAROK HIJAU 25KG", merk: "WAROK", category: "LUSIA PONOROGO", price: 363000, stock_good: 40, stock_held: 0, stock_tersedia: 40 },
        { id: "p3", name: "Gula KBA 50kg", merk: "KBA", category: "GULA", price: 880000, stock_good: 15, stock_held: 0, stock_tersedia: 15 },
        { id: "p4", name: "Minyak SunCo 2L", merk: "SunCo", category: "MINYAK", price: 262000, stock_good: 60, stock_held: 0, stock_tersedia: 60 },
        { id: "p5", name: "Beras Medium 5KG", merk: null, category: "BERAS", price: 74500, stock_good: 8, stock_held: 2, stock_tersedia: 6 },
        { id: "p6", name: "Bihun Jagung 300G", merk: null, category: null, price: 6500, stock_good: 0, stock_held: 0, stock_tersedia: 0 },
      ],
      customers: [
        { id: "c1", name: "TOKO IFA", type: "reseller", phone: null, address: null },
        { id: "c2", name: "BERKAH JAYA", type: "umum", phone: null, address: null },
      ],
    };
    mesin.data.antrean = [
      {
        clientUuid: "contoh-1",
        nomorSementara: logika.nomorSementara(new Date(), 1),
        dibuatPada: new Date().toISOString(),
        customerId: "c1",
        customerName: "TOKO IFA",
        customerType: "reseller",
        cashierName: "ADMIN",
        items: [{ productId: "p1", name: "WAROK BIRU 5KG", priceMaster: 78000, qty: 2, discountPerUnit: 1000 }],
        discountTotal: 0,
        subtotal: 154000,
        total: 154000,
        paid: 200000,
        change: 46000,
        paymentMethod: "tunai",
        status: "menunggu",
        invoiceFinal: null,
        transactionId: null,
        alasanGagal: null,
        percobaan: 0,
        terakhirCoba: null,
      },
    ];
    penyimpanan.simpanData();
  }

  ipcMain.handle("offline:keadaan", () => mesin.keadaan());
  // Indikator koneksi dicek proses utama lewat jaringan Chromium
  // yang sama dengan mode online; fetch renderer dari file://
  // pernah terbaca Offline padahal internet ada.
  ipcMain.handle("offline:cek-koneksi", async () => {
    try {
      const res = await net.fetch(URL_WEB + "/login", {
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      return res.status < 500;
    } catch {
      return false;
    }
  });
  ipcMain.handle("offline:login", async (_e, email, sandi) => {
    const keadaan = await mesin.login(email, sandi);
    mesin.kirimAntrean({ paksa: true }).then(siarkanKeadaan).catch(() => {});
    return keadaan;
  });
  // Keluar dari layar offline: sesi offline + sesi mode online
  // sama-sama dihapus, kembali ke login. Antrean utuh.
  ipcMain.handle("offline:keluar", async () => {
    const keadaan = mesin.keluar();
    await session
      .fromPartition("persist:kasirkuy")
      .clearStorageData()
      .catch(() => {});
    return keadaan;
  });
  // Logout dari mode online: sesi offline ikut dihapus supaya
  // pindah mode tidak menghidupkan login lama. Antrean utuh.
  ipcMain.handle("desktop:keluar-sesi", (e) => {
    const urlPengirim = e.senderFrame?.url || "";
    if (!urlPengirim.startsWith(URL_WEB)) return false;
    mesin.keluar();
    return true;
  });
  ipcMain.handle("offline:segarkan", () => mesin.segarkanKatalog());
  ipcMain.handle("offline:kirim", () => mesin.kirimAntrean({ paksa: true }));
  ipcMain.handle("offline:akui-data-rusak", () => {
    penyimpanan.akuiDataRusak();
    return mesin.keadaan();
  });
  // Halaman web melaporkan saklar perangkat toko + mode cetak,
  // disimpan supaya proses utama tahu gerbang titipan selagi
  // layar offline tampil. Tidak ada token yang lewat sini.
  ipcMain.handle("desktop:lapor-perangkat-toko", (_e, aktif, mode) => {
    simpanPengaturan({
      perangkatToko: Boolean(aktif),
      modeCetak: typeof mode === "string" ? mode : "browser",
    });
    return true;
  });
  ipcMain.handle("offline:buat-transaksi", async (_e, isian) => {
    const tx = mesin.buatTransaksi(isian);
    let cetakError = null;
    try {
      await cetakNotaAntrean(tx);
    } catch (err) {
      cetakError = err.message;
    }
    return { transaksi: tx, keadaan: mesin.keadaan(), cetakError };
  });
  ipcMain.handle("offline:coba-lagi", (_e, clientUuid) =>
    mesin.cobaLagi(clientUuid),
  );
  ipcMain.handle("offline:buang-gagal", (_e, clientUuid) =>
    mesin.buangGagal(clientUuid),
  );
  let sedangAutoModeOnline = false;
  let autoModeOnlineGagalPada = 0;
  ipcMain.handle("offline:pindah-mode-online-otomatis", async (e) => {
    const urlPengirim = e.senderFrame?.url || "";
    if (!urlPengirim.startsWith("file:")) return { ok: false, ditunda: true };
    if (sedangAutoModeOnline) return { ok: false, ditunda: true, cobaLagiMs: 5000 };
    const jeda = 60000 - (Date.now() - autoModeOnlineGagalPada);
    if (autoModeOnlineGagalPada && jeda > 0) {
      return { ok: false, ditunda: true, cobaLagiMs: jeda };
    }
    sedangAutoModeOnline = true;
    try {
      // Antrean dikirim sebelum pindah dan tetap dipegang proses
      // utama sesudah pindah; tidak hilang karena ganti layar.
      mesin.kirimAntrean().catch(() => {});
      const hasil = await bukaWeb();
      if (!hasil.ok) autoModeOnlineGagalPada = Date.now();
      mesin.kirimAntrean().catch(() => {});
      return hasil;
    } finally {
      sedangAutoModeOnline = false;
    }
  });
  ipcMain.handle("offline:cetak-ulang", async (_e, clientUuid) => {
    const tx = mesin.cariAntrean(clientUuid);
    if (!tx) throw new Error("Transaksi tidak ditemukan di antrean lokal.");
    await cetakNotaAntrean(tx);
    return true;
  });

  // Berkala: kirim antrean + segarkan katalog bila sesi ada. Gagal
  // jaringan diam saja, dicoba lagi putaran berikutnya.
  const putaran = async () => {
    if (!mesin.sesi) return;
    await mesin.kirimAntrean().catch(() => {});
    await mesin.segarkanKatalog().catch(() => {});
    siarkanKeadaan();
  };
  setTimeout(putaran, 15000);
  setInterval(putaran, 60000);

  // Titipan cetak HP tetap diambil selagi layar Kasir Offline
  // tampil. Di halaman web pendengar web yang bekerja, jadi
  // proses utama hanya jalan saat layar lokal yang tampil.
  const pengambilTitipan = buatPengambilTitipan({
    mesin,
    klien: mesin.klien,
    cetakRaw,
    printerSiap: async () =>
      process.platform !== "win32" ? false : Boolean(await namaPrinter()),
    bolehAmbil: () => {
      const pengaturan = bacaPengaturan();
      return (
        pengaturan.perangkatToko === true &&
        pengaturan.modeCetak === "bridge"
      );
    },
  });
  setInterval(() => {
    if (!jendela || jendela.isDestroyed()) return;
    if (!jendela.webContents.getURL().startsWith("file:")) return;
    pengambilTitipan.periksaSekali().catch(() => {});
  }, 5000);
}

async function segarkanMenuTray() {
  if (!tray) return;
  const pengaturan = bacaPengaturan();
  const printer = await namaPrinter();
  const statusPrinter =
    process.platform !== "win32"
      ? "Printer: mode pengembangan (bukan Windows)"
      : printer
        ? `Printer: ${printer}`
        : "Printer: tidak ditemukan";
  const menunggu = mesin
    ? mesin.data.antrean.filter((t) => t.status === "menunggu").length
    : 0;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Buka KasirKuy", click: tampilkanJendela },
      { label: "Mode Online", click: () => bukaWeb() },
      { label: "Mode Offline", click: () => bukaKasirOffline(false) },
      {
        label:
          menunggu > 0
            ? `Antrean offline: ${menunggu} menunggu kirim`
            : "Antrean offline: kosong",
        enabled: false,
      },
      { label: statusPrinter, enabled: false },
      { type: "separator" },
      {
        label: "Jalan otomatis saat login Windows",
        type: "checkbox",
        checked: pengaturan.jalanOtomatis !== false,
        click: (item) => {
          simpanPengaturan({ jalanOtomatis: item.checked });
          terapkanJalanOtomatis(item.checked);
        },
      },
      { type: "separator" },
      { label: `Versi aplikasi ${app.getVersion()}`, enabled: false },
      {
        label: "Periksa update",
        click: () => updateOtomatis?.periksa(true),
      },
      { type: "separator" },
      {
        label: "Keluar",
        click: () => {
          benarBenarKeluar = true;
          app.quit();
        },
      },
    ]),
  );
}

function buatJendela() {
  jendela = new BrowserWindow({
    width: Number(process.env.KASIRKUY_SCREENSHOT_LEBAR) || 1366,
    height:
      Number(process.env.KASIRKUY_SCREENSHOT_TINGGI) ||
      (process.env.KASIRKUY_SCREENSHOT ? 1180 : 768),
    minWidth: 1024,
    minHeight: 640,
    title: "KasirKuy",
    icon: ikonAplikasi(),
    autoHideMenuBar: true,
    backgroundColor: "#e8ede8",
    webPreferences: {
      // backgroundThrottling mati supaya antrean cetak tetap diperiksa
      // walau jendela diminimize atau ketutup aplikasi lain.
      backgroundThrottling: false,
      partition: "persist:kasirkuy",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  jendela.setMenuBarVisibility(false);

  // Zoom Ctrl+=/Ctrl++/Ctrl+-/Ctrl+0 di kedua mode. Ditangkap di
  // proses utama sebelum halaman: menu bawaan tidak menangkap
  // Ctrl+ (tombol + terbaca "=" tanpa Shift). Level disimpan dan
  // diterapkan lagi tiap halaman selesai dimuat, karena zoom
  // Electron per asal (file:// dan https terpisah).
  let levelZoom = batasiZoom(bacaPengaturan().levelZoom);
  const terapkanZoom = () => {
    if (!jendela.isDestroyed()) jendela.webContents.setZoomLevel(levelZoom);
  };
  jendela.webContents.on("before-input-event", (e, input) => {
    const berikut = levelZoomBerikutnya(levelZoom, input);
    if (berikut === null) return;
    e.preventDefault();
    levelZoom = berikut;
    terapkanZoom();
    simpanPengaturan({ levelZoom });
  });
  jendela.webContents.on("did-finish-load", terapkanZoom);

  // Tutup jendela = sembunyi ke tray, antrean cetak tetap jalan.
  // Keluar beneran lewat menu tray.
  jendela.on("close", (e) => {
    if (!benarBenarKeluar) {
      e.preventDefault();
      jendela.hide();
    }
  });

  // Navigasi hanya di domain KasirKuy dan layar lokal aplikasi;
  // link luar dibuka di browser bawaan.
  jendela.webContents.on("will-navigate", (e, url) => {
    let parsed = null;
    try {
      parsed = new URL(url);
    } catch {
      // url aneh, blokir saja
    }
    if (parsed?.protocol === "file:") return;
    if (!parsed || !HOST_DIIZINKAN.has(parsed.hostname)) {
      e.preventDefault();
      if (parsed && /^https?:$/.test(parsed.protocol))
        shell.openExternal(url);
    }
  });

  // Cat ulang sesudah ukuran jendela berubah besar (maksimal /
  // pulih dari minimize), titik rawan layar putih polos.
  for (const peristiwa of ["maximize", "unmaximize", "restore"]) {
    jendela.on(peristiwa, () => jendela.webContents.invalidate());
  }

  // Renderer mati (crash/OOM): muat ulang halamannya, jangan
  // tinggalkan jendela putih polos tanpa penjelasan.
  jendela.webContents.on("render-process-gone", (_e, rincian) => {
    console.log("Renderer mati:", rincian.reason);
    if (rincian.reason === "clean-exit") return;
    dialog.showMessageBox(jendela, {
      type: "warning",
      title: "KasirKuy",
      message: "Layar aplikasi berhenti dan dimuat ulang.",
      detail:
        "Transaksi offline yang sudah tersimpan tidak hilang. Bila layar tetap kosong, keluar lewat ikon tray lalu buka lagi.",
      buttons: ["OK"],
    });
    jendela.webContents.reload();
  });

  // Web gagal dimuat (wifi mati): beralih ke layar kasir lokal
  // supaya kasiran tidak berhenti. Layar lokal sendiri gagal
  // dimuat: beri tahu + tawarkan web, jangan putih polos.
  jendela.webContents.on(
    "did-fail-load",
    (_e, kode, deskripsi, urlGagal, bingkaiUtama) => {
      if (!bingkaiUtama || kode === -3) return;
      if (urlGagal && urlGagal.startsWith(URL_WEB)) {
        // Jalur bukaWeb sudah menangani kegagalannya sendiri
        // (kembali ke offline + pesan); ini hanya jaring pengaman
        // untuk muat web awal saat aplikasi baru dibuka.
        if (!jendela.webContents.getURL().startsWith("file:")) {
          bukaKasirOffline(true);
        }
      } else if (urlGagal && urlGagal.startsWith("file:")) {
        console.log("Layar offline gagal dimuat:", kode, deskripsi);
        dialog
          .showMessageBox(jendela, {
            type: "error",
            title: "KasirKuy — Kasir Offline",
            message: "Layar Kasir Offline gagal dimuat.",
            detail: "Klik Muat Ulang untuk mencoba lagi.",
            buttons: ["Muat Ulang"],
            defaultId: 0,
          })
          .then(() => bukaKasirOffline(false));
      }
    },
  );
  jendela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:$/.test(new URL(url).protocol)) shell.openExternal(url);
    return { action: "deny" };
  });

  if (process.env.KASIRKUY_LAYAR === "offline") {
    jendela.loadFile(
      BERKAS_LAYAR_OFFLINE,
      process.env.KASIRKUY_CONTOH === "1" ? { query: { contoh: "1" } } : undefined,
    );
  } else {
    bukaWeb();
  }

  // Untuk verifikasi tampilan tanpa layar: KASIRKUY_SCREENSHOT=berkas.png
  const tujuanScreenshot = process.env.KASIRKUY_SCREENSHOT;
  if (tujuanScreenshot) {
    jendela.webContents.once("did-finish-load", () => {
      setTimeout(async () => {
        const gambar = await jendela.webContents.capturePage();
        fs.writeFileSync(tujuanScreenshot, gambar.toPNG());
        benarBenarKeluar = true;
        app.quit();
      }, 4000);
    });
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", tampilkanJendela);

  app.whenReady().then(() => {
    const pengaturan = bacaPengaturan();
    terapkanJalanOtomatis(pengaturan.jalanOtomatis !== false);

    mulaiJembatan((pesan) => console.log(pesan));
    siapkanMesinOffline();
    updateOtomatis = siapkanUpdateOtomatis({
      app,
      dialog,
      autoUpdater,
      catat: (pesan) => console.log(pesan),
      sebelumRestart: () => {
        benarBenarKeluar = true;
      },
    });
    buatJendela();

    tray = new Tray(ikonAplikasi().resize({ width: 16, height: 16 }));
    tray.setToolTip("KasirKuy");
    tray.on("click", tampilkanJendela);
    segarkanMenuTray();
    setInterval(segarkanMenuTray, 60000);
  });

  app.on("window-all-closed", () => {
    // Sengaja tidak keluar: aplikasi tinggal di tray.
  });

  // Keluar beneran dari aplikasi (menu tray Keluar / update
  // restart): sesi mode online dihapus (dibuka lagi mode online
  // wajib login), sesi Kasir Offline DIPERTAHANKAN permanen
  // (login offline cuma sekali, buka lagi langsung kasiran).
  // Antrean + katalog utuh. Tutup jendela ke tray bukan keluar.
  let sesiSudahDibersihkan = false;
  app.on("before-quit", (e) => {
    benarBenarKeluar = true;
    berhentiJembatan();
    if (sesiSudahDibersihkan) return;
    e.preventDefault();
    bersihkanSesiSaatKeluar({
      mesin,
      sesiWeb: session.fromPartition("persist:kasirkuy"),
    })
      .catch((err) => console.log("Bersihkan sesi saat keluar gagal:", err.message))
      .finally(() => {
        sesiSudahDibersihkan = true;
        app.quit();
      });
  });
}
