/* Tampilan Hasil per tanggal (Admin): ringkasan per tahap dengan total qty bertanda, seksi Tahap 1/2 dengan tombol Unduh di kepalanya,
   tahap kosong ringkas, penanda 'Upload lebih dulu' hanya pada tanggal terlama, pratinjau bertahap, dan tanpa scroll horizontal di 320 px. */
const { chromium } = require("playwright"); const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const BASE = Date.parse("2026-12-10T12:00:00+07:00"), P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const racks = {}, log = []; let n = 0; const R = (sku, name, sys, act, x = 0) => ({ sku, name, sys, act, x });
const E = (rack, area, pic, name, type, rows, back) => { racks[rack] = { area, status: "", items: [] }; n++; log.push({ id: "e" + n, t: new Date(BASE - back * 86400e3 - n * 60000).toISOString(), a: "ok", rack, area, pic, name, type, rows }); };
E("A1-01-A", "A1", "p_a", "Andi", "item", [R("3001", "Selang Spiral 1 inch", 18, 0), R("3002", "Selang Spiral 2 inch", 0, 18, 1), R("3003", "Klem Selang", 50, 44)], 1);
E("A1-02-A", "A1", "p_a", "Andi", "stock", Array.from({ length: 24 }, (_, i) => R(String(7000 + i), "Barang " + i, 10, 9)), 1);
E("B1-01-A", "B1", "p_b", "Budi", "stock", [R("5001", "Paku Beton 2 inch", 120, 118), R("5002", "Paku Beton 3 inch", 80, 85)], 0);
const seed = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }, { code: "B1", master: 0, pic: "p_b", active: true, moves: [] }], people: [P("p_adm", "Boss", "admin"), P("p_a", "Andi", "pic"), P("p_b", "Budi", "pic")] }, racks, names: {}, rackUpd: { A1: 1, B1: 1 }, log };
(async () => {
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  for (const w of [1280, 320]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, hasTouch: w < 800 }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date(BASE)); await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, seed);
    await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
    await p.evaluate(() => document.querySelector('#nav [data-tab="adj"]')?.click()); await p.waitForSelector("[data-tgl]").catch(async () => { await p.getByText("Per tanggal", { exact: true }).click(); await p.waitForSelector("[data-tgl]"); });
    const d1 = "2026-12-09", d0 = "2026-12-10", card = (d) => p.locator(`[data-tgl="${d}"]`);
    assert.equal(await p.locator("[data-tgl]").count(), 2); assert.equal(await p.locator("[data-giliran]").count(), 1); assert.equal(await card(d1).locator("[data-giliran]").count(), 1); if (w > 800) ok("dua tanggal; 'Upload lebih dulu' hanya pada tanggal terlama");
    const r1 = await card(d1).locator("[data-ringkas]").innerText(); assert.match(r1, /Tahap 1 · NOL[\s\S]*1 baris[\s\S]*Keluar -18 Btg/); assert.match(r1, /Tahap 2 · Stock[\s\S]*26 baris[\s\S]*\+18 \/ -30[\s\S]*bersih -12 Btg/, "T2: +18 (item baru) dan -24 -6 = -30");
    const r0 = await card(d0).locator("[data-ringkas]").innerText(); assert.match(r0, /Tahap 1 · NOL[\s\S]*0 baris[\s\S]*Dilewati/); assert.match(r0, /2 baris[\s\S]*\+5 \/ -2[\s\S]*bersih \+3 Btg/); if (w > 800) ok("ringkasan: Tahap 1 keluar −18; Tahap 2 tambah +18, kurang −30, bersih −12; tanggal kedua +5 / −2");
    assert.match(await card(d0).locator('[data-seksi$=":n0"]').innerText(), /Kosong[\s\S]*Tidak ada baris, tahap ini dilewati/); assert.equal(await card(d0).locator(`[data-dl="${d0}:n0"]`).count(), 0, "tahap kosong tanpa tombol");
    assert.equal(await card(d1).locator(`[data-seksi="${d1}:st"] .tr`).count(), 10, "pratinjau mulai dari 10 baris"); await card(d1).locator(`[data-act="more-${d1}:st"]`).click(); assert.equal(await card(d1).locator(`[data-seksi="${d1}:st"] .tr`).count(), 26); assert.equal(await card(d1).locator(`[data-act="more-${d1}:st"]`).count(), 0); if (w > 800) ok("pratinjau 26 baris: 10 lalu 'Tampilkan 16 lagi' → 26; tahap kosong ringkas tanpa tombol");
    assert.equal(await card(d1).locator('[data-cocok="ya"]').count(), 1); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${w}px tanpa scroll horizontal`);
    assert.deepEqual(errs, []); await ctx.close(); }
  ok("320 px: tanpa scroll horizontal"); await browser.close(); console.log("Tes tampilan Hasil per tanggal LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
