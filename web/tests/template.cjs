/* Cek TEMPLATE berkas Excel adjustment yang benar-benar diunduh dari aplikasi (SheetJS asli, dibaca ulang sel per sel).
   Butuh: npm run build:offline, Playwright + Chromium, dan paket npm "xlsx@0.18.5" (dipasang di folder mana pun; atur XLSX_DIR bila perlu). */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const XDIR = process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx", X = require(XDIR), XJS = readFileSync(resolve(XDIR, "dist/xlsx.full.min.js"), "utf8");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8"), baca = require("./baca-xlsx.cjs");
const now = new Date().toISOString(), person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const racks = { "A1-02-B": { area: "A1", status: "", items: [["OK", 10], ["BEDA", 20], ["SALAH", 7]].map(([s, q]) => ({ s, n: s, q })) }, "A1-03-A": { area: "A1", status: "", items: [{ s: "9001", n: "x", q: 9000 }] } };
const row = (sku, sys, act, x = 0) => ({ sku, name: sku, sys, act, x }), ent = (id, rack, type, rows) => ({ id, t: now, a: "ok", rack, area: "A1", pic: "p_a", name: "Andi", type, rows });
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")] }, racks, names: {}, rackUpd: { A1: 1 },
  log: [ent("e1", "A1-02-B", "item", [row("OK", 10, 10), row("BEDA", 20, 25), row("SALAH", 7, 0), row("77123", 0, 12, 1)]), ent("e2", "A1-03-A", "stock", [row("9001", 9000, 8000)])] };
const HEAD = ["Tanggal", "Site", "Location", "Rak", "Kode Item", "Keterangan", "Qty", "Kode Kategori"], WCH = [12, 8, 10, 12, 18, 22, 8, 14];
const serToday = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) + 25569; };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  await p.route("**/*", (r) => { const u = r.request().url(); if (u === "https://app.test/") return r.fulfill({ contentType: "text/html", body: HTML }); if (/xlsx\.full\.min\.js/.test(u)) return r.fulfill({ contentType: "text/javascript", body: XJS }); return r.abort(); });
  await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
  await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await (async () => { if (await p.locator('#nav [data-tab="adj"]:visible').count()) await p.locator('#nav [data-tab="adj"]:visible').first().click(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); else { await p.click('header [data-act="menu"]'); await p.click('#drawer [data-tab="adj"]'); } })(); await p.waitForSelector("[data-grp]"); await p.locator("[data-grp] > button").first().click(); await p.waitForSelector("[data-dl]"); await p.waitForTimeout(800);
  const get = async (k) => { const [d] = await Promise.all([p.waitForEvent("download"), p.locator(`[data-dl="${k}"]`).click()]); const path = await d.path(); const buf = readFileSync(path); return { name: d.suggestedFilename(), buf, wb: X.read(buf, { type: "buffer", cellStyles: true, cellNF: true }) }; };
  const today = new Date(), ymd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, "0")}${String(today.getDate()).padStart(2, "0")}`;
  for (const [k, file, expect] of [
    ["n0", "adjust_item_1_NOL", [["A1-02-B", "SALAH", "Setting awal stok", -7]]],
    ["st", "adjust_stock", [["A1-02-B", "BEDA", "Adjustment stock SO", 5], ["A1-02-B", 77123, "Setting awal stok", 12], ["A1-03-A", 9001, "Adjustment stock SO", -1000]]],
  ]) {
    const { name, buf, wb } = await get(k);
    assert.match(name, new RegExp(`^${file}_.+_.*\\.xlsx$`), `${k}: nama berkas`); assert.ok(name.includes(file), `${k}: ${name}`);
    assert.deepEqual(wb.SheetNames, ["Area Rak"], `${k}: satu sheet bernama "Area Rak"`);
    const ws = wb.Sheets["Area Rak"], rng = X.utils.decode_range(ws["!ref"]);
    assert.equal(rng.e.c, 7, `${k}: 8 kolom`); assert.equal(rng.e.r, expect.length, `${k}: header + ${expect.length} baris`);
    HEAD.forEach((h, c) => { const cell = ws[X.utils.encode_cell({ r: 0, c })]; assert.equal(cell.v, h, `${k}: header kolom ${c + 1}`); assert.equal(cell.t, "s"); });
    WCH.forEach((w, c) => assert.equal(ws["!cols"][c].wch, w, `${k}: lebar kolom ${c + 1}`));
    const C = (r, c) => ws[X.utils.encode_cell({ r, c })];
    expect.forEach((e, i) => {
      const r = i + 1, [rak, sku, ket, qty] = e;
      assert.equal(C(r, 0).t, "n", `${k} r${r}: Tanggal = angka serial`); assert.equal(C(r, 0).v, serToday(), `${k} r${r}: Tanggal = hari ini`); assert.equal(C(r, 0).z, "dd\\/mm\\/yyyy;@", `${k} r${r}: format tanggal dd/mm/yyyy`); assert.equal(C(r, 0).w, new Date().toLocaleDateString("en-GB"), `${k} r${r}: tampil hari/bulan/tahun`);
      assert.equal(C(r, 1).t, "n"); assert.equal(C(r, 1).v, 10021, `${k} r${r}: Site angka (bawaan 10021)`); assert.equal(C(r, 2).t, "s"); assert.equal(C(r, 2).v, "C-PIPA", `${k} r${r}: Location (bawaan C-PIPA)`);
      assert.equal(C(r, 3).v, rak, `${k} r${r}: Rak tanpa tanda - sebelum huruf terakhir`); assert.equal(C(r, 3).t, "s");
      assert.equal(C(r, 4).v, sku, `${k} r${r}: Kode Item`); if (typeof sku === "number") { assert.equal(C(r, 4).t, "n"); assert.equal(C(r, 4).z, "0", `${k} r${r}: kode angka tanpa notasi ilmiah`); } else assert.equal(C(r, 4).t, "s");
      assert.equal(C(r, 5).v, ket, `${k} r${r}: Keterangan`); assert.equal(C(r, 6).t, "n", `${k} r${r}: Qty angka`); assert.equal(C(r, 6).v, qty, `${k} r${r}: Qty ${qty}`);
      assert.equal(C(r, 7).t, "n"); assert.equal(C(r, 7).v, 1, `${k} r${r}: Kode Kategori angka`);
    });
    /* susunan seperti template WMS: teks di sharedStrings, gaya per kolom (A tanggal, B-D & H tengah, E angka bulat, F-G tanpa gaya) */
    const xml = baca.parts(buf), sheet = xml["xl/worksheets/sheet1.xml"];
    assert.deepEqual(Object.keys(xml).sort(), ["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/sharedStrings.xml", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"], `${k}: bagian berkas`);
    assert.ok(!/t="str"|t="inlineStr"|<f>|ignoredErrors/.test(sheet), `${k}: teks hanya lewat sharedStrings`);
    const gaya = [...sheet.matchAll(/<c r="([A-H])(\d+)"(?: s="(\d+)")?/g)].map((m) => `${m[2] === "1" ? "H1:" : ""}${m[1]}${m[3] || 0}`);
    assert.deepEqual([...new Set(gaya)].sort(), [..."ABCDEFGH"].map((c) => `H1:${c}1`).concat(["A3", "B1", "C1", "D1", "E2", "F0", "G0", "H1"]).sort(), `${k}: gaya sel`);
    assert.match(xml["xl/styles.xml"], /formatCode="dd\\\/mm\\\/yyyy;@"/); assert.match(xml["xl/styles.xml"], /<fonts count="1"><font><sz val="11"\/><color rgb="FF000000"\/><name val="Calibri"\/>/); assert.equal((xml["xl/styles.xml"].match(/horizontal="center"/g) || []).length, 3);
    assert.deepEqual(baca.rows(buf), X.utils.sheet_to_json(ws, { header: 1, raw: true }), `${k}: isi terbaca sama`);
    console.log(`  ✓ ${name}: sheet "Area Rak", 8 kolom, ${expect.length} baris, tipe & format sel sesuai`);
  }
  assert.deepEqual(errs, []); await b.close(); console.log("Tes template Excel LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
