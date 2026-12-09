// Uji migrations + RPC terhadap Postgres lokal WASM (PGlite).
// Bagian khusus Supabase (auth.users, auth.uid(), role anon/authenticated)
// di-stub minimal di sini; file migration produksi tidak diubah.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sql = (p) => readFileSync(join(root, p), "utf8");

const OWNER = "11111111-1111-1111-1111-111111111111";
const KASIR = "22222222-2222-2222-2222-222222222222";

let passed = 0;
let failed = 0;
function check(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  PASS ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${extra}`);
  }
}

const db = new PGlite({ extensions: { pg_trgm } });

async function asUser(uid) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
}
async function one(query, params = []) {
  const r = await db.query(query, params);
  return r.rows[0];
}
async function expectError(name, fn, pattern) {
  try {
    await fn();
    check(name, false, "(tidak error)");
  } catch (e) {
    check(name, pattern.test(e.message), `(${e.message})`);
  }
}

console.log("Stub auth Supabase + migrations + seed");
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role anon;
  create role authenticated;
  insert into auth.users values
    ('${OWNER}', 'owner@elseagrosir.local'),
    ('${KASIR}', 'kasir@elseagrosir.local');
`);
await db.exec(sql("supabase/migrations/0001_schema.sql"));
await db.exec(sql("supabase/migrations/0002_rls.sql"));
await db.exec(sql("supabase/migrations/0003_functions.sql"));
await db.exec(sql("supabase/migrations/0004_adjust_stock_tanggal.sql"));
await db.exec(sql("supabase/migrations/0005_pelanggan_reseller.sql"));
await db.exec(sql("supabase/migrations/0006_harga_beli_supplier.sql"));
await db.exec(sql("supabase/migrations/0007_buka_eceran.sql"));
await db.exec(sql("supabase/migrations/0008_modal_rata_rata.sql"));
await db.exec(sql("supabase/migrations/0009_pending_tahan_stok.sql"));
await db.exec(sql("supabase/migrations/0010_antrean_cetak.sql"));
await db.exec(sql("supabase/migrations/0011_checkout_offline.sql"));
await db.exec(sql("supabase/seed.sql"));
await db.exec(`
  insert into public.profiles (id, name, role) values
    ('${OWNER}', 'Owner', 'owner'),
    ('${KASIR}', 'ADMIN', 'kasir');
`);

const biru5 = await one(
  `select id, stock_good from products where name = 'WAROK BIRU 5KG'`,
);
const hijau25 = await one(
  `select id, stock_good from products where name = 'WAROK HIJAU 25KG'`,
);
const umum = await one(`select id, type from customers where name = 'UMUM'`);
const berkah = await one(
  `select id, type from customers where name = 'BERKAH JAYA'`,
);
check("pelanggan seed default umum", umum.type === "umum" && berkah.type === "umum");
// BERKAH JAYA dijadikan reseller untuk skenario diskon.
await db.query(`update customers set type = 'reseller' where id = $1`, [
  berkah.id,
]);
check("seed produk WAROK BIRU 5KG stok 924", biru5.stock_good === 924);
check(
  "seed settings nama toko",
  (await one(`select value from settings where key='store_name'`)).value ===
    "ELSEA GROSIR",
);

console.log("Checkout kasir reseller: harga nego + diskon item + diskon total");
await asUser(KASIR);
const items = JSON.stringify([
  { product_id: biru5.id, price_sold: 78000, qty: 10, discount: 0 },
  { product_id: hijau25.id, price_sold: 363000, qty: 2, discount: 2000 },
]);
const subtotal = 78000 * 10 + (363000 * 2 - 2000);
const total = subtotal - 4000;
const r1 = (
  await one(`select checkout($1, $2::jsonb, 4000, $3, 'tunai', null) as r`, [
    berkah.id,
    items,
    total + 100000,
  ])
).r;
check("invoice format PJF1-YYMMDD-00001", /^PJF1-\d{6}-00001$/.test(r1.invoice_no), r1.invoice_no);
check("total benar", Number(r1.total) === total, `${r1.total} vs ${total}`);
check("kembalian benar", Number(r1.change_amount) === 100000);
check(
  "stok berkurang",
  (await one(`select stock_good from products where id=$1`, [biru5.id]))
    .stock_good === 914,
);
const sold = await one(
  `select price_master, price_sold from transaction_items
   where transaction_id=$1 and product_id=$2`,
  [r1.transaction_id, biru5.id],
);
check(
  "harga master & nego tersimpan terpisah",
  Number(sold.price_master) === 79000 && Number(sold.price_sold) === 78000,
);

console.log("Invoice urut di hari yang sama");
const r2 = (
  await one(
    `select checkout(null, $1::jsonb, 0, 79000, 'transfer', null) as r`,
    [JSON.stringify([{ product_id: biru5.id, price_sold: 79000, qty: 1, discount: 0 }])],
  )
).r;
check("invoice kedua 00002", /-00002$/.test(r2.invoice_no), r2.invoice_no);

console.log("Stok tidak cukup ditolak, stok utuh");
await expectError(
  "checkout melebihi stok error menyebut produk",
  () =>
    db.query(`select checkout(null, $1::jsonb, 0, 999999999, 'tunai', null)`, [
      JSON.stringify([
        { product_id: hijau25.id, price_sold: 363000, qty: 9999, discount: 0 },
      ]),
    ]),
  /Stok WAROK HIJAU 25KG tidak cukup/,
);
check(
  "stok tidak berubah setelah gagal",
  (await one(`select stock_good from products where id=$1`, [hijau25.id]))
    .stock_good === 62,
);

console.log("Pending tidak mengurangi stok, lalu diselesaikan");
const stockBefore = (
  await one(`select stock_good from products where id=$1`, [biru5.id])
).stock_good;
const pend = (
  await one(`select save_pending($1, $2::jsonb, 0, null) as r`, [
    umum.id,
    JSON.stringify([{ product_id: biru5.id, price_sold: 77500, qty: 5, discount: 0 }]),
  ])
).r;
check(
  "pending tanpa nomor invoice",
  (await one(`select invoice_no, status from transactions where id=$1`, [
    pend.transaction_id,
  ])).invoice_no === null,
);
check(
  "stok utuh selama pending",
  (await one(`select stock_good from products where id=$1`, [biru5.id]))
    .stock_good === stockBefore,
);
const r3 = (
  await one(`select checkout($1, $2::jsonb, 0, $3, 'edc', $4) as r`, [
    umum.id,
    JSON.stringify([{ product_id: biru5.id, price_sold: 77500, qty: 5, discount: 0 }]),
    77500 * 5,
    pend.transaction_id,
  ])
).r;
check("pending selesai jadi invoice 00003", /-00003$/.test(r3.invoice_no), r3.invoice_no);
check(
  "stok berkurang setelah pending dibayar",
  (await one(`select stock_good from products where id=$1`, [biru5.id]))
    .stock_good === stockBefore - 5,
);

console.log("Void: kasir ditolak, owner bisa, stok kembali");
await expectError(
  "kasir void ditolak",
  () => db.query(`select void_transaction($1)`, [r1.transaction_id]),
  /Hanya owner/,
);
await asUser(OWNER);
await db.query(`select void_transaction($1)`, [r1.transaction_id]);
check(
  "status void",
  (await one(`select status from transactions where id=$1`, [r1.transaction_id]))
    .status === "void",
);
check(
  "stok kembali setelah void",
  (await one(`select stock_good from products where id=$1`, [biru5.id]))
    .stock_good === stockBefore - 5 + 10,
);
await expectError(
  "void dua kali ditolak",
  () => db.query(`select void_transaction($1)`, [r1.transaction_id]),
  /Hanya transaksi selesai/,
);

console.log("Adjust stock owner saja");
const adj = (
  await one(`select adjust_stock($1, 'in', 100, 'Kulakan') as r`, [biru5.id])
).r;
check("stok masuk bertambah", adj.stock_good === stockBefore - 5 + 10 + 100);
const adj2 = (
  await one(`select adjust_stock($1, 'to_bad', 3, 'Karung sobek') as r`, [biru5.id])
).r;
check("pindah ke bad", adj2.stock_bad === 3);
await db.query(
  `select adjust_stock($1, 'in', 7, 'Surat jalan kemarin', '2026-12-05T12:00:00+07:00')`,
  [biru5.id],
);
const backdated = await one(
  `select to_char(created_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD') as tgl
   from stock_movements where note = 'Surat jalan kemarin'`,
);
check("barang masuk tanggal lampau tercatat", backdated.tgl === "2026-12-05");
await expectError(
  "tanggal mutasi masa depan ditolak",
  () =>
    db.query(
      `select adjust_stock($1, 'in', 1, null, now() + interval '7 days')`,
      [biru5.id],
    ),
  /masa depan/,
);
await asUser(KASIR);
await expectError(
  "kasir adjust stok ditolak",
  () => db.query(`select adjust_stock($1, 'in', 1, null)`, [biru5.id]),
  /Hanya owner/,
);

console.log("RLS: kasir hanya lihat transaksi sendiri, completed terkunci");
await db.exec(`grant usage on schema public to authenticated;`);
await db.query(`select set_config('test.uid', $1, false)`, [KASIR]);
await db.exec(`set role authenticated;`);
const visible = await one(`select count(*)::int as n from transactions`);
check("kasir melihat transaksinya (3)", visible.n === 3, `n=${visible.n}`);
const upd = await db.query(
  `update transactions set total = 1 where id = $1`,
  [r2.transaction_id],
);
check("update langsung transaksi completed tidak kena baris", upd.affectedRows === 0);
await db.exec(`reset role;`);

console.log("Diskon hanya reseller (0005)");
await asUser(KASIR);
const itemDiskon = JSON.stringify([
  { product_id: biru5.id, price_sold: 79000, qty: 1, discount: 1000 },
]);
const itemPolos = JSON.stringify([
  { product_id: biru5.id, price_sold: 78000, qty: 1, discount: 0 },
]);
await expectError(
  "checkout umum + diskon item ditolak",
  () =>
    db.query(`select checkout($1, $2::jsonb, 0, 999999, 'tunai', null)`, [
      umum.id,
      itemDiskon,
    ]),
  /Diskon hanya berlaku untuk pelanggan reseller/,
);
await expectError(
  "checkout umum + diskon total ditolak",
  () =>
    db.query(`select checkout($1, $2::jsonb, 1000, 999999, 'tunai', null)`, [
      umum.id,
      itemPolos,
    ]),
  /Diskon hanya berlaku untuk pelanggan reseller/,
);
await expectError(
  "checkout tanpa pelanggan + diskon ditolak",
  () =>
    db.query(`select checkout(null, $1::jsonb, 0, 999999, 'tunai', null)`, [
      itemDiskon,
    ]),
  /Diskon hanya berlaku untuk pelanggan reseller/,
);
await expectError(
  "save_pending umum + diskon ditolak",
  () =>
    db.query(`select save_pending($1, $2::jsonb, 0, null)`, [
      umum.id,
      itemDiskon,
    ]),
  /Diskon hanya berlaku untuk pelanggan reseller/,
);
const pendReseller = (
  await one(`select save_pending($1, $2::jsonb, 500, null) as r`, [
    berkah.id,
    itemDiskon,
  ])
).r;
check(
  "save_pending reseller + diskon lolos",
  Number(pendReseller.total) === 79000 - 1000 - 500,
  `total=${pendReseller.total}`,
);
const rUmum = (
  await one(`select checkout($1, $2::jsonb, 0, 78000, 'tunai', null) as r`, [
    umum.id,
    itemPolos,
  ])
).r;
check(
  "checkout umum tanpa diskon (harga nego) lolos",
  Number(rUmum.total) === 78000,
  `total=${rUmum.total}`,
);

console.log("Barang masuk per supplier + harga beli (0006)");
await asUser(OWNER);
const supplier = await one(
  `insert into suppliers (name, phone) values ('CV Sumber Beras', '081234567890')
   returning id`,
);
const stokBiruSebelum = (
  await one(`select stock_good from products where id=$1`, [biru5.id])
).stock_good;
const stokHijauSebelum = (
  await one(`select stock_good from products where id=$1`, [hijau25.id])
).stock_good;
const terima = (
  await one(
    `select receive_stock($1, current_date - 1, 'SJ-001', $2::jsonb) as r`,
    [
      supplier.id,
      JSON.stringify([
        { product_id: biru5.id, qty: 20, unit_cost: 70000 },
        { product_id: hijau25.id, qty: 5, unit_cost: 340000 },
      ]),
    ],
  )
).r;
check(
  "receive_stock total qty + belanja benar",
  Number(terima.total_qty) === 25 &&
    Number(terima.total_cost) === 20 * 70000 + 5 * 340000 &&
    Number(terima.item_count) === 2,
  JSON.stringify(terima),
);
check(
  "stok bertambah atomik multi-item",
  (await one(`select stock_good from products where id=$1`, [biru5.id]))
    .stock_good === stokBiruSebelum + 20 &&
    (await one(`select stock_good from products where id=$1`, [hijau25.id]))
      .stock_good === stokHijauSebelum + 5,
);
check(
  "harga beli produk diperbarui dari pengiriman",
  Number(
    (await one(`select cost_price from products where id=$1`, [biru5.id]))
      .cost_price,
  ) === 70000 &&
    Number(
      (await one(`select cost_price from products where id=$1`, [hijau25.id]))
        .cost_price,
    ) === 340000,
);
const mutasiReceipt = await one(
  `select count(*)::int as n, coalesce(sum(qty * unit_cost),0)::bigint as nilai
   from stock_movements where receipt_id = $1 and type = 'in'`,
  [terima.receipt_id],
);
check(
  "mutasi tercatat per baris dengan receipt_id + unit_cost",
  mutasiReceipt.n === 2 &&
    Number(mutasiReceipt.nilai) === 20 * 70000 + 5 * 340000,
);
await expectError(
  "receive_stock qty 0 ditolak",
  () =>
    db.query(`select receive_stock($1, current_date, null, $2::jsonb)`, [
      supplier.id,
      JSON.stringify([{ product_id: biru5.id, qty: 0, unit_cost: 70000 }]),
    ]),
  /Qty barang masuk harus lebih dari 0/,
);
await expectError(
  "receive_stock supplier tidak ada ditolak",
  () =>
    db.query(`select receive_stock($1, current_date, null, $2::jsonb)`, [
      "99999999-9999-9999-9999-999999999999",
      JSON.stringify([{ product_id: biru5.id, qty: 1, unit_cost: 70000 }]),
    ]),
  /Supplier tidak ditemukan/,
);
await expectError(
  "receive_stock tanggal masa depan ditolak",
  () =>
    db.query(`select receive_stock($1, current_date + 7, null, $2::jsonb)`, [
      supplier.id,
      JSON.stringify([{ product_id: biru5.id, qty: 1, unit_cost: 70000 }]),
    ]),
  /masa depan/,
);
check(
  "stok utuh sesudah receive_stock gagal",
  (await one(`select stock_good from products where id=$1`, [biru5.id]))
    .stock_good === stokBiruSebelum + 20,
);
await db.query(
  `select receive_stock($1, current_date, null, $2::jsonb)`,
  [
    supplier.id,
    JSON.stringify([{ product_id: biru5.id, qty: 1, unit_cost: 0 }]),
  ],
);
check(
  "harga beli 0 tidak menimpa harga beli lama",
  Number(
    (await one(`select cost_price from products where id=$1`, [biru5.id]))
      .cost_price,
  ) === 70000,
);
await asUser(KASIR);
await expectError(
  "kasir receive_stock ditolak",
  () =>
    db.query(`select receive_stock($1, current_date, null, $2::jsonb)`, [
      supplier.id,
      JSON.stringify([{ product_id: biru5.id, qty: 1, unit_cost: 70000 }]),
    ]),
  /Hanya owner/,
);

console.log("Harga beli rata-rata tertimbang (0008)");
await asUser(OWNER);
const aqua = await one(
  `insert into products (name, merk, price, cost_price, stock_good, stock_bad, is_active)
   values ('AQUA 600ML DUS', 'Aqua', 48000, 45000, 45, 0, true)
   returning id`,
);
await db.query(`select receive_stock($1, current_date, null, $2::jsonb)`, [
  supplier.id,
  JSON.stringify([{ product_id: aqua.id, qty: 100, unit_cost: 46000 }]),
]);
const aquaSesudah = await one(
  `select stock_good, cost_price from products where id=$1`,
  [aqua.id],
);
check(
  "kasus Aqua: 45 @ 45.000 + 100 @ 46.000 = stok 145, modal 45.690",
  aquaSesudah.stock_good === 145 &&
    Number(aquaSesudah.cost_price) === 45690,
  `stok=${aquaSesudah.stock_good} modal=${aquaSesudah.cost_price}`,
);
// Stok lama 0: modal langsung harga masuk.
const produkBaru = await one(
  `insert into products (name, merk, price, cost_price, stock_good, stock_bad, is_active)
   values ('PRODUK BARU UJI', null, 10000, 9000, 0, 0, true)
   returning id`,
);
await db.query(`select receive_stock($1, current_date, null, $2::jsonb)`, [
  supplier.id,
  JSON.stringify([{ product_id: produkBaru.id, qty: 10, unit_cost: 8000 }]),
]);
check(
  "stok lama 0: modal = harga masuk",
  Number(
    (await one(`select cost_price from products where id=$1`, [produkBaru.id]))
      .cost_price,
  ) === 8000,
);
// Modal masuk 0: modal lama tidak berubah, stok tetap bertambah.
await db.query(`select receive_stock($1, current_date, null, $2::jsonb)`, [
  supplier.id,
  JSON.stringify([{ product_id: aqua.id, qty: 5, unit_cost: 0 }]),
]);
const aquaModal0 = await one(
  `select stock_good, cost_price from products where id=$1`,
  [aqua.id],
);
check(
  "modal masuk 0: modal lama tetap, stok bertambah",
  aquaModal0.stock_good === 150 &&
    Number(aquaModal0.cost_price) === 45690,
  `stok=${aquaModal0.stock_good} modal=${aquaModal0.cost_price}`,
);
// Modal lama 0 dengan stok lama > 0: modal = harga masuk.
const produkTanpaModal = await one(
  `insert into products (name, merk, price, cost_price, stock_good, stock_bad, is_active)
   values ('PRODUK TANPA MODAL', null, 10000, 0, 30, 0, true)
   returning id`,
);
await db.query(`select receive_stock($1, current_date, null, $2::jsonb)`, [
  supplier.id,
  JSON.stringify([
    { product_id: produkTanpaModal.id, qty: 10, unit_cost: 7000 },
  ]),
]);
check(
  "modal lama 0 stok > 0: modal = harga masuk",
  Number(
    (
      await one(`select cost_price from products where id=$1`, [
        produkTanpaModal.id,
      ])
    ).cost_price,
  ) === 7000,
);
// Produk sama dua baris satu pengiriman: berurutan.
// 150 @ 45.690, lalu +50 @ 47.000 -> (150*45690 + 50*47000)/200 = 46.017,5 -> 46.018
// lalu +100 @ 44.000 -> (200*46018 + 100*44000)/300 = 45.345,33 -> 45.345
await db.query(`select receive_stock($1, current_date, null, $2::jsonb)`, [
  supplier.id,
  JSON.stringify([
    { product_id: aqua.id, qty: 50, unit_cost: 47000 },
    { product_id: aqua.id, qty: 100, unit_cost: 44000 },
  ]),
]);
const aquaDuaBaris = await one(
  `select stock_good, cost_price from products where id=$1`,
  [aqua.id],
);
check(
  "produk sama dua baris: rata-rata berurutan benar",
  aquaDuaBaris.stock_good === 300 &&
    Number(aquaDuaBaris.cost_price) === 45345,
  `stok=${aquaDuaBaris.stock_good} modal=${aquaDuaBaris.cost_price}`,
);
await asUser(KASIR);

console.log("Snapshot harga beli di checkout, pending 0");
const pendModal = (
  await one(`select save_pending($1, $2::jsonb, 0, null) as r`, [
    umum.id,
    JSON.stringify([
      { product_id: biru5.id, price_sold: 78000, qty: 2, discount: 0 },
    ]),
  ])
).r;
check(
  "item pending cost_price 0",
  Number(
    (
      await one(
        `select cost_price from transaction_items where transaction_id=$1`,
        [pendModal.transaction_id],
      )
    ).cost_price,
  ) === 0,
);
const rModal = (
  await one(`select checkout($1, $2::jsonb, 0, $3, 'tunai', $4) as r`, [
    umum.id,
    JSON.stringify([
      { product_id: biru5.id, price_sold: 78000, qty: 2, discount: 0 },
    ]),
    78000 * 2,
    pendModal.transaction_id,
  ])
).r;
check(
  "checkout snapshot cost_price produk saat itu",
  Number(
    (
      await one(
        `select cost_price from transaction_items where transaction_id=$1`,
        [rModal.transaction_id],
      )
    ).cost_price,
  ) === 70000,
);
await db.query(`update products set cost_price = 71000 where id = $1`, [
  biru5.id,
]);
check(
  "snapshot tidak berubah saat harga beli produk berubah",
  Number(
    (
      await one(
        `select cost_price from transaction_items where transaction_id=$1`,
        [rModal.transaction_id],
      )
    ).cost_price,
  ) === 70000,
);

console.log("Buka eceran: konversi kemasan dus ke pcs");
await asUser(OWNER);
const dus = (
  await one(
    `insert into products (name, merk, price, cost_price, stock_good, stock_bad, is_active)
     values ('INDOMIE GORENG DUS', 'Indomie', 118000, 110000, 10, 0, true)
     returning id`,
  )
).id;
const pcs = (
  await one(
    `insert into products (name, merk, price, cost_price, stock_good, stock_bad, is_active)
     values ('INDOMIE GORENG PCS', 'Indomie', 3200, 0, 5, 0, true)
     returning id`,
  )
).id;
await db.query(
  `update products set retail_product_id = $1, retail_qty_per_unit = 40 where id = $2`,
  [pcs, dus],
);
const buka = (
  await one(`select buka_eceran($1, 1) as r`, [dus])
).r;
check(
  "buka eceran hasil konversi benar",
  Number(buka.qty_eceran) === 40 &&
    Number(buka.stock_good) === 9 &&
    Number(buka.retail_stock_good) === 45,
  JSON.stringify(buka),
);
check(
  "stok dus berkurang, stok pcs bertambah",
  (await one(`select stock_good from products where id=$1`, [dus]))
    .stock_good === 9 &&
    (await one(`select stock_good from products where id=$1`, [pcs]))
      .stock_good === 45,
);
check(
  "harga beli pcs = harga beli dus / isi",
  Number(
    (await one(`select cost_price from products where id=$1`, [pcs]))
      .cost_price,
  ) === 2750,
);
const mutasiEceran = await one(
  `select count(*)::int as n from stock_movements
   where type in ('buka_eceran_keluar', 'buka_eceran_masuk')`,
);
check("dua mutasi konversi tercatat", mutasiEceran.n === 2);
await expectError(
  "buka eceran stok kemasan kurang ditolak",
  () => db.query(`select buka_eceran($1, 99)`, [dus]),
  /tidak cukup/,
);
await expectError(
  "buka eceran qty 0 ditolak",
  () => db.query(`select buka_eceran($1, 0)`, [dus]),
  /lebih dari 0/,
);
await expectError(
  "buka eceran produk tanpa hubungan ditolak",
  () => db.query(`select buka_eceran($1, 1)`, [pcs]),
  /belum terhubung/,
);
check(
  "stok utuh sesudah buka eceran gagal",
  (await one(`select stock_good from products where id=$1`, [dus]))
    .stock_good === 9 &&
    (await one(`select stock_good from products where id=$1`, [pcs]))
      .stock_good === 45,
);
await asUser(KASIR);
await expectError(
  "kasir buka eceran ditolak",
  () => db.query(`select buka_eceran($1, 1)`, [dus]),
  /Hanya owner/,
);

console.log("Pending menahan stok: 105 fisik, pending 100, tersedia 5");
await asUser(OWNER);
const tahanProduk = (
  await one(
    `insert into products (name, price, stock_good)
     values ('UJI TAHAN PENDING', 1000, 105) returning id`,
  )
).id;
const itemTahan = (qty) =>
  JSON.stringify([
    { product_id: tahanProduk, price_sold: 1000, qty, discount: 0 },
  ]);
const pendTahan = (
  await one(`select save_pending(null, $1::jsonb, 0, null) as r`, [
    itemTahan(100),
  ])
).r;
check(
  "tahanan pending terbaca 100",
  Number(
    (
      await one(
        `select qty_tertahan from stok_tertahan_pending()
         where product_id = $1`,
        [tahanProduk],
      )
    ).qty_tertahan,
  ) === 100,
);
await asUser(KASIR);
await expectError(
  "walk-in 10 ditolak, tersedia 5 tertahan pending",
  () =>
    db.query(`select checkout(null, $1::jsonb, 0, 10000, 'tunai', null)`, [
      itemTahan(10),
    ]),
  /tersedia 5 \(fisik 105, tertahan pending 100\), diminta 10/,
);
await expectError(
  "pending baru 10 juga ditolak melebihi tersedia",
  () => db.query(`select save_pending(null, $1::jsonb, 0, null)`, [itemTahan(10)]),
  /tertahan pending 100/,
);
const walkIn5 = (
  await one(`select checkout(null, $1::jsonb, 0, 5000, 'tunai', null) as r`, [
    itemTahan(5),
  ])
).r;
check("walk-in 5 lolos memakai stok tersedia", !!walkIn5.invoice_no);
await asUser(OWNER);
const pendSelesai = (
  await one(`select checkout(null, $1::jsonb, 0, 100000, 'tunai', $2) as r`, [
    itemTahan(100),
    pendTahan.transaction_id,
  ])
).r;
check(
  "checkout pending 100 lolos memakai jatah tahanannya",
  !!pendSelesai.invoice_no &&
    (await one(`select stock_good from products where id=$1`, [tahanProduk]))
      .stock_good === 0,
);
await db.query(`update products set stock_good = 105 where id = $1`, [
  tahanProduk,
]);
const pendHapus = (
  await one(`select save_pending(null, $1::jsonb, 0, null) as r`, [
    itemTahan(100),
  ])
).r;
await db.query(`delete from transactions where id = $1`, [
  pendHapus.transaction_id,
]);
check(
  "hapus pending melepas tahanan",
  (await one(
    `select count(*)::int as n from stok_tertahan_pending()
     where product_id = $1`,
    [tahanProduk],
  )).n === 0,
);
await asUser(KASIR);
const sesudahHapus = (
  await one(`select checkout(null, $1::jsonb, 0, 10000, 'tunai', null) as r`, [
    itemTahan(10),
  ])
).r;
check("sesudah pending dihapus walk-in 10 lolos", !!sesudahHapus.invoice_no);

// --- 0010 antrean cetak jarak jauh ---
await asUser(KASIR);
await db.query(
  `insert into print_jobs (invoice_no, settings, receipt_data, requested_by)
   values ('PJF1-TEST-1', '{}'::jsonb, '{}'::jsonb, $1)`,
  [KASIR],
);
check(
  "kasir menitipkan struk ke antrean",
  (await one(`select count(*)::int as n from print_jobs where status = 'pending'`)).n === 1,
);
check(
  "kasir tidak bisa claim antrean",
  (await one(`select (claim_print_job()).id as id`)).id === null,
);
await asUser(OWNER);
const jobKlaim = await one(`select (claim_print_job()).invoice_no as inv, (claim_print_job()).id as id2`);
check("owner claim pekerjaan tertua", jobKlaim.inv === "PJF1-TEST-1");
check("claim kedua kosong (tidak dobel)", jobKlaim.id2 === null);
const jobId = (await one(`select id from print_jobs where invoice_no = 'PJF1-TEST-1'`)).id;
await db.query(`select finish_print_job($1, true)`, [jobId]);
check(
  "finish menandai tercetak",
  (await one(`select status from print_jobs where id = $1`, [jobId])).status === "printed",
);

// --- 0011 checkout offline idempoten ---
await asUser(KASIR);
const stokAwalOffline = (
  await one(`select stock_good from products where id = $1`, [biru5.id])
).stock_good;
const clientUuid = "33333333-3333-3333-3333-333333333333";
const waktuKlien = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
const itemOffline = JSON.stringify([
  { product_id: biru5.id, price_sold: 78000, qty: 3, discount: 0 },
]);
const off1 = (
  await one(
    `select checkout($1, $2::jsonb, 0, 234000, 'tunai', null, $3, $4) as r`,
    [umum.id, itemOffline, clientUuid, waktuKlien],
  )
).r;
check("offline invoice final PJF1", /^PJF1-\d{6}-\d{5}$/.test(off1.invoice_no), off1.invoice_no);
check("offline kiriman pertama bukan duplikat", off1.sudah_ada === false);
const off2 = (
  await one(
    `select checkout($1, $2::jsonb, 0, 234000, 'tunai', null, $3, $4) as r`,
    [umum.id, itemOffline, clientUuid, waktuKlien],
  )
).r;
check("kirim ulang client_uuid sama = transaksi sama", off2.transaction_id === off1.transaction_id && off2.invoice_no === off1.invoice_no);
check("kirim ulang ditandai sudah_ada", off2.sudah_ada === true);
check(
  "stok offline hanya berkurang sekali",
  (await one(`select stock_good from products where id = $1`, [biru5.id]))
    .stock_good === stokAwalOffline - 3,
);
check(
  "hanya satu transaksi untuk client_uuid itu",
  (
    await one(
      `select count(*)::int as n from transactions where client_uuid = $1`,
      [clientUuid],
    )
  ).n === 1,
);
check(
  "waktu selesai memakai waktu klien",
  Math.abs(
    new Date(
      (await one(`select completed_at from transactions where id = $1`, [off1.transaction_id])).completed_at,
    ).getTime() - new Date(waktuKlien).getTime(),
  ) < 2000,
);
// Checkout web lama tanpa client_uuid tetap jalan.
const webLama = (
  await one(`select checkout($1, $2::jsonb, 0, 78000, 'tunai', null) as r`, [
    umum.id,
    JSON.stringify([{ product_id: biru5.id, price_sold: 78000, qty: 1, discount: 0 }]),
  ])
).r;
check("checkout web tanpa client_uuid tetap jalan", !!webLama.invoice_no && webLama.invoice_no !== off1.invoice_no);

console.log(`\nHasil: ${passed} lulus, ${failed} gagal`);
await db.close();
process.exit(failed === 0 ? 0 : 1);
