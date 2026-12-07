# Adjustment per tanggal (khusus Admin)

Halaman **Hasil** untuk Admin punya dua tampilan: **Per tanggal** (bawaan) dan **Gabungan** (tampilan lama, tidak berubah). PIC/Supervisor tetap melihat tampilan lama.

- Hasil rak dikelompokkan menurut tanggal kalender (zona waktu perangkat) saat rak selesai SO. Tanggal **tidak digabung**; urutan terlama di atas.
- Tiap tanggal punya paket berkas sendiri: Tahap 1 (NOL) lalu Tahap 2 (Stock). Kolom `Tanggal` di berkas = tanggal SO. Logika dan kolom berkas sama dengan `domain/adjust.ts` (`buildFrom`).
- Tabel pemeriksaan: Sistem (kiri) · Aktual (kanan) · Selisih · Adjust per item. Dicocokkan otomatis dengan isi berkas; tidak cocok = berkas dikunci. Ada juga Excel pemeriksaan.
- **Tandai sudah di-upload** mencatat entri log `a:"adj"` (ids = id hasil rak, dt = tanggal). Yang sudah ditandai tidak ikut unduhan (cegah upload ganda); bisa diunduh ulang lewat centang, atau tanda dibatalkan. Hasil SO ulang punya id baru sehingga otomatis kembali "belum".
- Tes: `npm run test:adjtgl`.

## SO ulang (rak diulang)
Berkas adjustment (per tanggal maupun per PIC) selalu memakai **hasil terbaru** tiap rak pada siklus terpilih; hasil lama tidak ikut. Di halaman Adjustment (Admin):
- Tanggal hasil terbaru: catatan "SO ulang: N rak memakai hasil terbaru" (menyebut tanggal hasil lama dan apakah sudah di-upload) + label **Ulang** di tabel pemeriksaan. Bila hasil lama sudah di-upload, ada peringatan memastikan data WMS sudah di-import ulang sebelum SO ulang (agar selisih dihitung dari stok WMS terbaru).
- Tanggal lama: catatan "N rak diganti SO ulang di tanggal lain" dan rak itu tidak ada lagi di berkas tanggal tersebut.
Tes: `tests/adjulang.cjs`.
