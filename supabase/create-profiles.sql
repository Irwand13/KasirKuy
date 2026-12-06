-- Jalankan SETELAH membuat 2 user di Supabase Dashboard > Authentication
-- (owner dan kasir). Ganti email di bawah dengan email user yang dibuat.
-- Query ini mencari UUID user dari email, jadi tidak perlu copy UUID manual.

insert into public.profiles (id, name, role)
select id, 'Owner', 'owner'
from auth.users
where email = 'owner@elseagrosir.local'
on conflict (id) do update set role = 'owner', name = excluded.name;

insert into public.profiles (id, name, role)
select id, 'ADMIN', 'kasir'
from auth.users
where email = 'kasir@elseagrosir.local'
on conflict (id) do update set role = 'kasir', name = excluded.name;

-- Cek hasil: harus muncul 2 baris.
select p.name, p.role, u.email
from public.profiles p
join auth.users u on u.id = p.id;
