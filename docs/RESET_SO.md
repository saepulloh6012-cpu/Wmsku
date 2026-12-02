# Backup Excel & Reset SO

Tab **Data** (Admin dan Supervisor):

- **Unduh Excel hasil SO** — semua hasil SO yang berlaku, dua sheet: `Hasil SO` (satu baris per item: waktu, rak, area, PIC, aksi, tipe, kode item, nama, sistem, aktual, selisih) dan `Ringkasan` (satu baris per kejadian). Tidak mengubah data.
- **Backup & reset SO** (hanya Admin) — urutannya: konfirmasi → ketik `RESET` → unduh Excel + file cadangan (.json) → kosongkan hasil SO. Bila Excel gagal dibuat (mis. library Excel tidak termuat), reset **dibatalkan** dan tidak ada yang dihapus.

## Yang direset / tidak
- Direset: semua hasil SO (rak kembali "belum SO"), di semua perangkat.
- Tidak berubah: data rak (hasil import), pengguna, PIN, area, jadwal, riwayat pengaturan (reset dicatat di sana).
- **Wajib import ulang:** data rak yang diimport sebelum reset dianggap lama. Setelah reset, SO di semua area ditahan sampai ada import baru (tarikan WMS terbaru); rak lama tetap terlihat tapi tidak bisa dikerjakan. Versi data import baru selalu dibuat melewati waktu reset, jadi jam HP yang berbeda dari jam Admin tidak mengunci PIC.

## Cara kerja
1. `conf.resetAt` (waktu reset) disimpan di `so_cfg/main`. Semua perangkat mengabaikan hasil yang lebih lama dari waktu itu, dan membuang salinan lama di HP-nya agar tidak terkirim lagi.
2. Dokumen `so_log/*` dan `so_done/*` di Supabase dikosongkan (aplikasi memang tidak punya izin hapus, jadi diisi kosong). Bila sebagian gagal, hasil lama tetap tidak tampil karena langkah 1.
3. Hasil SO yang belum terkirim dari HP lain (offline) sebelum reset ikut hilang. Pastikan semua PIC sudah mengirim (indikator "Semua data terkirim") sebelum reset.

Mengembalikan: tab **Data → Pulihkan dari file cadangan** memakai file .json hasil reset.
