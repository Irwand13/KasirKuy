-- KasirKuy 0006: harga beli + laba, barang masuk per supplier.
--
-- 1) products.cost_price = harga beli terakhir; transaction_items
--    .cost_price = snapshot modal saat checkout, supaya laba historis
--    tetap akurat walau harga beli berubah. Transaksi lama cost_price 0
--    (laba sebelum migrasi ini tidak akurat, tampil apa adanya).
-- 2) suppliers + stock_receipts: satu pengiriman supplier berisi banyak
--    barang, dicatat atomik lewat RPC receive_stock. Baris barangnya
--    tetap stock_movements type 'in' dengan receipt_id + unit_cost.
-- Jalankan sekali di Supabase SQL Editor sesudah 0005.

alter table public.products
  add column if not exists cost_price bigint not null default 0
  check (cost_price >= 0);

alter table public.transaction_items
  add column if not exists cost_price bigint not null default 0
  check (cost_price >= 0);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  phone text,
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_receipts (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id),
  receipt_date date not null,
  note text,
  total_qty integer not null default 0 check (total_qty >= 0),
  total_cost bigint not null default 0 check (total_cost >= 0),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index if not exists stock_receipts_date_idx
  on public.stock_receipts (receipt_date desc, created_at desc);
create index if not exists stock_receipts_supplier_idx
  on public.stock_receipts (supplier_id, receipt_date desc);

alter table public.stock_movements
  add column if not exists receipt_id uuid
    references public.stock_receipts (id) on delete set null;
alter table public.stock_movements
  add column if not exists unit_cost bigint
    check (unit_cost is null or unit_cost >= 0);

create index if not exists stock_movements_receipt_idx
  on public.stock_movements (receipt_id);

-- RLS: supplier master owner saja (kasir tidak akses sama sekali).
-- stock_receipts: owner baca; tulis hanya lewat RPC receive_stock.
alter table public.suppliers enable row level security;
alter table public.stock_receipts enable row level security;

revoke all on public.suppliers from anon;
revoke all on public.stock_receipts from anon;
grant select, insert, update, delete on public.suppliers to authenticated;
grant select, insert, update, delete on public.stock_receipts to authenticated;

drop policy if exists suppliers_owner on public.suppliers;
create policy suppliers_owner on public.suppliers
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists stock_receipts_select_owner on public.stock_receipts;
create policy stock_receipts_select_owner on public.stock_receipts
  for select to authenticated
  using (public.is_owner());

-- checkout + save_pending: definisi sama persis dengan 0005
-- (termasuk gerbang diskon reseller). Satu-satunya perubahan:
-- checkout menyalin products.cost_price ke transaction_items.cost_price
-- sebagai snapshot modal saat transaksi selesai; item pending
-- cost_price 0, snapshot final diambil saat checkout.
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
  from public.validate_items(p_items, true);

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
  from public.validate_items(p_items, true) vi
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
  from public.validate_items(p_items, false);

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
  from public.validate_items(p_items, false);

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

-- Grant sama seperti 0003.
revoke all on function public.checkout(uuid, jsonb, bigint, bigint, text, uuid)
  from public, anon;
revoke all on function public.save_pending(uuid, jsonb, bigint, uuid)
  from public, anon;
grant execute on function
  public.checkout(uuid, jsonb, bigint, bigint, text, uuid) to authenticated;
grant execute on function
  public.save_pending(uuid, jsonb, bigint, uuid) to authenticated;

-- Terima satu pengiriman supplier: banyak barang, atomik.
-- p_items: [{"product_id": uuid, "qty": int, "unit_cost": bigint}, ...]
-- Stok good bertambah, mutasi 'in' tercatat per baris dengan receipt_id
-- + unit_cost, dan products.cost_price diperbarui ke harga beli baris
-- itu bila > 0 (harga beli 0 tidak menimpa modal yang sudah diketahui).
create or replace function public.receive_stock(
  p_supplier_id uuid,
  p_date date,
  p_note text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_supplier public.suppliers%rowtype;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_date date := coalesce(p_date, v_today);
  v_receipt_id uuid;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_unit_cost bigint;
  v_total_qty integer := 0;
  v_total_cost bigint := 0;
  v_count integer := 0;
  v_created_at timestamptz;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang bisa mencatat barang masuk';
  end if;
  if v_date > v_today then
    raise exception 'Tanggal barang masuk tidak boleh di masa depan';
  end if;
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Pengiriman kosong: isi minimal satu barang';
  end if;

  select * into v_supplier
  from public.suppliers
  where id = p_supplier_id;
  if not found then
    raise exception 'Supplier tidak ditemukan';
  end if;
  if not v_supplier.is_active then
    raise exception 'Supplier % sudah nonaktif', v_supplier.name;
  end if;

  -- Kunci semua produk yang terlibat, urutan tetap anti-deadlock.
  perform 1
  from public.products p
  where p.id in (
    select (e ->> 'product_id')::uuid
    from jsonb_array_elements(p_items) e
  )
  order by p.id
  for update;

  -- Validasi semua baris dulu sebelum menulis apa pun.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'qty')::integer;
    v_unit_cost := coalesce((v_item ->> 'unit_cost')::bigint, 0);
    if v_qty is null or v_qty <= 0 then
      raise exception 'Qty barang masuk harus lebih dari 0';
    end if;
    if v_unit_cost < 0 then
      raise exception 'Harga beli tidak boleh negatif';
    end if;
    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid;
    if not found then
      raise exception 'Produk tidak ditemukan';
    end if;
    if not v_product.is_active then
      raise exception 'Produk % sudah tidak aktif', v_product.name;
    end if;
    v_total_qty := v_total_qty + v_qty;
    v_total_cost := v_total_cost + v_qty * v_unit_cost;
    v_count := v_count + 1;
  end loop;

  insert into public.stock_receipts (
    supplier_id, receipt_date, note, total_qty, total_cost, created_by
  )
  values (p_supplier_id, v_date, v_note, v_total_qty, v_total_cost, v_uid)
  returning id into v_receipt_id;

  -- Mutasi bertanggal pengiriman: hari ini memakai waktu sekarang,
  -- tanggal lampau dicatat tengah hari WIB tanggal itu.
  v_created_at := case
    when v_date = v_today then now()
    else (v_date + time '12:00') at time zone 'Asia/Jakarta'
  end;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'qty')::integer;
    v_unit_cost := coalesce((v_item ->> 'unit_cost')::bigint, 0);

    update public.products
    set stock_good = stock_good + v_qty,
        cost_price = case when v_unit_cost > 0
                          then v_unit_cost else cost_price end
    where id = (v_item ->> 'product_id')::uuid;

    insert into public.stock_movements (
      product_id, user_id, type, qty, note, receipt_id, unit_cost,
      created_at
    )
    values (
      (v_item ->> 'product_id')::uuid,
      v_uid,
      'in',
      v_qty,
      'Dari ' || v_supplier.name
        || case when v_note is not null then ' · ' || v_note else '' end,
      v_receipt_id,
      v_unit_cost,
      v_created_at
    );
  end loop;

  return jsonb_build_object(
    'receipt_id', v_receipt_id,
    'supplier_id', p_supplier_id,
    'receipt_date', v_date,
    'item_count', v_count,
    'total_qty', v_total_qty,
    'total_cost', v_total_cost
  );
end;
$$;

revoke all on function public.receive_stock(uuid, date, text, jsonb)
  from public, anon;
grant execute on function public.receive_stock(uuid, date, text, jsonb)
  to authenticated;
