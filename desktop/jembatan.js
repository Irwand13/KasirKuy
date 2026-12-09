// Server jembatan cetak lokal di dalam aplikasi desktop. API-nya sama
// persis dengan agen PowerShell lama, jadi web tidak perlu berubah:
// mode "Jembatan lokal" di KasirKuy tetap memanggil 127.0.0.1:8917.

const http = require("node:http");
const { cariPrinter, cetakRaw } = require("./cetak-windows");

const PORT = 8917;
const ORIGIN_DIIZINKAN = "https://kasirelsea.vercel.app";
const MAKS_PAYLOAD = 65536;

let server = null;
let timerCobaLagi = null;
let cachePrinter = { nama: null, pada: 0 };

async function namaPrinter() {
  if (Date.now() - cachePrinter.pada < 30000) return cachePrinter.nama;
  const nama = await cariPrinter();
  cachePrinter = { nama, pada: Date.now() };
  return nama;
}

function kirimJson(res, status, objek) {
  const body = Buffer.from(JSON.stringify(objek), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
  });
  res.end(body);
}

function tambahCors(req, res) {
  if (req.headers.origin === ORIGIN_DIIZINKAN) {
    res.setHeader("Access-Control-Allow-Origin", ORIGIN_DIIZINKAN);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.headers["access-control-request-private-network"] === "true") {
      res.setHeader("Access-Control-Allow-Private-Network", "true");
    }
    res.setHeader("Vary", "Origin");
  }
}

async function tangani(req, res) {
  tambahCors(req, res);
  const origin = req.headers.origin;
  const jalur = new URL(req.url, "http://127.0.0.1").pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Content-Length": 0 });
    res.end();
    return;
  }

  // Hanya KasirKuy yang boleh; permintaan tanpa Origin (mis. cek
  // manual dari browser lokal) hanya untuk /ping.
  if (origin && origin !== ORIGIN_DIIZINKAN) {
    kirimJson(res, 403, { ok: false, error: "Origin tidak diizinkan." });
    return;
  }

  if (jalur === "/ping" && req.method === "GET") {
    const nama = await namaPrinter();
    const jawaban = { ok: Boolean(nama), printer: nama || "" };
    if (!nama && process.platform === "win32") {
      jawaban.error =
        "Printer toko (Epson TM-U220) tidak ditemukan di perangkat ini.";
    }
    if (process.platform !== "win32") jawaban.mode = "pengembangan";
    kirimJson(res, 200, jawaban);
    return;
  }

  if (jalur === "/print" && req.method === "POST") {
    if (origin !== ORIGIN_DIIZINKAN) {
      kirimJson(res, 403, { ok: false, error: "Origin tidak diizinkan." });
      return;
    }
    const panjang = Number(req.headers["content-length"] || 0);
    if (panjang > MAKS_PAYLOAD) {
      kirimJson(res, 413, { ok: false, error: "Struk terlalu besar." });
      req.destroy();
      return;
    }
    const potongan = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > MAKS_PAYLOAD) break;
      potongan.push(chunk);
    }
    if (total > MAKS_PAYLOAD || total === 0) {
      kirimJson(res, 413, {
        ok: false,
        error: "Struk kosong atau terlalu besar.",
      });
      return;
    }
    if (process.platform !== "win32") {
      kirimJson(res, 503, {
        ok: false,
        error: "Mode pengembangan: cetak hanya jalan di Windows laptop toko.",
      });
      return;
    }
    try {
      await cetakRaw(Buffer.concat(potongan));
      kirimJson(res, 200, { ok: true });
    } catch (e) {
      if (e.printerTidakAda) {
        cachePrinter = { nama: null, pada: Date.now() };
        kirimJson(res, 503, { ok: false, error: e.message });
      } else {
        kirimJson(res, 500, { ok: false, error: e.message });
      }
    }
    return;
  }

  kirimJson(res, 404, { ok: false, error: "Tidak ditemukan." });
}

function mulaiJembatan(catatan) {
  if (server) return;
  server = http.createServer((req, res) => {
    tangani(req, res).catch(() => {
      try {
        kirimJson(res, 500, { ok: false, error: "Kesalahan agen cetak." });
      } catch {
        // sambungan sudah putus, abaikan
      }
    });
  });
  server.on("error", (e) => {
    server = null;
    if (e.code === "EADDRINUSE") {
      catatan(
        "Port 8917 masih dipakai agen cetak lama. Matikan agen lama, " +
          "aplikasi ini akan mengambil alih sendiri.",
      );
      timerCobaLagi = setTimeout(() => mulaiJembatan(catatan), 10000);
    } else {
      catatan(`Jembatan cetak gagal jalan: ${e.message}`);
    }
  });
  server.listen(PORT, "127.0.0.1", () => {
    catatan(`Jembatan cetak jalan di http://127.0.0.1:${PORT}/`);
  });
}

function berhentiJembatan() {
  if (timerCobaLagi) clearTimeout(timerCobaLagi);
  if (server) server.close();
  server = null;
}

module.exports = { mulaiJembatan, berhentiJembatan, namaPrinter };
