/* Tes logika SO Adjustment 2 tahap (2 berkas: Tahap 1 NOL, Tahap 2 Stock − / +) (docs/ADJUSTMENT_LOGIC.md): contoh dari aturan bisnis + bukti stok akhir WMS == hitungan fisik
   untuk ribuan rak acak, + keminimalan (item sesuai tidak disentuh, Tahap 1 hanya item WMS yang salah). */
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const bundle = require(resolveDep("esbuild")).buildSync({ entryPoints: [resolve(web, "tests/logic-entry.ts")], bundle: true, write: false, format: "iife", globalName: "APP" }).outputFiles[0].text;
const store = {}; const c = { console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, crypto, TextEncoder, navigator: {}, performance, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) }, matchMedia: () => ({ matches: false }), window: {}, document: { getElementById: () => null, addEventListener() {}, querySelectorAll: () => [] }, location: { search: "" }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
c.globalThis = c; vm.createContext(c); vm.runInContext(bundle + ";globalThis.APP=APP", c); const A = c.APP;
const C = A.defaultConf().adj, T = new Date(2026, 10, 30);
const R = (sku, sys, act, x = 0) => ({ sku, sys, act, x });
const build = (list) => A.buildFrom(list, C, T), QTY = 6, SKU = 4, RAK = 3, KET = 5;
const J = (x) => JSON.parse(JSON.stringify(x)); /* array dari konteks VM berprototipe beda: samakan sebelum deepEqual */
const flat = (rs) => J(rs.map((r) => [r[RAK], String(r[SKU]), r[QTY]]));

/* Contoh 1 – item berbeda: WMS DL 3 = 300, aktual D4 = 400 */
let b = build([["A1-01-A", { type: "item", rows: [R("DL3", 300, 0), R("D4", 0, 400, 1)] }]]);
assert.deepEqual(flat(b.n0), [["A1-01-A", "DL3", -300]], "Ex1 Tahap 1: DL 3 dikeluarkan (Qty = minus stok WMS)");
assert.deepEqual(flat(b.st), [["A1-01-A", "D4", 400]], "Ex1 Tahap 2: item D4 menjadi 400 (+400 di berkas Stock)");
assert.equal(b.n1, undefined, "tidak ada berkas ke-3");
/* Salah item: file NOL = minus sebesar stok WMS (5000 → -5000, 2000 → -2000); qty yang diinput masuk sebagai aktual */
b = build([["A1-01-A", { type: "item", rows: [R("5000", 5000, 0), R("2000", 2000, 0), R("AKTUAL", 0, 1750, 1)] }]]);
assert.deepEqual(flat(b.n0), [["A1-01-A", "5000", -5000], ["A1-01-A", "2000", -2000]], "NOL = minus stok WMS");
assert.deepEqual(flat(b.st), [["A1-01-A", "AKTUAL", 1750]], "qty input masuk sebagai aktual");
/* Contoh 2 – qty berbeda: 9.000 → 8.000 */
b = build([["A1-01-A", { type: "stock", rows: [R("9001", 9000, 8000)] }]]);
assert.equal(b.n0.length, 0, "Ex2 Tahap 1 dilewati"); assert.deepEqual(flat(b.st), [["A1-01-A", "9001", -1000]], "Ex2 Tahap 2: pengurangan 1.000");
/* Contoh 3 – qty aktual lebih besar: 500 → 600 */
b = build([["A1-01-A", { type: "stock", rows: [R("9002", 500, 600)] }]]);
assert.equal(b.n0.length, 0, "Ex3 Tahap 1 dilewati"); assert.deepEqual(flat(b.st), [["A1-01-A", "9002", 100]], "Ex3 Tahap 2: penambahan 100");
/* Item dan qty sudah sesuai: tidak ada adjustment, di rak tipe mana pun */
for (const type of ["stock", "item"]) { b = build([["A1-01-A", { type, rows: [R("1", 10, 10), R("2", 5, 5)] }]]); assert.equal(b.st.length + b.n0.length, 0, `sesuai (${type}) = tanpa adjustment`); }
/* Rak Item campuran: item sesuai tidak disentuh; qty beda hanya selisihnya; Tahap 1 hanya item WMS yang salah */
b = build([["A1-02-B", { type: "item", rows: [R("OK", 10, 10), R("BEDA", 20, 25), R("SALAH", 7, 0), R("NOL0", 0, 0), R("BARU", 0, 12, 1), R("BARU0", 0, 0, 1)] }]]);
assert.deepEqual(flat(b.n0), [["A1-02-B", "SALAH", -7]], "Tahap 1: hanya item WMS yang salah (tanpa OK/BEDA/NOL0)");
assert.deepEqual(flat(b.st), [["A1-02-B", "BEDA", 5], ["A1-02-B", "BARU", 12]], "Tahap 2 (satu berkas Stock): selisih BEDA (+5) dan item aktual baru BARU (+12), tanpa OK/NOL0/BARU0");
assert.deepEqual([b.cs, b.ci], [0, 1], "hitungan rak per tipe tidak berubah");
/* Format kontrak WMS tidak berubah: 8 kolom, urutan HEAD, kode rak A1-02-B → A1-02-B */
assert.deepEqual(J(A.HEAD), ["Tanggal", "Site", "Location", "Rak", "Kode Item", "Keterangan", "Qty", "Kode Kategori"]); assert.ok([...b.st, ...b.n0].every((r) => r.length === 8 && typeof r[0] === "number"));
assert.equal(b.n0[0][KET], C.ketN); assert.equal(b.st[0][KET], C.ketS, "qty beda: Keterangan Stock"); assert.equal(b.st[1][KET], C.ketA, "item aktual baru: Keterangan Aktual"); assert.deepEqual(J(Object.values(A.NM)), ["adjust_item_1_NOL", "adjust_stock"], "tepat 2 berkas");

/* Properti: 6.000 rak acak (kedua tipe). Simulasi WMS: Tahap 1 (NOL) → Tahap 2 (item aktual, lalu selisih qty). Stok akhir HARUS == fisik. */
let seed = 20261130; const rnd = (n) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); }; /* mulberry32 */
let nWrong = 0, nBase = 0, nDiff = 0, nSkipT1 = 0, nMatched = 0;
for (let i = 0; i < 6000; i++) {
  const type = rnd(2) ? "item" : "stock", rows = [], n = 1 + rnd(5), code = `A${1 + rnd(9)}-${String(1 + rnd(40)).padStart(2, "0")}-${"AB"[rnd(2)]}`;
  for (let j = 0; j < n; j++) { const isX = type === "item" && rnd(4) === 0; rows.push(R(`S${j}`, isX ? 0 : rnd(4) ? 1 + rnd(9) : 0, rnd(4) ? rnd(9) : 0, isX ? 1 : 0)); }
  const b = build([[code, { type, rows }]]), rak = A.adjRak(code), wms = Object.fromEntries(rows.map((r) => [r.sku, r.sys]));
  const set = (rs, f) => rs.forEach((r) => { assert.equal(r[RAK], rak); const k = String(r[SKU]); assert.ok(k in wms, "sku dikenal"); wms[k] = f(wms[k], r[QTY]); });
  set(b.n0, (cur, q) => cur + q); /* Tahap 1: qty berkas NOL ditambahkan ke stok */
  const afterT1 = { ...wms };
  for (const x of b.n0) { assert.ok(x[QTY] < 0, "qty NOL selalu minus"); assert.equal(afterT1[String(x[SKU])], 0, "sesudah Tahap 1 stok item salah = 0"); }
  set(b.st, (cur, q) => cur + q); /* Tahap 2: satu berkas Stock − / + (item aktual baru mulai dari 0) */
  for (const r of rows) assert.equal(wms[r.sku], r.act, `stok akhir ${r.sku} == fisik (${type} ${JSON.stringify(rows)})`);
  /* keminimalan */
  for (const r of rows) {
    const inAny = [...b.st, ...b.n0].filter((x) => String(x[SKU]) === r.sku).length;
    if (r.act === r.sys) { assert.equal(inAny, 0, "sesuai = tidak disentuh"); nMatched++; }
    if (type === "item") {
      const t1 = b.n0.some((x) => String(x[SKU]) === r.sku);
      assert.equal(t1, !r.x && r.sys > 0 && r.act === 0, "Tahap 1 persis untuk item WMS yang tidak ada fisiknya");
      if (r.x && r.act > 0) assert.ok(b.st.some((x) => String(x[SKU]) === r.sku && x[QTY] === r.act && x[KET] === C.ketA), "item aktual baru: + qty aktual di berkas Stock");
      if (!r.x && r.sys > 0 && r.act > 0) assert.equal(afterT1[r.sku], r.sys, "item sesuai tidak dikosongkan di Tahap 1");
      if (t1) nWrong++;
    }
    if (r.act !== r.sys) nDiff++;
  }
  if (type === "item" && !b.n0.length) nSkipT1++; nBase++;
}
console.log(`Tes adjustment 2 tahap LULUS (7 contoh + ${nBase} rak acak; ${nWrong} item WMS salah di-NOL, ${nSkipT1} rak Item melewati Tahap 1, ${nMatched} baris sesuai tak tersentuh)`);
