/* Dashboard: tren akurasi per bulan (Item & Bin) + Pareto per area/item. Angka dihitung dari hasil SO terakhir tiap rak per bulan.
   Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const now = new Date(), at = (back) => (back ? new Date(now.getFullYear(), now.getMonth() - back, 15, 12) : new Date(now.getTime() - 5000)).toISOString();
const R = (a, i) => `${a}-0${i}-A`, rk = (a) => ({ area: a, status: "", items: [{ s: "1001", n: "Brg", q: 10 }] });
const row = (sku, sys, act) => ({ sku, name: "Barang " + sku, sys, act, x: 0 });
const e = (id, back, a, i, rows) => ({ id, t: at(back), a: "ok", rack: R(a, i), area: a, pic: a === "A1" ? "p_a" : "p_b", name: a === "A1" ? "Andi" : "Budi", type: "stock", rows, s: 1 });
const okR = () => [row("1001", 10, 10)];
const racks = {}; for (const a of ["A1", "B1"]) for (let i = 1; i <= 4; i++) racks[R(a, i)] = rk(a);
const log = [
  ...[1, 2, 3, 4].map((i) => e("m2a" + i, 2, "A1", i, okR())),
  ...[1, 2, 3, 4].map((i) => e("m1a" + i, 1, "A1", i, okR())), e("m1b1", 1, "B1", 1, okR()), e("m1b2", 1, "B1", 2, okR()), e("m1b3", 1, "B1", 3, [row("1001", 10, 7)]), e("m1b4", 1, "B1", 4, [row("2002", 3, 0)]),
  e("c1", 0, "A1", 1, okR()), e("c2", 0, "A1", 2, [row("1001", 10, 8)]), e("c3", 0, "B1", 1, [row("1001", 5, 0)]), e("c4", 0, "B1", 2, [row("2002", 3, 0)]),
];
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }, { code: "B1", master: 0, pic: "p_b", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_b", "Budi", "pic"), person("p_adm", "Boss", "admin")], racks: {}, sched: [] }, racks, rackUpd: {}, names: {}, who: "p_adm", hist: [], log };
(async () => {
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  for (const [vw, w, h] of [["desktop", 1280, 900], ["wide", 1600, 1000], ["hp", 390, 844]]) {
    const p = await (await browser.newContext({ viewport: { width: w, height: h }, timezoneId: "Asia/Jakarta" })).newPage(); p.setDefaultTimeout(8000);
    const errs = []; p.on("pageerror", (x) => errs.push(x.message));
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
    await p.goto("https://app.test/"); await p.waitForSelector("#nav", { timeout: 15000 }).catch(async () => { await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); });
    const nav = p.locator('#nav [data-tab="dash"]:visible'); if (await nav.count()) await nav.first().click(); else { await p.click('header [data-act="menu"]'); await p.waitForTimeout(300); await p.click('#drawer [data-tab="dash"]'); }
    await p.waitForSelector('[data-trend="sec"]');
    const cells = async (k) => (await p.locator(`#trend-table [data-month="${k}"] td`).allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
    const key = (back) => { const d = new Date(now.getFullYear(), now.getMonth() - back, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
    assert.equal(await p.locator("#trend-table tbody tr").count(), 3, `${vw}: 3 bulan (mulai dari bulan hasil pertama)`);
    assert.deepEqual((await cells(key(2))).slice(1), ["4/8", "50% –", "50% –"], `${vw}: bulan pertama tanpa pembanding`);
    assert.deepEqual((await cells(key(1))).slice(1), ["8/8", "87.5% ▲ +37,5 poin", "75% ▲ +25 poin"], `${vw}: bulan ke-2 naik`);
    assert.deepEqual((await cells(key(0))).slice(1), ["4/8", "25% ▼ -62,5 poin", "12.5% ▼ -62,5 poin"], `${vw}: bulan ini turun`);
    ok(`${vw}: tabel bulan ke bulan: persen, rak dicek, selisih poin`);
    assert.equal(await p.locator('[data-trend="chart"]').count(), 1); assert.match(await p.locator('[data-trend="chart"]').getAttribute("aria-label"), /Item 87.5%, Bin 75%/); ok(`${vw}: grafik tren (ada teks alternatif)`);
    /* Pareto bulan ini (Bin): B1 2 rak, A1 1 rak; item 1001 (2 rak), 2002 (1 rak) */
    const par = async (id) => (await p.locator(`#${id} [data-pareto]`).allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
    let a = await par("pareto-area"); assert.match(a[0], /Area B1 Budi 2 rak dari 2 rak dicek kumulatif 66,7%/); assert.match(a[1], /Area A1 Andi 1 rak.*kumulatif 100%/);
    let it = await par("pareto-item"); assert.match(it[0], /Barang 1001 1001 2 rak selisih 7 Btg kumulatif 66,7%/); assert.match(it[1], /Barang 2002 2002 1 rak.*kumulatif 100%/); ok(`${vw}: Pareto per area dan per item terurut + kumulatif`);
    await p.getByText("Kesesuaian Item", { exact: true }).last().click(); await p.waitForTimeout(200);
    a = await par("pareto-area"); assert.equal(a.length, 1); assert.match(a[0], /Area B1.*2 rak/); ok(`${vw}: dasar Pareto Item`);
    await p.selectOption("#pareto-month", key(1)); await p.waitForTimeout(200); a = await par("pareto-area"); assert.match(a[0], /Area B1.*1 rak/); ok(`${vw}: Pareto mengikuti bulan terpilih`);
    /* tata letak: layar lebar (>=1440px) = grid berdampingan dan wadah melebar; di bawahnya tetap bertumpuk */
    const box = async (sel) => p.locator(sel).first().boundingBox(), kA = await box("#kpi-all"), kS = await box("#kpi-sum"), pA = await box("#pareto-area"), pI = await box("#pareto-item"), dy = await box("#kpi-daily"), tr = await box("#trend-card"), dt = await box("#kpi-area");
    if (vw === "wide") {
      assert.ok(Math.abs(kA.y - kS.y) < 6 && kS.x > kA.x + kA.width - 2, "wide: Semua area dan Ringkasan per area berdampingan");
      assert.ok(Math.abs(pA.y - pI.y) < 6 && Math.abs(pA.y - dy.y) < 6 && pI.x > pA.x && dy.x > pI.x, "wide: Pareto area, Pareto item, Perkembangan 7 hari satu baris");
      assert.ok(tr.x > dt.x + 400, "wide: tren di kolom kanan di samping Detail per area");
      assert.ok(kS.x + kS.width > 1450, "wide: wadah melebar melewati 1200px");
    } else { assert.ok(kS.y >= kA.y + kA.height - 2, `${vw}: bertumpuk`); }
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${vw}: tanpa scroll horizontal`);
    await p.locator('[data-trend="sec"]').screenshot({ path: `/tmp/qa/trend-${vw}.png` });
    assert.deepEqual(errs, []); await p.close();
  }
  await browser.close(); console.log("Tes tren bulanan & Pareto LULUS");
})().catch((x) => { console.error(x); process.exit(1); });
