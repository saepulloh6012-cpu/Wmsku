# Menu DC (Daily Check)

Menu khusus untuk tim: **pilih item apa saja, hitung di semua lokasinya, bandingkan dengan stok WMS (QAD)**. Hasil yang selisih bisa jadi dasar adjustment.
Kode: `web/src/domain/dc.ts` (logika murni), `web/src/store/dc.ts` (draf, simpan, berkas), `web/src/features/Dc.tsx` (layar). Tes: `npm run test:dc`.

## Alur
1. **Syarat:** data WMS sudah di-import (menu Data). Tanpa itu, Mulai DC ditolak dengan penjelasan. Stok sistem diambil dari data rak hasil import.
2. **Mulai DC:** pilih item dari daftar (master + data WMS) atau ketik kodenya. Lokasi WMS yang menyimpan item itu langsung terisi sebagai baris hitung.
3. **Hitung:** isi jumlah di tiap lokasi. Tombol **Kosong** = tidak ada barang di lokasi itu. **Lokasi lain** = barang ditemukan di tempat yang tidak tercatat di WMS. Fisik, QAD, dan Selisih tampil langsung, sama seperti lembar kertas (Fisik = jumlah semua lokasi, QAD = total stok WMS).
4. **Simpan:** konfirmasi menampilkan Fisik, QAD, selisih. Lokasi WMS yang belum diisi dianggap **kosong (0)** dan disebut jelas; lokasi di luar data WMS ditanyakan lebih dulu. Draf bertahan walau pindah halaman atau muat ulang.
5. **Admin:** kartu *Adjustment DC* membuat berkas Excel (atau Salin) dari semua DC yang punya selisih dan belum di-upload, lalu **Tandai sudah di-upload** agar tidak terunduh dua kali. DC bisa dibatalkan (tercatat, tidak dihapus diam-diam).

## Aturan adjustment
- Per **lokasi**: Qty = fisik − stok WMS di lokasi itu (− / +), satu berkas Stock dengan template 8 kolom yang sama dengan SO rak (Keterangan = `ketS`). Lokasi tanpa selisih tidak ditulis.
- Selisih total bisa 0 tetapi lokasinya berbeda (contoh: −2 di G-09 dan +2 di G-11): tetap ada 2 baris, karena stok WMS dicatat per lokasi.
- Pengaman sama dengan berkas SO: cek versi aplikasi, pemeriksaan kontrak (Qty angka dan bukan 0, kolom tidak kosong), dan verifikasi bundar sebelum berkas diberikan.
- **WMS berubah:** bila data WMS diimpor ulang setelah DC dibuat, DC ditandai "WMS berubah" dan Admin diminta konfirmasi sebelum berkas dibuat (stok sistem acuannya bisa sudah berubah).

## Peran
- **PIC / Admin:** boleh melakukan DC; PIC hanya melihat DC miliknya. **Supervisor:** hanya melihat semua hasil DC. **Admin:** adjustment, tanda upload, membatalkan DC apa pun.

## Data
Terpisah dari SO rak: **tidak masuk KPI, Monitor, Hasil, maupun Reset SO**. Disimpan lokal (`D.dc`) dan, bila data bersama aktif, dikirim sebagai dokumen `so_dc/{id}` (tabel `so_docs` yang sama; tanpa perubahan skema). Salinan dengan `m` (waktu ubah) terbaru menang.

## Siklus bulanan dan rekap

- Siklus DC = satu bulan kalender. Tiap item cukup di-DC sekali per siklus. Layar DC menampilkan "Siklus <bulan> · N hari lagi · M item sudah di-DC".
- DC ulang pada item yang sama di bulan yang sama meminta konfirmasi, lalu MENGGANTIKAN hasil lama. Yang lama tetap tersimpan, bertanda "Digantikan DC ulang" (`sup`), dan tidak masuk rekap maupun antrean adjustment.
- Tab **Rekap bulanan**: navigasi bulan (bulan lalu dst.), jumlah item Sesuai / Lokasi beda / Selisih, total Lebih / Kurang / Bersih, tabel per PIC (Admin/Supervisor), rincian item (selisih terbesar di atas), dan **Unduh rekap Excel** (`rekap_DC_YYYY-MM.xlsx`). PIC hanya melihat rekap miliknya.
- Rekap memakai hasil terbaru tiap item pada bulan itu. Logika: `web/src/domain/dc.ts` (`recap`, `liveIn`, `stateOf`); tes: `web/tests/dc.mjs` bagian 9, `web/tests/dc.cjs`.
- Di lapangan: tombol Simpan menempel di bawah dengan ringkasan Fisik/QAD/Selisih; Enter pindah ke lokasi berikutnya.

## Akses menu DC

Menu DC hanya tampil untuk **Admin** (selalu) dan pengguna yang diberi akses. Admin mengaturnya di Pengaturan > Pengguna > ubah pengguna > "Boleh memakai menu DC (Daily Check)". Default: tidak ada akses (Person.dc). Perubahan tercatat di riwayat pengaturan. Mode demo memberi akses ke semua peran.

## Pembaruan: QAD manual, rak dipilih sendiri

- **QAD diketik manual** per DC (total stok sistem item itu). Usulan awalnya total stok WMS item tersebut, boleh diubah. Disimpan di `DcCheck.qad`.
- **Rak dipilih sendiri**: daftar rak tidak lagi terisi otomatis. Rak WMS yang menyimpan item muncul sebagai tombol usulan (ketuk untuk dihitung); rak lain bisa diketik. Rak WMS yang tidak dipilih tidak dianggap kosong.
- **Fisik** = jumlah hitungan di rak yang dipilih. **Selisih** = Fisik − QAD. Contoh: 50 rak, QAD 5.000 → fisik dijumlahkan dari rak yang dipilih lalu dibandingkan dengan 5.000.
- **Adjustment** tetap per rak yang dihitung: Qty = fisik − stok WMS rak itu. Rak tanpa selisih tidak ditulis.
- DC lama tanpa `qad` tetap terbaca (QAD = jumlah stok sistem per rak).
