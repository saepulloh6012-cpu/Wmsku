-- =====================================================================================================
-- SETUP LENGKAP DATABASE SO RAK WMS (Supabase) — satu file, jalankan sekali.
-- Supabase Dashboard -> SQL Editor -> New query -> tempel seluruh isi -> GANTI email di baris paling bawah -> Run.
-- Aman dijalankan berulang. Isi file ini = schema.sql (master item) + sync.sql (data bersama), tanpa perubahan logika.
--
-- Tabel yang dibuat:
--   public.items_master  master item (code, name); dibaca aplikasi dengan kunci anon (hanya select)
--   public.so_members    daftar email akun tim yang boleh memakai data bersama
--   public.so_docs       satu tabel dokumen (path, coll, data jsonb, updated_at) untuk koleksi aplikasi:
--                        so_cfg, so_log, so_racks, so_hist, so_akun, so_done
-- =====================================================================================================

-- ===== BAGIAN 1: MASTER ITEM =====

create table if not exists public.items_master (
  code       text primary key,            -- Kode Item (article) yang masuk ke file adjustment
  name       text not null,               -- nama barang yang tampil di daftar pilihan
  updated_at timestamptz not null default now()
);

alter table public.items_master enable row level security;

drop policy if exists "baca master item" on public.items_master;
create policy "baca master item"
  on public.items_master for select
  to anon, authenticated
  using (true);

grant select on public.items_master to anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Indeks (aman dijalankan berulang). Aplikasi mengambil master per 1.000 baris diurutkan kode (memakai indeks
-- primary key). Dua indeks di bawah disiapkan untuk pencarian sisi server dan sinkron bertahap bila tabel
-- membesar (puluhan ribu baris); tidak mengubah perilaku aplikasi saat ini.
-- ---------------------------------------------------------------------------------------------------------
create extension if not exists pg_trgm with schema extensions;
create index if not exists items_master_name_trgm on public.items_master using gin (name extensions.gin_trgm_ops);
create index if not exists items_master_code_trgm on public.items_master using gin (code extensions.gin_trgm_ops);
create index if not exists items_master_updated_at_idx on public.items_master (updated_at);


-- ===== BAGIAN 2: DATA BERSAMA =====

create table if not exists public.so_members (email text primary key);   -- akun yang boleh membaca dan menulis data
alter table public.so_members enable row level security;
revoke all on public.so_members from anon, authenticated;
grant select on public.so_members to authenticated;
drop policy if exists "lihat keanggotaan sendiri" on public.so_members;
create policy "lihat keanggotaan sendiri" on public.so_members for select to authenticated
  using (lower(email) = lower(auth.jwt() ->> 'email'));

create or replace function public.so_is_member() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.so_members m where lower(m.email) = lower(auth.jwt() ->> 'email')) $$;

create table if not exists public.so_docs (
  path       text primary key check (path ~ '^so_[a-z]+/[A-Za-z0-9_.-]{1,160}$'),
  coll       text not null generated always as (split_part(path, '/', 1)) stored,
  data       jsonb not null,
  updated_at timestamptz not null default clock_timestamp()
);
create index if not exists so_docs_updated_idx on public.so_docs (updated_at, path);

-- waktu ubah selalu dari server, bukan dari jam HP
create or replace function public.so_touch() returns trigger language plpgsql set search_path = '' as
$$ begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists so_docs_touch on public.so_docs;
create trigger so_docs_touch before insert or update on public.so_docs for each row execute function public.so_touch();

-- Hanya anggota yang masuk (login). Kunci anon saja TIDAK bisa membaca atau menulis. Tidak ada izin hapus.
alter table public.so_docs enable row level security;
revoke all on public.so_docs from anon, authenticated;
grant select, insert, update on public.so_docs to authenticated;
drop policy if exists "anggota membaca" on public.so_docs;
create policy "anggota membaca" on public.so_docs for select to authenticated using (public.so_is_member());
drop policy if exists "anggota menambah" on public.so_docs;
create policy "anggota menambah" on public.so_docs for insert to authenticated with check (public.so_is_member());
drop policy if exists "anggota mengubah" on public.so_docs;
create policy "anggota mengubah" on public.so_docs for update to authenticated using (public.so_is_member()) with check (public.so_is_member());

-- GANTI dengan email akun tim yang dibuat di Authentication -> Users
insert into public.so_members (email) values ('ganti-dengan-email-tim@contoh.com') on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Kapasitas database (untuk kartu "Kapasitas database" di Data > Backup ke Google Sheet).
-- Hanya anggota (so_members) yang boleh memanggil. Paket gratis Supabase: 500 MB.
-- ---------------------------------------------------------------------------
create or replace function public.so_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.so_is_member() then raise exception 'bukan anggota' using errcode = '42501'; end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'docs_bytes', pg_total_relation_size('public.so_docs'),
    'docs_rows', (select count(*) from public.so_docs),
    'by_coll', coalesce((select jsonb_object_agg(coll, n) from (select coll, count(*) n from public.so_docs group by coll) t), '{}'::jsonb),
    'coll_bytes', coalesce((select jsonb_object_agg(coll, b) from (select coll, sum(pg_column_size(data))::bigint b from public.so_docs group by coll) t), '{}'::jsonb)
  );
end $$;
revoke all on function public.so_usage() from public, anon;
grant execute on function public.so_usage() to authenticated;
