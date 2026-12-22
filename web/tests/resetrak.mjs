/* Reset Rak (logika): hasil lama yang direset tetap ikut di simpanan lamanya (batches), rak kembali belum SO, hasil baru terpisah. */
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const out = require(resolveDep("esbuild")).buildSync({ stdin: { contents: `export * from "./src/domain/derive.ts"; export * from "./src/domain/config.ts"; export { D, S, dirty } from "./src/store/state.ts";`, resolveDir: web, loader: "ts" }, bundle: true, write: false, format: "cjs", platform: "node", define: { __DEMO_ON__: "false" } }).outputFiles[0].text;
const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }; globalThis.matchMedia = () => ({ matches: false });
const m = { exports: {} }; new Function("module", "exports", "require", out)(m, m.exports, require);
const { D, S, dirty, defaultConf, batches, curDone, saves, entries } = m.exports;
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const conf = defaultConf(); conf.people = [P("adm", "Admin", "admin"), P("p1", "Andi", "pic")]; conf.areas = [{ code: "A1", master: 2, pic: "p1", active: true, moves: [] }];
conf.sched = [{ id: "w", name: "W", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }]; conf.primary = "w";
D.conf = conf; D.who = "adm"; D.racks = { "A1-01": { area: "A1", status: "", items: [{ s: "1", n: "x", q: 10 }] }, "A1-02": { area: "A1", status: "", items: [{ s: "2", n: "y", q: 10 }] } };
const ok = (id, rack, t) => ({ id, t, a: "ok", rack, area: "A1", pic: "p1", name: "Andi", type: "stock", rows: [{ sku: "1", name: "x", sys: 10, act: 8, x: 0 }], s: 0 });
const real = Date.now; Date.now = () => Date.parse("2026-12-01T03:00:00Z"); const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [Date.now()])); } static now() { return Date.parse("2026-12-01T03:00:00Z"); } };
D.log = [ok("o1", "A1-01", "2026-12-01T01:00:00.000Z"), ok("o2", "A1-02", "2026-12-01T01:05:00.000Z"), { id: "sm", t: "2026-12-01T01:10:00.000Z", a: "simpan", rack: "", area: "", pic: "p1", name: "Andi", rows: [], ids: ["o1", "o2"], upd: { A1: 1 }, s: 0 }]; dirty();
assert.deepEqual(Object.keys(curDone()).sort(), ["A1-01", "A1-02"]); assert.equal(batches().items[0].list.length, 2);
/* reset A1-01 (seperti store/resetRak.ts) */
D.log.push({ id: "b1", t: "2026-12-01T02:00:00.000Z", a: "batal", rack: "A1-01", area: "A1", pic: "adm", name: "Admin", rows: [], from: Date.parse("2026-11-29T17:00:00Z"), rs: 1, ids: ["o1"], s: 0 }); dirty();
assert.deepEqual(Object.keys(curDone()), ["A1-02"], "A1-01 kembali belum SO");
let b = batches(); assert.deepEqual(b.items[0].list.map(([c]) => c), ["A1-01", "A1-02"], "hasil lama A1-01 tetap di simpanannya"); assert.equal(b.items[0].list[0][1].id, "o1");
/* batal biasa (tanpa rs) tetap membuang hasilnya dari simpanan, seperti aturan lama */
D.log.push({ id: "b2", t: "2026-12-01T02:01:00.000Z", a: "batal", rack: "A1-02", area: "A1", pic: "adm", name: "Admin", rows: [], from: Date.parse("2026-11-29T17:00:00Z"), s: 0 }); dirty();
b = batches(); assert.deepEqual(b.items[0].list.map(([c]) => c), ["A1-01"], "batal biasa tidak dipertahankan");
/* SO ulang A1-01: hasil baru masuk daftar baru (belum disimpan), hasil lama tetap di simpanan lama */
D.log.push(ok("o3", "A1-01", "2026-12-01T02:30:00.000Z")); dirty();
b = batches(); assert.deepEqual(b.fresh.map(([, e]) => e.id), ["o3"], "hasil baru belum disimpan"); assert.deepEqual(b.items[0].list.map(([, e]) => e.id), ["o1"], "hasil lama tetap di simpanan lama");
assert.equal(saves().length, 1); assert.equal(entries().length, 6);
Date.now = real; console.log("Tes Reset Rak (logika) LULUS");
