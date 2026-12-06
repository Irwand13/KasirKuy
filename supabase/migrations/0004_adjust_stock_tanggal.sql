-- KasirKuy 0004: adjust_stock menerima tanggal mutasi opsional.
--
-- Halaman Barang Masuk memungkinkan mencatat kiriman dengan tanggal
-- selain hari ini (mis. surat jalan kemarin baru diinput hari ini).
-- Parameter baru p_created_at bersifat opsional: panggilan lama dengan
-- 4 argumen tetap jalan dan tanggal mutasi memakai waktu sekarang.
-- Jalankan file ini sekali di Supabase SQL Editor sesudah 0003.

drop function if exists public.adjust_stock(uuid, text, integer, text);

create or replace function public.adjust_stock(
  p_product_id uuid,
  p_type text,
  p_qty integer,
  p_note text default null,
  p_created_at timestamptz default null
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
  if p_created_at is not null and p_created_at > now() + interval '1 day' then
    raise exception 'Tanggal mutasi tidak boleh di masa depan';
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

  insert into public.stock_movements (product_id, user_id, type, qty, note, created_at)
  values (p_product_id, v_uid, p_type, p_qty, p_note, coalesce(p_created_at, now()));

  select * into v_product from public.products where id = p_product_id;

  return jsonb_build_object(
    'product_id', p_product_id,
    'stock_good', v_product.stock_good,
    'stock_bad', v_product.stock_bad
  );
end;
$$;

revoke all on function public.adjust_stock(uuid, text, integer, text, timestamptz)
  from public, anon;
grant execute on function
  public.adjust_stock(uuid, text, integer, text, timestamptz) to authenticated;
