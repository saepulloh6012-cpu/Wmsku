# Master item di Supabase

> **Cara cepat:** `setup.sql` menggabungkan `schema.sql` (master item) dan `sync.sql` (data bersama) dalam satu file. Tempel di SQL Editor, ganti email di baris paling bawah, Run. Dua file lama tetap ada dan tidak berubah.

Master item (kode + nama) disimpan sekali di Supabase. Aplikasi hanya **membaca**-nya untuk daftar pilihan "Barang lain". File adjustment tetap memakai **Kode Item** dari item yang dipilih.

## Pasang (sekali)

1. Buat project di https://supabase.com.
2. **SQL Editor** → New query → tempel isi `schema.sql` → Run. Ini membuat tabel `items_master` dengan akses baca saja untuk aplikasi.
3. **Table Editor** → `items_master` → Insert → **Import data from CSV**. Kolomnya `code` dan `name` (contoh: `items_master_template.csv`). Kode ditulis sebagai teks.
4. **Project Settings → API**: salin **Project URL** dan kunci **anon** (atau *publishable*).
5. Isi `supabase-config.json` di root situs (di branch `gh-pages`, tanpa build ulang):

```json
{ "url": "https://xxxx.supabase.co", "anonKey": "kunci-anon-atau-publishable", "table": "items_master" }
```

Buka tab **Data** di aplikasi: bagian "Master item (Supabase)" menampilkan jumlah item. Tombol "Muat ulang master" membaca ulang.

## Keamanan

- Kunci anon memang publik (terlihat di situs). Yang menjaga data adalah RLS: tabel hanya punya kebijakan `select`, jadi tidak ada yang bisa menulis lewat aplikasi.
- **Jangan** menaruh kunci `service_role` di `supabase-config.json` atau di repo.

## Perilaku

- Aplikasi memuat master saat dibuka dan menyimpan salinannya di perangkat, jadi daftar tetap muncul saat offline.
- Kalau Supabase belum diisi atau gagal, daftar memakai nama dari data import (seperti sebelumnya).
- Item baru: tambahkan di Table Editor (Insert row) atau import CSV berisi item baru saja. Kode yang sudah ada akan ditolak (kunci unik).

## Data bersama: Manager/SPV melihat hasil SO realtime (opsional)

Tanpa bagian ini, hasil SO hanya tersimpan di perangkat masing-masing.

1. **SQL Editor** → New query → tempel isi `sync.sql` → **ganti email di baris paling bawah** → Run.
2. **Authentication → Users → Add user**: email yang sama, kata sandi kuat, centang **Auto Confirm User**. Ini "akun tim".
3. Sebaiknya matikan pendaftaran umum: **Authentication → Sign In / Providers → Allow new users to sign up** = off.
4. Isi `supabase-config.json` (lihat langkah 5 di atas) dan tambahkan `"sync": true`:

```json
{ "url": "https://xxxx.supabase.co", "anonKey": "kunci-anon-atau-publishable", "table": "items_master", "sync": true }
```

   Isian di branch `gh-pages` tertimpa saat situs diterbitkan ulang; simpan juga di `web/public/supabase-config.json`, atau (Vercel) pakai
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SYNC=1`.
5. Urutan menyambungkan perangkat: **perangkat Admin lebih dulu** (yang berisi pengaturan dan data rak yang benar), masuk sebagai Admin,
   baru perangkat PIC, SPV, dan Manager. Setiap perangkat cukup sekali memasukkan email dan kata sandi tim.
   Selama database masih kosong, aplikasi bertanya dulu sebelum membagikan pengaturan ("Bagikan" / "Batal").
   Langkah lengkap, termasuk pindah dari file cadangan: `docs/DEPLOY_VERCEL_SUPABASE.md`.

### Yang perlu diketahui
- Saat perangkat tersambung, hasil SO yang sudah ada di perangkat itu ikut dikirim (termasuk percobaan di luar mode demo).
- Pengaturan bersama mengikuti yang tersimpan di database: pengaturan lokal perangkat lain akan diganti.
- Perubahan terlihat dalam hitungan detik selama halaman terbuka. Tanpa internet, PIC tetap bisa bekerja; data terkirim saat tersambung.
- Semua pemegang akun tim bisa membaca dan menulis seluruh data. PIN dan batas area PIC dijaga aplikasi, bukan database. Beri kata sandi
  hanya kepada tim; ganti kata sandi bila ada yang keluar. Tidak ada izin hapus lewat aplikasi.
- Mematikan: hapus `"sync": true`. Data di database tetap ada.

## Import master item dari aplikasi (Admin)

Tab **Data** → kartu **Master item** → **Unduh template** (kolom `Kode Item`, `Nama Item`), isi, lalu **Import master item** (xlsx/xls/csv).
Aplikasi menampilkan ringkasan (item baru, nama diperbarui, tanpa perubahan) dan meminta konfirmasi. Item yang tidak ada di file **tidak dihapus**.

Struktur tabel `items_master` tidak berubah. Yang perlu dipasang sekali hanya izin tulis untuk akun tim: jalankan `master_import.sql`
di SQL Editor (butuh `sync.sql`/`setup.sql` sudah dijalankan). Admin harus sudah masuk ke data bersama (akun tim). Tanpa itu, import ditolak dengan pesan jelas;
cara lama lewat Table Editor tetap bisa dipakai.

Mencari item: kotak **Cari item di master** (kode atau nama) di kartu yang sama, tersedia untuk semua peran.
