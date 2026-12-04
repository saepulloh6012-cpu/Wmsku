/* (adminsave) Admin membantu SO semua rak: Admin boleh SO rak di semua area tanpa bentrok dengan PIC, tetapi progres, KPI, dan file adjustment tetap atas nama
   PIC pemilik area. Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const rk = (area, n) => [`${area}-0${n}`, { area, status: "", items: [{ s: `${area === "A1" ? 1 : 2}00${n}`, n: `Barang ${area}${n}`, q: 100 }] }];
const SEED = {
  conf: { people: [P("adm", "Admin", "admin"), P("p1", "Andi", "pic"), P("p2", "Budi", "pic")], racks: {},
    areas: [{ code: "A1", master: 2, pic: "p1", active: true, moves: [] }, { code: "B1", master: 2, pic: "p2", active: true, moves: [] }],
    sched: [{ id: "w", name: "SO Mingguan", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }], primary: "w" },
  racks: Object.fromEntries([rk("A1", 1), rk("A1", 2), rk("B1", 1), rk("B1", 2)]), rackUpd: { A1: 1, B1: 1 }, names: {}, log: [], hist: [], who: "", dev: "devA", installed: Date.parse("2026-11-01T00:00:00+07:00"),
};
(async () => {
  const browser = await chromium.launch(); let n = 0; const ok = (m) => { n++; console.log("  ✓ " + m); };
  for (const [tag, w, h] of [["hp", 390, 844], ["tablet", 1024, 768], ["desktop", 1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: tag !== "desktop", timezoneId: "Asia/Jakarta", locale: "id-ID" }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-01T10:00:00+07:00"));
    const LIB = readFileSync((process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx") + "/dist/xlsx.full.min.js", "utf8");
    await p.route("**/*", (r) => { const u = r.request().url(); return u === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : u.includes("xlsx") ? r.fulfill({ contentType: "text/javascript", body: LIB }) : r.abort(); });
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    const wait = (ms = 150) => p.waitForTimeout(ms), tx = (s) => p.locator(s).innerText();
    const tab = async (k) => { const nav = p.locator(`#nav [data-tab="${k}"]:visible`); if (await nav.count()) await nav.first().click(); else { await p.locator('[data-act="menu"], #menu-btn, header button[aria-label*="enu"]').first().click(); await p.locator(`#drawer [data-tab="${k}"]`).click(); } await wait(); };
    const login = async (name) => { await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: name }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await wait(); };
    const logout = async () => { await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("so_rak_v3")); d.who = ""; localStorage.setItem("so_rak_v3", JSON.stringify(d)); }); };
    const semua = async () => { await p.locator("button, [role=radio], .chip", { hasText: /^Semua$/ }).last().click(); await wait(); };
    const buka = async (c) => { await p.locator(`[data-rack="${c}"]`).click(); await p.waitForSelector("#shc"); await wait(); };
    const ya = async () => { await p.waitForSelector("#dlgc"); await p.click('#dlgc [data-dlg="yes"]'); await wait(); };

    /* Admin SO 3 rak lalu Simpan SO hari ini: file adjustment atas nama Admin, tombol aktif sesuai jumlah, hasil terpisah dari PIC */
    await login("Admin"); await tab("rak"); await semua();
    await buka("A1-01"); await p.click('[data-act="allok"]'); await wait(300);
    await buka("B1-01"); await p.locator("#shc input[type=number]").first().fill("90"); await p.click('[data-act="saveRack"]'); await wait(300); if (await p.locator("#dlgc").count()) await ya();
    assert.match(await tx('[data-act="save-day"]'), /\(2\)/, `${tag}: 2 rak siap disimpan`); assert.equal(await p.locator('[data-act="save-day"]').isDisabled(), false);
    await p.click('[data-act="save-day"]'); assert.match(await tx("#dlgc"), /atas nama Admin/); await p.click('#dlgc [data-dlg="no"]'); await wait();
    assert.match(await tx('[data-act="save-day"]'), /\(2\)/, `${tag}: batal = tidak tersimpan`);
    await p.click('[data-act="save-day"]'); await ya(); await wait(300);
    assert.match(await tx("#toasts"), /SO tersimpan atas nama Admin/); ok(`${tag}: Admin menyimpan SO atas nama Admin`);
    const m = await tx("main"); assert.match(m, /Admin/, `${tag}: halaman Hasil memuat nama Admin`); assert.match(m, /2 rak/, `${tag}: 2 rak di kelompok`);
    const logs = await p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")).log.filter((e) => e.a === "simpan"));
    assert.equal(logs.length, 1); assert.equal(logs[0].name, "Admin"); assert.equal(logs[0].ids.length, 2); assert.deepEqual(Object.keys(logs[0].upd).sort(), ["A1", "B1"]); ok(`${tag}: catatan simpanan atas nama Admin`);
    if (tag === "desktop") {
    await p.locator("button, [role=radio], .chip", { hasText: /^Per PIC$/ }).first().click(); await wait(); await p.waitForSelector("[data-grp]"); const gb = p.locator("[data-grp]", { hasText: /Admin/ }).locator("> button").first(); if (!(await p.locator("[data-dl]").count())) await gb.click(); await p.waitForSelector("[data-dl]:not([disabled])"); const [d] = await Promise.all([p.waitForEvent("download"), p.locator("[data-dl]:not([disabled])").first().click()]);
    assert.match(d.suggestedFilename(), /^adjust_(item|stock)_.*Admin/i, `${tag}: nama berkas memuat Admin: ${d.suggestedFilename()}`); ok(`${tag}: file adjustment atas nama Admin (${d.suggestedFilename()})`);
    }
    await tab("rak"); assert.equal(await p.locator('[data-act="save-day"]').isDisabled(), true, `${tag}: setelah simpan tombol nonaktif`);
    await logout(); await login("Andi"); await tab("rak"); assert.equal(await p.locator('[data-act="save-day"]').isDisabled(), true, `${tag}: rak Admin sudah tersimpan, tidak masuk file Andi`); ok(`${tag}: rak yang disimpan Admin tidak ikut file PIC`);
    assert.deepEqual(errs, [], `${tag}: tidak ada galat JS`); await ctx.close();
  }
  await browser.close(); console.log(`Tes Admin Simpan SO atas nama Admin LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e); process.exit(1); });
