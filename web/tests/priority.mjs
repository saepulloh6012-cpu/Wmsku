/* Prioritas SO (logika): skor dan urutan rak berisiko. */
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const out = require(resolveDep("esbuild")).buildSync({ stdin: { contents: `export * from "./src/domain/derive.ts"; export * from "./src/domain/config.ts"; export * from "./src/domain/priority.ts"; export { D, S, dirty } from "./src/store/state.ts";`, resolveDir: web, loader: "ts" }, bundle: true, write: false, format: "cjs", platform: "node", define: { __DEMO_ON__: "false" } }).outputFiles[0].text;
const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }; globalThis.matchMedia = () => ({ matches: false });
const m = { exports: {} }; new Function("module", "exports", "require", out)(m, m.exports, require);
const { D, dirty, defaultConf, priorities, tierOf, W } = m.exports;
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const conf = defaultConf(); conf.people = [P("adm", "Admin", "admin"), P("p1", "Andi", "pic")]; conf.areas = [{ code: "A1", master: 2, pic: "p1", active: true, moves: [] }];
conf.sched = [{ id: "w", name: "W", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }]; conf.primary = "w";
D.conf = conf; D.who = "adm"; const mk = (q) => ({ area: "A1", status: "", items: [{ s: "1", n: "x", q }] }); D.racks = { "A1-01": mk(10), "A1-02": mk(10), "A1-03": mk(10), "A1-04": mk(100), "A1-05": mk(10), "A1-06": mk(10) };
const NOW = Date.parse("2026-12-01T03:00:00Z"), ago = (d) => new Date(NOW - d * 86400000).toISOString();
const ok = (id, rack, d, act) => ({ id, t: ago(d), a: "ok", rack, area: "A1", pic: "p1", name: "Andi", type: "stock", rows: [{ sku: "1", name: "x", sys: 10, act, x: 0 }], s: 0 });
const batal = (id, rack, d, rs) => ({ id, t: ago(d), a: "batal", rack, area: "A1", pic: "adm", name: "Admin", rows: [], from: NOW - 400 * 86400000, ...(rs ? { rs: 1, ids: [] } : {}), s: 0 });
D.log = [
  ok("a", "A1-01", 120, 8), ok("b", "A1-01", 60, 9), ok("c", "A1-01", 3, 7),   /* selisih 3x, terakhir selisih */
  ok("d", "A1-02", 1, 10),                                                      /* sesuai kemarin */
  ok("e", "A1-04", 45, 10),                                                     /* sesuai 45 hari lalu, stok terbesar */
  ok("f", "A1-05", 10, 5), batal("g", "A1-05", 9),                              /* batal biasa: dianggap belum pernah */
  ok("h", "A1-06", 5, 6), batal("i", "A1-06", 4, true),                         /* reset rak: hasil lama tetap riwayat */
]; dirty();
const PR = priorities(NOW), by = Object.fromEntries(PR.map((p) => [p.code, p]));
assert.deepEqual(PR.map((p) => p.code), ["A1-01", "A1-06", "A1-04", "A1-03", "A1-05", "A1-02"], "urutan skor, seri diurut nama");
assert.deepEqual(PR.map((p) => p.score), [63, 47, 34, 27, 27, 2]);
assert.deepEqual(PR.map((p) => p.tier), ["tinggi", "sedang", "rendah", "rendah", "rendah", "rendah"]);
assert.equal(by["A1-01"].nMis, 3); assert.equal(by["A1-01"].lastMis, true); assert.ok(by["A1-01"].reasons.includes("Selisih pada SO terakhir") && by["A1-01"].reasons.some((r) => /Berulang 3×/.test(r)));
assert.ok(by["A1-03"].reasons.includes("Belum pernah di-SO") && by["A1-03"].days === null, "tanpa riwayat = belum pernah");
assert.ok(by["A1-05"].reasons.includes("Belum pernah di-SO"), "batal biasa membuang hasilnya");
assert.equal(by["A1-06"].lastMis, true, "reset rak mempertahankan hasil lama sebagai riwayat");
assert.ok(by["A1-04"].reasons.includes("Volume stok besar") && by["A1-04"].reasons.some((r) => /45 hari/.test(r)));
assert.deepEqual(by["A1-02"].reasons, ["Tidak ada sinyal risiko"].filter(() => false), "rak sehat tanpa alasan");
assert.equal(W.selisih + W.berulang + W.lama + W.volume, 100, "bobot berjumlah 100");
assert.equal(tierOf(60), "tinggi"); assert.equal(tierOf(59), "sedang"); assert.equal(tierOf(35), "sedang"); assert.equal(tierOf(34), "rendah");
/* peran PIC hanya melihat areanya sendiri */
D.who = "p1"; dirty(); assert.equal(priorities(NOW).length, 6); D.conf.areas[0].pic = "adm"; dirty(); assert.equal(priorities(NOW).length, 0, "PIC bukan pemilik area tidak melihat rak area itu");
console.log("Tes Prioritas SO (logika) LULUS");
