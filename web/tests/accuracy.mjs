/* Analisis akurasi (domain/accuracy.ts): angka harus IDENTIK dengan rumus KPI yang sudah ada (kpi.ts) dan konsisten antar-breakdown.
   Cek: klasifikasi penyebab, akurasi tanpa filter = Semua area, filter Area/PIC, filter sorot tidak mengubah persen, breakdown saling cocok, daftar rak, ekspor. */
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { resolveDep } from "../scripts/deps.mjs";
const web = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const out = require(resolveDep("esbuild")).buildSync({ stdin: { contents: `export * from "./src/domain/accuracy.ts"; export { areaKpi, sumKpi, verdict, itemOk, binOk, rackItemOk } from "./src/domain/kpi.ts";`, resolveDir: web, loader: "ts" }, bundle: true, write: false, format: "cjs", platform: "node" }).outputFiles[0].text;
const m = { exports: {} }; new Function("module", "exports", "require", out)(m, m.exports, require);
const { NO_PIC, causeOf, causesFor, buildRecs, F0, withMetric, statusOf, issueLines, scopeAreas, matchLens, headline, breakdown, rackList, exportRows, isScope, isLens, CAUSES, CAUSE_ITEM, areaKpi, sumKpi, verdict, itemOk, binOk, rackItemOk } = m.exports;
const R = (sku, sys, act, x = 0, name = "Barang " + sku) => ({ sku, name, sys, act, x });

/* 1. klasifikasi penyebab, dan konsisten dengan kpi.ts untuk SEMUA kombinasi */
assert.equal(causeOf(R("1", 5, 0)), "hilang"); assert.equal(causeOf(R("1", 0, 3)), "sistem0"); assert.equal(causeOf(R("1", 0, 3, 1)), "asing"); assert.equal(causeOf(R("1", 5, 3)), "kurang"); assert.equal(causeOf(R("1", 3, 5)), "lebih");
assert.equal(causeOf(R("1", 4, 4)), null); assert.equal(causeOf(R("1", 0, 0)), null); assert.equal(causeOf(R("1", 2.5, 2.4)), "kurang"); assert.equal(causeOf(R("1", 0, 0, 1)), "asing", "barang asing selalu masalah");
for (const sys of [0, 0.5, 1, 7]) for (const act of [0, 0.5, 1, 9]) for (const x of [0, 1]) { const r = R("s", sys, act, x), c = causeOf(r);
  assert.equal(itemOk(r), !c || !CAUSE_ITEM[c], `itemOk konsisten (${sys},${act},${x})`); assert.equal(!(x || act !== sys), c === null, `binOk konsisten (${sys},${act},${x})`); }
assert.deepEqual(causesFor("item"), ["hilang", "sistem0", "asing"]); assert.deepEqual(causesFor("bin"), CAUSES); console.log("  ✓ klasifikasi penyebab konsisten dengan itemOk/binOk untuk semua kombinasi");

/* data acak: 5 area, 3 PIC, master berbeda dari jumlah rak, sebagian rak belum dicek */
let seed = 11; const rd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = (n) => Math.floor(rd() * n);
function world() {
  const picOfMap = { A: "p1", B: "p1", C: "p2", D: "p3", E: "" }, picName = { p1: "Andi", p2: "Budi", p3: "Cici" }, done = {}, rows = [];
  for (const code of "ABCDE") {
    const codes = Array.from({ length: 3 + pick(14) }, (_, i) => `${code}-${String(i + 1).padStart(2, "0")}-A`);
    for (const c of codes) if (pick(5)) { const n = 1 + pick(5); done[c] = { first: 0, e: { id: c, t: "2026-12-01T09:00:00.000Z", a: "ok", rack: c, area: code, pic: picOfMap[code] || "p1", name: "N", rows: Array.from({ length: n }, (_, j) => { const sys = pick(3) ? pick(40) : 0, act = pick(3) ? sys : pick(40); return R(String(100 + pick(12)), sys, act, pick(9) === 0 ? 1 : 0, "Item " + j); }) } }; }
    rows.push({ code, master: pick(3) === 0 ? 0 : codes.length + pick(6) - 2, codes, k: null }); rows[rows.length - 1].k = areaKpi(codes, done, rows[rows.length - 1].master);
  }
  const picOf = (a) => (picOfMap[a] ? { id: picOfMap[a], name: picName[picOfMap[a]] } : null), pid = (a) => picOf(a)?.id || "";
  return { rows, done, picOf, pid, recs: buildRecs(rows, done, picOf) };
}

for (let w = 0; w < 200; w++) {
  const { rows, done, picOf, pid, recs } = world(), all = sumKpi(rows.map((a) => a.k));
  /* 2. tanpa filter: identik dengan "Semua area" (sumKpi + verdict), untuk kedua metrik */
  for (const [metric, ok] of [["item", all.itemOk], ["bin", all.binOk]]) {
    const f = F0(metric), h = headline(scopeAreas(rows, pid, f), metric), v = verdict(ok, all.done, all.total);
    assert.deepEqual([h.p, h.tone, h.ok, h.bad, h.wait, h.k.total, h.k.done], [v.p, v.tone, ok, all.done - ok, v.wait, all.total, all.done], `headline = Semua area (${metric})`);
  }
  /* tiap rak: status dan jumlahnya sama dengan kpi.ts */
  assert.equal(recs.length, all.racks); for (const r of recs) if (r.done) { assert.equal(r.item, rackItemOk(done[r.code].e)); assert.equal(r.bin, binOk(done[r.code].e)); }
  assert.equal(recs.filter((r) => statusOf(r, "item") === "ok").length, all.itemOk); assert.equal(recs.filter((r) => statusOf(r, "bin") === "ok").length, all.binOk); assert.equal(recs.filter((r) => statusOf(r, "item") === "bad").length, all.done - all.itemOk);
  /* 3. filter Area = areaKpi area itu; filter PIC = jumlah area milik PIC itu */
  for (const a of rows) for (const metric of ["item", "bin"]) { const f = { ...F0(metric), areas: [a.code] }, h = headline(scopeAreas(rows, pid, f), metric); assert.deepEqual([h.k.done, h.k.total, h.ok], [a.k.done, a.k.total, metric === "item" ? a.k.itemOk : a.k.binOk], `area ${a.code}`); }
  for (const p of ["p1", "p2", "p3"]) { const mine = rows.filter((a) => pid(a.code) === p), k = sumKpi(mine.map((a) => a.k)), h = headline(scopeAreas(rows, pid, { ...F0("bin"), pic: p }), "bin"); assert.deepEqual([h.k.done, h.k.total, h.ok], [k.done, k.total, k.binOk], `pic ${p}`); }
  { const e = rows.find((a) => a.code === "E"), h = headline(scopeAreas(rows, pid, { ...F0("bin"), pic: NO_PIC }), "bin"); assert.deepEqual([h.k.done, h.k.total, h.ok], [e.k.done, e.k.total, e.k.binOk], "klik 'Tanpa PIC' = area tanpa PIC");
    assert.ok(breakdown("pic", rows, recs, F0("bin"), picOf).some((g) => g.key === NO_PIC && g.label === "Tanpa PIC"), "batang Tanpa PIC ada"); }
  /* 4. filter SOROT tidak mengubah persentase */
  const base = headline(scopeAreas(rows, pid, F0("item")), "item"), lens = { ...F0("item"), status: "bad", cause: "hilang", sku: "105", q: "a-0" };
  assert.deepEqual(headline(scopeAreas(rows, pid, lens), "item").p, base.p, "sorot tidak mengubah akurasi"); assert.equal(isScope(lens), false); assert.equal(isLens(lens), true);
  /* 5. breakdown area/pic: jumlah per-batang = headline; dimensi sendiri dilewati (semua batang tetap tampil) */
  for (const metric of ["item", "bin"]) {
    const f = F0(metric), g = breakdown("area", rows, recs, f, picOf), h = headline(rows, metric);
    assert.equal(g.length, rows.length); assert.equal(g.reduce((n, x) => n + x.head.ok, 0), h.ok); assert.equal(g.reduce((n, x) => n + x.head.k.total, 0), h.k.total); assert.equal(g.reduce((n, x) => n + x.racks, 0), recs.length);
    const gp = breakdown("pic", rows, recs, f, picOf); assert.equal(gp.reduce((n, x) => n + x.head.ok, 0), h.ok); assert.equal(gp.reduce((n, x) => n + x.head.k.total, 0), h.k.total);
    /* area terpilih tidak menyembunyikan area lain di breakdown area; tapi PIC memangkas */
    assert.equal(breakdown("area", rows, recs, { ...f, areas: ["A"] }, picOf).length, rows.length, "batang area tetap lengkap saat satu area dipilih");
    assert.deepEqual(breakdown("area", rows, recs, { ...f, pic: "p1" }, picOf).map((x) => x.key).sort(), ["A", "B"], "PIC memangkas batang area");
    /* urutan: akurasi terendah di atas */ const ps = g.map((x) => x.head.p ?? 101); assert.deepEqual(ps, [...ps].sort((a, b) => a - b));
  }
  /* 6. breakdown penyebab: hitungan rak dan baris sama dengan hitung manual; metrik item tidak memuat qty */
  for (const metric of ["item", "bin"]) {
    const f = F0(metric), g = breakdown("cause", rows, recs, f, picOf), ada = causesFor(metric).filter((c) => recs.some((r) => r.done && issueLines(r, metric).some((l) => l.cause === c)));
    assert.deepEqual(g.map((x) => x.key).sort(), [...ada].sort(), "hanya penyebab yang punya rak (tanpa baris kosong)"); assert.ok(g.every((x) => x.racks > 0));
    { const c0 = causesFor(metric).find((c) => !ada.includes(c)); if (c0) assert.ok(breakdown("cause", rows, recs, { ...f, cause: c0 }, picOf).some((x) => x.key === c0 && x.on), "penyebab terpilih tetap tampil walau 0 rak"); }
    for (const x of g) { const racks = recs.filter((r) => r.done && issueLines(r, metric).some((l) => l.cause === x.key)); assert.equal(x.racks, racks.length); assert.equal(x.lines, racks.reduce((n, r) => n + issueLines(r, metric).filter((l) => l.cause === x.key).length, 0)); }
    /* rak tidak sesuai = gabungan rak yang punya penyebab apa pun pada metrik ini */
    assert.equal(recs.filter((r) => statusOf(r, metric) === "bad").length, new Set(g.flatMap((x) => recs.filter((r) => r.done && issueLines(r, metric).some((l) => l.cause === x.key)).map((r) => r.code))).size);
  }
  /* 7. breakdown item: tiap sku menghitung rak berbeda; klik item lalu daftar rak = rak yang dihitung */
  const gi = breakdown("item", rows, recs, F0("bin"), picOf); for (const x of gi.slice(0, 3)) assert.equal(rackList(rows, recs, { ...F0("bin"), sku: x.key }, pid).length, x.racks);
  /* 8. daftar rak: cakupan + sorot; bermasalah dulu */
  const lst = rackList(rows, recs, F0("item"), pid); assert.equal(lst.length, recs.length); const rank = { bad: 0, wait: 1, ok: 2 }; assert.deepEqual(lst.map((r) => rank[statusOf(r, "item")]), lst.map((r) => rank[statusOf(r, "item")]).sort((a, b) => a - b));
  assert.equal(rackList(rows, recs, { ...F0("item"), status: "bad" }, pid).length, all.done - all.itemOk); assert.equal(rackList(rows, recs, { ...F0("item"), status: "wait" }, pid).length, recs.filter((r) => !r.done).length);
  assert.equal(rackList(rows, recs, { ...F0("item"), areas: ["A", "C"] }, pid).length, recs.filter((r) => ["A", "C"].includes(r.area)).length);
  /* 9. ekspor: satu baris per baris bermasalah, minimal satu baris per rak */
  const ex = exportRows(lst, "bin"); assert.equal(ex.length, lst.reduce((n, r) => n + Math.max(1, issueLines(r, "bin").length), 0)); assert.ok(ex.every((r) => r.length === 12));
}
console.log("  ✓ 200 dunia acak: akurasi tanpa filter = Semua area; filter Area/PIC = areaKpi; sorot tidak mengubah persen");
console.log("  ✓ breakdown Area/PIC/Penyebab/Item saling cocok (jumlah batang = total, dimensi sendiri dilewati, hitungan manual sama)");
console.log("  ✓ daftar rak, urutan bermasalah dulu, jumlah ekspor");

/* 10. ganti metrik membuang penyebab yang tidak berlaku; pencarian teks */
assert.equal(withMetric({ ...F0("bin"), cause: "kurang" }, "item").cause, ""); assert.equal(withMetric({ ...F0("bin"), cause: "hilang" }, "item").cause, "hilang");
const { rows, recs, pid } = world(); const t = recs.find((r) => r.done && r.lines.length), s = { ...F0("bin"), q: t.code.toLowerCase() }; assert.ok(rackList(rows, recs, s, pid).some((r) => r.code === t.code)); assert.equal(rackList(rows, recs, { ...F0("bin"), q: "tidak-ada-xyz" }, pid).length, 0);
assert.equal(matchLens(recs.find((r) => !r.done), { ...F0("item"), status: "bad" }), false); console.log("  ✓ ganti metrik, pencarian teks");
console.log("Tes analisis akurasi LULUS");
