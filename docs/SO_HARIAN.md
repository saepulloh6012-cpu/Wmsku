# SO dicicil per hari

Permintaan 1 Des 2026: tugas (mis. 36 rak) dikerjakan bertahap, ada tombol **Simpan SO hari ini**, setelah itu data WMS di-import lagi,
dan yang dibaca dari import hanya rak yang belum SO.

## Alur PIC
1. Beranda: **Tugas · Hari ini · Selesai · Sisa**, batas, dan saran rak per hari.
2. SO beberapa rak (**Mulai SO** atau pilih di tab Rak).
   Tab Rak: **Belum SO** (bawaan, hanya rak yang masih open) · **Selesai** · **Semua**.
   SO ulang: buka rak dari **Selesai**, ubah angkanya, lalu **Simpan SO ulang** (rak yang sudah disimpan: lihat Aturan).
3. **Simpan SO hari ini (N)** → konfirmasi → halaman **Hasil** menampilkan file adjustment untuk N rak itu saja. Unduh Tahap 1, lalu Tahap 2.
4. Sisa rak berstatus **Perlu import**. Import tarikan WMS terbaru di tab **Data** (oleh PIC atau Admin), lalu **Lanjut SO**.

## Aturan
- **Import hanya memperbarui rak yang belum SO pada siklus utama.** Rak yang sudah SO tidak diubah dan tidak dihapus, walau tidak ada di file.
  Berlaku untuk PIC dan Admin. Rak belum SO diperlakukan seperti sebelumnya (diganti isi file; yang tidak ada di file dihapus).
- **Simpan** mencakup semua hasil di area PIC pada siklus berjalan yang belum pernah disimpan, termasuk dari hari sebelumnya.
- Setelah disimpan, rak belum SO di area PIC tidak bisa dikerjakan sampai data area itu di-import ulang. Berlaku juga bila siklus sudah berganti.
- **Hasil** (PIC): otomatis memilih "Belum disimpan", atau simpanan terakhir. Simpanan lama dan "Semua rak siklus ini" bisa dipilih
  (dengan peringatan jangan upload ulang). Admin/Supervisor: bawaan "Semua", bisa memilih per simpanan.
  Pemilih baru tampil setelah ada simpanan; tanpa simpanan, halaman Hasil seperti sebelumnya.
- **Hitung ulang rak yang sudah disimpan:** bila filenya sudah di-upload ke WMS, ketuk **Batalkan SO rak ini**, import data terbaru, lalu SO lagi
  (stok sistem ikut terbaru). Menyimpan ulang langsung meminta konfirmasi, karena selisihnya masih dihitung dari stok lama.
- Rak yang dibatalkan atau di-SO ulang tidak ikut lagi di file simpanan lamanya.

- **Peringatan file lama:** setelah Simpan SO atau Reset SO, bila isi file import untuk suatu area SAMA PERSIS dengan import sebelumnya (kode rak, item, dan qty), aplikasi memperingatkan bahwa itu kemungkinan file lama.
  **Batal** = tetap menunggu data baru; **Tetap pakai** = lanjut (mis. stok memang tidak berubah). Sidik jari disimpan per perangkat (`so_rak_v3_sig`), di luar data utama.

## Data
Catatan simpan disimpan bersama riwayat SO (`so_log`, `a: "simpan"`, `ids` = hasil yang ikut, `upd` = versi data rak per area saat disimpan),
jadi ikut tersinkron dan masuk cadangan. Tidak ada koleksi atau tabel baru, dan format file adjustment tidak berubah.
Versi aplikasi lama mengabaikan catatan ini. "Data baru" dikenali dari versi data rak yang naik (`rackUpd`), bukan dari jam HP.

## Yang perlu diperhatikan
- Saat pertama memakai versi ini di tengah siklus, hasil yang sudah dikerjakan masih dianggap **belum disimpan**.
  Bila sebagian sudah di-upload ke WMS, jangan upload ulang barisnya.
- Aplikasi tidak bisa memastikan file yang di-import adalah tarikan terbaru. Memulihkan cadangan juga dianggap data baru.

## Tes
`npm run test:harian` (36 rak, dua hari, di ukuran HP dan desktop; butuh `build:offline` + Playwright). Ikut dalam `npm run test:ui`.

## Admin: Simpan SO hari ini
Admin yang SO rak (mode bantu) punya tombol **Simpan SO hari ini** di tab Rak. Hasil yang ia kerjakan sendiri dan belum tersimpan menjadi satu kelompok file adjustment **atas nama Admin** (terpisah dari PIC; nama berkas `adjust_*_Admin_…`). KPI dan progres tetap atas nama PIC pemilik area. Setelah disimpan, area terkait menunggu import data WMS baru (sama seperti PIC). Selama belum disimpan, rak buatan Admin tetap tampil di kelompok "belum disimpan" milik PIC area; begitu Admin menyimpan, kelompoknya pindah ke Admin. Rak yang sudah masuk simpanan tidak ikut file PIC; bila PIC menyimpan lebih dulu, rak itu ikut file PIC dan tidak muncul lagi di Admin (tidak pernah terunggah dua kali). Tes: `tests/adminsave.cjs`.

## Poka-yoke: tidak lupa Simpan SO
- Bilah pengingat di bawah judul halaman (semua tab selain Beranda/Rak, yang sudah punya tombol Simpan) selama ada rak selesai belum disimpan. Biru; menjadi kuning bila ada hasil hari sebelumnya atau tertua >= 3 jam. Tombol **Simpan SO** langsung di bilah.
- Keluar akun/Ganti pengguna dijaga: pertama ditawari Simpan SO dulu; bila batal, harus menegaskan lagi "Keluar tanpa menyimpan".
- Saat masuk dengan hasil hari sebelumnya yang belum disimpan, muncul notifikasi kuning.
- Tombol Simpan di kartu SO menjadi tombol utama (biru) saat semua rak selesai dan masih ada yang belum disimpan.
- Berlaku untuk PIC (semua rak di areanya) dan Admin (rak yang ia kerjakan). Tes: `tests/pokayoke.cjs`.
- Admin/Supervisor: kartu **Belum disimpan** di Monitor (Ringkasan) menampilkan PIC yang punya rak selesai tetapi belum Simpan SO, jumlah rak, sejak kapan, dan label "Perlu diingatkan" bila dari hari sebelumnya atau >= 3 jam.
