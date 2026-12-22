/* Turunan data, jadwal, status, notifikasi, hak akses. Padanan 1:1 aplikasi asli. */
import type { Alert, Area, Conf, DoneMap, Entry, Eval, Period, Person, Rack, Sched } from "../lib/types.ts";
import { addDays, atTime, dateVal, dayStart, dur, fdt, fdy, nat, r6, ymd } from "../lib/util.ts";
import { D, R, S, onDirty } from "../store/state.ts";
import { KPI_DEFAULT, type KpiT } from "./kpi.ts";

/* Cache turunan. Prinsip: cache TIDAK PERNAH dipakai bila sumber datanya berubah.
   - entries(): kunci = identitas R.log / R.legacy / D.log + panjang D.log (riwayat hanya ditambah atau diganti utuh).
   - doneIn(): hasil per (awal, akhir) dan hanya berlaku untuk satu hasil entries() yang sama.
   - allRacks(): dibuang setiap emit() (isi D.racks / konfigurasi diubah di tempat).
   Sebelumnya semuanya dihitung ulang di setiap emit() (juga untuk klik UI biasa). Lihat docs/PERFORMANCE.md. */
let CE: Entry[] | null = null, CK: unknown[] = [], CD = new Map<string, DoneMap>();
let CR: Record<string, Rack> | null = null;
onDirty(() => { CR = null; });
const TS = new WeakMap<Entry, number>();
const ts = (e: Entry) => { let t = TS.get(e); if (t === undefined) { t = Date.parse(e.t); TS.set(e, t); } return t; };
const stale = () => !CE || CK[0] !== R.log || CK[1] !== R.legacy || CK[2] !== D.log || CK[3] !== D.log.length || CK[4] !== D.conf?.resetAt;
export function entries(): Entry[] {
  if (!stale()) return CE!; const m = new Map<string, Entry>();
  [R.legacy, ...Object.values(R.log), D.log].forEach((l) => l.forEach((e) => m.set(e.id, e)));
  const from = D.conf?.resetAt || 0; /* Reset SO: hasil sebelum waktu reset tidak dihitung lagi */
  CK = [R.log, R.legacy, D.log, D.log.length, D.conf?.resetAt]; CD = new Map();
  return (CE = [...m.values()].filter((e) => !from || ts(e) >= from).sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)));
}
/* rak selesai di rentang waktu; entri "batal" membatalkan hasil sejak awal siklusnya. Hasilnya read-only (di-cache). */
export function doneIn(start: number, end: number): DoneMap {
  const list = entries(), key = start + "|" + end, hit = CD.get(key); if (hit) return hit;
  const m = reduceDone(list, start, end);
  CD.set(key, m); return m;
}
function reduceDone(list: Entry[], start: number, end: number): DoneMap {
  const m: DoneMap = {};
  for (const e of list) {
    const t = ts(e);
    if (e.a === "ok") { if (t >= start && t < end) m[e.rack] = { e, first: m[e.rack] ? m[e.rack].first : t }; }
    else if (e.a === "batal" && m[e.rack] && ts(m[e.rack].e) >= (+(e.from as number) || 0)) delete m[e.rack];
  }
  return m;
}
/* Posisi pada akhir suatu hari, dalam siklus utama yang memuat hari itu. Catatan sesudah hari tersebut (SO ulang / pembatalan)
   diabaikan, jadi angka tanggal lampau tidak berubah oleh pekerjaan hari berikutnya. Untuk hari ini hasilnya sama dengan curDone(). */
export function asOf(day: number): { per: Period; done: DoneMap } {
  const d0 = dayStart(day), per = period(primary(), d0.getTime() + 432e5), end = Math.min(per.end, addDays(d0, 1).getTime());
  const list = entries(), key = "asof|" + per.start + "|" + end; let done = CD.get(key);
  if (!done) CD.set(key, (done = reduceDone(list.filter((e) => ts(e) < end), per.start, end)));
  return { per, done };
}
export const conf = (): Conf => D.conf;
/* target KPI yang berlaku (pengaturan Admin, atau bawaan 98/95) */
export const kpiT = (): KpiT => D.conf?.kpi || KPI_DEFAULT;
export const person = (id: string) => conf().people.find((p) => p.id === id);
export const pname = (id: string) => person(id)?.name || "";
export const areaObj = (c: string) => conf().areas.find((a) => a.code === c);
export const activePics = () => conf().people.filter((p) => p.active && p.role === "pic");
export const owner = (c: string): Person | null => { const a = areaObj(c), p = a && person(a.pic); return p && p.active && p.role === "pic" ? p : null; };
export const areasOf = (pid: string) => conf().areas.filter((a) => a.active && a.pic === pid).map((a) => a.code);
export function ownerAt(a: Area, t: number) { let o = a.pic; for (let i = a.moves.length - 1; i >= 0; i--) if (a.moves[i].t > t) o = a.moves[i].from; return o; }
export function allRacks(): Record<string, Rack> {
  if (CR) return CR; const o: Record<string, Rack> = {};
  Object.entries(D.racks).forEach(([c, r]) => (o[c] = { area: r.area, status: r.status || "", items: r.items || [] }));
  Object.entries(conf().racks).forEach(([c, v]) => { if (o[c]) o[c].area = v.area || o[c].area; else if (v.add) o[c] = { area: v.area, status: "Manual", items: [] }; if (v.off && o[c]) delete o[c]; });
  const on = new Set(conf().areas.filter((a) => a.active).map((a) => a.code));
  Object.keys(o).forEach((c) => { if (!on.has(o[c].area)) delete o[c]; });
  return (CR = o);
}
export function rackCount() { const m: Record<string, number> = {}; Object.values(allRacks()).forEach((r) => (m[r.area] = (m[r.area] || 0) + 1)); return m; }

export function period(s: Sched, now = Date.now()): Period {
  const d0 = dayStart(now); let start: Date, end: Date | null, due: number;
  if (s.freq === "harian") { start = d0; end = addDays(d0, 1); due = atTime(d0, s.time); }
  else if (s.freq === "mingguan") { start = addDays(d0, -((d0.getDay() - s.weekStart + 7) % 7)); end = addDays(start, 7); due = atTime(addDays(start, (s.weekday - s.weekStart + 7) % 7), s.time); }
  else if (s.freq === "bulanan") { const y = d0.getFullYear(), m = d0.getMonth(); start = new Date(y, m, 1); end = new Date(y, m + 1, 1); due = atTime(new Date(y, m, Math.min(s.monthDay, new Date(y, m + 1, 0).getDate())), s.time); }
  else { start = new Date(dateVal(s.startDate) || dayStart(s.since || D.installed).getTime()); end = null; due = atTime(new Date(dateVal(s.dueDate) || start.getTime()), s.time); }
  return { start: start.getTime(), end: end ? end.getTime() : Infinity, due, begins: s.freq === "sekali" ? start.getTime() : dateVal(s.startDate) };
}
export const primary = () => conf().sched.find((s) => s.id === conf().primary) || conf().sched[0];
/* back=0 siklus berjalan, back=1 siklus sebelumnya */
export function cycle(back = 0) { const s = primary(); let p = period(s); if (back && s.freq !== "sekali") p = period(s, p.start - 1); return p; }
export const scopeOf = (s: Sched) => activePics().filter((p) => !s.who.length || s.who.includes(p.id));
export const targetOf = (s: Sched, n: number) => (!n ? 0 : Math.min(n, s.target.mode === "rak" ? s.target.val : Math.ceil((n * Math.min(100, s.target.val)) / 100)));
export const dq = (e: Entry) => r6(e.rows.reduce((s, x) => s + Math.abs((+x.act || 0) - (+x.sys || 0)), 0));
export const hasDif = (e: Entry) => dq(e) > 0 || e.rows.some((x) => x.x);
/* kode rak per area, dibangun sekali per hasil allRacks(): evalPeriod dipanggil ratusan kali per render (tiap jadwal × PIC) */
let AR: Record<string, Rack> | null = null, AM = new Map<string, string[]>();
function codesByArea() {
  const all = allRacks(); if (AR === all) return AM; AR = all; AM = new Map();
  for (const c in all) { const l = AM.get(all[c].area); if (l) l.push(c); else AM.set(all[c].area, [c]); }
  return AM;
}
export function evalPeriod(s: Sched, pid: string, per: Period, areas: string[], done: DoneMap, now: number): Eval {
  const by = codesByArea(), mineR = [...new Set(areas)].flatMap((a) => by.get(a) || []), n = mineR.length, T = targetOf(s, n);
  const got = mineR.map((c) => done[c]).filter(Boolean), A = got.length, times = got.map((g) => g.first).sort((a, b) => a - b);
  const doneAt = T && A >= T ? times[T - 1] : 0;
  const st = !n ? "none" : now < per.begins ? "soon" : A >= T ? "ok" : now > per.due ? "od" : A ? "ip" : "ns";
  return { pid, n, T, A, left: Math.max(0, T - A), other: got.filter((g) => g.e.pic && g.e.pic !== pid && !bantuan(g.e)).length, bantu: got.filter((g) => bantuan(g.e)).length, st, late: !!doneAt && doneAt > per.due, due: per.due, per, last: got.reduce((m, g) => (g.e.t > m ? g.e.t : m), ""), diff: got.filter((g) => hasDif(g.e)).length };
}
export function statusOf(s: Sched, pid: string, done?: DoneMap, now = Date.now()) { const per = period(s, now); return evalPeriod(s, pid, per, areasOf(pid), done || doneIn(per.start, per.end), now); }
/* periode sebelumnya: hanya dinilai jika jadwal sudah berlaku pada saat itu */
export function missed(s: Sched, pid: string): Eval | null {
  if (s.freq === "sekali") return null;
  const prev = period(s, period(s).start - 1), since = Math.max(s.since || D.installed, prev.begins);
  if (prev.due < since) return null;
  const areas = conf().areas.filter((a) => a.active && ownerAt(a, prev.due) === pid).map((a) => a.code);
  const r = evalPeriod(s, pid, prev, areas, doneIn(prev.start, prev.end), prev.end);
  return r.T && r.A < r.T ? r : null;
}
export function remain(r: Pick<Eval, "st" | "late" | "per" | "due">, now = Date.now()) { if (r.st === "ok") return r.late ? "Selesai lewat batas" : "Selesai tepat waktu"; if (r.st === "soon") return "Mulai " + fdy(r.per.begins); return now > r.due ? "Lewat " + dur(now - r.due) : "Sisa " + dur(r.due - now); }
export function alerts(pidOnly?: string): Alert[] {
  const out: Alert[] = [], now = Date.now();
  conf().sched.filter((s) => s.active).forEach((s) => {
    const per = period(s), done = doneIn(per.start, per.end);
    scopeOf(s).filter((p) => !pidOnly || p.id === pidOnly).forEach((p) => {
      const r = statusOf(s, p.id, done), who = pidOnly ? "" : p.name + ": ", k = `${s.id}|${p.id}|${per.due}`;
      if (r.st === "od") out.push({ k: k + "|od", lvl: "er", text: `${who}${s.name} MELEWATI deadline ${fdt(r.due)}. Kurang ${r.left} rak.` });
      else if ((r.st === "ns" || r.st === "ip") && r.due - now <= s.warn * 36e5) out.push({ k: k + "|near", lvl: "", text: `${who}${s.name} mendekati deadline (${dur(r.due - now)} lagi). Kurang ${r.left} rak.` });
      const m = missed(s, p.id); if (m) out.push({ k: k + "|prev", lvl: "er", text: `${who}${s.name} periode lalu tidak tercapai: ${m.A} dari ${m.T} rak (batas ${fdt(m.due)}).` });
    });
  });
  if (!pidOnly) { const cnt = rackCount(), free = conf().areas.filter((a) => a.active && !owner(a.code)); if (free.length) out.push({ k: "free|" + free.map((a) => a.code), lvl: "", text: `Area tanpa PIC: ${free.map((a) => a.code + (cnt[a.code] ? ` (${cnt[a.code]} rak)` : "")).join(", ")}.` }); }
  return out.sort((a, b) => Number(b.lvl === "er") - Number(a.lvl === "er"));
}
/* ringkasan satu deadline untuk Monitor dan Dashboard */
export function summary(s: Sched, now = Date.now()) {
  const per = period(s), done = doneIn(per.start, per.end);
  const rows = scopeOf(s).map((p) => ({ p, r: statusOf(s, p.id, done), m: missed(s, p.id) }));
  const T = rows.reduce((a, x) => a + x.r.T, 0), A = rows.reduce((a, x) => a + Math.min(x.r.A, x.r.T), 0), actual = rows.reduce((a, x) => a + x.r.A, 0), pc = T ? Math.floor((A * 100) / T) : 0;
  const all: Pick<Eval, "st" | "late" | "per" | "due"> = !T ? { st: "none", late: false, per, due: per.due } : { st: now < per.begins ? "soon" : A >= T ? "ok" : now > per.due ? "od" : actual ? "ip" : "ns", late: rows.some((x) => x.r.late), due: per.due, per };
  return { per, done, rows, T, A, actual, pc, all };
}

export function identity(): { p?: Person; locked?: boolean; block?: string; wait?: boolean } {
  const P = conf().people, linked = R.uid ? P.find((p) => p.uid === R.uid) : undefined;
  if (linked && !R.owner) return linked.active ? { p: linked, locked: true } : { block: "Akun ini sudah dinonaktifkan. Hubungi Admin." };
  if (conf().strict && !R.owner) { if (!R.ready) return { wait: true }; return { block: "Akun Anda belum ditautkan ke PIC. Minta Admin menautkannya di Pengaturan → Akses, lalu buka lagi." }; }
  const p = P.find((p) => p.id === D.who && p.active);
  if (!p || (p.role === "admin" && R.db && !R.editor)) return {};
  return { p };
}
export const me = () => identity().p;
export const role = () => me()?.role;
export const visibleAreas = () => (role() === "pic" ? areasOf(me()!.id) : conf().areas.filter((a) => a.active).map((a) => a.code));
/* daftar rak yang terlihat, urut natural. Pengurutan di-cache (dipanggil beberapa kali per render); pemanggil menerima salinan */
let MA: Record<string, Rack> | null = null, MK = "", ML: [string, Rack][] = [];
export function mine(area?: string) {
  const all = allRacks(), vis = visibleAreas(), key = vis.join();
  if (MA !== all || MK !== key) { MA = all; MK = key; const v = new Set(vis); ML = Object.entries(all).filter(([, r]) => v.has(r.area)).sort((a, b) => nat(a[0], b[0])); }
  return area ? ML.filter(([, r]) => r.area === area) : ML.slice();
}
/* PIC: hanya rak di areanya. Admin: semua rak (membantu PIC); hasilnya tetap dihitung ke PIC pemilik area karena KPI/progres dihitung per rak dan area, bukan per pencatat. */
export const canWork = (c: string) => { const r = allRacks()[c]; return !!r && (role() === "admin" || (role() === "pic" && areasOf(me()!.id).includes(r.area))); };
/* hasil yang dicatat Admin di rak milik area PIC lain (bukan area tanpa PIC) */
export const bantuan = (e: Entry) => person(e.pic)?.role === "admin";
/* rak di satu area (atau semua area) yang belum SO dan sudah boleh dikerjakan (datanya tidak menunggu import); dipakai tombol Mulai SO Admin */
export function siapDi(area?: string) { const done = curDone(), stale = staleAreas(); return mine(area).filter(([c, r]) => !done[c] && !stale.has(r.area)); }
export const curDone = () => { const p = cycle(); return doneIn(p.start, p.end); };
/* rak selesai pada siklus terpilih, disaring sesuai peran / filter PIC */
export function doneList(): [string, Entry][] {
  const p = cycle(S.per), v = new Set(visibleAreas()), racks = allRacks();
  return Object.entries(doneIn(p.start, p.end)).map(([c, g]): [string, Entry] => [c, g.e]).filter(([c, e]) => { const area = racks[c]?.area || e.area; if (role() === "pic") return v.has(area); return !S.hpic || owner(area)?.id === S.hpic; }).sort((a, b) => nat(a[0], b[0]));
}

/* ---- SO dicicil per hari (docs/SO_HARIAN.md) ---- */
export const saves = () => entries().filter((e) => e.a === "simpan");
/* hasil siklus terpilih, dipisah: tiap simpanan (terbaru dulu) dan yang belum disimpan */
/* Hasil lama yang dipertahankan Reset Rak (entri batal rs:1 menyimpan id-nya): tetap ikut di simpanan lamanya meski rak sudah di-reset/di-SO ulang,
   supaya file adjustment hasil sebelumnya tidak hilang. Disaring sama seperti doneList (siklus terpilih, area, filter PIC). */
function keptList(): [string, Entry][] {
  const rs = entries().filter((e) => e.a === "batal" && e.rs && e.ids?.length); if (!rs.length) return [];
  const byId = new Map<string, Entry>(); entries().forEach((e) => { if (e.a === "ok") byId.set(e.id, e); });
  const p = cycle(S.per), v = new Set(visibleAreas()), racks = allRacks(), out: [string, Entry][] = [], seen = new Set<string>();
  for (const r of rs) for (const id of r.ids!) {
    const e = byId.get(id); if (!e || seen.has(id)) continue; const t = ts(e); if (!(t >= p.start && t < p.end)) continue;
    const area = racks[e.rack]?.area || e.area; if (role() === "pic" ? !v.has(area) : S.hpic && owner(area)?.id !== S.hpic) continue;
    seen.add(id); out.push([e.rack, e]);
  }
  return out;
}
export function batches() {
  const list = doneList(), saved = new Set<string>(), kept = keptList();
  const items = saves().map((m) => { const ids = new Set(m.ids); ids.forEach((i) => saved.add(i)); const l = list.filter(([, e]) => ids.has(e.id)), k = kept.filter(([, e]) => ids.has(e.id)); return { m, list: k.length ? [...l, ...k].sort((a, b) => nat(a[0], b[0]) || (a[1].t < b[1].t ? -1 : 1)) : l }; }).filter((b) => b.list.length).reverse();
  return { list, items, fresh: list.filter(([, e]) => !saved.has(e.id)) };
}
/* Isi halaman dan file Hasil. S.batch: "" = otomatis, "all", "new", "new:<id PIC>" (belum disimpan milik satu PIC), atau id simpanan.
   PIC: otomatis yang belum disimpan, atau simpanan terakhir, supaya hasil hari sebelumnya tidak ikut di-upload dua kali.
   Admin/Supervisor: tidak ada pilihan otomatis; kelompok dipilih sendiri per PIC supaya tidak salah mengunduh hasil orang lain. */
const pemilikId = (c: string, e: Entry) => owner(allRacks()[c]?.area || e.area)?.id || "";
export function scope() {
  const b = batches(), pic = role() === "pic", auto = !pic ? "" : !b.items.length ? "all" : b.fresh.length ? "new" : b.items[0].m.id;
  const baruDi = (id: string) => b.fresh.filter(([c, e]) => pemilikId(c, e) === id);
  const ada = (k: string) => k === "all" || (k === "new" && b.fresh.length > 0) || (k.startsWith("new:") && baruDi(k.slice(4)).length > 0) || b.items.some((x) => x.m.id === k);
  const key = (!pic || b.items.length) && S.batch && ada(S.batch) ? S.batch : auto;
  const batch = b.items.find((x) => x.m.id === key), baru = key.startsWith("new:") ? key.slice(4) : null;
  const sel = batch ? batch.list : baru !== null ? baruDi(baru) : key === "new" ? b.fresh : key === "all" ? b.list : [];
  /* nama PIC untuk nama berkas */
  const who = pic ? me()!.name : batch ? pname(batch.m.pic) || batch.m.name : baru !== null ? pname(baru) || "TanpaPIC" : pname(S.hpic) || "semua";
  return { ...b, key, batch, sel, who };
}
/* Hasil per PIC (untuk Admin/Supervisor): tiap PIC punya simpanan (terbaru dulu) dan rak yang belum disimpan.
   Simpanan dikelompokkan menurut siapa yang menekan Simpan SO hari ini; rak belum disimpan menurut PIC pemilik areanya (sama dengan KPI). */
export function grupPic() {
  const b = batches(), g = new Map<string, { id: string; name: string; items: typeof b.items; fresh: typeof b.fresh }>();
  const get = (id: string, nm: string) => { let x = g.get(id); if (!x) g.set(id, (x = { id, name: pname(id) || nm || "Tanpa PIC", items: [], fresh: [] })); return x; };
  b.items.forEach((x) => get(x.m.pic, x.m.name).items.push(x));
  b.fresh.forEach(([c, e]) => get(pemilikId(c, e), "").fresh.push([c, e]));
  return [...g.values()].sort((a, c) => (a.id ? 0 : 1) - (c.id ? 0 : 1) || a.name.localeCompare(c.name, "id"));
}
/* ringkasan satu kelompok hasil: jumlah rak, tipe koreksi, total selisih (Btg), dan rak yang dibantu Admin */
export const ringkas = (l: [string, Entry][]) => ({ rak: l.length, stock: l.filter(([, e]) => e.type === "stock").length, item: l.filter(([, e]) => e.type === "item").length, selisih: l.reduce((n, [, e]) => n + dq(e), 0), bantu: l.filter(([, e]) => bantuan(e)).length });
/* rak yang sudah masuk simpanan: id hasil -> catatan simpanan */
export const savedBy = (id: string) => saves().find((m) => m.ids?.includes(id));
/* Area yang datanya belum di-import ulang sejak SO disimpan atau Reset SO (versi data rak belum naik). Rak belum SO di area ini ditahan. */
export function staleAreas(): Set<string> {
  const out = new Set<string>();
  for (const m of saves()) for (const [a, v] of Object.entries(m.upd || {})) if ((D.rackUpd[a] || 0) <= v) out.add(a);
  /* Reset SO: data rak yang diimport sebelum/saat reset dianggap lama di semua area; harus import ulang dulu */
  const ra = D.conf?.resetAt || 0;
  if (ra) for (const r of Object.values(D.racks)) if ((D.rackUpd[r.area] || 0) <= ra) out.add(r.area);
  return out;
}
/* hasil rak yang dicatat Admin sendiri dan belum disimpan (untuk tombol Simpan SO Admin) */
export function freshAdmin() {
  const id = me()?.id, saved = new Set(saves().flatMap((m) => m.ids || []));
  return Object.values(curDone()).map((g) => g.e).filter((e) => e.pic === id && !saved.has(e.id));
}
/* Poka-yoke Simpan SO: hasil rak yang sudah selesai tetapi belum disimpan (PIC: semua di areanya; Admin: yang ia kerjakan sendiri).
   lama = dari hari sebelumnya; jam = umur hasil tertua. Dipakai bilah pengingat, penjaga keluar akun, dan peringatan saat masuk. */
export function belumSimpan() {
  const r = role(); const l = r === "pic" ? progress().fresh : r === "admin" ? freshAdmin() : [];
  const day = ymd(Date.now()), tua = l.reduce((m, e) => Math.min(m, Date.parse(e.t) || Date.now()), Date.now());
  return { n: l.length, lama: l.filter((e) => ymd(e.t) !== day).length, jam: l.length ? (Date.now() - tua) / 36e5 : 0 };
}
/* ringkasan pekerjaan PIC pada siklus berjalan */
export function progress() {
  const rs = mine(), done = curDone(), stale = staleAreas(), day = ymd(Date.now());
  const selesai = rs.filter(([c]) => done[c]), belum = rs.filter(([c]) => !done[c]);
  const saved = new Set(saves().flatMap((m) => m.ids || []));
  /* sama dengan isi halaman Hasil: termasuk rak selesai yang sudah tidak ada di daftar rak */
  const area = new Set(visibleAreas()), all = allRacks();
  const fresh = Object.entries(done).filter(([c, g]) => area.has(all[c]?.area || g.e.area) && !saved.has(g.e.id)).map(([, g]) => g.e);
  return {
    total: rs.length, selesai: selesai.length, sisa: belum.length, hariIni: selesai.filter(([c]) => ymd(done[c].e.t) === day).length,
    fresh, lama: fresh.filter((e) => ymd(e.t) !== day).length,
    siap: belum.filter(([, r]) => !stale.has(r.area)).length, perluImport: [...new Set(belum.map(([, r]) => r.area).filter((a) => stale.has(a)))].sort(nat),
  };
}
