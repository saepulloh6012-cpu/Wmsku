/* Tes rekonsiliasi SPM (WMS vs QAD) memakai data contoh dari Excel "Pelajari" (tests/recon-sample.json).
   Hasil acuan dari Excel: 31 SPM, 25 sesuai (KPI 80,6452%), Qty WMS 56.442, Qty QAD 56.376, persentase 99,8831%. */
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const bundle = require(resolveDep("esbuild")).buildSync({ entryPoints: [resolve(web, "tests/logic-entry.ts")], bundle: true, write: false, format: "iife", globalName: "APP" }).outputFiles[0].text;
const store = {}; const c = { console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, crypto, TextEncoder, navigator: {}, performance, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { search: "", href: "http://x/", hash: "" }, addEventListener() {}, document: { addEventListener() {}, hidden: false } };
c.globalThis = c; vm.createContext(c); vm.runInContext(bundle + ";globalThis.APP=APP", c); const A = c.APP;
const J = (x) => JSON.parse(JSON.stringify(x));
const S = JSON.parse(readFileSync(resolve(web, "tests/recon-sample.json"), "utf8"));

/* 1. tanggal & nomor SPM */
assert.equal(A.toYmd(46374), "2026-12-18"); assert.equal(A.toYmd("18-12-2026"), "2026-12-18"); assert.equal(A.toYmd("2026-12-18 09:58:13"), "2026-12-18"); assert.equal(A.toYmd("x"), ""); assert.equal(A.toYmd(5), "");
assert.equal(A.spmKey(26120990), "26120990"); assert.equal(A.spmKey("26120990.0"), "26120990"); assert.equal(A.spmKey("Grand Total"), ""); assert.equal(A.spmKey(""), "");
/* 2. file contoh */
const q = A.parseQad(S.qad), w = A.parseWms(S.wms); assert.ok(q.ok && w.ok);
assert.equal(q.data.tanpaSpm, 2, "2 baris QAD punya item tapi tanpa SPM (1875 + 1000 Btg)"); assert.equal(q.data.tanpaSpmQty, 2875);
const rows = A.match(w.data.rows, q.data.rows), s = A.summarize(rows);
assert.equal(s.n, 31); assert.equal(s.ok, 25); assert.equal(s.tidak, 6); assert.ok(Math.abs(s.kpi - 25 / 31) < 1e-12); assert.equal(s.wms, 56442); assert.equal(s.qad, 56376);
assert.ok(Math.abs(s.pct - 56376 / 56442) < 1e-12); assert.equal(s.selisihN, 6); assert.equal(s.wmsSaja + s.qadSaja, 0);
const by = Object.fromEntries(rows.map((r) => [r.s, r]));
assert.equal(A.stOf(by["26120961"]), "selisih"); assert.equal(by["26120961"].w, 3273); assert.equal(by["26120961"].q, 2965); assert.equal(A.gapOf(by["26120961"]), -308);
assert.equal(A.stOf(by["26120821"]), "ok"); assert.equal(by["26120821"].c, "CV. SUKSES TUNGGAL JAYA"); assert.equal(by["26120821"].d, "2026-12-18");
assert.equal(by["26120915"].w, 750); assert.equal(by["26120915"].p, 1000, "Qty SPM (rencana) berbeda dari Qty muat, tidak memengaruhi kecocokan");
assert.equal(A.stOf(by["26121013"]), "selisih"); assert.equal(A.gapOf(by["26121013"]), 180);
const days = A.splitDays(rows, "2026-12-19"); assert.deepEqual(Object.keys(days), ["2026-12-18"]); assert.equal(days["2026-12-18"].length, 31);
/* 3. satu sisi saja & tanpa tanggal */
const r2 = A.match([{ spm: "100001", qty: 10, date: "", cust: "A", spmQty: 10 }], [{ spm: "100002", qty: 5, date: "2026-12-17", cust: "", spmQty: 0 }]);
assert.deepEqual(J(r2.map((r) => A.stOf(r))), ["wms", "qad"]); const s2 = A.summarize(r2); assert.equal(s2.ok, 0); assert.equal(s2.kpi, 0); assert.equal(s2.wmsSaja, 1); assert.equal(s2.qadSaja, 1);
assert.deepEqual(Object.keys(A.splitDays(r2, "2026-12-19")).sort(), ["2026-12-17", "2026-12-19"]);
assert.equal(A.summarize([]).kpi, 0, "kosong tidak membagi nol");
/* 4. jumlah beberapa baris per SPM + desimal tidak menghasilkan galat biner */
const r3 = A.match([{ spm: "100003", qty: 0.1, date: "", cust: "", spmQty: 0 }, { spm: "100003", qty: 0.2, date: "", cust: "", spmQty: 0 }], [{ spm: "100003", qty: 0.3, date: "", cust: "", spmQty: 0 }]);
assert.equal(A.stOf(r3[0]), "ok", "0,1 + 0,2 == 0,3");
/* 5. file salah / judul tidak di baris pertama / baris total */
assert.equal(A.parseQad(S.wms).ok, false); assert.equal(A.parseWms(S.qad).ok, false); assert.match(A.parseWms([["a"]]).err, /No SPM/);
const geser = A.parseWms([[], ["Laporan"], ...S.wms.slice(1)]); assert.ok(geser.ok && geser.data.rows.length === w.data.rows.length, "baris judul boleh di mana saja (30 baris pertama)");
/* 6. gabung lokal + bersama: m terbaru menang; validasi */
const d1 = { id: "2026-12-18", date: "2026-12-18", rows: [{ s: "1", w: 1, q: 1, d: "2026-12-18" }], by: "a", t: "x", m: 1 }, d2 = { ...d1, rows: [], m: 2 };
assert.equal(A.mergeRecon([d1], [d2])[0].m, 2); assert.equal(A.mergeRecon([d2], [d1])[0].m, 2);
assert.ok(A.validRecon(d1)); assert.ok(!A.validRecon({ ...d1, date: "18-12-2026" })); assert.ok(!A.validRecon({ ...d1, rows: [{ s: 1 }] })); assert.ok(!A.validRecon(null));
assert.equal(A.pctText(25 / 31), "80,6%");
console.log("Tes rekonsiliasi LULUS (31 SPM, 25 sesuai = 80,6%, Qty 56.442 vs 56.376; 2.875 Btg QAD tanpa SPM terdeteksi)");
