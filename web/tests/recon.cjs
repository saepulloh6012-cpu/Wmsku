/* Tes layar Rekonsiliasi SPM: Admin mengimpor file QAD + WMS (satu workbook dengan dua lembar, seperti Excel "Pelajari"), hasil dicocokkan per SPM,
   disimpan per tanggal; Supervisor hanya melihat (tanpa kartu import); file yang salah ditolak dengan pesan jelas; impor ulang menggantikan.
   Butuh build:offline, Playwright + Chromium, xlsx@0.18.5 (XLSX_DIR). */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const X = require(process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8"), LIB = readFileSync((process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx") + "/dist/xlsx.full.min.js", "utf8");
const S = JSON.parse(readFileSync(resolve(__dirname, "recon-sample.json"), "utf8"));
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const SEED = { conf: { areas: [{ code: "G", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin"), person("p_sv", "Sari", "supervisor")] }, racks: {}, names: {}, rackUpd: {}, log: [], hist: [] };
const wb = (sheets) => { const w = X.utils.book_new(); for (const [n, rows] of Object.entries(sheets)) X.utils.book_append_sheet(w, X.utils.aoa_to_sheet(rows), n); return X.write(w, { type: "buffer", bookType: "xlsx" }); };
const XL = { name: "pelajari.xlsx", mimeType: "application/octet-stream", buffer: wb({ "Import - QAD": S.qad, "Import-WMS": S.wms }) };
const ok = (m) => console.log("  ✓ " + m);
(async () => {
  const browser = await chromium.launch();
  const open = async (who, vp = { width: 390, height: 844 }, state) => {
    const ctx = await browser.newContext({ viewport: vp }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, state || SEED);
    await p.route("**/*", (r) => { const u = r.request().url(); return u === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : u.includes("xlsx") ? r.fulfill({ contentType: "text/javascript", body: LIB }) : r.abort(); });
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: who }); await p.click("#lg-go"); await p.waitForSelector("#nav");
    const tab = async () => { if (await p.locator('#nav [data-tab="rec"]:visible').count()) await p.locator('#nav [data-tab="rec"]:visible').first().click(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="rec"]'); } await p.waitForTimeout(250); };
    return { ctx, p, errs, tab, dlg: async (name) => { await p.locator(".dlg").getByRole("button", { name, exact: true }).click(); await p.waitForTimeout(200); }, ls: () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3"))) };
  };
  /* 1. Admin: kosong → import → pratinjau → simpan */
  let saved;
  { const { ctx, p, errs, tab, dlg, ls } = await open("Boss"); await tab();
    assert.equal(await p.locator("#rc-import").count(), 1, "Admin melihat kartu import"); assert.match(await p.locator("main").innerText(), /Belum ada hasil rekonsiliasi/);
    /* file yang salah ditolak: WMS dimasukkan ke slot QAD */
    await p.setInputFiles("#rc-qad", { name: "wms.xlsx", mimeType: "application/octet-stream", buffer: wb({ A: S.wms }) }); await p.waitForSelector('[data-rc-slot="qad"] .al');
    assert.match(await p.locator('[data-rc-slot="qad"]').innerText(), /Comment Data\[01\] atau Quantity Shipped tidak ditemukan/); assert.equal(await p.locator("[data-rc-preview]").count(), 0); ok("file salah ditolak dengan pesan jelas");
    await p.setInputFiles("#rc-qad", XL); await p.waitForSelector('[data-rc-ok="qad"]'); assert.equal(await p.locator('[data-rc-slot="qad"] .al').count(), 0, "pesan galat hilang setelah file benar");
    assert.equal(await p.locator("[data-rc-preview]").count(), 0, "pratinjau menunggu kedua file");
    await p.setInputFiles("#rc-wms", XL); await p.waitForSelector("[data-rc-preview]");
    const pv = await p.locator("[data-rc-preview]").innerText(); assert.match(pv, /31\s*SPM/); assert.match(pv, /25\s*Sesuai/); assert.match(pv, /6\s*Tidak sesuai/); assert.match(pv, /80,6% sesuai/); assert.match(pv, /56\.442/); assert.match(pv, /56\.376/); assert.match(pv, /2 baris QAD \(2\.875 Btg\)/); ok("pratinjau: 31 SPM, 25 sesuai, 80,6%, baris QAD tanpa SPM diperingatkan");
    await p.click('[data-act="rc-save"]'); await p.waitForTimeout(200); assert.match(await p.locator(".dlg").innerText(), /1 tanggal \(31 SPM, 25 sesuai\)/); await dlg("Simpan"); await p.waitForTimeout(300);
    assert.equal(await p.locator("[data-rc-preview]").count(), 0, "import dikosongkan setelah simpan");
    assert.equal((await p.locator('[data-rc="kpi"]').innerText()).trim(), "80,6%"); assert.equal((await p.locator('[data-rc="ok"]').innerText()).trim(), "25/31");
    assert.match(await p.locator('[data-rc="date"]').innerText(), /18 Des 2026/);
    const bad = await p.locator("[data-rc-spm]").evaluateAll((l) => l.map((e) => e.getAttribute("data-rc-spm"))); assert.equal(bad.length, 6, "bawaan: hanya yang tidak sesuai"); assert.equal(bad[0], "26120961", "selisih terbesar (−308) di atas");
    assert.equal(await p.locator('[data-rc-spm="26121013"] [class*="tg"]').innerText(), "Selisih"); assert.match(await p.locator('[data-rc-spm="26121013"]').innerText(), /WMS 520 · QAD 700 · selisih \+180/);
    await p.click('[aria-label="Tampilkan"] button:nth-child(2)'); assert.equal(await p.locator("[data-rc-spm]").count(), 31, "Semua = 31 SPM");
    /* logo Adjustment muncul hanya bila ada selisih: baris tidak sesuai, kotak ringkasan, catatan, dan ringkasan harian */
    assert.equal(await p.locator("[data-rc-spm] [data-rc-adj]").count(), 6, "6 SPM tidak sesuai bertanda logo Adjustment"); assert.equal(await p.locator('[data-rc-spm][data-rc-st="ok"] [data-rc-adj]').count(), 0, "SPM sesuai tanpa logo");
    assert.equal(await p.locator('[data-rc-spm]:not([data-rc-st="ok"])').count(), 6); assert.match(await p.locator('[data-rc="adj-note"]').innerText(), /6 SPM perlu adjustment[\s\S]*selisih Qty/); assert.equal(await p.locator('[data-rc="strip"] [data-rc-adj]').count(), 1); assert.ok(await p.locator('[data-rc-day] [data-rc-adj]').count() >= 1, "ringkasan harian bertanda"); assert.equal(await p.locator('[data-rc-adj]').first().getAttribute("aria-label"), "Perlu adjustment");
    ok("logo Adjustment muncul pada 6 SPM selisih, kotak ringkasan, catatan, dan ringkasan harian; SPM sesuai tanpa logo");
    await p.fill("#rc-q", "sukses"); assert.equal(await p.locator("[data-rc-spm]").count() > 0 && await p.locator("[data-rc-spm]").count() < 31, true, "cari pelanggan"); await p.fill("#rc-q", "26120821"); assert.equal(await p.locator("[data-rc-spm]").count(), 1, "cari nomor SPM"); await p.fill("#rc-q", "");
    assert.match(await p.locator("#rc-days").innerText(), /18 Des 2026[\s\S]*31 SPM · 6 tidak sesuai · WMS 56\.442 · QAD 56\.376 · 99,88%/); ok("ringkasan harian sama dengan sheet Summary Excel (99,88%)");
    saved = await ls(); saved.who = ""; assert.equal(saved.recon.length, 1); assert.equal(saved.recon[0].id, "2026-12-18"); assert.equal(saved.recon[0].rows.length, 31); assert.equal(saved.recon[0].by, "Boss");
    assert.equal(await p.locator("#rc-qad").count(), 0, "setelah ada data, kartu import diringkas"); assert.ok(await p.locator("#rc-days").boundingBox().then((b) => b.y) > await p.locator("#rc-detail").boundingBox().then((b) => b.y), "hasil hari terpilih di atas ringkasan harian");
    /* impor ulang tanggal yang sama = peringatan + menggantikan (bukan menggandakan) */
    await p.click('[data-act="rc-open"]'); await p.setInputFiles("#rc-qad", XL); await p.setInputFiles("#rc-wms", XL); await p.waitForSelector("[data-rc-preview]"); await p.click('[data-act="rc-save"]'); await p.waitForTimeout(200);
    assert.match(await p.locator(".dlg").innerText(), /2026-12-18 sudah pernah diimpor[\s\S]*DIGANTIKAN/); await dlg("Simpan"); await p.waitForTimeout(300);
    assert.equal((await ls()).recon.length, 1, "tanggal yang sama digantikan"); assert.ok((await ls()).recon[0].m > saved.recon[0].m, "versi lebih baru");
    /* batal tidak mengubah apa pun */
    await p.click('[data-act="rc-open"]'); await p.setInputFiles("#rc-qad", XL); await p.setInputFiles("#rc-wms", XL); await p.waitForSelector("[data-rc-preview]"); await p.click('[data-act="rc-clear"]'); assert.equal(await p.locator("[data-rc-preview]").count(), 0); assert.equal(await p.locator("#rc-qad").count(), 0, "Batal: kartu import kembali ringkas");
    assert.deepEqual(errs, []); ok("Admin: import QAD + WMS, simpan per tanggal, impor ulang menggantikan"); await ctx.close(); }
  /* 2. Supervisor: hanya melihat hasil yang sudah ada */
  for (const [vp, nm] of [[{ width: 390, height: 844 }, "HP"], [{ width: 820, height: 1180 }, "tablet"], [{ width: 1280, height: 800 }, "desktop"]]) {
    const { ctx, p, errs, tab } = await open("Sari", vp, saved); await tab();
    assert.equal(await p.locator("#rc-import").count(), 0, "Supervisor tanpa kartu import"); assert.equal(await p.locator('input[type="file"]').count(), 0, "tanpa input file");
    assert.equal((await p.locator('[data-rc="kpi"]').innerText()).trim(), "80,6%"); assert.equal(await p.locator("[data-rc-spm]").count(), 6);
    const sw = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(sw <= 1, `${nm}: tanpa geser horizontal (${sw})`);
    if (nm === "HP") { const kecil = await p.locator("main button:visible, main input:visible, main label.btn:visible").evaluateAll((l) => l.map((e) => { const b = e.getBoundingClientRect(); return [e.textContent.trim().slice(0, 20) || e.id, Math.round(b.height)]; }).filter(([, h]) => h < 44)); assert.deepEqual(kecil, [], "area ketuk >= 44 px di HP"); }
    assert.deepEqual(errs, []); await ctx.close(); }
  ok("Supervisor (HP, tablet, desktop): hanya memantau, tanpa import, tanpa geser horizontal");
  /* 3. PIC tidak punya menu Rekonsiliasi */
  { const { ctx, p } = await open("Andi"); assert.equal(await p.locator('#nav [data-tab="rec"]').count(), 0, "PIC tanpa menu Rekonsiliasi"); await ctx.close(); ok("PIC tidak melihat menu Rekonsiliasi"); }
  await browser.close(); console.log("Tes layar Rekonsiliasi LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
