/* Notifikasi per proses di HP dan desktop: jenis, judul, rincian, tumpukan maksimal 3, saling menggantikan, tutup/otomatis hilang,
   tidak menghalangi ketukan, dan laporan sinkronisasi dengan host tiruan. Butuh build:offline + Playwright. SHOT=folder untuk tangkapan layar. */
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const HTML = readFileSync(resolve(__dirname, "../dist-offline/index.html"), "utf8"), SHOT = process.env.SHOT;
const XLSX = "window.XLSX={utils:{aoa_to_sheet:()=>({}),book_new:()=>({}),book_append_sheet(){}},write:()=>new Uint8Array([1])}";
/* host tiruan: window.__fail = "net" (gagal jaringan) atau "deny" (ditolak izin) saat menulis */
const HOST = `(()=>{const S={},subs=[];const snapD=p=>({exists:p in S,data:()=>structuredClone(S[p]),metadata:{fromCache:false}});
 const snapC=c=>({docs:Object.keys(S).filter(k=>k.startsWith(c+"/")).map(k=>({id:k.slice(c.length+1),data:()=>structuredClone(S[k])})),metadata:{fromCache:false}});
 const fire=()=>setTimeout(()=>subs.forEach(f=>f()),0),cek=()=>{if(window.__fail)throw Object.assign(new Error("x"),window.__fail==="deny"?{code:"invalid_argument"}:{})};
 const col=c=>({orderBy(){return this},limit(){return this},onSnapshot(f){const g=()=>f(snapC(c));subs.push(g);setTimeout(g,0)},add:async v=>{cek();S[c+"/h"+Object.keys(S).length]=v;fire()}});
 const db={doc:p=>({get:async()=>snapD(p),set:async v=>{cek();S[p]=structuredClone(v);fire()},onSnapshot(f){const g=()=>f(snapD(p));subs.push(g);setTimeout(g,0)}}),collection:col};
 const user={id:async()=>"u1",isOwner:async()=>true,canEdit:async()=>true,profiles:async()=>({})};
 window.claude={use:async k=>k==="db"?db:k==="user"?user:null}})()`;

/* Data PIC: "tempel dari Excel" dan "Cadangan & pemeliharaan" dilipat; buka seperti pengguna */
const lipatan = async (p) => { for (const s of ["#paste-box", "#backup-box"]) if ((await p.locator(s).count()) && !(await p.locator(s).evaluate((d) => d.open))) await p.click(`${s} > summary`); };
(async () => {
  const browser = await chromium.launch(); let n = 0;
  for (const [sz, w, h] of [["hp", 390, 844], ["desktop", 1366, 850]]) {
    const open = async (host) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, locale: "id-ID", timezoneId: "Asia/Jakarta", serviceWorkers: "block", acceptDownloads: true, deviceScaleFactor: SHOT ? 2 : 1 }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000);
      p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|^Error: x|Library Excel/.test(m.text())) errs.push(m.text()); });
      await p.addInitScript({ content: `Object.defineProperty(navigator,"clipboard",{value:{writeText:async()=>{if(window.__noclip)throw new Error("x")}}});` + (host ? HOST + `;if(!localStorage.getItem("so_rak_v3"))localStorage.setItem("so_rak_v3",JSON.stringify({racks:{"A1-01-A":{area:"A1",status:"",items:[{s:"111",n:"Pipa",q:5}]},"A1-02-A":{area:"A1",status:"",items:[{s:"222",n:"Elbow",q:3}]}}}))` : "") });
      const state = { xlsx: true };
      await p.route("**/*", (r) => { const u = r.request().url(); if (u === "https://app.test/") return r.fulfill({ contentType: "text/html", body: HTML }); if (u.includes("xlsx") && state.xlsx) return r.fulfill({ contentType: "text/javascript", body: XLSX }); return r.abort(); });
      await p.goto("https://app.test/");
      return { ctx, p, errs, state };
    };
    const tag = (s) => `${sz}: ${s}`;
    let { ctx, p, errs, state } = await open(false);
    const wait = (ms = 180) => p.waitForTimeout(ms), shot = async (nm) => { if (SHOT) { await wait(250); await p.screenshot({ path: `${SHOT}/${sz}-${nm}.png` }); } };
    const note = (title) => p.locator("#toasts .note").filter({ has: p.locator("b", { hasText: title }) });
    const expect = async (title, kind, detail) => {
      const el = note(title).first(); await el.waitFor({ timeout: 6000 }).catch(() => { throw new Error(tag(`notifikasi "${title}" tidak muncul`)); });
      assert.equal(await el.getAttribute("data-kind"), kind, tag(`jenis "${title}"`)); if (detail) assert.match(await el.innerText(), detail, tag(`rincian "${title}"`)); n++;
      const tampil = await p.locator("#toasts .note:visible").count(), batas = w >= 640 ? 3 : (await p.evaluate(() => document.documentElement.classList.contains("lock"))) ? 1 : 2;
      assert.ok(tampil <= batas, tag(`maksimal ${batas} notifikasi tampil, ada ${tampil}`));
      const box = await el.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= w + 0.5, tag(`"${title}" tidak keluar layar`));
    };
    const login = async (who) => { await p.selectOption("#lg-user", { label: who }); await p.click("#lg-go"); await wait(); };
    const logout = async () => { if (w >= 640) await p.click("header >> text=Ganti"); else { await p.click('header [data-act="menu"]'); await wait(260); await p.click('#drawer [data-act="switch-user"]'); } await wait(); };
    const go = async (t) => { const b = p.locator(`#nav [data-tab="${t}"]:visible`); if (await b.count()) await b.first().click(); else { await p.click('header [data-act="menu"]'); await wait(260); await p.click(`#drawer [data-tab="${t}"]`); } await wait(260); if (t === "adj") { const g = p.getByText("Gabungan", { exact: true }); if (await g.count()) { await g.first().click(); await wait(200); } } };
    const dlgBtn = async (name) => { await p.locator(".dlg").getByRole("button", { name, exact: true }).click(); await wait(); };
    const btn = async (name, scope = "main") => { await p.locator(scope).getByRole("button", { name }).first().click(); await wait(); };

    await p.click('[data-act="demo"]'); await p.waitForSelector("#lg-user");
    await login("Andi"); await wait(300); assert.doesNotMatch(await p.locator("#toasts").innerText(), /Masuk sebagai/, tag("login berhasil tanpa notifikasi")); await shot("masuk");
    /* ---- hitung rak ---- */
    await go("rak"); const row = p.locator("#ls button.rk").first(), code = await row.getAttribute("data-rack"); await row.click(); await wait(300);
    const kode = async () => { await p.getByRole("button", { name: /Barang lain/ }).click(); await wait(250); await dlgBtn("Ketik manual"); await p.locator(".dlg input").fill("99999"); await dlgBtn("Tambah"); };
    await kode(); await expect("Barang ditambahkan", "ok", /barang sistem ditandai tidak ada di rak/);
    await kode(); await expect("Item sudah ada di daftar", "wa", /99999/);
    const q = p.locator('#shc input[type="number"]'); await q.first().fill("-2"); await p.click('[data-act="saveRack"]'); await wait(); await expect("Jumlah belum benar", "er", /angka bulat/);
    assert.equal(await note("Jumlah belum benar").getAttribute("role"), "alert", tag("pesan gagal diumumkan")); await shot("rak-gagal");
    /* kartu tidak menghalangi ketukan: titik di tengah kartu mengenai halaman di bawahnya */
    const b = await note("Jumlah belum benar").boundingBox();
    assert.equal(await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("#toasts"), [b.x + b.width / 2, b.y + 12]), false, tag("kartu tidak menghalangi ketukan"));
    await note("Jumlah belum benar").getByRole("button", { name: "Tutup notifikasi" }).click(); await wait(); assert.equal(await note("Jumlah belum benar").count(), 0, tag("tombol tutup"));
    /* barang lain: kembalikan satu barang sistem, lalu tambah dan hapus barang kedua */
    const gone = p.locator("#shc [data-gone]"), awal = await gone.count(); assert.ok(awal >= 1, tag("barang sistem diringkas"));
    await gone.first().getByRole("button", { name: "Masih ada" }).click(); await expect("Barang dikembalikan", "in", /isi jumlah/); assert.equal(await gone.count(), awal - 1, tag("barang kembali tampil"));
    await p.getByRole("button", { name: /Barang lain/ }).click(); await wait(250); await dlgBtn("Ketik manual"); await p.locator(".dlg input").fill("88888"); await dlgBtn("Tambah");
    await p.locator("#shc [data-remove]").last().click(); await expect("Barang dihapus", "in");
    for (let i = 0; i < (await q.count()); i++) await q.nth(i).fill("1");
    await p.click('[data-act="saveRack"]'); await wait(); if (await p.locator(".dlg").count()) await dlgBtn("Simpan"); await expect(`Rak ${code} tersimpan`, "ok", /Selisih \d+ Btg · koreksi Item/);
    await p.locator("#ls button.rk").first().click(); await wait(300); const code2 = (await p.locator("#shc").innerText()).match(/Rak (\S+)/)[1]; await p.click('[data-act="allok"]'); await wait();
    await expect(`Rak ${code2} tersimpan`, "ok", /Semua sesuai sistem/); assert.equal(await p.locator("#toasts b", { hasText: "tersimpan" }).count(), 1, tag("notifikasi rak saling menggantikan")); await shot("rak-tersimpan");
    await p.locator('[aria-label="Status SO"]').getByRole("button", { name: "Semua" }).click(); await wait(); await p.locator(`#ls [data-rack="${code2}"]`).click(); await wait(300);
    await p.click('[data-act="undo"]'); await wait(); assert.equal(await p.locator(".dlg svg").count() > 0, true, tag("dialog berikon")); await shot("dialog"); await dlgBtn("Batalkan SO"); await expect(`SO rak ${code2} dibatalkan`, "in", /riwayat/);
    /* Unduh berkas: layar sentuh (HP/tablet) memunculkan dialog "File siap" dengan tautan yang diketuk pengguna (tanpa unduhan otomatis);
       desktop mengunduh langsung dan menampilkan notifikasi "File diunduh". Mengembalikan objek unduhan untuk dibaca ulang. */
    const unduh = async (klik, nama) => {
      if (w >= 800) { const [d] = await Promise.all([p.waitForEvent("download"), klik()]); await expect("File diunduh", "ok", nama); return d; }
      await klik(); await p.waitForSelector('#dlgc a[data-dlg="file"]'); assert.match(await p.locator("#dlgc").innerText(), new RegExp("File siap: " + nama.source), tag("dialog File siap menyebut nama berkas")); n++;
      const [d] = await Promise.all([p.waitForEvent("download"), p.locator('#dlgc a[data-dlg="file"]').tap()]); assert.match(d.suggestedFilename(), nama, tag("tautan mengunduh berkas yang benar"));
      await p.click('#dlgc [data-dlg="yes"]'); await p.waitForSelector("#dlgc", { state: "detached" }); return d;
    };
    /* ---- hasil ---- */
    await go("adj"); await p.waitForSelector("[data-dl], [data-grp]"); if (await p.locator("[data-grp]").count()) await p.locator("[data-grp] > button").first().click(); await unduh(() => p.locator('[data-dl="n0"]').click(), /adjust_item_1_NOL/);
    await p.locator('[data-copy="st"]').click(); await expect("Tersalin", "ok", /Tahap 2 · Stock · \d+ baris/); await shot("hasil");
    await p.evaluate(() => (window.__noclip = true)); await p.locator('[data-copy="st"]').click(); await expect("Salin manual", "wa", /Tekan lama/);
    /* hilang sendiri: berhasil ±3 dtk, peringatan bertahan lebih lama */
    await wait(3700); assert.equal(await p.locator('#toasts [data-kind="ok"]').count(), 0, tag("notifikasi berhasil hilang sendiri")); assert.equal(await note("Salin manual").count(), 1, tag("peringatan masih tampil"));
    await wait(2300); assert.equal(await p.locator("#toasts .note").count(), 0, tag("semua hilang sendiri"));
    /* ---- data ---- */
    await go("data"); await lipatan(p); await p.click('[data-act="paste"]'); await expect("Belum ada data", "wa");
    const paste = async (t) => { await p.fill("#pt", t); await p.click('[data-act="paste"]'); await wait(); };
    await paste("Rak\tArea\tKode Item\tNama Item\tOnhand\nA1-09-A\tA1\t111\tPipa\t5"); await expect("Import berhasil", "ok", /1 rak \(1 baris\)/); assert.match(await p.getAttribute("#msg", "class"), /\bok\b/, tag("kotak hasil hijau")); await shot("import-berhasil");
    await paste("Rak\tArea\tKode Item\tNama Item\tOnhand\nA1-09-A\tA1\t111\tPipa\t5\nZZ-1\t\t1\tx\t1"); await expect("Import selesai, sebagian dilewati", "wa", /1 baris dilewati/);
    await paste("bukan\tdata"); await expect("Import gagal", "er", /Kolom Rak tidak ditemukan/); assert.match(await p.getAttribute("#msg", "class"), /\ber\b/, tag("kotak hasil merah")); await shot("import-gagal");
    await p.setInputFiles("#f", { name: "r.csv", mimeType: "text/csv", buffer: Buffer.from("Rak,Kode Item,Onhand\nA1-08-A,5,2\n") }); await expect("Import berhasil", "ok");
    const dl = await unduh(() => p.click('[data-act="backup"]'), /cadangan_so_rak/);
    await p.setInputFiles("#rs", { name: "b.json", mimeType: "application/json", buffer: readFileSync(await dl.path()) }); await wait(250); await p.locator(".dlg").getByRole("button", { name: "Ya" }).click(); await expect("Cadangan dipulihkan", "ok", /\d+ rak · 0 hasil SO/);
    await p.click('[data-act="wipe"]'); await wait(); await dlgBtn("Hapus"); await expect("Data di HP ini dihapus", "ok");
    await logout(); await wait(300); assert.equal(await p.locator("#toasts .note").count(), 0, tag("logout tanpa notifikasi dan notifikasi pengguna lama dibersihkan"));
    await p.click('[data-act="reset-demo"]'); await wait(); await dlgBtn("Reset"); await expect("Demo direset", "ok");
    /* ---- admin ---- */
    await login("Admin Demo"); await go("set"); await btn("+ Tambah pengguna"); await btn("Simpan", "#shc"); await expect("Belum bisa disimpan", "er", /Nama wajib diisi/);
    await p.fill("#fn", "Dewi"); await btn("Simpan", "#shc"); await expect("Pengguna tersimpan", "ok", /Tambah Dewi/); await shot("pengaturan");
    await p.locator('[aria-label="Menu pengaturan"]').getByRole("button", { name: "File", exact: true }).click(); await wait(); await btn("Simpan"); await expect("Tidak ada perubahan", "in");
    /* peringatan deadline: Sabtu siang, batas sore ini. Tombol "Lihat" hanya muncul di luar tab tujuan */
    await ctx.close(); ({ ctx, p, errs, state } = await open(false)); await p.clock.setFixedTime(new Date("2026-12-05T12:00:00+07:00")); await p.reload(); if (await p.locator('[data-act="demo"]').count()) await p.click('[data-act="demo"]'); await p.waitForSelector("#lg-user"); await login("Andi");
    await expect("Peringatan deadline", "wa", /SO Mingguan/); const lihat = note("Peringatan deadline").getByRole("button", { name: "Lihat di Beranda" }); assert.equal(await lihat.count(), 0, tag("tanpa tombol Lihat di tab tujuan")); await shot("deadline");
    await go("rak"); await lihat.click(); await wait(); assert.equal(await p.locator('#nav [data-tab="home"][aria-current="page"]').count() > 0, true, tag("tombol Lihat membuka Beranda")); assert.equal(await note("Peringatan deadline").count(), 0, tag("peringatan tertutup setelah dilihat"));
    /* library Excel gagal dimuat (halaman baru supaya belum ada di memori) */
    await ctx.close(); ({ ctx, p, errs, state } = await open(false)); state.xlsx = false; await p.waitForSelector('[data-act="demo"], #lg-user'); if (await p.locator('[data-act="demo"]').count()) await p.click('[data-act="demo"]'); await p.waitForSelector("#lg-user"); await login("Admin Demo");
    /* berkas adjustment tidak butuh library; berkas riwayat masih butuh */
    await go("adj"); await p.waitForSelector("[data-dl], [data-grp]"); if (!(await p.locator("[data-dl]").count())) await p.locator("[data-grp] > button").first().click(); await unduh(() => p.locator('[data-dl="st"]').click(), /adjust_stock_.*\.xlsx/);
    await logout(); await login("Supervisor Demo"); await go("hist"); await p.getByRole("button", { name: /Unduh riwayat pekerjaan/ }).click(); await expect("Excel belum siap", "er", /koneksi internet/);
    assert.deepEqual(errs, [], tag("tanpa error halaman")); await ctx.close();

    /* ---- penyimpanan bersama (host tiruan) ---- */
    ({ ctx, p, errs } = await open(true)); await p.waitForSelector("#lg-user"); await wait(400); await login("wirja"); await wait(300);
    await go("rak"); await p.evaluate(() => (window.__fail = "net")); await p.locator('#ls [data-rack="A1-01-A"]').click(); await wait(300); await p.click('[data-act="allok"]'); await expect("Hasil SO belum terkirim", "wa", /dicoba lagi/); await shot("sinkron-gagal");
    await p.evaluate(() => (window.__fail = "")); await expect("Hasil SO terkirim", "ok");
    await ctx.setOffline(true); await expect("Sedang offline", "wa", /dikirim otomatis/);
    await go("rak"); await p.locator('#ls [data-rack="A1-02-A"]').click(); await wait(300); await p.click('[data-act="allok"]'); await expect("Rak A1-02-A tersimpan", "ok", /dikirim saat online/);
    await go("data"); await lipatan(p); await btn("Kirim ulang data"); await expect("Sedang offline", "wa", /saat online/);
    await ctx.setOffline(false); await expect("Kembali online", "ok");
    await wait(600); await btn("Kirim ulang data"); await expect("Semua data terkirim", "ok");
    await p.evaluate(() => (window.__fail = "net")); await btn("Kirim ulang data"); await expect("Sebagian data belum terkirim", "wa", /Dicoba lagi/);
    await p.evaluate(() => (window.__fail = "deny")); await btn("Kirim ulang data"); await expect("Pengiriman ditolak", "er", /Editor/);
    await p.evaluate(() => (window.__fail = ""));
    await btn("Muat ulang master"); await expect("Belum tersambung ke Supabase", "wa");
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("QuotaExceededError"); }; }); await go("rak"); await p.locator('[aria-label="Status SO"]').getByRole("button", { name: "Semua" }).click(); await p.locator('#ls [data-rack="A1-01-A"]').click(); await wait(300); await p.click('[data-act="allok"]'); await expect("Penyimpanan HP penuh", "er", /cadangan/); await shot("penuh");
    assert.deepEqual(errs, [], tag("tanpa error halaman (host)")); await ctx.close();
  }
  await browser.close(); console.log(`Tes notifikasi LULUS (${n} notifikasi diperiksa, 2 ukuran layar)`);
})().catch((e) => { console.error(e.message); process.exit(1); });
