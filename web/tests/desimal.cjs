/* Regresi stok desimal: rak dengan stok sistem desimal bisa diselesaikan, berkas adjustment bebas galat pecahan,
   dan barang bersatuan bulat tetap wajib angka bulat. Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path"), baca = require("./baca-xlsx.cjs");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" }), item = (s, q) => ({ s, n: "Barang " + s, q });
const rack = (...items) => ({ area: "A1", status: "", items });
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")], racks: {}, sched: [] },
  racks: { "A1-01-A": rack(item("1", 12.5), item("2", 4)), "A1-02-A": rack(item("3", 2.2)), "A1-03-A": rack(item("4", 0.3)), "A1-04-A": rack(item("5", 7.5)) }, log: [], names: {}, rackUpd: {} };
(async () => {
  const browser = await chromium.launch(), p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, timezoneId: "Asia/Jakarta" })).newPage(), errs = []; p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errs.push(e.message));
  await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Andi" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
  const tab = async (t) => { await (async (P, t) => { const nav = P.locator(`#nav [data-tab="${t}"]:visible`); if (await nav.count()) await nav.first().click(); else { await P.locator('header [data-act="menu"]').click(); await P.locator(`#drawer [data-tab="${t}"]`).click(); } })(p, t); await p.waitForTimeout(250); };
  const open = async (c) => { await tab("rak"); await p.locator('[aria-label="Status SO"] button:has-text("Semua")').click(); await p.locator(`[data-rack="${c}"]`).click(); await p.waitForSelector("#shc"); await p.waitForTimeout(300); };
  const save = async () => { await p.click('[data-act="saveRack"]'); await p.waitForTimeout(300); };
  const last = (c) => p.evaluate((c) => JSON.parse(localStorage.getItem("so_rak_v3")).log.filter((e) => e.rack === c).at(-1), c);

  await open("A1-01-A");
  assert.equal(await p.getAttribute("#a0", "inputmode"), "decimal", "stok desimal: keyboard desimal"); assert.equal(await p.getAttribute("#a1", "inputmode"), "numeric");
  await p.fill("#a0", "12.5"); await p.fill("#a1", "3.5"); await save();
  assert.match(await p.locator("#toasts").innerText(), /angka bulat/); assert.equal(await last("A1-01-A"), undefined, "barang bulat menolak desimal");
  await p.fill("#a1", "4"); await p.fill("#a0", "-1"); await save(); assert.equal(await last("A1-01-A"), undefined, "negatif ditolak");
  await p.click('[data-act="allok"]'); await p.waitForTimeout(300);
  assert.deepEqual((await last("A1-01-A")).rows.map((r) => r.act), [12.5, 4], "'Semua Sesuai' tersimpan untuk stok desimal");

  await open("A1-02-A"); await p.click('#shc button[aria-label="Tambah"]'); assert.equal(await p.inputValue("#a0"), "3.2", "tombol + tanpa galat pecahan");
  assert.match(await p.locator("#shc").innerText(), /Selisih \+1(?![.\d])/); await save(); assert.equal((await last("A1-02-A")).rows[0].act, 3.2);
  await open("A1-03-A"); await p.fill("#a0", "0.1"); assert.match(await p.locator("#shc").innerText(), /Selisih −0\.2(?!\d)/); await save();
  await open("A1-04-A"); await p.locator('[aria-label="Cara koreksi"] button:has-text("Item")').click(); await p.fill("#a0", "0"); await save();

  await tab("adj");
  const file = async (k) => { const [d] = await Promise.all([p.waitForEvent("download"), p.locator(`[data-dl="${k}"]`).click()]); return baca.rows(readFileSync(await d.path())).slice(1).map((r) => [r[3], r[6]].join("|")).sort(); };
  assert.deepEqual(await file("n0"), ["A1-04-A|-7.5"], "Tahap 1: minus stok desimal");
  assert.deepEqual(await file("st"), ["A1-02-A|1", "A1-03-A|-0.2"], "Tahap 2: selisih desimal bersih");

  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("so_rak_v3")); d.who = "p_adm"; localStorage.setItem("so_rak_v3", JSON.stringify(d)); }); await p.setViewportSize({ width: 1280, height: 844 }); await p.reload(); await p.waitForSelector("#nav");
  await tab("sel"); const t = await p.locator("main").innerText(); assert.match(t, /3 rak dengan selisih/); assert.doesNotMatch(t, /\d\.\d{7,}/, "tidak ada angka dengan galat pecahan");
  assert.deepEqual(errs, []); await browser.close(); console.log("Tes stok desimal LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
