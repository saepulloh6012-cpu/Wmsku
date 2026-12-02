/* Wajib import ulang: (1) setelah Reset SO semua area menahan SO sampai ada import baru, termasuk saat jam HP berbeda dari jam Admin;
   (2) setelah Simpan SO, file import yang SAMA PERSIS dengan sebelumnya diberi peringatan (kemungkinan file kemarin). Butuh build:offline + Playwright. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const kode = (i) => `A1-${String(i).padStart(2, "0")}-A`, P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const NOW = Date.parse("2026-12-01T10:00:00+07:00");
const conf = (extra = {}) => ({ people: [P("admin", "Admin", "admin"), P("p1", "Wirja", "pic")], areas: [{ code: "A1", master: 6, pic: "p1", active: true, moves: [] }], racks: {}, sched: [{ id: "w", name: "SO Mingguan", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }], primary: "w", ...extra });
const racks6 = () => Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [kode(i), { area: "A1", status: "", items: [{ s: String(1000 + i), n: "Barang " + i, q: 100 }] }]));
const seed = (o) => ({ conf: conf(o.conf), racks: o.racks ? racks6() : {}, rackUpd: o.upd ? { A1: o.upd } : {}, names: {}, log: [], hist: [], who: "", dev: "devA", installed: Date.parse("2026-11-01T00:00:00+07:00") });
const WMS = (q) => ["Rak\tArea\tKode Item\tNama Item\tOnhand", ...[1, 2, 3, 4, 5, 6].map((i) => `${kode(i)}\tA1\t${1000 + i}\tBarang ${i}\t${q}`)].join("\n");
(async () => {
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  async function open(s) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Jakarta", locale: "id-ID" }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000); p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date(NOW)); await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
    await p.addInitScript((x) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(x)); }, s);
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Wirja" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await p.waitForTimeout(150); return { ctx, p, errs };
  }
  const W = (p) => p.waitForTimeout(250), tab = async (p, t) => { await p.evaluate((t) => document.querySelector(`#nav [data-tab="${t}"]`).click(), t); await W(p); };
  const lokal = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")));
  const tempel = async (p, t) => { await tab(p, "data"); if (!(await p.locator("#paste-box").evaluate((d) => d.open))) await p.click("#paste-box > summary"); await p.fill("#pt", t); await p.click('[data-act="paste"]'); await p.waitForTimeout(400); };
  const dlg = async (p) => { await p.waitForSelector("#dlgc"); return p.locator("#dlgc").innerText(); }, ya = async (p) => { await p.click('[data-dlg="yes"]'); await W(p); }, batal = async (p) => { await p.click('[data-dlg="no"]'); await W(p); };
  const mulai = (p) => p.locator("#so-card").getByRole("button", { name: /Mulai SO/ });
  const kerjakan = async (p, n) => { await tab(p, "home"); await mulai(p).click(); for (let i = 0; i < n; i++) { await p.waitForSelector('#shc [data-act="allok"]'); await p.click('#shc [data-act="allok"]'); await p.waitForTimeout(150); } await p.keyboard.press("Escape"); await W(p); };

  /* 1. Reset SO: data rak lama (diimport sebelum reset) ditahan; import baru membukanya */
  { const reset = NOW - 3600e3, { ctx, p, errs } = await open(seed({ racks: true, upd: reset - 86400e3, conf: { resetAt: reset } }));
    await tab(p, "home"); assert.match(await p.locator("#perlu-import").innerText(), /area A1[\s\S]*di-reset/); assert.equal(await mulai(p).count(), 0, "Mulai SO ditahan setelah reset"); ok("setelah Reset SO: Beranda minta import ulang, tombol Mulai SO tidak ada");
    await tab(p, "rak"); await p.locator('[aria-label="Status SO"] button:has-text("Semua")').click(); await p.click(`#ls [data-rack="${kode(1)}"]`); assert.match(await dlg(p), /di-reset[\s\S]*harus di-import lagi/); await batal(p); assert.equal(await p.locator("#shc").count(), 0); ok("membuka rak setelah reset: dialog 'harus di-import lagi', panel SO tidak terbuka");
    await tempel(p, WMS(250)); await tab(p, "home"); assert.equal(await p.locator("#perlu-import").count(), 0); assert.equal(await mulai(p).count(), 1); const d = await lokal(p); assert.ok(d.rackUpd.A1 > d.conf.resetAt, "versi data > waktu reset"); ok("import baru setelah reset: SO bisa dimulai lagi (data stok baru 250)");
    assert.equal(d.racks[kode(1)].items[0].q, 250); assert.deepEqual(errs, []); await ctx.close(); }
  /* jam HP PIC tertinggal dari jam Admin (resetAt di masa depan menurut HP PIC): import tetap membuka */
  { const reset = NOW + 2 * 3600e3, { ctx, p } = await open(seed({ racks: true, upd: NOW - 86400e3, conf: { resetAt: reset } }));
    await tab(p, "home"); assert.equal(await mulai(p).count(), 0); await tempel(p, WMS(250)); await tab(p, "home"); assert.equal(await p.locator("#perlu-import").count(), 0); assert.equal(await mulai(p).count(), 1); assert.equal((await lokal(p)).rackUpd.A1, reset + 1); ok("jam HP tertinggal dari jam Admin: versi data tetap melewati waktu reset, tidak terkunci"); await ctx.close(); }
  /* tanpa reset: perilaku lama tidak berubah */
  { const { ctx, p } = await open(seed({ racks: true, upd: 1 })); await tab(p, "home"); assert.equal(await p.locator("#perlu-import").count(), 0); assert.equal(await mulai(p).count(), 1); ok("tanpa reset dan tanpa simpanan: SO langsung bisa dimulai seperti sebelumnya"); await ctx.close(); }

  /* 2. file sama persis setelah Simpan SO */
  { const { ctx, p, errs } = await open(seed({})); await tempel(p, WMS(100)); await tab(p, "home"); assert.equal(await mulai(p).count(), 1, "import pertama: tanpa peringatan"); assert.equal(await p.locator("#dlgc").count(), 0); ok("import pertama: tanpa peringatan");
    await kerjakan(p, 2); await tab(p, "home"); await p.click('[data-act="save-day"]'); await dlg(p); await ya(p); await tab(p, "home"); assert.equal(await mulai(p).count(), 0, "setelah simpan: ditahan");
    await tempel(p, WMS(100)); assert.match(await dlg(p), /A1[\s\S]*SAMA PERSIS/); await batal(p); assert.match(await p.locator("#msg").innerText(), /Import dibatalkan/); await tab(p, "home"); assert.equal(await mulai(p).count(), 0, "dibatalkan: masih ditahan"); ok("file yang sama persis setelah Simpan SO: peringatan, Batal = tetap menunggu data baru");
    await tempel(p, WMS(100)); await dlg(p); await ya(p); await tab(p, "home"); assert.equal(await p.locator("#perlu-import").count(), 0); assert.equal(await mulai(p).count(), 1); ok("'Tetap pakai' (data memang tidak berubah): import berjalan dan SO bisa lanjut");
    await kerjakan(p, 1); await tab(p, "home"); await p.click('[data-act="save-day"]'); await dlg(p); await ya(p); await tempel(p, WMS(300)); assert.equal(await p.locator("#dlgc").count(), 0, "file berbeda: tanpa peringatan"); await tab(p, "home"); assert.equal(await mulai(p).count(), 1); ok("file dengan stok berbeda (tarikan baru): masuk tanpa peringatan");
    assert.deepEqual(errs, []); await ctx.close(); }
  await browser.close(); console.log("Tes wajib import ulang LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
