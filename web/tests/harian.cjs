/* SO dicicil per hari: tugas 36 rak, "Simpan SO hari ini", wajib import ulang, import hanya memperbarui rak yang belum SO,
   dan file adjustment per simpanan. Aturan: docs/SO_HARIAN.md. Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const baca = require("./baca-xlsx.cjs");
const web = resolve(__dirname, ".."), HTML = readFileSync(resolve(web, "dist-offline/index.html"), "utf8");
const kode = (i) => `A1-${String(i).padStart(2, "0")}-A`, SKU = (i) => String(1000 + i);
const P = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const SEED = {
  conf: { people: [P("admin", "Admin", "admin"), P("spv", "Supervisor", "supervisor"), P("p1", "Wirja", "pic")], areas: [{ code: "A1", master: 36, pic: "p1", active: true, moves: [] }], racks: {},
    sched: [{ id: "w", name: "SO Mingguan", freq: "mingguan", weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen", val: 100 }, who: [], warn: 24, active: true, since: 0 }], primary: "w" },
  racks: Object.fromEntries([...Array(36)].map((_, i) => [kode(i + 1), { area: "A1", status: "", items: [{ s: SKU(i + 1), n: "Barang " + (i + 1), q: 100 }] }])), rackUpd: { A1: 1 }, names: {}, log: [], hist: [], who: "", dev: "devA", installed: Date.parse("2026-11-01T00:00:00+07:00"),
};
/* tarikan WMS baru: semua 36 rak, stok 200 */
const WMS = (list, q = 200) => ["Rak\tArea\tKode Item\tNama Item\tOnhand", ...list.map((i) => `${kode(i)}\tA1\t${SKU(i)}\tBarang ${i}\t${q}`)].join("\n");
const SEMUA = [...Array(36)].map((_, i) => i + 1);

(async () => {
  mkdirSync(resolve(web, ".test-build"), { recursive: true });
  const browser = await chromium.launch(); let n = 0; const ok = (m) => { n++; console.log("  ✓ " + m); };
  for (const [tag, w, h] of [["hp", 360, 740], ["desktop", 1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, acceptDownloads: true, timezoneId: "Asia/Jakarta", locale: "id-ID" }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-01T10:00:00+07:00"));
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    const wait = (ms = 120) => p.waitForTimeout(ms);
    const login = async (name) => { await p.selectOption("#lg-user", { label: name }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await wait(); };
    const tab = async (t) => { await p.evaluate((t) => document.querySelector(`#nav [data-tab="${t}"]`).click(), t); await wait(250); };
    const angka = async () => Object.fromEntries(await p.locator("#so-card [data-so]").evaluateAll((l) => l.map((e) => [e.dataset.so, +e.querySelector("b").innerText])));
    const dlg = () => p.locator("#dlgc").innerText(), ya = async () => { await p.click('[data-dlg="yes"]'); await wait(250); }, batal = async () => { await p.click('[data-dlg="no"]'); await wait(250); };
    const kerjakan = async (jumlah) => { await p.locator("#so-card").getByRole("button", { name: /Mulai SO/ }).click(); for (let i = 0; i < jumlah; i++) { await p.waitForSelector('#shc [data-act="allok"]'); await p.click('#shc [data-act="allok"]'); await wait(150); } await p.keyboard.press("Escape"); await wait(); };
    const tempel = async (t) => { if (!(await p.locator("#paste-box").evaluate((d) => d.open))) await p.click("#paste-box > summary"); await p.fill("#pt", t); await p.click('[data-act="paste"]'); await wait(400); };
    const semuaRak = () => p.locator('[aria-label="Status SO"] button:has-text("Semua")').click();
    const saring = async (nama) => { await tab("rak"); await p.locator('[aria-label="Status SO"]').getByRole("button", { name: nama, exact: true }).click(); await p.fill("#q", ""); await wait(350); return p.locator("#ls > .mut").first().innerText(); };
    const tombolRapi = async (m) => assert.deepEqual(await p.locator(".sf .btn").evaluateAll((l) => l.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > innerWidth || b.getBoundingClientRect().height > 52).map((b) => b.innerText)), [], `${tag} ${m}: tombol panel satu baris dan tidak terpotong`);
    const buka = async (c) => { await tab("rak"); await semuaRak(); await p.fill("#q", c); await wait(350); await p.click(`#ls [data-rack="${c}"]`); await wait(250); };
    const lokal = () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")));
    const unduh = async (k) => { const [d] = await Promise.all([p.waitForEvent("download"), p.click(`[data-dl="${k}"]`)]); await wait(); return { name: d.suggestedFilename(), rows: baca.rows(readFileSync(await d.path())).slice(1) }; };
    const rakFile = (f) => f.rows.map((r) => r[3]).sort();
    const opsi = () => p.locator("#batch option").allInnerTexts();
    const shot = (name) => p.screenshot({ path: resolve(web, `.test-build/harian-${tag}-${name}.png`), fullPage: true, style: "#toasts{display:none!important}" });
    const lebar = async (m) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${tag} ${m}: tanpa scroll horizontal`);

    await p.goto("https://app.test/"); await login("Wirja");
    assert.deepEqual(await angka(), { tugas: 36, hari: 0, selesai: 0, sisa: 36 });
    assert.equal(await p.locator('[data-act="save-day"]').isDisabled(), true);
    assert.match(await p.locator("#so-card").innerText(), /SO Mingguan[\s\S]*Batas [\s\S]*Saran 8 rak per hari/); assert.equal(await p.locator("main h2", { hasText: "SO Mingguan" }).count(), 1, "deadline utama tidak diulang");
    ok(`${tag}: tugas 36 rak tampil, Simpan belum aktif`);

    /* hari 1: 4 rak sesuai + 1 rak selisih */
    await kerjakan(4); await buka(kode(5)); await p.fill("#a0", "90"); await p.click('[data-act="saveRack"]'); await wait(250);
    await tab("home"); assert.deepEqual(await angka(), { tugas: 36, hari: 5, selesai: 5, sisa: 31 }); await shot("beranda"); await lebar("beranda");
    await tab("rak"); assert.match(await p.locator("#so-card").innerText(), /5 dari 36 rak selesai[\s\S]*Hari ini 5 · sisa 31 rak · 5 belum disimpan/); await semuaRak(); await p.fill("#q", ""); await wait(350); assert.match(await p.locator(`#ls [data-rack="${kode(1)}"]`).innerText(), /Belum disimpan/); await shot("rak"); await lebar("rak");
    /* hanya yang open yang muncul; yang closed ada di "Selesai" dan bisa di-SO ulang */
    assert.equal(await saring("Belum SO"), "31 rak"); assert.equal(await p.locator(`#ls [data-rack="${kode(1)}"]`).count(), 0, "rak selesai tidak muncul di Belum SO");
    assert.equal(await saring("Selesai"), "5 rak · ketuk rak untuk SO ulang"); await shot("selesai"); await lebar("selesai");
    await p.click(`#ls [data-rack="${kode(1)}"]`); await wait(250); assert.equal(await p.locator('[data-act="saveRack"]').innerText(), "Simpan SO ulang"); await tombolRapi("SO ulang"); await shot("so-ulang");
    await p.click('[data-act="saveRack"]'); await wait(250); assert.equal(await p.locator("#shc").count(), 0, "belum disimpan: SO ulang langsung tersimpan");
    assert.equal((await lokal()).log.filter((e) => e.a === "ok" && e.rack === kode(1)).length, 2); assert.equal(await saring("Selesai"), "5 rak · ketuk rak untuk SO ulang");
    ok(`${tag}: Belum SO hanya rak open, Selesai bisa di-SO ulang`);
    await tab("adj"); assert.equal(await p.locator("#batch").count(), 0, "belum ada simpanan: pemilih kelompok tidak tampil");
    await tab("home"); await p.click('[data-act="save-day"]'); await wait(); assert.match(await dlg(), /5 rak jadi satu kelompok[\s\S]*Sisa 31 rak/); await batal();
    assert.equal((await lokal()).log.filter((e) => e.a === "simpan").length, 0, "Batal tidak menyimpan");
    await p.click('[data-act="save-day"]'); await wait(); await ya();
    assert.equal(await p.locator("h1").first().innerText(), "Adjustment"); assert.match((await opsi()).join("|"), /Disimpan .* · 5 rak\|Semua rak siklus ini · 5 rak/);
    const f1 = await unduh("st"); assert.deepEqual(rakFile(f1), ["A1-05-A"]); assert.equal(f1.rows[0][6], -10); assert.match(f1.name, /^adjust_stock_Wirja_2026-12-01_1000\.xlsx$/); await shot("hasil-1"); await lebar("hasil");
    ok(`${tag}: Simpan SO hari ini membuat kelompok 5 rak, file berisi selisihnya saja`);

    /* setelah disimpan: sisa rak ditahan sampai import ulang */
    await tab("home"); assert.match(await p.locator("#perlu-import").innerText(), /area A1/); assert.equal(await p.locator("#so-card").getByRole("button", { name: /Mulai SO/ }).count(), 0); await shot("perlu-import");
    await tab("rak"); await semuaRak(); await p.fill("#q", ""); await wait(350); assert.equal(await p.locator("#fab").count(), 0, "tombol mengambang disembunyikan"); assert.match(await p.locator(`#ls [data-rack="${kode(6)}"]`).innerText(), /Perlu import/);
    await p.click(`#ls [data-rack="${kode(6)}"]`); await wait(); assert.match(await dlg(), /harus di-import lagi/); await batal(); assert.equal(await p.locator("#shc").count(), 0);
    await p.reload(); await p.waitForSelector("#nav"); await tab("home"); assert.equal(await p.locator("#perlu-import").count(), 1, "tetap ditahan setelah dimuat ulang");
    ok(`${tag}: rak belum SO tidak bisa dikerjakan sebelum import`);

    /* import tarikan baru (jam sama persis pun harus dikenali sebagai data baru) */
    await p.click('[data-act="to-import"]'); await wait(300); assert.equal(await p.locator("#perlu-import").count(), 1); await tempel(WMS(SEMUA));
    assert.match(await p.locator("#msg").innerText(), /31 rak \(31 baris\) berhasil diimport[\s\S]*5 rak sudah SO dilewati/); assert.equal(await p.locator("#perlu-import").count(), 0); await shot("import");
    let d = await lokal(); assert.equal(Object.keys(d.racks).length, 36);
    assert.deepEqual(SEMUA.map((i) => d.racks[kode(i)].items[0].q), SEMUA.map((i) => (i <= 5 ? 100 : 200)), "rak sudah SO tetap, rak belum SO diperbarui");
    ok(`${tag}: import hanya memperbarui 31 rak yang belum SO`);

    /* hari 2: file berikutnya hanya berisi pekerjaan hari 2 */
    await p.clock.setFixedTime(new Date("2026-12-02T09:30:00+07:00"));
    await p.click('[data-act="lanjut-so"]'); await wait(250); assert.equal(await saring("Belum SO"), "31 rak", "besoknya setelah import: hanya yang open"); assert.equal(await p.locator(`#ls [data-rack="${kode(5)}"]`).count(), 0); await buka(kode(6)); await p.fill("#a0", "205"); await p.click('[data-act="saveRack"]'); await wait(250); await tab("home"); await kerjakan(2);
    assert.deepEqual(await angka(), { tugas: 36, hari: 3, selesai: 8, sisa: 28 });
    await tab("adj"); assert.equal(await p.inputValue("#batch"), "new"); let f = await unduh("st"); assert.deepEqual(rakFile(f), ["A1-06-A"], "kelompok belum disimpan tidak memuat hari 1");
    await tab("home"); await p.click('[data-act="save-day"]'); await wait(); await ya();
    assert.match((await opsi()).join("|"), /· 3 rak\|Disimpan .* · 5 rak\|Semua rak siklus ini · 8 rak/);
    f = await unduh("st"); assert.deepEqual(rakFile(f), ["A1-06-A"]); assert.equal(f.rows[0][6], 5, "selisih dihitung dari stok tarikan baru");
    await p.selectOption("#batch", { index: 1 }); await wait(); assert.deepEqual(rakFile(await unduh("st")), ["A1-05-A"], "kelompok lama masih bisa diunduh");
    await p.selectOption("#batch", "all"); await wait(); assert.deepEqual(rakFile(await unduh("st")), ["A1-05-A", "A1-06-A"]); assert.match(await p.locator("main").innerText(), /Jangan upload ulang/); await shot("hasil-semua"); await lebar("hasil semua");
    ok(`${tag}: tiap simpanan punya file sendiri, tidak tercampur hari sebelumnya`);

    /* rak yang sudah disimpan: simpan ulang diminta konfirmasi; dibatalkan = menunggu import lagi */
    await buka(kode(5)); assert.match(await p.locator("#shc").innerText(), /Sudah masuk SO yang disimpan/); await tombolRapi("rak tersimpan"); await shot("so-ulang-tersimpan"); await p.click('[data-act="saveRack"]'); await wait(); assert.match(await dlg(), /belum di-upload ke WMS/); await batal();
    assert.equal((await lokal()).log.filter((e) => e.a === "ok" && e.rack === kode(5)).length, 1);
    await p.click('[data-act="undo"]'); await wait(); await ya();
    await tab("adj"); await p.selectOption("#batch", { index: 1 }); await wait(); assert.match(await p.locator("main").innerText(), /1 rak dari simpanan ini sudah dibatalkan/); assert.equal(await p.locator('[data-dl="st"]').isDisabled(), true);
    await buka(kode(5)); assert.match(await dlg(), /harus di-import lagi/); await ya(); assert.equal(await p.locator("#pt").count(), 1);
    await tempel(WMS(SEMUA, 300));
    d = await lokal(); assert.equal(d.racks[kode(5)].items[0].q, 300, "rak yang dibatalkan ikut diperbarui"); assert.equal(d.racks[kode(6)].items[0].q, 200, "rak selesai tetap");
    await buka(kode(5)); assert.equal(await p.locator("#shc").count(), 1);  await p.keyboard.press("Escape"); await wait();
    ok(`${tag}: batalkan lalu import memperbarui stok rak itu`);

    /* Supervisor: melihat simpanan di riwayat, Hasil default semua dengan peringatan */
    await p.click(tag === "hp" ? 'header [data-act="menu"]' : "header button:has-text('Ganti')"); if (tag === "hp") await p.click('#drawer [data-act="switch-user"]'); await wait(250);
    await login("Supervisor"); await tab("hist"); assert.match(await p.locator("main").innerText(), /Simpan SO[\s\S]*3 rak disimpan/); await shot("riwayat"); await lebar("riwayat");
    await tab("adj"); assert.equal(await p.locator("#batch").count(), 0, "Supervisor: pemilih lama diganti kelompok per PIC"); assert.equal(await p.locator("[data-dl]").count(), 0, "belum ada kelompok dipilih: tidak ada berkas");
    assert.match(await p.locator('[data-pic-group]').first().innerText(), /Wirja[\s\S]*Disimpan .*20\d\d/); await p.locator("[data-grp] > button").first().click(); await wait(); assert.equal(await p.locator("[data-dl]").count(), 2);
    await tab("mon"); await lebar("monitor");
    assert.deepEqual(errs, [], `${tag}: tanpa error konsol`); ok(`${tag}: Supervisor melihat simpanan harian`); await ctx.close();
  }
  await browser.close(); console.log(`Tes SO harian LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
