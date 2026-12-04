/* Backup Google Sheet: kode Apps Script (docs/backup/Code.gs = konstanta di aplikasi), perilaku script di runtime tiruan (token, ping, tambah, lewati ID ganda,
   format teks kode item), dan hitung kapasitas database. */
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const tmp = resolve(web, "node_modules/.cache-gsheet"); mkdirSync(tmp, { recursive: true });
writeFileSync(resolve(tmp, "e.ts"), 'export { GS_SCRIPT } from "../../src/lib/gsheetScript.ts"; export { usageView, mb, DB_LIMIT } from "../../src/lib/usage.ts";');
const js = require(resolveDep("esbuild")).buildSync({ entryPoints: [resolve(tmp, "e.ts")], bundle: true, write: false, format: "cjs" }).outputFiles[0].text;
const m = { exports: {} }; new Function("module", "exports", "require", js)(m, m.exports, require); const { GS_SCRIPT, usageView, mb, DB_LIMIT } = m.exports;
let n = 0; const ok = (x) => { n++; console.log("  ✓ " + x); };

assert.equal(GS_SCRIPT, readFileSync(resolve(web, "../docs/backup/Code.gs"), "utf8")); ok("kode script di aplikasi = docs/backup/Code.gs");

/* runtime Apps Script tiruan */
function runtime() {
  const sheets = {}, fmt = {};
  const mk = (name) => { const rows = []; sheets[name] = rows; return {
    getLastRow: () => rows.length, getMaxRows: () => 1000 + rows.length, setFrozenRows() {}, insertRowsAfter() {}, setColumnWidth() {},
    getRange: (r, c, nr, nc) => ({ setValues(v) { v.forEach((x, i) => { rows[r - 1 + i] = x.slice(); }); return this; }, getValues: () => rows.slice(r - 1, r - 1 + nr).map((x) => x.slice(c - 1, c - 1 + (nc || 1))), setFontWeight() { return this; }, setBackground() { return this; }, setFontColor() { return this; }, setNumberFormat(f) { (fmt[name] = fmt[name] || []).push([c, f]); return this; } }) }; };
  const objs = {}; const ss = { getName: () => "Backup SO", getUrl: () => "https://docs.google.com/x", getSheetByName: (n) => objs[n] || null, insertSheet: (n) => (objs[n] = mk(n)) };
  const ctx = { SpreadsheetApp: { getActiveSpreadsheet: () => ss }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) }, JSON, String, Object, Array };
  vm.createContext(ctx); vm.runInContext(GS_SCRIPT.replace("GANTI-DENGAN-TOKEN-RAHASIA'; ", "GANTI-DENGAN-TOKEN-RAHASIA'; ").replace("var TOKEN = 'GANTI-DENGAN-TOKEN-RAHASIA';", "var TOKEN = 'rahasia123';"), ctx);
  return { sheets, fmt, post: (b) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }).t) };
}
const R = runtime(), H = ["ID", "Kode Item"], base = { token: "rahasia123", action: "append", sheet: "Hasil SO", head: H, text: [0, 1], widths: [10, 10] };
assert.equal(R.post({ ...base, token: "salah" }).ok, false); ok("token salah ditolak");
assert.deepEqual(R.post({ token: "rahasia123", action: "ping" }), { ok: true, name: "Backup SO", url: "https://docs.google.com/x" }); ok("ping");
let r = R.post({ ...base, rows: [["a#0", "0123"], ["a#1", "9"]] }); assert.deepEqual([r.ok, r.added, r.skipped, r.total], [true, 2, 0, 2]);
assert.deepEqual(R.sheets["Hasil SO"], [H, ["a#0", "0123"], ["a#1", "9"]]); assert.ok(R.fmt["Hasil SO"].some(([c, f]) => c === 2 && f === "@")); ok("baris ditambah, header sekali, kolom kode item berformat teks");
r = R.post({ ...base, rows: [["a#0", "0123"], ["a#1", "9"], ["b#0", "7"]] }); assert.deepEqual([r.added, r.skipped, r.total], [1, 2, 3]); ok("ID yang sudah ada dilewati (backup ulang aman)");
r = R.post({ ...base, rows: [["c#0", "1"], ["c#0", "1"]] }); assert.deepEqual([r.added, r.skipped], [1, 1]); ok("ID ganda dalam satu kiriman hanya masuk sekali");
assert.equal(R.post({ ...base, token: "GANTI-DENGAN-TOKEN-RAHASIA" }).ok, false); ok("token bawaan tidak diterima");

/* kapasitas */
const u = usageView({ db_bytes: 12089011, docs_bytes: 229376, docs_rows: 72, by_coll: { so_log: 25, so_racks: 17 }, coll_bytes: { so_log: 900, so_racks: 5000 } });
assert.equal(u.tone, "ok"); assert.equal(u.pct, 2.3); assert.equal(u.parts[0].coll, "so_racks"); assert.equal(mb(12089011), "12 MB"); assert.equal(mb(1048576 * 5.5), "5,5 MB");
assert.equal(usageView({ db_bytes: DB_LIMIT * 0.7, docs_bytes: 0, docs_rows: 0 }).tone, "wa"); assert.equal(usageView({ db_bytes: DB_LIMIT * 0.9, docs_bytes: 0, docs_rows: 0 }).tone, "er");
assert.equal(usageView({ db_bytes: DB_LIMIT * 2, docs_bytes: 0, docs_rows: 0 }).free, 0); ok("kapasitas: persen, sisa, ambang 70% (waspada) dan 90% (kritis)");
console.log(`Tes backup Google Sheet (unit) LULUS (${n})`);
