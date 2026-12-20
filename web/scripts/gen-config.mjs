/* Membuat dist/supabase-config.json dari environment variable saat build (Vercel/CI), agar tidak perlu edit file di Git.
   Nama yang dikenali (urutan prioritas):
     URL : SUPABASE_URL | NEXT_PUBLIC_SUPABASE_URL | VITE_SUPABASE_URL                (integrasi Vercel × Supabase mengisi NEXT_PUBLIC_*)
     KEY : SUPABASE_ANON_KEY | NEXT_PUBLIC_SUPABASE_ANON_KEY | VITE_SUPABASE_ANON_KEY | SUPABASE_PUBLISHABLE_KEY | NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
     TABEL (opsional): SUPABASE_TABLE (default items_master)
     MASUK OTOMATIS (opsional): SUPABASE_AUTO_EMAIL + SUPABASE_AUTO_PASSWORD = akun tim khusus aplikasi ini; perangkat tersambung tanpa form login.
       PERHATIAN: nilai ini ikut terkirim ke browser (terbaca siapa pun yang membuka alamat aplikasi). Pakai akun khusus yang hanya terdaftar di so_members;
       ganti sandinya di Supabase bila bocor. Tanpa dua variabel ini, perangkat meminta login akun tim seperti biasa.
     TANPA AKUN (DEFAULT AKTIF): tanpa login tim sama sekali; isi SUPABASE_OPEN=0 untuk mematikan; data bersama dibaca/ditulis lewat peran anon (jalankan bagian "MODE TERBUKA" di supabase/sync.sql).
       PERHATIAN: siapa pun yang tahu alamat aplikasi dapat membaca/menulis data SO.
     DATA BERSAMA (opsional): SUPABASE_SYNC=1 mengaktifkan sinkronisasi hasil SO (jalankan supabase/sync.sql lebih dulu)
   Tanpa variabel sama sekali: tidak melakukan apa-apa (dist memakai public/supabase-config.json bawaan).
   KEAMANAN: build GAGAL bila kunci terlihat seperti service_role / secret. Kunci itu tidak boleh sampai ke browser.
   Pakai: node scripts/gen-config.mjs [folder-keluaran]  (default: dist) */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] || join(root, "dist")), env = process.env;
const pick = (...ks) => ks.map((k) => env[k]).find((v) => v && v.trim())?.trim();
const fail = (m) => { console.error("\n✖ gen-config: " + m + "\n"); process.exit(1); };

const urlRaw = pick("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "VITE_SUPABASE_URL");
const key = pick("SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const table = pick("SUPABASE_TABLE") || "items_master";

if (!urlRaw && !key) { console.log("gen-config: SUPABASE_URL / SUPABASE_ANON_KEY tidak diisi → memakai supabase-config.json bawaan."); process.exit(0); }
if (!urlRaw || !key) fail(`Isi KEDUANYA: SUPABASE_URL dan SUPABASE_ANON_KEY (sekarang ${urlRaw ? "URL ada, KEY kosong" : "KEY ada, URL kosong"}).`);

const url = urlRaw.replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
if (!/^https:\/\/[^\s/]+$/.test(url)) fail("SUPABASE_URL harus berbentuk https://xxxx.supabase.co (tanpa path).");
if (!/^[A-Za-z0-9_]{1,63}$/.test(table)) fail("SUPABASE_TABLE hanya boleh huruf/angka/underscore.");
if (/^sb_secret_/.test(key)) fail("Itu kunci SECRET (sb_secret_…). Pakai kunci publik: anon (eyJ…) atau publishable (sb_publishable_…). Kunci secret tidak boleh masuk ke browser.");
if (key.startsWith("eyJ")) {
  let role = "";
  try { role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")).role || ""; } catch { fail("SUPABASE_ANON_KEY (eyJ…) tidak terbaca sebagai JWT yang valid. Salin ulang dari Project Settings → API."); }
  if (role === "service_role") fail("Itu kunci service_role. JANGAN dipakai di aplikasi ini. Pakai kunci 'anon public' dari Project Settings → API.");
  if (role && role !== "anon" && role !== "authenticated") fail(`Peran kunci tidak dikenali (${role}). Pakai kunci 'anon public'.`);
}
const autoE = pick("SUPABASE_AUTO_EMAIL"), autoP = env.SUPABASE_AUTO_PASSWORD;
if (!!autoE !== !!autoP) fail("Isi KEDUANYA: SUPABASE_AUTO_EMAIL dan SUPABASE_AUTO_PASSWORD.");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "supabase-config.json"), JSON.stringify({ url, anonKey: key, table, ...(/^(1|true)$/i.test(pick("SUPABASE_SYNC") || "") ? { sync: true } : {}), ...(/^(0|false)$/i.test(pick("SUPABASE_OPEN") || "") ? {} : { open: true }), ...(autoE && autoP ? { auto: { e: autoE, p: autoP } } : {}) }, null, 2) + "\n");
console.log(`gen-config: supabase-config.json dibuat (${new URL(url).host}, tabel ${table}, kunci ${key.startsWith("eyJ") ? "anon JWT" : "publishable"}).`);
