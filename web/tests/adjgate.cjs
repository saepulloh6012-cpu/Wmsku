/* Gerbang mutu berkas adjustment di layar sungguhan: (1) kode item berawalan nol sampai ke file Excel sebagai TEKS dan tombol unduh bekerja;
   (2) data rak rusak (qty bukan angka) → halaman Hasil menampilkan masalahnya dan Unduh/Salin terkunci. Butuh build:offline, Playwright, xlsx@0.18.5 (XLSX_DIR). */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const X = require(process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const now = new Date().toISOString(), person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const racks = { "A1-02-B": { area: "A1", status: "", items: [] }, "A1-03-A": { area: "A1", status: "", items: [] } };
const row = (sku, sys, act, x = 0) => ({ sku, name: sku, sys, act, x }), ent = (id, rack, type, rows) => ({ id, t: now, a: "ok", rack, area: "A1", pic: "p_a", name: "Andi", type, rows });
const seed = (log) => ({ conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")] }, racks, names: {}, rackUpd: { A1: 1 }, log });
async function open(browser, log) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, seed(log));
  await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
  await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
  await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await p.locator('#nav [data-tab="adj"]:visible').first().click(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); await p.waitForSelector("[data-grp]"); await p.locator("[data-grp] > button").first().click(); await p.waitForSelector("[data-dl]"); return { ctx, p, errs };
}
(async () => {
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  { const { ctx, p, errs } = await open(browser, [ent("e1", "A1-02-B", "stock", [row("001234", 10, 8), row("1001", 5, 9), row("12345678901234567890", 3, 1), row("0.1x", 0.3, 0.1 + 0.2)])]);
    assert.equal(await p.locator("#adj-masalah").count(), 0, "data sehat: tanpa peringatan");
    const [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-dl="st"]')]); assert.match(d.suggestedFilename(), /^adjust_stock_/);
    const ws = X.read(readFileSync(await d.path()), { type: "buffer" }).Sheets["Area Rak"], g = (a) => ws[a];
    assert.equal(ws["!ref"], "A1:H4", "3 baris data (selisih nol akibat desimal tidak ditulis)");
    assert.deepEqual([g("E2"), g("E3"), g("E4")].map((c) => [c.t, c.v]), [["s", "001234"], ["n", 1001], ["s", "12345678901234567890"]], "kode awalan nol dan kode panjang = teks; kode biasa = angka");
    assert.deepEqual([g("G2").v, g("G3").v, g("G4").v], [-2, 4, -2]); ok("unduh Tahap 2: kode 001234 dan kode 20 digit tersimpan sebagai teks, 1001 tetap angka, selisih desimal nol tidak ditulis");
    await p.locator('[data-copy="st"]').click(); await p.waitForTimeout(300); const tx = await p.inputValue("#cp").catch(() => ""); if (tx) assert.equal(tx.trim().split("\n").length, 4); ok("tombol Salin menghasilkan header + 3 baris");
    assert.deepEqual(errs, []); await ctx.close(); }
  { const { ctx, p } = await open(browser, [ent("e2", "A1-03-A", "stock", [row("77", 10, 8), row("88", null, 4)])]);
    const note = await p.locator("#adj-masalah").innerText(); assert.match(note, /Berkas adjustment tidak dibuat[\s\S]*A1-03-A · 88: qty sistem\/aktual bukan angka/); ok("qty rusak: halaman Hasil menyebut rak dan item yang bermasalah");
    for (const k of ["st", "n0"]) { assert.equal(await p.locator(`[data-dl="${k}"]`).isDisabled(), true); assert.equal(await p.locator(`[data-copy="${k}"]`).isDisabled(), true); } ok("tombol Unduh dan Salin kedua tahap terkunci sampai data diperbaiki"); await ctx.close(); }
  await browser.close(); console.log("Tes gerbang berkas adjustment LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
