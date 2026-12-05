/* (pokayoke) Admin membantu SO semua rak: Admin boleh SO rak di semua area tanpa bentrok dengan PIC, tetapi progres, KPI, dan file adjustment tetap atas nama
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

    const bar = () => p.locator("#savebar");
    const sayaLogout = async () => { await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("so_rak_v3")); d.who = ""; localStorage.setItem("so_rak_v3", JSON.stringify(d)); }); };
    /* 1. tanpa hasil baru: tidak ada bilah */
    await login("Andi"); await tab("data"); assert.equal(await bar().count(), 0, `${tag}: tanpa hasil, tanpa bilah`);
    /* 2. selesai 1 rak: bilah biru di Data, tidak di Rak/Beranda */
    await tab("rak"); await buka("A1-01"); await p.click('[data-act="allok"]'); await wait(300);
    assert.equal(await bar().count(), 0, `${tag}: di tab Rak sudah ada tombol Simpan sendiri`);
    await tab("data"); assert.equal(await bar().count(), 1, `${tag}: bilah di tab Data`); assert.match(await tx("#savebar"), /1 rak selesai belum disimpan/); assert.equal(await bar().getAttribute("data-tone"), "in");
    ok(`${tag}: bilah pengingat Simpan SO muncul di halaman lain`);
    /* 3. penjaga keluar: Batal dua kali = tetap masuk */
    await p.locator('[data-act="switch-user"], button:has-text("Ganti")').filter({ visible: true }).first().click().catch(async () => { await p.click('[data-act="menu"]'); await p.click('[data-act="switch-user"]'); }); await wait(200);
    assert.match(await tx("#dlgc"), /1 rak selesai yang belum disimpan/); await p.click('#dlgc [data-dlg="no"]'); await wait(150);
    assert.match(await tx("#dlgc"), /Tetap keluar tanpa menyimpan/); await p.click('#dlgc [data-dlg="no"]'); await wait(200);
    assert.equal(await p.locator("#nav").count() > 0, true, `${tag}: masih masuk`); ok(`${tag}: keluar akun dijaga (batal = tetap masuk)`);
    /* 4. Simpan lewat bilah */
    await p.click('[data-act="save-bar"]'); await ya(); await wait(300); assert.equal(await bar().count(), 0, `${tag}: setelah simpan bilah hilang`); assert.match(await tx("#toasts"), /SO hari ini tersimpan/); ok(`${tag}: Simpan lewat bilah`);
    /* 5. Hasil hari sebelumnya: bilah kuning + toast */
    await sayaLogout(); await p.clock.setFixedTime(new Date("2026-12-02T10:00:00+07:00")); await login("Budi"); await wait(300);
    await tab("rak"); await buka("B1-01"); await p.click('[data-act="allok"]'); await wait(300);
    await p.clock.setFixedTime(new Date("2026-12-03T09:00:00+07:00")); await p.reload(); await p.waitForSelector("#nav"); await wait(500);
    assert.match(await tx("#toasts"), /Ada hasil SO belum disimpan/, `${tag}: peringatan saat masuk`); await tab("data");
    assert.equal(await bar().getAttribute("data-tone"), "wa"); assert.match(await tx("#savebar"), /dari hari sebelumnya/); ok(`${tag}: hasil hari sebelumnya = peringatan kuning`);
    /* 6. keluar tanpa simpan (disengaja) */
    await p.locator('button:has-text("Ganti")').filter({ visible: true }).first().click().catch(async () => { await p.click('[data-act="menu"]'); await p.click('[data-act="switch-user"]'); }); await wait(200);
    await p.click('#dlgc [data-dlg="no"]'); await wait(150); await ya(); await wait(300); assert.equal(await p.locator("#lg-user").count(), 1, `${tag}: kembali ke layar masuk`); ok(`${tag}: keluar tanpa simpan harus disengaja`);
    /* 7. Admin melihat siapa yang belum menyimpan di Monitor */
    await login("Admin"); await tab("mon"); await p.waitForSelector("#unsaved-card"); const u = await tx("#unsaved-card");
    assert.match(u, /Budi/); assert.match(u, /1 rak/); assert.match(u, /Perlu diingatkan/); assert.doesNotMatch(u, /Andi/, `${tag}: Andi sudah menyimpan`); ok(`${tag}: Monitor menampilkan PIC yang belum Simpan SO`);
    await p.click('#unsaved-card [data-act="to-adj"]'); await wait(300); assert.match(await tx("#ab h1"), /Adjustment/); ok(`${tag}: tautan ke halaman Adjustment`);
    assert.deepEqual(errs, [], `${tag}: tanpa galat JS`); await ctx.close();
  }
  await browser.close(); console.log(`Tes poka-yoke Simpan SO LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e); process.exit(1); });
