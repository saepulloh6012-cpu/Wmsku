/* E2E paritas: skenario UI yang sama dijalankan di HTML asli dan di build React, lalu DATA dibandingkan
   (localStorage, dokumen database tiruan, isi file unduhan, salinan clipboard, cadangan) serta fakta tampilan yang tidak
   bergantung tata letak (kode rak, persen, jumlah baris). Cara mengisi layar boleh berbeda; hasilnya harus sama.
   Library Excel diganti tiruan; host window.claude ditiru di memori. Butuh: npm run build:offline, Playwright + Chromium. */
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
/* Perubahan aturan yang disengaja (lihat docs/ADJUSTMENT_LOGIC.md, diuji di tests/adjust.mjs): logika 2 tahap dengan 2 berkas,
   berkas NOL berisi minus stok sistem. HTML asli ditambal dengan aturan yang sama agar bagian lain tetap bisa dibandingkan. */
const web = resolve(__dirname, ".."), ASLI = readFileSync(resolve(web, "../SO_Rak_WMS (1).html"), "utf8");
const ganti = (s, a, b) => { if (!s.includes(a)) throw new Error("bagian HTML lama tidak ditemukan: " + a.slice(0, 60)); return s.replace(a, () => b); };
let OLD = ganti(ASLI, "d.rows.forEach(x=>{if(!x.x)n0.push(row(c,x.sku,C.ketN,0));if(x.act>0)n1.push(row(c,x.sku,C.ketA,x.act))})", "d.rows.forEach(x=>{if(x.x){if(x.act>0)st.push(row(c,x.sku,C.ketA,x.act))}else if(x.sys>0&&x.act===0)n0.push(row(c,x.sku,C.ketN,-x.sys));else if(x.act!==x.sys)st.push(row(c,x.sku,C.ketS,x.act-x.sys))})");
/* halaman Hasil lama: dua tombol, Tahap 1 dulu */
const dari = OLD.indexOf('${btn("st","Adjustment Stock"'), akhir = '${btn("n1","Adjustment Item 2 · Aktual",b.n1.length,"o")}';
OLD = ganti(OLD, OLD.slice(dari, OLD.indexOf(akhir) + akhir.length), '${btn("n0","Adjustment Tahap 1",b.n0.length,"")}${btn("st","Adjustment Tahap 2",b.st.length,"o")}');
/* tombol Salin: Tanggal ditulis dd/mm/yyyy */
OLD = ganti(OLD, "r[0]=today();return r", 'r[0]=today().split("-").reverse().join("/");return r');
/* import hanya memperbarui rak yang belum SO pada siklus ini (docs/SO_HARIAN.md) */
OLD = ganti(OLD, "Object.keys(D.racks).forEach(c=>{if(ar.includes(D.racks[c].area))delete D.racks[c]});Object.assign(D.racks,X);", "const sudah=curDone();Object.keys(D.racks).forEach(c=>{if(ar.includes(D.racks[c].area)&&!sudah[c])delete D.racks[c]});Object.entries(X).forEach(([c,r])=>{if(!sudah[c]||!D.racks[c])D.racks[c]=r});");
const NEW = readFileSync(resolve(web, "dist-offline/index.html"), "utf8");
const baca = require("./baca-xlsx.cjs");
const XLSX = "window.__x=[];window.XLSX={utils:{aoa_to_sheet:a=>{window.__x.push(a);return{}},book_new:()=>({}),book_append_sheet(){}},write:()=>new Uint8Array([1])}";
const HOST = `(()=>{const S=window.__db={},subs=[];const snapD=p=>({exists:p in S,data:()=>structuredClone(S[p]),metadata:{fromCache:false}});
 const snapC=c=>({docs:Object.keys(S).filter(k=>k.startsWith(c+"/")).sort().map(k=>({id:k.slice(c.length+1),data:()=>structuredClone(S[k])})),metadata:{fromCache:false}});
 const fire=()=>setTimeout(()=>subs.forEach(f=>f()),0);let n=0;
 const col=c=>({orderBy(){return this},limit(){return this},onSnapshot(f){const g=()=>f(snapC(c));subs.push(g);setTimeout(g,0)},add:async v=>{S[c+"/h"+(n++)]=structuredClone(v);fire()}});
 const db={doc:p=>({get:async()=>snapD(p),set:async v=>{S[p]=structuredClone(v);fire()},onSnapshot(f){const g=()=>f(snapD(p));subs.push(g);setTimeout(g,0)}}),collection:col};
 const user={id:async()=>"u1",isOwner:async()=>true,canEdit:async()=>true,profiles:async ids=>Object.fromEntries(ids.map(i=>[i,{name:"Pemilik"}]))};
 window.claude={use:async k=>k==="db"?db:k==="user"?user:null}})()`;

async function scenario(browser, isNew, host) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, timezoneId: "Asia/Jakarta", locale: "id-ID", serviceWorkers: "block" });
  const p = await ctx.newPage(), errors = [], snaps = {}; p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  await p.clock.setFixedTime(new Date("2026-11-28T12:00:00+07:00"));
  await p.addInitScript({ content: `let s=1;Math.random=()=>(s=(s*16807)%2147483647)/2147483647;Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{window.__clip=t}}});${host ? HOST : ""}` });
  await p.route("**/*", (r) => { const u = r.request().url(); if (u === "https://app.test/") return r.fulfill({ contentType: "text/html", body: isNew ? NEW : OLD }); if (u.includes("xlsx")) return r.fulfill({ contentType: "text/javascript", body: XLSX }); return r.abort(); });
  await p.goto("https://app.test/");
  const wait = () => p.waitForTimeout(80);
  const btn = async (text, scope = "body") => { await p.locator(scope).getByRole("button", { name: text }).first().click(); await wait(); };
  const nav = async (t) => { /* baru: di HP tab ke-5 dst. ada di drawer ☰ */
    const re = new RegExp("^" + t), inBar = p.locator("nav").getByRole("button", { name: re }).first();
    if (isNew && !(await inBar.isVisible())) { await p.click('header [data-act="menu"]'); return btn(re, "#drawer"); }
    return btn(re, "nav");
  };
  const sub = (t) => btn(new RegExp("^" + (isNew && t === "PIC" ? "Pengguna" : t) + "$"), "main");
  const yes = async () => { await p.locator("#dlgc button").last().click(); await wait(); };
  /* HTML asli: ketuk nama (PIN lewat dialog). React: pilih pengguna + PIN di formulir, lalu Masuk. */
  const login = async (name, pin) => {
    if (!isNew) { await btn(new RegExp("^" + name), "main"); if (pin !== undefined && (await p.locator("#dlgi").count()) && (await p.locator("#dlgi").isVisible())) { await p.fill("#dlgi", pin); await yes(); } return; }
    await p.selectOption("#lg-user", { label: name }); if (pin !== undefined && !(await p.locator("#lg-pin").isDisabled())) await p.fill("#lg-pin", pin); await p.click("#lg-go"); await wait(); await wait();
  };
  const logout = async () => {
    if (!isNew) return btn("Ganti", "header");
    await p.click('header [data-act="menu"]'); await p.click('#drawer [data-act="switch-user"]'); await wait();
    /* Poka-yoke baru (hanya aplikasi baru): rak selesai belum disimpan → dialog "Simpan SO dulu"; Batal lalu "Tetap keluar tanpa menyimpan?" → Keluar */
    if (await p.locator("#dlgc").count()) { await p.click('#dlgc [data-dlg="no"]'); await wait(); await p.click('#dlgc [data-dlg="yes"]'); await wait(); }
  };
  const setMenu = (t) => (isNew ? p.locator('[aria-label="Menu pengaturan"]').getByRole("button", { name: t, exact: true }).click().then(wait) : btn(new RegExp("^" + t + "$"), "main >> .chips >> nth=0"));
  const norm = (s) => s.replace(/p_(?!wirja|dede|darto|trsmadi|saefurrohman|rosadi|encup|syaiful|kelik|saepulloh|nopian)[a-z0-9]{8,}/g, "p_NEW").replace(/"s[a-z0-9]{8,}"/g, '"sNEW"').replace(/\bs[a-z0-9]{10,}\b/g, "sNEW");
  /* versi baru menulis localStorage dengan jeda 300 ms dan menyaring daftar dengan jeda 150 ms */
  const settle = () => (isNew ? p.waitForTimeout(450) : null);
  const data = async (k) => { await settle(); const d = await p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3"))); delete d.dev; d.log.forEach((e) => (e.id = "ID")); const x = { d, db: host ? await p.evaluate(() => { const o = {}; Object.entries(window.__db).forEach(([key, v]) => { const c = structuredClone(v); (c.entries || []).forEach((e) => (e.id = "ID")); o[key.replace(/^(so_log\/\d{4}-\d\d-\d\d_[^_]+(?:_[a-z]+)*)_[a-z0-9]{10,}_/, "$1_DEV_")] = c; }); return o; }) : null }; snaps[k] = JSON.parse(norm(JSON.stringify(x))); };
  /* fakta tampilan: kode rak, persen, jumlah baris file, dan pesan hasil import (tidak bergantung tata letak) */
  const view = async (k) => {
    const t = (await p.locator("main").innerText()).replace(/\s+/g, " "), all = (re) => [...new Set(t.match(re) || [])].sort();
    snaps["view:" + k] = { rak: all(/\b[A-Z]\d?-\d\d-[A-Z]\b/g), persen: all(/\b\d+%/g), baris: all(/\b\d+ baris\b/g), selesai: all(/\b\d+ rak selesai SO\b/g), selisih: all(/Selisih \d+ Btg/g), impor: all(/\d+ rak \(\d+ baris\) berhasil diimport/g) };
    /* tab Selisih versi baru menambahkan total selisih per rak (info tambahan, tidak ada di app lama). Angka yang sama sudah dibandingkan lewat tab Monitor. */
    if (k === "diff") snaps["view:" + k].selisih = [];
  };
  /* berkas adjustment versi baru adalah .xlsx asli (dibaca ulang); berkas lain dan HTML lama memakai tiruan SheetJS */
  const file = async (label, key = label) => {
    const [d] = await Promise.all([p.waitForEvent("download"), btn(label, "main")]), buf = readFileSync(await d.path()), asli = buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50;
    if (isNew && /^adjust_/.test(d.suggestedFilename())) assert.ok(asli, "berkas adjustment harus .xlsx asli");
    snaps["file:" + key] = { name: d.suggestedFilename(), rows: asli ? baca.rows(buf) : await p.evaluate(() => window.__x.at(-1) ?? null) }; return d;
  };

  await view("login");
  await login("Admin"); await view("mon-empty"); await nav("Data");
  await p.fill("#pt", 'Rak\tArea\tKode Item\tNama Item\tOnhand\tStatus\tSinyal\tBooking Susun\nA1-01-A\tA1\t111\t"Pipa PVC, 3 inch"\t1.234\tTerisi\tMerah\t1\nA1-02-A\tA1\t222\tElbow\t12\tTerisi\tHijau\t\nA1-03-A\tA1\t333\tTee\t5\t\t\t\nA2-01-A\tA2\t444\tSock\t8\t\t\t\nB1-01-A\tB1\t555\tKlem\t2\t\t\t\nZZ-1\t\t1\tx\t1\t\t\t');
  await btn("Proses data", "main"); await view("import");
  /* pengaturan */
  await nav("Pengaturan"); await sub("PIC"); await btn("+ Tambah pengguna"); await btn("Simpan", "#shc"); await p.fill("#fn", "Budi"); await p.fill("#fp", "12"); await btn("Simpan", "#shc"); await p.fill("#fp", "1234"); await p.locator("#fa label.ck", { hasText: /^E(?![0-9])/ }).click(); await btn("Simpan", "#shc"); await view("users"); await data("addUser");
  await sub("Area & Rak"); await p.selectOption("#own_A2", "p_dede"); await wait(); await p.locator("#dlgc button").first().click(); await wait(); assert.equal(await p.inputValue("#own_A2"), "p_wirja", "batal pindah area");
  await p.selectOption("#own_A2", "p_dede"); await wait(); await yes(); await data("reassign");
  await btn("+ Tambah area"); await p.fill("#fc", "z9"); await p.fill("#fm", "3"); await p.selectOption("#fo", "p_wirja"); await btn("Simpan", "#shc");
  await btn("+ Tambah rak"); await p.fill("#fc", "a1-09-b"); await p.selectOption("#fo", "A1"); await btn("Simpan", "#shc");
  await p.fill("#rq", "A1-03"); await btn(/A1-03-A/, "#rl"); await p.locator("#shc label.ck").click(); await btn("Simpan", "#shc"); await data("areas");
  await sub("Deadline"); await btn("+ Tambah deadline"); await p.fill("#dn", "Harian"); await p.selectOption("#df", "harian"); await p.selectOption("#dm", "rak"); await p.fill("#dv", "2"); await btn("Simpan", "#shc");
  await btn("+ Tambah deadline"); await p.fill("#dn", "Sementara"); await btn("Simpan", "#shc"); await btn(/^Sementara/, "main"); await btn("Hapus deadline", "#shc"); await yes();
  await btn(/^SO Mingguan/, "main"); await p.selectOption("#dwd", "0"); await p.fill("#dw", "48"); await btn("Simpan", "#shc"); await view("deadlines"); await data("due");
  await sub("File"); await p.fill("#j_loc", "C-BARU"); await btn("Simpan", "main"); await data("fileCfg");
  await sub("Akses"); await p.waitForTimeout(200); await view("access");
  await sub("Riwayat"); await view("settings-history"); await file("Unduh riwayat perubahan (Excel)");
  /* PIC */
  await logout(); await login("wirja"); await view("home"); await nav("Rak"); await view("racks");
  await p.fill("#q", "elbow"); await wait(); await settle(); await view("search"); await p.fill("#q", "");
  await btn(/A1-01-A/, "main"); await p.fill("#a0", "-1"); await btn("Simpan hasil rak ini", "#shc"); await p.fill("#a0", "1200"); await btn("Tambah", "#shc"); assert.equal(await p.inputValue("#a0"), "1201"); await btn("Simpan hasil rak ini", "#shc");
  await btn("Mulai SO", "body"); await btn(/Barang lain/, "#shc"); if (isNew) { await btn(/Ketik( kode)? manual/, "#dlgc"); } await p.fill("#dlgi", "999"); await p.keyboard.press("Enter"); await wait(); await p.fill("#a1", "3"); await btn("Simpan hasil rak ini", "#shc");
  /* versi baru: barang sistem yang tidak diisi diringkas (fisik 0) dan dikonfirmasi sekali; lama: "kosong = 0" lalu info tipe Item */
  if (isNew) { assert.match(await p.locator("#dlgc").innerText(), /1 barang WMS tidak ada di rak[\s\S]*−12/); await yes(); } else { await yes(); await yes(); }
  await btn(/Semua Sesuai|Rak kosong/, "#shc"); await p.keyboard.press("Escape"); await wait();
  if (isNew) await p.locator('[aria-label="Status SO"]').getByRole("button", { name: "Semua" }).click(); else await btn(/^Semua$/, "main >> .chips >> nth=1"); await btn(/A1-01-A/, "main"); assert.equal(await p.inputValue("#a0"), "1201"); await btn("Batalkan SO rak ini", "#shc"); await yes(); await data("so");
  await btn(/A1-01-A/, "main"); await btn("Kurangi", "#shc"); await btn("Simpan hasil rak ini", "#shc");
  await nav("Beranda"); await view("home-after"); await nav(isNew ? "Adjustment" : "Hasil"); await view("results");
  for (const k of ["Tahap 1", "Tahap 2"]) await file(new RegExp(k), k);
  for (const k of ["n0", "st"]) { await p.locator(isNew ? `[data-copy="${k}"]` : `[data-a="copy"][data-v="${k}"]`).click(); await wait(); snaps["clip:" + k] = await p.evaluate(() => window.__clip); }
  /* supervisor */
  await logout(); await login("Supervisor"); await view("monitor"); await nav("Selisih"); await view("diff"); await nav("Riwayat"); await view("history"); await file("Unduh riwayat pekerjaan (Excel)");
  /* cadangan, hapus, pulihkan */
  await logout(); await login("Admin"); await nav("Data"); const bk = await file("Unduh cadangan"); const path = await bk.path(), json = JSON.parse(readFileSync(path, "utf8")); json.log.forEach((e) => (e.id = "ID")); snaps.backup = JSON.parse(norm(JSON.stringify(json)));
  const raw = readFileSync(path);
  await btn("Hapus data di HP ini", "main"); await yes(); await p.waitForTimeout(400); await data("wiped"); if (host) await login("Admin").catch(() => {});
  await nav("Data"); await p.setInputFiles("#rs", { name: "b.json", mimeType: "application/json", buffer: raw }); await wait(); await yes(); await yes(); await p.waitForTimeout(200); await data("restored");
  await p.setInputFiles("#rs", { name: "x.json", mimeType: "application/json", buffer: Buffer.from("{") }); await wait(); snaps.badBackup = await p.locator("#dlgc").innerText(); await yes();
  await p.setInputFiles("#f", { name: "r.csv", mimeType: "text/csv", buffer: Buffer.from('Rak;Kode Item;Onhand\nA1-05-A;777;"1,5"') }); await p.waitForTimeout(200); await view("csv");
  await nav("Pengaturan"); await sub("PIC"); await btn(/^dede/, "main"); await btn("Nonaktifkan", "#shc"); await p.selectOption("#dlgi", "p_darto"); await yes(); await data("offPic");
  await btn(/^dede/, "main"); await btn("Aktifkan kembali", "#shc"); await data("onPic");
  await p.locator("main button.rk", { hasText: /^Admin/ }).click(); await wait(); await btn("Nonaktifkan", "#shc"); await btn("Tutup", "#shc");
  /* PIN */
  await logout();
  if (!host) { await login("Budi", "9999"); await settle(); snaps.pinWrong = await p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")).who); await login("Budi", "1234"); } else await login("Budi");
  await settle(); snaps.pinIn = norm(await p.evaluate(() => JSON.parse(localStorage.getItem("so_rak_v3")).who)); await view("budi");
  await p.reload(); await p.waitForTimeout(200); await view("reload"); await data("final");

  if (isNew && !host) { /* halaman baru */
    await logout(); await login("Admin"); mkdirSync(resolve(web, ".test-build"), { recursive: true });
    const shot = (n) => p.screenshot({ path: resolve(web, `.test-build/${n}.png`) });
    await shot("monitor"); await btn("Tugas rak", "main"); assert.match(await p.locator("#tasks").innerText(), /Belum SO/); await btn(/^Selesai \(/, "main"); assert.match(await p.locator("#tasks").innerText(), /A1-09-B[\s\S]*Selesai[\s\S]*oleh wirja/); /* rak yang sudah SO tetap ada setelah import file yang tidak memuatnya */ await btn(/^Selisih \(2\)/, "main"); assert.match(await p.locator("#tasks").innerText(), /A1-01-A[\s\S]*A1-02-A/); await btn(/^Selesai \(/, "main"); await shot("tasks");
    await nav("Dashboard"); assert.match(await p.locator("#kpi").innerText(), /Rak di data/); await shot("dashboard");
    await nav("Pengaturan"); await sub("PIC"); await btn(/^Supervisor$/, 'main [aria-label="Role"]'); assert.equal(await p.locator("main button.rk").count(), 1); await p.locator("main").getByLabel("Cari pengguna").fill("zzz"); assert.equal(await p.locator("main button.rk").count(), 0); await shot("users");
    await setMenu("PIC"); await btn("+ Tambah PIC", "main"); assert.equal(await p.inputValue("#fr"), "pic"); await shot("sheet"); await btn("Tutup", "#shc");
    await sub("Assignment"); await shot("assign"); await p.selectOption("#own_B1", "p_wirja"); await wait(); await yes(); assert.equal(await p.inputValue("#own_B1"), "p_wirja");
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "tidak ada scroll horizontal");
    await p.setViewportSize({ width: 1280, height: 800 }); await nav("Dashboard"); await shot("desktop"); await p.emulateMedia({ colorScheme: "dark" }); await shot("dark");
  }
  await ctx.close(); return { snaps, errors };
}
(async () => {
  const browser = await chromium.launch(); let failed = 0;
  for (const host of [false, true]) {
    const mode = host ? "host tiruan (db)" : "mode lokal";
    const a = await scenario(browser, false, host).catch((e) => { throw new Error(`[asli, ${mode}] ${e.message}`); });
    const b = await scenario(browser, true, host).catch((e) => { throw new Error(`[react, ${mode}] ${e.message}\n${e.stack.split("\n").filter((l) => l.includes("e2e.cjs")).join("\n")}`); });
    const keys = Object.keys(a.snaps); let ok = 0;
    /* HTML lama memakai label status berbahasa Inggris (Not Started, Actual, …); versi baru berbahasa Indonesia, jadi diseragamkan sebelum dibandingkan.
       Berkas adjustment: HTML lama menghapus tanda hubung kode rak, versi baru memakai kode rak apa adanya (format WMS) */
    /* Fitur DC (baru, tidak ada di HTML asli): cadangan aplikasi baru memuat "dc": []. Kosong = tidak ada perbedaan data. */
    const tanpaDc = (o) => { if (o && typeof o === "object" && !Array.isArray(o) && Array.isArray(o.dc) && o.dc.length === 0) delete o.dc; return o; };
    const nr = (v) => JSON.parse(JSON.stringify(v), (_, x) => (typeof x === "string" && !x.includes("\t") ? x.replace(/Not Started/g, "Belum mulai").replace(/In Progress/g, "Berjalan").replace(/Completed/g, "Selesai").replace(/Overdue/g, "Terlambat").replace(/Actual/g, "Aktual") : typeof x === "string" && x.includes("\t") ? x.replace(/\b([A-Z]\d+-\d{2})-([A-Z])\b/g, "$1$2") : Array.isArray(x) && x.length === 8 && /^[A-Z]\d+-\d{2}-[A-Z]$/.test(x[3]) ? x.map((c, i) => (i === 3 ? c.replace(/-([A-Z])$/, "$1") : c)) : x));
    for (const k of keys) { try { assert.deepStrictEqual(tanpaDc(nr(b.snaps[k])), tanpaDc(nr(a.snaps[k]))); ok++; } catch (e) { failed++; console.log(`BEDA [${mode}] ${k}\n asli : ${JSON.stringify(a.snaps[k]).slice(0, 700)}\n react: ${JSON.stringify(b.snaps[k]).slice(0, 700)}`); } }
    if (a.errors.length || b.errors.length) { failed++; console.log("error halaman", { asli: a.errors, react: b.errors }); }
    console.log(`${mode}: ${ok}/${keys.length} snapshot identik`);
  }
  await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
