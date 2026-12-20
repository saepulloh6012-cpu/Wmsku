-- MODE TERBUKA (opsional): data SO bisa dibaca/ditulis TANPA akun, hanya dengan kunci publik (anon) di alamat aplikasi.
-- PERHATIAN KEAMANAN: siapa pun yang tahu alamat aplikasi/kunci anon dapat membaca dan menulis data SO (tidak ada hapus).
-- Pasangkan dengan env Vercel SUPABASE_OPEN=1. Jalankan setelah sync.sql. Aman dijalankan ulang.
-- Kembali aman: jalankan bagian "CABUT" di bawah dan hapus SUPABASE_OPEN.
grant select, insert, update on public.so_docs to anon;
drop policy if exists "terbuka membaca" on public.so_docs;
create policy "terbuka membaca" on public.so_docs for select to anon using (true);
drop policy if exists "terbuka menambah" on public.so_docs;
create policy "terbuka menambah" on public.so_docs for insert to anon with check (true);
drop policy if exists "terbuka mengubah" on public.so_docs;
create policy "terbuka mengubah" on public.so_docs for update to anon using (true) with check (true);

-- CABUT:
-- revoke all on public.so_docs from anon;
-- drop policy if exists "terbuka membaca" on public.so_docs;
-- drop policy if exists "terbuka menambah" on public.so_docs;
-- drop policy if exists "terbuka mengubah" on public.so_docs;
