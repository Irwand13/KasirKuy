-- ELSEA POS — data awal ELSEA GROSIR. Jalankan setelah 0001-0003.
-- Aman dijalankan ulang: yang sudah ada tidak diduplikat.

insert into public.settings (key, value) values
  ('store_name', 'ELSEA GROSIR'),
  ('store_address', 'Jl Balai Desa Kepuharjo Ds. Ngijo Karangploso Malang'),
  ('store_phone', '085854634726'),
  ('receipt_footer_1', 'Terimakasih Atas Kunjungan Anda'),
  ('receipt_footer_2', 'Brg Yg Sdh Dibeli Tdk Dpt Dikembalikan'),
  -- Printer toko Epson TM-U220B: kertas 76mm, 40 kolom Font A.
  ('paper_width_mm', '76'),
  ('receipt_columns', '40')
on conflict (key) do nothing;

insert into public.categories (name) values ('LUSIA PONOROGO')
on conflict (name) do nothing;

insert into public.customers (name)
select 'UMUM'
where not exists (select 1 from public.customers where name = 'UMUM');

insert into public.customers (name)
select 'BERKAH JAYA'
where not exists (select 1 from public.customers where name = 'BERKAH JAYA');

insert into public.products
  (category_id, name, merk, price, stock_good, stock_bad)
select c.id, v.name, 'MERK', v.price, v.stock_good, 0
from public.categories c
cross join (values
  ('WAROK BIRU 5KG', 79000, 924),
  ('WAROK BIRU 25KG', 383000, 176),
  ('WAROK 3 KG', 45000, 0),
  ('WAROK HIJAU 5KG', 73500, 934),
  ('WAROK HIJAU 25KG', 363000, 64)
) as v(name, price, stock_good)
where c.name = 'LUSIA PONOROGO'
  and not exists (
    select 1 from public.products p
    where p.category_id = c.id and lower(p.name) = lower(v.name)
  );
