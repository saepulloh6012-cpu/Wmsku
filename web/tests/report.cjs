/* Tes laporan manager di Dashboard: angka contoh area M/E/H, posisi per tanggal, rincian rak bermasalah, tata letak.
   Butuh build:offline + Playwright. Jam browser dipaku agar hasil sama di hari apa pun. */
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const web = resolve(__dirname, ".."), HTML = readFileSync(resolve(web, "dist-offline/index.html"), "utf8");
const NOW = new Date("2026-11-28T15:00:00+07:00"); /* Sabtu */
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const AREAS = [["E", 44, 21, 23], ["H", 50, 24, 26], ["M", 15, 10, 13], ["N", 8, 0, 0]]; /* [area, master, sesuai item, tidak sesuai] */
const racks = {}, log = [];
const entry = (code, area, t, rows, a = "ok", extra = {}) => ({ id: `${code}|${t}|${a}`, t: new Date(t).toISOString(), a, rack: code, area, pic: "p_a", name: "Andi", type: "item", rows, ...extra });
for (const [area, master, good, bad] of AREAS) {
  const n = good + bad || master;
  for (let i = 1; i <= n; i++) {
    const code = `${area}-${String(i).padStart(2, "0")}-A`;
    racks[code] = { area, status: "", items: [{ s: "1001", n: "Pipa", q: 9 }] };
    if (i > good + bad) continue;
    /* separuh dikerjakan Kamis, sisanya Jumat; semua qty beda (per bin 0%) */
    log.push(entry(code, area, i % 2 ? "2026-11-26T09:00:00+07:00" : "2026-11-27T09:00:00+07:00", [{ sku: "1001", name: "Pipa", sys: 9, act: i <= good ? 8 : 0, x: 0 }]));
  }
}
/* SO ulang hari Sabtu tidak boleh mengubah posisi Jumat: M-23-A (tidak sesuai) jadi sesuai */
log.push(entry("M-23-A", "M", "2026-11-28T10:00:00+07:00", [{ sku: "1001", name: "Pipa", sys: 9, act: 9, x: 0 }]));
const SEED = { conf: { people: [P("admin", "Admin", "admin"), P("spv", "Manager", "supervisor"), P("p_a", "Andi", "pic")], areas: AREAS.map(([code, master]) => ({ code, master, pic: "p_a", active: true, moves: [] })), racks: {}, sched: [] }, racks, log, names: {} };

(async () => {
  mkdirSync(resolve(web, ".test-build"), { recursive: true });
  const browser = await chromium.launch(); let n = 0;
  for (const [sz, w, h] of [["hp", 390, 844], ["kecil", 320, 700], ["desktop", 1280, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: "Asia/Jakarta", hasTouch: w < 800 }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|fetching the script|navigator\.vibrate/.test(m.text())) errs.push(m.text()); });
    await p.clock.setFixedTime(NOW);
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    /* tiruan clipboard */
    await p.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { if (window.__noclip) throw new Error("x"); window.__clip = t; } } }); });
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Manager" }); await p.click("#lg-go"); await p.waitForTimeout(150);
    await p.click('#nav [data-tab="dash"]:visible, #nav [data-tab="dash"]'); await p.waitForSelector("#kpi-sum");
    const row = async (k) => (await p.locator(`#kpi-sum [data-row="${k}"] td`).allInnerTexts()).map((x, i) => (i === 0 ? x.trim().split("\n")[0] : x.trim())).slice(0, 4); /* kolom Area/PIC: ambil kode area; kolom Status diuji di target.cjs */
    const metric = async (area, id) => { const m = p.locator(`#kpi-area [data-area="${area}"] [data-kpi="${id}"]`); return [await m.locator("[data-pct]").innerText(), ...(await m.locator("[data-n]").allInnerTexts()).map(Number)]; };
    const shot = (name) => p.screenshot({ path: resolve(web, `.test-build/report-${sz}-${name}.png`), fullPage: true });

    /* hari ini (Sabtu) */
    assert.deepEqual(await row("E"), ["E", "44/44", "47.7%", "0%"]);
    assert.deepEqual(await row("H"), ["H", "50/50", "48%", "0%"]);
    assert.deepEqual(await row("M"), ["M", "23/23", "47.8%", "4.3%"], "SO ulang hari ini dihitung");
    assert.deepEqual(await row("N"), ["N", "0/8", "–", "–"], "belum dicek bukan 0%");
    assert.deepEqual(await row("all"), ["Semua", "117/125", "44.8%", "0.8%"]);
    /* posisi Jumat: persis angka contoh */
    await p.fill("#kpi-date", "2026-11-27");
    assert.deepEqual(await row("M"), ["M", "23/23", "43.4%", "0%"]);
    assert.deepEqual(await metric("M", "item"), ["43.4%", 10, 13, 0]); assert.deepEqual(await metric("M", "bin"), ["0%", 0, 23, 0]);
    assert.deepEqual(await metric("E", "item"), ["47.7%", 21, 23, 0]); assert.deepEqual(await metric("H", "item"), ["48%", 24, 26, 0]);
    assert.deepEqual(await metric("N", "item"), ["–", 0, 0, 8]);
    assert.match(await p.locator('#kpi-area [data-area="M"] [data-warn]').innerText(), /Data rak 23, master 15/);
    assert.equal(await p.locator('#kpi-area [data-area="E"] [data-warn]').count(), 0);
    await shot("jumat");
    /* laporan untuk atasan: teks yang disalin = angka di Dashboard, mengikuti tanggal yang dipilih */
    await p.click('[data-act="report-copy"]'); const teks = await p.evaluate(() => window.__clip);
    for (const re of [/^\*Laporan Harian SO Rak\*\nJumat, 27 November 2026\nPosisi akhir hari · SO Mingguan: 23 Nov – 29 Nov\n/, /Kesesuaian Item WMS: \*44%\* \(sesuai 55 · tidak sesuai 62 · belum dicek 8\)/, /Stock per Bin: \*0%\* \(sesuai 0 · tidak sesuai 117 · belum dicek 8\)/,
      /Rak dicek: 117 dari 125 \(dicek hari itu: 58\)/, /\nM – Andi: 43\.4% \| 0% \| 23\/23\n/, /\nN – Andi: – \| – \| 0\/8\n/, /\*RAK ITEM TIDAK SESUAI\* \(62\)\nE: E-22-A, E-23-A, .*, E-29-A, \+15 rak lagi\n/, /Angka sementara: 8 rak belum dicek/, /Data hanya dari perangkat ini/]) assert.match(teks, re);
    assert.equal(await p.locator("#rp").count(), 0);
    await p.evaluate(() => (window.__noclip = true)); await p.click('[data-act="report-copy"]'); assert.equal(await p.inputValue("#rp"), teks, "salin gagal: teks ditampilkan"); await p.evaluate(() => (window.__noclip = false));
    assert.equal(await p.locator('[data-act="report-image"]').count(), 0);
    /* tabel harian */
    const day = async (d) => (await p.locator(`#kpi-daily [data-day="${d}"] td`).allInnerTexts()).slice(1).map((x) => x.trim());
    assert.deepEqual(await day("2026-11-26"), ["59 rak", "22.4%", "0%"]);
    assert.deepEqual(await day("2026-11-27"), ["58 rak", "44%", "0%"]);
    await p.selectOption('#kpi-daily select', "M"); assert.deepEqual((await day("2026-11-27")).slice(1), ["43.4%", "0%"]);
    /* rincian: hanya dirender saat dibuka */
    const card = p.locator('#kpi-area [data-area="M"]'); assert.equal(await card.locator("[data-issue]").count(), 0);
    await card.locator("summary").click(); await card.locator("[data-issue]").first().waitFor();
    assert.equal(await card.locator("[data-issue]").count(), 23);
    assert.match(await card.innerText(), /Item tidak sesuai \(13 rak\)[\s\S]*Tidak ada di rak[\s\S]*Item sesuai, qty beda \(10 rak\)[\s\S]*Qty beda/);
    /* Senin: periode baru, ada jalan pintas ke hasil periode lalu */
    await p.clock.setFixedTime(new Date("2026-11-30T07:00:00+07:00")); await p.click('[aria-label="Tanggal cepat"] button:has-text("Kemarin")'); await p.click('[aria-label="Tanggal cepat"] button:has-text("Hari ini")').catch(() => {});
    await p.reload(); await p.waitForSelector("#nav"); await p.click('#nav [data-tab="dash"]:visible, #nav [data-tab="dash"]'); await p.waitForSelector("#kpi-sum");
    assert.deepEqual(await row("M"), ["M", "0/23", "–", "–"]);
    await p.click('[data-act="kpi-prev"]'); assert.equal(await p.inputValue("#kpi-date"), "2026-11-29"); assert.deepEqual(await row("E"), ["E", "44/44", "47.7%", "0%"]);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${sz}: tanpa scroll horizontal`);
    assert.equal(await p.locator("#kpi-local").isVisible(), true, "peringatan mode lokal");
    assert.deepEqual(errs, [], `${sz}: tanpa error konsol`); n++; await ctx.close();
  }
  /* belum ada data rak: tidak ada laporan kosong yang bisa dikirim */
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage(); p.setDefaultTimeout(6000);
  await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
  await p.addInitScript((s) => localStorage.setItem("so_rak_v3", JSON.stringify(s)), { ...SEED, racks: {}, log: [], conf: { ...SEED.conf, areas: SEED.conf.areas.map((a) => ({ ...a, master: 0 })) } });
  await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Manager" }); await p.click("#lg-go"); await p.waitForTimeout(150); await p.click('#nav [data-tab="dash"]:visible'); await p.waitForSelector("#kpi-share");
  assert.deepEqual(await p.locator("#kpi-share button").evaluateAll((l) => l.map((b) => b.disabled)), [true]); await ctx.close();
  await browser.close(); console.log(`Tes laporan manager LULUS (${n} ukuran layar)`);
})().catch((e) => { console.error(e.message); process.exit(1); });
