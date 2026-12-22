/* Tes gerak: ease-out (bukan linear), durasi 200-300 ms, stagger 50 ms, tekan 0.96 lalu pantul, asal menu = tombol yang diketuk. Butuh build:offline + Playwright. */
const { chromium } = require("playwright"); const { readFileSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8");
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const items = (n) => [{ s: "1" + n, n: "KRAN", q: 12 }];
const racks = {}; for (let i = 1; i <= 12; i++) racks["G-" + String(i).padStart(2, "0")] = { area: "G", status: "Active", items: items(i) };
const SEED = { conf: { areas: [{ code: "G", master: 0, pic: "p_e", active: true, moves: [] }], people: [person("p_e", "Encup", "pic")] }, rackUpd: { G: 1 }, log: [], names: {}, racks };
const ms = (s) => s.split(",").map((x) => parseFloat(x) * (x.trim().endsWith("ms") ? 1 : 1000));
(async () => {
  const b = await chromium.launch(); let n = 0; const ok = (m) => { n++; console.log("  ✓ " + m); };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000); p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
  await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
  await p.goto("https://app.test/"); await p.selectOption("#lg-user", { label: "Encup" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
  await p.locator('#nav [data-tab="rak"]:visible').first().click(); await p.waitForSelector("[data-rack]"); await p.waitForTimeout(700);

  /* 1+4. semua transisi dan animasi: durasi 200-300 ms (kecuali putaran tanpa henti), tidak ada timing linear */
  const bad = await p.evaluate(() => { const out = []; for (const e of document.querySelectorAll("body *")) { const c = getComputedStyle(e);
    const chk = (dur, fn, kind) => { const d = dur.split(",").map((x) => parseFloat(x) * (x.trim().endsWith("ms") ? 1 : 1000)), f = fn.split(/,(?![^(]*\))/);
      d.forEach((v, i) => { if (v === 0) return; const t = (f[i % f.length] || "").trim(); if (v < 195 || v > 305 || t === "linear") out.push(kind + " " + v + "ms " + t + " <" + e.tagName + " " + String(e.className).slice(0, 40) + ">"); }); };
    if (c.transitionDuration !== "0s") chk(c.transitionDuration, c.transitionTimingFunction, "transisi");
    if (c.animationName !== "none" && c.animationIterationCount === "1") chk(c.animationDuration, c.animationTimingFunction, "animasi"); }
    return [...new Set(out)].slice(0, 12); });
  assert.deepEqual(bad, [], "gerak di luar 200-300 ms / linear: " + JSON.stringify(bad)); ok("semua transisi & animasi 200-300 ms dan ease-out");

  /* 2. stagger 50 ms per baris */
  await p.evaluate(() => { const r = document.querySelector("[data-rack]").closest(".vr"); r.parentElement.__x = 1; });
  const d = await p.evaluate(() => [...document.querySelectorAll(".vr.stg")].map((e) => parseFloat(getComputedStyle(e).animationDelay) * 1000));
  assert.ok(d.length >= 8, "baris ber-stagger: " + d.length); d.forEach((v, i) => assert.ok(Math.abs(v - Math.min(i, 8) * 50) < 1, `delay baris ${i} = ${v}`)); ok("baris daftar: jeda 50 ms berurutan (" + d.slice(0, 4).join("/") + "…)");

  /* 3. tekan 0.96 lalu pantul */
  const btn = p.locator("#fab"); await btn.waitFor(); const bb = await btn.boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.waitForTimeout(320);
  const down = await btn.evaluate((e) => getComputedStyle(e).transform); const m = down.match(/matrix\(([\d.]+),/); assert.ok(m && Math.abs(parseFloat(m[1]) - 0.96) < 0.005, "skala tekan " + down);
  await p.evaluate(() => { document.querySelector("#fab").addEventListener("click", (e) => e.stopImmediatePropagation(), true); });
  const peak = p.evaluate(() => new Promise((res) => { let mx = 1; const t0 = performance.now(), f = () => { const mm = getComputedStyle(document.querySelector("#fab")).transform.match(/matrix\(([\d.]+),/); if (mm) mx = Math.max(mx, parseFloat(mm[1])); if (performance.now() - t0 < 450) requestAnimationFrame(f); else res(mx); }; f(); }));
  await p.mouse.up(); const mx = await peak; assert.ok(mx > 1.0, "spring: sempat melewati 1.0 (puncak " + mx + ")"); ok("tekan scale 0.96, lepas memantul (puncak " + mx.toFixed(3) + ") lalu kembali");
  await p.waitForTimeout(400); assert.ok(["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(await btn.evaluate((e) => getComputedStyle(e).transform)), "kembali ke 1");
  await p.keyboard.press("Escape"); await p.waitForTimeout(300); await p.evaluate(() => document.querySelector(".ov .btn.s, #dlg .btn")?.click());

  /* 5. asal gerak: drawer dari tombol ☰, panel rak dari baris yang diketuk */
  await p.waitForTimeout(300); const menu = p.locator('[data-act="menu"]'); const mb = await menu.boundingBox();
  await menu.tap(); await p.waitForSelector(".drw"); await p.waitForTimeout(450); const o1 = await p.evaluate(() => { const e = document.querySelector(".drw"), r = e.getBoundingClientRect(), s = e.style; return { x: parseFloat(s.getPropertyValue("--ox")), y: parseFloat(s.getPropertyValue("--oy")), r: { l: r.left, t: r.top } }; });
  assert.ok(Math.abs(o1.x + o1.r.l - (mb.x + mb.width / 2)) < 2 && Math.abs(o1.y + o1.r.t - (mb.y + mb.height / 2)) < 2, "origin drawer = pusat tombol ☰ " + JSON.stringify(o1)); ok("drawer tumbuh dari tombol ☰ (origin " + o1.x + "," + o1.y + ")");
  await p.click('[data-act="menu-close"]'); await p.waitForTimeout(350);
  const row = p.locator('[data-rack="G-02"]'); await p.evaluate(() => scrollTo(0, 0)); const rb = await row.boundingBox(); await p.evaluate(() => { window.__pd = []; document.addEventListener("pointerdown", (e) => window.__pd.push([e.clientX, e.clientY, e.target.tagName + "." + e.target.className]), true); }); await row.tap(); await p.waitForSelector("#shc"); await p.waitForTimeout(450);
  const o2 = await p.evaluate(() => { const e = document.querySelector("#shc"), r = e.getBoundingClientRect(); return { x: parseFloat(e.style.getPropertyValue("--ox")) + r.left, y: parseFloat(e.style.getPropertyValue("--oy")) + r.top, h: r.height, w: r.width }; });
  const cl = (v, lo, hi) => Math.min(Math.max(v, lo), hi); const pr = await p.evaluate(() => { const r = document.querySelector("#shc").getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  assert.ok(Math.abs(o2.x - cl(rb.x + rb.width / 2, pr.l, pr.l + pr.w)) < 2, "origin panel x " + JSON.stringify(o2)); assert.ok(Math.abs(o2.y - cl(rb.y + rb.height / 2, pr.t, pr.t + pr.h)) < 2, "origin panel y " + JSON.stringify(o2) + " baris " + JSON.stringify(rb)); ok("panel rak tumbuh dari baris yang diketuk");
  assert.deepEqual(errs, []); await ctx.close(); await b.close(); console.log(`Tes gerak LULUS (${n} pemeriksaan)`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
