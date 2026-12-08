-- KasirKuy — 0010 antrean cetak jarak jauh
-- Nota dibuat dari HP (mis. dari rumah), struk dicetak di laptop toko
-- yang membuka KasirKuy dan terhubung ke printer lewat jembatan lokal.
-- Perangkat pengirim menitipkan perintah cetak ke tabel ini; laptop
-- toko mengambilnya satu per satu (claim atomik, tidak dobel cetak).

create table if not exists public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  invoice_no text,
  settings jsonb not null,
  receipt_data jsonb not null,
  status text not null default 'pending'
    check (status in ('pending', 'printing', 'printed', 'failed', 'cancelled')),
  requested_by uuid references public.profiles (id),
  claimed_by uuid references public.profiles (id),
  error text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  printed_at timestamptz
);

create index if not exists print_jobs_pending_idx
  on public.print_jobs (created_at)
  where status = 'pending';

alter table public.print_jobs enable row level security;
revoke all on public.print_jobs from anon;
grant select, insert, update on public.print_jobs to authenticated;

-- Lihat: owner semua, kasir hanya titipannya sendiri.
create policy print_jobs_select on public.print_jobs
  for select to authenticated
  using (public.is_owner() or requested_by = (select auth.uid()));

-- Titip: hanya atas nama sendiri dan harus punya role.
create policy print_jobs_insert on public.print_jobs
  for insert to authenticated
  with check (
    requested_by = (select auth.uid())
    and public.current_role() is not null
    and status = 'pending'
  );

-- Ubah langsung hanya untuk membatalkan titipan sendiri yang masih
-- antre; claim/selesai lewat RPC di bawah.
create policy print_jobs_cancel_own on public.print_jobs
  for update to authenticated
  using (requested_by = (select auth.uid()) and status = 'pending')
  with check (status = 'cancelled');

-- Ambil satu pekerjaan tertua secara atomik. Hanya owner (laptop toko
-- login owner) yang boleh mengambil, supaya HP kasir tidak ikut
-- mengklaim lalu gagal mencetak.
create or replace function public.claim_print_job()
returns public.print_jobs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  job public.print_jobs;
begin
  if not public.is_owner() then
    return null;
  end if;
  update public.print_jobs
     set status = 'printing',
         claimed_by = (select auth.uid()),
         claimed_at = now()
   where id = (
     select id from public.print_jobs
      where status = 'pending'
      order by created_at
      limit 1
      for update skip locked
   )
  returning * into job;
  return job;
end;
$$;

-- Tandai hasil cetak pekerjaan yang sedang diklaim pemanggil.
create or replace function public.finish_print_job(
  p_job_id uuid,
  p_ok boolean,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.print_jobs
     set status = case when p_ok then 'printed' else 'failed' end,
         printed_at = case when p_ok then now() else printed_at end,
         error = p_error
   where id = p_job_id
     and status = 'printing'
     and claimed_by = (select auth.uid());
end;
$$;

revoke all on function public.claim_print_job() from public, anon;
revoke all on function public.finish_print_job(uuid, boolean, text)
  from public, anon;
grant execute on function public.claim_print_job() to authenticated;
grant execute on function public.finish_print_job(uuid, boolean, text)
  to authenticated;
