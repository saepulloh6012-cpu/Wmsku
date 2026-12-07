/* Tes layar DC (Daily Check): tanpa data WMS dikunci; PIC memilih item, mengisi per lokasi (termasuk lokasi di luar WMS dan "Kosong"),
   konfirmasi, tersimpan; draf bertahan setelah muat ulang; Admin mengunduh berkas adjustment (isi sel diperiksa), menandai di-upload,
   membatalkan; Supervisor hanya melihat. Butuh build:offline, Playwright, xlsx@0.18.5 (XLSX_DIR). */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const X = require(process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "", ...(role !== "admin" ? { dc: true } : {}) });
const it = (s, n, q) => ({ s, n, q });
const RACKS = { "G-08": { area: "G", status: "", items: [it("111", "KRAN AIR", 12.5), it("222", "SEAL", 4)] }, "G-09": { area: "G", status: "", items: [it("111", "KRAN AIR", 20)] }, "G-10": { area: "G", status: "", items: [it("333", "LEM", 9)] } };
const seed = (racks) => ({ conf: { areas: [{ code: "G", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin"), person("p_sv", "Sari", "supervisor")] }, racks, names: {}, rackUpd: { G: 1 }, log: [] });
const ok = (m) => console.log("  ✓ " + m);
(async () => {
  const browser = await chromium.launch();
  const open = async (state, who, vp = { width: 390, height: 844 }) => {
    const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, state);
    await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: who }); await p.click("#lg-go"); await p.waitForSelector("#nav");
    await p.locator('#nav [data-tab="dc"]:visible').first().click(); await p.waitForSelector("#dc-head");
    return { ctx, p, errs, dlg: async (name) => { await p.locator(".dlg").getByRole("button", { name, exact: true }).click(); await p.waitForTimeout(150); }, ls: () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3"))) };
  };
  /* 1. tanpa data WMS */
  { const { ctx, p, errs } = await open(seed({}), "Andi");
    assert.equal(await p.locator('[data-dc="no-wms"]').count(), 1, "peringatan WMS belum ada");
    await p.click('[data-act="dc-start"]'); await p.waitForTimeout(250); assert.match(await p.locator(".dlg").innerText(), /Data WMS belum ada/); assert.equal(await p.locator("#dc-edit").count(), 0, "tidak masuk mode hitung");
    assert.deepEqual(errs, []); ok("tanpa data WMS: DC dikunci dengan penjelasan"); await ctx.close(); }
  /* 2. PIC: hitung, simpan */
  let state;
  { const { ctx, p, errs, dlg, ls } = await open(seed(RACKS), "Andi");
    await p.click('[data-act="dc-start"]'); await p.locator('[data-pick="111"]').click(); await p.waitForSelector("#dc-edit");
    assert.equal(await p.locator("[data-dc-row]").count(), 0, "rak dipilih sendiri, tidak terisi otomatis");
    assert.deepEqual(await p.locator("[data-dc-pick]").evaluateAll((l) => l.map((e) => e.getAttribute("data-dc-pick"))), ["G-08", "G-09"], "usulan rak dari data WMS");
    assert.equal(await p.inputValue("#dc-qad"), "32.5", "usulan QAD = total WMS, bisa diubah"); assert.equal(await p.locator('[data-dc="act"]').innerText(), "0");
    await p.fill("#dc-qad", "40"); assert.equal(await p.locator('[data-dc="sys"]').innerText(), "40", "QAD manual dipakai"); await p.fill("#dc-qad", "32.5");
    await p.click('[data-dc-pick="G-08"]'); await p.click('[data-dc-pick="G-09"]'); assert.equal(await p.locator("[data-dc-pick]").count(), 0, "rak yang sudah dipilih hilang dari usulan");
    await p.fill('input[aria-label="Jumlah di G-08"]', "12.5"); await p.fill('input[aria-label="Jumlah di G-09"]', "18");
    await p.click('[data-act="dc-add"]'); await p.fill('[data-dc-new]', "g-11"); await p.fill('input[aria-label="Jumlah di G-11"]', "2");
    assert.equal(await p.locator('[data-dc="act"]').innerText(), "32.5"); assert.equal(await p.locator('[data-dc="diff"]').innerText(), "0");
    /* draf bertahan setelah muat ulang */
    await p.reload(); await p.waitForSelector("#nav"); await p.locator('#nav [data-tab="dc"]:visible').first().click().catch(() => {}); await p.waitForSelector("#dc-edit");
    assert.equal(await p.inputValue('input[aria-label="Jumlah di G-09"]'), "18", "draf bertahan"); ok("draf hitungan bertahan setelah muat ulang");
    /* lokasi dobel ditolak */
    await p.click('[data-act="dc-add"]'); await p.locator("[data-dc-new]").last().fill("G-08"); await p.locator('input[aria-label^="Jumlah di G-08"]').last().fill("1"); await p.click('[data-act="dc-save"]'); await p.waitForTimeout(200);
    assert.equal(await p.locator(".dlg").count(), 0, "dobel: tidak ada dialog konfirmasi"); assert.match(await p.locator("#dc-edit").innerText(), /dobel/); await p.locator('[aria-label^="Hapus rak"]').last().click();
    /* simpan: konfirmasi lokasi di luar WMS, lalu konfirmasi simpan */
    await p.click('[data-act="dc-save"]'); await p.waitForTimeout(200); assert.match(await p.locator(".dlg").innerText(), /tidak ada di data WMS: G-11/); await dlg("Tetap pakai");
    const msg = await p.locator(".dlg").innerText(); assert.match(msg, /Fisik 32\.5 · QAD 32\.5 · Selisih 0 · 2 lokasi beda/); await dlg("Simpan DC"); await p.waitForTimeout(200);
    assert.equal(await p.locator("#dc-edit").count(), 0, "mode hitung selesai");
    const row = p.locator("#dc-list [data-dc-id]"); assert.equal(await row.count(), 1); const tx = await row.innerText(); assert.match(tx, /KRAN AIR/); assert.match(tx, /Menunggu adjustment/);
    state = await ls(); state.who = ""; assert.equal(state.dc.length, 1); assert.equal(state.dc[0].qad, 32.5, "QAD manual tersimpan"); assert.deepEqual(state.dc[0].lines.map((l) => [l.rack, l.sys, l.act]), [["G-08", 12.5, 12.5], ["G-09", 20, 18], ["G-11", 0, 2]]);
    assert.equal(await p.locator("#dc-adj").count(), 0, "PIC tidak melihat kartu adjustment");
    assert.deepEqual(errs, []); ok("PIC: hitung per lokasi, lokasi di luar WMS dikonfirmasi, DC tersimpan dengan acuan stok sistem"); await ctx.close(); }
  /* 3. lokasi belum dihitung dianggap kosong + tombol Kosong */
  { const { ctx, p, dlg, ls } = await open(seed(RACKS), "Andi");
    await p.click('[data-act="dc-start"]'); await p.locator('[data-pick="111"]').click(); await p.waitForSelector("#dc-edit");
    await p.click('[data-act="dc-save"]'); await p.waitForTimeout(200); assert.equal(await p.locator(".dlg").count(), 0); assert.match(await p.locator(".note").first().innerText(), /Belum ada hitungan/);
    await p.click('[data-dc-pick="G-08"]'); await p.click('[data-dc-pick="G-09"]'); await p.fill('input[aria-label="Jumlah di G-08"]', "12.5"); await p.click('[data-act="dc-save"]'); await p.waitForTimeout(200);
    assert.match(await p.locator(".dlg").innerText(), /1 rak dipilih tapi jumlahnya kosong, dianggap 0: G-09/); await dlg("Simpan DC"); await p.waitForTimeout(200);
    const d = (await ls()).dc; assert.deepEqual(d[0].lines.map((l) => [l.rack, l.sys, l.act]), [["G-08", 12.5, 12.5], ["G-09", 20, 0]]); ok("lokasi WMS belum dihitung = 0, diminta konfirmasi, tercatat minus stok"); await ctx.close(); }
  /* 4. Admin: adjustment per lokasi */
  { const { ctx, p, errs, dlg, ls } = await open(state, "Boss", { width: 1280, height: 800 });
    assert.match(await p.locator("#dc-adj").innerText(), /1 DC dengan selisih belum di-upload · 2 baris/);
    const [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-act="dc-dl"]')]); assert.match(d.suggestedFilename(), /^adjust_stock_DC_\d{4}-\d\d-\d\d\.xlsx$/);
    const ws = X.read(readFileSync(await d.path()), { type: "buffer" }).Sheets["Area Rak"]; assert.equal(ws["!ref"], "A1:H3", "2 baris data");
    assert.deepEqual(["D2", "E2", "G2", "D3", "E3", "G3"].map((a) => ws[a].v), ["G-09", 111, -2, "G-11", 111, 2], "Rak, Kode Item, Qty per lokasi (fisik − sistem)");
    assert.equal(ws["F2"].v, ws["F3"].v); ok("Admin: berkas adjustment DC per lokasi (−2 di G-09, +2 di G-11), template 8 kolom");
    /* WMS diimpor ulang setelah DC → peringatan sebelum unduh */
    const s2 = await ls(); s2.rackUpd.G = 99; await p.evaluate((s) => { localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, s2); await p.reload(); await p.waitForSelector("#nav"); await p.locator('#nav [data-tab="dc"]:visible').first().click().catch(() => {}); await p.waitForSelector("#dc-adj");
    assert.match(await p.locator("#dc-list").innerText(), /WMS berubah/); await p.click('[data-act="dc-dl"]'); await p.waitForTimeout(250); assert.match(await p.locator(".dlg").innerText(), /dibuat sebelum data WMS diperbarui/); await dlg("Batal"); ok("DC dengan acuan WMS usang: ditandai dan diminta konfirmasi sebelum berkas dibuat");
    await p.click('[data-act="dc-mark"]'); await p.waitForTimeout(150); await dlg("Ya, sudah di-upload"); await p.waitForTimeout(200);
    assert.match(await p.locator("#dc-adj").innerText(), /Tidak ada DC yang menunggu adjustment/); assert.match(await p.locator("#dc-list").innerText(), /Sudah di-upload/); assert.equal(await p.locator('[data-act="dc-dl"]').count(), 0, "tidak terunduh dua kali"); ok("ditandai sudah di-upload: keluar dari antrean adjustment");
    await p.locator("#dc-list summary").first().click(); await p.click('[data-act="dc-del"]'); await p.waitForTimeout(150); await dlg("Batalkan DC"); await p.waitForTimeout(200);
    assert.equal(await p.locator("#dc-list [data-dc-id]").count(), 0); assert.equal((await ls()).dc[0].del, 1, "dibatalkan tercatat (bukan dihapus diam-diam)"); ok("Admin membatalkan DC");
    assert.deepEqual(errs, []); await ctx.close(); }
  /* 5. Supervisor: hanya melihat */
  { const { ctx, p } = await open(state, "Sari", { width: 1280, height: 800 });
    assert.equal(await p.locator('[data-act="dc-start"]').count(), 0, "tanpa tombol Mulai DC"); assert.equal(await p.locator("#dc-adj").count(), 0); assert.equal(await p.locator("#dc-list [data-dc-id]").count(), 1, "melihat hasil tim"); ok("Supervisor: hanya melihat hasil DC"); await ctx.close(); }
  /* 5b. siklus bulanan: DC ulang menggantikan, rekap bulanan */
  { const { ctx, p, errs, dlg, ls } = await open(seed(RACKS), "Andi");
    await p.click('[data-act="dc-start"]'); await p.locator('[data-pick="111"]').click(); await p.waitForSelector("#dc-edit"); await p.click('[data-dc-pick="G-08"]'); await p.click('[data-dc-pick="G-09"]');
    await p.fill('input[aria-label="Jumlah di G-08"]', "12.5"); await p.fill('input[aria-label="Jumlah di G-09"]', "18"); await p.click('[data-act="dc-save"]'); await p.waitForTimeout(200); await dlg("Simpan DC"); await p.waitForTimeout(250);
    assert.match(await p.locator('[data-dc="cycle"]').innerText(), /Siklus .* hari lagi · 1 item sudah di-DC/);
    await p.click('[data-act="dc-start"]'); await p.locator('[data-pick="111"]').click(); await p.waitForTimeout(250);
    assert.match(await p.locator(".dlg").innerText(), /sudah di-DC bulan ini[\s\S]*MENGGANTIKAN/); await dlg("DC ulang"); await p.waitForSelector("#dc-edit"); await p.click('[data-dc-pick="G-08"]'); await p.click('[data-dc-pick="G-09"]');
    await p.fill('input[aria-label="Jumlah di G-08"]', "12.5"); await p.press('input[aria-label="Jumlah di G-08"]', "Enter"); assert.equal(await p.evaluate(() => document.activeElement.getAttribute("aria-label")), "Jumlah di G-09", "Enter pindah ke lokasi berikutnya");
    await p.fill('input[aria-label="Jumlah di G-09"]', "20"); await p.click('[data-act="dc-save"]'); await p.waitForTimeout(200); await dlg("Simpan DC"); await p.waitForTimeout(300);
    const dc = (await ls()).dc; assert.equal(dc.length, 2); assert.equal(dc.filter((c) => c.sup).length, 1, "yang lama ditandai digantikan"); assert.equal(dc.find((c) => c.sup).sup, dc.find((c) => !c.sup).id);
    await p.click('#dc-list [role=radio]:has-text("Semua"), #dc-list button:has-text("Semua")'); await p.waitForTimeout(150); assert.match(await p.locator("#dc-list").innerText(), /Digantikan DC ulang/);
    await p.click('button:has-text("Rekap bulanan")'); await p.waitForSelector("#dc-recap");
    assert.equal(await p.locator('[data-dc="r-n"]').innerText(), "1", "rekap memakai DC terbaru saja"); assert.equal(await p.locator('[data-dc="r-ok"]').innerText(), "1"); assert.equal(await p.locator('[data-dc="r-sel"]').innerText(), "0");
    assert.equal(await p.locator('[data-act="dc-next"]').isDisabled(), true, "tidak bisa maju melewati bulan ini");
    await p.click('[data-act="dc-prev"]'); await p.waitForTimeout(150); assert.match(await p.locator("#dc-month").innerText(), /Siklus selesai/); assert.match(await p.locator("#dc-recap").innerText(), /Belum ada DC di bulan ini/);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errs, []); ok("siklus bulanan: DC ulang menggantikan, rekap bulan ini dan bulan lalu"); await ctx.close(); }
  /* 5c. akses menu DC per pengguna */
  { const st = seed(RACKS); st.conf.people.find((x) => x.id === "p_a").dc = false; st.conf.people.find((x) => x.id === "p_sv").dc = false;
    const go = async (who, vp) => { const ctx = await browser.newContext({ viewport: vp || { width: 1280, height: 800 } }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on("pageerror", (e) => errs.push(e.message));
      await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, st);
      await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
      await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: who }); await p.click("#lg-go"); await p.waitForSelector("#nav"); return { ctx, p, errs }; };
    for (const who of ["Andi", "Sari"]) { const { ctx, p, errs } = await go(who); assert.equal(await p.locator('#nav [data-tab="dc"]').count(), 0, who + ": tanpa menu DC"); assert.deepEqual(errs, []); await ctx.close(); }
    { const { ctx, p, errs } = await go("Boss"); assert.equal(await p.locator('#nav [data-tab="dc"]:visible').count(), 1, "Admin selalu punya menu DC");
      await p.click('#nav [data-tab="set"]:visible'); await p.locator("main").getByRole("button", { name: "Pengguna", exact: true }).first().click(); await p.locator('[data-edit="p_a"]').click();
      await p.getByLabel("Boleh memakai menu DC (Daily Check)").check(); await p.click('[data-act="savePic"]'); await p.waitForTimeout(400);
      const c = (await p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")))).conf; assert.equal(c.people.find((x) => x.id === "p_a").dc, true, "akses tersimpan"); assert.equal(!!c.people.find((x) => x.id === "p_sv").dc, false);
      assert.deepEqual(errs, []); await ctx.close(); }
    { const { ctx, p, errs } = await go("Andi"); assert.equal(await p.locator('#nav [data-tab="dc"]:visible').count() > 0, false, "Andi tetap tanpa DC pada konteks baru bersih"); await ctx.close(); }
    ok("menu DC hanya untuk pengguna yang diberi akses (Admin selalu); diatur di Pengaturan > Pengguna"); }
  /* 6. HP tanpa geser horizontal */
  { const { ctx, p } = await open(seed(RACKS), "Andi", { width: 360, height: 640 });
    await p.click('[data-act="dc-start"]'); await p.locator('[data-pick="111"]').click(); await p.waitForSelector("#dc-edit"); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "tanpa scroll horizontal di 360 px"); ok("layar 360 px: tanpa geser horizontal"); await ctx.close(); }
  /* 6b. cadangan JSON memuat hasil DC dan pemulihan menggabungkannya (id sama: m terbaru menang) */
  { const mkdc = (id, m, act) => ({ id, t: new Date().toISOString(), pic: "p_a", name: "Andi", sku: "111", item: "KRAN AIR", qad: 32.5, lines: [{ rack: "G-08", sys: 12.5, act }], w: 1, m, s: 1 });
    const st = seed(RACKS); st.dc = [mkdc("dc-1", 10, 12.5)];
    const A = await open(st, "Boss", { width: 1280, height: 800 });
    await A.p.locator('#nav [data-tab="data"]:visible').first().click();
    const [dl] = await Promise.all([A.p.waitForEvent("download"), A.p.click('[data-act="backup"]')]);
    const bk = JSON.parse(require("node:fs").readFileSync(await dl.path(), "utf8")); assert.equal(bk.dc.length, 1, "cadangan memuat hasil DC"); assert.equal(bk.dc[0].id, "dc-1"); await A.ctx.close();
    const st2 = seed(RACKS); st2.dc = [mkdc("dc-1", 5, 1), mkdc("dc-2", 5, 2)]; /* dc-1 lama (m=5) harus diganti; dc-2 tetap */
    const B = await open(st2, "Boss", { width: 1280, height: 800 });
    await B.p.locator('#nav [data-tab="data"]:visible').first().click(); await B.p.setInputFiles("#rs", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...bk, dc: [...bk.dc, { ...mkdc("dc-3", 3, 9), pic: "p_lain" }] })) });
    await B.p.click('[data-dlg="yes"]'); await B.p.waitForTimeout(400); if (await B.p.locator('[data-dlg="no"]').count()) await B.p.click('[data-dlg="no"]'); await B.p.waitForTimeout(400);
    const ids = (await B.ls()).dc.map((c) => c.id + ":" + c.lines[0].act).sort(); assert.deepEqual(ids, ["dc-1:12.5", "dc-2:2", "dc-3:9"], "digabung: dc-1 diganti yang lebih baru, dc-2 dipertahankan, dc-3 ditambah");
    assert.deepEqual(B.errs, []); ok("cadangan JSON memuat DC dan pemulihan menggabungkannya"); await B.ctx.close(); }
  /* 7. tablet: dua panel saat landscape, satu kolom saat portrait; layar tetap menyala saat menghitung */
  { const { ctx, p, errs, dlg } = await open(seed(RACKS), "Andi", { width: 1180, height: 820 });
    await p.evaluate(() => { window.__wl = { req: 0, rel: 0 }; Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => { window.__wl.req++; return { release: async () => { window.__wl.rel++; } }; } } }); });
    const bx = async (sel) => p.locator(sel).boundingBox(); let h = await bx("#dc-head"), l = await bx("#dc-list");
    assert.ok(l.x > h.x + h.width - 2 && Math.abs(l.y - h.y) < 40, "landscape: Hasil DC di samping kartu DC");
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "tablet landscape tanpa scroll horizontal");
    await p.click('[data-act="dc-start"]'); await p.locator('[data-pick="111"]').click(); await p.waitForSelector("#dc-edit"); await p.waitForTimeout(150);
    assert.deepEqual(await p.evaluate(() => window.__wl), { req: 1, rel: 0 }, "layar ditahan menyala saat menghitung");
    h = await bx("#dc-edit"); l = await bx("#dc-list"); assert.ok(l.x > h.x + h.width - 2, "editor dan daftar berdampingan");
    await p.click('[data-act="dc-cancel"]'); await p.waitForTimeout(200); if (await p.locator(".dlg").count()) await dlg("Buang"); await p.waitForTimeout(200);
    assert.deepEqual(await p.evaluate(() => window.__wl), { req: 1, rel: 1 }, "kunci layar dilepas setelah selesai");
    await p.setViewportSize({ width: 820, height: 1180 }); await p.waitForTimeout(250); h = await bx("#dc-head"); l = await bx("#dc-list");
    assert.ok(l.y >= h.y + h.height - 2, "portrait: satu kolom"); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "tablet portrait tanpa scroll horizontal");
    assert.equal(JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "../public/manifest.webmanifest"), "utf8")).orientation, "any", "PWA boleh diputar (tablet landscape)");
    assert.deepEqual(errs, []); ok("tablet: dua panel landscape, satu kolom portrait, layar tetap menyala, PWA boleh diputar"); await ctx.close(); }
  await browser.close(); console.log("Tes DC (layar) LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
