/* Audit target ketuk & label di layar HP untuk PIC / Supervisor / Admin (data demo). Cetak daftar pelanggaran; --strict = gagal bila ada.
   Aturan: area ketuk >= 44x44 px (tinggi saja untuk kolom isian), label tombol maksimal 1 baris. Butuh build:offline + Playwright. */
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const HTML = fs.readFileSync(path.resolve(__dirname, "../dist-offline/index.html"), "utf8"), STRICT = process.argv.includes("--strict");
const MIN = 44, SIZES = [[390, 844], [360, 640]], ROLES = [["pic", "Andi", ["home", "rak", "adj", "data"]], ["supervisor", "Supervisor Demo", ["mon", "dash", "sel", "adj", "hist"]], ["admin", "Admin Demo", ["mon", "dash", "sel", "adj", "data", "set"]]];
const scan = () => {
  const out = [], vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const root = document.querySelector("#drawer") || document; /* drawer terbuka = hanya isi drawer yang bisa diketuk */
  root.querySelectorAll('button, a[href], [role="button"], label.btn, select, textarea, input:not([type="hidden"]):not([type="file"]), summary').forEach((e) => {
    if (!vis(e) || e.closest("#demobar") || e.closest("[aria-hidden='true']")) return; const r = e.getBoundingClientRect();
    const txt = (e.innerText || e.getAttribute("aria-label") || e.placeholder || e.value || "").trim().replace(/\s+/g, " ");
    let lines = 1; /* baris teks = jumlah posisi-atas berbeda dari NODE TEKS (ikon/spasi tidak dihitung) */
    if (e.matches("button, label.btn, a[href], summary") && txt && !e.matches(".gt")) { /* .gt = kotak angka + label yang sengaja bertumpuk */ const tops = new Set(), tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n; (n = tw.nextNode()); ) { if (!n.textContent.trim()) continue; if (n.parentElement !== e && n.parentElement.closest("*") && (() => { for (let q = n.parentElement; q && q !== e; q = q.parentElement) if (getComputedStyle(q).position === "absolute") return true; return false; })()) continue; /* lencana angka yang menempel di ikon bukan baris label */ const rg = document.createRange(); rg.selectNodeContents(n); [...rg.getClientRects()].filter((x) => x.width > 1 && x.height > 1).forEach((x) => tops.add(Math.round(x.top / 6))); } lines = Math.max(1, tops.size); }
    out.push({ row: e.matches(".rk, .uc, .it") || !!e.closest(".rk, .uc"), tag: e.tagName.toLowerCase(), txt: txt.slice(0, 70), w: Math.round(r.width), h: Math.round(r.height), lines, id: e.id || e.getAttribute("data-act") || e.getAttribute("data-tab") || "" });
  }); return out;
};
(async () => {
  const b = await chromium.launch(), bad = new Map(), total = { n: 0 };
  for (const [w, h] of SIZES) for (const [role, who, tabs] of ROLES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true }), p = await ctx.newPage(); p.setDefaultTimeout(6000);
    await p.route("**/*", (r) => r.request().url() === "https://app.test/" ? r.fulfill({ contentType: "text/html", body: HTML }) : r.abort());
    const record = async (where) => { for (const e of await p.evaluate(scan)) { total.n++; const row = e.row; const small = e.tag === "input" || e.tag === "select" || e.tag === "textarea" ? e.h < MIN : e.h < MIN || e.w < MIN, wrap = e.lines > 1 && !row; if (!small && !wrap) continue; const k = `${role}|${where}|${e.tag}|${e.txt}|${e.id}`; if (!bad.has(k)) bad.set(k, { role, where, ...e, small, wrap, size: `${w}x${h}` }); } };
    await p.goto("https://app.test/"); await p.waitForSelector("#lg-user"); await record("login"); await p.click('[data-act="demo"]'); await p.selectOption("#lg-user", { label: who }); await p.click("#lg-go"); await p.waitForSelector("#nav"); await p.waitForTimeout(300);
    await record("login→beranda");
    for (const t of tabs) { const nb = p.locator(`#nav [data-tab="${t}"]:visible`); if (await nb.count()) await nb.click(); else { await p.click('header [data-act="menu"]'); await p.waitForTimeout(250); await p.locator(`#drawer [data-tab="${t}"]`).click(); } await p.waitForTimeout(400); await record(`tab:${t}`);
      if (t === "set") for (const sub of await p.locator("main .seg button, main [role=tab]").allInnerTexts()) { await p.getByRole("button", { name: sub, exact: true }).first().click().catch(() => {}); await p.waitForTimeout(250); await record(`set:${sub}`); }
      if (t === "rak" && role === "pic") { const rk = p.locator("[data-rack]").first(); if (await rk.count()) { await rk.click(); await p.waitForSelector("#shc"); await p.waitForTimeout(300); await record("sheet rak"); const bl = p.getByRole("button", { name: /Barang lain/ }); if (await bl.count()) { await bl.click(); await p.waitForTimeout(400); await record("picker barang lain"); const no = p.locator('[data-dlg="no"]'); if (await no.count()) await no.click(); } await p.keyboard.press("Escape"); await p.waitForTimeout(200); } } }
    await p.click('header [data-act="menu"]').catch(() => {}); await p.waitForTimeout(300); await record("drawer"); await ctx.close();
  }
  await b.close(); const g = new Map(); for (const e of bad.values()) { const k = `${e.tag}|${e.txt}|${e.small}|${e.wrap}`; const x = g.get(k) || { ...e, where: new Set(), roles: new Set(), minh: 1e9, minw: 1e9 }; x.where.add(e.where.replace(/^set:.*/, "set:*")); x.roles.add(e.role); x.minh = Math.min(x.minh, e.h); x.minw = Math.min(x.minw, e.w); x.lines = Math.max(x.lines, e.lines); g.set(k, x); }
  const list = [...g.values()].sort((a, c) => (c.wrap - a.wrap) || a.txt.localeCompare(c.txt));
  console.log(`Elemen dipindai: ${total.n}; pelanggaran unik: ${list.length}`); for (const e of list) console.log(`${(e.wrap ? e.lines + " baris" : "").padEnd(8)}${(e.small ? `KECIL ${e.minw}x${e.minh}` : "").padEnd(13)} <${e.tag}> "${e.txt}"  [${[...e.roles].join(",")}] ${[...e.where].slice(0, 3).join(", ")}`);
  fs.writeFileSync(path.resolve(__dirname, "../.test-build/tap-audit.json"), JSON.stringify(list.map((e) => ({ ...e, where: [...e.where], roles: [...e.roles] })), null, 1)); if (STRICT && list.length) process.exit(1);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
