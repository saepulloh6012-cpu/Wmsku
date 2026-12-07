/* Tes KPI akurasi di Dashboard (Admin & Supervisor): konsistensi angka, tata letak, tanpa error. Butuh build:offline + Playwright. */
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const web = resolve(__dirname, ".."), HTML = readFileSync(resolve(web, "dist-offline/index.html"), "utf8");
const floor1 = (a, b) => (b ? Math.floor((a * 1000) / b) / 10 : null);
(async () => {
  mkdirSync(resolve(web, ".test-build"), { recursive: true });
  const browser = await chromium.launch(); let n = 0;
  for (const [sz, w, h] of [["hp", 390, 844], ["tablet", 820, 1100], ["desktop", 1280, 900]]) for (const who of ["Admin Demo", "Supervisor Demo"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800 }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|fetching the script/.test(m.text())) errs.push(m.text()); });
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.goto("https://app.test/"); await p.click('[data-act="demo"]'); await p.selectOption("#lg-user", { label: who }); await p.click("#lg-go"); await p.waitForTimeout(150);
    await p.click('#nav [data-tab="dash"]:visible, #nav [data-tab="dash"]'); await p.waitForSelector("#kpi-all"); /* halaman Dashboard dimuat lazy */
    const tag = `${sz}-${who}`;
    assert.ok(await p.locator("#kpi-all").isVisible(), `${tag}: kartu semua area tampil`);
    const cards = p.locator("#kpi-area > [data-area]"), nA = await cards.count(); assert.ok(nA >= 2, `${tag}: kartu per area (${nA})`);
    /* persentase = rak sesuai / total rak area; sesuai + tidak sesuai + belum dicek = total (docs/KPI.md) */
    const read = async (loc) => { const o = {}; for (const id of ["item", "bin"]) { const r = loc.locator(`[data-kpi="${id}"]`), [ok, bad, wait] = (await r.locator("[data-n]").allInnerTexts()).map(Number); o[id] = { pc: await r.locator("[data-pct]").innerText(), ok, bad, wait, txt: await r.innerText() }; } return o; };
    const total = async (loc) => (/(\d+)\/(\d+) rak SO/.exec(await loc.innerText()) || [0, 0, 0]).slice(1).map(Number);
    const sum = { item: [0, 0, 0], bin: [0, 0, 0] };
    for (let i = 0; i < nA; i++) {
      const k = await read(cards.nth(i)), [done, all] = await total(cards.nth(i));
      for (const id of ["item", "bin"]) {
        const { pc, ok, bad, wait, txt } = k[id], exp = ok + bad ? floor1(ok, all) : null;
        assert.deepEqual([ok + bad, ok + bad + wait], [done, all], `${tag}: ${id} rincian menjumlah ke total area`);
        assert.equal(pc, exp == null ? "–" : `${exp}%`, `${tag}: persen ${id} = sesuai / total (${ok}/${all})`);
        if (!done) assert.match(txt, /Belum ada rak dicek/, `${tag}: area tanpa SO`); else assert.doesNotMatch(txt, /Sesuai target|Waspada|Perlu tindakan/, `${tag}: tanpa label status hijau/kuning/merah`);
        [ok, bad, wait].forEach((v, j) => (sum[id][j] += v));
      }
    }
    const all = await read(p.locator("#kpi-all"));
    for (const id of ["item", "bin"]) assert.deepEqual([all[id].ok, all[id].bad, all[id].wait], sum[id], `${tag}: total semua area = jumlah per area (${id})`);
    assert.equal(await p.locator("#kpi-sum tbody tr").count(), nA, `${tag}: ringkasan memuat semua area`);
    const sudah = +/(\d+)\s*Sudah SO/.exec((await p.locator("#kpi").innerText()).replace(/\n/g, " "))?.[1]; assert.equal(all.bin.ok + all.bin.bad, sudah, `${tag}: rak diukur = "Sudah SO" di kartu rak`);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${tag}: tanpa scroll horizontal`);
    /* layar lebar: tabel (satu area satu baris, indikator item dan bin berdampingan) */
    if (w >= 1024) { const a = await cards.nth(0).locator('[data-kpi="item"]').boundingBox(), b = await cards.nth(0).locator('[data-kpi="bin"]').boundingBox(), c = await cards.nth(1).boundingBox(); assert.ok(Math.abs(a.y - b.y) < 2 && b.x > a.x, `${tag}: kolom item dan bin berdampingan`); assert.ok(c.y > a.y && c.height < 120, `${tag}: baris area ringkas (${Math.round(c.height)}px)`); }
    assert.deepEqual(errs, [], `${tag}: tanpa error konsol`);
    await p.locator("#kpi-all").scrollIntoViewIfNeeded(); await p.waitForTimeout(100); await p.screenshot({ path: resolve(web, `.test-build/dash-${tag.replace(/ Demo/, "")}.png`) }); n++; await ctx.close();
  }
  await browser.close(); console.log(`Tes dashboard LULUS (${n} skenario)`);
})().catch((e) => { console.error(e.message); process.exit(1); });
