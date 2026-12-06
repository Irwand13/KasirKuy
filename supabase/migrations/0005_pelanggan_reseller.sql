-- ELSEA POS — 0005 tipe pelanggan reseller
-- Pelanggan bertipe 'umum' atau 'reseller'. Diskon (per item dan
-- diskon total) hanya berlaku untuk reseller; harga nego tetap
-- boleh untuk semua. Gerbang ditegakkan di checkout + save_pending
-- supaya tidak bisa dilewati dari client mana pun.

alter table public.customers
  add column if not exists type text not null default 'umum'
  check (type in ('umum', 'reseller'));

-- Definisi sama persis dengan 0003, ditambah satu gerbang diskon.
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

-- Grant sama seperti 0003.
revoke all on function public.checkout(uuid, jsonb, bigint, bigint, text, uuid)
  from public, anon;
revoke all on function public.save_pending(uuid, jsonb, bigint, uuid)
  from public, anon;
grant execute on function
  public.checkout(uuid, jsonb, bigint, bigint, text, uuid) to authenticated;
grant execute on function
  public.save_pending(uuid, jsonb, bigint, uuid) to authenticated;
