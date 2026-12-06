/* Tes UI halaman Hasil untuk logika 2 tahap: data rak Item campuran → kartu Tahap 1 / Tahap 2 dan isi berkas (lewat tombol Salin). Butuh build:offline + Playwright. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const now = new Date().toISOString(), person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const racks = { "A1-02-B": { area: "A1", status: "", items: [["OK", 10], ["BEDA", 20], ["SALAH", 7]].map(([s, q]) => ({ s, n: s, q })) }, "A1-03-A": { area: "A1", status: "", items: [{ s: "9001", n: "x", q: 9000 }] }, "A1-04-A": { area: "A1", status: "", items: [{ s: "7", n: "y", q: 5 }] } };
const row = (sku, sys, act, x = 0) => ({ sku, name: sku, sys, act, x });
const ent = (id, rack, type, rows) => ({ id, t: now, a: "ok", rack, area: "A1", pic: "p_a", name: "Andi", type, rows });
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")] }, racks, names: {}, rackUpd: { A1: 1 },
  log: [ent("e1", "A1-02-B", "item", [row("OK", 10, 10), row("BEDA", 20, 25), row("SALAH", 7, 0), row("BARU", 0, 12, 1)]), ent("e2", "A1-03-A", "stock", [row("9001", 9000, 8000)]), ent("e3", "A1-04-A", "item", [row("7", 5, 5)])] };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ["clipboard-read", "clipboard-write"] }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
  await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
  await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await p.locator('#nav [data-tab="adj"]:visible').first().click(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); await p.waitForSelector("[data-grp]"); assert.equal(await p.locator("[data-dl]").count(), 0, "Admin: berkas baru muncul setelah memilih kelompok PIC"); await p.locator("[data-grp] > button").first().click(); await p.waitForSelector("[data-dl]");
  const txt = await p.locator("main").innerText();
  assert.match(txt, /3 rak selesai SO/); assert.match(txt, /1 rak koreksi Stock · 2 rak koreksi Item/, "hitungan per tipe rak");
  const card = async (k) => (await p.locator(`[data-dl="${k}"]`).locator("xpath=ancestor::div[contains(concat(' ',@class,' '),' it ')][1]").innerText());
  assert.match(await card("n0"), /Tahap 1/); assert.match(await card("n0"), /1 baris/, "Tahap 1: hanya SALAH");
  assert.match(await card("st"), /Tahap 2 · Stock/); assert.match(await card("st"), /3 baris/, "Tahap 2: BEDA (+5), BARU (+12), 9001 (−1000) dalam satu berkas");
  assert.equal(await p.locator("[data-dl=\"n1\"]").count(), 0, "tidak ada berkas ke-3");
  assert.ok((await p.locator('[data-dl]').evaluateAll((e) => e.map((x) => x.getAttribute("data-dl")))).join() === "n0,st", "tepat 2 kartu: Tahap 1 lalu Tahap 2");
  const body = async (k) => { await p.locator(`[data-copy="${k}"]`).click(); await p.waitForTimeout(300); const t = (await p.locator("#cp").count()) ? await p.inputValue("#cp") : await p.evaluate(() => navigator.clipboard.readText()); return t.trim().split("\n").slice(1).map((l) => l.split("\t")); /* baris 1 = header kolom */ };
  const n0 = await body("n0"), st = await body("st");
  const tgl = new Date().toLocaleDateString("en-GB"); assert.ok([...n0, ...st].every((r) => r[0] === tgl), "Tanggal pada salinan berformat dd/mm/yyyy");
  const flat = (rs) => rs.map((r) => [r[3], r[4], r[6]].join("|")).sort();
  assert.deepEqual(flat(n0), ["A1-02-B|SALAH|-7"], "isi berkas Tahap 1 (minus stok WMS)");
  assert.deepEqual(flat(st), ["A1-02-B|BARU|12", "A1-02-B|BEDA|5", "A1-03-A|9001|-1000"], "isi berkas Tahap 2 (Stock − / +)");
  assert.ok(!/(\bOK\b)/.test([...n0, ...st].map((r) => r[4]).join(" ")), "item sesuai (OK) tidak ada di berkas mana pun");
  await p.screenshot({ path: resolve(__dirname, "../.test-build/adjust-ui.png") }); assert.deepEqual(errs, []); await b.close(); console.log("Tes UI adjustment LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
