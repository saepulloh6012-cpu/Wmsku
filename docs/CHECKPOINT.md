# Checkpoint — Migrasi SO Rak WMS ke React + TypeScript + Vite + Tailwind

Tanggal: 2026-11-28 · Basis: commit `a9d3f3b`, file `SO_Rak_WMS (1).html` (**tidak diubah**, dipakai sebagai acuan tes) · Belum di-commit/push (akses tulis GitHub ditolak: akun GitHub belum ditautkan).

## 1. Status

| Tahap | Status |
|---|---|
| Port logika bisnis ke TypeScript | Selesai |
| UI React + Tailwind untuk semua fitur existing | Selesai |
| Dashboard, Tugas rak, Pengguna (filter/cari), PIC, Assignment | Selesai (frontend, di atas data & aturan existing) |
| Typecheck strict (TS 7.0.2 dan 6.0.2, **tipe React tiruan**) | Lulus |
| Build offline (esbuild + Tailwind 4.3.3) | Lulus |
| Tes paritas logika | Lulus, 28.961 perbandingan |
| Tes browser paritas lama vs baru | Lulus: 39/39 (lokal), 38/38 (host tiruan) |
| `npm install` + `npm run build` (Vite) | **Belum dijalankan** (jaringan paket mati) |
| Backend | Di luar lingkup |

## 2. Langkah pertama engineer berikutnya

1. `cd web && npm install && npm run build` — perbaiki error tipe jika muncul dengan `@types/react` asli. Commit `package-lock.json`.
2. `npm run dev`, lalu uji manual dengan file Informasi Rak asli (.xlsx) dan cek isi 3 file adjustment di WMS.
3. Publikasikan di host Claude (satu halaman: `dist-offline/index.html`) pada salinan uji dahulu; cek sinkronisasi 2 perangkat.
4. Setelah 1–3 lulus, baru ganti HTML lama.

## 3. Perintah

Normal: `npm run dev | build | typecheck | test | test:e2e`

Tanpa `npm install` (set `EXTRA_NODE_MODULES` ke folder berisi react, react-dom, esbuild, tailwindcss):

```
npm run build:offline      # → dist-offline/index.html
npm run typecheck:offline  # memakai types-offline/ (longgar untuk JSX)
TZ=Asia/Jakarta npm test
npm run build:offline && NODE_PATH=$(npm root -g) npm run test:e2e   # butuh Playwright + Chromium
```

`playwright` sengaja belum masuk devDependencies.

## 4. Struktur (`web/src`)

| Folder | Isi | Padanan di HTML asli |
|---|---|---|
| `lib/` | tipe, utilitas | Dasar |
| `domain/config.ts` | konstanta, `defaultConf`, `normalize` | Konfigurasi |
| `domain/derive.ts` | jadwal, status, notifikasi, identitas | Turunan data, Deadline, Identitas |
| `domain/adjust.ts`, `parse.ts` | `build`, `txt`, `qtyNum` | Hasil, Import |
| `store/state.ts` | `D`/`R`/`S` + `emit()` | Penyimpanan lokal |
| `store/{rack,commit,admin,data,files,sync,ui}.ts` | aksi & sinkronisasi | sisanya |
| `components/`, `features/` | tampilan React | fungsi render HTML |

State: objek global dimutasi, lalu `emit()` memicu render (`useSyncExternalStore`). Pilihan ini menjaga perilaku asli; jangan lupa `emit()` setelah mutasi (ia juga mengosongkan cache `entries`/`allRacks`).

## 5. Kontrak yang tidak boleh berubah

- Kunci `localStorage` `so_rak_v3` (migrasi dari `so_rak_v2`), bentuk data `D`, hash PIN.
- Koleksi remote `so_cfg`, `so_log`, `so_racks`, `so_hist`, `so_akun`, `so_done`.
- Kolom file adjustment (`HEAD`), kode rak ditulis apa adanya `A1-03-A` (format WMS; dulu `A1-03A` ditolak WMS), nama file.
- Semua perubahan konfigurasi lewat `commit()`.
- Aturan bisnis di `DEVELOPMENT_STATUS.md` bagian 4.

## 6. Perubahan tampilan yang disengaja

- Tab **Dashboard** baru untuk Admin dan Supervisor (tab awal tetap Monitor).
- Monitor: pilihan **Ringkasan / Tugas rak**. Tugas rak hanya baca, memakai periode jadwal terpilih, dan hanya memuat rak yang punya PIC dalam cakupan jadwal itu.
- Pengaturan: sub-menu lama "PIC" menjadi **Pengguna** (ditambah filter role & cari); halaman **PIC** dan **Assignment** baru.
- Layar lebar: Dashboard dua kolom.
- Isian formulir kini state React; guard `refresh()` lama tidak diperlukan.
- **Filter seragam** (Rak, Monitor › Tugas rak, Selisih, Hasil, Pengguna, cari rak di Pengaturan, picker item): komponen `FilterBar`, `Seg`, `ChipRow`, `FilterSelect`, `SearchBox` di `components/ui.tsx`, gaya `.fb .seg .fchips .fs .fi` di `index.css`. Tinggi kontrol 44px di HP (font 16px, iOS tidak zoom) dan 38px di layar lebar; chip bisa digeser di HP; kotak cari punya tombol hapus. Filter PIC di Hasil kini dropdown (sebelumnya deretan chip); logika filter tidak berubah. Tes: `npm run test:filter` (butuh `build:offline` + Playwright).

## 7. Belum teruji

Isi `.xlsx` asli (SheetJS di-stub; jalur baca file Excel tidak dijalankan) · host Claude asli (hanya tiruan, satu pengguna pemilik) · mode `strict` & akun tertaut sebagai non-pemilik · dua perangkat bersamaan · unduhan via `R.dl` · fallback salin manual · iOS Safari / Android WebView · perbandingan visual piksel (hanya diperiksa lewat tangkapan layar).

## 8. Masalah lama yang ikut terbawa (sengaja tidak diubah)

| Pri | Temuan |
|---|---|
| P1 | PIN bukan keamanan (SHA-256 tanpa salt; cek peran hanya di klien). Butuh backend. |
| P2 | SheetJS 0.18.5 dari CDN tanpa SRI; versi lama dengan advisori publik (verifikasi dahulu). |
| P2 | `commit()` last-write-wins bila dua Admin menyimpan bersamaan. |
| P3 | Belum ada CI dan CSP. |

`DEVELOPMENT_STATUS.md` menyebut folder `tests/` dan `patches/`, tetapi keduanya tidak ada di repo.

`tests/e2e.cjs` (paritas HTML lama vs baru) sudah tidak lulus sejak login didesain ulang (mencari tombol "Admin" di layar login) dan selector `.chips >> nth=` miliknya mengacu ke markup lama; perlu diperbarui terpisah.

## 9. Saran lanjutan

CI (`typecheck`, `build`, `test`) · SheetJS sebagai dependency terpaku (perbarui versi + tes file asli) · rancang API backend dengan mengganti isi `store/sync.ts` dan `store/commit.ts`.

- Mode demo dihapus dari build produksi (tombol "Coba mode demo" dan ?demo=1). Hanya ada di build uji (`build:offline`), `vite dev`, atau bila `VITE_ENABLE_DEMO=1`. Tes: `npm run test:nodemo`.
