/* Tes filter: tampilan seragam (tinggi, tanpa terpotong, tanpa scroll horizontal, font anti-zoom iOS) dan fungsi
   semua filter di HP, tablet, dan desktop. Butuh build:offline + Playwright. Tangkapan layar masuk .test-build/. */
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const web = resolve(__dirname, ".."), HTML = readFileSync(resolve(web, "dist-offline/index.html"), "utf8");
const SIZES = [["hp", 390, 844], ["tablet", 820, 1100], ["desktop", 1280, 800]];
const WHO = { admin: "Admin Demo", pic: "Andi" };

(async () => {
  mkdirSync(resolve(web, ".test-build"), { recursive: true });
  const browser = await chromium.launch(); let n = 0;
  for (const [sz, w, h] of SIZES) for (const role of ["admin", "pic"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, locale: "id-ID", timezoneId: "Asia/Jakarta" });
    const p = await ctx.newPage(), errs = [], tag = `${sz}-${role}`, phone = w < 768; p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|fetching the script/.test(m.text())) errs.push(m.text()); });
    await p.route("**/*", (r) => (r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort()));
    await p.clock.setFixedTime(new Date("2026-12-02T10:00:00+07:00")); await p.goto("https://app.test/"); await p.click('[data-act="demo"]'); await p.selectOption("#lg-user", { label: WHO[role] }); await p.click("#lg-go"); await p.waitForTimeout(200);
    const wait = (ms = 120) => p.waitForTimeout(ms);
    const go = async (tab) => {
      const bar = p.locator(`#nav [data-tab="${tab}"]:visible`);
      if (await bar.count()) await bar.first().click(); else { await p.click('header [data-act="menu"]'); await wait(300); await p.locator(`#drawer [data-tab="${tab}"]`).click(); }
      await wait(250);
    };
    const text = (s) => p.locator(s).innerText();
    const count = async (label) => +(new RegExp(label + " \\((\\d+)\\)").exec(await text('[aria-label="Status tugas"]'))?.[1] ?? NaN);
    /* tampilan: tinggi seragam, tidak terpotong, tidak keluar layar, font kontrol >= 16px di HP (iOS tidak zoom saat fokus) */
    const layout = async (name) => {
      const t = `${tag}/${name}`;
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${t}: tanpa scroll horizontal halaman`);
      const info = await p.evaluate(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const ctl = [...document.querySelectorAll("main .seg, main .fs, main .fi, .pn .fi")].filter(vis).map((e) => { const r = e.getBoundingClientRect(); return { c: e.className, h: Math.round(r.height), l: Math.round(r.left), r: Math.round(r.right) }; });
        const cut = [...document.querySelectorAll("main .seg button")].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent);
        const fonts = [...document.querySelectorAll("main .fs, main .fi input, .pn .fi input")].filter(vis).map((e) => parseFloat(getComputedStyle(e).fontSize));
        const chips = [...document.querySelectorAll("main :not(.tabs) > .fchips .chip")].filter(vis).map((e) => Math.round(e.getBoundingClientRect().height));
        const clipped = [...document.querySelectorAll("main .fb")].filter(vis).some((b) => [...b.querySelectorAll(".seg,.fs,.fi")].some((e) => e.getBoundingClientRect().right > b.getBoundingClientRect().right + 1));
        const tabs = [...document.querySelectorAll("main .tabs .chip")].filter(vis).map((e) => Math.round(e.getBoundingClientRect().height));
        return { ctl, cut, fonts, chips, tabs, clipped };
      });
      assert.ok(info.ctl.length, `${t}: ada kontrol filter`);
      for (const c of info.ctl) { assert.equal(c.h, phone ? 44 : 36, `${t}: tinggi ${c.c} = ${c.h}`); assert.ok(c.l >= 0 && c.r <= w, `${t}: ${c.c} di dalam layar`); }
      assert.deepEqual(info.cut, [], `${t}: label segmented tidak terpotong`);
      assert.equal(info.clipped, false, `${t}: kontrol tidak keluar dari kartu filter`);
      if (phone) for (const f of info.fonts) assert.ok(f >= 16, `${t}: font kontrol ${f}px >= 16px`);
      for (const c of info.chips) assert.equal(c, phone ? 44 : 30, `${t}: tinggi chip ${c}`);
      for (const c of info.tabs) assert.equal(c, phone ? 44 : 40, `${t}: tinggi tab ${c}`);
    };
    const shot = (name) => p.screenshot({ path: resolve(web, `.test-build/filter-${tag}-${name}.png`) });

    if (role === "pic") {
      await go("rak"); await layout("rak"); await shot("rak");
      const rows = () => p.locator("#ls button.rk").count(), total = async () => +/(\d+) rak/.exec(await text("#ls"))[1];
      const pend = await rows(); assert.equal(pend, await total(), `${tag}: jumlah baris = label`); assert.ok(pend > 0);
      const seg = p.locator('[aria-label="Status SO"]'), areas = p.locator('[aria-label="Filter area"]');
      assert.equal(await seg.getByRole("button", { name: "Belum SO" }).getAttribute("aria-pressed"), "true", `${tag}: awal Belum SO`);
      await seg.getByRole("button", { name: "Semua" }).click(); await wait();
      const all = await rows(); assert.ok(all >= pend, `${tag}: Semua >= Belum SO`); assert.equal(all, await total());
      await areas.getByRole("button", { name: "A2", exact: true }).click(); await wait();
      const a2 = await p.locator("#ls button.rk .ic").allInnerTexts(); assert.ok(a2.length && a2.every((x) => x === "A2" || x === "✓"), `${tag}: filter area A2`);
      assert.equal(await areas.getByRole("button", { name: "A2", exact: true }).getAttribute("aria-pressed"), "true");
      await areas.getByRole("button", { name: "Semua" }).click(); await wait();
      await p.fill("#q", "02-A"); await wait(400); /* pencarian Rak di-debounce 150 ms */
      const hit = await p.locator("#ls button.rk b").allInnerTexts(); assert.ok(hit.length && hit.every((c) => /02-A/.test(c)), `${tag}: cari kode rak`);
      assert.equal(await p.locator('.fi [aria-label="Hapus pencarian"]').count(), 1, `${tag}: tombol hapus muncul saat ada teks`);
      await layout("rak-cari");
      await p.click('.fi [aria-label="Hapus pencarian"]'); await wait();
      assert.equal(await p.inputValue("#q"), "", `${tag}: tombol hapus mengosongkan`); assert.equal(await p.evaluate(() => document.activeElement.id), "q", `${tag}: fokus kembali ke kotak cari`);
      assert.equal(await p.locator('.fi [aria-label="Hapus pencarian"]').count(), 0);
      await p.fill("#q", "zzzz-tidak-ada"); await wait(400); assert.match(await text("#ls"), /Tidak ada rak yang cocok/, `${tag}: kosong`); await p.fill("#q", ""); await wait(400);
      /* kotak cari di picker "Barang lain" */
      await seg.getByRole("button", { name: "Belum SO" }).click(); await wait();
      await p.locator("#ls button.rk").first().click(); await wait(250); await p.getByRole("button", { name: /Barang lain/ }).click(); await wait(250);
      assert.ok(await p.locator("#pickq").isVisible(), `${tag}: picker punya kotak cari`); assert.equal(await p.evaluate(() => document.activeElement.id), "pickq", `${tag}: picker autofokus`);
      await layout("picker");
      const before = await p.locator("#picklist [data-pick]").count(); await p.fill("#pickq", "pipa"); await wait();
      const after = await p.locator("#picklist [data-pick]").count(); assert.ok(after > 0 && after < before, `${tag}: picker menyaring (${before} → ${after})`);
      await shot("picker");
    } else {
      /* ---- Monitor: Tugas rak ---- */
      await go("mon"); await p.getByRole("button", { name: "Tugas rak" }).first().click(); await wait(); await layout("tugas"); await shot("tugas");
      const rows = () => p.locator("#tasks .tr").count();
      const todo = await count("Belum SO"), done = await count("Selesai"), diff = await count("Selisih");
      assert.equal(await rows(), todo, `${tag}: baris Belum SO = label`);
      await p.getByRole("button", { name: /^Selesai \(/ }).click(); await wait(); assert.equal(await rows(), done, `${tag}: baris Selesai = label`);
      await p.getByRole("button", { name: /^Selisih \(/ }).click(); await wait(); assert.equal(await rows(), diff, `${tag}: baris Selisih = label`);
      await p.getByRole("button", { name: /^Belum SO \(/ }).click(); await wait();
      const sel = p.locator('select[aria-label="Filter PIC"]'); assert.equal(await sel.getAttribute("data-on"), "false", `${tag}: dropdown awal tidak aktif`);
      await sel.selectOption({ label: "Andi" }); await wait(); assert.equal(await sel.getAttribute("data-on"), "true", `${tag}: dropdown aktif bertanda`);
      const andi = await p.locator("#tasks .tr").allInnerTexts(); assert.ok(andi.length && andi.every((t) => /Andi/.test(t)), `${tag}: filter PIC Andi`);
      assert.equal(await count("Belum SO"), andi.length, `${tag}: hitungan ikut filter PIC`);
      await p.fill('[aria-label="Cari tugas rak"]', "A1-02"); await wait();
      const q = await p.locator("#tasks .tr b").allInnerTexts(); assert.ok(q.length && q.every((c) => /^A1-02/.test(c)), `${tag}: cari kode rak`);
      await p.click('.fi [aria-label="Hapus pencarian"]'); await wait(); assert.equal(await p.inputValue('[aria-label="Cari tugas rak"]'), "");
      await sel.selectOption({ label: "Semua PIC" }); await wait(); assert.equal(await rows(), todo, `${tag}: semua filter dilepas`);
      await p.getByRole("button", { name: "Ringkasan" }).click(); await wait();
      assert.equal(await p.getByRole("button", { name: "Ringkasan" }).getAttribute("aria-pressed"), "true", `${tag}: pindah ke Ringkasan`); await layout("ringkasan");

      /* ---- Hasil & Selisih ---- */
      await go("adj"); await layout("hasil"); await shot("hasil");
      const total = async () => { const t = await text("main"); const m = /(\d+) rak selesai SO/.exec(t); return m ? +m[1] : 0; };
      const all = await total(); assert.ok(all > 0, `${tag}: ada hasil SO pada demo`);
      const pics = await p.locator('select[aria-label="Filter PIC"] option').allInnerTexts(), pv = await p.locator('select[aria-label="Filter PIC"] option').evaluateAll((o) => o.map((x) => x.value));
      assert.equal(pics[0], "Semua PIC"); let sum = 0;
      for (const v of pv.slice(1)) { await p.selectOption('select[aria-label="Filter PIC"]', v); await wait(); sum += await total(); }
      assert.equal(sum, all, `${tag}: jumlah per PIC = total (${sum}/${all})`);
      await p.selectOption('select[aria-label="Filter PIC"]', ""); await wait(); assert.equal(await total(), all, `${tag}: Semua PIC kembali`);
      const per = p.locator('[aria-label="Siklus"]');
      assert.equal(await per.getByRole("button", { name: "Siklus ini" }).getAttribute("aria-pressed"), "true");
      await per.getByRole("button", { name: "Siklus lalu" }).click(); await wait();
      assert.equal(await per.getByRole("button", { name: "Siklus lalu" }).getAttribute("aria-pressed"), "true", `${tag}: Siklus lalu aktif`);
      await per.getByRole("button", { name: "Siklus ini" }).click(); await wait(); assert.equal(await total(), all, `${tag}: kembali ke siklus ini`);
      await go("sel"); await layout("selisih"); await shot("selisih");
      assert.match(await text("main"), /\d+ rak dengan selisih/, `${tag}: daftar selisih`);
      await p.locator('[aria-label="Siklus"]').getByRole("button", { name: "Siklus lalu" }).click(); await wait();
      assert.equal(await p.locator('[aria-label="Siklus"]').getByRole("button", { name: "Siklus lalu" }).getAttribute("aria-pressed"), "true");

      /* ---- Pengaturan: Pengguna, menu, Area & Rak ---- */
      await go("set"); await layout("pengguna"); await shot("pengguna");
      const users = () => p.locator("main button.rk").count(), roleSeg = p.locator('[aria-label="Role"]');
      const allU = await users(); assert.ok(allU >= 5);
      await roleSeg.getByRole("button", { name: "Supervisor" }).click(); await wait(); assert.equal(await users(), 1, `${tag}: role Supervisor`);
      await roleSeg.getByRole("button", { name: "PIC" }).click(); await wait(); assert.ok((await users()) >= 3, `${tag}: role PIC`);
      await roleSeg.getByRole("button", { name: "Semua" }).click(); await wait(); assert.equal(await users(), allU, `${tag}: role Semua`);
      await p.getByLabel("Cari pengguna").fill("and"); await wait(); assert.equal(await users(), 1, `${tag}: cari nama`);
      await p.getByLabel("Cari pengguna").fill("zzz"); await wait(); assert.match(await text("main"), /Tidak ada pengguna yang cocok/);
      await p.click('.fi [aria-label="Hapus pencarian"]'); await wait(); assert.equal(await users(), allU, `${tag}: hapus pencarian`);
      const chips = await p.locator('[aria-label="Menu pengaturan"] .chip').evaluateAll((c) => c.map((x) => Math.round(x.getBoundingClientRect().top)));
      if (phone) assert.equal(new Set(chips).size, 1, `${tag}: menu pengaturan satu baris (geser)`);
      const sc = await p.locator('[aria-label="Menu pengaturan"]').evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
      if (phone) assert.ok(sc.sw > sc.cw, `${tag}: menu pengaturan bisa digeser (${sc.sw}>${sc.cw})`); else assert.ok(sc.sw <= sc.cw + 1, `${tag}: menu pengaturan tidak terpotong di layar lebar`);
      await p.getByRole("button", { name: "Area & Rak" }).click(); await wait(); await layout("area"); await shot("area");
      await p.fill("#rq", "A1-03"); await wait(350); assert.ok((await p.locator("#rl button.rk").count()) > 0, `${tag}: cari rak di Pengaturan`);
      await p.click('.fi [aria-label="Hapus pencarian"]'); await wait(350); assert.equal(await p.locator("#rl button.rk").count(), 0);
    }
    /* fokus: kotak cari tampil jelas saat fokus (ring pada pembungkus, tanpa outline ganda) */
    const fi = p.locator("main .fi input, .pn .fi input").first();
    if (await fi.count() && await fi.isVisible()) {
      await fi.focus(); await wait(80);
      const st = await fi.evaluate((e) => ({ ring: getComputedStyle(e.parentElement).boxShadow, bd: getComputedStyle(e.parentElement).borderColor, ol: getComputedStyle(e).outlineStyle }));
      assert.notEqual(st.ring, "none", `${tag}: indikator fokus pada kotak cari`); assert.equal(st.ol, "none", `${tag}: tanpa outline ganda`);
    }
    assert.deepEqual(errs, [], `${tag}: tanpa error konsol`); n++; await ctx.close();
  }
  await browser.close(); console.log(`Tes filter LULUS (${n} skenario: HP, tablet, desktop × Admin, PIC)`);
})().catch((e) => { console.error(e.message); process.exit(1); });
