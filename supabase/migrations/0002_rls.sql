-- ELSEA POS — 0002 Row Level Security
-- Prinsip: anon tidak dapat apa-apa. Kasir hanya transaksi sendiri.
-- Transaksi completed/void tidak bisa diubah lewat tabel langsung oleh
-- siapa pun; hanya lewat RPC di 0003 (security definer + cek role).

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.current_role() = 'owner', false);
$$;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.settings enable row level security;
alter table public.invoice_counters enable row level security;

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public
  to authenticated;
-- invoice_counters hanya disentuh RPC checkout.
revoke all on public.invoice_counters from authenticated;

-- profiles: lihat diri sendiri, owner lihat & kelola semua.
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_owner());
create policy profiles_write_owner on public.profiles
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- Master data: semua user ber-role boleh baca, owner yang menulis.
create policy categories_select on public.categories
  for select to authenticated
  using (public.current_role() is not null);
create policy categories_write_owner on public.categories
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

create policy products_select on public.products
  for select to authenticated
  using (public.current_role() is not null);
create policy products_write_owner on public.products
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

create policy customers_select on public.customers
  for select to authenticated
  using (public.current_role() is not null);
create policy customers_write_owner on public.customers
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

create policy settings_select on public.settings
  for select to authenticated
  using (public.current_role() is not null);
create policy settings_write_owner on public.settings
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- transactions: kasir hanya miliknya, owner semua.
-- Tulis langsung hanya untuk pending milik sendiri; completed/void
-- terkunci dari jalur tabel (with check memaksa status tetap pending).
create policy transactions_select on public.transactions
  for select to authenticated
  using (public.is_owner() or user_id = (select auth.uid()));
create policy transactions_insert_pending on public.transactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and invoice_no is null
    and public.current_role() is not null
  );
create policy transactions_update_pending on public.transactions
  for update to authenticated
  using (
    status = 'pending'
    and (public.is_owner() or user_id = (select auth.uid()))
  )
  with check (status = 'pending' and invoice_no is null);
create policy transactions_delete_pending on public.transactions
  for delete to authenticated
  using (
    status = 'pending'
    and (public.is_owner() or user_id = (select auth.uid()))
  );

create policy transaction_items_select on public.transaction_items
  for select to authenticated
  using (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_id
        and (public.is_owner() or t.user_id = (select auth.uid()))
    )
  );
create policy transaction_items_write_pending on public.transaction_items
  for all to authenticated
  using (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_id
        and t.status = 'pending'
        and (public.is_owner() or t.user_id = (select auth.uid()))
    )
  )
  with check (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_id
        and t.status = 'pending'
        and (public.is_owner() or t.user_id = (select auth.uid()))
    )
  );

-- Mutasi stok: owner baca; tulis hanya lewat RPC adjust_stock/checkout/void.
create policy stock_movements_select_owner on public.stock_movements
  for select to authenticated
  using (public.is_owner());

-- invoice_counters: sengaja tanpa policy = tertutup untuk semua jalur tabel.
