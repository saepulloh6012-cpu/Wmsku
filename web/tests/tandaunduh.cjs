/* Tanda "Sudah diunduh" di berkas adjustment (selain Admin): muncul setelah unduh, bertahan setelah muat ulang, bisa "Tidak terunduh?" (tautan unduh sungguhan) dan "Hapus tanda";
   Admin tidak melihat tanda ini. Butuh: npm run build:offline, Playwright + Chromium, xlsx@0.18.5 di /tmp/sj. */
const { chromium } = require("playwright"); const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const XDIR = process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx", XJS = readFileSync(resolve(XDIR, "dist/xlsx.full.min.js"), "utf8");
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const ok = (id, rack, act) => ({ id, t: "2026-12-01T02:00:00.000Z", a: "ok", rack, area: "A1", pic: "p1", name: "Andi", type: "stock", rows: [{ sku: "100" + rack.slice(-1), name: "Barang", sys: 100, act, x: 0 }], s: 0 });
const SEED = {
  conf: { people: [P("adm", "Admin", "admin"), P("p1", "Andi", "pic")], racks: {}, areas: [{ code: "A1", master: 2, pic: "p1", active: true, moves: [] }],
    sched: [{ id: "w", name: "SO Mingguan", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }], primary: "w" },
  racks: { "A1-01": { area: "A1", status: "", items: [{ s: "1001", n: "Barang", q: 100 }] }, "A1-02": { area: "A1", status: "", items: [{ s: "1002", n: "Barang", q: 100 }] } }, rackUpd: { A1: 2 }, names: {}, hist: [], who: "", dev: "devA", installed: Date.parse("2026-11-01T00:00:00+07:00"),
  log: [ok("o1", "A1-01", 90), ok("o2", "A1-02", 95), { id: "sm1", t: "2026-12-01T02:30:00.000Z", a: "simpan", rack: "", area: "", pic: "p1", name: "Andi", rows: [], ids: ["o1", "o2"], upd: { A1: 1 }, s: 0 }],
};
(async () => {
  const browser = await chromium.launch(); let n = 0; const good = (m) => { n++; console.log("  ✓ " + m); };
  for (const [tag, w, h] of [["hp", 390, 844], ["desktop", 1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: tag === "hp", acceptDownloads: true, timezoneId: "Asia/Jakarta", locale: "id-ID" }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-01T10:00:00+07:00"));
    await p.route("**/*", (r) => { const u = r.request().url(); if (u.endsWith("xlsx.full.min.js")) return r.fulfill({ contentType: "text/javascript", body: XJS }); return u === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort(); });
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    const wait = (ms = 250) => p.waitForTimeout(ms);
    const tab = async (k) => { const nav = p.locator(`#nav [data-tab="${k}"]:visible`); if (await nav.count()) await nav.first().click(); else { await p.locator('[data-act="menu"]').first().click(); await p.locator(`#drawer [data-tab="${k}"]`).click(); } await wait(400); };
    const login = async (name) => { await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: name }); await p.click("#lg-go"); await p.waitForSelector("#nav"); };
    /* hp = layar sentuh: unduh lewat dialog tautan; desktop: unduhan langsung */
    const unduh = async (k) => {
      if (tag === "hp") { await p.click(`[data-dl="${k}"]`); await p.waitForSelector('[data-dlg="file"]'); const [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-dlg="file"]')]); await p.click('[data-dlg="yes"]').catch(() => {}); await wait(); return d; }
      const [d] = await Promise.all([p.waitForEvent("download"), p.click(`[data-dl="${k}"]`)]); await wait(); return d;
    };
    await login("Andi"); await tab("adj"); await p.waitForSelector('[data-dl="st"]');
    assert.equal(await p.locator("[data-dl-ok]").count(), 0, "belum ada tanda"); assert.match(await p.locator('[data-dl="st"]').innerText(), /^Unduh$/);

    const d = await unduh("st"); assert.match(d.suggestedFilename(), /\.xlsx$/);
    await p.waitForSelector('[data-dl-ok="st"]'); assert.match(await p.locator('[data-dl-ok="st"]').innerText(), /Sudah diunduh/); assert.match(await p.locator('[data-dl="st"]').innerText(), /Unduh ulang/); assert.equal(await p.locator('[data-dl-ok="n0"]').count(), 0, "Tahap 1 tidak ikut bertanda");
    good(`${tag}: setelah unduh Tahap 2 → tanda "Sudah diunduh" + tombol "Unduh ulang" (Tahap 1 tidak ikut)`);

    await p.reload(); await p.waitForSelector("#nav"); await tab("adj"); await p.waitForSelector('[data-dl-ok="st"]'); good(`${tag}: tanda bertahan setelah muat ulang`);

    /* kasus Chrome memblokir: "Tidak terunduh?" membuka tautan unduh sungguhan */
    await p.click('[data-dl-link="st"]'); await p.waitForSelector('[data-dlg="file"]'); assert.match(await p.locator("#dlgc").innerText(), /Simpan file/);
    const [d2] = await Promise.all([p.waitForEvent("download"), p.click('[data-dlg="file"]')]); assert.match(d2.suggestedFilename(), /\.xlsx$/); await p.click('[data-dlg="yes"]').catch(() => {}); await wait();
    good(`${tag}: "Tidak terunduh?" memberi tautan unduh sungguhan dan file terunduh`);

    /* hapus tanda */
    await p.click('[data-dl-unmark="st"]'); await wait(); assert.equal(await p.locator("[data-dl-ok]").count(), 0); assert.match(await p.locator('[data-dl="st"]').innerText(), /^Unduh$/); good(`${tag}: "Hapus tanda" mengembalikan tombol Unduh`);

    /* isi kelompok berubah → tanda hilang sendiri (rak dibatalkan dari simpanan) */
    await unduh("st"); await p.waitForSelector('[data-dl-ok="st"]');
    /* disuntikkan SEBELUM aplikasi dimuat (menyuntik lalu reload langsung berbalapan dengan penyimpanan saat halaman ditutup) */
    await p.addInitScript(() => { if (sessionStorage.getItem("inj")) { sessionStorage.removeItem("inj"); const D = JSON.parse(localStorage.getItem("so_rak_v3")); D.log.push({ id: "b9", t: "2026-12-01T03:00:00.000Z", a: "batal", rack: "A1-02", area: "A1", pic: "p1", name: "Andi", rows: [], from: Date.parse("2026-11-29T17:00:00Z"), s: 0 }); localStorage.setItem("so_rak_v3", JSON.stringify(D)); } });
    await p.evaluate(() => sessionStorage.setItem("inj", "1"));
    await p.reload(); await p.waitForSelector("#nav"); await tab("adj"); await p.waitForSelector('[data-dl="st"]'); assert.equal(await p.locator("[data-dl-ok]").count(), 0, "isi berubah = tanda hilang"); good(`${tag}: isi kelompok berubah → tanda hilang otomatis`);

    /* Admin: tanpa tanda */
    await p.evaluate(() => { const D = JSON.parse(localStorage.getItem("so_rak_v3")); D.who = ""; localStorage.setItem("so_rak_v3", JSON.stringify(D)); });
    await p.reload(); await p.selectOption("#lg-user", { label: "Admin" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await tab("adj"); await wait(400);
    assert.equal(await p.locator("[data-dl-ok], [data-dl-link], [data-dl-unmark]").count(), 0); good(`${tag}: Admin tidak mendapat tanda`);
    assert.deepEqual(errs, []); await ctx.close();
  }
  await browser.close(); console.log(`Tes tanda unduh LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
