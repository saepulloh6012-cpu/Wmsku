/* Tes deteksi versi lama: pita "Versi baru tersedia" + blokir pembuatan berkas adjustment dari aplikasi yang tertinggal. Memakai build Vite (dist/). */
const { chromium } = require("playwright");
const http = require("node:http"), { readFileSync, existsSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve, extname } = require("node:path");
const DIST = resolve(__dirname, "../dist"), XDIR = process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx", XJS = readFileSync(resolve(XDIR, "dist/xlsx.full.min.js"), "utf8");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" }, ID = JSON.parse(readFileSync(resolve(DIST, "version.json"), "utf8")).id;
const server = http.createServer((q, r) => { const u = new URL(q.url, "http://x"); const f = resolve(DIST, "." + (u.pathname === "/" ? "/index.html" : u.pathname)); if (!f.startsWith(DIST) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); r.end(readFileSync(f)); });
const now = new Date().toISOString(), person = (id, n, role) => ({ id, name: n, role, active: true, pin: "", uid: "" });
const SEED = { conf: { areas: [{ code: "G", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "encup", "pic"), person("p_adm", "Boss", "admin")] }, racks: { "G-04": { area: "G", status: "", items: [{ s: "1017", n: "a", q: 942 }] } }, names: {}, rackUpd: { G: 1 },
  log: [{ id: "e1", t: now, a: "ok", rack: "G-04", area: "G", pic: "p_a", name: "encup", type: "item", rows: [{ sku: "1017", name: "a", sys: 942, act: 0, x: 0 }, { sku: "555", name: "n", sys: 0, act: 25, x: 1 }] }] };
(async () => {
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const U = `http://localhost:${server.address().port}/`, b = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  const open = async (ver) => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await ctx.route("**/xlsx.full.min.js", (r) => r.fulfill({ contentType: "text/javascript", body: XJS }));
    if (ver === "lama") await ctx.route("**/version.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "versi-lebih-baru" }) }));
    if (ver === "gagal") await ctx.route("**/version.json*", (r) => r.abort());
    if (ver === "404") await ctx.route("**/version.json*", (r) => r.fulfill({ status: 404, body: "" }));
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.goto(U); await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await p.locator('#nav [data-tab="adj"]:visible').first().click(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); await p.waitForSelector("[data-grp]"); await p.locator("[data-grp] > button").first().click(); await p.waitForSelector("[data-dl]"); await p.waitForTimeout(3200); return { ctx, p, errs }; };
  const tryDl = async (p, k) => { const dl = p.waitForEvent("download", { timeout: 1800 }).then(() => true, () => false); await p.locator(`[data-dl="${k}"]`).click(); return dl; };
  /* versi sama: normal */
  { const { ctx, p, errs } = await open("sama"); assert.equal(await p.locator("#stalebar").count(), 0, "tanpa pita bila versi sama"); assert.equal(await tryDl(p, "n0"), true, "unduh berjalan"); ok(`versi sama (${ID}): tanpa pita, unduh berjalan`); assert.deepEqual(errs, []); await ctx.close(); }
  /* versi tertinggal */
  { const { ctx, p } = await open("lama"); await p.waitForSelector("#stalebar"); assert.match(await p.locator("#stalebar").innerText(), /Versi baru/); ok("versi tertinggal: pita 'Versi baru aplikasi tersedia' muncul sendiri");
    assert.equal(await tryDl(p, "n0"), false, "unduh diblokir"); await p.waitForSelector("#dlg, [data-dlg]"); assert.match(await p.locator("body").innerText(), /Berkas adjustment dari versi lama bisa salah/); ok("unduh berkas Tahap 1 diblokir + dialog penjelasan");
    await p.locator('[data-dlg="no"]').click(); assert.equal(await p.locator('[data-dlg="no"]').count(), 0); await p.evaluate(() => navigator.clipboard.writeText("kosong"));
    await p.locator('[data-copy="st"]').click(); await p.waitForSelector('[data-dlg="no"]'); await p.locator('[data-dlg="no"]').click(); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), "kosong", "Salin juga diblokir"); ok("Salin juga diblokir (clipboard tidak berubah)");
    const reloaded = p.waitForEvent("load", { timeout: 6000 }).then(() => true, () => false); await p.locator("#stalebar [data-act=reload]").click(); assert.equal(await reloaded, true); ok("tombol 'Muat ulang' memuat ulang halaman"); await ctx.close(); }
  /* gagal cek / tidak ada version.json: jangan menghambat kerja */
  for (const v of ["gagal", "404"]) { const { ctx, p } = await open(v); assert.equal(await p.locator("#stalebar").count(), 0); assert.equal(await tryDl(p, "n0"), true, `unduh tetap jalan (${v})`); ok(`cek versi ${v === "gagal" ? "gagal (offline)" : "404"}: tidak menghambat, unduh berjalan`); await ctx.close(); }
  await b.close(); server.close(); console.log("Tes versi LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
