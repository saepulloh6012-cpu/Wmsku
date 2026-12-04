/* Backup ke Google Sheet (Admin) lewat Apps Script tiruan: isi sheet, tanpa menggandakan, tanpa pengguna/master, token salah, dan Reset SO dibatalkan bila backup gagal.
   Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const iso = (back) => { const d = new Date(); d.setDate(d.getDate() - back); d.setHours(12, 0, 0, 0); return d.toISOString(); };
const row = (sku, sys, act, x = 0) => ({ sku, name: "Barang " + sku, sys, act, x });
const ent = (id, rack, back, type, rows) => ({ id, t: iso(back), a: "ok", rack, area: "A1", pic: "p_a", name: "Andi", type, rows, s: 1 });
const log = [ent("h1", "A1-01-A", 1, "stock", [row("0012", 10, 8), row("1002", 5, 5)]), ent("h2", "A1-02-A", 1, "item", [row("2001", 4, 0), row("9999", 0, 6, 1)]), ent("t1", "A1-03-A", 0, "stock", [row("3001", 7, 9)])];
const SEED = { conf: { areas: [{ code: "A1", master: 0, pic: "p_a", active: true, moves: [] }], people: [person("p_a", "Andi", "pic"), person("p_adm", "Boss", "admin")], racks: {}, sched: [] }, racks: {}, rackUpd: {}, names: {}, who: "p_adm", hist: [], log };
const URL = "https://script.google.com/macros/s/TEST/exec", TOKEN = "rahasia";
(async () => {
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m);
  const LIB = readFileSync((process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx") + "/dist/xlsx.full.min.js", "utf8"), p = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Jakarta", acceptDownloads: true })).newPage(); p.setDefaultTimeout(8000);
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const sheets = {}, calls = []; let fail = false;
  const post = (b) => { calls.push(b.action); if (fail) return { ok: false, err: "Script error uji" }; if (b.token !== TOKEN) return { ok: false, err: "Token salah" }; if (b.action === "ping") return { ok: true, name: "Backup SO" }; const s = (sheets[b.sheet] = sheets[b.sheet] || { head: b.head, text: b.text, rows: [] }), have = new Set(s.rows.map((r) => r[0])); let add = 0; for (const r of b.rows) if (!have.has(r[0])) { have.add(r[0]); s.rows.push(r); add++; } return { ok: true, added: add, skipped: b.rows.length - add, total: s.rows.length }; };
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  await p.route("**/*", async (r) => { const q = r.request(), u = q.url(); if (u === "https://app.test/") return r.fulfill({ contentType: "text/html", body: HTML }); if (u === URL) return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(post(JSON.parse(q.postData()))) }); if (u.includes("xlsx")) return r.fulfill({ contentType: "text/javascript", body: LIB }); return r.abort(); });
  await p.goto("https://app.test/"); await p.waitForSelector("#nav", { timeout: 15000 }).catch(async () => { await p.selectOption("#lg-user", { label: "Boss" }); await p.click("#lg-go"); await p.waitForSelector("#nav"); });
  const ls = () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3"))), bk = () => p.evaluate(() => JSON.parse(localStorage.getItem("so_bk_cfg") || "{}"));
  await p.click('#nav [data-tab="data"]:visible'); await p.waitForSelector("#gsheet");
  assert.match(await p.locator("#usage-box").innerText(), /Belum tersambung ke database bersama/); assert.equal(await p.locator('[data-act="bk-run"]').isDisabled(), true); ok("kartu backup tampil; kapasitas jujur saat belum ada database bersama; tombol terkunci sebelum diatur");
  await p.fill("#bk-url", URL); await p.fill("#bk-token", "salah"); await p.click('[data-act="bk-save"]'); await p.waitForTimeout(300);
  assert.equal((await bk()).url, URL); await p.click('[data-act="bk-run"]'); await p.waitForTimeout(800);
  assert.match(await p.locator("body").innerText(), /Backup ke Google Sheet gagal/); assert.equal((await bk()).last, undefined); assert.equal((await ls()).log.length, 3); ok("token salah: backup gagal dengan pesan jelas, data aplikasi utuh");
  if (!(await p.locator("#bk-token").isVisible())) await p.getByText("Pengaturan & cara pasang").click();
  await p.fill("#bk-token", TOKEN); await p.click('[data-act="bk-save"]'); await p.click('[data-act="bk-test"]'); await p.waitForTimeout(600); assert.match(await p.locator("body").innerText(), /Tersambung ke Google Sheet/); ok("tes koneksi");
  await p.click('[data-act="bk-run"]'); await p.waitForTimeout(1200);
  assert.equal(sheets["Hasil SO"].rows.length, 5, "5 baris item"); assert.equal(sheets["Adjustment"].rows.length, 4, "4 baris adjustment");
  assert.equal(Object.keys(sheets).some((k) => /pengguna|master|akun/i.test(k)), false, "tanpa pengguna/master");
  const a = sheets["Hasil SO"].rows.find((r) => r[8] === "0012"); assert.equal(typeof a[8], "string", "kode item string (nol di depan terjaga)"); assert.deepEqual([a[3], a[5], a[6], a[10], a[11], a[12]], ["A1-01-A", "Andi", "Selesai", 10, 8, -2]);
  const adj = sheets["Adjustment"].rows.map((r) => [r[2], r[5], r[6], r[10]]).sort(); assert.deepEqual(adj, [["A1-01-A", "Tahap 2 (Stock)", "0012", -2], ["A1-02-A", "Tahap 1 (NOL)", "2001", -4], ["A1-02-A", "Tahap 2 (Stock)", "9999", 6], ["A1-03-A", "Tahap 2 (Stock)", "3001", 2]].sort()); ok("Hasil SO dan Adjustment terkirim lengkap dan presisi (kode rak apa adanya)");
  assert.deepEqual(sheets["Hasil SO"].text, [0, 3, 8]); assert.equal(sheets["Riwayat Backup"].rows.length, 1);
  assert.match(await p.locator('[data-bk="last"]').innerText(), /\+5 hasil SO, \+4 adjustment/); assert.equal((await bk()).last.so, 5); ok("catatan backup terakhir + sheet Riwayat Backup");
  await p.click('[data-act="bk-run"]'); await p.waitForTimeout(1200); assert.equal(sheets["Hasil SO"].rows.length, 5); assert.equal(sheets["Adjustment"].rows.length, 4); assert.match(await p.locator('[data-bk="last"]').innerText(), /\+0 hasil SO, \+0 adjustment/); ok("backup ulang tidak menggandakan");
  /* Reset SO: bila backup Google Sheet gagal, reset dibatalkan dan hasil SO utuh */
  fail = true; await p.click('[data-act="reset-so"]'); await p.locator('[data-dlg="yes"]').click(); await p.fill("#dlgi", "reset"); await p.locator('[data-dlg="yes"]').click(); await p.waitForTimeout(1500);
  assert.equal((await ls()).log.filter((e) => e.a === "ok").length, 3, "hasil SO utuh"); assert.equal((await ls()).conf.resetAt, undefined); assert.match(await p.locator("body").innerText(), /Reset dibatalkan/); ok("Reset SO dibatalkan bila backup Google Sheet gagal");
  fail = false; await p.click('[data-act="reset-so"]'); await p.locator('[data-dlg="yes"]').click(); await p.fill("#dlgi", "reset"); await p.locator('[data-dlg="yes"]').click(); await p.waitForTimeout(2500);
  for (let i = 0; i < 3 && (await p.locator('[data-dlg="yes"]').count()); i++) { await p.locator('[data-dlg="yes"], [data-dlg="no"]').first().click().catch(() => undefined); await p.waitForTimeout(500); }
  assert.ok((await ls()).conf.resetAt > 0, "reset berjalan bila backup berhasil"); assert.equal(calls.filter((x) => x === "append").length > 10, true); ok("Reset SO berjalan setelah backup Google Sheet berhasil");
  assert.deepEqual(errs, []); await browser.close(); console.log("Tes backup Google Sheet (browser) LULUS");
})().catch((e) => { console.error(e); process.exit(1); });
