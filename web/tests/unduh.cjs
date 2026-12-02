/* Unduh berkas adjustment di tablet: (1) tidak menunggu jaringan saat Unduh diketuk (cek versi dilambatkan 2 dtk, sudah dipanaskan saat halaman dibuka),
   (2) iPad/iPhone memakai lembar Bagikan, batal = tidak ada galat/unduhan ganda, gagal = jatuh ke unduhan biasa, (3) Android memakai unduhan biasa.
   Memakai build asli (dist/), bukan dist-offline, supaya cek versi aktif. Butuh: npm run build, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync, existsSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve, extname } = require("node:path"), baca = require("./baca-xlsx.cjs");
const DIST = resolve(__dirname, "../dist"), TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")], racks: {}, sched: [] },
  racks: { "A1-01-A": { area: "A1", status: "", items: [{ s: "1", n: "Barang 1", q: 10 }] } }, rackUpd: {}, names: {}, who: "p_adm",
  log: [{ id: "e1", t: new Date().toISOString(), a: "ok", rack: "A1-01-A", area: "A1", pic: "p_a", name: "Andi", type: "stock", rows: [{ sku: "1", name: "Barang 1", sys: 10, act: 8, x: 0 }], s: 1 }] };
const UA = { android: "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1" };
async function buka(browser, ua, share) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true, userAgent: UA[ua], acceptDownloads: true, timezoneId: "Asia/Jakarta" }), p = await ctx.newPage(), errs = [];
  p.setDefaultTimeout(8000); p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  if (share) await p.addInitScript((mode) => { window.__share = []; navigator.canShare = () => true;
    navigator.share = async (d) => { window.__share.push({ n: d.files[0].name, t: d.files[0].type, size: d.files[0].size }); if (mode === "batal") { const e = new Error("x"); e.name = "AbortError"; throw e; } if (mode === "gagal") { const e = new Error("x"); e.name = "NotAllowedError"; throw e; } }; }, share);
  await p.route("**/*", async (r) => {
    const u = new URL(r.request().url()); if (u.host !== "app.test") return r.abort();
    if (u.pathname === "/supabase-config.json") return r.fulfill({ status: 404, body: "" });
    if (u.pathname === "/version.json") { await new Promise((x) => setTimeout(x, 2000)); return r.fulfill({ contentType: "application/json", body: readFileSync(resolve(DIST, "version.json")) }); }
    const f = resolve(DIST, "." + (u.pathname === "/" ? "/index.html" : u.pathname)); if (!f.startsWith(DIST) || !existsSync(f)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ contentType: TYPE[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  await p.goto("https://app.test/"); await p.waitForSelector("#nav"); await p.locator('#nav [data-tab="adj"]:visible').first().click(); await p.waitForSelector('[data-dl="st"]');
  return { ctx, p, errs };
}
(async () => {
  assert.ok(existsSync(resolve(DIST, "version.json")), "jalankan npm run build dulu");
  const browser = await chromium.launch();
  /* 1. Android: setelah halaman dipanaskan, ketukan Unduh langsung mengunduh (tanpa menunggu version.json 2 dtk) */
  let { ctx, p, errs } = await buka(browser, "android"); await p.waitForTimeout(2600);
  const t0 = Date.now(), [d] = await Promise.all([p.waitForEvent("download", { timeout: 1500 }), p.click('[data-dl="st"]')]); const ms = Date.now() - t0;
  assert.ok(ms < 1200, `unduhan terlambat ${ms} ms (menunggu jaringan?)`); assert.match(d.suggestedFilename(), /\.xlsx$/);
  const rows = baca.rows(readFileSync(await d.path())); assert.ok(rows.length >= 2, "berkas berisi data");
  assert.match(await p.locator("#toasts").innerText(), /File diunduh/); assert.deepEqual(errs, []); await ctx.close();
  /* 2. iPad: lembar Bagikan dengan berkas .xlsx, tidak ada unduhan tautan */
  ({ ctx, p, errs } = await buka(browser, "ipad", "ok")); await p.waitForTimeout(2600); let dl = 0; p.on("download", () => dl++);
  await p.click('[data-dl="st"]'); await p.waitForTimeout(500);
  const s = await p.evaluate(() => window.__share); assert.equal(s.length, 1); assert.match(s[0].n, /\.xlsx$/); assert.match(s[0].t, /spreadsheetml/); assert.ok(s[0].size > 500);
  assert.equal(dl, 0, "iPad: tidak memakai tautan unduh"); assert.match(await p.locator("#toasts").innerText(), /Simpan ke File/); await ctx.close();
  /* 3. iPad: dibatalkan pengguna -> tidak ada unduhan ganda dan tidak ada galat */
  ({ ctx, p, errs } = await buka(browser, "ipad", "batal")); await p.waitForTimeout(2600); dl = 0; p.on("download", () => dl++);
  await p.click('[data-dl="st"]'); await p.waitForTimeout(600); assert.equal(dl, 0); assert.equal((await p.evaluate(() => window.__share)).length, 1); assert.deepEqual(errs, []); await ctx.close();
  /* 4. iPad: Bagikan gagal -> jatuh ke unduhan biasa */
  ({ ctx, p, errs } = await buka(browser, "ipad", "gagal")); await p.waitForTimeout(2600);
  const [d2] = await Promise.all([p.waitForEvent("download", { timeout: 2000 }), p.click('[data-dl="st"]')]); assert.match(d2.suggestedFilename(), /\.xlsx$/); assert.deepEqual(errs, []); await ctx.close();
  await browser.close(); console.log("Tes unduh adjustment di tablet LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
