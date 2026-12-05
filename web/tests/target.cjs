/* Ringkasan per area: nama PIC + status terhadap target; target persen diatur Admin di Pengaturan > Target (tersimpan, tercatat di riwayat, validasi).
   Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const rk = (a, n) => ({ area: a, status: "", items: [{ s: "1", n: "Brg", q: 10 }] });
const ent = (id, rack, area, pic, name, act) => ({ id, t: new Date().toISOString(), a: "ok", rack, area, pic, name, type: "stock", rows: [{ sku: "1", name: "Brg", sys: 10, act, x: 0 }], s: 1 });
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }, { code: "A2", master: 0, pic: "p_b", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_b", "Budi", "pic"), person("p_adm", "Boss", "admin")], racks: {}, sched: [] },
  racks: { "A1-01-A": rk("A1"), "A1-02-A": rk("A1"), "A2-01-A": rk("A2"), "A2-02-A": rk("A2") }, rackUpd: {}, names: {}, who: "p_adm", hist: [],
  log: [ent("e1", "A1-01-A", "A1", "p_a", "Andi", 10), ent("e2", "A1-02-A", "A1", "p_a", "Andi", 0), ent("e3", "A2-01-A", "A2", "p_b", "Budi", 10), ent("e4", "A2-02-A", "A2", "p_b", "Budi", 10)] };
(async () => {
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Jakarta" })).newPage(); p.setDefaultTimeout(8000);
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
  await p.goto("https://app.test/"); await p.waitForSelector("#nav", { timeout: 15000 }).catch(async () => { await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); });
  const ls = () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")));
  const dash = async () => { await p.click('#nav [data-tab="dash"]:visible'); await p.waitForSelector("#kpi-sum"); };
  const row = (c) => p.locator(`#kpi-sum [data-row="${c}"]`).innerText();
  /* 1. bawaan 98%: nama PIC tampil, tanpa status warna */
  await dash(); let a1 = await row("A1"), a2 = await row("A2");
  assert.match(a1, /Andi/); assert.match(a2, /Budi/); assert.doesNotMatch(a1 + a2, /Perlu tindakan|Sesuai target|Waspada/); assert.equal(await p.locator("#kpi-sum [data-status]").count(), 0); assert.match(await p.locator("#kpi-sum").innerText(), /Target 98%/); ok("ringkasan per area: nama PIC, tanpa status hijau/kuning/merah (bawaan 98%)");
  /* 2. Admin mengubah target */
  await p.click('#nav [data-tab="set"]:visible'); await p.locator('[aria-label="Menu pengaturan"], main').getByRole("button", { name: "Target", exact: true }).first().click();
  assert.equal(await p.inputValue("#kt-target"), "98"); assert.equal(await p.inputValue("#kt-warn"), "95");
  await p.fill("#kt-target", "40"); await p.fill("#kt-warn", "60"); assert.equal(await p.locator("#kt-err").count(), 1, "waspada > target: peringatan"); assert.equal(await p.locator('[data-act="saveKpi"]').isDisabled(), true, "Simpan terkunci");
  await p.fill("#kt-target", "50"); await p.fill("#kt-warn", "30"); await p.click('[data-act="saveKpi"]'); await p.waitForTimeout(500);
  const d = await ls(); assert.deepEqual(d.conf.kpi, { target: 50, warn: 30 }); assert.ok(d.hist.some((h) => h.sec === "Target" && /50%/.test(h.text)), "tercatat di riwayat pengaturan"); ok("Admin mengatur target persen; tersimpan + tercatat riwayat; validasi");
  /* 3. status mengikuti target baru, juga setelah muat ulang */
  await dash(); a1 = await row("A1"); assert.doesNotMatch(a1, /Sesuai target|Waspada|Perlu tindakan/); assert.match(await p.locator("#kpi-sum").innerText(), /Target 50%/);
  await p.reload(); await p.waitForSelector("#nav"); await dash(); assert.match(await p.locator("#kpi-sum").innerText(), /Target 50%/); ok("target baru tampil dan bertahan setelah muat ulang; tetap tanpa status warna");
  assert.deepEqual(errs, []); await browser.close(); console.log("Tes target per area LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
