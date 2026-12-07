/* Adjustment per tanggal (Admin): hasil dikelompokkan per tanggal SO (tidak digabung), berkas per tanggal berisi hanya tanggal itu dengan kolom Tanggal = tanggal SO,
   tabel pemeriksaan Sistem/Aktual/Adjust cocok dengan berkas, tanda "sudah di-upload" menyembunyikan dari unduhan, bisa dibatalkan, PIC tidak melihatnya.
   Butuh: npm run build:offline, Playwright + Chromium, xlsx@0.18.5 (XLSX_DIR). */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const X = require(process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const NOW = new Date("2026-12-09T12:30:00+07:00"); /* Rabu tetap: kemarin selalu masih dalam siklus SO mingguan yang sama (tes tidak bergantung hari) */
const noon = (back) => { const d = new Date(NOW); d.setDate(d.getDate() - back); d.setHours(12, 0, 0, 0); return d; };
const iso = (back) => noon(back).toISOString(), ymd = (back) => { const d = noon(back), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const row = (sku, sys, act, x = 0) => ({ sku, name: "Brg " + sku, sys, act, x });
const ent = (id, rack, back, type, rows) => ({ id, t: iso(back), a: "ok", rack, area: "A1", pic: "p_a", name: "Andi", type, rows, s: 1 });
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")], racks: {}, sched: [] },
  racks: {}, rackUpd: {}, names: {}, who: "p_adm",
  log: [
    ent("h1", "A1-01-A", 1, "stock", [row("1001", 10, 8), row("1002", 5, 5)]),
    ent("h2", "A1-02-A", 1, "item", [row("2001", 4, 0), row("2002", 3, 3), row("9999", 0, 6, 1)]),
    ent("t1", "A1-03-A", 0, "stock", [row("3001", 7, 9)]),
  ] };
(async () => {
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, timezoneId: "Asia/Jakarta" }), p = await ctx.newPage(); await ctx.clock.setFixedTime(NOW); p.setDefaultTimeout(8000);
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  const LIB = readFileSync((process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx") + "/dist/xlsx.full.min.js", "utf8");
  await p.route("**/*", (r) => { const u = r.request().url(); return u === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : u.includes("xlsx") ? r.fulfill({ contentType: "text/javascript", body: LIB }) : r.abort(); });
  await p.goto("https://app.test/"); await p.waitForSelector("#nav", { timeout: 15000 }).catch(async () => { await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); });
  await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await p.locator('#nav [data-tab="adj"]:visible').first().click(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); await p.getByRole("radio", { name: "Per tanggal" }).click().catch(() => p.getByText("Per tanggal", { exact: true }).click()); await p.waitForSelector("[data-tgl]");
  const d1 = ymd(1), d0 = ymd(0), main = () => p.locator("main").innerText(), ls = () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")));
  const sheet = async (d) => { const w = X.read(readFileSync(await d.path()), { type: "buffer" }), ws = w.Sheets[w.SheetNames[0]]; return { name: d.suggestedFilename(), rows: X.utils.sheet_to_json(ws, { header: 1 }) }; };
  /* 1. dua tanggal terpisah, terlama di atas */
  const tg = await p.locator("[data-tgl]").evaluateAll((l) => l.map((e) => e.getAttribute("data-tgl"))); assert.deepEqual(tg, [d1, d0], "dua kelompok tanggal, terlama dulu"); ok("kelompok per tanggal, tidak digabung");
  assert.equal(await p.locator(`[data-tgl="${d1}"] [data-cocok="ya"]`).count(), 1, "tabel cocok dengan berkas"); ok("tabel pemeriksaan cocok dengan berkas");
  const ser = (d) => { const [y, m, dd] = d.split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 864e5) + 25569; };
  const get = async (sel) => { const [dl] = await Promise.all([p.waitForEvent("download"), p.click(sel)]); return sheet(dl); };
  /* 2. berkas tanggal pertama hanya berisi tanggal itu; Tanggal di berkas = tanggal SO */
  let f = await get(`[data-dl="${d1}:st"]`); assert.equal(f.name, `adjust_stock_${d1}.xlsx`);
  assert.deepEqual(f.rows.slice(1).map((r) => [r[0], r[3], String(r[4]), r[6]]), [[ser(d1), "A1-01-A", "1001", -2], [ser(d1), "A1-02-A", "9999", 6]], "Tahap 2 tgl 1"); ok("Tahap 2 per tanggal: isi & kolom Tanggal benar, tanpa data tanggal lain");
  f = await get(`[data-dl="${d1}:n0"]`); assert.deepEqual(f.rows.slice(1).map((r) => [r[0], r[3], String(r[4]), r[6]]), [[ser(d1), "A1-02-A", "2001", -4]], "Tahap 1 tgl 1"); ok("Tahap 1 per tanggal benar (NOL)");
  f = await get(`[data-dl="${d0}:st"]`); assert.deepEqual(f.rows.slice(1).map((r) => [r[0], String(r[4]), r[6]]), [[ser(d0), "3001", 2]], "Tahap 2 tgl 2"); ok("tanggal kedua terpisah");
  /* 3. Excel pemeriksaan */
  f = await get(`[data-verif="${d1}"]`); assert.equal(f.name, `pemeriksaan_adjustment_${d1}.xlsx`); assert.equal(f.rows.length - 1, 3, "3 baris adjust tgl 1"); assert.deepEqual(f.rows[0].slice(4, 8), ["Qty Sistem", "Qty Aktual", "Selisih", "Qty Adjustment"]); ok("Excel pemeriksaan per tanggal");
  /* 4. tandai: dibatalkan di dialog -> tidak berubah; ya -> tercatat, hilang dari unduhan */
  await p.click(`[data-mark="${d1}"]`); await p.locator('[data-dlg="no"], [data-dlg="cancel"]').first().click().catch(async () => { await p.keyboard.press("Escape"); }); await p.waitForTimeout(300);
  assert.equal((await ls()).log.filter((e) => e.a === "adj").length, 0, "batal: tidak ada tanda");
  await p.click(`[data-mark="${d1}"]`); await p.locator('[data-dlg="yes"]').click(); await p.waitForTimeout(500);
  const adj = (await ls()).log.filter((e) => e.a === "adj"); assert.equal(adj.length, 1); assert.deepEqual(adj[0].ids.sort(), ["h1", "h2"]); assert.equal(adj[0].dt, d1);
  assert.match(await p.locator(`[data-tgl="${d1}"]`).innerText(), /Sudah di-upload/); assert.equal(await p.locator(`[data-dl="${d1}:st"]`).count(), 0, "tidak ada tombol unduh bila semua sudah di-upload"); 
  assert.equal(await p.locator(`[data-tgl="${d0}"] [data-dl]`).count() > 0, true, "tanggal lain tidak terpengaruh"); ok("tandai sudah di-upload (dengan konfirmasi) per tanggal");
  /* 5. unduh ulang bila dicentang; batalkan tanda */
  await p.getByText("(unduh ulang)").click(); f = await get(`[data-dl="${d1}:st"]`); assert.equal(f.name, `adjust_stock_${d1}_ulang.xlsx`); assert.equal(f.rows.length - 1, 2);
  await p.click(`[data-unmark="${d1}"]`); await p.locator('[data-dlg="yes"]').click(); await p.waitForTimeout(500);
  assert.equal(await p.locator(`[data-tgl="${d1}"] [data-mark]`).count(), 1, "kembali belum di-upload"); ok("unduh ulang & batalkan tanda");
  /* 6. tampilan per PIC (berkas per kelompok PIC) tetap ada */
  await p.getByRole("radio", { name: "Per PIC" }).click().catch(() => p.getByText("Per PIC", { exact: true }).click()); await p.waitForSelector("[data-grp]"); await p.locator("[data-grp] > button").first().click(); await p.waitForSelector('[data-dl="st"]'); ok("tampilan Per PIC utuh");
  /* 7. data lama tidak berubah oleh tanda */
  assert.equal((await ls()).log.filter((e) => e.a === "ok").length, 3, "hasil SO tidak berubah");
  assert.deepEqual(errs, []); await browser.close(); console.log("Tes adjustment per tanggal LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
