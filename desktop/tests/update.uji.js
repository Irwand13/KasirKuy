const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { siapkanUpdateOtomatis } = require("../update");

function buatPalsu({ packaged = true, jawabanDialog = 1 } = {}) {
  const autoUpdater = new EventEmitter();
  autoUpdater.checkForUpdates = async () => ({
    updateInfo: { version: "0.3.0" },
  });
  let restart = 0;
  autoUpdater.quitAndInstall = () => {
    restart += 1;
  };
  const dialogPesan = [];
  const dialog = {
    showMessageBox: async (opsi) => {
      dialogPesan.push(opsi);
      return { response: jawabanDialog };
    },
  };
  const app = { isPackaged: packaged, getVersion: () => "0.3.0" };
  const update = siapkanUpdateOtomatis({ app, dialog, autoUpdater });
  return { autoUpdater, dialogPesan, update, restart: () => restart };
}

const tunggu = () => new Promise((r) => setImmediate(r));

test("update terunduh menawarkan restart, Nanti tidak memaksa", async () => {
  const p = buatPalsu({ jawabanDialog: 1 });
  p.autoUpdater.emit("update-downloaded", { version: "0.4.0" });
  await tunggu();
  assert.equal(p.dialogPesan.length, 1);
  assert.match(p.dialogPesan[0].message, /0\.4\.0/);
  assert.equal(p.restart(), 0);
});

test("pilih Restart sekarang memasang update", async () => {
  const p = buatPalsu({ jawabanDialog: 0 });
  p.autoUpdater.emit("update-downloaded", { version: "0.4.0" });
  await tunggu();
  assert.equal(p.restart(), 1);
});

test("gagal periksa manual memberi tahu, berkala diam", async () => {
  const p = buatPalsu();
  p.autoUpdater.checkForUpdates = async () => {
    throw new Error("offline");
  };
  const hasil = await p.update.periksa(false);
  assert.equal(hasil.status, "gagal");
  assert.equal(p.dialogPesan.length, 0);
  await p.update.periksa(true);
  assert.equal(p.dialogPesan.length, 1);
});

test("mode pengembangan tidak memeriksa update", async () => {
  const p = buatPalsu({ packaged: false });
  const hasil = await p.update.periksa(false);
  assert.equal(hasil.status, "pengembangan");
});
