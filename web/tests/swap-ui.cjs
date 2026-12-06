/* Tes panel isi rak: barang lain otomatis meringkas barang WMS yang tidak ada, bisa dikembalikan, dan berkas adjustment benar. Butuh build:offline + Playwright. */
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const web = resolve(__dirname, ".."), HTML = readFileSync(resolve(web, "dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const item = (s, n, q) => ({ s, n, q });
const NEW = "10172010076058";
const SEED = { conf: { areas: [{ code: "G", master: 0, pic: "p_e", active: true, moves: [] }], people: [person("p_e", "Encup", "pic")] }, rackUpd: { G: 1 }, log: [],
  names: { [NEW]: "PIPA RUCIKA STANDARD AW 2 1/2\" SC 5.8M", "555": "LEM PIPA" },
  racks: { "G-08": { area: "G", status: "Active", items: [item("10172005060058", "PIPA RUCIKA STANDARD D 2\" SC 5.8M", 942)] }, "G-09": { area: "G", status: "Active", items: [item("111", "KRAN", 10), item("222", "SEAL", 20)] } } };
(async () => {
  mkdirSync(resolve(web, ".test-build"), { recursive: true });
  const b = await chromium.launch(); let n = 0;
  for (const [sz, w, h] of [["hp", 390, 844], ["kecil", 320, 640]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Encup" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
    const tab = (t) => (async (P, t) => { const nav = P.locator(`#nav [data-tab="${t}"]:visible`); if (await nav.count()) await nav.first().click(); else { await P.locator('header [data-act="menu"]').click(); await P.locator(`#drawer [data-tab="${t}"]`).click(); } })(p, t);
    const open = async (c) => { await tab("rak"); await p.locator('[aria-label="Status SO"] button:has-text("Semua")').click(); await p.locator(`[data-rack="${c}"]`).click(); await p.waitForSelector("#shc"); await p.waitForTimeout(300); /* panel meluncur 0,2 dtk */ };
    const add = async (code) => { await p.getByRole("button", { name: /Barang lain/ }).click(); await p.locator(`[data-pick="${code}"]`).click(); await p.waitForTimeout(120); };
    const inputs = () => p.locator("#shc input[type=number]").evaluateAll((l) => l.map((e) => [e.id, e.value]));
    const gone = () => p.locator("#shc [data-gone]").count(), allok = p.locator('[data-act="allok"]'), chips = p.locator('#shc [aria-label="Cara koreksi"] button');
    const log = () => p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")).log);

    /* tombol diperkecil tetapi masih mudah diketuk */
    await open("G-08"); const box = await allok.boundingBox(); assert.ok(box.height >= 44 && box.height <= 50, `tinggi tombol ${box.height}`);
    /* ringkas tetapi tetap mudah diketuk; Simpan selalu terlihat, juga pada rak dengan banyak barang */
    const layout = () => p.evaluate(() => { const s = document.querySelector("#shc"), r = document.querySelector('[data-act="saveRack"]').getBoundingClientRect(); return { save: r.top >= 0 && r.bottom <= innerHeight + 0.5, small: [...s.querySelectorAll("button,input")].filter((e) => e.getBoundingClientRect().height < 43.5 && !e.closest(".seg")).map((e) => e.textContent), x: s.scrollWidth > s.clientWidth }; });
    assert.deepEqual(await layout(), { save: true, small: [], x: false });
    await p.screenshot({ path: resolve(web, `.test-build/swap-${sz}-1.png`) });
    /* barang lain: item & qty WMS tersembunyi, stok WMS jadi acuan */
    await add(NEW);
    assert.deepEqual(await inputs(), [["a1", ""]], "hanya kotak barang baru"); assert.equal(await gone(), 1);
    assert.match(await p.locator("#gone").innerText(), /D 2" SC[\s\S]*WMS 942 → −942/);
    assert.equal(await allok.count(), 0); assert.equal(await chips.count(), 0); assert.match(await p.locator("#shc").innerText(), /Koreksi otomatis Item/);
    await p.fill("#a1", "25"); await p.screenshot({ path: resolve(web, `.test-build/swap-${sz}-2.png`) });
    /* konfirmasi sebelum mengeluarkan stok; Batal = tidak tersimpan */
    await p.click('[data-act="saveRack"]'); assert.match(await p.locator("#dlgc").innerText(), /1 barang WMS tidak ada di rak[\s\S]*−942/);
    await p.click('[data-dlg="no"]'); assert.equal((await log()).length, 0); assert.equal(await gone(), 1);
    await p.click('[data-act="saveRack"]'); await p.click('[data-dlg="yes"]'); await p.waitForTimeout(200);
    assert.equal(await p.locator("#sh").count(), 0, "tersimpan tanpa dialog tambahan");
    let e = (await log()).at(-1); assert.equal(e.type, "item"); assert.deepEqual(e.rows.map((r) => [r.sku, r.sys, r.act, r.x]), [["10172005060058", 942, 0, 0], [NEW, 0, 25, 1]]);
    /* berkas: Tahap 1 mengeluarkan barang WMS (minus stok WMS), Tahap 2 + barang baru */
    await tab("adj"); await p.waitForSelector("[data-dl]");
    const body = async (k) => { await p.locator(`[data-copy="${k}"]`).click(); await p.waitForTimeout(250); return (await p.evaluate(() => navigator.clipboard.readText())).trim().split("\n").slice(1).map((l) => { const r = l.split("\t"); return `${r[4]}|${r[6]}`; }); };
    assert.deepEqual(await body("n0"), ["10172005060058|-942"]); assert.deepEqual(await body("st"), [`${NEW}|25`]);
    /* dibuka lagi: tetap ringkas; hapus barang baru = kembali seperti semula */
    await open("G-08"); assert.deepEqual(await inputs(), [["a1", "25"]]); assert.equal(await gone(), 1);
    await p.click("#shc [data-remove]"); assert.deepEqual(await inputs(), [["a0", ""]]); assert.equal(await gone(), 0); assert.equal(await allok.count(), 1);
    assert.equal(await p.locator('#shc [aria-label="Cara koreksi"] [aria-pressed="true"]').innerText(), "Selisih (Stock)");
    await p.getByRole("button", { name: "Tutup" }).click();
    /* dua barang: yang sudah diisi tidak disembunyikan; "Masih ada" tidak disembunyikan lagi */
    await open("G-09"); await p.locator('#shc [aria-label="Samakan dengan sistem"]').first().click(); await add(NEW);
    assert.deepEqual(await inputs(), [["a0", "10"], ["a2", ""]]); assert.equal(await gone(), 1);
    assert.deepEqual(await layout(), { save: true, small: [], x: false });
    await p.locator("#gone button").click(); assert.deepEqual(await inputs(), [["a0", "10"], ["a1", ""], ["a2", ""]]); assert.equal(await gone(), 0);
    await p.fill("#a2", "3"); await add("555"); assert.equal(await gone(), 0, "yang dikembalikan tetap tampil"); await p.fill("#a3", "7");
    /* hapus barang baru pertama: isian barang baru kedua bergeser dengan benar */
    await p.locator("#shc [data-remove]").first().click(); assert.deepEqual(await inputs(), [["a0", "10"], ["a1", ""], ["a2", "7"]]);
    await p.fill("#a1", "20"); await p.click('[data-act="saveRack"]'); await p.waitForTimeout(200);
    assert.equal(await p.locator("#dlgc").count(), 0, "tidak ada barang dikeluarkan: tanpa konfirmasi");
    e = (await log()).at(-1); assert.deepEqual(e.rows.map((r) => [r.sku, r.sys, r.act, r.x]), [["111", 10, 10, 0], ["222", 20, 20, 0], ["555", 0, 7, 1]]);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.deepEqual(errs, []); n++; await ctx.close();
  }
  await b.close(); console.log(`Tes panel rak LULUS (${n} ukuran layar)`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
