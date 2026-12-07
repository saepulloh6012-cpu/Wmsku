/* (tiles) Admin membantu SO semua rak: Admin boleh SO rak di semua area tanpa bentrok dengan PIC, tetapi progres, KPI, dan file adjustment tetap atas nama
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

    await login("Andi"); await tab("rak"); await buka("A1-01"); await p.click('[data-act="allok"]'); await wait(300);
    await tab("home"); await p.waitForSelector('#so-card [data-so="sisa"]');
    const v = async (k) => +(await p.locator(`#so-card [data-so="${k}"] b`).innerText()), rk = () => p.locator("#ls button.rk").count();
    const tugas = await v("tugas"), selesai = await v("selesai"), sisa = await v("sisa"); assert.ok(selesai >= 1 && sisa >= 1 && tugas === selesai + sisa, `${tag}: angka ${tugas}/${selesai}/${sisa}`);
    for (const k of ["tugas", "hari", "selesai", "sisa"]) assert.equal(await p.locator(`#so-card button[data-so="${k}"]`).count(), 1, `${tag}: ${k} berupa tombol`);
    assert.ok((await p.locator('#so-card button[data-so="sisa"]').boundingBox()).height >= 44, `${tag}: area ketuk >= 44px`);
    await p.click('#so-card [data-so="sisa"]'); await p.waitForSelector("#ls"); assert.equal(await rk(), sisa, `${tag}: Sisa membuka ${sisa} rak belum SO`);
    await tab("home"); await p.click('#so-card [data-so="selesai"]'); await p.waitForSelector("#ls"); assert.equal(await rk(), selesai, `${tag}: Selesai membuka ${selesai} rak`);
    await tab("home"); await p.click('#so-card [data-so="tugas"]'); await p.waitForSelector("#ls"); assert.equal(await rk(), tugas, `${tag}: Tugas membuka semua rak`);
    await tab("home"); await p.click('#so-card [data-so="hari"]'); await p.waitForSelector("#ls"); assert.equal(await rk(), selesai, `${tag}: Hari ini membuka rak selesai`);
    ok(`${tag}: angka Tugas/Hari ini/Selesai/Sisa interaktif`);
    assert.deepEqual(errs, [], `${tag}: tanpa galat JS`); await ctx.close();
  }
  await browser.close(); console.log(`Tes angka tugas interaktif LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e); process.exit(1); });
