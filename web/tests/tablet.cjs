/* Tes tablet: kolom jumlah di panel isi rak harus tetap terlihat dan terbaca di HP, tablet (sentuh), dan desktop (mouse); halaman Data, notifikasi, dan login tidak rusak di tablet.
   Dulu di tablet kolom menyusut ke ±26 px (lebar isi 0) sehingga angka yang diketik tidak terlihat. Butuh build:offline + Playwright.
   CHROME_PATH (opsional) = jalur Chrome bila browser bawaan Playwright tidak terpasang. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const item = (s, n, q) => ({ s, n, q });
const SEED = { conf: { areas: [{ code: "G", master: 0, pic: "p_e", active: true, moves: [] }], people: [person("p_e", "Encup", "pic")] }, rackUpd: { G: 1 }, log: [], names: {},
  racks: { "G-08": { area: "G", status: "Active", items: [item("10172005060058", "PIPA RUCIKA STANDARD AW 2 1/2\" SC 5.8M BERWARNA ABU-ABU TEBAL", 5000), item("111", "KRAN", 12.5), item("222", "SEAL", 0)] } } };
/* [nama, lebar, tinggi, sentuh, lebar kolom minimal, lebar kolom maksimal] */
const VIEWS = [["hp", 390, 844, true, 120, 400], ["hp kecil", 320, 640, true, 90, 400], ["tablet 768 tegak", 768, 1024, true, 127, 129], ["tablet 1024 datar", 1024, 768, true, 127, 129],
  ["tablet 820 tegak", 820, 1180, true, 127, 129], ["tablet 1180 datar", 1180, 820, true, 127, 129], ["desktop 1280", 1280, 800, false, 127, 129]];
(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {});
  for (const [nama, w, h, touch, min, max] of VIEWS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Encup" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
    await p.locator('#nav [data-tab="rak"]:visible').first().click(); await p.locator('[data-rack="G-08"]').click(); await p.waitForSelector("#shc"); await p.waitForTimeout(400);
    const inp = p.locator("#shc input[type=number]").first(); await inp.click(); const nilai = w >= 640 ? "99999.999" : "5000.5"; await p.keyboard.type(nilai);
    const m = await inp.evaluate((e) => ({ w: e.getBoundingClientRect().width, cw: e.clientWidth, sw: e.scrollWidth, v: e.value }));
    assert.equal(m.v, nilai, `${nama}: nilai terketik`);
    assert.ok(m.w >= min && m.w <= max, `${nama}: lebar kolom jumlah ${Math.round(m.w)} px di luar ${min}-${max}`);
    assert.ok(m.cw >= 60 && m.sw <= m.cw + 1, `${nama}: angka terpotong (isi ${m.cw} px, perlu ${m.sw} px)`);
    /* semua kontrol baris item tetap dalam panel (tidak keluar layar) */
    const out = await p.evaluate(() => { const pn = document.querySelector("#shc").getBoundingClientRect(); return [...document.querySelectorAll("#shc .qty > *")].filter((e) => { const r = e.getBoundingClientRect(); return r.right > Math.min(pn.right, innerWidth) + 0.5 || r.left < pn.left - 0.5; }).length; });
    assert.equal(out, 0, `${nama}: ${out} kontrol jumlah keluar panel`);
    assert.deepEqual(errs, [], `${nama}: galat JS`);
    console.log(`ok  ${nama.padEnd(18)} kolom jumlah ${Math.round(m.w)} px`); await ctx.close();
  }
  /* Halaman Data (Admin, mode demo): label tombol satu baris, notifikasi tidak menutup header, kartu login cukup lebar */
  for (const [nama, w, h] of VIEWS.filter((v) => v[1] >= 640 && v[3])) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true }), p = await ctx.newPage(); p.setDefaultTimeout(6000);
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.goto("https://app.test/"); await p.waitForSelector("#lg-user");
    const card = await p.evaluate(() => document.querySelector("#lg-go").closest(".cd").getBoundingClientRect().width); assert.ok(card >= 440, `${nama}: kartu login ${Math.round(card)} px (min 440)`);
    await p.click('[data-act="demo"]'); await p.selectOption("#lg-user", { label: "Admin Demo" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await p.waitForSelector("#toasts .note");
    const top = await p.evaluate(() => document.querySelector("#toasts .note").getBoundingClientRect().top); assert.ok(top >= 100, `${nama}: notifikasi menutup header (top ${Math.round(top)} px)`);
    const nb = await p.evaluate(() => { const n = document.querySelector("#toasts .note").getBoundingClientRect(), v = document.querySelector("#nav").getBoundingClientRect(); return [n.bottom <= innerHeight, !(n.left < v.right && n.right > v.left && n.top < v.bottom && n.bottom > v.top)]; }); assert.deepEqual(nb, [true, true], `${nama}: notifikasi keluar layar / menutup menu`);
    await p.locator('#nav [data-tab="data"]:visible').first().click(); await p.waitForTimeout(500);
    const dua = await p.evaluate(() => [...document.querySelectorAll("main button, main label.btn")].filter((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 52).map((e) => e.innerText.trim().replace(/\s+/g, " ")));
    assert.deepEqual(dua, [], `${nama}: label tombol pecah 2 baris di halaman Data`);
    console.log(`ok  ${nama.padEnd(18)} login ${Math.round(card)} px, notifikasi top ${Math.round(top)} px, tombol Data 1 baris`); await ctx.close();
  }
  await b.close(); console.log("Tes tablet LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
