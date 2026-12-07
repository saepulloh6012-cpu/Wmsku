/* Mode demo tidak boleh ada di produksi: build asli (dist/) tidak punya tombol "Coba mode demo", ?demo=1 diabaikan, dan sisa penanda demo dibersihkan.
   Butuh: npm run build (tanpa VITE_ENABLE_DEMO), Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync, existsSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve, extname } = require("node:path");
const DIST = resolve(__dirname, "../dist"), TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
(async () => {
  assert.ok(existsSync(resolve(DIST, "version.json")), "jalankan npm run build dulu");
  const browser = await chromium.launch(); let n = 0; const ok = (m) => { n++; console.log("ok:", m); };
  for (const q of ["", "?demo=1"]) {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, timezoneId: "Asia/Jakarta" }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript(() => { try { sessionStorage.setItem("so_mode", "demo"); } catch {} });
    await p.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.host !== "app.test") return r.abort(); if (u.pathname === "/supabase-config.json") return r.fulfill({ status: 404, body: "" });
      const f = resolve(DIST, "." + (u.pathname === "/" ? "/index.html" : u.pathname)); if (!f.startsWith(DIST) || !existsSync(f)) return r.fulfill({ status: 404, body: "" }); return r.fulfill({ contentType: TYPE[extname(f)] || "application/octet-stream", body: readFileSync(f) }); });
    await p.goto("https://app.test/" + q); await p.waitForSelector("#lg-user");
    assert.equal(await p.locator('[data-act="demo"]').count(), 0, `tidak ada tombol demo ${q}`); assert.equal(await p.locator('[data-act="exit-demo"]').count(), 0, "tidak ada keluar demo");
    assert.doesNotMatch(await p.locator("body").innerText(), /mode demo/i, `tidak ada teks mode demo ${q}`);
    assert.equal(await p.evaluate(() => sessionStorage.getItem("so_mode")), null, "penanda demo dibersihkan");
    assert.deepEqual(errs, []); ok(`produksi tanpa mode demo (${q || "tanpa parameter"})`); await ctx.close();
  }
  await browser.close(); console.log(`Tes tanpa mode demo di produksi LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e); process.exit(1); });
