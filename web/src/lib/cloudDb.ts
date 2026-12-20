/* Database bersama di Supabase dengan bentuk yang sama seperti penyimpanan host (doc / collection / onSnapshot), sehingga
   store/sync.ts memakai jalur yang sama. Satu tabel so_docs(path, coll, data, updated_at): lihat supabase/sync.sql.
   Perubahan diambil berkala: daftar (path, updated_at) yang baru, lalu isi dokumen yang berubah saja. Tanpa pustaka luar. */
import { backoff } from "./net.ts";

export interface CloudCfg { base: string; key: string; open?: boolean }
export interface Session { access: string; refresh: string; exp: number; email: string; base: string }
export type CloudState = "ok" | "offline" | "error" | "login";
/* login: perlu masuk lagi · denied: akun tidak berhak · setup: tabel belum dibuat · net: jaringan/server */
export class CloudError extends Error { constructor(public kind: "login" | "denied" | "setup" | "net", msg: string) { super(msg); } }
export interface CloudOpts {
  load(): Session | null; save(s: Session | null): void; onState(s: CloudState, err: string): void;
  every?: number; hidden?: () => boolean; online?: () => boolean;
}

const OVERLAP = 30000; /* tulisan yang selesai belakangan bisa berwaktu sedikit lebih lama: jendela ambil dibuat tumpang tindih */
const PAGE = 1000, BATCH = 40, TIMEOUT = 20000;
type Row = { id: string; coll: string; data: any; ver: string };
type Sub = { path?: string; coll?: string; order?: [string, string]; limit?: number; cb: (s: any) => void };
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const meta = { fromCache: false };

export function createCloud(cfg: CloudCfg, o: CloudOpts) {
  const docs = new Map<string, Row>(), subs: Sub[] = [], every = o.every ?? 4000;
  let cursor = 0, synced = false, running = false, busy = false, again = false, fails = 0, timer: ReturnType<typeof setTimeout> | 0 = 0, refreshing: Promise<Session> | null = null;

  async function http(url: string, init: RequestInit): Promise<Response> {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), TIMEOUT);
    try { return await fetch(url, { ...init, signal: ac.signal, cache: "no-store" }); }
    catch { throw new CloudError("net", "Tidak bisa menghubungi server"); }
    finally { clearTimeout(t); }
  }
  async function auth(grant: string, body: object): Promise<Session> {
    const r = await http(`${cfg.base}/auth/v1/token?grant_type=${grant}`, { method: "POST", headers: { apikey: cfg.key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (r.status === 400 || r.status === 401 || r.status === 403) throw new CloudError("login", grant === "password" ? "Email atau password salah" : "Sesi berakhir, masuk lagi");
    if (!r.ok) throw new CloudError("net", r.status === 429 ? "Terlalu banyak percobaan, tunggu sebentar" : "Server menjawab HTTP " + r.status);
    const x = await r.json();
    return { access: x.access_token, refresh: x.refresh_token, exp: Date.now() + (+x.expires_in || 3600) * 1000, email: x.user?.email || "", base: cfg.base };
  }
  /* mode terbuka: tanpa akun tim. Sesi tiruan tanpa token; hanya header apikey yang dikirim (kebijakan RLS untuk peran anon) */
  const OPEN: Session = { access: "", refresh: "open", exp: 8.64e15, email: "", base: cfg.base };
  const session = () => { if (cfg.open) return OPEN; const s = o.load(); return s && s.base === cfg.base && s.refresh ? s : null; };
  function renew(): Promise<Session> {
    return (refreshing = refreshing || (async () => {
      const s = session(); if (!s) throw new CloudError("login", "Belum masuk");
      try { const n = await auth("refresh_token", { refresh_token: s.refresh }); n.email = n.email || s.email; o.save(n); return n; }
      catch (e: any) {
        if (e.kind !== "login") throw e;
        const other = session(); if (other && other.refresh !== s.refresh) return other; /* tab lain sudah memperbarui sesi */
        o.save(null); throw e;
      }
    })().finally(() => { refreshing = null; }));
  }
  async function rest(query: string, init: RequestInit = {}, token?: string): Promise<any> {
    let s: Session | null = null;
    if (!token) { s = session(); if (!s) throw new CloudError("login", "Belum masuk"); if (s.exp - Date.now() < 60000) s = await renew(); }
    const call = (t: string) => http(`${cfg.base}/rest/v1/${query}`, { ...init, headers: { apikey: cfg.key, ...(t ? { Authorization: "Bearer " + t } : {}), Accept: "application/json", "Content-Type": "application/json", ...(init.headers as Record<string, string>) } });
    let r = await call(token || s!.access);
    if (r.status === 401 && !token && !cfg.open) r = await call((await renew()).access);
    if (r.status === 404) throw new CloudError("setup", "Tabel belum dibuat (jalankan supabase/sync.sql)");
    if (r.status === 401 || r.status === 403) throw new CloudError("denied", cfg.open ? "Akses ditolak: kebijakan anon belum dipasang (jalankan supabase/sync.sql)" : "Akses ditolak: akun belum terdaftar di so_members");
    if (!r.ok) throw new CloudError("net", "Server menjawab HTTP " + r.status);
    if (r.status === 204) return null;
    const t = await r.text(); return t ? JSON.parse(t) : null; /* 201 return=minimal: isi kosong = berhasil */
  }

  function emitTo(s: Sub) {
    if (s.path) { const d = docs.get(s.path); s.cb({ exists: !!d, id: s.path.split("/")[1], data: () => (d ? copy(d.data) : undefined), metadata: meta }); return; }
    let list = [...docs.values()].filter((d) => d.coll === s.coll);
    if (s.order) { const [f, dir] = s.order, k = dir === "desc" ? -1 : 1; list.sort((a, b) => k * String(a.data?.[f] ?? "").localeCompare(String(b.data?.[f] ?? ""))); }
    if (s.limit) list = list.slice(0, s.limit);
    s.cb({ docs: list.map((d) => ({ id: d.id, data: () => copy(d.data) })), metadata: meta });
  }
  /* satu penerima yang gagal tidak boleh menghentikan sinkronisasi */
  const safe = (s: Sub) => { try { emitTo(s); } catch (e) { console.error(e); } };
  function store(path: string, data: unknown, ver: string) {
    const old = docs.get(path); if (old && Date.parse(ver) < Date.parse(old.ver)) return false;
    const [coll, id] = path.split("/"); docs.set(path, { id, coll, data, ver }); return true;
  }
  const notify = (paths: Set<string>) => { const colls = new Set([...paths].map((p) => p.split("/")[0])); subs.forEach((s) => { if (s.path ? paths.has(s.path) : colls.has(s.coll!)) safe(s); }); };

  async function pull() {
    const need: string[] = []; let from = cursor ? new Date(cursor - OVERLAP).toISOString() : "", top = cursor;
    for (;;) {
      const head: { path: string; updated_at: string }[] = await rest(`so_docs?select=path,updated_at&order=updated_at.asc,path.asc&limit=${PAGE}${from ? `&updated_at=gte.${encodeURIComponent(from)}` : ""}`);
      head.forEach((h) => { if (docs.get(h.path)?.ver !== h.updated_at && !need.includes(h.path)) need.push(h.path); top = Math.max(top, Date.parse(h.updated_at)); });
      const last = head[head.length - 1]?.updated_at; if (head.length < PAGE || last === from) break; from = last!;
    }
    const changed = new Set<string>();
    for (let i = 0; i < need.length; i += BATCH) {
      const list = need.slice(i, i + BATCH).map((p) => `"${p}"`).join(",");
      const rows: { path: string; data: unknown; updated_at: string }[] = await rest(`so_docs?select=path,data,updated_at&path=in.(${encodeURIComponent(list)})`);
      rows.forEach((r) => { if (store(r.path, r.data, r.updated_at)) changed.add(r.path); });
    }
    cursor = top;
    if (!synced) { synced = true; subs.forEach(safe); } else if (changed.size) notify(changed);
  }
  const schedule = (ms: number) => { if (timer) clearTimeout(timer); timer = setTimeout(tick, ms); };
  async function tick() {
    timer = 0; if (!running) return; if (busy) { again = true; return; }
    if (o.hidden?.()) { schedule(every); return; }
    busy = true;
    try { await pull(); fails = 0; o.onState("ok", ""); }
    catch (e: any) {
      if (e.kind === "login") { running = false; busy = false; o.onState("login", e.message); return; }
      fails++; o.onState(e.kind === "net" || !e.kind ? "offline" : "error", e.message || "Gagal memuat");
    }
    busy = false; if (!running) return;
    if (again) { again = false; schedule(0); } else schedule(fails ? Math.max(every, backoff(fails, every / 2, 60000)) : every);
  }

  function subscribe(s: Sub) { subs.push(s); if (synced) Promise.resolve().then(() => safe(s)); return () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); }; }
  async function write(path: string, data: unknown) {
    if (o.online && !o.online()) throw new CloudError("net", "Sedang offline");
    const rows = await rest(`so_docs?on_conflict=path&select=updated_at`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify([{ path, data }]) });
    const ver = rows?.[0]?.updated_at; if (ver && store(path, copy(data), ver) && synced) notify(new Set([path]));
  }
  const doc = (path: string) => ({
    async get() {
      const rows = await rest(`so_docs?select=path,data,updated_at&path=eq.${encodeURIComponent(path)}`), r = rows?.[0];
      return { exists: !!r, data: () => (r ? copy(r.data) : undefined), metadata: meta };
    },
    set: (data: unknown) => write(path, data),
    onSnapshot: (cb: (s: any) => void, _err?: (e: unknown) => void) => subscribe({ path, cb }),
  });
  const query = (coll: string, q: { order?: [string, string]; limit?: number } = {}) => ({
    orderBy: (f: string, dir = "asc") => query(coll, { ...q, order: [f, dir] }),
    limit: (n: number) => query(coll, { ...q, limit: n }),
    onSnapshot: (cb: (s: any) => void, _err?: (e: unknown) => void) => subscribe({ coll, ...q, cb }),
    add: (data: unknown) => write(`${coll}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, data),
  });

  /* tarik semua perubahan terbaru sekarang juga (mis. sebelum Reset SO, agar Excel dan pengosongan mencakup kiriman HP lain yang belum sampai) */
  async function catchUp() { while (busy) await new Promise((r) => setTimeout(r, 100)); busy = true; try { await pull(); } finally { busy = false; } }
  return {
    db: { doc, collection: (name: string) => query(name), catchUp },
    session,
    /* panggilan REST bebas (mis. tulis master item) memakai sesi masuk yang sama, termasuk pembaruan token */
    request: (query: string, init: RequestInit = {}) => rest(query, init),
    async signIn(email: string, password: string) {
      const s = await auth("password", { email, password }); s.email = s.email || email;
      /* akun yang belum didaftarkan tidak error saat membaca (hanya kosong), jadi diperiksa di sini */
      const me = await rest("so_members?select=email", {}, s.access);
      if (!Array.isArray(me) || !me.length) throw new CloudError("denied", "Akun ini belum didaftarkan di tabel so_members");
      o.save(s);
    },
    /* mulai (atau segera periksa ulang bila sudah berjalan) */
    poke() { running = true; fails = 0; if (busy) { again = true; return; } schedule(0); },
    stop() { running = false; if (timer) clearTimeout(timer); timer = 0; },
  };
}
