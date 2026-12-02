/* Tes performa & ketahanan di browser, memakai build Vite (dist/) lewat server statis lokal: Service Worker, offline, xlsx lazy,
   daftar virtual 5.000 rak, pencarian debounce, picker 20 ribu item, error boundary. Butuh: npm run build, Playwright + Chromium. */
const { chromium } = require("playwright");
const http = require("node:http"), { readFileSync, existsSync } = require("node:fs"), { createHash } = require("node:crypto");
const assert = require("node:assert/strict"), { resolve, extname } = require("node:path");
const web = resolve(__dirname, ".."), DIST = resolve(web, "dist");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const hits = [];
const server = http.createServer((q, r) => { const u = new URL(q.url, "http://x"); let f = resolve(DIST, "." + (u.pathname === "/" ? "/index.html" : u.pathname)); hits.push(u.pathname); /* tes ini menguji mode lokal: konfigurasi Supabase proyek (sync:true) tidak boleh ikut, atau header menampilkan status login */ if (u.pathname === "/supabase-config.json" || !f.startsWith(DIST) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); r.end(readFileSync(f)); });
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const NRACK = 5000, NNAMES = 15000;
const racks = {}; for (let i = 1; i <= NRACK; i++) racks[`A1-${String(i).padStart(5, "0")}`] = { area: "A1", status: "", items: [1, 2, 3].map((j) => ({ s: `SKU${i}-${j}`, n: `Barang ${i} varian ${j}`, q: 5 })) };
const names = {}; for (let i = 0; i < NNAMES; i++) names[`ART${String(i).padStart(6, "0")}`] = `Item master nomor ${i}`;
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")] }, racks, names, log: [], rackUpd: { A1: 1 } };
const login = async (p, who) => { await p.selectOption("#lg-user", { label: who }); await p.click("#lg-go"); await p.waitForTimeout(200); };
(async () => {
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const URL0 = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const ok = (m) => console.log("  ✓ " + m);
  const mk = async (o = {}) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "allow", ...o }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on("pageerror", (e) => errs.push(e.message)); return { ctx, p, errs }; };

  /* 1. Muat awal: tanpa xlsx di <head>; xlsx baru diminta saat halaman Data dibuka */
  { const { ctx, p, errs } = await mk(); let xl = 0; await ctx.route("**/cdnjs.cloudflare.com/**", (r) => { xl++; r.fulfill({ contentType: "text/javascript", body: "window.XLSX={};" }); });
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.goto(URL0); await p.waitForSelector("#lg-user"); await p.waitForTimeout(500); assert.equal(xl, 0, "xlsx tidak diminta saat start"); ok("xlsx tidak dimuat saat start");
    await login(p, "Andi"); await p.click('#nav [data-tab="data"]'); await p.waitForTimeout(1500); assert.equal(xl, 1, "xlsx dimuat saat halaman Data dibuka"); ok("xlsx dimuat otomatis saat halaman Data dibuka (1x)");
    assert.deepEqual(errs, []); await ctx.close(); }

  /* 2. Daftar rak 5.000: DOM terbatas, bisa scroll sampai akhir, pencarian di-debounce */
  { const { ctx, p, errs } = await mk(); await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.goto(URL0); await p.waitForSelector("#lg-user"); await login(p, "Andi");
    const t0 = Date.now(); await p.click('#nav [data-tab="rak"]'); await p.waitForSelector("[data-rack]"); const tOpen = Date.now() - t0;
    assert.match(await p.locator("#ls").innerText(), /5000 rak/, "jumlah rak tampil"); const n0 = await p.locator("[data-rack]").count(); assert.ok(n0 > 0 && n0 < 120, `DOM terbatas (${n0} dari 5000)`); ok(`5000 rak: hanya ${n0} baris di DOM, daftar muncul ${tOpen} ms`);
    assert.ok(tOpen < 2500, "buka daftar < 2,5 dtk");
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(600); await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(600);
    assert.ok(await p.locator('[data-rack="A1-05000"]').count() >= 1, "rak terakhir terjangkau lewat scroll"); const n1 = await p.locator("[data-rack]").count(); assert.ok(n1 < 120, `DOM tetap terbatas di akhir (${n1})`); ok(`scroll sampai rak terakhir; DOM tetap ${n1} baris`);
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); assert.ok(await p.locator('[data-rack="A1-00001"]').count() >= 1, "kembali ke atas");
    /* debounce: mengetik cepat tidak menyaring tiap huruf; hasil muncul setelah jeda */
    await p.click("#q"); await p.keyboard.type("A1-04999", { delay: 20 }); assert.equal(await p.inputValue("#q"), "A1-04999", "kotak langsung terisi"); assert.match(await p.locator("#ls").innerText(), /5000 rak/, "belum menyaring saat masih mengetik");
    await p.waitForFunction(() => /^1 rak/.test(document.querySelector("#ls").innerText), null, { timeout: 3000 }); assert.equal(await p.locator("[data-rack]").count(), 1); ok("pencarian di-debounce: 1 hasil setelah jeda mengetik");
    await p.fill("#q", ""); await p.waitForFunction(() => /5000 rak/.test(document.querySelector("#ls").innerText)); ok("hapus pencarian memulihkan 5000 rak");
    /* picker item 20 ribu: buka rak, Barang lain */
    await p.click('[data-rack="A1-00002"]'); await p.waitForSelector("#shc"); await p.getByRole("button", { name: /Barang lain/ }).click(); await p.waitForSelector("#picklist [data-pick]");
    const txt = await p.locator("#shc, .ov").last().innerText(), np = await p.locator("#picklist [data-pick]").count(); assert.match(txt, /\d{5} item/); assert.ok(np < 80, `picker virtual (${np})`); ok(`picker ${/(\d+) item/.exec(txt)[1]} item: ${np} baris di DOM`);
    await p.fill("#pickq", "nomor 14999"); await p.waitForFunction(() => document.querySelectorAll("#picklist [data-pick]").length >= 1 && document.querySelectorAll("#picklist [data-pick]").length < 5, null, { timeout: 3000 }); assert.ok(/nomor 14999/.test(await p.locator("#picklist").innerText())); ok("pencarian picker menemukan item yang dicari");
    assert.deepEqual(errs, []); await ctx.close(); }

  /* 3. Service Worker + offline + auto sync status */
  { const { ctx, p, errs } = await mk(); await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.goto(URL0); await p.waitForSelector("#lg-user"); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500);
    await p.reload(); await p.waitForSelector("#lg-user"); assert.ok(await p.evaluate(() => !!navigator.serviceWorker.controller), "SW mengontrol halaman"); ok("Service Worker aktif");
    const cached = await p.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); return (await c.keys()).map((r) => new URL(r.url).pathname); });
    assert.ok(cached.some((x) => x.includes("/assets/") && x.endsWith(".js")) && cached.some((x) => x.endsWith("index.html")), "aset + index tersimpan"); assert.ok(!cached.some((x) => x.includes("supabase-config")), "config tidak di-cache"); ok(`cache cangkang: ${cached.length} berkas (tanpa data/config)`);
    await login(p, "Andi"); await p.click('#nav [data-tab="rak"]'); await p.waitForSelector("[data-rack]");
    await ctx.setOffline(true); await p.waitForTimeout(400); const hdr = await p.locator("header").innerText(); assert.match(hdr, /Offline/, "status offline tampil"); ok("status offline tampil di header");
    await p.reload(); await p.waitForSelector("header", { timeout: 8000 }); assert.ok(await p.locator("#nav").count() === 1, "aplikasi terbuka saat offline"); ok("aplikasi bisa dibuka ulang saat offline (dari cache)");
    await ctx.setOffline(false); await p.waitForTimeout(600); assert.doesNotMatch(await p.locator("header").innerText(), /Offline/, "status offline hilang"); ok("kembali online: status offline hilang");
    assert.deepEqual(errs, []); await ctx.close(); }

  /* 4. Error boundary: potongan kode gagal dimuat tidak membuat layar putih */
  { const { ctx, p } = await mk({ serviceWorkers: "block" }); await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.route(/assets\/Dashboard-.*\.js/, (r) => r.abort()); await p.goto(URL0); await p.waitForSelector("#lg-user"); await login(p, "Boss"); await p.waitForTimeout(500);
    const open = async () => { await p.locator('header [data-act="menu"]').click(); await p.locator('#drawer [data-tab="dash"]').click(); };
    await open(); await p.waitForTimeout(2500); /* gagal muat pertama = muat ulang otomatis satu kali (versi baru mungkin baru terbit) */
    if (!(await p.locator("#err-boundary").count())) { await p.waitForSelector("#nav"); await open(); }
    await p.waitForSelector("#err-boundary", { timeout: 8000 });
    assert.ok(await p.locator("#nav").count() === 1, "menu tetap hidup saat satu halaman gagal"); assert.match(await p.locator("#err-boundary").innerText(), /gagal dimuat/); ok("halaman gagal dimuat → pesan + tombol muat ulang, menu tetap hidup");
    await p.unroute(/assets\/Dashboard-.*\.js/); await p.locator("#err-boundary button").click(); await p.waitForSelector("#nav", { timeout: 8000 }); await ctx.close(); }
  await browser.close(); server.close(); console.log("Tes performa LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
