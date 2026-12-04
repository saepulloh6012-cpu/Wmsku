# Backup ke Google Sheet & kapasitas database

Supabase paket gratis dibatasi **500 MB**. Agar aplikasi tetap stabil, Admin menyalin hasil SO dan adjustment ke Google Sheet (pengguna dan master item tidak ikut), lalu bila perlu mengosongkan hasil SO lama dengan **Backup & reset SO**.

## Pasang (sekali)
1. Buat Google Sheet kosong → **Ekstensi > Apps Script**.
2. Tempel isi `docs/backup/Code.gs` (atau tombol **Salin kode script** di Data > Backup ke Google Sheet). Ganti `TOKEN` dengan kata sandi bebas.
3. **Deploy > New deployment > Web app**: Execute as **Me**, Who has access **Anyone** → izinkan akses → salin URL `/exec`.
4. Di aplikasi (Admin): Data > Backup ke Google Sheet → tempel URL dan token yang sama → **Simpan** → **Tes koneksi**. URL dan token hanya tersimpan di perangkat Admin itu (tidak di database bersama).

## Isi Google Sheet
| Sheet | Isi |
|---|---|
| Hasil SO | satu baris per item per hasil SO (Selesai/Batal): tanggal, jam, rak, area, PIC, tipe, kode item, qty sistem, qty aktual, selisih |
| Adjustment | satu baris per adjustment: tanggal SO, rak, berkas (Tahap 1 NOL / Tahap 2 Stock), qty sistem/aktual/adjustment, status upload WMS saat backup |
| Log Upload WMS | kapan Admin menandai/membatalkan tanda "sudah di-upload" per tanggal |
| Riwayat Backup | tiap backup: waktu, oleh, jumlah baris baru, kapasitas database saat itu |

Kolom A = ID unik. Backup **tidak menimpa dan tidak menghapus**: baris yang IDnya sudah ada dilewati, jadi aman dijalankan berulang. Kode item dan rak ditulis sebagai teks (nol di depan terjaga).

## Kapasitas database
Kartu menampilkan terpakai/sisa dari 500 MB (hijau <70%, kuning ≥70%, merah ≥90%) dan rincian dokumen. Perlu fungsi `so_usage()` (ada di `supabase/setup.sql`; sudah dipasang di proyek ini). Hanya anggota tim yang bisa memanggilnya.

## Reset SO
Bila URL dan token sudah diisi, **Backup & reset SO** juga membackup ke Google Sheet dulu; jika gagal, reset dibatalkan dan data tidak dihapus.

Tes: `npm run test:gsheet`.
