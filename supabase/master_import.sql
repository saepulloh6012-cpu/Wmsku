-- Izin TULIS untuk import master item dari aplikasi (tab Data -> Master item -> Import master item).
-- TIDAK mengubah struktur tabel items_master (kolom code, name, updated_at tetap). Hanya menambah izin
-- insert/update untuk anggota tim (akun di so_members). Tidak ada izin hapus; kunci anon tetap hanya bisa membaca.
-- Prasyarat: sync.sql (atau setup.sql) sudah dijalankan, karena memakai tabel so_members dan fungsi so_is_member().
-- Jalankan sekali: SQL Editor -> New query -> tempel -> Run. Aman dijalankan ulang.

grant insert, update on public.items_master to authenticated;

drop policy if exists "anggota menambah master" on public.items_master;
create policy "anggota menambah master" on public.items_master for insert to authenticated
  with check (public.so_is_member());

drop policy if exists "anggota mengubah master" on public.items_master;
create policy "anggota mengubah master" on public.items_master for update to authenticated
  using (public.so_is_member()) with check (public.so_is_member());
