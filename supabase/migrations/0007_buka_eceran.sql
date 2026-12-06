-- KasirKuy 0007: buka eceran / konversi kemasan.
--
-- Produk kemasan besar (mis. Indomie Dus) bisa terhubung ke produk
-- eceran (Indomie Pcs): 1 unit kemasan besar =
-- retail_qty_per_unit unit eceran. RPC buka_eceran membuka kemasan
-- secara atomik: stok kemasan besar berkurang, stok eceran bertambah
-- sebanyak qty x faktor isi, dua mutasi tercatat, dan harga beli
-- eceran diperbarui = harga beli kemasan besar / faktor isi.
-- Stok tidak pernah minus: konversi ditolak bila stok kemasan besar
-- tidak cukup.
-- Jalankan sekali di Supabase SQL Editor sesudah 0006, SEBELUM deploy
-- versi aplikasi yang memakainya (halaman Produk/Stok Gudang membaca
-- kolom barunya).

alter table public.products
  add column if not exists retail_product_id uuid
    references public.products (id),
  add column if not exists retail_qty_per_unit integer
    check (retail_qty_per_unit > 0);

-- Hubungan eceran harus lengkap (produk + faktor isi) atau kosong
-- sama sekali, dan produk tidak boleh terhubung ke dirinya sendiri.
alter table public.products
  drop constraint if exists products_retail_link_check;
alter table public.products
  add constraint products_retail_link_check check (
    (retail_product_id is null and retail_qty_per_unit is null)
    or (retail_product_id is not null and retail_qty_per_unit is not null)
  );
alter table public.products
  drop constraint if exists products_retail_not_self_check;
alter table public.products
  add constraint products_retail_not_self_check check (
    retail_product_id is null or retail_product_id <> id
  );

-- Jenis mutasi konversi kemasan.
alter table public.stock_movements
  drop constraint if exists stock_movements_type_check;
alter table public.stock_movements
  add constraint stock_movements_type_check check (
    type in (
      'in', 'to_bad', 'correction', 'sale', 'void_in',
      'buka_eceran_keluar', 'buka_eceran_masuk'
    )
  );

create or replace function public.buka_eceran(
  p_product_id uuid,
  p_qty integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_besar public.products%rowtype;
  v_eceran public.products%rowtype;
  v_qty_eceran integer;
  v_unit_cost bigint;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang bisa membuka eceran';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'Qty buka eceran harus lebih dari 0';
  end if;

  select * into v_besar
  from public.products
  where id = p_product_id;
  if not found then
    raise exception 'Produk kemasan tidak ditemukan';
  end if;
  if not v_besar.is_active then
    raise exception 'Produk % sudah tidak aktif', v_besar.name;
  end if;
  if v_besar.retail_product_id is null
     or v_besar.retail_qty_per_unit is null then
    raise exception
      'Produk % belum terhubung ke produk eceran. Atur dulu di halaman Produk.',
      v_besar.name;
  end if;

  -- Kunci kedua produk, urutan tetap anti-deadlock, lalu baca ulang
  -- nilai terbarunya di bawah kunci.
  perform 1
  from public.products p
  where p.id in (v_besar.id, v_besar.retail_product_id)
  order by p.id
  for update;

  select * into v_besar from public.products where id = p_product_id;
  select * into v_eceran
  from public.products
  where id = v_besar.retail_product_id;
  if not found then
    raise exception 'Produk eceran tidak ditemukan';
  end if;
  if not v_eceran.is_active then
    raise exception 'Produk eceran % sudah tidak aktif', v_eceran.name;
  end if;
  if v_besar.stock_good < p_qty then
    raise exception
      'Stok % tidak cukup untuk dibuka: tersedia %, diminta %',
      v_besar.name, v_besar.stock_good, p_qty;
  end if;

  v_qty_eceran := p_qty * v_besar.retail_qty_per_unit;
  -- Harga beli eceran dari kemasan besar; 0 berarti modal besar belum
  -- diisi, jangan menimpa harga beli eceran yang sudah ada.
  v_unit_cost := case
    when v_besar.cost_price > 0
      then round(v_besar.cost_price::numeric
                 / v_besar.retail_qty_per_unit)::bigint
    else 0
  end;

  update public.products
  set stock_good = stock_good - p_qty
  where id = v_besar.id;

  update public.products
  set stock_good = stock_good + v_qty_eceran,
      cost_price = case when v_unit_cost > 0
                        then v_unit_cost else cost_price end
  where id = v_eceran.id;

  insert into public.stock_movements (
    product_id, user_id, type, qty, note, unit_cost
  )
  values (
    v_besar.id, v_uid, 'buka_eceran_keluar', -p_qty,
    format('Buka eceran: %s %s menjadi %s %s',
           p_qty, v_besar.name, v_qty_eceran, v_eceran.name),
    v_besar.cost_price
  );

  insert into public.stock_movements (
    product_id, user_id, type, qty, note, unit_cost
  )
  values (
    v_eceran.id, v_uid, 'buka_eceran_masuk', v_qty_eceran,
    format('Buka eceran: %s %s menjadi %s %s',
           p_qty, v_besar.name, v_qty_eceran, v_eceran.name),
    v_unit_cost
  );

  return jsonb_build_object(
    'product_id', v_besar.id,
    'retail_product_id', v_eceran.id,
    'qty', p_qty,
    'qty_eceran', v_qty_eceran,
    'stock_good', v_besar.stock_good - p_qty,
    'retail_stock_good', v_eceran.stock_good + v_qty_eceran,
    'retail_unit_cost', v_unit_cost
  );
end;
$$;

revoke all on function public.buka_eceran(uuid, integer)
  from public, anon;
grant execute on function public.buka_eceran(uuid, integer)
  to authenticated;
