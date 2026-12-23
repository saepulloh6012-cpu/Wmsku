/* Prioritas SO: menu, urutan skor, filter tingkat/area, tombol salin, hak akses peran. Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright"); const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const NOW = Date.parse("2026-12-01T03:00:00Z"), ago = (d) => new Date(NOW - d * 86400000).toISOString();
const rk = (area, n, q) => [`${area}-0${n}`, { area, status: "", items: [{ s: `${area}${n}`, n: `Barang ${area}${n}`, q }] }];
const ok = (id, rack, area, pic, d, act) => ({ id, t: ago(d), a: "ok", rack, area, pic, name: pic === "p1" ? "Andi" : "Budi", type: "stock", rows: [{ sku: `${area}${rack.slice(-1)}`, name: "Barang", sys: 10, act, x: 0 }], s: 0 });
const SEED = {
  conf: { people: [P("adm", "Admin", "admin"), P("p1", "Andi", "pic"), P("p2", "Budi", "pic")], racks: {},
    areas: [{ code: "A1", master: 2, pic: "p1", active: true, moves: [] }, { code: "B1", master: 2, pic: "p2", active: true, moves: [] }],
    sched: [{ id: "w", name: "SO Mingguan", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }], primary: "w" },
  racks: Object.fromEntries([rk("A1", 1, 10), rk("A1", 2, 10), rk("A1", 3, 10), rk("B1", 1, 10)]), rackUpd: { A1: 3, B1: 1 }, names: {}, hist: [], who: "", dev: "devA", installed: Date.parse("2026-11-01T00:00:00+07:00"),
  /* A1-01: selisih berulang 3x (tinggi) · A1-02: sesuai kemarin · A1-03 & B1-01 belum pernah */
  log: [ok("a", "A1-01", "A1", "p1", 120, 8), ok("b", "A1-01", "A1", "p1", 60, 9), ok("c", "A1-01", "A1", "p1", 3, 7), ok("d", "A1-02", "A1", "p1", 1, 10)],
};
(async () => {
  const browser = await chromium.launch(); let n = 0; const good = (m) => { n++; console.log("  ✓ " + m); };
  for (const [tag, w, h] of [["hp", 390, 844], ["desktop", 1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: tag === "hp", timezoneId: "Asia/Jakarta", locale: "id-ID" }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-01T10:00:00+07:00"));
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.addInitScript((s) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("so_rak_v3", JSON.stringify(s)); sessionStorage.setItem("seeded", "1"); } }, SEED);
    const wait = (ms = 200) => p.waitForTimeout(ms), tx = (s) => p.locator(s).innerText();
    const tab = async (k) => { const nav = p.locator(`#nav [data-tab="${k}"]:visible`); if (await nav.count()) await nav.first().click(); else { await p.locator('[data-act="menu"]').first().click(); await p.locator(`#drawer [data-tab="${k}"]`).click(); } await wait(); };
    const codes = () => p.locator("[data-pri-row]").evaluateAll((l) => l.map((e) => e.getAttribute("data-pri-row")));
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Admin" }); await p.click("#lg-go"); await p.waitForSelector("#nav");

    await tab("pri"); await p.waitForSelector("#pri-list");
    const all = await codes(); assert.equal(all[0], "A1-01", "selisih berulang paling atas"); assert.equal(all.at(-1), "A1-02", "sesuai kemarin paling bawah"); assert.equal(all.length, 4);
    assert.equal(await p.locator('[data-pri-row="A1-01"]').getAttribute("data-tier"), "tinggi"); assert.match(await tx('[data-pri-row="A1-01"]'), /Berulang 3×/); assert.match(await tx('[data-pri-row="A1-03"]'), /Belum pernah di-SO/);
    const sc = await p.locator("[data-pri-score]").evaluateAll((l) => l.map((e) => +e.textContent)); assert.deepEqual(sc, [...sc].sort((a, b) => b - a), "urut skor menurun"); good(`${tag}: Admin melihat 4 rak, urut skor, alasan tampil`);

    await p.locator('[data-pri-tier="tinggi"]').click(); await wait(); assert.deepEqual(await codes(), ["A1-01"]); await p.locator('[data-pri-tier="tinggi"]').click(); await wait(); assert.equal((await codes()).length, 4); good(`${tag}: kartu tingkat memfilter dan bisa dilepas`);
    await p.getByRole("button", { name: "B1", exact: true }).click(); await wait(); assert.deepEqual(await codes(), ["B1-01"]); good(`${tag}: filter area`);

    await p.getByRole("button", { name: "Semua", exact: true }).first().click(); await wait();
    await p.click('[data-act="pri-copy"]'); await wait(300);
    const clip = await p.evaluate(() => navigator.clipboard.readText().catch(() => null)); if (clip !== null) assert.equal(clip.split("\n")[0], "A1-01"); good(`${tag}: tombol salin tidak error${clip !== null ? ", isi clipboard benar" : ""}`);

    /* PIC hanya melihat rak areanya */
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("so_rak_v3")); s.who = ""; localStorage.setItem("so_rak_v3", JSON.stringify(s)); sessionStorage.setItem("seeded", "1"); });
    await p.reload(); await p.selectOption("#lg-user", { label: "Budi" }); await p.click("#lg-go"); await p.waitForSelector("#nav, [data-tab]");
    await tab("pri"); await p.waitForSelector("#pri-list"); assert.deepEqual(await codes(), ["B1-01"]); good(`${tag}: PIC hanya melihat rak areanya`);
    assert.deepEqual(errs, [], "tanpa error JS: " + errs.join("|")); await ctx.close();
  }
  await browser.close(); console.log(`Tes Prioritas SO (UI) LULUS (${n} cek)`);
})().catch((e) => { console.error(e); process.exit(1); });
