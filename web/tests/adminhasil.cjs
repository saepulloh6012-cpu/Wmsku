/* Halaman Hasil untuk Admin: hasil dikelompokkan per PIC (siapa, tanggal/jam simpan, jumlah rak, selisih), satu kelompok terbuka sekali waktu,
   dan berkas yang diunduh/disalin persis isi kelompok itu (tidak tercampur PIC lain atau hari lain). Butuh: npm run build:offline + Playwright. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const rk = (a, n) => [`${a}-0${n}`, { area: a, status: "", items: [{ s: `${a === "A1" ? 1 : 2}00${n}`, n: `Barang ${a}${n}`, q: 100 }] }];
const ts = (s) => new Date(s + "+07:00").toISOString();
const ok = (id, rack, pic, name, t, act) => ({ id, t: ts(t), a: "ok", rack, area: rack.slice(0, 2), pic, name, type: "stock", rows: [{ sku: "X" + rack, name: "Barang " + rack, sys: 100, act, x: 0 }] });
const LOG = [
  ok("e1", "A1-01", "p1", "Andi", "2026-12-01T08:00", 90), ok("e2", "A1-02", "p1", "Andi", "2026-12-01T08:05", 95),
  { id: "m1", t: ts("2026-12-01T08:15"), a: "simpan", rack: "", area: "", pic: "p1", name: "Andi", rows: [], ids: ["e1", "e2"], upd: { A1: 1 } },
  ok("e3", "A1-03", "adm", "Admin", "2026-12-02T09:00", 80),
  ok("e4", "B1-01", "p2", "Budi", "2026-12-02T10:00", 70), ok("e5", "B1-02", "p2", "Budi", "2026-12-02T10:10", 60),
  { id: "m2", t: ts("2026-12-02T10:30"), a: "simpan", rack: "", area: "", pic: "p2", name: "Budi", rows: [], ids: ["e4"], upd: { B1: 1 } },
];
const SEED = { conf: { people: [P("adm", "Admin", "admin"), P("p1", "Andi", "pic"), P("p2", "Budi", "pic")], racks: {},
  areas: [{ code: "A1", master: 3, pic: "p1", active: true, moves: [] }, { code: "B1", master: 2, pic: "p2", active: true, moves: [] }],
  sched: [{ id: "w", name: "SO Mingguan", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }], primary: "w" },
  racks: Object.fromEntries([rk("A1", 1), rk("A1", 2), rk("A1", 3), rk("B1", 1), rk("B1", 2)]), rackUpd: { A1: 5, B1: 5 }, names: {}, log: LOG, hist: [], who: "", dev: "devA", installed: Date.parse("2026-11-01T00:00:00+07:00") };
(async () => {
  const browser = await chromium.launch(); let n = 0; const ok2 = (m) => { n++; console.log("  ✓ " + m); };
  for (const [tag, w, h] of [["hp", 390, 844], ["tablet", 1024, 768], ["desktop", 1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: tag !== "desktop", timezoneId: "Asia/Jakarta", locale: "id-ID", acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-03T10:00:00+07:00"));
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Admin" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await p.waitForTimeout(200);
    await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await p.locator('#nav [data-tab="adj"]:visible').first().click(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); await p.waitForSelector("[data-pic-group]");
    const tx = (s) => p.locator(s).innerText(), buka = async (key) => { await p.locator(`[data-grp="${key}"] > button`).click(); await p.waitForTimeout(150); };
    /* nama berkas: layar sentuh menampilkan dialog "File siap: <nama>"; desktop memicu unduhan */
    const nama = async (k) => { if (tag === "desktop") { const [d] = await Promise.all([p.waitForEvent("download"), p.click(`[data-dl="${k}"]`)]); return d.suggestedFilename(); } await p.click(`[data-dl="${k}"]`); await p.waitForSelector("#dlgc"); const m = /File siap: (\S+\.xlsx)/.exec(await tx("#dlgc")); await p.click('#dlgc [data-dlg="yes"]'); await p.waitForTimeout(150); return m && m[1]; };
    const salin = async (k) => { await p.click(`[data-copy="${k}"]`); await p.waitForTimeout(250); return (await p.locator("#cp").count()) ? p.inputValue("#cp") : p.evaluate(() => navigator.clipboard.readText()); };

    /* 1. kelompok per PIC, urut nama; tanggal lengkap; tidak ada berkas sebelum memilih */
    assert.equal(await p.locator("#batch").count(), 0); assert.equal(await p.locator("[data-dl]").count(), 0, `${tag}: belum memilih = tanpa berkas`);
    const gs = await p.locator("[data-pic-group]").evaluateAll((e) => e.map((x) => x.getAttribute("data-pic-group"))); assert.deepEqual(gs, ["p1", "p2", "adm"].filter((x) => x !== "adm"), `${tag}: Andi lalu Budi (Admin bukan kelompok)`);
    assert.match(await tx("main"), /5 rak selesai SO · 2 PIC/);
    const a = await tx('[data-pic-group="p1"]'); assert.match(a, /Andi[\s\S]*A1/); assert.match(a, /2 rak sudah disimpan · 1 rak belum disimpan/); assert.match(a, /Disimpan Selasa, 1 Desember 2026.*08[.:]15/); assert.match(a, /2 rak · Stock 2 · Item 0 · Selisih 15 Btg/);
    assert.match(a, /1 rak · Stock 1 · Item 0 · Selisih 20 Btg · 1 dibantu Admin/, `${tag}: rak bantuan Admin masuk kelompok Andi`);
    const b = await tx('[data-pic-group="p2"]'); assert.match(b, /1 rak sudah disimpan · 1 rak belum disimpan/); assert.match(b, /Disimpan Rabu, 2 Desember 2026.*10[.:]30/);
    ok2(`${tag}: kelompok per PIC dengan tanggal lengkap dan ringkasan`);

    /* 2. satu kelompok terbuka; isi berkas persis kelompok itu */
    await buka("m1"); assert.equal(await p.locator('[data-on="1"]').count(), 1); assert.equal(await p.locator("[data-dl]").count(), 2);
    let t = await salin("st"); assert.match(t, /A1-01/); assert.match(t, /A1-02/); assert.doesNotMatch(t, /A1-03|B1-0/, `${tag}: simpanan Andi hanya rak Andi`);
    assert.match(await nama("st"), /^adjust_stock_Andi_2026-12-03_\d{4}\.xlsx$/, `${tag}: nama berkas memuat nama PIC`);
    await buka("new:p1"); assert.equal(await p.locator('[data-on="1"]').count(), 1, `${tag}: membuka kelompok lain menutup yang sebelumnya`);
    t = await salin("st"); assert.match(t, /A1-03/); assert.doesNotMatch(t, /A1-01|A1-02|B1/, `${tag}: Belum disimpan hanya rak itu`);
    await buka("m2"); t = await salin("st"); assert.match(t, /B1-01/); assert.doesNotMatch(t, /B1-02|A1/); assert.match(await nama("st"), /_Budi_/);
    await buka("new:p2"); t = await salin("st"); assert.match(t, /B1-02/); assert.doesNotMatch(t, /B1-01|A1/);
    await buka("all"); t = await salin("st"); for (const c of ["A1-01", "A1-02", "A1-03", "B1-01", "B1-02"]) assert.match(t, new RegExp(c)); assert.match(await tx("main"), /semua PIC[\s\S]*Jangan upload ulang/);
    await buka("all"); assert.equal(await p.locator("[data-dl]").count(), 0, `${tag}: ketuk lagi = menutup`);
    ok2(`${tag}: berkas dan salinan persis isi kelompok yang dipilih`);

    /* 3. filter PIC hanya menampilkan PIC itu */
    await p.getByLabel("Filter PIC").selectOption({ label: "Budi" }); await p.waitForTimeout(200);
    assert.equal(await p.locator("[data-pic-group]").count(), 1); assert.match(await tx("[data-pic-group]"), /Budi/); assert.match(await tx("main"), /2 rak selesai SO · 1 PIC/);
    ok2(`${tag}: filter PIC`);
    assert.deepEqual(errs, [], `${tag}: tanpa galat JS`); await ctx.close();
  }
  await browser.close(); console.log(`Tes Hasil Admin per PIC LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
