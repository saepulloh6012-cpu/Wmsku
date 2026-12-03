/* Pengaman berkas adjustment (krusial: langsung mengubah stok WMS): kode item aman, selisih bersih, qty tak valid ditolak,
   teks dibersihkan, pemeriksaan kontrak, dan verifikasi bundar xlsx (satu byte rusak harus terdeteksi). */
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const out = require(resolveDep("esbuild")).buildSync({ stdin: { contents: `export * from "./src/domain/adjust.ts"; export * from "./src/domain/adjCheck.ts"; export { adjXlsx, verifyXlsx } from "./src/lib/xlsxAdj.ts"; export { defaultConf } from "./src/domain/config.ts";`, resolveDir: web, loader: "ts" }, bundle: true, write: false, format: "cjs", platform: "node" }).outputFiles[0].text;
const m = { exports: {} }; new Function("module", "exports", "require", "TextEncoder", "TextDecoder", out)(m, m.exports, require, TextEncoder, TextDecoder);
const { buildFrom, checkAdj, adjXlsx, verifyXlsx, defaultConf, kodeItem, clean, HEAD } = m.exports;
const C = defaultConf().adj, T = new Date(2026, 11, 2), R = (sku, sys, act, x = 0) => ({ sku, sys, act, x });
const fl = (b) => [...b.st, ...b.n0].map((r) => [r[4], r[6]]);

/* 1. kode item: angka hanya bila persis sama; selain itu tetap teks */
assert.equal(kodeItem("1001"), 1001); assert.equal(kodeItem("0"), 0); assert.equal(kodeItem("999999999999999"), 999999999999999);
assert.equal(kodeItem("001234"), "001234"); assert.equal(kodeItem("1234567890123456"), "1234567890123456"); assert.equal(kodeItem("12345678901234567890"), "12345678901234567890"); assert.equal(kodeItem("AB-1"), "AB-1"); assert.equal(kodeItem(" 55 "), 55);
let b = buildFrom([["A1-01-A", { type: "stock", rows: [R("001234", 10, 8), R("12345678901234567890", 5, 4), R("1001", 3, 1)] }]], C, T);
assert.deepEqual(fl(b), [["001234", -2], ["12345678901234567890", -1], [1001, -2]]); console.log("  ✓ kode item awalan nol / terlalu panjang tetap teks, kode biasa tetap angka");

/* 2. selisih nol akibat galat desimal tidak ditulis; selisih nyata dibulatkan */
b = buildFrom([["A1-01-A", { type: "stock", rows: [R("1", 0.3, 0.1 + 0.2), R("2", 2.2, 1 + 2.2), R("3", 5, 5)] }]], C, T);
assert.deepEqual(fl(b), [[2, 1]], "0.3 vs 0.1+0.2 = tanpa baris; 2.2→3.2 = +1 (tanpa 0.9999999)");
b = buildFrom([["A1-01-A", { type: "item", rows: [R("7", 0.3, 0.1 + 0.2), R("8", 4, 4.0000001)] }]], C, T); assert.equal(b.st.length + b.n0.length, 0); console.log("  ✓ galat pecahan biner tidak menghasilkan baris Qty 0");

/* 3. qty bukan angka dilaporkan (bukan ditulis diam-diam sebagai null/NaN) */
b = buildFrom([["A1-09-A", { type: "stock", rows: [R("2", 5, NaN), R("3", 5, undefined), R("4", 5, 3)] }], ["A1-10-A", { type: "item", rows: [R("5", Infinity, 0)] }]], C, T);
assert.equal(b.bad.length, 3); assert.match(b.bad[0], /A1-09-A · 2: qty sistem\/aktual bukan angka/); assert.deepEqual(fl(b), [[4, -2]]);
assert.ok(checkAdj(b.st, b.bad).length >= 3, "ada masalah → berkas diblokir"); console.log("  ✓ qty NaN/Infinity/undefined dilaporkan dan memblokir berkas");

/* 4. teks dibersihkan dari tab/baris baru (merusak Salin dan sel) */
assert.equal(clean("a\tb\r\nc"), "a b c"); b = buildFrom([["A1-01-A", { type: "stock", rows: [R("9", 5, 3)] }]], { ...C, ketS: "ada\ttab\nbaris", loc: "G\t1" }, T);
assert.equal(b.st[0][5], "ada tab baris"); assert.equal(b.st[0][2], "G 1"); assert.ok(b.st.every((r) => r.every((c) => !/[\t\n\r]/.test(String(c))))); console.log("  ✓ tab/baris baru di Keterangan dan Location dibersihkan");

/* 5. pemeriksaan kontrak */
const ok = buildFrom([["A1-01-A", { type: "stock", rows: [R("1", 9, 8)] }]], C, T).st; assert.deepEqual(checkAdj(ok), []);
const mut = (i, v) => { const r = ok[0].slice(); r[i] = v; return [r]; };
assert.match(checkAdj(mut(6, 0))[0], /Qty harus angka dan tidak 0/); assert.match(checkAdj(mut(6, NaN))[0], /Qty/); assert.match(checkAdj(mut(6, "5"))[0], /Qty/);
assert.match(checkAdj(mut(0, "30/11/2026"))[0], /tanggal/); assert.match(checkAdj(mut(0, 12.5))[0], /tanggal/); assert.match(checkAdj(mut(3, ""))[0], /Rak kosong/); assert.match(checkAdj(mut(4, " "))[0], /Kode Item kosong/);
assert.match(checkAdj(mut(5, ""))[0], /Keterangan kosong/); assert.match(checkAdj([ok[0].slice(0, 7)])[0], /jumlah kolom 7/); console.log("  ✓ pemeriksaan kontrak menolak Qty 0/NaN/teks, tanggal salah, kolom kosong, jumlah kolom salah");

/* 6. bundar xlsx: berkas utuh lolos, termasuk karakter khusus dan desimal */
const rnd = (n) => Array.from({ length: n }, (_, i) => [46000 + (i % 3), 1, "Gudang & <A> \"1\"", `A${i % 9}-0${i % 7}A`, i % 5 ? i + 1 : "00" + i, i % 4 ? "Adj é ü 日本 😀" : "x".repeat(40), i % 6 ? -(i + 1) : +(i / 8 + 0.125).toFixed(6), 7]);
for (const n of [0, 1, 5, 3000]) { const rows = rnd(n), buf = adjXlsx(HEAD, rows); assert.deepEqual(verifyXlsx(buf, HEAD, rows), [], `${n} baris lolos`); }
const rows = rnd(50), buf = adjXlsx(HEAD, rows); console.log("  ✓ berkas xlsx utuh lolos verifikasi (0, 1, 5, 3.000 baris; karakter khusus, emoji, desimal)");
/* 7. kerusakan terdeteksi */
const flip = (at) => { const c = buf.slice(0); new Uint8Array(c)[at] ^= 0x01; return c; };
const sheetAt = Buffer.from(buf).indexOf("<sheetData>") + 30; assert.match(verifyXlsx(flip(sheetAt), HEAD, rows)[0], /CRC/, "satu bit berubah di sheet = CRC tidak cocok");
assert.match(verifyXlsx(buf.slice(0, buf.byteLength - 30), HEAD, rows)[0], /ZIP/, "terpotong"); assert.match(verifyXlsx(new ArrayBuffer(10), HEAD, rows)[0], /ZIP/);
const lain = rows.map((r) => r.slice()); lain[10][6] = 12345; assert.match(verifyXlsx(buf, HEAD, lain)[0], /baris 12.*Qty/, "isi sel beda dari sumber terdeteksi");
const lain2 = rows.map((r) => r.slice()); lain2[3][4] = "beda"; assert.ok(verifyXlsx(buf, HEAD, lain2).length > 0); assert.ok(verifyXlsx(buf, HEAD, rows.slice(1)).length > 0, "jumlah baris beda");
const tipe = rows.map((r) => r.slice()); tipe[2][4] = 1; assert.ok(verifyXlsx(buf, HEAD, tipe).length > 0, "teks vs angka dibedakan"); console.log("  ✓ bit rusak, berkas terpotong, sel/baris/tipe berbeda dari sumber: semuanya terdeteksi");

/* 8. berkas hasil buildFrom acak selalu lolos kontrak + verifikasi */
let seed = 7; const rd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = (n) => Math.floor(rd() * n);
for (let k = 0; k < 400; k++) { const list = Array.from({ length: 1 + pick(8) }, (_, i) => [`A${pick(5)}-${String(i + 1).padStart(2, "0")}-${"AB"[pick(2)]}`, { type: pick(2) ? "stock" : "item", rows: Array.from({ length: 1 + pick(6) }, (_, j) => { const dec = pick(4) === 0, v = () => (dec ? +(pick(2000) / 8).toFixed(3) : pick(300)); return R(pick(3) ? String(1000 + j + 7 * i) : "0" + (100 + j), v(), v(), pick(4) === 0 ? 1 : 0); }) }]);
  const bb = buildFrom(list, C, T); for (const f of [bb.st, bb.n0]) { assert.deepEqual(checkAdj(f, bb.bad), [], "kontrak"); assert.deepEqual(verifyXlsx(adjXlsx(HEAD, f), HEAD, f), [], "bundar"); } }
console.log("  ✓ 400 kombinasi acak: semua berkas lolos kontrak dan verifikasi bundar");
console.log("Tes pengaman adjustment LULUS");
