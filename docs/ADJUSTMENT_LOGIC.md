# Logika SO Adjustment: 2 tahap

Sumber aturan: ketentuan bisnis (30 Nov 2026). Kode: `web/src/domain/adjust.ts` (`buildFrom`). Tes: `web/tests/adjust.mjs`.

## Aturan
**Tahap 1 – Kesesuaian item WMS.** Bila item WMS tidak sesuai dengan barang fisik, keluarkan **seluruh qty** item WMS yang salah itu. Bila item sudah sesuai, Tahap 1 dilewati.

**Tahap 2 – Aktual** (dikerjakan setelah Tahap 1 selesai):
- item aktual tidak sesuai → sesuaikan menjadi item yang benar;
- qty aktual berbeda → sesuaikan stok berdasarkan qty aktual;
- item dan qty sudah sesuai → tidak ada adjustment.

Hanya ada 2 tahap. Tahap 1 khusus koreksi item WMS yang salah; Tahap 2 memfinalkan kesesuaian item dan qty terhadap kondisi fisik.

## Pemetaan ke 2 berkas WMS (format kolom tidak berubah)
| Situasi pada satu baris item di rak | Tahap | Berkas | Isi (kolom Qty) | Keterangan |
|---|---|---|---|---|
| Item ada di WMS, **tidak ada fisiknya** (sys > 0, aktual 0) | 1 | `adjust_item_1_NOL` | **minus stok WMS** (5000 → −5000) | `ketN` |
| Item benar, **qty beda** | 2 | `adjust_stock` | aktual − sistem (− atau +) | `ketS` |
| Item fisik **tidak ada di WMS** (lewat "Barang lain", aktual > 0) | 2 | `adjust_stock` | **+ qty aktual** | `ketA` |
| Item dan qty sama | – | (tidak ada) | – | – |

Hanya **2 berkas**: Tahap 1 (NOL) dan Tahap 2 (satu berkas Stock − / +). Berkas `adjust_item_2_AKTUAL` yang dulu ada **sudah dihapus**; isinya masuk ke `adjust_stock`.
Rak tipe **Stock** ("Selisih saja") hanya menghasilkan `adjust_stock`; tidak berubah.
Urutan upload: file Tahap 1 sampai selesai, baru file Tahap 2. Tahap 1 kosong = dilewati.

## Format berkas Excel (template upload WMS)
Kedua berkas `.xlsx` ditulis oleh `web/src/lib/xlsxAdj.ts`, mengikuti contoh `adjust_item_*.xlsx` dari WMS:
- satu sheet **"Area Rak"**; 8 kolom: Tanggal, Site, Location, Rak, Kode Item, Keterangan, Qty, Kode Kategori;
- Tanggal = tanggal Excel (angka serial) yang tampil `dd/mm/yyyy`, mis. `30/11/2026` (permintaan 30 Nov 2026; contoh WMS memakai
  `yyyy-mm-dd`); tombol **Salin** menulis tanggal teks dengan bentuk yang sama; Site, Kode Item, Qty, Kode Kategori = angka; Kode Item berformat angka bulat;
- teks disimpan di `sharedStrings` seperti berkas dari Excel; rata tengah pada header dan kolom A–E serta H; font Calibri 11;
- tidak memerlukan SheetJS/CDN, jadi tetap bisa diunduh saat library gagal dimuat.
Tes: `npm run test:template` (butuh paket `xlsx@0.18.5` untuk membaca ulang; atur `XLSX_DIR`).

## Contoh (semuanya ada di `tests/adjust.mjs`)
1. WMS `DL 3` = 300, aktual `D4` = 400 → Tahap 1: `DL 3` dikeluarkan (Qty **−300**). Tahap 2 (berkas Stock): `D4` **+400**.
2. WMS 9.000, aktual 8.000 → Tahap 1 dilewati. Tahap 2: −1.000.
3. WMS 500, aktual 600 → Tahap 1 dilewati. Tahap 2: +100.
4. Salah item: WMS 5000 dan 2000 tidak ada fisiknya, aktual barang lain 1.750 → Tahap 1: −5000 dan −2000. Tahap 2: +1750.

## Apa yang berubah dari versi sebelumnya
Dulu, rak tipe **Item** menolkan **semua** item WMS di rak itu (termasuk yang sudah sesuai) lalu menginput ulang seluruh item aktual lewat berkas ke-3. Sekarang item yang sudah sesuai **tidak disentuh**, selisih qty dan item aktual baru digabung dalam satu berkas Stock (− / +). Efeknya: hanya 2 berkas, berkas Tahap 1 lebih kecil, tidak ada momen stok item benar jadi 0, dan hasil akhir tetap sama dengan hitungan fisik.

Catatan:
- **Qty selalu penambah/pengurang stok WMS** (delta), di kedua berkas. File Tahap 1 berisi minus stok sistem (bukan 0); item dengan stok sistem 0 tidak ditulis.
- Format kolom tidak berubah. Berkas Tahap 1 yang diunduh sebelum pembaruan ini berisi Qty 0: unduh ulang, dan jangan meng-upload keduanya.
- Jumlah rak "koreksi Stock / Item" di halaman Hasil tetap dihitung per tipe rak, bukan per berkas.
- Berkas yang diunduh sebelum pembaruan ini (logika lama, 3 berkas) dan berkas baru untuk siklus yang sama **tidak boleh sama-sama di-upload**: isinya berbeda untuk rak tipe Item.
- Pengaturan "Keterangan item aktual baru (di file Stock)" memakai kunci `ketA` yang sama seperti sebelumnya (dulu bernama "Keterangan file 2 (Aktual)"); nilai tersimpan tidak berubah.

## Pengaman versi (berkas tidak boleh dibuat dari aplikasi lama)
Kasus nyata: berkas NOL masih berisi Qty 0 padahal logika sudah diperbaiki, karena browser masih menjalankan versi lama (tab terbuka lama / cache `index.html` GitHub Pages `max-age=600`).
- Build menanam `__BUILD_ID__` dan menerbitkan `version.json` (`{"id": "..."}`, selalu diambil `no-store`).
- Aplikasi mengecek saat dibuka, saat tab aktif lagi, saat online kembali, dan tiap 10 menit. Bila id beda: pita **"Versi baru aplikasi tersedia · Muat ulang"**.
- **Unduh dan Salin berkas adjustment diblokir** sampai dimuat ulang (dialog menjelaskan alasannya). Cek gagal / offline / `version.json` tidak ada = tidak menghambat kerja lapangan.
- Deploy **wajib menyertakan `version.json`** (ikut di `dist/`). Tes: `npm run test:version`.

## Pengaman isi berkas (stabilitas)
Berkas ini langsung mengubah stok WMS, jadi dijaga berlapis. Kode: `domain/adjust.ts`, `domain/adjCheck.ts`, `lib/xlsxAdj.ts` (`verifyXlsx`), `store/files.ts` (`gerbang`).
- **Kode Item** menjadi angka hanya bila angkanya persis sama dengan teks aslinya (tanpa nol di depan, maksimal 15 digit). Selain itu ditulis sebagai **teks**:
  `001234` tetap `001234` (bukan 1234) dan kode 20 digit tidak dibulatkan. Kode biasa seperti `1001` tetap angka seperti sebelumnya.
- **Selisih** dibulatkan 6 desimal dan selisih 0 tidak ditulis (galat pecahan biner, mis. 0,3 vs 0,1+0,2, dulu bisa menghasilkan baris Qty 0).
- **Qty sistem/aktual bukan angka** (NaN, kosong, tak hingga) tidak lagi ditulis diam-diam; baris itu dilaporkan dan **berkas diblokir**.
- **Teks sel** (Location, Keterangan, Rak, Kode Item): tab dan baris baru diganti spasi (merusak hasil Salin dan sel Excel).
- **Pemeriksaan kontrak** sebelum Unduh/Salin: 8 kolom, Tanggal serial valid, Site/Location/Rak/Kode Item/Keterangan/Kategori tidak kosong, **Qty angka dan bukan 0**.
  Ada pelanggaran = berkas **tidak dibuat**; halaman Hasil menampilkan rak dan item yang bermasalah dan tombol Unduh/Salin terkunci.
- **Verifikasi bundar** sebelum Unduh: berkas yang baru dibuat dibaca ulang (struktur ZIP, CRC tiap bagian, sheet, sharedStrings) dan **setiap sel dicocokkan** dengan baris sumbernya. Tidak cocok = tidak diberikan.
- Format kolom, nama sheet, nama berkas, dan logika 2 tahap tidak berubah. Tes: `npm run test:adjguard` (logika + verifikasi, termasuk bit rusak) dan `npm run test:adjgate` (layar).

## Bukti
`tests/adjust.mjs`: contoh di atas + 6.000 rak acak (tipe Stock dan Item) dengan simulasi WMS (Tahap 1 → Tahap 2): stok akhir tiap item **selalu sama** dengan hitungan fisik; item sesuai tidak muncul di berkas mana pun; Tahap 1 berisi persis item WMS yang tidak ada fisiknya.
`tests/parity.mjs` tetap membandingkan `build()` (Stock dan NOL) dengan HTML lama untuk skenario **tanpa** rak tipe Item (logika Stock tidak berubah).

## Di panel isi rak (barang lain)
- Menambah **+ Barang lain**: barang WMS yang kotaknya belum disentuh otomatis dianggap tidak ada di rak (fisik 0), diringkas dengan stok WMS sebagai acuan minus, dan cara koreksi menjadi **Item**. Barang yang sudah diisi atau dicentang tidak diubah.
- **Masih ada** mengembalikan barang WMS (kotak kosong) dan barang itu tidak diringkas lagi. **Hapus** pada barang baru; bila tidak ada barang baru lagi, tampilan dan cara koreksi kembali seperti semula.
- Sebelum menyimpan, muncul konfirmasi daftar barang WMS yang akan dikeluarkan.
- Tombol **Semua Sesuai** tidak tampil selama ada barang baru.
- Barang sistem yang dikeluarkan masuk berkas Tahap 1 dengan Qty minus stoknya. Tes: `node tests/swap-ui.cjs`.

## Kode rak di berkas
Kolom **Rak** berisi kode rak apa adanya, mis. `B1-01-A` (WMS memakai tanda hubung). Dulu tanda hubung sebelum huruf terakhir dihapus (`B1-01A`), yang membuat WMS menolak baris tanpa pesan ("0 baris").
