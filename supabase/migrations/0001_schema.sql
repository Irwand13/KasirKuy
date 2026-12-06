-- ELSEA POS — 0001 skema dasar
-- Jalankan berurutan di Supabase SQL Editor: 0001, 0002, 0003, lalu seed.sql.
-- Uang selalu integer rupiah. Waktu timestamptz.

create extension if not exists pg_trgm;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role text not null check (role in ('owner', 'kasir')),
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories (id) on delete set null,
  name text not null,
  merk text,
  barcode text,
  price bigint not null check (price >= 0),
  stock_good integer not null default 0 check (stock_good >= 0),
  stock_bad integer not null default 0 check (stock_bad >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Satu nama produk per kategori (dasar upsert import Excel).
create unique index products_category_name_key
  on public.products (category_id, lower(name))
  where category_id is not null;

create index products_name_trgm_idx
  on public.products using gin (name gin_trgm_ops);
create index products_category_idx on public.products (category_id);
create index products_active_name_idx on public.products (is_active, name);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  address text,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  invoice_no text unique,
  user_id uuid not null references public.profiles (id),
  customer_id uuid references public.customers (id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'void')),
  subtotal bigint not null default 0 check (subtotal >= 0),
  discount_total bigint not null default 0 check (discount_total >= 0),
  total bigint not null default 0 check (total >= 0),
  paid bigint not null default 0 check (paid >= 0),
  change_amount bigint not null default 0 check (change_amount >= 0),
  payment_method text check (payment_method in ('tunai', 'transfer', 'edc')),
  voided_by uuid references public.profiles (id),
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (status <> 'completed' or invoice_no is not null),
  check (status <> 'pending' or invoice_no is null)
);

create index transactions_created_idx on public.transactions (created_at desc);
create index transactions_status_created_idx
  on public.transactions (status, created_at desc);
create index transactions_user_created_idx
  on public.transactions (user_id, created_at desc);
create index transactions_customer_idx on public.transactions (customer_id);

create table public.transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null
    references public.transactions (id) on delete cascade,
  product_id uuid not null references public.products (id),
  product_name text not null,
  price_master bigint not null check (price_master >= 0),
  price_sold bigint not null check (price_sold >= 0),
  qty integer not null check (qty > 0),
  discount bigint not null default 0 check (discount >= 0),
  subtotal bigint not null check (subtotal >= 0)
);

create index transaction_items_transaction_idx
  on public.transaction_items (transaction_id);
create index transaction_items_product_idx
  on public.transaction_items (product_id);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  user_id uuid references public.profiles (id),
  type text not null
    check (type in ('in', 'to_bad', 'correction', 'sale', 'void_in')),
  qty integer not null,
  note text,
  created_at timestamptz not null default now()
);

create index stock_movements_product_created_idx
  on public.stock_movements (product_id, created_at desc);
create index stock_movements_created_idx
  on public.stock_movements (created_at desc);

create table public.settings (
  key text primary key,
  value text not null
);

create table public.invoice_counters (
  day date primary key,
  last_no integer not null default 0 check (last_no >= 0)
);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger products_touch_updated_at
  before update on public.products
  for each row execute function public.touch_updated_at();
