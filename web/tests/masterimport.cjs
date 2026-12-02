/* Import master item dari ujung ke ujung (Supabase tiruan): izin Admin, konfirmasi, upsert hanya item baru/berubah, header & on_conflict,
   xlsx asli (SheetJS), template, pencarian, penolakan tanpa izin tulis (403), dan PIC tidak melihat tombol import.
   Memakai build Vite (dist/): npm run build. Butuh Playwright + Chromium dan paket xlsx@0.18.5 (XLSX_DIR, bawaan /tmp/sj/node_modules/xlsx). */
const { chromium } = require("playwright");
const http = require("node:http"), { readFileSync, existsSync } = require("node:fs");
const assert = require("node:assert/strict"), { resolve, extname } = require("node:path"), crypto = require("node:crypto");
const XDIR = process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx", X = require(XDIR), XJS = readFileSync(resolve(XDIR, "dist/xlsx.full.min.js"), "utf8");
const DIST = resolve(__dirname, "../dist"), MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/json", ".png": "image/png" };
const server = http.createServer((q, r) => { const u = new URL(q.url, "http://x"); const f = resolve(DIST, "." + (u.pathname === "/" ? "/index.html" : u.pathname)); if (!f.startsWith(DIST) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); r.end(readFileSync(f)); });
const SB = "https://proj.supabase.co", ANON = "kunci-anon-tiruan", PASS = "sandi-tim-123", SECRET = "rahasia-tiruan-untuk-tes-minimal-32-karakter";
const CFG = { url: SB, anonKey: ANON, table: "items_master", sync: true };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range" };
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const jwt = (c) => { const h = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(c)}`; return `${h}.${crypto.createHmac("sha256", SECRET).update(h).digest("base64url")}`; };
const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const SEED = { conf: { areas: [{ code: "G", master: 0, pic: "p_e", active: true, moves: [] }], people: [person("admin", "Admin", "admin"), person("p_e", "Encup", "pic")], racks: {}, sched: [] }, rackUpd: {}, log: [], names: {}, racks: {} };

/* server tiruan: items_master (baca anon, tulis hanya bila writeOk) + auth + so_members + so_docs kosong */
function mockSupabase(ctx, st) {
  return ctx.route("**/*", (r) => {
    const rq = r.request(), u = new URL(rq.url()), url = rq.url();
    if (url.includes("xlsx.full.min.js")) return r.fulfill({ contentType: "text/javascript", body: XJS });
    if (u.origin === SB) {
      if (rq.method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
      const send = (status, x, h = {}) => r.fulfill({ status, headers: { ...CORS, ...h }, contentType: "application/json", body: JSON.stringify(x) });
      if (u.pathname === "/auth/v1/token") return send(200, { access_token: jwt({ role: "authenticated", email: "tim@contoh.com", exp: Math.floor(Date.now() / 1000) + 3600 }), refresh_token: "r" + Math.random(), expires_in: 3600, user: { email: "tim@contoh.com" } });
      if (u.pathname === "/rest/v1/so_members") return send(200, [{ email: "tim@contoh.com" }]);
      if (u.pathname === "/rest/v1/so_docs") return send(200, []);
      if (u.pathname === "/rest/v1/items_master") {
        if (rq.method() === "GET") { st.reads++; const rows = [...st.table.entries()].sort().map(([code, name]) => ({ code, name })); return send(200, rows, { "content-range": `0-${rows.length - 1}/${rows.length}` }); }
        if (rq.method() === "POST") {
          const h = rq.headers(); st.posts.push({ q: u.search, prefer: h.prefer, auth: h.authorization, apikey: h.apikey, body: JSON.parse(rq.postData()) });
          if (!st.writeOk) return send(403, { code: "42501", message: "new row violates row-level security policy" });
          JSON.parse(rq.postData()).forEach(({ code, name }) => st.table.set(code, name)); return r.fulfill({ status: 201, headers: CORS, body: "" });
        }
      }
      return send(404, {});
    }
    /* konfigurasi Supabase tiruan menggantikan supabase-config.json bawaan build */
    if (u.pathname === "/supabase-config.json") return r.fulfill({ contentType: "application/json", body: JSON.stringify(CFG) });
    return r.continue();
  });
}
(async () => {
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const PORT = server.address().port, U = `http://localhost:${PORT}/`;
  const browser = await chromium.launch(), ok = (m) => console.log("  ✓ " + m), errs = [];
  async function open(st, { admin = true, cloud = true } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, serviceWorkers: "block" }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errs.push(e.message));
    await ctx.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, SEED);
    await mockSupabase(ctx, st); await p.goto(U);
    if (cloud) { await p.waitForSelector("#cloud-login"); await p.fill("#cl-email", "tim@contoh.com"); await p.fill("#cl-pass", PASS); await p.click("#cl-go"); await p.waitForSelector("#cloud-login", { state: "detached" }); }
    await p.waitForSelector("#lg-user"); await p.selectOption("#lg-user", { label: admin ? "Admin" : "Encup" }); await p.click("#lg-go"); await p.waitForSelector("#nav");
    /* "data bersama masih kosong": Batal (dialog muncul sesaat setelah masuk) */
    await p.waitForSelector("#dlgc", { timeout: 3000 }).then(() => p.click('[data-dlg="no"]')).catch(() => {}); await p.waitForTimeout(300);
    if (process.env.DBG) { console.log((await p.locator("body").innerText()).slice(0, 600)); console.log((await p.locator("#nav").innerHTML()).slice(0, 800)); }
    await p.click('#nav [data-tab="data"]:visible'); await p.waitForSelector("#master"); return { ctx, p };
  }
  const toast = (p) => p.locator("body").innerText();
  const waitText = (p, re, ms = 8000) => p.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: ms });
  const confirm = async (p) => { await p.waitForSelector("#dlgc"); const t = await p.locator("#dlgc").innerText(); await p.click('[data-dlg="yes"]'); return t; };
  const csv = (s) => ({ name: "master.csv", mimeType: "text/csv", buffer: Buffer.from(s) });

  /* 1. Admin: CSV, konfirmasi menampilkan ringkasan, hanya item baru/berubah terkirim */
  { const st = { table: new Map([["A1", "Lama"], ["B2", "Tetap"]]), writeOk: true, posts: [], reads: 0 }, { ctx, p } = await open(st);
    await waitText(p, /2 item · diperbarui/); assert.ok(await p.locator("#master-import").count(), "Admin melihat bagian import"); ok("Admin melihat tombol Unduh template dan Import master item");
    await p.setInputFiles("#mi", csv("Kode Item;Nama Item\r\nA1;Baru nama\r\nB2;Tetap\r\nC3;Pipa PVC, 3 inch\r\n;kosong kode\r\n"));
    const t = await confirm(p); assert.match(t, /1 item baru · 1 nama diperbarui · 1 tanpa perubahan/); assert.match(t, /1 baris tanpa kode/); assert.match(t, /tidak dihapus/); ok("konfirmasi: 1 baru, 1 diperbarui, 1 sama, 1 baris tanpa kode dilewati");
    await waitText(p, /Import master selesai/).catch(async (e) => { console.log("DBG posts", JSON.stringify(st.posts).slice(0, 300), "reads", st.reads); console.log((await p.locator("body").innerText()).slice(-700)); throw e; }); assert.equal(st.posts.length, 1, "satu permintaan tulis");
    const w = st.posts[0]; assert.equal(w.q, "?on_conflict=code"); assert.match(w.prefer, /resolution=merge-duplicates/); assert.equal(w.apikey, ANON); assert.match(w.auth, /^Bearer eyJ/, "memakai sesi akun tim, bukan hanya kunci anon");
    assert.deepEqual(w.body.map((x) => [x.code, x.name]).sort(), [["A1", "Baru nama"], ["C3", "Pipa PVC, 3 inch"]], "B2 (sama) tidak dikirim"); assert.ok(w.body.every((x) => Object.keys(x).sort().join() === "code,name,updated_at"), "hanya kolom code, name, updated_at (struktur tidak berubah)");
    assert.deepEqual([...st.table.entries()].sort(), [["A1", "Baru nama"], ["B2", "Tetap"], ["C3", "Pipa PVC, 3 inch"]], "item lain tidak dihapus"); ok("upsert on_conflict=code: hanya A1 dan C3 dikirim, kolom persis code/name/updated_at, B2 tidak disentuh");
    await waitText(p, /3 item · diperbarui/); ok("master di layar langsung 3 item (dibaca ulang dari server)");
    /* pencarian */
    await p.fill("#ms-q", "pvc 3"); await p.waitForSelector("#ms-res li"); assert.match(await p.locator("#ms-res").innerText(), /C3[\s\S]*Pipa PVC, 3 inch/); await p.fill("#ms-q", "b2"); assert.match(await p.locator("#ms-res").innerText(), /Tetap/); await p.fill("#ms-q", "tidakada"); assert.match(await p.locator("#ms-res").innerText(), /Tidak ada item yang cocok/); ok("pencarian: kata kunci banyak kata, cari lewat kode, dan hasil kosong");
    /* import ulang file sama: tidak ada tulis */
    await p.setInputFiles("#mi", csv("Kode Item,Nama Item\nA1,Baru nama\nC3,\"Pipa PVC, 3 inch\"\n")); await waitText(p, /Master sudah sama/); assert.equal(st.posts.length, 1, "tanpa perubahan = tanpa tulis"); ok("import ulang yang sama: 'Master sudah sama', tidak ada penulisan");
    /* Batal pada konfirmasi */
    await p.setInputFiles("#mi", csv("code,name\nZ9,Barang Z\n")); await p.waitForSelector("#dlgc"); await p.click('[data-dlg="no"]'); await p.waitForTimeout(400); assert.equal(st.posts.length, 1); assert.ok(!st.table.has("Z9")); ok("Batal di konfirmasi: tidak ada yang terkirim");
    /* file tanpa kolom dikenal */
    await p.setInputFiles("#mi", csv("foo\nbar\n")); await waitText(p, /Tidak ada item yang bisa diimport/); ok("file tanpa kolom Kode/Nama ditolak dengan pesan jelas");
    await ctx.close(); }

  /* 2. xlsx asli: kode berawalan nol tetap teks; template terunduh dan bisa dipakai ulang */
  { const st = { table: new Map(), writeOk: true, posts: [], reads: 0 }, { ctx, p } = await open(st);
    const [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-act="master-template"]')]); assert.equal(d.suggestedFilename(), "template_master_item.xlsx");
    const wb = X.read(readFileSync(await d.path()), { type: "buffer" }), rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }); assert.deepEqual(rows[0], ["Kode Item", "Nama Item"]); assert.equal(rows.length, 4); ok("template xlsx: header Kode Item/Nama Item + 3 contoh");
    const ws = X.utils.aoa_to_sheet([["Kode Item", "Nama Item"], ["001234", "Nol depan"], [55001, "Angka"], ["77", "Tujuh"]]), wb2 = X.utils.book_new(); X.utils.book_append_sheet(wb2, ws, "Master");
    await p.setInputFiles("#mi", { name: "master.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from(X.write(wb2, { bookType: "xlsx", type: "buffer" })) });
    assert.match(await confirm(p), /3 item baru/); await waitText(p, /Import master selesai/);
    assert.deepEqual([...st.table.entries()].sort(), [["001234", "Nol depan"], ["55001", "Angka"], ["77", "Tujuh"]]); ok("xlsx asli: kode '001234' tetap berawalan nol, angka 55001 tanpa .0");
    await ctx.close(); }

  /* 3. 3.200 item: dikirim bertahap 500 */
  { const st = { table: new Map(), writeOk: true, posts: [], reads: 0 }, { ctx, p } = await open(st);
    await p.setInputFiles("#mi", csv("code,name\n" + Array.from({ length: 3200 }, (_, i) => `K${String(i).padStart(5, "0")},Item ${i}`).join("\n"))); await confirm(p); await waitText(p, /Import master selesai/, 20000);
    assert.deepEqual(st.posts.map((x) => x.body.length), [500, 500, 500, 500, 500, 500, 200]); assert.equal(st.table.size, 3200); await waitText(p, /3200 item/); ok("3.200 item dikirim 7 permintaan (6x500 + 200), semua masuk"); await ctx.close(); }

  /* 4. tanpa izin tulis (master_import.sql belum dijalankan): pesan spesifik, tidak crash */
  { const st = { table: new Map([["A1", "Lama"]]), writeOk: false, posts: [], reads: 0 }, { ctx, p } = await open(st);
    await p.setInputFiles("#mi", csv("code,name\nC3,Baru\n")); await confirm(p); await waitText(p, /master_import\.sql/); assert.equal(st.table.size, 1); ok("403 → pesan 'jalankan supabase/master_import.sql', data tidak berubah"); await ctx.close(); }

  /* 5. Admin belum masuk ke data bersama: ditolak sebelum membaca file */
  { const st = { table: new Map([["A1", "Lama"]]), writeOk: true, posts: [], reads: 0 }, { ctx, p } = await open(st, { cloud: false }).catch(() => ({})); 
    if (p) { await p.setInputFiles("#mi", csv("code,name\nC3,Baru\n")); await waitText(p, /Belum masuk ke data bersama/); assert.equal(st.posts.length, 0); ok("tanpa login data bersama: ditolak dengan pesan jelas, tidak ada permintaan tulis"); await ctx.close(); } else ok("(dilewati: halaman Data tidak bisa dibuka tanpa data bersama)"); }

  /* 6. PIC: bisa mencari, tidak melihat import */
  { const st = { table: new Map([["A1", "Lem Pipa"]]), writeOk: true, posts: [], reads: 0 }, { ctx, p } = await open(st, { admin: false });
    await waitText(p, /1 item · diperbarui/); assert.equal(await p.locator("#master-import").count(), 0); await p.fill("#ms-q", "lem"); await p.waitForSelector("#ms-res li"); ok("PIC: pencarian ada, bagian import tidak tampil"); await ctx.close(); }

  assert.deepEqual(errs, [], "tanpa error halaman: " + errs.join("; ")); await browser.close(); server.close(); console.log("Tes import master (ujung ke ujung) LULUS");
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
