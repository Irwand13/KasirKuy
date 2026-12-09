// Layar kasir lokal. Semua data dan keputusan sinkron dipegang
// proses utama lewat window.kasirOffline (preload); berkas ini
// hanya tampilan + keranjang yang sedang disusun.

"use strict";
// Posisi gulir halaman sebelumnya (web) jangan terbawa ke layar
// ini: kop bisa terpotong/terdorong keluar jendela.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
window.scrollTo(0, 0);
const L = window.LogikaOffline;
const api = window.kasirOffline;

const modeContoh = new URLSearchParams(window.location.search).has("contoh");
// Layar ini dibuka otomatis karena web gagal dimuat: boleh kembali
// ke web sendiri saat internet balik. Dibuka manual tidak.
let bolehKembaliOtomatis =
  new URLSearchParams(window.location.search).has("otomatis");
let sudahPeringatkanKeranjang = false;
let keadaan = null;
let keranjang = []; // {productId, qty, discountPerUnit}
let pelanggan = null;
let metode = "tunai";
let uangDiubahManual = false;

const el = (id) => document.getElementById(id);
const esc = (teks) =>
  String(teks ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

function produkById(id) {
  return keadaan.katalog.products.find((p) => p.id === id);
}

function itemKeranjang() {
  return keranjang
    .map((i) => {
      const p = produkById(i.productId);
      if (!p) return null;
      return {
        productId: p.id,
        name: p.name,
        priceMaster: p.price,
        qty: i.qty,
        discountPerUnit: i.discountPerUnit,
        stokTersedia: L.stokTersediaProduk(p),
      };
    })
    .filter(Boolean);
}

function beriTahu(teks) {
  const kotak = el("pemberitahuan");
  kotak.textContent = teks;
  kotak.hidden = !teks;
}

let serverTerjangkau = null;
function gambarStatus() {
  const daring = modeContoh
    ? false
    : navigator.onLine && serverTerjangkau !== false;
  const lencana = el("status-jaringan");
  lencana.innerHTML =
    '<span class="titik-koneksi" aria-hidden="true"></span>' +
    (daring ? "Online" : "Offline — kasiran tetap jalan");
  lencana.classList.toggle("mati", !daring);
  const per = keadaan?.katalog?.savedAt;
  el("status-data").textContent = per
    ? "Data per " + new Date(per).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : "Katalog belum pernah disegarkan";
  el("nama-toko").textContent = keadaan?.pengaturan?.store_name || "ELSEA GROSIR";
}

function gambarHasilProduk() {
  const hasil = L.cariProduk(keadaan.katalog.products, el("cari-produk").value);
  el("hasil-produk").innerHTML = hasil
    .map((p) => {
      const stok = L.stokTersediaProduk(p);
      return (
        '<li data-produk="' + esc(p.id) + '"><span>' + esc(p.name) +
        (p.merk ? ' <span class="stok">' + esc(p.merk) + "</span>" : "") +
        '<br /><span class="stok">Stok tersedia ' + stok + "</span></span>" +
        '<span class="harga">' + L.formatRupiah(p.price) + "</span></li>"
      );
    })
    .join("");
}

function gambarHasilPelanggan() {
  const hasil = L.cariPelanggan(keadaan.katalog.customers, el("cari-pelanggan").value, 20);
  el("hasil-pelanggan").innerHTML =
    '<li data-pelanggan=""><span>Umum</span><span class="stok">tanpa diskon</span></li>' +
    hasil
      .map(
        (c) =>
          '<li data-pelanggan="' + esc(c.id) + '"><span>' + esc(c.name) +
          '</span><span class="stok">' +
          (c.type === "reseller" ? "Reseller" : "Umum") + "</span></li>",
      )
      .join("");
}

function gambarKeranjang() {
  const items = itemKeranjang();
  const reseller = pelanggan?.type === "reseller";
  el("pelanggan-nama").textContent = pelanggan?.name || "Umum";
  el("pelanggan-tipe").textContent = reseller ? "Reseller" : "Umum";
  el("keranjang-kosong").hidden = items.length > 0;
  el("isi-keranjang").innerHTML = items
    .map(
      (i) =>
        "<tr><td>" + esc(i.name) + "</td>" +
        '<td class="kanan">' + L.formatAngka(i.priceMaster) + "</td>" +
        '<td><span class="qty"><button type="button" data-kurang="' + esc(i.productId) + '">−</button>' +
        '<input data-qty="' + esc(i.productId) + '" inputmode="numeric" value="' + i.qty + '" />' +
        '<button type="button" data-tambah="' + esc(i.productId) + '">+</button></span></td>' +
        '<td class="kanan"><input class="diskon" data-diskon="' + esc(i.productId) +
        '" inputmode="numeric" value="' + L.formatAngka(i.discountPerUnit) + '"' +
        (reseller ? "" : " disabled title=\"Diskon hanya untuk reseller\"") + " /></td>" +
        '<td class="kanan">' + L.formatAngka(L.subtotalBaris(i)) + "</td>" +
        '<td><button type="button" data-hapus="' + esc(i.productId) + '" aria-label="Hapus">×</button></td></tr>',
    )
    .join("");

  const diskonTotal = L.parseRupiahInput(el("diskon-total").value);
  el("diskon-total").disabled = !reseller;
  const subtotal = L.subtotalKeranjang(items);
  const total = L.totalKeranjang(items, reseller ? diskonTotal : 0);
  el("ringkas-subtotal").textContent = L.formatRupiah(subtotal);
  el("ringkas-total").textContent = L.formatRupiah(total);
  if (!uangDiubahManual) el("uang-diterima").value = L.formatAngka(total);
  const uang = L.parseRupiahInput(el("uang-diterima").value);
  el("ringkas-kembalian").textContent = L.formatRupiah(Math.max(0, uang - total));
  el("tombol-bayar").textContent = "Bayar · " + L.formatRupiah(total);
  el("tombol-bayar").disabled = items.length === 0;
}

function gambarAntrean() {
  const antrean = [...keadaan.antrean].reverse();
  el("antrean-kosong").hidden = antrean.length > 0;
  el("isi-antrean").innerHTML = antrean
    .map((tx) => {
      const status =
        tx.status === "terkirim"
          ? '<span class="status-terkirim">Terkirim</span>'
          : tx.status === "gagal"
            ? '<span class="status-gagal">Gagal</span><br /><span class="sub">' +
              esc(tx.alasanGagal || "") + "</span>"
            : '<span class="status-menunggu">Menunggu kirim</span>' +
              (keadaan.cobaLagiPada && keadaan.cobaLagiPada > Date.now()
                ? '<br /><span class="sub">Dicoba lagi otomatis pukul ' +
                  new Date(keadaan.cobaLagiPada).toLocaleTimeString("id-ID", {
                    hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta",
                  }) + " WIB</span>"
                : "");
      const aksi =
        '<button type="button" data-cetak-ulang="' + esc(tx.clientUuid) + '">Cetak Ulang</button>' +
        (tx.status === "gagal"
          ? ' <button type="button" data-coba-lagi="' + esc(tx.clientUuid) + '">Coba Lagi</button>' +
            ' <button type="button" data-buang="' + esc(tx.clientUuid) + '">Buang</button>'
          : "");
      return (
        "<tr><td>" + esc(tx.nomorSementara) + "</td><td>" +
        esc(L.formatTanggalJam(tx.dibuatPada)) + "</td><td>" +
        esc(tx.customerName) + '</td><td class="kanan">' +
        L.formatAngka(tx.total) + "</td><td>" + status + "</td><td>" +
        esc(tx.invoiceFinal || "—") + "</td><td>" + aksi + "</td></tr>"
      );
    })
    .join("");
}

function gambarPeringatanKeras() {
  const kotak = el("peringatan-keras");
  const pulih = keadaan.pemulihan;
  const menunggu = keadaan.antrean.filter((t) => t.status === "menunggu").length;
  let judul = "";
  let isi = "";
  let tombolAkui = false;
  if (pulih?.sumber === "gagal") {
    judul = "Berkas data offline rusak";
    isi =
      "Berkas data utama dan cadangannya sama-sama tidak terbaca. Berkas rusak disimpan sebagai " +
      (pulih.berkasRusak || "data-offline.rusak") +
      " untuk diperiksa, tidak dibuang. Antrean lama mungkin tidak terbaca dan nomor OFL bisa mulai lagi, jadi kasiran dikunci sampai owner mengonfirmasi di bawah.";
    tombolAkui = true;
  } else if (pulih?.sumber === "cadangan") {
    judul = "Data offline dipulihkan dari cadangan";
    isi =
      "Berkas data utama rusak" +
      (pulih.berkasRusak ? " dan disimpan sebagai " + pulih.berkasRusak : "") +
      ". Data yang dipakai sekarang dari cadangan" +
      (pulih.pada
        ? " per " +
          new Date(pulih.pada).toLocaleString("id-ID", {
            day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
            timeZone: "Asia/Jakarta",
          }) +
          " WIB"
        : "") +
      ". Periksa antrean di bawah, transaksi sesudah jam cadangan mungkin belum ada.";
  } else if (keadaan.perluLoginUlang && menunggu > 0) {
    judul = "Sesi login berakhir — antrean menunggu";
    isi =
      menunggu +
      " transaksi offline tetap menunggu, tidak gagal. Login lagi di bawah, antrean terkirim sendiri sesudah login.";
  }
  kotak.hidden = !judul;
  el("peringatan-judul").textContent = judul;
  el("peringatan-isi").textContent = isi;
  el("tombol-akui-rusak").hidden = !tombolAkui;
}

function gambar() {
  if (!keadaan) return;
  // Render pertama berhasil: matikan pengaman layar putih.
  window.__kasirSiap = true;
  el("panel-gagal-muat").hidden = true;
  gambarStatus();
  gambarPeringatanKeras();
  const masuk = Boolean(keadaan.sesi);
  el("panel-login").hidden = masuk;
  // Antrean tetap kelihatan walau sesi mati, supaya kasir tahu
  // transaksinya menunggu login, bukan hilang/gagal.
  el("panel-kasir").hidden = !masuk && keadaan.antrean.length === 0;
  if (!masuk) {
    el("sesi-teks").textContent = "Belum login";
    gambarAntrean();
    return;
  }
  el("sesi-teks").textContent =
    "Kasir: " + keadaan.sesi.nama +
    (keadaan.sesi.role ? " (" + keadaan.sesi.role + ")" : "");
  gambarHasilProduk();
  gambarHasilPelanggan();
  gambarKeranjang();
  gambarAntrean();
  if (keadaan.terakhirGalat) beriTahu(keadaan.terakhirGalat);
}

function tambahProduk(id) {
  const p = produkById(id);
  if (!p) return;
  const ada = keranjang.find((i) => i.productId === id);
  const sekarang = ada?.qty || 0;
  const cek = L.cekQtyStok(p.name, sekarang + 1, L.stokTersediaProduk(p), sekarang);
  el("peringatan-stok").textContent = cek.pesan || "";
  if (cek.qty === sekarang) return;
  if (ada) ada.qty = cek.qty;
  else keranjang.push({ productId: id, qty: cek.qty, discountPerUnit: 0 });
  gambarKeranjang();
}

function ubahQty(id, qtyDiminta) {
  const p = produkById(id);
  const ada = keranjang.find((i) => i.productId === id);
  if (!p || !ada) return;
  const cek = L.cekQtyStok(p.name, qtyDiminta, L.stokTersediaProduk(p), ada.qty);
  el("peringatan-stok").textContent = cek.pesan || "";
  if (cek.qty < 1) keranjang = keranjang.filter((i) => i.productId !== id);
  else ada.qty = cek.qty;
  gambarKeranjang();
}

async function jalankan(tombol, kerja) {
  tombol.disabled = true;
  try {
    keadaan = await kerja();
    gambar();
  } catch (e) {
    beriTahu(e.message || String(e));
  } finally {
    tombol.disabled = false;
  }
}

el("cari-produk").addEventListener("input", gambarHasilProduk);
el("cari-pelanggan").addEventListener("input", gambarHasilPelanggan);
el("hasil-produk").addEventListener("click", (e) => {
  const li = e.target.closest("[data-produk]");
  if (li) tambahProduk(li.dataset.produk);
});
el("hasil-pelanggan").addEventListener("click", (e) => {
  const li = e.target.closest("[data-pelanggan]");
  if (!li) return;
  pelanggan = li.dataset.pelanggan
    ? keadaan.katalog.customers.find((c) => c.id === li.dataset.pelanggan) || null
    : null;
  if (pelanggan?.type !== "reseller") {
    for (const i of keranjang) i.discountPerUnit = 0;
    el("diskon-total").value = "0";
  }
  gambarKeranjang();
});
el("isi-keranjang").addEventListener("click", (e) => {
  const tambah = e.target.closest("[data-tambah]");
  const kurang = e.target.closest("[data-kurang]");
  const hapus = e.target.closest("[data-hapus]");
  if (tambah) ubahQty(tambah.dataset.tambah, (keranjang.find((i) => i.productId === tambah.dataset.tambah)?.qty || 0) + 1);
  if (kurang) ubahQty(kurang.dataset.kurang, (keranjang.find((i) => i.productId === kurang.dataset.kurang)?.qty || 0) - 1);
  if (hapus) {
    keranjang = keranjang.filter((i) => i.productId !== hapus.dataset.hapus);
    gambarKeranjang();
  }
});
el("isi-keranjang").addEventListener("change", (e) => {
  if (e.target.dataset.qty) ubahQty(e.target.dataset.qty, L.parseRupiahInput(e.target.value));
  if (e.target.dataset.diskon) {
    const item = keranjang.find((i) => i.productId === e.target.dataset.diskon);
    if (item) item.discountPerUnit = L.parseRupiahInput(e.target.value);
    gambarKeranjang();
  }
});
el("diskon-total").addEventListener("input", gambarKeranjang);
el("uang-diterima").addEventListener("input", () => {
  uangDiubahManual = true;
  gambarKeranjang();
});
document.querySelectorAll("[data-metode]").forEach((tombol) => {
  tombol.addEventListener("click", () => {
    metode = tombol.dataset.metode;
    document.querySelectorAll("[data-metode]").forEach((t) =>
      t.classList.toggle("aktif", t === tombol),
    );
    if (metode !== "tunai") {
      uangDiubahManual = false;
      gambarKeranjang();
    }
  });
});

el("tombol-bayar").addEventListener("click", async () => {
  el("bayar-galat").textContent = "";
  const items = itemKeranjang();
  const reseller = pelanggan?.type === "reseller";
  const isian = {
    customerId: pelanggan?.id || null,
    items: items.map((i) => ({
      productId: i.productId,
      qty: i.qty,
      discountPerUnit: reseller ? i.discountPerUnit : 0,
    })),
    discountTotal: reseller ? L.parseRupiahInput(el("diskon-total").value) : 0,
    paid: L.parseRupiahInput(el("uang-diterima").value),
    paymentMethod: metode,
  };
  const tombol = el("tombol-bayar");
  tombol.disabled = true;
  try {
    const hasil = await api.buatTransaksi(isian);
    keadaan = hasil.keadaan;
    keranjang = [];
    pelanggan = null;
    uangDiubahManual = false;
    el("diskon-total").value = "0";
    el("cari-produk").value = "";
    gambar();
    beriTahu(
      "Transaksi " + hasil.transaksi.nomorSementara + " selesai, kembalian " +
        L.formatRupiah(hasil.transaksi.change) + "." +
        (hasil.cetakError
          ? " Nota gagal dicetak: " + hasil.cetakError + " Pakai Cetak Ulang di antrean."
          : " Nota tercetak.") +
        (navigator.onLine ? " Mengirim ke server…" : " Menunggu internet untuk terkirim."),
    );
    if (navigator.onLine) {
      keadaan = await api.kirim();
      gambar();
    }
    el("cari-produk").focus();
  } catch (e) {
    el("bayar-galat").textContent = e.message || String(e);
  } finally {
    tombol.disabled = false;
    gambarKeranjang();
  }
});

el("isi-antrean").addEventListener("click", async (e) => {
  const cetak = e.target.closest("[data-cetak-ulang]");
  const coba = e.target.closest("[data-coba-lagi]");
  const buang = e.target.closest("[data-buang]");
  if (cetak) {
    try {
      await api.cetakUlang(cetak.dataset.cetakUlang);
      beriTahu("Nota dicetak ulang.");
    } catch (err) {
      beriTahu("Cetak ulang gagal: " + (err.message || err));
    }
  }
  if (coba) {
    keadaan = await api.cobaLagi(coba.dataset.cobaLagi);
    keadaan = await api.kirim();
    gambar();
  }
  if (buang && confirm("Buang transaksi gagal ini? Stok lokal dikembalikan. Keputusan ini untuk owner.")) {
    keadaan = await api.buangGagal(buang.dataset.buang);
    gambar();
  }
});

el("tombol-login").addEventListener("click", async () => {
  el("login-galat").textContent = "";
  try {
    keadaan = await api.login(el("login-email").value.trim(), el("login-sandi").value);
    el("login-sandi").value = "";
    gambar();
    keadaan = await api.kirim();
    gambar();
  } catch (e) {
    el("login-galat").textContent = e.message || String(e);
  }
});
el("tombol-keluar").addEventListener("click", async () => {
  if (!confirm("Keluar beneran? Sesi offline dihapus, antrean belum terkirim tetap tersimpan.")) return;
  keadaan = await api.keluar();
  gambar();
});
el("tombol-segarkan").addEventListener("click", (e) =>
  jalankan(e.currentTarget, () => api.segarkan()),
);
el("tombol-kirim").addEventListener("click", (e) =>
  jalankan(e.currentTarget, () => api.kirim()),
);
el("tombol-web").addEventListener("click", () => api.keWeb());
el("tombol-akui-rusak").addEventListener("click", async () => {
  keadaan = await api.akuiDataRusak();
  gambar();
});

// Internet balik: kirim antrean, lalu kembali ke web otomatis
// hanya bila layar ini dibuka karena web gagal dimuat dan
// keranjang kosong. Keranjang berisi tidak pernah dihapus:
// ditunda sampai kasir selesai, lalu tombol Kembali ke Web.
async function periksaKembaliKeWeb() {
  if (modeContoh || !bolehKembaliOtomatis || !navigator.onLine) return;
  try {
    await fetch("https://kasirelsea.vercel.app/login", {
      mode: "no-cors",
      cache: "no-store",
    });
  } catch {
    return;
  }
  if (keranjang.length > 0) {
    if (!sudahPeringatkanKeranjang) {
      sudahPeringatkanKeranjang = true;
      beriTahu(
        "Internet sudah balik dan antrean dikirim. Keranjang yang sedang disusun tidak dihapus; selesaikan transaksi ini, lalu klik Kembali ke Web.",
      );
    }
    return;
  }
  api.keWeb();
}

window.addEventListener("online", async () => {
  gambarStatus();
  beriTahu("Internet balik. Mengirim antrean…");
  keadaan = await api.kirim();
  gambar();
  void periksaKembaliKeWeb();
});
window.addEventListener("offline", () => {
  bolehKembaliOtomatis = true;
  gambarStatus();
});
setInterval(() => void periksaKembaliKeWeb(), 30000);

// Cek berkala ringan ke server: wifi tersambung tapi internet mati
// tetap terbaca Offline di lencana pojok.
async function cekKoneksiServer() {
  if (modeContoh) return;
  if (!navigator.onLine) {
    serverTerjangkau = false;
    gambarStatus();
    return;
  }
  try {
    await fetch("https://kasirelsea.vercel.app/login", {
      mode: "no-cors",
      cache: "no-store",
    });
    serverTerjangkau = true;
  } catch {
    serverTerjangkau = false;
  }
  gambarStatus();
}
void cekKoneksiServer();
setInterval(() => void cekKoneksiServer(), 30000);

api.onPerubahan((baru) => {
  keadaan = baru;
  gambar();
});

api.keadaan().catch((e) => {
  window.__tampilGagalMuat(
    "Data Kasir Offline gagal diambil dari aplikasi (" +
      (e.message || e) +
      "). Klik Muat Ulang, atau Kembali ke Web bila internet ada.",
  );
  return null;
}).then((awal) => {
  if (!awal) return;
  keadaan = awal;
  gambar();
  if (modeContoh && keadaan.sesi) {
    el("cari-produk").value = "WAROK";
    pelanggan =
      keadaan.katalog.customers.find((c) => c.type === "reseller") || null;
    gambarHasilProduk();
    const pertama = keadaan.katalog.products[0];
    if (pertama) tambahProduk(pertama.id);
    gambarKeranjang();
  }
});
