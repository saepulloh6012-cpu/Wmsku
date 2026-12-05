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

    /* Palet perintah: Ctrl+K / tombol cari, ketik, Enter */
    await login("Admin"); await tab("rak");
    await p.keyboard.press("Control+k"); await p.waitForSelector("#palette"); assert.equal(await p.evaluate(() => document.activeElement?.id), "pal-q", `${tag}: fokus di kotak cari`);
    assert.ok((await p.locator("[data-cmd^=tab-]").count()) >= 5, `${tag}: menu halaman tampil`); assert.equal(await p.locator("[data-cmd^=rak-]").count(), 0, `${tag}: rak baru muncul saat mengetik`);
    await p.keyboard.press("Escape"); assert.equal(await p.locator("#palette").count(), 0, `${tag}: Esc menutup`);
    await p.click('[data-act="palette"]'); await p.waitForSelector("#palette"); await p.fill("#pal-q", "b1-01"); await wait(100);
    assert.equal(await p.locator("[data-cmd^=rak-]").count(), 1); await p.keyboard.press("Enter"); await p.waitForSelector("#shc"); assert.match(await tx("#shc"), /B1-01/); ok(`${tag}: cari rak lalu Enter membuka rak`);
    await p.click('[data-act="saveRack"], [data-act="close"], #shc [aria-label*="utup"]').catch(() => {}); await wait(); if (await p.locator("#dlgc").count()) await ya(); await p.keyboard.press("Escape"); await wait();
    await p.keyboard.press("Control+k"); await p.waitForSelector("#palette"); await p.fill("#pal-q", "dash"); await p.keyboard.press("Enter"); await wait(300);
    assert.equal(await p.locator("#palette").count(), 0); assert.match(await tx("#ab h1"), /Dashboard/, `${tag}: pindah ke Dashboard`); ok(`${tag}: ketik menu lalu Enter pindah halaman`);
    await p.keyboard.press("Control+k"); await p.waitForSelector("#palette"); await p.fill("#pal-q", "zzzz"); assert.match(await tx("#pal-list"), /Tidak ada yang cocok/); await p.keyboard.press("Escape");
    assert.deepEqual(errs, [], `${tag}: tanpa galat JS`); await ctx.close();
  }
  await browser.close(); console.log(`Tes palet perintah LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e); process.exit(1); });
