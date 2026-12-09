-- KasirKuy 0011: checkout offline aplikasi desktop (tahap 2).
--
-- Aplikasi desktop boleh kasiran saat internet toko mati. Transaksi
-- tersimpan lokal dengan client_uuid buatan aplikasi, lalu dikirim
-- begitu internet balik. Kolom client_uuid unik membuat kirim ulang
-- aman: transaksi yang sama tidak tercatat dua kali dan stok hanya
-- berkurang sekali, walau jawaban server sempat tidak sampai.
-- Nomor invoice final tetap urutan server (PJF1-...), nomor
-- sementara OFL-... di nota offline hanya pegangan lokal.
-- Waktu transaksi klien dipakai sebagai waktu selesai (dibatasi
-- wajar) supaya laporan harian jatuh di hari penjualan sebenarnya.
-- Checkout web lama tanpa client_uuid tetap jalan seperti biasa.
-- Jalankan sekali di Supabase SQL Editor sesudah 0010, sebelum atau
-- sesudah aplikasi desktop dipasang sama-sama aman: aplikasi yang
-- belum bertemu migrasi ini menahan transaksi di antrean lokal.

alter table public.transactions
  add column if not exists client_uuid uuid,
  add column if not exists client_created_at timestamptz;

create unique index if not exists transactions_client_uuid_key
  on public.transactions (client_uuid)
  where client_uuid is not null;

-- Tanda tangan lama diganti yang membawa client_uuid + waktu klien,
-- keduanya opsional. Web lama memanggil dengan nama parameter yang
-- sama seperti sebelumnya, jadi tidak ada yang berubah di web.
drop function if exists
  public.checkout(uuid, jsonb, bigint, bigint, text, uuid);

create or replace function public.checkout(
  p_customer_id uuid,
  p_items jsonb,
  p_discount_total bigint,
  p_paid bigint,
  p_payment_method text,
  p_pending_id uuid default null,
  p_client_uuid uuid default null,
  p_client_created_at timestamptz default null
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
  v_selesai timestamptz;
  v_day date;
  v_no integer;
  v_invoice text;
  v_lama public.transactions%rowtype;
begin
  if v_uid is null or public.current_role() is null then
    raise exception 'Tidak terautentikasi';
  end if;

  -- Kirim ulang transaksi offline yang sudah tercatat: kembalikan
  -- transaksi yang sama, jangan kurangi stok lagi. Hanya pemilik
  -- transaksi (atau owner) yang boleh melihat hasilnya.
  if p_client_uuid is not null then
    select * into v_lama
    from public.transactions
    where client_uuid = p_client_uuid;
    if found then
      if v_lama.user_id <> v_uid and not public.is_owner() then
        raise exception 'client_uuid sudah dipakai transaksi lain';
      end if;
      if v_lama.status = 'completed' then
        return jsonb_build_object(
          'transaction_id', v_lama.id,
          'invoice_no', v_lama.invoice_no,
          'subtotal', v_lama.subtotal,
          'discount_total', v_lama.discount_total,
          'total', v_lama.total,
          'paid', v_lama.paid,
          'change_amount', v_lama.change_amount,
          'client_uuid', p_client_uuid,
          'sudah_ada', true
        );
      end if;
      raise exception 'Transaksi offline ini sudah tercatat dengan status %',
        v_lama.status;
    end if;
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

  -- Waktu selesai: waktu klien bila ada, dibatasi tidak lebih dari
  -- 30 hari ke belakang dan tidak di masa depan (jam laptop meleset
  -- tidak boleh menggagalkan sinkron).
  v_selesai := least(
    greatest(coalesce(p_client_created_at, now()), now() - interval '30 days'),
    now()
  );
  v_day := (v_selesai at time zone 'Asia/Jakarta')::date;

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
    begin
      insert into public.transactions (
        user_id, customer_id, status, client_uuid, client_created_at,
        created_at
      )
      values (
        v_uid, p_customer_id, 'pending', p_client_uuid,
        p_client_created_at, v_selesai
      )
      returning id into v_tx_id;
    exception when unique_violation then
      -- Dua kiriman bersamaan dengan client_uuid sama: yang kalah
      -- balapan mengembalikan transaksi pemenang.
      select * into v_lama
      from public.transactions
      where client_uuid = p_client_uuid;
      if v_lama.status = 'completed'
         and (v_lama.user_id = v_uid or public.is_owner()) then
        return jsonb_build_object(
          'transaction_id', v_lama.id,
          'invoice_no', v_lama.invoice_no,
          'subtotal', v_lama.subtotal,
          'discount_total', v_lama.discount_total,
          'total', v_lama.total,
          'paid', v_lama.paid,
          'change_amount', v_lama.change_amount,
          'client_uuid', p_client_uuid,
          'sudah_ada', true
        );
      end if;
      raise;
    end;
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

  -- Nomor invoice urut per hari (WIB) dari waktu selesai, aman dari
  -- race condition. Transaksi offline kemarin yang baru terkirim
  -- hari ini meneruskan urutan hari penjualannya.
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
      completed_at = v_selesai,
      client_uuid = coalesce(client_uuid, p_client_uuid),
      client_created_at = coalesce(client_created_at, p_client_created_at)
  where id = v_tx_id;

  return jsonb_build_object(
    'transaction_id', v_tx_id,
    'invoice_no', v_invoice,
    'subtotal', v_subtotal,
    'discount_total', p_discount_total,
    'total', v_total,
    'paid', p_paid,
    'change_amount', p_paid - v_total,
    'client_uuid', p_client_uuid,
    'sudah_ada', false
  );
end;
$$;

revoke all on function
  public.checkout(uuid, jsonb, bigint, bigint, text, uuid, uuid, timestamptz)
  from public, anon;
grant execute on function
  public.checkout(uuid, jsonb, bigint, bigint, text, uuid, uuid, timestamptz)
  to authenticated;
