# Status Pengembangan — SO Rak WMS

Diperbarui: 2026-11-28 · Branch kerja: `claude/so-rak-wms-hardening` (lokal, **belum di-push**: sesi ini hanya punya akses baca ke GitHub)

## 1. Ringkasan

- Repo `WMS-task` di GitHub hanya berisi `T.txt` kosong. Satu-satunya kode adalah `SO_Rak_WMS.html` (dilampirkan pemilik), diambil apa adanya sebagai baseline (commit `1b3eddc`).
- Aplikasi: stock opname (SO) per rak untuk gudang. PIC menghitung rak, aplikasi menghasilkan 2 file Excel adjustment untuk di-upload ke WMS.
- Pendekatan: audit baca-kode → tes karakterisasi (mengunci perilaku existing) → tes bug yang gagal di kode asli → perbaikan minimal → commit per task.
- Hasil: 37 tes unit + 1 smoke test di Chrome lulus. Bug B1–B7 terbukti di kode asli lalu diperbaiki; sisanya ada di backlog.
- Tidak ada fitur yang dihapus. Format file adjustment, struktur data lokal (`so_rak_v3`) dan dokumen remote tidak diubah.

## 2. Menjalankan tes

```
node tests/run.js              # semua tes (Node ≥ 18, tanpa npm install)
node tests/run.js t4           # hanya file yang namanya memuat "t4"
```

`tests/harness.js` menjalankan `<script>` inline aplikasi di `vm` Node dengan DOM tiruan. **Tidak** menguji tampilan visual dan **tidak** menguji API host (`window.claude`: `db`, `user`, `downloads`) — lihat bagian 9.

## 3. Arsitektur singkat

- `SO_Rak_WMS.html`: satu halaman, JS vanilla inline (±740 baris, tanpa build), CSS inline berbasis CSS variables (terang/gelap otomatis). Satu dependensi eksternal: SheetJS 0.18.5 dari cdnjs.
- Host: berjalan sebagai artifact Claude. Memakai `window.claude.use("db" | "user" | "downloads")`. Tanpa host → **mode lokal** (hanya `localStorage`, kunci `so_rak_v3`).
- State: `D` (persisten lokal), `R` (koneksi/remote), `S` (UI). Konfigurasi = `conf()` = `D.conf` (`people`, `areas`, `racks` override, `sched`, `primary`, `strict`, `adj`, `rev`).
- Koleksi remote: `so_cfg/main`, `so_log/{tgl}_{pic}_{device}_{i}` (array `entries`), `so_racks/{area}_{i}`, `so_hist`, `so_akun/{uid}`, `so_done` (legacy, hanya baca).
- Siklus & status: `period(s,now)` → rentang & batas; `doneIn(start,end)` → rak selesai (entri `a:"batal"` membatalkan sejak awal siklusnya); `evalPeriod` → status per PIC (`ns|ip|ok|od|none|soon`).
- Hasil: `build()` → 2 daftar baris (Item-NOL = Tahap 1; Stock − / + = Tahap 2, termasuk item aktual baru), kolom `HEAD`, kode rak `A1-03-A` → `A1-03A`, tanggal berupa serial Excel.
- Peran: `admin | supervisor | pic` (`identity()`); mode `strict` mewajibkan akun tertaut.

## 4. Aturan bisnis yang tidak boleh berubah (dikunci `tests/characterization.test.js`)

1. Logika adjustment **2 tahap** (lihat docs/ADJUSTMENT_LOGIC.md). Stock: baris selisih (aktual − sistem). Rak Item: file 1 (Tahap 1) hanya item WMS yang tidak ada fisiknya, dengan qty **minus sebesar stok sistem** (stok 5000 → −5000); item aktual yang tidak ada di WMS masuk berkas Stock sebagai + qty aktual (tanpa berkas ke-3); item sesuai tidak disentuh, qty beda masuk berkas Stock yang sama. Berlaku di aplikasi `web/`; HTML lama masih memakai aturan 3 berkas.
2. Barang di luar sistem (`x:1`) memaksa tipe **Item**.
3. Pembatalan SO mencatat entri `batal` (riwayat tidak dihapus); entri `ok` sesudahnya berlaku lagi.
4. Target = persen rak (dibulatkan ke atas) atau jumlah rak, dibatasi jumlah rak PIC; status mengikuti siklus utama.
5. PIC hanya bisa mengerjakan rak di area yang ditugaskan.

## 5. Backlog

Prioritas: P1 = memengaruhi data/penggunaan nyata · P2 = robustness/keamanan ringan · P3 = perbaikan lanjutan.

| ID | Pri | Temuan | Status |
|----|-----|--------|--------|
| B1 | P1 | Unduhan file hanya jalan lewat `R.dl` (host Claude). Di luar host, semua tombol unduh (adjustment, riwayat, cadangan) tidak menghasilkan file. | Selesai (T3, `b3b8ea2`) |
| B2 | P1 | Jika CDN SheetJS gagal dimuat (mis. Wi-Fi gudang), error generik "Terjadi kesalahan" / "File tidak bisa dibaca". | Selesai (T3, `b3b8ea2`) |
| B3 | P1 | Parsing Onhand teks: `"12,5"` → 125 (koma dibuang), `"1.234"` → 1,234. Merusak qty sistem. | Selesai (T4, `3f08ff1`) |
| B4 | P1 | `txt()` memecah field CSV berkutip yang memuat pemisah (nama item berkoma) → kolom bergeser. | Selesai (T4, `3f08ff1`) |
| B5 | P2 | `restore()`: `racks:null` menyebabkan error tak tertangani; entri tanpa field `a` dianggap pembatalan; rak tanpa `items` masuk dan merusak daftar rak. | Selesai (T5, `fb6f557`) |
| B6 | P2 | Persen progres Monitor bisa turun 1 angka (`Math.floor(A/T*100)`, mis. 29/100 → 28%). | Selesai (T5, `fb6f557`) |
| B7 | P2 | `normalize()`: role/freq bernama properti Object (`constructor`) lolos validasi; field tak dikenal ikut tersalin ke jadwal; `adj` tidak disanitasi. | Selesai (T5, `fb6f557`) |
| B8 | P1 | **PIN bukan kontrol keamanan**: SHA-256 tanpa salt untuk 4–8 digit (brute-force instan) dan hash tersimpan di dokumen konfigurasi yang bisa dibaca semua pengguna. Otorisasi sebenarnya hanya aturan DB host (pemilik/Editor); cek peran di klien. | Terdokumentasi — butuh keputusan arsitektur (bagian 8) |
| B9 | P2 | SheetJS 0.18.5 dari cdnjs tanpa SRI. Versi ini setahu saya terkena advisori publik (CVE-2023-30533 prototype pollution, CVE-2024-22363 ReDoS) — **belum diverifikasi**, jaringan sesi dibatasi. Aplikasi membaca file xlsx dari pengguna. | Todo (bagian 8) |
| B10 | P2 | `commit()` konfigurasi: baca-ubah-tulis tanpa cek `rev` → dua Admin bersamaan bisa saling menimpa (last-write-wins). | Todo |
| B11 | P2 | Jalur sinkronisasi remote (`flush`, `onRacks`, `commit` dengan db) belum teruji otomatis. | Todo |
| B12 | P3 | `<title>/<meta>/<style>/<script>` berada di dalam `<body>` (bawaan pembungkus artifact). Berfungsi di semua browser; sengaja **tidak diubah** agar tidak bentrok dengan publikasi ulang sebagai artifact. | Won't fix sekarang |
| B13 | P3 | Tidak ada CSP, CI, tes browser (e2e); semua kode satu file. | Todo |
| B14 | P3 | Performa: `doneIn` dipanggil per PIC per render + render ulang tiap 60 dtk. Aman di skala sekarang (±700 rak). | Pantau |
| B15 | P3 | UI diperiksa di Chrome 390×844 (login, hitung rak, hasil): bersih dan terbaca. Saran kecil: pemisah ribuan pada qty sistem (1.234) agar mudah dibaca. | Todo (opsional) |

Catatan hipotesis yang **tidak terbukti**: kunci `__proto__` di `racks` pada `normalize()` tidak berdampak praktis pada pencarian rak (tes lulus di kode asli). Tetap dibuang sebagai hygiene, bukan bug.

## 6. Log pekerjaan

| Task | Commit | File diubah |
|------|--------|-------------|
| T0 baseline | `1b3eddc`, `e5d25b1` | `SO_Rak_WMS.html` (tanpa perubahan), `tests/harness.js`, `tests/run.js`, `tests/characterization.test.js` |
| Audit | `d4aa552` | `docs/DEVELOPMENT_STATUS.md` |
| T3 unduhan | `b3b8ea2` | `SO_Rak_WMS.html` (`saveFile`, `browserSave`, `needXlsx`, `fileIn`, handler klik), `tests/t3_download.test.js` |
| T4 import | `3f08ff1` | `SO_Rak_WMS.html` (`txt`, `qtyNum`, `proc`), `tests/t4_import.test.js` |
| T5 robustness | `fb6f557` | `SO_Rak_WMS.html` (`restore`, `monitor`, `normalize`), `tests/t5_misc.test.js` |
| T6 e2e + dokumen | commit ini | `tests/e2e/smoke.js`, `.gitignore`, dokumen ini |

## 7. Bug terverifikasi (sebelum = kode asli, terbukti oleh tes)

| ID | Sebelum | Sesudah |
|----|---------|---------|
| B1 | `saveFile` tanpa `R.dl`: 0 file, toast "Unduh tidak tersedia" | file terunduh via Blob (juga dicek di Chrome) |
| B2 | toast "Terjadi kesalahan. Coba lagi." / "File tidak bisa dibaca." | "Library Excel belum termuat. Periksa koneksi internet…" |
| B3 | Onhand `"12,5"` → 125; `"1.234"` → 1,234 | 12,5 dan 1234 |
| B4 | `"Pipa PVC, 3 inch"` memecah baris menjadi 6 kolom (harusnya 5) | 5 kolom, nama utuh |
| B5 | `racks:null` → TypeError tak tertangani; rak `null` → TypeError; entri tanpa `a` ikut masuk riwayat | ditolak dengan pesan "File cadangan tidak valid" / difilter |
| B6 | 29 dari 100 rak tampil 28% | 29% (57 dan 58 dari 100 juga rawan; kini ikut dites) |
| B7 | role/freq `"constructor"` lolos; field `evil` tersalin ke jadwal; prototipe jadwal berubah | role → `pic`, freq dibuang, hanya field dikenal |

## 8. Pekerjaan tersisa & instruksi teknis

**Cara melanjutkan tanpa mengulang:** (1) terapkan patch di `patches/` (`git am patches/*.patch`) atau pakai file di repo ini; (2) `node tests/run.js` harus menampilkan 37 lulus; (3) ambil item Todo berikutnya: tulis tes yang gagal → perbaiki → tes lulus → satu commit → perbarui dokumen ini.

- **B8 PIN/otorisasi (butuh keputusan pemilik).** Pilihan: (a) tetap di host Claude, andalkan aturan DB host, dan ganti istilah "PIN" di UI menjadi pengunci nama (bukan keamanan); (b) keamanan sungguhan → backend dengan autentikasi dan otorisasi di server. Langkah (b): pindahkan verifikasi `doLogin`/`hashPin` ke server, hapus field `pin` dari `so_cfg/main`, validasi peran di server untuk `commit`, `flush`, `uploadArea`.
- **B9 SheetJS.** Ganti `<script src>` (baris 5) ke versi ≥ 0.20.2 yang di-pin, dengan `integrity` + `crossorigin="anonymous"` (hash dihitung dari file hasil unduhan; butuh jaringan), atau simpan lokal di repo. Verifikasi advisori dulu. Buat fixture `.xlsx` asli untuk tes `fileIn`; harness sekarang tidak menguji isi xlsx.
- **B10 konkurensi konfigurasi.** Di `commit()`, setelah `R.db.doc("so_cfg/main").get()`, tolak jika `base.rev` ≠ rev yang dilihat Admin saat membuka form (atau pakai transaksi bila API host punya). Tes: dua `commit` bersamaan.
- **B11 sinkronisasi.** Buat mock `window.claude.use("db"|"user")` di `tests/harness.js` (doc/collection/onSnapshot) lalu uji `flush`, `onRacks`, `uploadArea`, `commit`. Risiko utama: penyatuan entri per hari-per-PIC dan rekonstruksi rak per `upd`.
- **B13.** CI (`node tests/run.js` di GitHub Actions), CSP (inline script saat ini → butuh `unsafe-inline` atau pecah ke file JS), modularisasi bertahap ke `src/`.

## 9. Keterbatasan verifikasi

- API host `window.claude` (db/user/downloads) tidak tersedia di sandbox: sinkronisasi remote, penautan akun, dan unduhan lewat host **tidak teruji**.
- Smoke e2e dijalankan sekali di Chrome headless Linux (390×844). CDN SheetJS di-stub: alur dan mekanisme unduh teruji, isi file xlsx **tidak**. Belum dicoba di iOS Safari / Android WebView (unduhan lewat anchor `download` di iOS lama tidak dijamin).
- Repo GitHub tidak bisa di-push dari sesi ini (akses baca saja). Hasil diserahkan sebagai file dan patch.

## Pengaman versi
Build menerbitkan `version.json`; aplikasi yang tertinggal menampilkan pita "Versi baru" dan memblokir unduh/salin berkas adjustment (docs/ADJUSTMENT_LOGIC.md). Deploy gh-pages wajib menyertakan `version.json`.

## Performa (lihat docs/PERFORMANCE.md)
Cache turunan, save digabung, daftar virtual, debounce, code splitting, SheetJS lazy, retry/offline, ErrorBoundary, Service Worker. Tes: `npm run test:ui`, `npm run test:perf`, `npm run bench`.

## Deploy Vercel + Supabase
Lihat docs/DEPLOY_VERCEL_SUPABASE.md. Koneksi dibuat dari env saat build (`web/scripts/gen-config.mjs`); data SO lokal per perangkat kecuali data bersama diaktifkan (`SUPABASE_SYNC=1` + `supabase/sync.sql`).

## Ketukan di HP (aturan UI)
Semua yang bisa diketuk di HP minimal 44 px (tombol utama 52; chip, filter, dan segmen 44), dan label tombol aksi satu baris (baris daftar rak/item/pengguna boleh dua baris). Dijaga oleh `npm run test:tap` (`tests/tap-audit.cjs --strict`: memindai semua halaman, sheet, dialog, dan drawer untuk PIC/Supervisor/Admin di 390x844 dan 360x640). Halaman Data PIC dibuat ringkas (tempel dari Excel serta Cadangan & pemeliharaan dilipat); Admin/Supervisor tetap lengkap.

## Tablet (QA 2 Des 2026)
- **Diperbaiki:** di tablet sentuh (≥640 px, pointer kasar) kolom jumlah di panel isi rak menyusut ke ±26 px (lebar isi 0), jadi angka yang diketik tidak terlihat. Kini lebar tetap 128 px di ≥640 px (sentuh maupun mouse; muat stok desimal 9 karakter seperti 99999.999), HP tetap mengisi sisa baris. Tes: `npm run test:tablet` (ikut `test:ui`; 768×1024, 1024×768, 820×1180, 1180×820, HP, desktop).
- **Diperbaiki juga:** (1) tombol di halaman Data tak lagi pecah 2 baris di tablet datar: pasangan tombol memakai container query (`@md:`), dua kolom hanya bila wadah ≥448 px; (2) notifikasi di layar ≥640 px turun ke bawah header (top 108 px) agar tak menutup judul halaman, nama pengguna, dan judul panel rak; (3) kartu login di tablet 460 px dan turun ke 14vh. Semuanya dijaga `tests/tablet.cjs` (memakai demo Admin).
- **Catatan:** `test:tap` masih memindai ukuran HP saja; tes tablet memeriksa label tombol halaman Data secara khusus.

## Satuan
- Satuan stok di seluruh tampilan, notifikasi, riwayat, dan header Excel riwayat ("Selisih Btg") kini **Btg** (dulu pcs). Berkas adjustment WMS tidak berubah (Qty angka murni, tanpa satuan). Nama barang demo "Obeng Set 6 pcs" sengaja tidak diubah.

## Admin membantu SO semua rak (3 Des 2026)
- **Aturan:** Admin boleh SO rak di semua area (tab **Rak** baru untuk Admin, `canWork`), tetapi progres, KPI, status, dan Simpan SO hari ini tetap milik **PIC pemilik area** karena KPI dihitung per rak/area, bukan per pencatat. `Entry.pic` tetap mencatat Admin sebagai pencatat asli (jejak audit jujur, shard log terpisah sehingga tidak bentrok dengan log PIC).
- **Anti-bentrok:** Admin yang menyimpan rak yang sudah di-SO orang lain diminta konfirmasi ("Ganti hasil"); batal tidak mengubah apa pun. Hal serupa untuk batalkan hasil. "Mulai SO" Admin dibatasi pada area yang dipilih. Admin tidak punya tombol Simpan SO hari ini; hasil bantuannya ikut batch PIC saat PIC menyimpan.
- **Tampilan:** tag "Dibantu Admin" dan nama PIC pemilik pada baris rak; Monitor menulis "N rak dibantu Admin" dan tidak lagi menghitung Admin sebagai "PIC lain" (`Eval.bantu`). Area tanpa PIC tidak punya pemilik KPI (notifikasi menyebutnya).
- **Tes:** `tests/adminso.cjs` (HP, tablet, desktop; terbukti gagal di kode lama). `tests/parity.mjs` menormalkan `other + bantu` agar tetap sebanding dengan HTML asli. `EXPECT.Admin` di `tests/nav.cjs` kini memuat Rak.

## Link masuk langsung (3 Des 2026)
- Admin membuat link di **Pengaturan > Akses > Link masuk langsung** (isi email + sandi tim, tombol Buat link, Salin). Bentuk: `https://<situs>/#tim=<base64url>`. Hash tidak pernah dikirim ke server; aplikasi memakainya sekali saat start, menyambungkan perangkat ke data bersama, lalu menghapusnya dari bilah alamat. Form "Sambungkan ke data bersama" tidak muncul. Pengguna tetap memilih nama dan PIN.
- Link salah / sandi sudah diganti: form akun tim biasa muncul dengan pesan galat. Akun tim tidak disimpan di aplikasi (hanya di link yang dibuat Admin).
- Risiko: pemegang link bisa membuka data tim. Bagikan lewat chat pribadi; bila bocor, ganti sandi tim di Supabase. Hanya relevan bila `"sync": true`.
- Tes: blok "link masuk langsung" di `tests/cloud.cjs` (link benar, sandi salah, hash terhapus).

## Hasil / Adjustment per PIC untuk Admin dan Supervisor (3 Des 2026)
- **Tampilan:** halaman Hasil dikelompokkan per PIC (urut nama; nama PIC + kode area). Tiap kartu PIC berisi baris **Belum disimpan** (rak selesai yang belum masuk Simpan SO hari ini, menurut PIC pemilik area, sama dengan KPI) dan baris **Disimpan <hari, tanggal lengkap, jam>** per simpanan. Tiap baris menampilkan jumlah rak, Stock/Item, total selisih Btg, dan "N dibantu Admin". Kartu "Gabungan semua PIC" tersedia bila perlu satu berkas penuh (dengan peringatan jangan upload ulang).
- **Logika presisi:** tidak ada pilihan otomatis "Semua" lagi untuk Admin/Supervisor. Berkas baru muncul setelah satu kelompok dibuka (satu kelompok terbuka sekali waktu; ketuk lagi untuk menutup), dan Unduh/Salin berisi persis rak kelompok itu. Cakupan baru `new:<id PIC>` di `scope()`. Nama berkas memuat nama PIC pemilik kelompok (`adjust_stock_Andi_2026-12-03_0815.xlsx`), bukan lagi "semua". Tampilan PIC tidak berubah.
- **Tes:** `tests/adminhasil.cjs` (HP, tablet, desktop: pengelompokan, tanggal, isi berkas per kelompok, filter PIC). Tes lama (harian, adjust-ui, adjgate, notif, template, cloud, parity) disesuaikan: Admin membuka kelompok dulu.
- **Digabung dengan "Adjustment per tanggal" (sesi lain):** Admin kini punya dua tampilan di Hasil lewat pemilih **Per PIC** (bawaan, tampilan baru ini) dan **Per tanggal** (fitur per-tanggal dengan tanda sudah di-upload). Supervisor memakai Per PIC. Tampilan "Gabungan" lama digantikan kartu "Gabungan semua PIC" di dalam Per PIC.

## Audit UI/UX kesiapan produksi (3 Des 2026)
- Dicek: 3 peran (Admin, Supervisor, PIC) × semua halaman × HP 390 px dan tablet 820 px: tanpa geser horizontal, tanpa kontras di bawah WCAG AA, semua kolom isian berlabel, area sentuh ≥44 px (`tap-audit --strict`: 870 elemen, 0 pelanggaran), beban 5.000 rak (DOM 16 baris, daftar 84 ms), offline, dan halaman error (`tests/perf.cjs` lulus).
- Perbaikan: kartu Hasil per PIC memakai "N baris adjust" / "Tanpa adjust" (sebelumnya "N baris" ambigu) dan baris "Belum disimpan" menjelaskan bahwa rak menunggu PIC menekan Simpan SO hari ini.

## Tombol bergaya SaaS enterprise (4 Des 2026)
- `.btn` (semua tombol aksi): gradasi halus + sorot tipis di tepi atas, bayangan berwarna aksen saat hover (`--glow`), efek tekan (mengecil 2,5%), cincin fokus lembut (bukan garis kasar), keadaan sibuk (kursor progress) dan nonaktif lebih jelas, transisi 120-200 ms. Varian baru `.btn.g` (ghost). Ukuran tidak berubah (tap-audit 892 elemen, 0 pelanggaran).
- Chip, segmented control, dan menu bawah/samping: transisi warna/bayangan halus, umpan balik saat ditekan, ikon menu aktif sedikit membesar. `touch-action: manipulation` menghilangkan jeda ketuk dua kali di layar sentuh. `prefers-reduced-motion` tetap dihormati.

## Logo perusahaan (4 Des 2026)
- Logo kubus B-D-C (biru #1d62fd) menggantikan logo buatan: komponen `Logo` (login, menu samping, drawer; PNG 128 px tertanam sebagai data URI sehingga build biasa dan offline sama), favicon, `apple-touch-icon`, `icon-192/512`, dan `icon-maskable-512` (tanda di zona aman 66%). Noise JPEG pada gambar sumber dibersihkan; `theme-color` dan manifest memakai biru logo.
- Warna aksi UI (`--pri`) tidak diubah. Bila logo resmi tersedia dalam SVG/PNG transparan, ganti `LOGO` di `src/components/icons.tsx` dan berkas di `web/public/` untuk hasil terbaik.

## Poles UX tahap 2 (4 Des 2026)
- Transisi halaman: tiap pindah tab, wadah halaman masuk dengan fade + geser 6 px (200 ms; dimatikan oleh "kurangi gerakan").
- Pintasan desktop: tekan `/` untuk langsung ke kolom cari (tidak aktif saat mengetik atau ada dialog/sheet).
- Kolom jumlah di panel isi rak memilih seluruh isi saat difokus, jadi mengetik langsung mengganti angka lama.
- Getar singkat di perangkat sentuh: berhasil = ringan (12 ms), gagal = dua denyut. Peringatan deadline tetap getar sendiri.
- Tes: `tests/polish.cjs` (masuk `test:ui`).

## Rekonsiliasi SPM: WMS vs QAD (19 Des 2026)
- **Menu baru "Rekonsiliasi"** (tab `rec`): Admin dan Supervisor. Admin mengimpor; Supervisor hanya memantau (tanpa kartu import). PIC tidak punya menu ini. Berasal dari Excel "Pelajari" (lembar Import - QAD, Import-WMS, Summary, contoh data SPM sesuai).
- **Aturan hitung** (`web/src/domain/recon.ts`, dites `tests/recon.mjs`): WMS = jumlah `Qty Muat` per `No SPM`; QAD = jumlah `Quantity Shipped` per `Comment Data[01]` (= No SPM). SPM **sesuai** bila kedua jumlah sama persis; SPM yang hanya ada di satu sisi = tidak sesuai. KPI = SPM sesuai ÷ total SPM (target mengikuti Pengaturan > Target). Persentase qty = Qty QAD ÷ Qty WMS (kolom "Persentase" di Excel). Tanggal SPM = `Tgl Muat` WMS, bila tidak ada `Ship Date` QAD.
- **Import**: dua file (.xlsx/.xls/.csv/.txt); satu workbook yang memuat kedua lembar juga boleh (setiap lembar dicoba sampai kolom wajibnya cocok). Kolom dicari lewat nama di 30 baris pertama. Baris tanpa nomor SPM (baris total) dilewati; **baris QAD yang punya item tetapi tanpa SPM dilaporkan** (di contoh: 2 baris, 2.875 Btg) karena tidak ikut dicocokkan.
- **Penyimpanan**: `LocalData.recon` + `R.recon`, satu dokumen per tanggal (`so_recon/{YYYY-MM-DD}`), `m` terbaru menang, impor ulang tanggal yang sama meminta konfirmasi lalu menggantikan. Memakai tabel `so_docs` yang ada: **tidak perlu migrasi SQL** (RLS anggota tetap berlaku). Belum masuk Cadangan/Pulihkan (data bisa diimpor ulang dari file sumbernya).
- **Tampilan Supervisor**: ringkasan harian (SPM, tidak sesuai, % sesuai, Qty WMS/QAD, QAD÷WMS), rincian SPM (default hanya yang tidak sesuai, urut selisih terbesar), cari SPM/pelanggan, unduh Excel per tanggal.
- **Catatan data contoh**: lembar Summary di Excel mengisi "Total SPM 30 / Tidak sesuai 11" secara manual. Dari data mentahnya hasilnya **31 SPM, 6 tidak sesuai (80,6%)**, sama dengan sel KPI di lembar contoh; aplikasi memakai angka hasil hitung.
- **Tes**: `tests/recon.mjs` (unit; hasil acuan Excel), `tests/recon.cjs` (UI Admin/Supervisor/PIC; HP, tablet, desktop), blok baru di `tests/cloud.cjs` (Admin → data bersama → Manager). Data contoh: `tests/recon-sample.json`. Jalankan: `npm run test:recon`.

## Login data bersama: "Ingat di perangkat ini" (19 Des 2026)
- Form "Sambungkan ke data bersama" punya kotak **Ingat di perangkat ini** (bawaan aktif). Akun tim disimpan di perangkat (`so_sync_cred_v1`, hanya disandikan base64, bukan dienkripsi) dan dipakai untuk **masuk ulang otomatis** bila sesi hilang (data browser dibersihkan, refresh token dicabut server). Link masuk (`#tim=`) juga mengingat akun.
- Bila sandi sudah diganti di Supabase, ingatan dihapus dan form login muncul lagi. Gangguan jaringan tidak menghapus ingatan (dicoba lagi tiap 30 detik). "Putuskan" menghapus ingatan. Jangan dipakai di perangkat bersama (matikan kotaknya).
- Aplikasi juga meminta `navigator.storage.persist()` supaya browser tidak menghapus sesi secara otomatis.
- Tes: blok baru di `tests/cloud.cjs` (masuk ulang otomatis, sandi lama dihapus, bawaan aktif).
- **Masuk otomatis tanpa form (opsional)**: isi env `SUPABASE_AUTO_EMAIL` + `SUPABASE_AUTO_PASSWORD` di Vercel (atau `auto: {e, p}` di `supabase-config.json`). Perangkat tersambung sendiri saat dibuka dan masuk ulang bila penyimpanan browser dibersihkan; pengguna tinggal memilih nama + PIN. Bila akun salah, form login biasa muncul. **Nilai ini terkirim ke browser** (terbaca siapa pun yang membuka alamat aplikasi): pakai akun khusus yang hanya ada di `so_members`, aktifkan Vercel Deployment Protection bila perlu, ganti sandinya di Supabase bila bocor. RLS `so_is_member()` tetap berlaku.

## Mode terbuka (tanpa akun tim)
- Default AKTIF (config bawaan `open:true`; gen-config menambah `open:true` kecuali `SUPABASE_OPEN=0`). Semula `SUPABASE_OPEN=1` (env build) → `supabase-config.json` berisi `open:true`. Klien memakai sesi tiruan, tidak menampilkan login tim, dan hanya mengirim header `apikey` (tanpa `Authorization`). Login tetap nama + PIN di aplikasi.
- Database: `supabase/open.sql` memberi `anon` select/insert/update pada `so_docs` (tanpa hapus). Sudah dijalankan di proyek `wmsku-so-rak`.
- RISIKO: siapa pun yang tahu alamat aplikasi/kunci publik dapat membaca & menulis data SO. Cabut: bagian CABUT di `open.sql` + hapus `SUPABASE_OPEN`.
- Tes: blok "mode terbuka" di `tests/cloud.cjs`.

## Desktop padat gaya SaaS enterprise
- Lapisan CSS di akhir `src/index.css` (hanya layar >=768px + mouse; HP/tablet sentuh tidak berubah): header putih datar, sidebar navy satu warna dengan item 34px, tombol datar tanpa gradasi/glow, baris tabel 36px, kartu/peringatan/label lebih rapat.
- Tes pengukuran (`filter.cjs`, `tablet.cjs`) tetap jadi acuan: chip 30px, tab 40px.
- Tahap "sangat padat" (desktop+mouse): kontrol 32px, chip 28px, tab 36px, baris 34px, font 13px, header 48px, lebar halaman maks 1440px. Tes `filter.cjs` diperbarui ke angka ini; HP/tablet tetap 44px.
- Tablet sentuh (>=768px, pointer coarse): gaya datar sama dengan desktop (header putih, sidebar satu warna, tombol tanpa gradasi), halaman maks 1440px, kartu/baris dirapatkan; kontrol tetap 44px (tap-audit 0 pelanggaran).
- Palet "SaaS enterprise modern": netral slate (latar #f3f5f8, garis #e2e8f0, teks #0f172a), aksen biru #2563eb, sidebar slate #0f172a; warna semantik (hijau/kuning/merah) tetap hanya untuk status. theme-color PWA disamakan.
- Tipografi: Inter variabel (latin) disajikan sendiri dari `src/fonts/` (jalan offline, tanpa CDN; dependensi `@fontsource-variable/inter` hanya sumber berkas), angka tabular, judul letter-spacing -0.011em, fallback system-ui. Skala: 15px (sentuh) / 13px (desktop), keterangan 12–13px.
- Header HP kini putih datar (sama seperti tablet/desktop) agar konsisten lintas perangkat.

## Reset Rak untuk SO ulang (22 Des 2026)
- **Menu baru "Reset Rak"** (tab `rst`, hanya Admin): pilih rak yang sudah selesai SO pada siklus berjalan (filter area, cari rak/PIC, status Tersimpan/Belum disimpan, "Pilih semua yang tampil"), lalu **Reset**. Rak kembali "belum SO" dan bisa dihitung lagi. Dipakai untuk kasus kondisional di luar jadwal.
- **Hasil sebelumnya tidak hilang:** (1) hasil yang belum disimpan otomatis disimpan lebih dulu (entri `simpan` atas nama Admin), (2) entri `batal` dengan `rs:1` menyimpan `ids` hasil lama, dan `batches()` (derive.ts) tetap memasukkannya ke simpanan lamanya sehingga file adjustment-nya tetap bisa diunduh, (3) log/riwayat tidak dihapus (tercatat "Reset untuk SO ulang"). Batal biasa (tombol "Batalkan SO") tidak berubah: hasilnya tetap dibuang dari simpanan lama.
- **Konsekuensi (dijelaskan di dialog):** area yang baru disimpan perlu import data WMS terbaru sebelum rak dihitung lagi; progres/KPI rak turun sampai SO ulang selesai. Hasil SO ulang jadi hasil baru yang terpisah (belum disimpan).
- Batasan: hasil lama yang dipertahankan muncul di tampilan **Per PIC / simpanan**; tampilan **Per tanggal** hanya menampilkan hasil terbaru.
- Tes: `npm run test:resetrak` (`tests/resetrak.mjs` logika, `tests/resetrak.cjs` UI HP + desktop). `nav.cjs` diperbarui (menu Admin).

## Tanda "Sudah diunduh" berkas adjustment (22 Des 2026)
- Untuk semua peran **kecuali Admin**: setelah Tahap 1 / Tahap 2 diunduh, kartunya menampilkan tag hijau "Sudah diunduh · jam" dan tombol berubah jadi "Unduh ulang". Admin tidak berubah (ia punya tanda "sudah di-upload" sendiri per tanggal).
- Kunci tanda = tahap + isi kelompok yang dipilih (`D.dlm`, per perangkat, bertahan setelah muat ulang). Bila isi kelompok berubah (rak dibatalkan/ditambah), tanda hilang sendiri. Tidak disinkronkan antar perangkat.
- **Chrome memblokir unduhan:** browser tidak memberi tahu aplikasi bila unduhan diblokir, jadi tanda dipasang saat unduhan dipicu. Dua jalan keluar di kartu yang sudah bertanda: **Tidak terunduh?** (dialog dengan tautan "Simpan file" sungguhan + petunjuk izinkan unduhan berganda; tanda dipasang saat tautan diklik) dan **Hapus tanda**.
- Tes: `npm run test:tandaunduh` (`tests/tandaunduh.cjs`, HP + desktop, 12 pemeriksaan).

## Tipografi desktop gaya SaaS enterprise (22 Des 2026; Geist diganti IBM Plex Sans)
- Hanya layar >=768px dengan mouse; HP dan tablet sentuh tetap Inter. Font **IBM Plex Sans** (OFL, variabel, 45 KB, disajikan sendiri di `src/fonts/`, lisensi `IBM-PLEX-OFL.txt`; jalan offline), Inter sebagai cadangan.
- Skala (token `--fs-1..7` di blok terakhir `index.css`): teks isi 14px/1.5 (sebelumnya 13px), teks sekunder 13px, label tabel/tag/keterangan kecil 12px, judul halaman 15px di header, judul kartu 15px/600, angka besar 28px/600 tracking rapat, angka tabular. Tracking -0.006em untuk teks, makin rapat untuk judul.
- Untuk mengganti font: ubah `@font-face "IBM Plex Sans"` dan satu baris `body{font-family}` di blok tersebut.

## Prioritas SO (menu baru)

Menu **Prioritas SO** (Admin, Supervisor, PIC; PIC hanya area miliknya) mengurutkan rak yang paling layak dihitung lebih dulu. Hanya baca, tidak mengubah data.

- Skor 0–100 per rak (`web/src/domain/priority.ts`): selisih pada SO terakhir 35, selisih berulang dalam 180 hari 25, lama tidak dihitung (jenuh 60 hari, belum pernah = penuh) 25, volume stok 15. Tinggi ≥ 60, Sedang 35–59, Rendah < 35.
- Riwayat dari entri `ok`; `batal` biasa membuang hasilnya, `batal` reset rak (`rs`) mempertahankan hasil lama sebagai riwayat.
- UI (`web/src/features/Priority.tsx`): ringkasan per tingkat (bisa difilter), filter area, daftar berurut dengan alasan, tombol "Salin N teratas".
- Tes: `npm run test:priority` (logika + UI HP/desktop); juga masuk `npm test` dan `test:ui`.
