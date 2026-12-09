const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const logika = require("../offline/logika");
const { Penyimpanan } = require("../offline/penyimpanan");
const { MesinSinkron } = require("../offline/sinkron");
const { GalatSupabase } = require("../offline/supabase");

function mesinContoh(klien) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kasirkuy-uji-"));
  const penyimpanan = new Penyimpanan(folder, null);
  penyimpanan.simpanSesi({
    accessToken: "token",
    refreshToken: "refresh",
    expiresAt: Date.now() + 3600000,
    userId: "u1",
    email: "kasir@elsea.local",
    profil: { name: "ADMIN", role: "owner" },
  });
  const mesin = new MesinSinkron({
    penyimpanan,
    klien,
    sekarang: () => new Date("2026-12-09T03:00:00Z"),
    buatUuid: () => "uuid-" + Math.random().toString(16).slice(2),
  });
  mesin.data.katalog = {
    savedAt: Date.now(),
    products: [
      { id: "p1", name: "WAROK BIRU 5KG", merk: "WAROK", category: "BERAS", price: 78000, stock_good: 10, stock_held: 2, stock_tersedia: 8 },
      { id: "p2", name: "Gula KBA 50kg", merk: "KBA", category: "GULA", price: 880000, stock_good: 3, stock_held: 0, stock_tersedia: 3 },
    ],
    customers: [
      { id: "c1", name: "TOKO IFA", type: "reseller", phone: null, address: null },
      { id: "c2", name: "UMUM", type: "umum", phone: null, address: null },
    ],
  };
  penyimpanan.simpanData();
  return { mesin, penyimpanan, folder };
}

const klienMati = {
  checkout: async () => {
    throw new GalatSupabase("Tidak tersambung ke server.", 0, true);
  },
  katalog: async () => {
    throw new GalatSupabase("Tidak tersambung ke server.", 0, true);
  },
};

test("qty melebihi stok ditolak, qty tidak berubah", () => {
  const cek = logika.cekQtyStok("WAROK BIRU 5KG", 9, 8, 8);
  assert.equal(cek.qty, 8);
  assert.match(cek.pesan, /sisa 8/);
});

test("diskon hanya reseller, per pcs", () => {
  const items = [
    { productId: "p1", name: "A", priceMaster: 48000, qty: 50, discountPerUnit: 1000, stokTersedia: 100 },
  ];
  assert.match(logika.validasiKeranjang(items, 0, "umum"), /reseller/);
  assert.equal(logika.validasiKeranjang(items, 0, "reseller"), null);
  assert.equal(logika.subtotalKeranjang(items), 47000 * 50);
});

test("nomor sementara OFL per hari WIB", () => {
  assert.equal(
    logika.nomorSementara(new Date("2026-12-09T03:00:00Z"), 7),
    "OFL-261209-0007",
  );
});

test("nota offline 40 kolom, byte hanya ESC @/E/d", () => {
  const tx = logika.buatTransaksiAntrean({
    clientUuid: "u",
    nomorSementara: "OFL-261209-0001",
    dibuatPada: "2026-12-09T03:00:00Z",
    customerName: "TOKO IFA",
    cashierName: "ADMIN",
    items: [
      { productId: "p1", name: "WAROK BIRU 5KG", priceMaster: 78000, qty: 2, discountPerUnit: 1000 },
    ],
    discountTotal: 0,
    paid: 200000,
    paymentMethod: "tunai",
  });
  const data = logika.dataNotaDariAntrean(tx);
  const baris = logika.buatBarisNota(logika.PENGATURAN_BAWAAN, data);
  assert.ok(baris.every((b) => b.text.length <= 40));
  assert.ok(baris.some((b) => b.text.includes("OFL-261209-0001")));
  assert.ok(baris.some((b) => b.text.includes("Diskon 1.000/pcs:")));
  const byte = logika.buatByteEscPos(logika.PENGATURAN_BAWAAN, data);
  assert.deepEqual([...byte.slice(0, 2)], [0x1b, 0x40]);
  assert.deepEqual([...byte.slice(-3)], [0x1b, 0x64, 5]);
  for (let i = 0; i < byte.length - 1; i++) {
    if (byte[i] === 0x1b) assert.ok([0x40, 0x45, 0x64].includes(byte[i + 1]));
    assert.notEqual(byte[i], 0x1d);
  }
});

test("transaksi offline mengurangi stok lokal dan masuk antrean", () => {
  const { mesin } = mesinContoh(klienMati);
  const tx = mesin.buatTransaksi({
    customerId: "c1",
    items: [{ productId: "p1", qty: 3, discountPerUnit: 1000 }],
    discountTotal: 0,
    paid: 231000,
    paymentMethod: "tunai",
  });
  assert.equal(tx.nomorSementara, "OFL-261209-0001");
  assert.equal(tx.total, 231000);
  assert.equal(tx.status, "menunggu");
  assert.equal(mesin.data.katalog.products[0].stock_tersedia, 5);
  assert.throws(
    () =>
      mesin.buatTransaksi({
        customerId: "c2",
        items: [{ productId: "p1", qty: 6, discountPerUnit: 0 }],
        discountTotal: 0,
        paid: 999999,
        paymentMethod: "tunai",
      }),
    /tidak cukup: tersedia 5/,
  );
});

test("kirim antrean: sukses memetakan OFL ke PJF1, jaringan berhenti", async () => {
  let panggilan = 0;
  const klien = {
    checkout: async (_token, tx) => {
      panggilan++;
      if (panggilan === 2) throw new GalatSupabase("putus", 0, true);
      return { invoice_no: "PJF1-261209-00042", transaction_id: "tx-server" };
    },
    katalog: async () => ({
      products: [
        { id: "p1", name: "WAROK BIRU 5KG", merk: "WAROK", category: "BERAS", price: 78000, stock_good: 7, stock_held: 2 },
        { id: "p2", name: "Gula KBA 50kg", merk: "KBA", category: "GULA", price: 880000, stock_good: 3, stock_held: 0 },
      ],
      customers: [],
      pengaturanMentah: {},
    }),
  };
  const { mesin } = mesinContoh(klien);
  mesin.buatTransaksi({
    customerId: "c1",
    items: [{ productId: "p1", qty: 1, discountPerUnit: 0 }],
    discountTotal: 0, paid: 78000, paymentMethod: "tunai",
  });
  mesin.buatTransaksi({
    customerId: "c1",
    items: [{ productId: "p1", qty: 1, discountPerUnit: 0 }],
    discountTotal: 0, paid: 78000, paymentMethod: "tunai",
  });
  await mesin.kirimAntrean();
  assert.equal(mesin.data.antrean[0].status, "terkirim");
  assert.equal(mesin.data.antrean[0].invoiceFinal, "PJF1-261209-00042");
  assert.equal(mesin.data.antrean[1].status, "menunggu");
});

test("penolakan server jadi gagal, tidak retry buta, buang mengembalikan stok", async () => {
  let panggilan = 0;
  const klien = {
    checkout: async () => {
      panggilan++;
      throw new GalatSupabase("Stok WAROK BIRU 5KG tidak cukup", 400, false);
    },
    katalog: async () => ({ products: [], customers: [], pengaturanMentah: {} }),
  };
  const { mesin } = mesinContoh(klien);
  const tx = mesin.buatTransaksi({
    customerId: "c2",
    items: [{ productId: "p1", qty: 2, discountPerUnit: 0 }],
    discountTotal: 0, paid: 156000, paymentMethod: "tunai",
  });
  await mesin.kirimAntrean();
  await mesin.kirimAntrean();
  assert.equal(panggilan, 1);
  assert.equal(mesin.data.antrean[0].status, "gagal");
  assert.match(mesin.data.antrean[0].alasanGagal, /tidak cukup/);
  assert.equal(mesin.data.katalog.products[0].stock_tersedia, 6);
  mesin.buangGagal(tx.clientUuid);
  assert.equal(mesin.data.antrean.length, 0);
  assert.equal(mesin.data.katalog.products[0].stock_tersedia, 8);
});

test("segarkan katalog tidak menghidupkan stok yang terjual offline", async () => {
  const klien = {
    checkout: klienMati.checkout,
    katalog: async () => ({
      products: [
        { id: "p1", name: "WAROK BIRU 5KG", merk: "WAROK", category: "BERAS", price: 78000, stock_good: 10, stock_held: 2 },
      ],
      customers: [],
      pengaturanMentah: { store_name: "ELSEA GROSIR" },
    }),
  };
  const { mesin } = mesinContoh(klien);
  mesin.buatTransaksi({
    customerId: "c2",
    items: [{ productId: "p1", qty: 3, discountPerUnit: 0 }],
    discountTotal: 0, paid: 234000, paymentMethod: "tunai",
  });
  await mesin.segarkanKatalog();
  assert.equal(mesin.data.katalog.products[0].stock_tersedia, 5);
});

test("antrean dan sesi bertahan sesudah aplikasi dibuka lagi", () => {
  const { mesin, folder } = mesinContoh(klienMati);
  mesin.buatTransaksi({
    customerId: "c2",
    items: [{ productId: "p2", qty: 1, discountPerUnit: 0 }],
    discountTotal: 0, paid: 880000, paymentMethod: "transfer",
  });
  const lagi = new Penyimpanan(folder, null);
  assert.equal(lagi.data.antrean.length, 1);
  assert.equal(lagi.data.antrean[0].status, "menunggu");
  assert.equal(lagi.sesi.profil.name, "ADMIN");
  assert.equal(lagi.data.urutanOfl["20261209"], 1);
});
