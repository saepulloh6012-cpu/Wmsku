/* Poles UX: transisi halaman, pintasan "/" ke kolom cari, isi jumlah terpilih saat difokus, dan getar singkat saat berhasil/gagal. Butuh build:offline + Playwright. */
const { chromium } = require("playwright"); const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const SEED = { conf: { areas: [{ code: "G", master: 0, pic: "p_e", active: true, moves: [] }], people: [person("p_e", "Encup", "pic")] }, rackUpd: { G: 1 }, log: [], names: {},
  racks: { "G-08": { area: "G", status: "Active", items: [{ s: "111", n: "KRAN", q: 12 }] }, "G-09": { area: "G", status: "Active", items: [{ s: "222", n: "SEAL", q: 5 }] } } };
(async () => {
  const b = await chromium.launch(); let n = 0; const ok = (m) => { n++; console.log("  ✓ " + m); };
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000); p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); window.__vib = []; navigator.vibrate = (x) => { window.__vib.push(x); return true; };
    const sel = HTMLInputElement.prototype.select; window.__sel = 0; HTMLInputElement.prototype.select = function () { window.__sel++; return sel.call(this); }; }, SEED);
  await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
  await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Encup" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
  await p.click("body", { position: { x: 700, y: 400 } }); await p.keyboard.press("/");
  /* 1. transisi halaman: tiap pindah tab membuat wadah halaman baru dengan animasi masuk */
  await p.evaluate(() => { window.__m = document.querySelector("main"); });
  const awal = await p.evaluate(() => document.querySelector("#nav [aria-current=page]")?.getAttribute("data-tab")), tujuan = awal === "rak" ? "adj" : "rak";
  await p.locator(`#nav [data-tab="${tujuan}"]:visible`).first().click(); await p.waitForTimeout(250);
  assert.equal(await p.evaluate(() => document.querySelector("main") !== window.__m), true); assert.match(await p.evaluate(() => document.querySelector("main").className), /page-in/); ok("pindah tab: halaman masuk dengan animasi");
  await p.locator('#nav [data-tab="rak"]:visible').first().click(); await p.waitForSelector("[data-rack]");
  /* 2. "/" fokus ke kolom cari; tidak mencuri "/" saat mengetik */
  await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("/");
  assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.closest(".fi") !== null), true, "fokus ke kolom cari"); await p.keyboard.type("a/b"); assert.equal(await p.locator(".fi input").first().inputValue(), "a/b"); await p.locator(".fi input").first().fill(""); ok(`pintasan "/" ke kolom cari, tetap bisa mengetik "/"`);
  /* 3. jumlah: terpilih saat difokus; berhasil = getar ringan */
  await p.locator('[data-rack="G-08"]').click(); await p.waitForSelector("#shc"); const s0 = await p.evaluate(() => window.__sel);
  await p.locator("#shc input[type=number]").first().click(); assert.ok((await p.evaluate(() => window.__sel)) > s0, "isi terpilih saat difokus"); ok("kolom jumlah memilih isi saat difokus");
  await p.click('[data-act="allok"]'); await p.waitForTimeout(300); const v = await p.evaluate(() => window.__vib); assert.ok(v.includes(12), "getar ringan saat rak tersimpan: " + JSON.stringify(v)); ok("getar ringan saat berhasil");
  assert.deepEqual(errs, []); await ctx.close(); await b.close(); console.log(`Tes poles UX LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
