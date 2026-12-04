/* Admin membantu SO semua rak: Admin boleh SO rak di semua area tanpa bentrok dengan PIC, tetapi progres, KPI, dan file adjustment tetap atas nama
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
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    const wait = (ms = 150) => p.waitForTimeout(ms), tx = (s) => p.locator(s).innerText();
    const tab = async (k) => { const nav = p.locator(`#nav [data-tab="${k}"]:visible`); if (await nav.count()) await nav.first().click(); else { await p.locator('[data-act="menu"], #menu-btn, header button[aria-label*="enu"]').first().click(); await p.locator(`#drawer [data-tab="${k}"]`).click(); } await wait(); };
    const login = async (name) => { await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: name }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await wait(); };
    const logout = async () => { await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("so_rak_v3")); d.who = ""; localStorage.setItem("so_rak_v3", JSON.stringify(d)); }); };
    const semua = async () => { await p.locator("button, [role=radio], .chip", { hasText: /^Semua$/ }).last().click(); await wait(); };
    const buka = async (c) => { await p.locator(`[data-rack="${c}"]`).click(); await p.waitForSelector("#shc"); await wait(); };
    const ya = async () => { await p.waitForSelector("#dlgc"); await p.click('#dlgc [data-dlg="yes"]'); await wait(); };

    /* 1. Admin: tab Rak ada, kartu mode bantu (bukan kartu Simpan SO PIC), baris memuat PIC pemilik area, semua area terlihat */
    await login("Admin"); await tab("rak");
    assert.equal(await p.locator("#bantu-card").count(), 1, `${tag}: kartu mode bantu Admin`); assert.equal(await p.locator("#so-card").count(), 0, `${tag}: tanpa kartu progres PIC`);
    assert.equal(await p.locator('[data-act="save-day"]').count(), 1, `${tag}: Admin punya tombol Simpan SO hari ini`); assert.equal(await p.locator('[data-act="save-day"]').isDisabled(), true, `${tag}: tombol nonaktif bila belum ada hasil`);
    assert.equal(await p.locator("[data-rack]").count(), 4, `${tag}: Admin melihat rak semua area`);
    assert.match(await tx('[data-rack="A1-01"]'), /Andi/); assert.match(await tx('[data-rack="B1-01"]'), /Budi/); assert.equal(await p.locator("#fab").count(), 0, `${tag}: Mulai SO baru muncul setelah memilih area`);
    ok(`${tag}: Admin melihat semua rak + PIC pemilik area`);

    /* 2. Admin SO rak area Andi (semua sesuai) dan rak area Budi (selisih): KPI atas nama PIC */
    await buka("A1-01"); await p.click('[data-act="allok"]'); await wait(300);
    assert.match(await tx("#toasts"), /Rak A1-01 tersimpan/); assert.match(await tx("#toasts"), /KPI atas nama Andi/); ok(`${tag}: notifikasi menyebut KPI atas nama Andi`);
    await buka("B1-01"); await p.locator("#shc input[type=number]").first().fill("90"); await p.click('[data-act="saveRack"]'); await wait(300);
    if (await p.locator("#dlgc").count()) await ya(); assert.match(await tx("#toasts"), /KPI atas nama Budi/);
    await semua(); assert.match(await tx('[data-rack="A1-01"]'), /Dibantu Admin/); assert.match(await tx('[data-rack="B1-01"]'), /Dibantu Admin/); ok(`${tag}: rak ditandai Dibantu Admin`);
    await tab("mon"); const mon = await tx("main");
    const baris = (nama) => { const i = mon.indexOf(nama + "\nArea"); return mon.slice(i, i + 260); };
    assert.match(baris("Andi"), /Aktual 1|\n2\n1\n1\n/); assert.match(baris("Budi"), /Aktual 1|\n2\n1\n1\n/); assert.match(mon, /1 rak dibantu Admin/); assert.doesNotMatch(mon, /rak dikerjakan PIC lain/);
    const perPic = mon.slice(mon.indexOf("Per PIC"), mon.indexOf("Aktivitas terbaru")).replace(/dibantu Admin/g, ""); assert.doesNotMatch(perPic, /\bAdmin\b/, `${tag}: Admin bukan baris PIC di Monitor`); assert.match(mon.slice(mon.indexOf("Aktivitas terbaru")), /A1-01 · Admin/, `${tag}: jejak audit tetap mencatat Admin`); ok(`${tag}: Monitor menghitung ke Andi dan Budi (1 rak dibantu Admin), bukan ke Admin`);

    /* 3. Mulai SO Admin dibatasi area terpilih */
    await tab("rak"); await p.locator(".chip", { hasText: /^B1/ }).first().click(); await wait();
    assert.equal(await p.locator("#fab").count(), 1, `${tag}: Mulai SO muncul setelah memilih area`); await p.click("#fab"); await p.waitForSelector("#shc"); await wait();
    assert.match(await tx("#shc"), /B1-02/, `${tag}: Mulai SO membuka rak B1 berikutnya, bukan area lain`); await p.click('[data-act="allok"]'); await wait(300); assert.match(await tx("#toasts"), /Semua rak selesai/); assert.doesNotMatch(await tx("#toasts"), /Ketuk Simpan SO hari ini/, `${tag}: pesan Admin tidak memakai kalimat PIC`); ok(`${tag}: Mulai SO Admin hanya di area terpilih`);

    /* 4. PIC Andi: hanya areanya, rak yang dibantu Admin sudah terhitung, ikut Simpan SO hari ini */
    await logout(); await login("Andi"); await tab("rak"); await semua();
    assert.equal(await p.locator('[data-rack^="B1"]').count(), 0, `${tag}: PIC tidak melihat rak area lain`); assert.match(await tx("#so-card"), /1 dari 2 rak selesai/); assert.match(await tx('[data-rack="A1-01"]'), /Dibantu Admin/);
    ok(`${tag}: Andi melihat 1 dari 2 rak selesai (dibantu Admin), tanpa rak area lain`);

    /* 5. Bentrok: Andi menyelesaikan A1-02; Admin lalu membuka rak yang sama -> diminta konfirmasi, batal = hasil Andi utuh */
    await buka("A1-02"); await p.locator("#shc input[type=number]").first().fill("80"); await p.click('[data-act="saveRack"]'); await wait(300); if (await p.locator("#dlgc").count()) await ya();
    assert.match(await tx("#so-card"), /2 dari 2 rak selesai/);
    await logout(); await login("Admin"); await tab("rak"); await semua(); await p.locator('[data-rack="A1-02"]').click(); await p.waitForSelector("#shc"); await wait();
    await p.locator("#shc input[type=number]").first().fill("70"); await p.click('[data-act="saveRack"]'); await wait(300); if (await p.locator("#dlgc").count() && !/Rak A1-02 sudah di-SO oleh Andi/.test(await tx("#dlgc"))) await ya();
    assert.match(await tx("#dlgc"), /Rak A1-02 sudah di-SO oleh Andi/); assert.match(await tx("#dlgc"), /KPI tetap atas nama PIC area A1/);
    await p.click('#dlgc [data-dlg="no"]'); await wait(); assert.doesNotMatch(await tx('[data-rack="A1-02"]'), /Dibantu Admin/, `${tag}: batal = hasil Andi tidak berubah`);
    await p.click('[data-act="saveRack"]'); await wait(300); await ya(); assert.match(await tx("#toasts"), /KPI atas nama Andi/); assert.match(await tx('[data-rack="A1-02"]'), /Dibantu Admin/);
    ok(`${tag}: bentrok dengan hasil PIC meminta konfirmasi; batal tidak mengubah apa pun`);

    /* 6. Andi menyimpan SO hari ini: kedua rak (satu dari Admin) masuk satu kelompok adjustment atas nama Andi */
    await logout(); await login("Andi"); await tab("rak"); assert.match(await tx('[data-act="save-day"]'), /\(2\)/, `${tag}: 2 rak siap disimpan`);
    await p.click('[data-act="save-day"]'); await ya(); await wait(300); assert.match(await tx("main"), /2 rak selesai SO/); ok(`${tag}: Simpan SO hari ini Andi memuat rak buatan Admin (2 rak)`);
    assert.deepEqual(errs, [], `${tag}: tidak ada galat JS`); await ctx.close();
  }
  await browser.close(); console.log(`Tes Admin membantu SO semua rak LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e); process.exit(1); });
