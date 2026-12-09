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
const pesanAwal = new URLSearchParams(window.location.search).get("pesan");
let keadaan = null;
let keranjang = []; // {productId, qty, discountPerUnit}
let pelanggan = null;
let metode = "tunai";
let uangDiubahManual = false;
// Baris keranjang yang baru masuk / qty-nya baru berubah, untuk
// animasi sekali jalan saat digambar ulang.
let animasiBaris = null; // {productId, jenis: "baru"|"berubah"}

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
let sedangPindahModeOnline = false;
let autoModeOnlineGagalPada = 0;
let sudahKabariTundaKeranjang = false;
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
        "<tr" +
        (animasiBaris?.productId === i.productId
          ? ' class="' + (animasiBaris.jenis === "baru" ? "baris-baru" : "baris-berubah") + '"'
          : "") +
        "><td>" + esc(i.name) + "</td>" +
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
  animasiBaris = null;
  if (!el("panel-daftar-latar").hidden) gambarDaftar();
  void periksaAutoModeOnline();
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
      " transaksi offline tetap menunggu, tidak gagal. Kasiran tetap jalan; login lagi di bawah saat internet ada, antrean terkirim sendiri sesudah login.";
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
  // Sesi offline permanen: panel login hanya untuk login pertama,
  // atau login ulang saat token mati supaya antrean terkirim.
  // Kasiran tetap jalan dengan identitas terakhir selagi itu.
  el("panel-login").hidden = masuk && !keadaan.perluLoginUlang;
  // Email terisi bawaan akun toko; email sesi/terakhir yang
  // berhasil login didahulukan. Ketikan kasir tidak ditimpa,
  // kata sandi tidak pernah diisi.
  const kolomEmail = el("login-email");
  if (kolomEmail.dataset.diubah !== "1") {
    let terakhir = keadaan.sesi?.email || "";
    if (!terakhir) {
      try {
        terakhir = localStorage.getItem("kasirkuy-email-terakhir") || "";
      } catch {
        terakhir = "";
      }
    }
    kolomEmail.value = terakhir.trim() || "admin@elsea.com";
  }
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

// Daftar semua produk per kategori dari katalog tersimpan, sama
// seperti panel Daftar mode online: klik menambah ke keranjang,
// lencana qty di keranjang, stok habis/penuh ditandai, validasi
// stok tetap lewat tambahProduk.
function gambarDaftar() {
  const produk = keadaan.katalog.products;
  el("daftar-jumlah").textContent =
    L.formatAngka(produk.length) + " produk · ketuk untuk masuk keranjang";
  const q = el("saring-daftar").value.trim().toLowerCase();
  const cocok = produk.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      String(p.merk || "").toLowerCase().includes(q) ||
      String(p.category || "").toLowerCase().includes(q),
  );
  if (cocok.length === 0) {
    el("isi-daftar").innerHTML =
      '<p class="daftar-kosong">' +
      (produk.length === 0
        ? "Belum ada produk aktif di katalog tersimpan. Segarkan katalog saat online."
        : "Tidak ada produk yang cocok dengan saringan.") +
      "</p>";
    return;
  }
  const grup = new Map();
  for (const p of cocok) {
    const kunci = p.category || "Tanpa kategori";
    if (!grup.has(kunci)) grup.set(kunci, []);
    grup.get(kunci).push(p);
  }
  const urut = [...grup.entries()]
    .sort(([a], [b]) => {
      if (a === "Tanpa kategori") return 1;
      if (b === "Tanpa kategori") return -1;
      return a.localeCompare(b, "id", { sensitivity: "base" });
    })
    .map(([kategori, isi]) => ({
      kategori,
      isi: [...isi].sort((a, b) =>
        a.name.localeCompare(b.name, "id", { sensitivity: "base" }),
      ),
    }));
  el("isi-daftar").innerHTML = urut
    .map(
      (g) =>
        '<section class="daftar-grup"><h3>' + esc(g.kategori) +
        "<span>" + L.formatAngka(g.isi.length) + " produk</span></h3><ul>" +
        g.isi
          .map((p) => {
            const diKeranjang =
              keranjang.find((i) => i.productId === p.id)?.qty || 0;
            const tersedia = L.stokTersediaProduk(p);
            const habis = tersedia <= 0;
            const penuh = !habis && diKeranjang >= tersedia;
            return (
              '<li><button type="button" class="daftar-item" data-daftar-produk="' +
              esc(p.id) + '"><span class="daftar-item-utama">' +
              '<span class="daftar-item-nama"><span class="nama">' + esc(p.name) + "</span>" +
              (diKeranjang > 0
                ? '<span class="lencana-keranjang' +
                  (animasiDaftarId === p.id ? " pop" : "") + '">' +
                  L.formatAngka(diKeranjang) + " di keranjang</span>"
                : "") +
              '</span><span class="daftar-item-sub">' +
              (p.merk ? esc(p.merk) + " · " : "") +
              '<span class="' + (habis ? "habis" : tersedia <= 10 ? "menipis" : "") + '">' +
              "Tersedia " + L.formatAngka(tersedia) +
              (p.stock_held > 0
                ? " (tertahan pending " + L.formatAngka(p.stock_held) + ")"
                : "") +
              (habis ? " (habis)" : "") +
              (penuh ? " (sudah maks di keranjang)" : "") +
              "</span></span></span>" +
              '<span class="daftar-item-harga">' + L.formatRupiah(p.price) + "</span>" +
              "</button></li>"
            );
          })
          .join("") +
        "</ul></section>",
    )
    .join("");
  animasiDaftarId = null;
}
let animasiDaftarId = null;

function bukaDaftar() {
  el("saring-daftar").value = "";
  el("daftar-pesan-stok").textContent = "";
  el("panel-daftar-latar").hidden = false;
  gambarDaftar();
  el("saring-daftar").focus();
}
function tutupDaftar() {
  el("panel-daftar-latar").hidden = true;
  el("cari-produk").focus();
}

function tambahProduk(id) {
  const p = produkById(id);
  if (!p) return;
  const ada = keranjang.find((i) => i.productId === id);
  const sekarang = ada?.qty || 0;
  const cek = L.cekQtyStok(p.name, sekarang + 1, L.stokTersediaProduk(p), sekarang);
  el("peringatan-stok").textContent = cek.pesan || "";
  el("daftar-pesan-stok").textContent = cek.pesan || "";
  if (cek.qty === sekarang) return;
  if (ada) ada.qty = cek.qty;
  else keranjang.push({ productId: id, qty: cek.qty, discountPerUnit: 0 });
  animasiBaris = { productId: id, jenis: ada ? "berubah" : "baru" };
  animasiDaftarId = id;
  gambarKeranjang();
}

function ubahQty(id, qtyDiminta) {
  const p = produkById(id);
  const ada = keranjang.find((i) => i.productId === id);
  if (!p || !ada) return;
  const cek = L.cekQtyStok(p.name, qtyDiminta, L.stokTersediaProduk(p), ada.qty);
  el("peringatan-stok").textContent = cek.pesan || "";
  if (cek.qty < 1) keranjang = keranjang.filter((i) => i.productId !== id);
  else {
    ada.qty = cek.qty;
    animasiBaris = { productId: id, jenis: "berubah" };
  }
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
el("tombol-daftar").addEventListener("click", bukaDaftar);
el("tombol-tutup-daftar").addEventListener("click", tutupDaftar);
el("saring-daftar").addEventListener("input", gambarDaftar);
el("panel-daftar-latar").addEventListener("mousedown", (e) => {
  if (e.target === e.currentTarget) tutupDaftar();
});
el("isi-daftar").addEventListener("click", (e) => {
  const tombol = e.target.closest("[data-daftar-produk]");
  if (tombol) tambahProduk(tombol.dataset.daftarProduk);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !el("panel-daftar-latar").hidden) tutupDaftar();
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
  if (buang) {
    if (buang.dataset.yakin !== "1") {
      buang.dataset.yakin = "1";
      buang.textContent = "Yakin buang?";
      beriTahu("Buang transaksi gagal ini? Stok lokal dikembalikan. Keputusan ini untuk owner. Klik Yakin buang untuk lanjut.");
      setTimeout(() => {
        buang.dataset.yakin = "";
        buang.textContent = "Buang";
      }, 5000);
      return;
    }
    keadaan = await api.buangGagal(buang.dataset.buang);
    gambar();
  }
});

el("login-email").addEventListener("input", (e) => {
  e.currentTarget.dataset.diubah = "1";
});
el("tombol-login").addEventListener("click", async () => {
  el("login-galat").textContent = "";
  try {
    keadaan = await api.login(el("login-email").value.trim(), el("login-sandi").value);
    el("login-sandi").value = "";
    try {
      localStorage.setItem(
        "kasirkuy-email-terakhir",
        keadaan.sesi?.email || el("login-email").value.trim(),
      );
    } catch {
      // Gagal simpan tidak menggagalkan login.
    }
    gambar();
    keadaan = await api.kirim();
    gambar();
  } catch (e) {
    el("login-galat").textContent = String(e.message || e).replace(
      /^Error invoking remote method '[^']+': (Error: )?/,
      "",
    );
  }
});
// Konfirmasi dua langkah di halaman sendiri, bukan dialog
// confirm bawaan yang bisa menggantung/tidak muncul di jendela
// aplikasi dan membuat tombol terasa tidak bisa diklik.
let keluarDikonfirmasiPada = 0;
el("tombol-keluar").addEventListener("click", async (e) => {
  const tombol = e.currentTarget;
  if (Date.now() - keluarDikonfirmasiPada > 5000) {
    keluarDikonfirmasiPada = Date.now();
    tombol.textContent = "Yakin keluar? Klik lagi";
    beriTahu(
      "Sesi mode online + offline dihapus, kembali ke login. Antrean belum terkirim tetap tersimpan.",
    );
    setTimeout(() => {
      tombol.textContent = "Keluar";
    }, 5000);
    return;
  }
  keluarDikonfirmasiPada = 0;
  tombol.disabled = true;
  tombol.textContent = "Keluar…";
  try {
    keadaan = await api.keluar();
    keranjang = [];
    pelanggan = null;
    sudahKabariTundaKeranjang = false;
    gambar();
    beriTahu("Sudah keluar. Login lagi untuk kasiran; antrean belum terkirim tetap tersimpan.");
    window.scrollTo(0, 0);
  } catch (err) {
    beriTahu("Keluar gagal: " + String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
  } finally {
    tombol.disabled = false;
    tombol.textContent = "Keluar";
  }
});
el("tombol-segarkan").addEventListener("click", (e) =>
  jalankan(e.currentTarget, () => api.segarkan()),
);
el("tombol-kirim").addEventListener("click", (e) =>
  jalankan(e.currentTarget, () => api.kirim()),
);
el("tombol-akui-rusak").addEventListener("click", async () => {
  keadaan = await api.akuiDataRusak();
  gambar();
});

// Online = aplikasi langsung pindah ke mode online di jendela
// yang sama (perintah Irwand 9 Des 2026), tanpa tombol. Syarat
// aman: keranjang kosong; keranjang berisi ditunda dengan
// pemberitahuan sampai kosong. Antrean offline tetap terkirim
// sendiri sebelum/sesudah pindah, dipegang proses utama.
async function periksaAutoModeOnline() {
  if (modeContoh || !keadaan || !window.AutoWebOffline) return;
  const keputusan = window.AutoWebOffline.putuskanAutoWeb({
    online: navigator.onLine && serverTerjangkau === true,
    sesiAda: Boolean(keadaan.sesi),
    keranjangIsi: keranjang.length,
    terkunciDataRusak: keadaan.pemulihan?.sumber === "gagal",
    sedangPindah: sedangPindahModeOnline,
    gagalTerakhirPada: autoModeOnlineGagalPada,
  });
  if (keputusan.aksi === "tunda-keranjang") {
    if (!sudahKabariTundaKeranjang) {
      sudahKabariTundaKeranjang = true;
      beriTahu(
        "Internet sudah balik. Aplikasi pindah ke mode online otomatis sesudah keranjang ini kosong/selesai.",
      );
    }
    return;
  }
  if (keputusan.aksi !== "pindah") {
    if (keputusan.cobaLagiMs) {
      setTimeout(() => void periksaAutoModeOnline(), keputusan.cobaLagiMs + 500);
    }
    return;
  }
  sudahKabariTundaKeranjang = false;
  sedangPindahModeOnline = true;
  beriTahu("Online. Pindah ke mode online… antrean offline tetap terkirim sendiri.");
  try {
    const hasil = await api.pindahModeOnlineOtomatis();
    if (hasil?.ditunda && hasil.cobaLagiMs) {
      setTimeout(() => void periksaAutoModeOnline(), hasil.cobaLagiMs + 500);
    } else if (hasil && !hasil.ok) {
      autoModeOnlineGagalPada = Date.now();
      beriTahu(
        "Mode online belum bisa dimuat, tetap kasiran di sini. Aplikasi mencoba lagi otomatis.",
      );
      setTimeout(() => void periksaAutoModeOnline(), 60500);
    }
  } catch {
    autoModeOnlineGagalPada = Date.now();
  } finally {
    sedangPindahModeOnline = false;
  }
}

window.addEventListener("online", async () => {
  gambarStatus();
  beriTahu("Internet balik. Mengirim antrean…");
  keadaan = await api.kirim();
  gambar();
  await cekKoneksiServer();
});
window.addEventListener("offline", () => {
  sudahKabariTundaKeranjang = false;
  serverTerjangkau = false;
  gambarStatus();
});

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
    serverTerjangkau = api.cekKoneksi
      ? Boolean(await api.cekKoneksi())
      : await fetch("https://kasirelsea.vercel.app/login", {
          mode: "no-cors",
          cache: "no-store",
        }).then(() => true);
  } catch {
    serverTerjangkau = false;
  }
  gambarStatus();
  void periksaAutoModeOnline();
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
      "). Klik Muat Ulang untuk mencoba lagi.",
  );
  return null;
}).then((awal) => {
  if (!awal) return;
  keadaan = awal;
  gambar();
  if (pesanAwal) beriTahu(pesanAwal);
  void cekKoneksiServer();
  if (modeContoh && keadaan.sesi) {
    el("cari-produk").value = "WAROK";
    pelanggan =
      keadaan.katalog.customers.find((c) => c.type === "reseller") || null;
    gambarHasilProduk();
    const pertama = keadaan.katalog.products[0];
    if (pertama) tambahProduk(pertama.id);
    gambarKeranjang();
    bukaDaftar();
  }
});
