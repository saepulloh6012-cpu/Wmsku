/* Tes parser import master item (domain/masterImport.ts, murni): header Indonesia/Inggris, tanpa header, angka Excel, kode kembar, diff. */
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const out = require(resolveDep("esbuild")).buildSync({ entryPoints: [resolve(web, "src/domain/masterImport.ts")], bundle: true, write: false, format: "cjs", platform: "node" }).outputFiles[0].text;
const m = { exports: {} }; new Function("module", "exports", "require", out)(m, m.exports, require);
const { parseMasterRows, diffMaster, templateCsv, TEMPLATE_HEAD, TEMPLATE_ROWS } = m.exports;

/* header template aplikasi */
let p = parseMasterRows([TEMPLATE_HEAD, ...TEMPLATE_ROWS]);
assert.deepEqual(p.items, [["1001", "Pipa PVC 3 inch"], ["1002", "Lem Pipa"], ["2001", "Kran Air"]]); assert.equal(p.header, true);
/* header CSV bawaan repo (code,name) dan urutan kolom terbalik + kolom lain */
p = parseMasterRows([["Nama", "Catatan", "Code"], ["Lem", "x", "5"]]); assert.deepEqual(p.items, [["5", "Lem"]]);
p = parseMasterRows([["", ""], ["code", "name"], ["1", "A"]]); assert.deepEqual(p.items, [["1", "A"]], "baris judul tidak harus di baris pertama");
/* angka Excel: tanpa .0 / notasi ilmiah; kode teks berawalan nol dipertahankan */
p = parseMasterRows([["Kode Item", "Nama Item"], [1234567890123, "Besar"], ["001234", "Nol depan"], [12, "Dua belas"]]);
assert.deepEqual(p.items.map((x) => x[0]), ["1234567890123", "001234", "12"]);
/* tanpa header: dua kolom pertama */
p = parseMasterRows([["77", "Tanpa judul"], ["78", "Lagi"]]); assert.equal(p.header, false); assert.equal(p.items.length, 2);
/* baris kosong, tanpa kode, tanpa nama, kode kembar (terakhir dipakai) */
p = parseMasterRows([["Kode Item", "Nama Item"], ["", ""], ["", "Tanpa kode"], ["9", ""], ["1", "Lama"], ["2", "B"], ["1", "Baru"]]);
assert.deepEqual(p.items, [["1", "Baru"], ["2", "B"]]); assert.equal(p.noCode, 1); assert.equal(p.noName, 1); assert.equal(p.dupe, 1);
/* nama berkoma (sudah dirapikan parser CSV) dan batas panjang */
p = parseMasterRows([["code", "name"], ["1", "Pipa PVC, 3 inch"], ["x".repeat(80), "y".repeat(300)]]);
assert.equal(p.items[0][1], "Pipa PVC, 3 inch"); assert.equal(p.items[1][0].length, 60); assert.equal(p.items[1][1].length, 200);
/* file kosong / tanpa kolom dikenal */
assert.deepEqual(parseMasterRows([]).items, []); assert.equal(parseMasterRows([["a"], ["b"]]).items.length, 0);
/* diff: hanya baru/berubah dikirim */
const d = diffMaster([["1", "A"], ["2", "B2"], ["3", "C"]], [["1", "A"], ["2", "B"]]);
assert.deepEqual(d, { baru: [["3", "C"]], ubah: [["2", "B2"]], sama: 1 });
/* template CSV: BOM + header + 3 baris */
const t = templateCsv(); assert.ok(t.startsWith("\uFEFFKode Item,Nama Item")); assert.equal(t.trim().split(/\r?\n/).length, 4);
/* 20.000 baris acak: tidak ada duplikat kode, jumlah sesuai */
const big = [["Kode Item", "Nama Item"]]; for (let i = 0; i < 20000; i++) big.push([String(i % 15000), "Item " + i]);
p = parseMasterRows(big); assert.equal(p.items.length, 15000); assert.equal(p.dupe, 5000); assert.equal(new Set(p.items.map((x) => x[0])).size, 15000);
console.log("Tes import master LULUS");
