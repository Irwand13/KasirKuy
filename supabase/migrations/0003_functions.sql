-- ELSEA POS — 0003 fungsi RPC
-- Semua security definer dengan pemeriksaan role di dalam fungsi.
-- Ini satu-satunya jalur menyelesaikan / mem-void transaksi dan
-- mengubah stok, supaya stok + nomor invoice selalu atomik.

-- Hitung & validasi item keranjang. Mengembalikan baris siap insert.
-- p_require_stock = true untuk checkout (cek stok), false untuk pending.
create or replace function public.validate_items(
  p_items jsonb,
  p_require_stock boolean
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
begin
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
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
    if p_require_stock and not v_product.is_active then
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
    -- Cek stok per produk (item produk sama bisa muncul lebih dari sekali).
    perform 1
    from (
      select (e ->> 'product_id')::uuid as pid,
             sum((e ->> 'qty')::integer) as total_qty
      from jsonb_array_elements(p_items) e
      group by 1
    ) agg
    join public.products p on p.id = agg.pid
    where agg.total_qty > p.stock_good;

    if found then
      select p.name, p.stock_good, agg.total_qty
        into v_product.name, v_product.stock_good, v_qty
      from (
        select (e ->> 'product_id')::uuid as pid,
               sum((e ->> 'qty')::integer) as total_qty
        from jsonb_array_elements(p_items) e
        group by 1
      ) agg
      join public.products p on p.id = agg.pid
      where agg.total_qty > p.stock_good
      limit 1;

      raise exception 'Stok % tidak cukup: tersedia %, diminta %',
        v_product.name, v_product.stock_good, v_qty;
    end if;
  end if;
end;
$$;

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
    price_master, price_sold, qty, discount, subtotal
  )
  select v_tx_id, product_id, product_name,
         price_master, price_sold, qty, discount, subtotal
  from public.validate_items(p_items, true);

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
    price_master, price_sold, qty, discount, subtotal
  )
  select v_tx_id, product_id, product_name,
         price_master, price_sold, qty, discount, subtotal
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

create or replace function public.void_transaction(p_transaction_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tx public.transactions%rowtype;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang bisa mem-void transaksi';
  end if;

  select * into v_tx
  from public.transactions
  where id = p_transaction_id
  for update;

  if not found then
    raise exception 'Transaksi tidak ditemukan';
  end if;
  if v_tx.status <> 'completed' then
    raise exception 'Hanya transaksi selesai yang bisa di-void';
  end if;

  update public.products p
  set stock_good = p.stock_good + agg.total_qty
  from (
    select product_id, sum(qty) as total_qty
    from public.transaction_items
    where transaction_id = p_transaction_id
    group by product_id
  ) agg
  where p.id = agg.product_id;

  insert into public.stock_movements (product_id, user_id, type, qty, note)
  select product_id, v_uid, 'void_in', sum(qty),
         'Void ' || coalesce(v_tx.invoice_no, '')
  from public.transaction_items
  where transaction_id = p_transaction_id
  group by product_id;

  update public.transactions
  set status = 'void', voided_by = v_uid, voided_at = now()
  where id = p_transaction_id;

  return jsonb_build_object(
    'transaction_id', p_transaction_id,
    'invoice_no', v_tx.invoice_no,
    'status', 'void'
  );
end;
$$;

create or replace function public.adjust_stock(
  p_product_id uuid,
  p_type text,
  p_qty integer,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_product public.products%rowtype;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang bisa mengubah stok';
  end if;
  if p_type not in ('in', 'to_bad', 'correction') then
    raise exception 'Jenis penyesuaian stok tidak valid';
  end if;
  if p_qty is null or p_qty = 0 then
    raise exception 'Qty tidak boleh 0';
  end if;
  if p_type in ('in', 'to_bad') and p_qty < 0 then
    raise exception 'Qty harus positif';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Produk tidak ditemukan';
  end if;

  if p_type = 'in' then
    update public.products
    set stock_good = stock_good + p_qty
    where id = p_product_id;
  elsif p_type = 'to_bad' then
    if v_product.stock_good < p_qty then
      raise exception 'Stok good % tidak cukup untuk dipindah', v_product.name;
    end if;
    update public.products
    set stock_good = stock_good - p_qty,
        stock_bad = stock_bad + p_qty
    where id = p_product_id;
  else
    if v_product.stock_good + p_qty < 0 then
      raise exception 'Koreksi membuat stok % negatif', v_product.name;
    end if;
    update public.products
    set stock_good = stock_good + p_qty
    where id = p_product_id;
  end if;

  insert into public.stock_movements (product_id, user_id, type, qty, note)
  values (p_product_id, v_uid, p_type, p_qty, p_note);

  select * into v_product from public.products where id = p_product_id;

  return jsonb_build_object(
    'product_id', p_product_id,
    'stock_good', v_product.stock_good,
    'stock_bad', v_product.stock_bad
  );
end;
$$;

-- validate_items internal saja; RPC publik untuk user login.
revoke all on function public.validate_items(jsonb, boolean)
  from public, anon, authenticated;
revoke all on function public.checkout(uuid, jsonb, bigint, bigint, text, uuid)
  from public, anon;
revoke all on function public.save_pending(uuid, jsonb, bigint, uuid)
  from public, anon;
revoke all on function public.void_transaction(uuid) from public, anon;
revoke all on function public.adjust_stock(uuid, text, integer, text)
  from public, anon;
grant execute on function
  public.checkout(uuid, jsonb, bigint, bigint, text, uuid) to authenticated;
grant execute on function
  public.save_pending(uuid, jsonb, bigint, uuid) to authenticated;
grant execute on function public.void_transaction(uuid) to authenticated;
grant execute on function
  public.adjust_stock(uuid, text, integer, text) to authenticated;
