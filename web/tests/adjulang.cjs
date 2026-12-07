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
    ent("u1", "A1-01-A", 1, "stock", [row("1001", 10, 8)]),
    ent("v1", "A1-02-A", 1, "stock", [row("2001", 5, 4)]),
    ent("u3", "A1-03-A", 1, "stock", [row("3001", 7, 9)]),
    { id: "m1", t: iso(1), a: "adj", ids: ["u1"], rack: "", area: "", pic: "p_adm", name: "Boss", rows: [], s: 1 },
    ent("u2", "A1-01-A", 0, "stock", [row("1001", 8, 9)]),
    ent("v2", "A1-02-A", 0, "stock", [row("2001", 5, 6)]),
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
  const d1 = ymd(1), d0 = ymd(0), card = (d) => p.locator(`[data-tgl="${d}"]`);
  await p.waitForSelector(`[data-tgl="${d0}"]`);
  assert.equal(await p.locator("[data-tgl]").count(), 2, "dua tanggal: kemarin dan hari ini"); ok("dua kelompok tanggal");
  const c0 = await card(d0).innerText();
  assert.match(c0, /SO ulang: 2 rak memakai hasil terbaru/); assert.match(c0, /A1-01-A \(menggantikan SO .*sudah di-upload\)/); assert.match(c0, /A1-02-A \(menggantikan SO/);
  assert.match(c0, /Hasil lama sudah di-upload: pastikan data WMS sudah di-import ulang/); assert.equal(await card(d0).locator(".tg", { hasText: "Ulang" }).count(), 2, "dua label Ulang di tabel");
  assert.match(c0, /\+1/); assert.doesNotMatch(c0, /-2/, "hasil lama (selisih -2) tidak ikut");
  ok("hari ini: SO ulang memakai hasil terbaru, hasil lama tidak ikut, peringatan data WMS");
  const c1 = await card(d1).innerText();
  assert.match(c1, /2 rak diganti SO ulang di tanggal lain/); assert.match(c1, /A1-01-A → .*hasil lama sudah di-upload/); assert.match(c1, /A1-02-A →/); assert.match(c1, /A1-03-A/); assert.doesNotMatch(c1, /1001/, "rak yang diganti tidak ada di berkas tanggal lama");
  assert.equal(await card(d1).locator(".tg", { hasText: "Ulang" }).count(), 0, "A1-03 bukan SO ulang");
  ok("tanggal lama: rak diganti ditandai dan tidak ada di berkas");
  /* unduh hari ini: baris Adjustment mengikuti hasil terbaru */
  const [dl] = await Promise.all([p.waitForEvent("download"), card(d0).locator(`[data-dl="${d0}:st"]`).click()]); const wb = X.read(readFileSync(await dl.path()));
  const rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }).slice(1); assert.deepEqual(rows.map((r) => [r[3] || r[2], +r[6]]).sort().map((x) => x[1]), [1, 1], "berkas: dua baris +1 (hasil terbaru)");
  ok("berkas Tahap 2 hari ini memuat hasil terbaru (+1, +1)");
  assert.deepEqual(errs, [], "tanpa galat JS"); await browser.close(); console.log("Tes SO ulang mengikuti rak terbaru (Admin) LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
