/* Tes logika DC (Daily Check): QAD vs Fisik per lokasi, lokasi belum dihitung = 0, adjustment per lokasi (berkas Stock),
   dan bukti: setelah adjustment, stok WMS tiap lokasi == hitungan fisik (acak 4.000 DC). */
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const bundle = require(resolveDep("esbuild")).buildSync({ entryPoints: [resolve(web, "tests/logic-entry.ts")], bundle: true, write: false, format: "iife", globalName: "APP" }).outputFiles[0].text;
const store = {}; const c = { console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, crypto, TextEncoder, navigator: {}, performance, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { search: "", href: "http://x/", hash: "" }, addEventListener() {}, document: { addEventListener() {}, hidden: false } };
c.globalThis = c; vm.createContext(c); vm.runInContext(bundle + ";globalThis.APP=APP", c); const A = c.APP;
const J = (x) => JSON.parse(JSON.stringify(x));
const C = A.defaultConf().adj, T = new Date(2026, 11, 5);
const racks = { "F-12": { area: "A", status: "", items: [{ s: "AW8", n: "AW 8", q: 20 }, { s: "X", n: "x", q: 5 }] }, "G-22": { area: "A", status: "", items: [{ s: "AW8", n: "AW 8", q: 54 }] }, "O-20": { area: "A", status: "", items: [{ s: "AW8", n: "AW 8", q: 16 }] } };

/* 1. wmsOf: hanya lokasi yang menyimpan item; QAD = jumlahnya */
const wms = J(A.wmsOf(racks, "AW8")); assert.deepEqual(wms, { "F-12": 20, "G-22": 54, "O-20": 16 }); assert.deepEqual(J(A.wmsOf(racks, "ZZZ")), {});
/* 2. contoh lembar kertas: fisik = QAD → sesuai */
let r = A.calc(wms, [{ rack: "f-12", val: "20" }, { rack: " g-22 ", val: "54" }, { rack: "O-20", val: 16 }], racks);
assert.equal(r.err, ""); assert.equal(r.sys, 90); assert.equal(r.act, 90); assert.equal(r.diff, 0); assert.equal(r.beda, 0); assert.equal(r.unc, 0);
assert.deepEqual(J(A.dcBuild([{ id: "1", sku: "AW8", lines: r.lines.map((l) => ({ rack: l.rack, sys: l.sys, act: l.act })) }], C, T).st), [], "sesuai: tanpa baris adjustment");
/* 3. selisih: F-12 = 18 (−2), G-22 dihitung 56 (+2) → total 0 tetapi lokasi beda → 2 baris */
r = A.calc(wms, [{ rack: "F-12", val: "18" }, { rack: "G-22", val: "56" }, { rack: "O-20", val: "16" }], racks);
assert.equal(r.diff, 0); assert.equal(r.beda, 2);
let chk = { id: "a", sku: "AW8", lines: J(r.lines).map((l) => ({ rack: l.rack, sys: l.sys, act: l.act })) };
let b = A.dcBuild([chk], C, T); assert.deepEqual(J(b.st.map((x) => [x[3], String(x[4]), x[6]])), [["F-12", "AW8", -2], ["G-22", "AW8", 2]]); assert.equal(b.bad.length, 0);
/* 4. rak dipilih bebas: rak WMS yang tidak dipilih TIDAK dianggap kosong; rak di luar WMS = + ; QAD manual */
r = A.calc(wms, [{ rack: "F-12", val: "20" }, { rack: "H-01", val: "7" }, { rack: "G-22", val: "" }], racks);
assert.equal(r.unc, 1, "G-22 dipilih tapi jumlahnya kosong"); assert.equal(r.lines.find((l) => l.rack === "H-01").known, false);
assert.deepEqual(J(r.skip), [{ rack: "O-20", sys: 16 }], "rak WMS yang tidak dipilih hanya diberi tahu"); assert.equal(r.wmsTot, 90);
assert.equal(r.act, 27); assert.equal(r.sys, 90, "tanpa QAD manual: total WMS"); assert.equal(r.diff, -63);
b = A.dcBuild([{ id: "b", sku: "AW8", lines: J(r.lines).map((l) => ({ rack: l.rack, sys: l.sys, act: l.act })) }], C, T);
assert.equal(b.st.length, 2); assert.ok(b.st.some((x) => x[3] === "G-22" && x[6] === -54)); assert.ok(b.st.some((x) => x[3] === "H-01" && x[6] === 7)); assert.ok(!b.st.some((x) => x[3] === "O-20"), "rak tak dipilih tidak disentuh");
/* 4b. QAD diketik manual (contoh kertas: Fisik 265 = QAD 265, WMS tidak dipakai sebagai acuan total) */
r = A.calc({}, [{ rack: "F-12", val: "20" }, { rack: "G-22", val: "54" }, { rack: "F-27", val: "54" }, { rack: "G-43", val: "39" }, { rack: "P-50", val: "46" }, { rack: "P-33", val: "36" }, { rack: "O-20", val: "16" }], {}, "265");
assert.equal(r.err, ""); assert.equal(r.act, 265); assert.equal(r.sys, 265); assert.equal(r.diff, 0);
r = A.calc(wms, [{ rack: "F-12", val: "20" }], racks, "5000"); assert.equal(r.sys, 5000); assert.equal(r.diff, -4980); assert.equal(r.wmsTot, 90);
assert.equal(A.calc(wms, [{ rack: "F-12", val: "20" }], racks, "12,5").sys, 12.5, "koma desimal pada QAD");
assert.match(A.calc(wms, [{ rack: "F-12", val: "1" }], racks, "").err, /Isi stok QAD/); assert.match(A.calc(wms, [{ rack: "F-12", val: "1" }], racks, "-3").err, /QAD tidak valid/); assert.match(A.calc(wms, [{ rack: "F-12", val: "1" }], racks, "abc").err, /QAD tidak valid/);
assert.deepEqual([A.dcSummary({ qad: 5000, lines: [{ rack: "A", sys: 1, act: 2 }] }).sys, A.dcSummary({ qad: 5000, lines: [{ rack: "A", sys: 1, act: 2 }] }).diff], [5000, -4998], "ringkasan memakai QAD manual");
assert.equal(A.dcSummary({ lines: [{ rack: "A", sys: 1, act: 2 }] }).sys, 1, "data lama tanpa qad: jumlah sistem rak");
/* 5. validasi: lokasi dobel, kosong, jumlah negatif/bukan angka */
assert.match(A.calc(wms, [{ rack: "F-12", val: "1" }, { rack: "f-12", val: "2" }], racks).err, /dobel/);
assert.match(A.calc(wms, [{ rack: "", val: "1" }], racks).err, /kode lokasi/);
assert.match(A.calc(wms, [{ rack: "F-12", val: "-1" }], racks).err, /tidak valid/);
assert.match(A.calc(wms, [{ rack: "F-12", val: "abc" }], racks).err, /tidak valid/);
assert.equal(A.calc(wms, [{ rack: "F-12", val: "12,5" }], racks).lines[0].act, 12.5, "koma desimal");
/* 6. item tidak ada di WMS: sys 0, semua hitungan jadi + */
r = A.calc({}, [{ rack: "Z-01", val: "9" }], racks); assert.equal(r.sys, 0); assert.equal(r.diff, 9);
/* 7. merge: yang `m` terbaru menang; dibatalkan dibuang; urut terbaru dulu */
const m = J(A.mergeDc([{ id: "1", t: "2026-12-05T01:00:00Z", m: 1, up: 0 }, { id: "2", t: "2026-12-05T02:00:00Z", m: 1 }], [{ id: "1", t: "2026-12-05T01:00:00Z", m: 5, up: 99 }, { id: "2", t: "2026-12-05T02:00:00Z", m: 7, del: 1 }]));
assert.deepEqual(m.map((x) => [x.id, x.up]), [["1", 99]]);
assert.equal(A.validDc({ id: "a", t: "2026-12-05T01:00:00Z", sku: "A", lines: [{ rack: "F", sys: 1, act: 2 }] }), true); assert.equal(A.validDc({ id: "a", t: "x", sku: "A", lines: [] }), false); assert.equal(A.validDc(null), false);
/* 8. bukti acak: setelah adjustment, stok WMS tiap lokasi == fisik; tanpa Qty 0 */
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296); const ri = (n) => Math.floor(rnd() * n);
let barisTotal = 0;
for (let k = 0; k < 4000; k++) {
  const rk = {}, nR = 1 + ri(6); for (let i = 0; i < nR; i++) rk["R" + i] = { area: "A", status: "", items: [{ s: "S", n: "s", q: ri(60) }] };
  const w = A.wmsOf(rk, "S"), rows = Object.keys(w).filter(() => rnd() < 0.85).map((x) => ({ rack: x, val: rnd() < 0.5 ? String(w[x]) : String(ri(70)) }));
  if (rnd() < 0.3) rows.push({ rack: "NEW" + ri(3), val: String(ri(30)) });
  const q = A.calc(w, rows, rk); if (q.err) continue;
  const ch = { id: String(k), sku: "S", lines: J(q.lines).map((l) => ({ rack: l.rack, sys: l.sys, act: l.act })) }, o = A.dcBuild([ch], C, T);
  const stok = { ...w }; o.st.forEach((x) => { assert.notEqual(x[6], 0, "tanpa Qty 0"); stok[x[3]] = (stok[x[3]] || 0) + x[6]; barisTotal++; });
  q.lines.forEach((l) => assert.equal(Math.round(((stok[l.rack] || 0) - l.act) * 1e6), 0, `stok akhir ${l.rack} == fisik`));
  assert.equal(o.st.length, q.lines.filter((l) => l.diff !== 0).length, "lokasi tanpa selisih tidak ditulis");
}
/* 9. siklus bulanan + rekap */
const L = (rack, sys, act) => ({ rack, sys, act });
const mk = (id, sku, t, pic, lines, o = {}) => ({ id, sku, item: "Item " + sku, t, pic, name: pic.toUpperCase(), lines, w: 1, m: 1, ...o });
assert.equal(A.monthKey("2026-12-15T05:00:00"), "2026-12"); assert.equal(A.shiftMonth("2026-12", 1), "2027-01"); assert.equal(A.shiftMonth("2026-01", -1), "2025-12"); assert.equal(A.shiftMonth("2026-03", -1), "2026-02");
assert.match(A.monthLabel("2026-11"), /November 2026/);
assert.equal(A.daysLeft(new Date(2026, 11, 31)), 1); assert.equal(A.daysLeft(new Date(2026, 11, 1)), 31); assert.equal(A.daysLeft(new Date(2026, 1, 10)), 19);
const list = [
  mk("a", "S1", "2026-11-10T03:00:00", "p1", [L("A", 10, 10)]),                              /* sesuai */
  mk("b", "S2", "2026-11-11T03:00:00", "p1", [L("A", 10, 8), L("B", 5, 5)]),                  /* selisih −2 */
  mk("c", "S3", "2026-11-12T03:00:00", "p2", [L("A", 10, 12), L("B", 5, 3)]),                  /* total 0, lokasi beda */
  mk("d", "S4", "2026-11-13T03:00:00", "p2", [L("A", 0, 7)]),                                  /* +7 */
  mk("e", "S2", "2026-11-20T03:00:00", "p2", [L("A", 10, 10), L("B", 5, 5)], {}),              /* DC ulang S2: menggantikan b */
  mk("f", "S5", "2026-11-14T03:00:00", "p1", [L("A", 3, 0)], { del: 1 }),                       /* dibatalkan */
  mk("g", "S6", "2026-12-02T03:00:00", "p1", [L("A", 4, 1)]),                                  /* bulan lain */
];
list[1].sup = "e";
let rc = J(A.recap(list, "2026-11"));
assert.deepEqual([rc.n, rc.ok, rc.lokasi, rc.selisih], [4, 2, 1, 1], "S1 sesuai, S2 (ulang) sesuai, S3 lokasi beda, S4 selisih; dibatalkan dan digantikan tidak dihitung");
assert.deepEqual([rc.plus, rc.minus, rc.net, rc.abs], [7, 0, 7, 7]); assert.deepEqual(rc.items.map((x) => x.id)[0], "d", "urut selisih terbesar dulu");
assert.deepEqual(rc.perPic.map((x) => [x.pic, x.n, x.selisih, x.net]), [["p1", 1, 0, 0], ["p2", 3, 1, 7]]);
assert.equal(J(A.recap(list, "2026-12")).minus, -3); assert.equal(J(A.recap(list, "2027-01")).n, 0);
assert.equal(A.stateOf(list[2]), "lokasi"); assert.equal(A.stateOf(list[3]), "selisih"); assert.equal(A.stateOf(list[0]), "ok");
assert.equal(A.lastOf(list, "S2", "2026-11").id, "e", "DC terbaru item untuk peringatan DC ulang"); assert.equal(A.lastOf(list, "S9", "2026-11"), undefined);
assert.equal(A.needsAdj(list[1]), false, "yang digantikan tidak masuk antrean adjustment"); assert.equal(A.needsAdj(list[2]), true); assert.equal(A.needsAdj(list[4]), false, "DC ulang yang sesuai tanpa adjustment");
/* item sama dua kali tanpa tanda `sup` (kirim offline): yang terbaru dipakai */
assert.equal(J(A.recap([mk("x", "Q", "2026-11-01T03:00:00", "p1", [L("A", 1, 0)]), mk("y", "Q", "2026-11-02T03:00:00", "p1", [L("A", 1, 1)])], "2026-11")).ok, 1);
console.log(`Tes DC LULUS (7 contoh + siklus bulanan/rekap + 4.000 DC acak, ${barisTotal} baris adjustment: stok akhir == fisik)`);
