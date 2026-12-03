# Adjustment per tanggal (khusus Admin)

Halaman **Hasil** untuk Admin punya dua tampilan: **Per tanggal** (bawaan) dan **Gabungan** (tampilan lama, tidak berubah). PIC/Supervisor tetap melihat tampilan lama.

- Hasil rak dikelompokkan menurut tanggal kalender (zona waktu perangkat) saat rak selesai SO. Tanggal **tidak digabung**; urutan terlama di atas.
- Tiap tanggal punya paket berkas sendiri: Tahap 1 (NOL) lalu Tahap 2 (Stock). Kolom `Tanggal` di berkas = tanggal SO. Logika dan kolom berkas sama dengan `domain/adjust.ts` (`buildFrom`).
- Tabel pemeriksaan: Sistem (kiri) · Aktual (kanan) · Selisih · Adjust per item. Dicocokkan otomatis dengan isi berkas; tidak cocok = berkas dikunci. Ada juga Excel pemeriksaan.
- **Tandai sudah di-upload** mencatat entri log `a:"adj"` (ids = id hasil rak, dt = tanggal). Yang sudah ditandai tidak ikut unduhan (cegah upload ganda); bisa diunduh ulang lewat centang, atau tanda dibatalkan. Hasil SO ulang punya id baru sehingga otomatis kembali "belum".
- Tes: `npm run test:adjtgl`.
