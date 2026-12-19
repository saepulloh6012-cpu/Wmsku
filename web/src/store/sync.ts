/* Sinkronisasi dengan penyimpanan bersama: host (window.claude) atau Supabase (store/cloud.ts). Struktur dokumen remote tidak boleh berubah. */
import type { Conf, Entry } from "../lib/types.ts";
import { clone, today, ymd } from "../lib/util.ts";
import { defaultConf, fixEntry, legacyEntry, normalize, validEntry } from "../domain/config.ts";
import { validDc } from "../domain/dc.ts";
import { validRecon } from "../domain/recon.ts";
import { alerts, belumSimpan, me } from "../domain/derive.ts";
import { D, R, S, emit, save } from "./state.ts";
import { ask, notify } from "./ui.ts";
import { NET, backoff } from "../lib/net.ts";
import { initCloud, refreshCloud } from "./cloud.ts";

export function notifyCheck() {
  const p = me(); if (!p || (R.db && !R.cfgRemote && !R.ready)) return;
  const l = alerts(p.role === "pic" ? p.id : ""), keys = l.map((a) => a.k), fresh = keys.filter((k) => !S.seen || !S.seen.has(k));
  if (fresh.length) {
    const baru = l.filter((a) => fresh.includes(a.k)), utama = baru.find((a) => a.lvl) || baru[0];
    notify(utama.lvl ? "er" : "wa", baru.length > 1 ? `${baru.length} peringatan deadline` : "Peringatan deadline", { detail: utama.text, key: "deadline", tab: p.role === "pic" ? ["home", "Lihat di Beranda"] : ["mon", "Lihat di Monitor"] });
    try { if ((navigator as any).userActivation?.hasBeenActive !== false) navigator.vibrate(80); } catch { /* tidak didukung */ } }
  const b = belumSimpan(), uk = `unsaved:${b.n}`;
  if (b.lama > 0 && !S.seen?.has(uk)) { notify("wa", "Ada hasil SO belum disimpan", { detail: `${b.n} rak selesai, ${b.lama} dari hari sebelumnya. File adjustment belum dibuat.`, key: "unsaved", tab: ["rak", "Buka Rak"] }); keys.push(uk); }
  S.seen = new Set([...(S.seen || []), ...keys]);
}

const clean = (e: Entry) => { const o = Object.assign({}, e); delete o.s; return o; };
export function chunks<T>(list: T[], size = 140000) { const out: T[][] = [[]]; let n = 0; list.forEach((x) => { const l = JSON.stringify(x).length * 2; if (n + l > size && out[out.length - 1].length) { out.push([]); n = 0; } out[out.length - 1].push(x); n += l; }); return out; }
let flushing = false, again = false, belum = false, fTry = 0, fTimer: ReturnType<typeof setTimeout> | 0 = 0;
/* gagal kirim (jaringan/server): coba lagi dengan jeda bertahap 1s→60s. Ditolak izin (invalid_argument) tidak diulang. Online kembali = langsung coba. */
function retryFlush() { if (fTimer) return; fTimer = setTimeout(() => { fTimer = 0; flush(); }, backoff(fTry++)); }
export function syncNow() { refreshCloud(); fTry = 0; if (fTimer) { clearTimeout(fTimer); fTimer = 0; } flush(); retryUploads(); }
/* riwayat hanya ditambah: baca dokumen yang ada, gabungkan, baru simpan */
export async function flush(): Promise<void> {
  if (!R.db || !R.cfgSeen || !NET.online) return; if (flushing) { again = true; return; } flushing = true; let failed = false;
  try {
    const key = (e: Entry) => `${ymd(e.t)}_${(e.pic || "x").replace(/[^\w]/g, "")}`;
    for (const k of [...new Set(D.log.filter((e) => !e.s).map(key))]) {
      let wait = D.log.filter((e) => !e.s && key(e) === k);
      for (let i = 0; wait.length && i < 50; i++) {
        const ref = R.db.doc(`so_log/${k}_${D.dev}_${i}`), snap = await ref.get(), list: Entry[] = snap.exists ? clone(snap.data().entries || []) : [], ids = new Set(list.map((e) => e.id));
        wait.filter((e) => ids.has(e.id)).forEach((e) => (e.s = 1)); wait = wait.filter((e) => !ids.has(e.id));
        let size = JSON.stringify(list).length, n = 0;
        while (n < wait.length) { const l = JSON.stringify(clean(wait[n])).length; if (list.length && size + l > 120000) break; list.push(clean(wait[n])); size += l; n++; }
        if (n) { await ref.set({ d: k.slice(0, 10), entries: list }); wait.splice(0, n).forEach((e) => (e.s = 1)); }
      }
      R.blocked = false; save();
    }
    /* DC: satu dokumen per DC (ditimpa bila diubah: `m` terbaru menang di penerima) */
    for (const x of (D.dc || []).filter((c) => !c.s)) { const o = Object.assign({}, x); delete o.s; await R.db.doc(`so_dc/${x.id}`).set(o); x.s = 1; save(); }
    /* Rekonsiliasi SPM: satu dokumen per tanggal (`m` terbaru menang di penerima) */
    for (const x of (D.recon || []).filter((c) => !c.s)) { const o = Object.assign({}, x); delete o.s; await R.db.doc(`so_recon/${x.id}`).set(o); x.s = 1; save(); }
    fTry = 0;
  } catch (e: any) { if (e && e.code === "invalid_argument") { tolak(); R.blocked = true; } else failed = true; }
  flushing = false; emit();
  if (failed) { if (!belum) { belum = true; notify("wa", "Hasil SO belum terkirim", { detail: "Tersimpan di HP, dicoba lagi otomatis.", key: "flush" }); } retryFlush(); }
  else if (belum && !R.blocked) { belum = false; notify("ok", "Hasil SO terkirim", { key: "flush" }); } if (again) { again = false; flush(); }
}
const tolak = () => { if (!R.blocked) notify("er", "Pengiriman ditolak", { detail: "Akun ini harus pemilik atau Editor aplikasi.", key: "flush" }); };
/* menunggu pengiriman yang sedang berjalan sampai selesai (untuk laporan "Kirim ulang data") */
export async function flushWait() { await flush(); for (let i = 0; flushing && i < 200; i++) await new Promise((r) => setTimeout(r, 100)); }
export const uploadPending = (a: string) => upFail.has(a);
const upQ: Record<string, Promise<void>> = {}, upFail = new Map<string, number>(), upT: Record<string, ReturnType<typeof setTimeout>> = {};
function retryUploads() { [...upFail.keys()].forEach((a) => { clearTimeout(upT[a]); delete upT[a]; uploadArea(a); }); }
export function uploadArea(a: string): Promise<void> {
  if (!R.db || !/^[A-Z0-9]{1,8}$/.test(a)) return Promise.resolve();
  const run = async () => {
    if (!NET.online) { upFail.set(a, upFail.get(a) || 0); return; } /* menunggu online; syncNow() mengulang */
    try {
      const upd = D.rackUpd[a] || 1, list = Object.entries(D.racks).filter(([, r]) => r.area === a); D.rackUpd[a] = upd;
      const parts = chunks(list); for (let i = 0; i < parts.length; i++) await R.db.doc(`so_racks/${a}_${i}`).set({ area: a, i, n: parts.length, upd, racks: Object.fromEntries(parts[i]) });
      if (upFail.get(a)) notify("ok", `Data rak area ${a} terkirim`, { key: "up-" + a });
      upFail.delete(a);
    } catch (e: any) {
      if (e && e.code === "invalid_argument") { tolak(); R.blocked = true; }
      else { const n = (upFail.get(a) || 0) + 1; upFail.set(a, n); if (n === 1) notify("wa", `Data rak area ${a} belum terkirim`, { detail: "Dicoba lagi otomatis.", key: "up-" + a }); if (n <= 6 && !upT[a]) upT[a] = setTimeout(() => { delete upT[a]; uploadArea(a); }, backoff(n)); }
    }
  };
  return (upQ[a] = (upQ[a] || Promise.resolve()).then(run));
}
let racksFirst = true;
export function onRacks(snap: any) {
  const by: Record<string, any[]> = {}; snap.docs.forEach((d: any) => { const x = d.data(); if (x && x.racks && /^[A-Z0-9]{1,8}$/.test(x.area)) (by[x.area] = by[x.area] || []).push(x); });
  let changed = false;
  Object.entries(by).forEach(([a, docs]) => {
    const upd = Math.max(...docs.map((d) => +d.upd || 0)), set = docs.filter((d) => +d.upd === upd);
    if (set.length < (+set[0].n || 1) || upd <= (D.rackUpd[a] || 0)) return;
    Object.keys(D.racks).forEach((c) => { if (D.racks[c].area === a) delete D.racks[c]; });
    set.forEach((d) => Object.entries<any>(d.racks).forEach(([c, r]) => { if (r && Array.isArray(r.items)) D.racks[c] = clone(Object.assign({}, r, { area: a })); }));
    D.rackUpd[a] = upd; changed = true;
  });
  if (racksFirst && !snap.metadata.fromCache) {
    racksFirst = false;
    [...new Set(Object.values(D.racks).map((r) => r.area))].forEach((a) => { const remote = Math.max(0, ...(by[a] || []).map((d) => +d.upd || 0)); if (!remote || (D.rackUpd[a] || 0) > remote) uploadArea(a); });
  }
  if (changed) { save(); emit(); }
}
/* Database bersama yang masih kosong hanya diisi setelah Admin setuju: pengaturan pertama inilah yang menggantikan pengaturan di
   semua perangkat lain, jadi HP yang masih kosong tidak boleh mengisinya diam-diam. c = pengaturan yang akan dibagikan. */
export async function askSeed(c: Conf): Promise<boolean> {
  const bawaan = JSON.stringify(normalize(clone(c))) === JSON.stringify(normalize(defaultConf()));
  const orang = c.people.filter((p) => p.active).map((p) => p.name), isi = `${orang.length} pengguna: ${orang.slice(0, 6).join(", ")}${orang.length > 6 ? ", …" : ""}`;
  const pesan = `Data bersama masih kosong. Pengaturan ini akan dipakai SEMUA perangkat.\n\n${isi}.${bawaan ? "\n\nPengaturan di perangkat ini masih bawaan (belum pernah diubah). Kalau pengaturan yang benar ada di HP lain, pilih Batal lalu sambungkan HP itu lebih dulu." : ""}`;
  return !!(await ask(pesan, { ok: "Bagikan", danger: bawaan }));
}
let seeding = false;
async function seedShared() {
  if (seeding) return; seeding = true;
  try {
    if (!(await askSeed(D.conf))) { notify("in", "Pengaturan belum dibagikan", { detail: "Untuk ditanya lagi, keluar lalu masuk sebagai Admin.", key: "seed" }); return; }
    /* selama dialog terbuka perangkat lain bisa lebih dulu mengisi: jangan ditimpa */
    const ref = R.db.doc("so_cfg/main");
    if (!(await ref.get()).exists) { await ref.set(clone(D.conf)); notify("ok", "Pengaturan dibagikan", { key: "seed" }); }
    R.cfgRemote = true;
  } catch { notify("wa", "Pengaturan belum terkirim", { detail: "Keluar lalu masuk lagi sebagai Admin untuk mencoba ulang.", key: "seed" }); }
  finally { seeding = false; }
}
let akunSig = "";
export async function writeAccount() {
  if (R.db && R.sync.on && R.cfgSeen && !R.cfgRemote && me()?.role === "admin") await seedShared();
  if (!R.db || !R.uid || !R.cfgSeen) return; const who = me()?.id || "", sig = R.uid + "|" + who + "|" + today(); if (sig === akunSig) return; akunSig = sig;
  try { await R.db.doc("so_akun/" + R.uid).set({ who, t: new Date().toISOString() }); } catch { /* abaikan */ }
}
export async function connect() {
  const c = (window as any).claude;
  if (!c || !c.use) {
    R.connected = R.ready = true; emit(); notifyCheck();
    /* tanpa host: database bersama Supabase bila diaktifkan. Akses diatur login tim + PIN, jadi Admin tetap bisa dipilih (editor). */
    await initCloud((db) => { R.db = db; R.editor = true; R.ready = false; listen(db); }); return;
  }
  const get = (n: string): Promise<any> => Promise.resolve().then(() => c.use(n)).catch(() => null);
  get("downloads").then((x) => (R.dl = x));
  const [db, user] = await Promise.all([get("db"), get("user")]);
  if (user) { R.user = user; try { [R.uid, R.owner, R.editor] = await Promise.all([user.id(), user.isOwner(), user.canEdit()]); R.uid = R.uid || ""; } catch { /* abaikan */ } }
  R.db = db; R.connected = true;
  if (!db) { R.ready = true; emit(); notifyCheck(); return; }
  listen(db);
}
function listen(db: any) {
  const ready = () => { if (!R.ready) { R.ready = true; setTimeout(notifyCheck, 1500); } };
  setTimeout(() => { if (!R.ready) { ready(); emit(); } }, 10000);
  const fail = () => { ready(); emit(); };
  db.doc("so_cfg/main").onSnapshot((s: any) => {
    if (s.exists) {
      D.conf = normalize(clone(s.data())); R.cfgRemote = true;
      /* Reset SO dari perangkat lain: buang salinan hasil lama di HP ini (kalau tidak, hasil lama yang belum terkirim bisa terkirim lagi) */
      const dari = D.conf.resetAt || 0; if (dari && D.log.some((e) => Date.parse(e.t) < dari)) D.log = D.log.filter((e) => Date.parse(e.t) >= dari);
      save();
    }
    if (!s.metadata.fromCache) { const first = !R.cfgSeen; R.cfgSeen = true; ready(); if (first) { flush(); writeAccount(); } }
    emit(); notifyCheck();
  }, fail);
  db.collection("so_log").orderBy("d", "desc").limit(1000).onSnapshot((s: any) => { const o: Record<string, Entry[]> = {}; s.docs.forEach((d: any) => (o[d.id] = (d.data().entries || []).filter(validEntry).map(fixEntry))); R.log = o; emit(); if (R.ready) notifyCheck(); }, fail);
  db.collection("so_dc").onSnapshot((s: any) => { R.dc = s.docs.map((d: any) => d.data()).filter(validDc); emit(); }, () => {});
  db.collection("so_recon").onSnapshot((s: any) => { R.recon = s.docs.map((d: any) => d.data()).filter(validRecon); emit(); }, () => {});
  db.collection("so_done").onSnapshot((s: any) => { R.legacy = s.docs.map((d: any) => fixEntry(legacyEntry(d.id, d.data()))).filter(validEntry); emit(); }, () => {});
  db.collection("so_racks").onSnapshot(onRacks, () => {});
  db.collection("so_hist").orderBy("t", "desc").limit(500).onSnapshot((s: any) => { R.hist = s.docs.map((d: any) => d.data()); emit(); }, () => {});
  if (R.editor && R.user) db.collection("so_akun").onSnapshot((s: any) => { const o: typeof R.akun = {}; s.docs.forEach((d: any) => (o[d.id] = d.data())); R.akun = o; emit(); }, () => {});
  emit();
}
