/* Tes paritas: fungsi bisnis TypeScript dibandingkan dengan <script> aplikasi HTML asli. */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";

const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const html = readFileSync(resolve(web, "../SO_Rak_WMS (1).html"), "utf8");
const script = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>")).replace("loadLocal();save();render();connect();", "");
const bundle = require(resolveDep("esbuild")).buildSync({ entryPoints: [resolve(web, "tests/logic-entry.ts")], bundle: true, write: false, format: "iife", globalName: "APP" }).outputFiles[0].text;

let NOW = Date.parse("2026-11-28T12:00:00+07:00");
class FDate extends Date { constructor(...a) { a.length ? super(...a) : super(NOW); } static now() { return NOW; } }
const el = () => ({ value: "", hidden: true, innerHTML: "", textContent: "", querySelector: () => el(), focus() {} });
const ctx = () => {
  const els = {}, c = { Date: FDate, console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, crypto, TextEncoder, navigator: {}, localStorage: { getItem: () => null, setItem() {} }, window: { scrollTo() {} },
    document: { getElementById: (i) => (els[i] ||= el()), addEventListener() {}, querySelectorAll: () => [], activeElement: null } };
  c.globalThis = c; return vm.createContext(c);
};
const o = ctx(); vm.runInContext(script + "\n;globalThis.APP={D,R,S,normalize,defaultConf,txt,qtyNum,period,allRacks,doneIn,statusOf,missed,alerts,build,remain,identity,cycle,doneList,proc,validEntry,fixEntry,legacyEntry,dirty:()=>{dirtyData();dirtyRacks()},render:()=>{}};render=()=>{dirtyRacks()};uploadArea=()=>{};", o);
const n = ctx(); vm.runInContext(bundle + ";globalThis.APP=APP", n);
const A = o.APP, B = n.APP, J = (x) => JSON.parse(JSON.stringify(x ?? null));
let checks = 0; /* "bantu" (rak dibantu Admin) baru: Admin tidak lagi dihitung "PIC lain", jadi other_lama = other + bantu; sisanya harus identik dengan HTML asli */
const noBantu = (x) => { const j = JSON.parse(JSON.stringify(x ?? null)); const fix = (o) => { if (o && typeof o === "object") { if (typeof o.bantu === "number") { if (typeof o.other === "number") o.other += o.bantu; delete o.bantu; } Object.values(o).forEach(fix); } }; fix(j); return j; };
const same = (a, b, msg) => { checks++; assert.deepStrictEqual(noBantu(b), J(a), msg); };

let seed = 7; const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); }, pick = (l) => l[rnd(l.length)];

/* konfigurasi */
const strip = (c) => J(c);
same(strip(A.defaultConf()), strip(B.defaultConf()), "defaultConf");
const junk = [null, 0, 1, -3, "", "x", "constructor", "__proto__", "A1", "2026-01-31", "25:99", true, [], {}, 99.5];
for (let i = 0; i < 1500; i++) {
  const c = J(A.defaultConf());
  c.people.push({ id: pick(junk), name: pick(junk), role: pick(junk), pin: pick(junk) });
  c.areas.push({ code: pick(junk), master: pick(junk), pic: pick(junk), moves: pick(junk) });
  c.sched.push({ id: pick(["s1", "bad id", "x"]), freq: pick(["harian", "bulanan", "constructor"]), weekStart: pick(junk), weekday: pick(junk), monthDay: pick(junk), time: pick(junk), warn: pick(junk), who: pick(junk), target: { mode: pick(["rak", "z"]), val: pick(junk) } });
  c.primary = pick(junk); c.adj = pick([c.adj, { site: pick(junk) }, null]); c.racks = { [pick(["A1-01-A", "z"])]: { area: pick(junk), off: pick(junk) } };
  c[pick(["rev", "strict", "sched", "racks", "x"])] = pick(junk);
  let a, b, ea, eb; try { a = A.normalize(J(c)); } catch (e) { ea = e.constructor.name; } try { b = B.normalize(J(c)); } catch (e) { eb = e.constructor.name; }
  same(ea, eb, "normalize error " + i); same(a, b, "normalize " + i);
}
/* parser */
const atoms = ["1", "2", "0", ",", ".", ";", "\t", '"', "\n", "\r\n", " ", "a", "-", "Rak", "﻿"];
for (let i = 0; i < 4000; i++) { const s = Array.from({ length: rnd(18) }, () => pick(atoms)).join(""); same(A.txt(s), B.txt(s), "txt " + JSON.stringify(s)); same(A.qtyNum(s), B.qtyNum(s), "qty " + JSON.stringify(s)); }
/* jadwal */
for (let i = 0; i < 3000; i++) {
  const s = { freq: pick(["harian", "mingguan", "bulanan", "sekali"]), weekStart: rnd(7), weekday: rnd(7), time: pick(["00:00", "17:00", "23:59"]), monthDay: 1 + rnd(31), startDate: pick(["", "2026-02-28"]), dueDate: pick(["", "2026-12-31"]), since: pick([0, NOW]) };
  A.D.installed = B.D.installed = NOW - 864e5; const t = Date.parse("2025-01-01") + rnd(900) * 864e5 + rnd(864e5); same(A.period(s, t), B.period(s, t), "period");
}
/* skenario penuh: status, notifikasi, hasil adjustment, peran */
const people = () => A.defaultConf().people.map((p) => p.id);
for (let i = 0; i < 250; i++) {
  NOW = Date.parse("2026-11-01T00:00:00+07:00") + rnd(40) * 864e5 + rnd(864e5);
  const conf = J(A.defaultConf()), ids = people();
  conf.sched = [0, 1, 2].map((k) => ({ ...conf.sched[0], id: "s" + k, name: "J" + k, freq: pick(["harian", "mingguan", "bulanan", "sekali"]), dueDate: "2026-11-20", since: pick([0, NOW - 40 * 864e5]), warn: pick([0, 24, 500]), who: pick([[], [ids[2]], [ids[3], ids[4]]]), target: pick([{ mode: "persen", val: 50 }, { mode: "rak", val: 2 }, { mode: "persen", val: 100 }]), active: pick([true, true, false]) }));
  conf.primary = "s" + rnd(3);
  conf.areas[1].moves = [{ t: NOW - rnd(20) * 864e5, from: ids[3], to: conf.areas[1].pic }]; conf.areas[4].pic = pick(["", conf.areas[4].pic]); conf.areas[5].active = pick([true, false]);
  conf.racks = { "A1-09-Z": { area: "A1", off: false, add: true }, "B1-01-A": { area: "B1", off: pick([true, false]), add: false } };
  const racks = {}; for (const a of ["A1", "A2", "B1", "E", "F"]) for (let k = 1; k <= 1 + rnd(4); k++) racks[`${a}-0${k}-A`] = { area: a, status: "", items: [{ s: "10" + k, n: "N", q: rnd(9) }] };
  const log = Array.from({ length: rnd(30) }, (_, k) => { const rack = pick(Object.keys(racks)), t = new Date(NOW - rnd(45) * 864e5 - rnd(864e5)).toISOString(), batal = rnd(6) === 0;
    return { id: "e" + k, t, a: batal ? "batal" : "ok", rack, area: racks[rack].area, pic: pick(ids), name: "n", type: pick(["stock", "item"]), from: pick([0, NOW - 7 * 864e5]), rows: batal ? [] : [{ sku: pick(["101", "AB-1"]), name: "x", sys: rnd(5), act: rnd(5), x: rnd(4) === 0 ? 1 : 0 }] }; });
  const who = pick([ids[0], ids[1], ids[2], ids[3], ""]), S = { per: rnd(2), hpic: pick(["", ids[2]]) };
  for (const X of [A, B]) { Object.assign(X.D, { conf: J(conf), racks: J(racks), log: J(log), who, installed: NOW - 60 * 864e5 }); Object.assign(X.S, S); X.dirty(); }
  same(A.identity(), B.identity(), "identity"); same(A.allRacks(), B.allRacks(), "allRacks");
  same(A.alerts(""), B.alerts(""), "alerts"); same(A.alerts(ids[2]), B.alerts(ids[2]), "alerts pic");
  for (const s of conf.sched) for (const p of ids.slice(2, 8)) { const x = A.statusOf(s, p), y = B.statusOf(s, p); same(x, y, "statusOf"); same(A.remain(x), B.remain(y), "remain"); same(A.missed(s, p), B.missed(s, p), "missed"); }
  if (A.identity().p) { same(A.doneList(), B.doneList(), "doneList"); /* build(): logika 2 tahap sengaja berbeda dari HTML lama untuk rak tipe Item (lihat docs/ADJUSTMENT_LOGIC.md, diuji di tests/adjust.mjs). Skenario tanpa rak Item tetap harus identik. */
    if (!A.doneList().some(([, d]) => d.type === "item")) { B.S.batch = "all"; const a = A.build(), b = B.build(), nr = (l) => l.map((r) => { const c = r.slice(); c[3] = String(c[3]).replace(/-([A-Za-z])$/, "$1"); return c; }); /* HTML lama menghapus tanda hubung rak; versi baru memakai kode rak apa adanya (WMS) */ same({ st: nr(a.st), n0: nr(a.n0), cs: a.cs, ci: a.ci }, { st: nr(b.st), n0: nr(b.n0), cs: b.cs, ci: b.ci }, "build"); same([], a.n1, "build: berkas ke-3 versi lama kosong tanpa rak Item"); } }
}
/* import */
const rowsets = [
  [["Rak", "Area", "Kode Item", "Nama Item", "Onhand", "Status", "Aging", "Sinyal", "Booking Susun", "Booking Muat"], ["a1-01-a", "", "111", "Pipa", "1.234", "ok", "3", "Merah", "1", ""], ["A2-01-A", "A2", "222", "", "12,5", "", "", "", "", ""], ["ZZ-1", "", "3", "x", "1", "", "", "", "", ""], ["B1-02-B", "B1", "", "", "", "kosong", "", "", "", ""]],
  [["x"], ["y"]], [["Rak", "Nama"]], [["judul"], ["RAK", "Kode Item", "Onhand"], ["E-01-A", "9", 7]], [["Rak", "Kode Item", "Onhand"], ["QQ", "1", "1"]],
];
for (const who of ["admin", "p_wirja"]) for (const rows of rowsets) {
  for (const X of [A, B]) { Object.assign(X.D, { conf: J(A.defaultConf()), racks: { "A1-77-A": { area: "A1", status: "", items: [] } }, rackUpd: {}, names: {}, log: [], who }); X.S.msg = ""; X.dirty(); X.proc(J(rows)); }
  same(A.D.racks, B.D.racks, "proc racks"); same(A.D.names, B.D.names, "proc names");
  same(A.S.msg.replace(/<br>/g, "\n").replace(/<\/?b>/g, "**"), B.S.msg, "proc msg");
}
console.log(`Paritas logika LULUS: ${checks} perbandingan identik`);
