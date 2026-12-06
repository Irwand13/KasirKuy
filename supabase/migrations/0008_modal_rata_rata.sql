-- KasirKuy 0008: harga beli rata-rata tertimbang saat barang masuk.
--
-- Sebelumnya receive_stock menimpa products.cost_price dengan harga
-- beli baris masuk terakhir, jadi stok lama yang modalnya lebih murah
-- ikut terhitung mahal (kasus Aqua: 45 @ 45.000 + 100 @ 46.000
-- menghasilkan modal 46.000, seharusnya 45.690).
--
-- Sekarang modal baru adalah rata-rata tertimbang stok lama dan
-- barang masuk:
--   (stok_good lama x modal lama + qty masuk x modal masuk)
--   / (stok_good lama + qty masuk), dibulatkan ke rupiah terdekat.
-- Kasus tepi:
--   - stok lama 0            -> modal = modal masuk
--   - modal masuk 0          -> modal lama tidak berubah
--   - modal lama 0, stok > 0 -> modal = modal masuk (stok lama yang
--                               modalnya tidak diketahui tidak
--                               mengencerkan rata-rata)
-- Produk yang sama dalam beberapa baris satu pengiriman dihitung
-- berurutan: baris berikutnya memakai stok dan modal hasil baris
-- sebelumnya.

-- Terima satu pengiriman supplier: banyak barang, atomik.
-- p_items: [{"product_id": uuid, "qty": int, "unit_cost": bigint}, ...]
-- Stok good bertambah, mutasi 'in' tercatat per baris dengan receipt_id
-- + unit_cost, dan products.cost_price diperbarui menjadi rata-rata
-- tertimbang modal lama dan harga beli baris itu (lihat catatan di
-- atas; harga beli 0 tidak mengubah modal yang sudah diketahui).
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

    update public.products p
    set stock_good = p.stock_good + v_qty,
        cost_price = case
          when v_unit_cost <= 0 then p.cost_price
          when p.stock_good <= 0 or p.cost_price <= 0 then v_unit_cost
          else round(
            (p.stock_good::numeric * p.cost_price
             + v_qty::numeric * v_unit_cost)
            / (p.stock_good + v_qty)
          )::bigint
        end
    where p.id = (v_item ->> 'product_id')::uuid;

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
