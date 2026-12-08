# Lanjut Database KasirKuy — Paket SQL buat Irwand

Fitur tahan stok nota pending sudah digabung ke kode dan terverifikasi
(tsc bersih, vitest 93/93, test SQL 66/66, build sukses). Tinggal dua
langkah: push kode, lalu jalankan migrasi 0009 di Supabase SQL Editor.

**Urutan aman: push kode dulu, baru SQL 0009.**
Kode baru aman jalan sebelum 0009 dijalankan: kalau RPC
`stok_tertahan_pending` belum ada, aplikasi menganggap tahanan = 0 dan
berperilaku seperti sekarang. Begitu 0009 dijalankan, tahanan langsung
menegak di server dan tampil di kasir/produk/stok. (SQL duluan juga
tidak bikin error, tapi penegakan aktif sebelum tampilan siap —
kasir bisa kena tolak server tanpa penjelasan di layar.)

## Langkah 1 — Cek migrasi 0006/0007/0008 sudah jalan atau belum

Jalankan query ini di Supabase SQL Editor:

```sql
select
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'products'
            and column_name = 'cost_price') as m0006_harga_beli,
  exists (select 1 from information_schema.tables
          where table_schema = 'public' and table_name = 'suppliers')
    as m0006_supplier,
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'products'
            and column_name = 'retail_product_id') as m0007_buka_eceran,
  exists (select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'receive_stock'
            and pg_get_functiondef(p.oid) ilike '%rata-rata tertimbang%')
    as m0008_modal_rata_rata,
  exists (select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname = 'stok_tertahan_pending') as m0009_tahan_pending;
```

Baca hasilnya:

- `m0006_*`, `m0007_*`, `m0008_*` semua `true` → lanjut Langkah 2.
- Ada yang `false` → jalankan dulu file migrasi yang belum jalan,
  berurutan dari nomor terkecil (`supabase/migrations/0006_...sql`,
  lalu 0007, lalu 0008), baru cek ulang query di atas.
  0009 wajib sesudah 0006 (memakai kolom `cost_price`).
- `m0009_tahan_pending` harusnya `false` sebelum Langkah 2.

## Langkah 2 — Jalankan migrasi 0009

Salin seluruh isi blok di bawah ini ke Supabase SQL Editor, lalu Run
sekali. Isinya: fungsi `stok_tertahan_pending` (angka tahanan per
produk), `validate_items` versi baru (cek stok tersedia = fisik −
tahanan pending lain, pending yang dilanjutkan memakai jatahnya
sendiri), dan `checkout`/`save_pending` yang meneruskan jatah itu.
Tidak ada tabel/kolom baru; tahanan dihitung dari nota pending aktif,
jadi pending lama yang sudah ada ikut menahan, dan menghapus pending
otomatis melepas tahanannya.

```sql
-- KasirKuy 0009: nota pending menahan stok (prioritas pending).
--
-- Keputusan Irwand 2026-12-07 membalik aturan lama: selama nota
-- pending, stok yang dipesan TIDAK dijual ke transaksi lain.
-- Stok tersedia = stock_good (fisik) - total qty semua pending aktif.
-- Checkout pending itu sendiri memakai jatah tahanannya (tahanannya
-- sendiri tidak dihitung melawan dirinya). Hapus pending melepas
-- tahanan otomatis karena tahanan dihitung dari baris pending aktif,
-- bukan kolom tersimpan. Pending lama yang sudah ada ikut menahan.
-- save_pending kini juga menolak qty melebihi stok tersedia, supaya
-- pending baru tidak menahan stok yang tidak ada.
-- Jalankan sekali di Supabase SQL Editor sesudah 0008.

-- Tahanan per produk untuk tampilan web (kasir tidak bisa membaca
-- pending kasir lain lewat RLS, jadi lewat fungsi security definer
-- ini; hanya angka agregat, tanpa isi nota siapa pun).
create or replace function public.stok_tertahan_pending()
returns table (product_id uuid, qty_tertahan bigint)
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  select ti.product_id, sum(ti.qty)::bigint
  from public.transaction_items ti
  join public.transactions t on t.id = ti.transaction_id
  where t.status = 'pending'
  group by ti.product_id;
$$;

revoke all on function public.stok_tertahan_pending() from public, anon;
grant execute on function public.stok_tertahan_pending() to authenticated;

-- validate_items: cek stok memakai stok TERSEDIA (fisik dikurangi
-- tahanan pending lain; p_pending_id dikecualikan supaya checkout /
-- simpan ulang pending memakai jatahnya sendiri).
drop function if exists public.validate_items(jsonb, boolean);

create or replace function public.validate_items(
  p_items jsonb,
  p_require_stock boolean,
  p_pending_id uuid default null,
  p_require_active boolean default true
)
returns table (
  product_id uuid,
  product_name text,
  price_master bigint,
  price_sold bigint,
  qty integer,
  discount bigint,
  subtotal bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_price_sold bigint;
  v_discount bigint;
  v_tertahan bigint;
  v_tersedia bigint;
begin
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
  end if;

  -- Kunci semua produk yang terlibat, urutan tetap anti-deadlock.
  -- Kunci ini juga yang membuat cek tahanan atomik: checkout dan
  -- simpan pending produk yang sama tidak bisa balapan.
  perform 1
  from public.products p
  where p.id in (
    select (e ->> 'product_id')::uuid
    from jsonb_array_elements(p_items) e
  )
  order by p.id
  for update;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'qty')::integer;
    v_price_sold := (v_item ->> 'price_sold')::bigint;
    v_discount := coalesce((v_item ->> 'discount')::bigint, 0);

    if v_qty is null or v_qty <= 0 then
      raise exception 'Qty harus lebih dari 0';
    end if;
    if v_price_sold is null or v_price_sold < 0 then
      raise exception 'Harga jual tidak boleh negatif';
    end if;
    if v_discount < 0 or v_discount > v_price_sold * v_qty then
      raise exception 'Diskon item melebihi nilai item';
    end if;

    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid;

    if not found then
      raise exception 'Produk tidak ditemukan';
    end if;
    if p_require_active and not v_product.is_active then
      raise exception 'Produk % sudah tidak aktif', v_product.name;
    end if;

    product_id := v_product.id;
    product_name := v_product.name;
    price_master := v_product.price;
    price_sold := v_price_sold;
    qty := v_qty;
    discount := v_discount;
    subtotal := v_price_sold * v_qty - v_discount;
    return next;
  end loop;

  if p_require_stock then
    -- Cek stok tersedia per produk (item produk sama bisa muncul
    -- lebih dari sekali; tahanan pending lain mengurangi tersedia).
    select p.name, p.stock_good, agg.total_qty,
           coalesce(held.qty_tertahan, 0)
      into v_product.name, v_product.stock_good, v_qty, v_tertahan
    from (
      select (e ->> 'product_id')::uuid as pid,
             sum((e ->> 'qty')::integer) as total_qty
      from jsonb_array_elements(p_items) e
      group by 1
    ) agg
    join public.products p on p.id = agg.pid
    left join (
      select ti.product_id, sum(ti.qty) as qty_tertahan
      from public.transaction_items ti
      join public.transactions t on t.id = ti.transaction_id
      where t.status = 'pending'
        and (p_pending_id is null or t.id <> p_pending_id)
      group by ti.product_id
    ) held on held.product_id = agg.pid
    where agg.total_qty > p.stock_good - coalesce(held.qty_tertahan, 0)
    limit 1;

    if found then
      v_tersedia := greatest(v_product.stock_good - v_tertahan, 0);
      if v_tertahan > 0 then
        raise exception
          'Stok % tidak cukup: tersedia % (fisik %, tertahan pending %), diminta %',
          v_product.name, v_tersedia, v_product.stock_good,
          v_tertahan, v_qty;
      else
        raise exception 'Stok % tidak cukup: tersedia %, diminta %',
          v_product.name, v_tersedia, v_qty;
      end if;
    end if;
  end if;
end;
$$;

revoke all on function
  public.validate_items(jsonb, boolean, uuid, boolean)
  from public, anon;
grant execute on function
  public.validate_items(jsonb, boolean, uuid, boolean) to authenticated;

-- checkout + save_pending: sama persis dengan 0006, kecuali panggilan
-- validate_items kini membawa p_pending_id (jatah tahanan sendiri)
-- dan save_pending ikut mengecek stok tersedia.
create or replace function public.checkout(
  p_customer_id uuid,
  p_items jsonb,
  p_discount_total bigint,
  p_paid bigint,
  p_payment_method text,
  p_pending_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tx_id uuid;
  v_subtotal bigint;
  v_total bigint;
  v_day date := (now() at time zone 'Asia/Jakarta')::date;
  v_no integer;
  v_invoice text;
begin
  if v_uid is null or public.current_role() is null then
    raise exception 'Tidak terautentikasi';
  end if;
  if p_payment_method not in ('tunai', 'transfer', 'edc') then
    raise exception 'Metode bayar tidak valid';
  end if;
  if coalesce(p_discount_total, -1) < 0 or coalesce(p_paid, -1) < 0 then
    raise exception 'Diskon dan pembayaran tidak boleh negatif';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id
  ) then
    raise exception 'Pelanggan tidak ditemukan';
  end if;

  -- Gerbang reseller: diskon apa pun hanya untuk pelanggan reseller.
  if (p_discount_total > 0 or exists (
        select 1
        from jsonb_array_elements(p_items) e
        where coalesce((e ->> 'discount')::bigint, 0) > 0
      ))
     and not exists (
        select 1 from public.customers
        where id = p_customer_id and type = 'reseller'
      ) then
    raise exception 'Diskon hanya berlaku untuk pelanggan reseller';
  end if;

  -- Validasi + kunci produk + cek stok (raise bila tidak cukup).
  select coalesce(sum(subtotal), 0) into v_subtotal
  from public.validate_items(p_items, true, p_pending_id, true);

  v_total := v_subtotal - p_discount_total;
  if v_total < 0 then
    raise exception 'Diskon melebihi subtotal';
  end if;
  if p_paid < v_total then
    raise exception 'Uang diterima kurang dari total';
  end if;

  if p_pending_id is not null then
    select id into v_tx_id
    from public.transactions
    where id = p_pending_id
      and status = 'pending'
      and (public.is_owner() or user_id = v_uid)
    for update;

    if not found then
      raise exception 'Transaksi pending tidak ditemukan';
    end if;

    delete from public.transaction_items where transaction_id = v_tx_id;
  else
    insert into public.transactions (user_id, customer_id, status)
    values (v_uid, p_customer_id, 'pending')
    returning id into v_tx_id;
  end if;

  insert into public.transaction_items (
    transaction_id, product_id, product_name,
    price_master, price_sold, cost_price, qty, discount, subtotal
  )
  select v_tx_id, vi.product_id, vi.product_name,
         vi.price_master, vi.price_sold, p.cost_price,
         vi.qty, vi.discount, vi.subtotal
  from public.validate_items(p_items, true, p_pending_id, true) vi
  join public.products p on p.id = vi.product_id;

  -- Kurangi stok + catat mutasi.
  update public.products p
  set stock_good = p.stock_good - agg.total_qty
  from (
    select product_id, sum(qty) as total_qty
    from public.transaction_items
    where transaction_id = v_tx_id
    group by product_id
  ) agg
  where p.id = agg.product_id;

  insert into public.stock_movements (product_id, user_id, type, qty, note)
  select product_id, v_uid, 'sale', -sum(qty), 'Penjualan'
  from public.transaction_items
  where transaction_id = v_tx_id
  group by product_id;

  -- Nomor invoice urut per hari (WIB), aman dari race condition.
  insert into public.invoice_counters (day, last_no)
  values (v_day, 1)
  on conflict (day) do update
    set last_no = public.invoice_counters.last_no + 1
  returning last_no into v_no;

  v_invoice := 'PJF1-' || to_char(v_day, 'YYMMDD') || '-'
               || lpad(v_no::text, 5, '0');

  update public.transactions
  set invoice_no = v_invoice,
      customer_id = p_customer_id,
      status = 'completed',
      subtotal = v_subtotal,
      discount_total = p_discount_total,
      total = v_total,
      paid = p_paid,
      change_amount = p_paid - v_total,
      payment_method = p_payment_method,
      completed_at = now()
  where id = v_tx_id;

  return jsonb_build_object(
    'transaction_id', v_tx_id,
    'invoice_no', v_invoice,
    'subtotal', v_subtotal,
    'discount_total', p_discount_total,
    'total', v_total,
    'paid', p_paid,
    'change_amount', p_paid - v_total
  );
end;
$$;

create or replace function public.save_pending(
  p_customer_id uuid,
  p_items jsonb,
  p_discount_total bigint,
  p_pending_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tx_id uuid;
  v_subtotal bigint;
begin
  if v_uid is null or public.current_role() is null then
    raise exception 'Tidak terautentikasi';
  end if;
  if coalesce(p_discount_total, -1) < 0 then
    raise exception 'Diskon tidak boleh negatif';
  end if;

  -- Gerbang reseller yang sama: pending ikut menyimpan diskon.
  if (p_discount_total > 0 or exists (
        select 1
        from jsonb_array_elements(p_items) e
        where coalesce((e ->> 'discount')::bigint, 0) > 0
      ))
     and not exists (
        select 1 from public.customers
        where id = p_customer_id and type = 'reseller'
      ) then
    raise exception 'Diskon hanya berlaku untuk pelanggan reseller';
  end if;

  select coalesce(sum(subtotal), 0) into v_subtotal
  from public.validate_items(p_items, true, p_pending_id, false);

  if p_discount_total > v_subtotal then
    raise exception 'Diskon melebihi subtotal';
  end if;

  if p_pending_id is not null then
    select id into v_tx_id
    from public.transactions
    where id = p_pending_id
      and status = 'pending'
      and (public.is_owner() or user_id = v_uid)
    for update;

    if not found then
      raise exception 'Transaksi pending tidak ditemukan';
    end if;

    delete from public.transaction_items where transaction_id = v_tx_id;
  else
    insert into public.transactions (user_id, customer_id, status)
    values (v_uid, p_customer_id, 'pending')
    returning id into v_tx_id;
  end if;

  insert into public.transaction_items (
    transaction_id, product_id, product_name,
    price_master, price_sold, cost_price, qty, discount, subtotal
  )
  select v_tx_id, product_id, product_name,
         price_master, price_sold, 0, qty, discount, subtotal
  from public.validate_items(p_items, true, p_pending_id, false);

  update public.transactions
  set customer_id = p_customer_id,
      subtotal = v_subtotal,
      discount_total = p_discount_total,
      total = v_subtotal - p_discount_total
  where id = v_tx_id;

  return jsonb_build_object(
    'transaction_id', v_tx_id,
    'subtotal', v_subtotal,
    'total', v_subtotal - p_discount_total
  );
end;
$$;


revoke all on function public.checkout(uuid, jsonb, bigint, bigint, text, uuid)
  from public, anon;
revoke all on function public.save_pending(uuid, jsonb, bigint, uuid)
  from public, anon;
grant execute on function
  public.checkout(uuid, jsonb, bigint, bigint, text, uuid) to authenticated;
grant execute on function
  public.save_pending(uuid, jsonb, bigint, uuid) to authenticated;
```

## Langkah 3 — Verifikasi sesudah 0009

Jalankan query cek Langkah 1 lagi: `m0009_tahan_pending` harus `true`.
Lalu cek tahanan saat ini (boleh kosong kalau tidak ada pending):

```sql
select * from public.stok_tertahan_pending();
```

Terakhir uji manual di aplikasi:

1. Buat nota pending qty besar untuk satu produk, simpan.
2. Di kasir, produk itu tampil "Tersedia X (fisik Y, tertahan
   pending Z)" dan qty transaksi baru tidak bisa melebihi X.
3. Lanjutkan pending tadi dan bayar — harus lolos memakai jatahnya.
4. Hapus sebuah pending — tahanannya lepas, stok tersedia naik lagi.

Catatan: sesudah 0009 jalan, menyimpan pending baru yang qty-nya
melebihi stok tersedia akan ditolak server. Itu memang perilaku
barunya: pending tidak boleh menahan stok yang tidak ada.
