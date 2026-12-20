/* Analisis akurasi di Dashboard (ujung ke ujung): angka sama dengan kartu KPI yang ada, filter Cakupan/Sorot, breakdown yang bisa diklik,
   drill-down rak → baris, ekspor hasil filter, ganti tanggal, dan layar sempit. Butuh build:offline + Playwright + xlsx@0.18.5 (XLSX_DIR). */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const XDIR = process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx", X = require(XDIR), XJS = readFileSync(resolve(XDIR, "dist/xlsx.full.min.js"), "utf8");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const racks = {}, log = []; let n = 0;
const AREAS = [["A1", "p_a", 14, 14], ["B1", "p_b", 12, 12], ["C1", "p_c", 10, 14]];
for (const [code, pic, cnt] of AREAS) for (let i = 1; i <= cnt; i++) {
  const rack = `${code}-${String(i).padStart(2, "0")}-A`; racks[rack] = { area: code, status: "", items: [] }; n++;
  if (i % 6 === 0) continue; /* belum dicek */
  const rows = [{ sku: String(1000 + i), name: "Pipa PVC " + i, sys: 20, act: 20, x: 0 }];
  if (i % 7 === 0) rows.push({ sku: "2001", name: "Lem Pipa 100 gr", sys: 6, act: 0, x: 0 });
  if (i % 5 === 0) rows.push({ sku: "3001", name: "Kran Air Kuningan", sys: 10, act: 7, x: 0 });
  if (i % 4 === 0) rows.push({ sku: "3002", name: "Klem Selang", sys: 10, act: 13, x: 0 });
  if (i % 11 === 0 || (code === "B1" && i === 3)) rows.push({ sku: "9009", name: "Barang tak dikenal", sys: 0, act: 4, x: 1 });
  log.push({ id: "e" + n, t: new Date(Date.now() - n * 60000).toISOString(), a: "ok", rack, area: code, pic, name: pic, type: "stock", rows });
}
const seed = { conf: { areas: AREAS.map(([code, pic, , master]) => ({ code, master, pic, active: true, moves: [] })), people: [P("p_adm", "Boss", "admin"), P("p_a", "Andi", "pic"), P("p_b", "Budi", "pic"), P("p_c", "Cici", "pic")] }, racks, names: {}, rackUpd: { A1: 1, B1: 1, C1: 1 }, log };
(async () => {
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  async function open(w = 1440, h = 900, { sheetjs = true } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, acceptDownloads: true }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, seed);
    await p.route("**/*", (r) => { const u = r.request().url(); if (u === "https://app.test/") return r.fulfill({ contentType: "text/html", body: HTML }); if (sheetjs && u.includes("xlsx.full.min.js")) return r.fulfill({ contentType: "text/javascript", body: XJS }); return r.abort(); });
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
    await p.evaluate(() => [...document.querySelectorAll("#nav [data-tab]")].find((e) => /dash/i.test(e.getAttribute("data-tab")))?.click()); await p.waitForSelector("#acc"); return { ctx, p, errs };
  }
  const met = (p, name) => p.locator(`#acc [aria-label="Metrik akurasi"] button`, { hasText: name }), dim = (p, name) => p.locator(`#acc [aria-label="Dimensi breakdown"] button`, { hasText: name });
  const txt = (p, s) => p.locator(s).first().innerText(), num = async (p, s) => +(await txt(p, s)).replace(/[^\d]/g, "");
  const kpi = (p, area, k) => txt(p, `#kpi-area [data-area="${area}"] [data-kpi="${k}"] [data-pct]`), kpiAll = (p, k) => txt(p, `#kpi-all [data-kpi="${k}"] [data-pct]`);
  const pct = (p) => txt(p, "#acc-pct"), count = async (p) => +(await txt(p, "[data-count]")).match(/^(\d+)/)[1];
  const pctNorm = (s) => s.replace(",", ".").trim();
  { const { ctx, p, errs } = await open();
    /* 1. tanpa filter = kartu Semua area (kedua metrik) */
    assert.equal(pctNorm(await pct(p)), pctNorm(await kpiAll(p, "item"))); await met(p, "Stock per Bin").click(); assert.equal(pctNorm(await pct(p)), pctNorm(await kpiAll(p, "bin"))); await met(p, "Kesesuaian Item").click(); ok("akurasi tanpa filter sama persis dengan kartu 'Semua area' (Item dan Bin)");
    assert.equal(await count(p), 36, "36 rak di data"); assert.match(await txt(p, '[data-kpi="head"]'), /24 sesuai dari 40 rak[\s\S]*sementara, 9 belum dicek/, "pembagi memakai master (C1: 14)");
    /* 2. klik batang Area = filter Cakupan: persen sama dengan baris area itu; batang area lain tetap terlihat */
    await p.click('[data-bar="area:C1"]'); assert.equal(pctNorm(await pct(p)), pctNorm(await kpi(p, "C1", "item"))); assert.equal(await p.locator('[data-chip="aC1"]').count(), 1); assert.equal(await p.locator("#acc-groups [data-bar]").count(), 3); assert.equal(await count(p), 10);
    await p.click('[data-bar="area:A1"]'); assert.equal(await count(p), 24, "dua area terpilih (C1 + A1)"); await p.click('[data-bar="area:A1"]'); await p.click('[data-bar="area:C1"]'); assert.equal(await p.locator("[data-chips]").count(), 0); ok("klik batang Area memfilter cakupan: persen = baris area itu, batang area lain tetap tampil, bisa pilih lebih dari satu");
    /* 3. filter Sorot (status) tidak mengubah persen; tile = jumlah di daftar */
    const before = await pct(p); await p.click('[data-tile="bad"]'); const nb = await num(p, '[data-tile="bad"] b'); assert.equal(await count(p), nb); assert.equal(await pct(p), before, "sorot tidak mengubah akurasi"); assert.equal(await p.locator('#acc-racks [data-rack]:not([data-status="bad"])').count(), 0); ok(`tile 'Tidak sesuai' (${nb}) menyaring daftar tanpa mengubah persen`);
    /* 4. breakdown Penyebab: metrik Item hanya penyebab item; klik = filter; hitungan batang = isi daftar */
    await p.click('[data-tile="bad"]'); await dim(p, "Penyebab").click(); assert.deepEqual(await p.locator("#acc-groups [data-bar]").evaluateAll((e) => e.map((x) => x.dataset.bar).sort()), ["cause:asing", "cause:hilang"], "hanya penyebab yang berlaku pada data (sistem0 tidak ada), qty tidak ikut di metrik Item");
    const hilang = await p.locator('[data-bar="cause:hilang"]').innerText(), nh = +hilang.match(/(\d+) rak/)[1]; await p.click('[data-bar="cause:hilang"]'); assert.equal(await count(p), nh); assert.equal(await p.locator('[data-chip="ca"]').count(), 1);
    await p.locator("#acc-racks [data-rack] button").first().click(); assert.ok(await p.locator('[data-line="2001"]').count() > 0, "baris item penyebab tampil saat rak dibuka"); assert.match(await p.locator("[data-detail]").first().innerText(), /6 → 0[\s\S]*-6[\s\S]*Tidak ada di rak/); ok(`breakdown Penyebab: 'Tidak ada di rak' = ${nh} rak; membuka rak menampilkan baris (6 → 0, −6)`);
    /* 5. metrik Bin menambah penyebab qty; ganti metrik membuang penyebab yang tak berlaku */
    await p.click('[data-act="acc-reset"]'); await met(p, "Stock per Bin").click(); assert.deepEqual(await p.locator("#acc-groups [data-bar]").evaluateAll((e) => e.map((x) => x.dataset.bar).sort()), ["cause:asing", "cause:hilang", "cause:kurang", "cause:lebih"]);
    await p.click('[data-bar="cause:kurang"]'); assert.equal(await p.locator('[data-chip="ca"]').count(), 1); await met(p, "Kesesuaian Item").click(); assert.equal(await p.locator('[data-chip="ca"]').count(), 0, "penyebab qty dibuang saat kembali ke metrik Item"); ok("metrik Bin menambah Qty kurang/lebih; kembali ke Item membuang filter qty yang tak berlaku");
    /* 6. PIC: klik Budi = area B1 */
    await p.click('[data-act="acc-reset"]').catch(() => {}); await dim(p, "PIC").click(); await p.click('[data-bar^="pic:"]:has-text("Budi")'); assert.equal(pctNorm(await pct(p)), pctNorm(await kpi(p, "B1", "item"))); assert.match(await txt(p, '[data-chip="pic"]'), /PIC: Budi/); ok("klik PIC Budi: persen = Area B1 (milik Budi)");
    /* 7. breakdown Item: urut terbanyak; klik = filter item */
    await p.click('[data-act="acc-reset"]'); await dim(p, "Item").click(); const items = await p.locator("#acc-groups [data-bar]").evaluateAll((e) => e.map((x) => x.dataset.bar)); assert.deepEqual(items, ["item:2001", "item:9009"], "2001 (4 rak) lalu 9009 (3 rak)"); await p.click('[data-bar="item:2001"]'); assert.equal(await count(p), 4); ok("breakdown Item: Lem Pipa 100 gr di 4 rak, klik = daftar 4 rak");
    /* 8. pencarian teks (Bin) menemukan lewat nama item; reset memulihkan */
    await p.click('[data-act="acc-reset"]'); await met(p, "Stock per Bin").click(); await p.fill("#acc-q", "kran air"); assert.ok((await count(p)) > 0); assert.equal(await p.locator('#acc-racks [data-rack]:not([data-status="bad"])').count(), 0); await p.fill("#acc-q", "tidak-ada-xyz"); assert.equal(await count(p), 0); await p.click('[data-act="acc-reset"]'); assert.equal(await count(p), 36); ok("pencarian lewat nama item, hasil kosong, dan Reset memulihkan 36 rak");
    assert.deepEqual(errs, []); await ctx.close(); }
  /* 9. ekspor hasil filter: xlsx (SheetJS) dan CSV (SheetJS tak tersedia) memuat baris yang sama dengan daftar */
  { const { ctx, p } = await open(); await met(p, "Stock per Bin").click(); await p.click('[data-bar="cause:kurang"]') .catch(async () => { await dim(p, "Penyebab").click(); await p.click('[data-bar="cause:kurang"]'); });
    const nr = await count(p), [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-act="acc-export"]')]); assert.match(d.suggestedFilename(), /^akurasi_bin_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const rows = X.utils.sheet_to_json(X.read(readFileSync(await d.path()), { type: "buffer" }).Sheets["Akurasi"], { header: 1 }); assert.deepEqual(rows[0], ["Area", "PIC", "Rak", "Status", "Kode Item", "Nama Item", "Sistem", "Fisik", "Selisih", "Penyebab", "Waktu SO", "Pencatat"]);
    assert.equal(new Set(rows.slice(1).map((r) => r[2])).size, nr, "jumlah rak di berkas = daftar"); assert.ok(rows.slice(1).every((r) => r[9] === "Qty kurang" && r[8] < 0)); ok(`ekspor Excel: ${rows.length - 1} baris untuk ${nr} rak, header dan penyebab benar`); await ctx.close(); }
  { const { ctx, p } = await open(1440, 900, { sheetjs: false }); const [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-act="acc-export"]')]); assert.match(d.suggestedFilename(), /\.csv$/); const t = readFileSync(await d.path(), "utf8"); assert.ok(t.startsWith("\uFEFF\"Area\",\"PIC\",\"Rak\"")); assert.ok(t.trim().split(/\r?\n/).length > 36); ok("tanpa SheetJS: jatuh ke CSV (UTF-8 BOM) dengan baris yang sama"); await ctx.close(); }
  /* 10. ganti tanggal: analisis mengikuti posisi tanggal dan tetap sama dengan kartu Semua area */
  { const { ctx, p } = await open(); const y = new Date(Date.now() - 864e5), q = (v) => String(v).padStart(2, "0"); await p.fill("#kpi-date", `${y.getFullYear()}-${q(y.getMonth() + 1)}-${q(y.getDate())}`); await p.waitForTimeout(400);
    assert.equal(pctNorm(await pct(p)), pctNorm(await kpiAll(p, "item"))); ok("ganti tanggal laporan: analisis tetap sama dengan kartu Semua area"); await ctx.close(); }
  /* 11. HP: tanpa scroll horizontal (320 dan 390), target ketuk ≥ 44px */
  for (const w of [320, 390]) { const { ctx, p } = await open(w, 800); await p.click('[data-bar="area:C1"]');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${w}px tanpa scroll horizontal`);
    const kecil = await p.evaluate(() => [...document.querySelectorAll("#acc button, #acc select, #acc input")].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent || e.getAttribute("aria-label") || e.id).trim().slice(0, 30))); assert.deepEqual(kecil, [], `${w}px: target ketuk ≥ 44px`); await ctx.close(); }
  ok("320 dan 390 px: tanpa scroll horizontal, semua kontrol ≥ 44px");
  await browser.close(); console.log("Tes analisis akurasi (layar) LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
