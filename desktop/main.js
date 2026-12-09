// Aplikasi desktop KasirKuy untuk laptop toko: membuka web KasirKuy
// apa adanya (data satu di server, sama dengan HP) plus jembatan
// cetak lokal menyatu, jadi tidak perlu agen terpisah lagi.

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  nativeImage,
  shell,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { mulaiJembatan, berhentiJembatan, namaPrinter } = require("./jembatan");

const URL_WEB = "https://kasirelsea.vercel.app";
const HOST_DIIZINKAN = new Set(["kasirelsea.vercel.app"]);

let jendela = null;
let tray = null;
let benarBenarKeluar = false;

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
  fs.writeFileSync(berkasPengaturan(), JSON.stringify(pengaturan), "utf8");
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
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Buka KasirKuy", click: tampilkanJendela },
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
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 640,
    title: "KasirKuy",
    icon: ikonAplikasi(),
    autoHideMenuBar: true,
    backgroundColor: "#f4f6f4",
    webPreferences: {
      // backgroundThrottling mati supaya antrean cetak tetap diperiksa
      // walau jendela diminimize atau ketutup aplikasi lain.
      backgroundThrottling: false,
      partition: "persist:kasirkuy",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  jendela.setMenuBarVisibility(false);

  // Tutup jendela = sembunyi ke tray, antrean cetak tetap jalan.
  // Keluar beneran lewat menu tray.
  jendela.on("close", (e) => {
    if (!benarBenarKeluar) {
      e.preventDefault();
      jendela.hide();
    }
  });

  // Navigasi hanya di domain KasirKuy; link luar dibuka di browser bawaan.
  jendela.webContents.on("will-navigate", (e, url) => {
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {
      // url aneh, blokir saja
    }
    if (!HOST_DIIZINKAN.has(host)) {
      e.preventDefault();
      if (/^https?:$/.test(new URL(url).protocol)) shell.openExternal(url);
    }
  });
  jendela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:$/.test(new URL(url).protocol)) shell.openExternal(url);
    return { action: "deny" };
  });

  jendela.loadURL(URL_WEB);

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

  app.on("before-quit", () => {
    benarBenarKeluar = true;
    berhentiJembatan();
  });
}
