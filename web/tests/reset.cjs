/* Backup Excel + Reset SO (Admin): Excel berisi semua hasil SO, kata konfirmasi wajib, hasil lama hilang, hasil baru sesudah reset tetap terhitung,
   pengguna/area/jadwal/data rak tidak berubah. Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const XLSX = "window.__x=[];window.__n=[];window.XLSX={utils:{aoa_to_sheet:a=>{window.__x.push(a);return{}},book_new:()=>({}),book_append_sheet(w,s,n){window.__n.push(n)}},write:()=>new Uint8Array([1])}";
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const ent = (id, rack, t, rows) => ({ id, t, a: "ok", rack, area: "A1", pic: "p_a", name: "Andi", type: "stock", rows, s: 1 });
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")], racks: {}, sched: [] },
  racks: { "A1-01-A": { area: "A1", status: "", items: [{ s: "1", n: "Barang 1", q: 10 }] } }, rackUpd: {}, names: {},
  log: [ent("e1", "A1-01-A", new Date().toISOString(), [{ sku: "1", name: "Barang 1", sys: 10, act: 8, x: 0 }]), ent("e2", "A1-02-A", new Date().toISOString(), [{ sku: "2", name: "Barang 2", sys: 5, act: 5, x: 0 }])], who: "p_adm" };
(async () => {
  const browser = await chromium.launch(), p = await (await browser.newContext({ viewport: { width: 1280, height: 844 }, acceptDownloads: true, timezoneId: "Asia/Jakarta" })).newPage(), errs = []; p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errs.push(e.message));
  await p.route("**/*", (r) => { const u = r.request().url(); if (u === "https://app.test/") return r.fulfill({ contentType: "text/html", body: HTML }); if (u.includes("xlsx")) return r.fulfill({ contentType: "text/javascript", body: XLSX }); return r.abort(); });
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  await p.goto("https://app.test/"); await p.waitForSelector("#nav", { timeout: 15000 }).catch(async () => { await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); });
  const tab = async (t) => { await (async (P, t) => { const nav = P.locator(`#nav [data-tab="${t}"]:visible`); if (await nav.count()) await nav.first().click(); else { await P.locator('header [data-act="menu"]').click(); await P.locator(`#drawer [data-tab="${t}"]`).click(); } })(p, t); await p.waitForTimeout(250); };
  const ls = () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")));
  await tab("data");
  /* 1. Unduh Excel saja: tidak mengubah data */
  await p.click('[data-act="dl-so"]'); await p.waitForTimeout(400);
  const x = await p.evaluate(() => ({ a: window.__x, n: window.__n }));
  assert.deepEqual(x.n, ["Hasil SO", "Ringkasan"], "dua sheet");
  assert.equal(x.a[0].length, 3, "header + 2 baris item"); assert.equal(x.a[0][1][10], -2, "selisih 8-10 = -2"); assert.equal(x.a[1].length, 3, "ringkasan: header + 2 hasil");
  assert.equal((await ls()).log.length, 2, "unduh Excel tidak menghapus apa pun");
  /* 2. Reset dibatalkan bila kata konfirmasi salah */
  await p.click('[data-act="reset-so"]'); await p.locator('[data-dlg="yes"]').click(); await p.fill("#dlgi", "halo"); await p.locator('[data-dlg="yes"]').click(); await p.waitForTimeout(400);
  assert.equal((await ls()).log.length, 2, "kata salah: tidak ada yang dihapus"); assert.equal((await ls()).conf.resetAt, undefined);
  /* 3. Reset sungguhan */
  await p.evaluate(() => { window.__x = []; });
  await p.click('[data-act="reset-so"]'); await p.locator('[data-dlg="yes"]').click(); await p.fill("#dlgi", "reset"); await p.locator('[data-dlg="yes"]').click(); await p.waitForTimeout(800);
  const d = await ls();
  assert.equal(d.log.length, 0, "hasil SO kosong"); assert.ok(d.conf.resetAt > 0, "resetAt terisi");
  assert.ok((await p.evaluate(() => window.__x.length)) >= 1, "Excel diunduh sebelum reset");
  assert.equal(d.conf.people.length, 2, "pengguna tidak berubah"); assert.equal(d.conf.areas.length, 1, "area tidak berubah"); assert.deepEqual(Object.keys(d.racks), ["A1-01-A"], "data rak tidak berubah");
  assert.ok(d.hist.some((h) => /Reset SO/.test(h.text)), "tercatat di histori pengaturan");
  await tab("adj"); assert.match(await p.locator("main").innerText(), /Belum ada rak yang selesai SO/, "hasil kosong");
  /* 4. Hasil lama yang muncul lagi (mis. dari HP lain) tetap diabaikan; hasil baru terhitung */
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("so_rak_v3")), t = d.conf.resetAt;
    d.log = [{ id: "lama", t: new Date(t - 60000).toISOString(), a: "ok", rack: "A1-01-A", area: "A1", pic: "p_a", name: "Andi", type: "stock", rows: [{ sku: "1", name: "B", sys: 1, act: 0, x: 0 }], s: 1 },
             { id: "baru", t: new Date(t + 60000).toISOString(), a: "ok", rack: "A1-01-A", area: "A1", pic: "p_a", name: "Andi", type: "stock", rows: [{ sku: "1", name: "B", sys: 1, act: 0, x: 0 }], s: 1 }];
    localStorage.setItem("so_rak_v3", JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector("#nav"); await tab("data"); await p.click('[data-act="dl-so"]'); await p.waitForTimeout(400);
  const y = await p.evaluate(() => window.__x); assert.equal(y[0].length, 2, "hanya hasil sesudah reset yang masuk Excel");
  assert.deepEqual(errs, []); await browser.close(); console.log("Tes backup Excel & reset SO LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
