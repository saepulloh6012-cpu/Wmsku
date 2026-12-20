/* Data bersama (Supabase) dari ujung ke ujung: HP Admin, PIC, dan Manager yang terpisah. Butuh build:offline + Playwright.
   Bawaan: server tiruan di memori. Dengan PGREST_URL + JWT_SECRET: permintaan data diteruskan ke PostgREST + PostgreSQL asli
   yang sudah menjalankan supabase/sync.sql (anggota: tim@contoh.com). */
const XDIR = process.env.XLSX_DIR || "/tmp/sj/node_modules/xlsx", XLIB = require("node:fs").readFileSync(XDIR + "/dist/xlsx.full.min.js", "utf8"), XL = require(XDIR);
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs"), assert = require("node:assert/strict"), { resolve } = require("node:path"), crypto = require("node:crypto");
const web = resolve(__dirname, ".."), HTML = readFileSync(resolve(web, "dist-offline/index.html"), "utf8");
const REAL = process.env.PGREST_URL || "", SECRET = process.env.JWT_SECRET || "rahasia-tiruan-untuk-tes-minimal-32-karakter";
const SB = "https://proj.supabase.co", PASS = "sandi-tim-123";
const CFG = { url: SB, anonKey: "kunci-anon-tiruan", table: "items_master", sync: true };

/* ---- server tiruan ---- */
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const jwt = (c) => { const h = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(c)}`; return `${h}.${crypto.createHmac("sha256", SECRET).update(h).digest("base64url")}`; };
const claims = (t) => { try { return JSON.parse(Buffer.from(String(t).split(".")[1], "base64url")); } catch { return null; } };
const USERS = new Set(["tim@contoh.com", "luar@contoh.com"]), MEMBERS = new Set(["tim@contoh.com"]), refresh = new Map(), docs = new Map();
let OPENDB = true, expiresIn = 3600, refreshed = 0, stamp = Date.now();
function auth(grant, body) {
  let email = "";
  if (grant === "password") { if (!USERS.has(body.email) || body.password !== PASS) return [400, { error: "invalid_grant" }]; email = body.email; }
  else { email = refresh.get(body.refresh_token); if (!email) return [400, { error: "invalid_grant" }]; refresh.delete(body.refresh_token); refreshed++; }
  const r = crypto.randomBytes(12).toString("hex"); refresh.set(r, email);
  return [200, { access_token: jwt({ role: "authenticated", email, sub: email, exp: Math.floor(Date.now() / 1000) + expiresIn }), refresh_token: r, expires_in: expiresIn, user: { email } }];
}
function fakeRest(method, url, token, body) {
  if (!token && !OPENDB) return [401, {}];
  const c = token ? claims(token) : { email: "anon", exp: 9e9 }; if (!c || c.exp * 1000 < Date.now()) return [401, {}];
  const member = !token || MEMBERS.has(c.email), q = url.searchParams;
  if (url.pathname.endsWith("/so_members")) return [200, member ? [{ email: c.email }] : []];
  if (url.pathname.endsWith("/rpc/so_usage")) return member ? [200, { db_bytes: 12e6, docs_bytes: 1e6, docs_rows: docs.size, by_coll: {}, coll_bytes: {} }] : [403, {}];
  if (method === "POST") { if (!member) return [403, {}]; return [201, JSON.parse(body).map(({ path, data }) => { stamp = Math.max(Date.now(), stamp + 1); const updated_at = new Date(stamp).toISOString().replace("Z", "+00:00"); docs.set(path, { path, data, updated_at }); return { updated_at }; })]; }
  if (!member) return [200, []];
  let l = [...docs.values()].sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.path.localeCompare(b.path));
  const eq = q.get("path"), gte = q.get("updated_at");
  if (eq?.startsWith("eq.")) l = l.filter((d) => d.path === eq.slice(3));
  if (eq?.startsWith("in.")) { const set = new Set([...eq.matchAll(/"([^"]+)"/g)].map((m) => m[1])); l = l.filter((d) => set.has(d.path)); }
  if (gte) l = l.filter((d) => Date.parse(d.updated_at) >= Date.parse(gte.slice(4)));
  const cols = q.get("select").split(",");
  return [200, l.slice(0, +(q.get("limit") || 1000)).map((d) => Object.fromEntries(cols.map((k) => [k, d[k]])))];
}
async function supabase(route, dev) {
  const r = route.request(), url = new URL(r.url()), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (dev.off) return route.abort("internetdisconnected");
  if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  const send = (status, x) => route.fulfill({ status, headers: cors, contentType: "application/json", body: typeof x === "string" ? x : JSON.stringify(x) });
  if (url.pathname === "/auth/v1/token") return send(...auth(url.searchParams.get("grant_type"), r.postDataJSON()));
  if (url.pathname === "/rest/v1/items_master") return send(200, []);
  const h = r.headers(), token = (h.authorization || "").replace(/^Bearer /, "");
  assert.equal(h.apikey, CFG.anonKey, "apikey ikut terkirim");
  if (!REAL) return send(...fakeRest(r.method(), url, token, r.postData()));
  const res = await fetch(REAL + url.pathname.replace("/rest/v1", "") + url.search, { method: r.method(), headers: Object.fromEntries(["authorization", "content-type", "prefer", "accept"].filter((k) => h[k]).map((k) => [k, h[k]])), body: r.postData() || undefined });
  const text = await res.text(); if (!res.ok && res.status !== 401) console.log("PostgREST", res.status, r.method(), url.search.slice(0, 120), text.slice(0, 200));
  return send(res.status, text);
}
/* isi database yang terlihat oleh anggota */
async function serverDocs() {
  if (!REAL) return [...docs.values()];
  const r = await fetch(`${REAL}/so_docs?select=path,data`, { headers: { authorization: "Bearer " + jwt({ role: "authenticated", email: "tim@contoh.com", exp: Math.floor(Date.now() / 1000) + 300 }) } });
  return r.json();
}
const until = async (f, label, ms = 20000) => { const end = Date.now() + ms; for (;;) { let v; try { v = await f(); } catch { v = false; } if (v) return v; if (Date.now() > end) throw new Error("tidak terjadi: " + label); await new Promise((r) => setTimeout(r, 250)); } };

const person = (id, name, role) => ({ id, name, role, active: true, pin: "", uid: "" });
const item = (s, n, q) => ({ s, n, q });
const SEED = { conf: { areas: [{ code: "G", master: 0, pic: "p_e", active: true, moves: [] }], people: [person("admin", "Admin", "admin"), { ...person("spv", "Manager", "supervisor"), dc: true }, { ...person("p_e", "Encup", "pic"), dc: true }], racks: {}, sched: [] },
  rackUpd: { G: 5 }, log: [], names: {}, racks: Object.fromEntries(["G-08", "G-09", "G-10"].map((c) => [c, { area: "G", status: "Active", items: [item("111", "KRAN", 10)] }])) };

(async () => {
  mkdirSync(resolve(web, ".test-build"), { recursive: true });
  const browser = await chromium.launch(), errs = [], devices = [];
  async function device(name, { seed, w = 390, cfg = CFG } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, hasTouch: w < 800, timezoneId: "Asia/Jakarta" }), p = await ctx.newPage(), dev = { name, ctx, p, off: false };
    p.setDefaultTimeout(8000); p.on("pageerror", (e) => errs.push(`${name}: ${e.message}`));
    await ctx.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => (window.__clip = t) } }));
    if (seed) await ctx.addInitScript((s) => { if (!localStorage.getItem("so_rak_v3")) localStorage.setItem("so_rak_v3", JSON.stringify(s)); }, seed);
    await ctx.route("**/*", (r) => { const u = r.request().url(); if (u.startsWith(SB)) return supabase(r, dev); if (u.includes("xlsx")) return r.fulfill({ contentType: "text/javascript", body: XLIB }); if (u === "https://app.test/") return r.fulfill({ contentType: "text/html", body: HTML }); if (u === "https://app.test/supabase-config.json") return r.fulfill({ contentType: "application/json", body: JSON.stringify(cfg) }); return r.abort(); });
    await p.goto("https://app.test/"); devices.push(dev); return dev;
  }
  const connect = async (p, email = "tim@contoh.com", pass = PASS) => { await p.fill("#cl-email", email); await p.fill("#cl-pass", pass); await p.click("#cl-go"); };
  const login = async (p, who) => { await until(async () => (await p.locator("#lg-user option", { hasText: who }).count()) > 0, `pilihan ${who} muncul`); await p.selectOption("#lg-user", { label: who }); await p.click("#lg-go"); await p.waitForSelector("#nav"); };
  const tab = async (P, t) => { const nav = P.locator(`#nav [data-tab="${t}"]:visible`); if (await nav.count()) await nav.first().click(); else { await P.locator('header [data-act="menu"]').click(); await P.locator(`#drawer [data-tab="${t}"]`).click(); } };
  const so = async (p, code) => { await tab(p, "rak"); await p.locator('[aria-label="Status SO"] button:has-text("Semua")').click(); await p.locator(`[data-rack="${code}"]`).click(); await p.waitForSelector("#shc"); await p.waitForTimeout(300); await p.click('[data-act="allok"]'); await p.waitForTimeout(200); };
  const total = async (p) => (await p.locator("#kpi-sum tbody tr").last().innerText()).replace(/\s+/g, " ");
  const logged = async () => (await serverDocs()).filter((d) => d.path.startsWith("so_log/")).flatMap((d) => d.data.entries.map((e) => e.rack)).sort();

  /* tanpa "sync": true aplikasi seperti sebelumnya */
  const lokal = await device("lokal", { cfg: { ...CFG, sync: undefined } }); await lokal.p.waitForTimeout(500);
  assert.equal(await lokal.p.locator("#cloud-login").count(), 0); assert.match(await lokal.p.locator("body").innerText(), /Mode lokal/); await lokal.ctx.close();

  /* Admin menyambungkan: sandi salah dan akun luar ditolak */
  const admin = await device("admin", { seed: SEED, w: 320 }), A = admin.p; await A.waitForSelector("#cloud-login");
  assert.equal(await A.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, "tidak bergulir ke samping");
  await A.screenshot({ path: resolve(web, ".test-build/cloud-sambung.png") });
  assert.equal(await A.locator("#lg-user").count(), 0, "belum tersambung: menu Masuk lokal tidak ada"); assert.equal(await A.locator("#lg-go").count(), 0); assert.match(await A.locator("body").innerText(), /Sambungkan perangkat dulu/);
  await connect(A, "tim@contoh.com", "salah"); await until(async () => /salah/.test(await A.locator("#cl-err").innerText()), "pesan sandi salah");
  await connect(A, "luar@contoh.com"); await until(async () => /belum didaftarkan/.test(await A.locator("#cl-err").innerText()), "akun bukan anggota ditolak");
  assert.equal(await A.evaluate(() => localStorage.getItem("so_sync_v1")), null, "akun luar tidak disimpan");
  await connect(A); await A.waitForSelector("#cloud-login", { state: "detached" });
  /* database kosong tidak boleh terisi diam-diam, termasuk dari HP kosong yang masuk sebagai Admin */
  const polos = await device("polos", { w: 1280 }), K = polos.p; await connect(K); await login(K, "Admin"); await K.waitForSelector('#dlgc');
  assert.match(await K.locator("#dlgc").innerText(), /Data bersama masih kosong[\s\S]*13 pengguna: Admin, Supervisor[\s\S]*masih bawaan/);
  await K.screenshot({ path: resolve(web, ".test-build/cloud-kosong.png") });
  await K.click('[data-dlg="no"]'); await K.waitForTimeout(1500); const adaCfg = async () => (await serverDocs()).some((d) => d.path === "so_cfg/main"); assert.equal(await adaCfg(), false, "Batal: pengaturan tidak terkirim");
  /* mengubah pengaturan saat database masih kosong juga minta persetujuan */
  await tab(K, "data"); const cadangan = { v: 3, racks: {}, rackUpd: {}, names: {}, log: [], conf: SEED.conf };
  await K.setInputFiles("#rs", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(cadangan)) });
  await K.click('[data-dlg="yes"]'); await K.locator("#dlgc", { hasText: "Pulihkan juga pengaturan" }).waitFor(); await K.click('[data-dlg="yes"]');
  await K.locator("#dlgc", { hasText: "Data bersama masih kosong" }).waitFor();
  assert.match(await K.locator("#dlgc").innerText(), /3 pengguna: Admin, Manager, Encup/, "yang ditanyakan pengaturan dari cadangan"); assert.doesNotMatch(await K.locator("#dlgc").innerText(), /masih bawaan/); await K.click('[data-dlg="no"]');
  await until(async () => /Perubahan tidak disimpan/.test(await K.locator("#toasts").innerText()), "perubahan dibatalkan"); assert.equal(await adaCfg(), false, "Batal: pengaturan tetap kosong");
  await polos.ctx.close();
  await login(A, "Admin"); await A.locator("#dlgc", { hasText: "3 pengguna: Admin, Manager, Encup" }).waitFor(); assert.doesNotMatch(await A.locator("#dlgc").innerText(), /masih bawaan/);
  assert.ok(!(await serverDocs()).some((d) => d.path === "so_cfg/main"), "menunggu persetujuan"); await A.click('[data-dlg="yes"]');
  await until(async () => { const p = (await serverDocs()).map((d) => d.path); return p.includes("so_cfg/main") && p.includes("so_racks/G_0"); }, "pengaturan dan data rak terkirim dari Admin");

  /* HP Manager dan PIC baru (belum punya data apa pun) */
  const mgr = await device("manager"), M = mgr.p; await connect(M); await login(M, "Manager"); await tab(M, "dash");
  await M.waitForSelector('#live[data-state="ok"]'); await until(async () => /0\/3/.test(await total(M)), "manager menerima data rak");
  const pic = await device("pic"), P = pic.p; await connect(P); await login(P, "Encup");
  await until(async () => /G/.test(await P.locator("body").innerText()), "area PIC tampil");
  let t0 = Date.now(); await so(P, "G-08");
  await until(async () => /1\/3 33\.3% 33\.3%/.test(await total(M)), "Dashboard manager berubah tanpa muat ulang"); const jeda = Date.now() - t0;
  assert.ok(jeda < 12000, `terlalu lambat: ${jeda} ms`); assert.equal(await M.locator("#kpi-local").count(), 0);
  await M.screenshot({ path: resolve(web, ".test-build/cloud-manager.png") });

  /* PIC tanpa internet: tetap bisa SO, terkirim begitu online */
  pic.off = true; await pic.ctx.setOffline(true); await so(P, "G-09"); await P.waitForTimeout(1500);
  assert.deepEqual(await logged(), ["G-08"]); assert.match(await P.locator("#ab").innerText(), /Offline · 1 hasil menunggu/);
  pic.off = false; await pic.ctx.setOffline(false);
  await until(async () => (await logged()).length === 2, "antrean PIC terkirim", 30000); await until(async () => /2\/3/.test(await total(M)), "manager menerima hasil yang tertunda");
  assert.deepEqual(await logged(), ["G-08", "G-09"], "tidak ada kiriman ganda");

  /* Manager kehilangan sambungan: diberi tahu, laporan menandai data belum terbaru */
  mgr.off = true; await M.waitForSelector('#live[data-state="offline"]', { timeout: 20000 }); assert.match(await M.locator("#live").innerText(), /belum diperbarui[\s\S]*terakhir diterima pukul/i);
  await M.click('[data-act="report-copy"]'); assert.match(await M.evaluate(() => window.__clip), /Data bersama belum terbaru/);
  await so(P, "G-10"); mgr.off = false; await M.waitForSelector('#live[data-state="ok"]', { timeout: 70000 }); await until(async () => /3\/3 100% 100%/.test(await total(M)), "manager menyusul");
  await M.click('[data-act="report-copy"]'); const teks = await M.evaluate(() => window.__clip); assert.match(teks, /Rak dicek: 3 dari 3/); assert.doesNotMatch(teks, /perangkat ini|belum terbaru/);

  /* Simpan SO hari ini ikut tersinkron: Manager melihat kelompok simpanan PIC */
  await tab(P, "home"); await P.click('[data-act="save-day"]'); await P.click('[data-dlg="yes"]');
  await tab(M, "adj"); await until(async () => /Encup[\s\S]*Disimpan [\s\S]*3 rak · Stock/.test(await M.locator("[data-pic-group]").first().innerText().catch(() => "")), "simpanan PIC sampai ke Manager"); await tab(M, "dash");

  /* DC: dikirim sebagai so_dc/{id}, Manager melihat hasilnya tanpa muat ulang, dan DC ulang menggantikan yang lama di semua HP */
  await tab(P, "dc"); await P.click('[data-act="dc-start"]'); await P.locator('[data-pick="111"]').click(); await P.waitForSelector("#dc-edit");
  await P.click('[data-dc-pick="G-08"]'); await P.click('[data-dc-pick="G-09"]'); await P.fill('input[aria-label="Jumlah di G-08"]', "10"); await P.fill('input[aria-label="Jumlah di G-09"]', "7");
  await P.click('[data-act="dc-save"]'); await P.click('[data-dlg="yes"]');
  const dcDocs = async () => (await serverDocs()).filter((d) => d.path.startsWith("so_dc/"));
  await until(async () => (await dcDocs()).length === 1, "DC terkirim ke data bersama");
  const d1 = (await dcDocs())[0]; assert.match(d1.path, /^so_dc\/[A-Za-z0-9_.-]{1,160}$/, "path sesuai batasan tabel"); assert.equal(d1.data.qad, 30, "QAD = usulan total WMS item 111 (3 rak x 10)"); assert.equal(d1.data.lines.length, 2);
  await tab(M, "dc"); await until(async () => /KRAN/.test(await M.locator("#dc-list").innerText()), "Manager melihat hasil DC tanpa muat ulang");
  await P.click('[data-act="dc-start"]'); await P.locator('[data-pick="111"]').click(); await P.waitForSelector("[data-dlg=yes]"); await P.click('[data-dlg="yes"]'); await P.waitForSelector("#dc-edit");
  await P.click('[data-dc-pick="G-08"]'); await P.fill('input[aria-label="Jumlah di G-08"]', "10"); await P.fill("#dc-qad", "10"); await P.click('[data-act="dc-save"]'); await P.click('[data-dlg="yes"]');
  await until(async () => { const l = await dcDocs(); return l.length === 2 && l.filter((d) => d.data.sup).length === 1; }, "DC ulang menggantikan yang lama di data bersama");
  await M.click('button:has-text("Rekap bulanan")'); await until(async () => (await M.locator('[data-dc="r-ok"]').innerText()) === "1", "rekap Manager menyusul ke DC ulang"); assert.equal(await M.locator('[data-dc="r-n"]').innerText(), "1", "rekap memakai DC terbaru saja"); assert.equal(await M.locator('[data-dc="r-sel"]').innerText(), "0");

  /* Rekonsiliasi SPM: Admin mengimpor QAD + WMS, tersimpan sebagai so_recon/{tanggal}; Manager melihat hasilnya tanpa muat ulang */
  { const S = JSON.parse(require("node:fs").readFileSync(resolve(__dirname, "recon-sample.json"), "utf8")), w = XL.utils.book_new();
    XL.utils.book_append_sheet(w, XL.utils.aoa_to_sheet(S.qad), "Import - QAD"); XL.utils.book_append_sheet(w, XL.utils.aoa_to_sheet(S.wms), "Import-WMS");
    const f = { name: "pelajari.xlsx", mimeType: "application/octet-stream", buffer: XL.write(w, { type: "buffer", bookType: "xlsx" }) };
    await tab(A, "rec"); await A.setInputFiles("#rc-qad", f); await A.setInputFiles("#rc-wms", f); await A.waitForSelector("[data-rc-preview]"); await A.click('[data-act="rc-save"]'); await A.click('[data-dlg="yes"]');
    const rcDocs = async () => (await serverDocs()).filter((d) => d.path.startsWith("so_recon/"));
    await until(async () => (await rcDocs()).length === 1, "rekonsiliasi terkirim ke data bersama");
    const rd = (await rcDocs())[0]; assert.match(rd.path, /^so_recon\/2026-12-18$/, "satu dokumen per tanggal, path sesuai batasan tabel"); assert.equal(rd.data.rows.length, 31);
    await tab(M, "rec"); await until(async () => (await M.locator('[data-rc="kpi"]').count()) > 0 && (await M.locator('[data-rc="kpi"]').innerText()).trim() === "80,6%", "Manager melihat hasil tanpa muat ulang");
    assert.equal(await M.locator("#rc-import").count(), 0, "Manager tanpa kartu import"); }
  /* dibuka ulang: tetap tersambung. Sesi habis diperbarui sendiri; sesi dicabut = diminta masuk lagi */
  /* "Ingat di perangkat ini" (bawaan aktif): sesi hilang → masuk lagi otomatis tanpa mengetik; sandi yang sudah diganti → hapus ingatan dan minta masuk manual */
  await M.evaluate(() => localStorage.removeItem("so_sync_v1")); await M.reload(); await M.waitForSelector("#nav"); await until(async () => (await M.evaluate(() => localStorage.getItem("so_sync_v1"))) !== null, "masuk ulang otomatis");
  assert.equal(await M.locator("#cloud-login").count(), 0, "tanpa form login");
  await M.evaluate(() => { localStorage.removeItem("so_sync_v1"); localStorage.setItem("so_sync_cred_v1", btoa(JSON.stringify({ e: "tim@contoh.com", p: "sandi-lama" })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")); });
  await M.reload(); await M.waitForSelector("#cloud-login"); assert.equal(await M.evaluate(() => localStorage.getItem("so_sync_cred_v1")), null, "sandi salah: ingatan dihapus");
  expiresIn = 61; await connect(M);
  await until(async () => await M.evaluate(() => !!localStorage.getItem("so_sync_cred_v1")), "dicentang bawaan: akun diingat");
  await until(() => refreshed > 0, "token diperbarui otomatis");
  await M.reload(); await M.waitForSelector("#nav"); await tab(M, "dash"); await until(async () => /3\/3/.test(await total(M)), "tetap tersambung setelah dibuka ulang"); assert.equal(await M.locator("#cloud-login").count(), 0);
  await M.evaluate(() => localStorage.removeItem("so_sync_cred_v1")); refresh.clear(); await M.waitForSelector("#cloud-login", { timeout: 30000 }); assert.match(await M.locator("#ab").innerText(), /Belum tersambung/);
  expiresIn = 3600; await connect(M); await M.waitForSelector("#cloud-login", { state: "detached" }); await M.waitForSelector('#live[data-state="ok"]');

  /* putuskan perangkat */
  await P.getByRole("button", { name: "Ganti" }).first().click().catch(async () => { await P.locator('[data-act="menu"]').click(); await P.getByRole("button", { name: /Ganti/ }).first().click(); });
  await P.click('[data-act="cloud-out"]'); await P.waitForSelector("#cloud-login"); assert.equal(await P.evaluate(() => localStorage.getItem("so_sync_v1")), null);

  /* pindah dari perangkat lama: Batal saat masuk, pulihkan cadangan di HP baru, lalu bagikan pengaturan dari cadangan */
  if (!REAL) {
    docs.clear();
    const baru = await device("pindah", { w: 1280 }), N = baru.p; await connect(N); await login(N, "Admin"); await N.waitForSelector("#dlgc"); await N.click('[data-dlg="no"]'); await tab(N, "data");
    const lama = { v: 3, racks: SEED.racks, rackUpd: SEED.rackUpd, names: {}, conf: SEED.conf, log: [{ id: "lama-1", t: new Date().toISOString(), a: "ok", rack: "G-08", area: "G", pic: "p_e", name: "Encup", type: "stock", rows: [{ sku: "111", name: "KRAN", sys: 10, act: 8, x: 0 }] }] };
    await N.setInputFiles("#rs", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(lama)) });
    await N.click('[data-dlg="yes"]'); await N.locator("#dlgc", { hasText: "Pulihkan juga pengaturan" }).waitFor(); await N.click('[data-dlg="yes"]');
    await N.locator("#dlgc", { hasText: "3 pengguna: Admin, Manager, Encup" }).waitFor(); await N.click('[data-dlg="yes"]');
    await until(async () => { const l = await serverDocs(), c = l.find((d) => d.path === "so_cfg/main"); return c && c.data.people.length === 3 && l.some((d) => d.path === "so_racks/G_0") && (await logged()).includes("G-08"); }, "cadangan terkirim ke data bersama");
    await baru.ctx.close();
  }

  /* Reset SO (Admin): backup Excel diunduh, hasil di database dikosongkan, dan Manager ikut melihat 0 tanpa muat ulang; pengaturan tetap */
  if (!REAL) {
    await until(async () => (await logged()).length >= 1, "ada hasil di database"); await until(async () => !/0\/3/.test(await total(M)), "manager melihat hasil sebelum reset");
    await A.setViewportSize({ width: 1280, height: 844 }); await tab(A, "data"); await A.click('[data-act="reset-so"]'); await A.locator('[data-dlg="yes"]').click(); await A.fill("#dlgi", "RESET"); await A.locator('[data-dlg="yes"]').click();
    /* perangkat sentuh: Excel dan cadangan masing-masing menampilkan dialog "File siap" (tautan unduh yang diketuk pengguna); tutup keduanya */
    for (let i = 0; i < 2; i++) { if (await A.locator('#dlgc [data-dlg="file"]').waitFor({ timeout: 4000 }).then(() => true, () => false)) await A.click('#dlgc [data-dlg="yes"]'); }
    await until(async () => (await logged()).length === 0, "hasil SO di database dikosongkan");
    await until(async () => /0\/3/.test(await total(M)), "Manager melihat 0 setelah reset", 30000);
    const cfg = (await serverDocs()).find((d) => d.path === "so_cfg/main").data; assert.ok(cfg.resetAt > 0, "resetAt tersimpan di pengaturan bersama"); assert.equal(cfg.people.length, 3, "pengguna tidak berubah");
    assert.ok((await serverDocs()).some((d) => d.path === "so_racks/G_0"), "data rak tidak dihapus");
  }

  /* aturan akses database (hanya dengan PostgreSQL asli) */
  if (REAL) {
    const token = (email) => "Bearer " + jwt({ role: "authenticated", email, exp: Math.floor(Date.now() / 1000) + 300 });
    const call = async (path, init = {}) => { const r = await fetch(REAL + path, init); return [r.status, await r.text()]; };
    const body = JSON.stringify([{ path: "so_log/uji_1", data: { entries: [] } }]), post = (a) => ({ method: "POST", headers: { "content-type": "application/json", ...(a ? { authorization: a } : {}) }, body });
    assert.equal((await call("/so_docs?select=path"))[0], 401, "anon tidak bisa membaca"); assert.equal((await call("/so_docs", post()))[0], 401, "anon tidak bisa menulis"); assert.equal((await call("/so_members?select=email"))[0], 401);
    assert.deepEqual(await call("/so_docs?select=path", { headers: { authorization: token("luar@contoh.com") } }), [200, "[]"], "bukan anggota: kosong"); assert.equal((await call("/so_docs", post(token("luar@contoh.com"))))[0], 403, "bukan anggota tidak bisa menulis");
    assert.equal((await call("/so_docs?path=eq.so_cfg/main", { method: "DELETE", headers: { authorization: token("tim@contoh.com") } }))[0], 403, "tidak ada izin hapus");
    assert.equal((await call("/so_members", { ...post(token("luar@contoh.com")), body: '{"email":"luar@contoh.com"}' }))[0], 403, "tidak bisa mendaftarkan diri");
    assert.equal((await call("/so_docs", { ...post(token("tim@contoh.com")), body: '[{"path":"lain/x","data":{}}]' }))[0], 400, "path di luar aplikasi ditolak");
    console.log("  aturan akses PostgreSQL: lulus");
  }
  /* masuk otomatis dari konfigurasi: tanpa form akun tim, dan tetap tersambung walau sesi/penyimpanan browser dibersihkan */
  { const d = await device("hp-auto", { seed: SEED, cfg: { ...CFG, auto: { e: "tim@contoh.com", p: PASS } } }), H = d.p;
    await until(async () => (await H.locator("#lg-user option", { hasText: "Encup" }).count()) > 0, "tersambung otomatis, pilihan pengguna muncul"); assert.equal(await H.locator("#cloud-login").count(), 0, "tanpa form akun tim");
    await H.evaluate(() => { localStorage.removeItem("so_sync_v1"); localStorage.removeItem("so_sync_cred_v1"); }); await H.reload();
    await until(async () => (await H.locator("#lg-user option", { hasText: "Encup" }).count()) > 0, "setelah penyimpanan dibersihkan tetap tersambung"); assert.equal(await H.locator("#cloud-login").count(), 0);
    const bad = await device("hp-auto-salah", { seed: SEED, cfg: { ...CFG, auto: { e: "tim@contoh.com", p: "salah" } } }); await bad.p.waitForSelector("#cloud-login"); console.log("  masuk otomatis: lulus"); }
  /* mode terbuka: tanpa akun tim; hanya header apikey (tanpa Authorization); data tetap tersinkron antar perangkat */
  { const seen = []; const d = await device("hp-terbuka", { seed: SEED, cfg: { ...CFG, open: true } }), H = d.p;
    await until(async () => (await H.locator("#lg-user option", { hasText: "Encup" }).count()) > 0, "mode terbuka: pilihan pengguna muncul"); assert.equal(await H.locator("#cloud-login").count(), 0, "tanpa form akun tim");
    await H.evaluate(() => { localStorage.removeItem("so_sync_v1"); localStorage.removeItem("so_sync_cred_v1"); }); await H.reload();
    await until(async () => (await H.locator("#lg-user option", { hasText: "Encup" }).count()) > 0, "mode terbuka tetap tersambung setelah penyimpanan dibersihkan"); assert.equal(await H.locator("#cloud-login").count(), 0);
    OPENDB = false; const cl = await device("hp-terbuka-ditolak", { seed: SEED, cfg: { ...CFG, open: true } }); await cl.p.waitForTimeout(1500); OPENDB = true;
    console.log("  mode terbuka: lulus"); }
  /* link masuk langsung: Admin membuat link di Pengaturan > Akses, perangkat baru yang membukanya langsung tersambung (tanpa form akun tim) */
  {
    const adm = await device("admin-link", { seed: SEED, w: 1280 }), L = adm.p; await L.waitForSelector("#cloud-login"); await connect(L); await L.waitForSelector("#cloud-login", { state: "detached" }); await login(L, "Admin");
    await L.locator('#nav [data-tab="set"]:visible').first().click(); await L.locator('[aria-label="Menu pengaturan"]').getByRole("button", { name: "Akses", exact: true }).click(); await L.waitForSelector("#login-link");
    assert.equal(await L.locator("#ll-go").isDisabled(), true, "tombol Buat link mati sebelum diisi");
    await L.fill("#ll-email", "tim@contoh.com"); await L.fill("#ll-pass", PASS); await L.click("#ll-go"); const link = await L.inputValue("#ll-out");
    assert.match(link, /^https:\/\/app\.test\/#tim=[\w-]+$/); await L.click("#ll-copy"); assert.equal(await L.evaluate(() => window.__clip), link, "link tersalin");
    for (const [nama, hash, ok] of [["benar", link.split("#")[1], true], ["sandi salah", "tim=" + Buffer.from(JSON.stringify({ e: "tim@contoh.com", p: "salah" })).toString("base64url"), false]]) {
      const d = await device("hp-" + nama, { seed: SEED }), H = d.p; await H.waitForSelector("#cloud-login"); await H.goto("https://app.test/#" + hash); await H.reload();
      if (ok) { await until(async () => (await H.locator("#lg-user option", { hasText: "Encup" }).count()) > 0, "langsung tersambung, pilihan pengguna muncul"); assert.equal(await H.locator("#cloud-login").count(), 0, "tanpa form akun tim"); }
      else { await H.waitForSelector("#cloud-login"); assert.equal(await H.evaluate(() => localStorage.getItem("so_sync_v1")), null, "sandi salah tidak disimpan"); }
      assert.equal(await H.evaluate(() => location.hash), "", "akun dihapus dari alamat"); assert.doesNotMatch(await H.evaluate(() => location.href), /tim=/, "akun tidak tertinggal di alamat");
    }
    console.log("  link masuk langsung: lulus");
  }
  assert.deepEqual(errs, []);
  await browser.close(); console.log(`Tes data bersama LULUS (${REAL ? "PostgreSQL + PostgREST asli" : "server tiruan"}; Dashboard manager berubah ${(jeda / 1000).toFixed(1)} dtk setelah PIC menyimpan)`);
})().catch((e) => { console.error(e); process.exit(1); });
