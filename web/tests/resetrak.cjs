/* Reset Rak (Admin): rak yang sudah 100% SO bisa dipilih untuk SO ulang; hasil lama tetap tersimpan (otomatis Simpan SO) dan file-nya tetap ada.
   Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright"); const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const rk = (area, n) => [`${area}-0${n}`, { area, status: "", items: [{ s: `${area === "A1" ? 1 : 2}00${n}`, n: `Barang ${area}${n}`, q: 100 }] }];
const ok = (id, rack, area, pic, act) => ({ id, t: "2026-12-01T02:00:00.000Z", a: "ok", rack, area, pic, name: pic === "p1" ? "Andi" : "Budi", type: "stock", rows: [{ sku: `${area === "A1" ? 1 : 2}00${rack.slice(-1)}`, name: "Barang", sys: 100, act, x: 0 }], cycle: Date.parse("2026-11-30T00:00:00+07:00"), s: 0 });
const SEED = {
  conf: { people: [P("adm", "Admin", "admin"), P("p1", "Andi", "pic"), P("p2", "Budi", "pic")], racks: {},
    areas: [{ code: "A1", master: 2, pic: "p1", active: true, moves: [] }, { code: "B1", master: 2, pic: "p2", active: true, moves: [] }],
    sched: [{ id: "w", name: "SO Mingguan", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }], primary: "w" },
  racks: Object.fromEntries([rk("A1", 1), rk("A1", 2), rk("B1", 1), rk("B1", 2)]), rackUpd: { A1: 2, B1: 2 }, names: {}, hist: [], who: "", dev: "devA", installed: Date.parse("2026-11-01T00:00:00+07:00"),
  /* A1-01 sudah disimpan (simpanan sm1); A1-02 dan B1-01 selesai tapi belum disimpan; B1-02 belum SO */
  log: [ok("o1", "A1-01", "A1", "p1", 90), ok("o2", "A1-02", "A1", "p1", 100), ok("o3", "B1-01", "B1", "p2", 95),
    { id: "sm1", t: "2026-12-01T02:30:00.000Z", a: "simpan", rack: "", area: "", pic: "p1", name: "Andi", rows: [], ids: ["o1"], upd: { A1: 1 }, s: 0 }],
};
(async () => {
  const browser = await chromium.launch(); let n = 0; const good = (m) => { n++; console.log("  ✓ " + m); };
  for (const [tag, w, h] of [["hp", 390, 844], ["desktop", 1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: tag === "hp", timezoneId: "Asia/Jakarta", locale: "id-ID" }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-01T10:00:00+07:00"));
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    const wait = (ms = 200) => p.waitForTimeout(ms), tx = (s) => p.locator(s).innerText();
    const tab = async (k) => { const nav = p.locator(`#nav [data-tab="${k}"]:visible`); if (await nav.count()) await nav.first().click(); else { await p.locator('[data-act="menu"]').first().click(); await p.locator(`#drawer [data-tab="${k}"]`).click(); } await wait(); };
    const log = () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")).log);
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Admin" }); await p.click("#lg-go"); await p.waitForSelector("#nav");

    /* 1. menu ada untuk Admin, daftar memuat rak selesai saja */
    await tab("rst"); await p.waitForSelector("#rst-list");
    assert.deepEqual(await p.locator("[data-rst-row]").evaluateAll((l) => l.map((e) => e.getAttribute("data-rst-row"))), ["A1-01", "A1-02", "B1-01"]); assert.match(await tx('[data-rst="count"]'), /^3 rak selesai/);
    assert.equal(await p.locator('[data-act="rst-go"]').isDisabled(), true, "tanpa pilihan: tombol mati"); good(`${tag}: menu Reset Rak, 3 rak selesai tampil, tombol mati tanpa pilihan`);

    /* 2. filter status simpan + cari */
    await p.getByRole("button", { name: "Belum disimpan", exact: true }).click(); await wait();
    assert.deepEqual(await p.locator("[data-rst-row]").evaluateAll((l) => l.map((e) => e.getAttribute("data-rst-row"))), ["A1-02", "B1-01"]);
    await p.getByRole("button", { name: "Semua", exact: true }).last().click(); await p.fill("#rst-q", "b1-0"); await wait(400);
    assert.deepEqual(await p.locator("[data-rst-row]").evaluateAll((l) => l.map((e) => e.getAttribute("data-rst-row"))), ["B1-01"]); await p.fill("#rst-q", ""); await wait(400); good(`${tag}: filter Belum disimpan dan cari rak`);

    /* 3. pilih A1-01 (tersimpan) + A1-02 (belum disimpan), batal di dialog = tidak ada perubahan */
    await p.locator('input[aria-label="Pilih rak A1-01"]').check(); await p.locator('input[aria-label="Pilih rak A1-02"]').check(); await wait();
    assert.match(await tx('[data-act="rst-go"]'), /Reset 2 rak/); const before = (await log()).length;
    await p.click('[data-act="rst-go"]'); await p.waitForSelector("#dlgc"); const t = await tx("#dlgc"); assert.match(t, /Reset 2 rak/); assert.match(t, /1 rak yang belum disimpan otomatis disimpan/); assert.match(t, /A1/);
    await p.locator('[data-dlg="no"]').click(); await wait(); assert.equal((await log()).length, before, "batal dialog: log tidak berubah"); good(`${tag}: dialog menjelaskan konsekuensi; batal tidak mengubah apa pun`);

    /* 4. konfirmasi: hasil lama A1-02 disimpan otomatis, kedua rak ditandai reset, rak kembali belum SO */
    await p.click('[data-act="rst-go"]'); await p.waitForSelector("#dlgc"); await p.locator('[data-dlg="yes"]').click(); await wait(400);
    await wait(400); const L = await log(), rs = L.filter((e) => e.a === "batal" && e.rs), sp = L.filter((e) => e.a === "simpan");
    assert.deepEqual(rs.map((e) => e.rack).sort(), ["A1-01", "A1-02"]); assert.deepEqual(rs.map((e) => e.ids[0]).sort(), ["o1", "o2"], "id hasil lama dicatat");
    const baru = sp.find((e) => e.id !== "sm1"); assert.ok(baru, "simpan otomatis dibuat"); assert.deepEqual(baru.ids, ["o2"], "hanya yang belum disimpan"); assert.equal(baru.upd.A1, 2);
    assert.equal(L.filter((e) => e.a === "ok").length, 3, "hasil lama tidak dihapus dari log");
    assert.deepEqual(await p.locator("[data-rst-row]").evaluateAll((l) => l.map((e) => e.getAttribute("data-rst-row"))), ["B1-01"], "tinggal rak yang masih selesai");
    good(`${tag}: reset → 2 batal(rs), 1 simpan otomatis (hanya yang belum disimpan), log lama utuh`);

    /* 5. rak kembali "belum SO" di tab Rak (area A1 menunggu import karena baru disimpan) */
    await tab("rak"); await p.waitForSelector("[data-rack]"); await p.getByRole("button", { name: "Belum SO", exact: true }).click(); await wait();
    const pend = await p.locator("[data-rack]").evaluateAll((l) => l.map((e) => e.getAttribute("data-rack"))); assert.ok(pend.includes("A1-01") && pend.includes("A1-02") && pend.includes("B1-02") && !pend.includes("B1-01"), "belum SO: " + pend);
    assert.match(await tx('[data-rack="A1-02"]'), /Perlu import/); good(`${tag}: rak kembali belum SO; area yang baru disimpan meminta import`);

    /* 6. hasil lama tetap bisa diunduh di Adjustment (simpanan sm1 dan simpanan otomatis) */
    await tab("adj"); await wait(400); const body = await tx("main"); assert.match(body, /Andi|Admin/);
    const sel = await p.evaluate(() => [...document.querySelectorAll("main *")].map((e) => e.children.length ? "" : e.textContent).join(" "));
    assert.match(sel, /A1-01|1 rak/); good(`${tag}: halaman Adjustment memuat simpanan hasil lama`);
    assert.deepEqual(errs, []); await ctx.close();
  }
  await browser.close(); console.log(`Tes Reset Rak LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
