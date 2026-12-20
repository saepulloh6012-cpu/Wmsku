# Laporan hasil per area (Dashboard)

Untuk Supervisor/Manager dan Admin. Hanya baca. Kode: `web/src/domain/kpi.ts`, `web/src/features/AreaReport.tsx`, `asOf` di `web/src/domain/derive.ts`.

## Rumus
| Indikator | Rak dihitung **sesuai** bila | Persentase |
|---|---|---|
| Kesesuaian Item | semua baris item cocok keberadaannya (item sistem ditemukan, tidak ada barang di luar sistem). Beda qty tidak dihitung | rak sesuai ÷ **total rak area** |
| Stock per Bin | semua qty fisik sama persis dengan sistem dan tidak ada barang di luar sistem | rak sesuai ÷ **total rak area** |

- **Total rak area** = yang terbesar antara *jumlah rak master* (Pengaturan → Area & Rak) dan jumlah rak di data. Bila keduanya berbeda, kartu area menampilkan peringatan.
- Setiap rak berstatus Sesuai, Tidak sesuai, atau Belum dicek. Rak yang belum dicek ikut menjadi pembagi.
- Belum ada rak dicek: tampil `–`, bukan 0%.
- Warna: hijau ≥ 98%, kuning ≥ 95%, merah di bawahnya. Selama masih ada rak belum dicek, kuning/merah hanya muncul bila target sudah tidak mungkin tercapai.
- Persen dibulatkan ke bawah satu desimal.

Contoh: area M, 10 rak sesuai item dan 13 tidak, dari 23 rak → 10 ÷ 23 = 43,4%.

## Manager/SPV melihat data realtime
Aktifkan **data bersama** (`supabase/README.md`, bagian "Data bersama"): semua perangkat membaca data yang sama dan Dashboard diperbarui otomatis
(diperiksa tiap ±4 detik selama halaman terbuka). Tanpa itu, di situs biasa data hanya ada di perangkat masing-masing.

## Laporan harian (teks)
Dashboard → kartu **Semua area** (paling atas) → **Salin teks laporan**: ringkasan siap tempel di WhatsApp (persentase semua area dan per area, rak item tidak sesuai,
maksimal 8 per area), mengikuti tanggal yang dipilih. Teks mencantumkan bila angka masih sementara, data hanya dari perangkat ini, belum terbaru, atau demo.

## Posisi per tanggal
Angka tanggal D = hasil dalam periode siklus utama yang memuat D, memakai catatan sampai akhir hari D. SO ulang atau pembatalan sesudahnya tidak mengubah angka hari D. Daftar rak dan jumlah master memakai kondisi **sekarang**.
Siklus mingguan mulai dari nol di awal periode; tombol "Lihat hasil akhir periode lalu" muncul bila periode berjalan belum ada hasil.

## Perubahan dari versi sebelumnya
- Kesesuaian Item dulu dihitung per baris item dan pembaginya hanya rak yang selesai. Angka baris item masih ada di "Lihat rak bermasalah".
- Stock per Bin dulu dibagi rak yang selesai; sekarang dibagi total rak area.

## Batasan
Di mode lokal (mis. Vercel atau GitHub Pages) data hanya ada di perangkat masing-masing, jadi Manager tidak melihat hasil dari HP PIC. Perlu penyimpanan bersama (host Claude, atau adaptor database yang belum dibuat).

## Tes
`npm test` (rumus) dan `node tests/report.cjs` (tampilan, butuh `build:offline` + Playwright).

## Admin membantu SO
Hasil SO yang dicatat Admin pada rak di area PIC dihitung ke PIC pemilik area (Target/Actual/Progres), karena KPI berbasis rak. Monitor menampilkan jumlahnya sebagai "rak dibantu Admin"; Admin sendiri bukan baris KPI. Pencatat asli tetap tersimpan di riwayat.

## Target persen diatur Admin
Target (hijau) dan batas waspada (kuning) tidak lagi tetap 98/95: Admin mengubahnya di **Pengaturan > Target** (`conf.kpi`; bawaan 98/95 bila belum diatur). Berlaku untuk Ringkasan per area, Detail per area, dan catatan laporan harian. Ringkasan per area menampilkan **nama PIC** dan kolom **Status** (terburuk dari Item dan Bin). Perubahan tercatat di riwayat pengaturan. Tes: `npm run test:target`.

## Tren per bulan dan Pareto (Dashboard)
Bagian **Tren per bulan** di Dashboard (Admin/Supervisor, hanya baca; kode `domain/trend.ts`, `features/MonthlyTrend.tsx`):
- **Akurasi per bulan:** grafik garis Kesesuaian Item dan Stock per Bin per bulan (maks. 12 bulan terakhir, mulai dari bulan hasil SO pertama) dengan garis target (dari Pengaturan > Target).
- **Perbandingan bulan ke bulan:** tabel Bulan · Rak dicek · Item · Bin, dengan selisih poin persentase terhadap bulan sebelumnya (▲ naik / ▼ turun).
- Tiap rak memakai hasil SO **terakhir di bulan itu** (SO ulang menggantikan, pembatalan berlaku). Rumus persen sama dengan Ringkasan per area: rak sesuai ÷ total rak area saat ini, jadi bulan yang baru sebagian dicek terlihat rendah; kolom "Rak dicek" menjelaskannya.
- **Pareto penyebab selisih** untuk bulan terpilih: per area (rak tidak sesuai; dasar Stock per Bin atau Kesesuaian Item) dan per item (10 teratas), terurut terbanyak dengan persen kumulatif. Batang merah = kelompok yang menyumbang ±80% selisih.
- Hasil yang dihapus Reset SO tidak ikut. Tes: `npm run test:trend`.

## Tata letak Dashboard layar lebar
Pada layar ≥1440 px Dashboard (Admin/Supervisor) memakai grid 12 kolom dan wadah halaman melebar sampai 1760 px: baris 1 Semua area | Ringkasan per area; baris 2 Detail per area | Tren per bulan (grafik + tabel); baris 3 Pareto per area | Pareto per item | Perkembangan 7 hari; baris 4 Rak pada siklus | Pengguna & area | 7 hari terakhir; baris 5 Deadline aktif | Progress per area. Di bawah 1440 px tampilan tetap bertumpuk seperti sebelumnya (HP, tablet, laptop kecil). CSS: `.dg`, `.dgc`, `.gc*` di `index.css`. Tes: `npm run test:trend` (menguji posisi kartu pada 1280/1600/390 px).

## Analisis akurasi interaktif (Dashboard)
Kartu **Analisis akurasi** (Admin/Supervisor, hanya baca; kode `domain/accuracy.ts`, `features/Accuracy.tsx`) ada di bawah Ringkasan per area. Memakai `done` dan tanggal posisi yang sama dengan kartu di atasnya, jadi **tanpa filter angkanya identik dengan "Semua area"** (diuji).

**Dua jenis filter**
| Jenis | Filter | Pengaruh |
|---|---|---|
| Cakupan | Area (boleh lebih dari satu), PIC | Mengubah persentase: rak sesuai ÷ total rak pada cakupan itu (total = master atau rak di data yang terbesar, rak belum dicek ikut jadi pembagi). PIC = pemilik area. |
| Sorot | Status (Sesuai / Tidak sesuai / Belum dicek), Penyebab, Item, Cari (kode rak, kode atau nama item) | Hanya mempersempit daftar rak dan hitungan masalah. **Persentase tidak berubah**, karena menyaring rak buruk tidak boleh membuat akurasi terlihat lebih bagus atau lebih jelek. |

Metrik: **Kesesuaian Item** atau **Stock per Bin** (rumus di atas). Mengganti metrik membuang filter Penyebab yang tidak berlaku (Qty kurang/lebih hanya memengaruhi Stock per Bin).

**Penyebab baris** (konsisten dengan `kpi.ts`): Tidak ada di rak (sistem > 0, fisik 0), Ada fisik sistem 0, Barang di luar sistem, Qty kurang, Qty lebih. Rak tidak sesuai Item bila punya penyebab 1-3; tidak sesuai Bin bila punya penyebab apa pun.

**Breakdown yang bisa diklik** (dimensi Area, PIC, Penyebab, Item): klik batang = pasang filter (klik lagi = lepas). Batang Area/PIC menampilkan akurasi di cakupan dimensi *lain* (dimensi sendiri dilewati supaya semua batang tetap terlihat) dan urut dari akurasi terendah; bila ada filter Sorot, muncul "n cocok filter". Batang Penyebab/Item menghitung rak dan baris bermasalah pada cakupan + sorotan lain.

**Drill-down:** daftar rak (bermasalah dulu) → ketuk rak untuk melihat baris item: sistem → fisik, selisih, penyebab, pencatat, waktu SO. **Unduh hasil filter** menghasilkan Excel (CSV bila SheetJS tak tersedia) satu baris per baris bermasalah.

Tes: `npm run test:acc` (`tests/accuracy.mjs`: 200 data acak membandingkan dengan `kpi.ts`; `tests/accuracy.cjs`: layar, ekspor, 320/390 px).
