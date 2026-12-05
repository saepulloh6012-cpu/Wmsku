/* Aksi Pengaturan: pengguna, area, rak, deadline, akses, isi file */
import type { AdjKey, Freq, Role, Sched } from "../lib/types.ts";
import { fdy, dateVal, hashPin, rid } from "../lib/util.ts";
import { ADJL, HARI, ROLE, baseSched } from "../domain/config.ts";
import { activePics, allRacks, areasOf, conf, me, owner, person, pname, primary } from "../domain/derive.ts";
import { R, S, emit, repaint } from "./state.ts";
import { ask, info, notify } from "./ui.ts";
import { commit, moveArea, nm } from "./commit.ts";
import { closeSheet } from "./rack.ts";

/* isian formulir belum lengkap atau tidak sah */
const salah = (m: string) => notify("er", "Belum bisa disimpan", { detail: m, key: "form" });
export const editPic = (id: string, role?: Role) => { S.sheet = { kind: "pic", id, role }; repaint(); };
export const editArea = (code: string) => { S.sheet = { kind: "area", code }; repaint(); };
export const editRack = (code: string) => { S.sheet = { kind: "rackcfg", code }; repaint(); };
export const editDue = (id: string) => { S.sheet = { kind: "due", id }; repaint(); };

export interface PicForm { name: string; role: Role; pin: string; clear: boolean; areas: string[]; dc?: boolean }
export async function savePic(id: string, f: PicForm) {
  const name = f.name.trim(), rl = f.role, pin = f.pin.trim();
  if (!name) { salah("Nama wajib diisi"); return; }
  if (pin && !/^\d{4,8}$/.test(pin)) { salah("PIN harus 4–8 angka"); return; }
  const hash = pin ? await hashPin(pin) : "";
  const ok = await commit("PIC", (c) => {
    if (c.people.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) throw new Error("Nama sudah dipakai pengguna lain.");
    let p = c.people.find((x) => x.id === id); const log: string[] = [];
    if (!p) { p = { id: "p_" + rid(), name, role: rl, active: true, pin: "", uid: "" }; c.people.push(p); log.push(`Tambah ${name} (${ROLE[rl]})`); }
    else { if (p.name !== name) log.push(`Nama ${p.name} → ${name}`); if (p.role !== rl) log.push(`Role ${name}: ${ROLE[p.role]} → ${ROLE[rl]}`); p.name = name; p.role = rl; }
    const dc = rl !== "admin" && !!f.dc; if (!!p.dc !== dc && rl !== "admin") log.push(`Menu DC ${name}: ${dc ? "diberi akses" : "dicabut"}`); if (dc) p.dc = true; else delete p.dc;
    if (hash && hash !== p.pin) { p.pin = hash; log.push(`PIN ${name} diatur`); } else if (f.clear && p.pin) { p.pin = ""; log.push(`PIN ${name} dihapus`); }
    const q = p;
    c.areas.filter((a) => a.active).forEach((a) => { const want = q.active && rl === "pic" && f.areas.includes(a.code);
      if (want && a.pic !== q.id) { log.push(`Area ${a.code}: ${nm(c, a.pic)} → ${name}`); moveArea(a, q.id); }
      else if (!want && a.pic === q.id) { log.push(`Area ${a.code}: ${name} → tanpa PIC`); moveArea(a, ""); } });
    return log.join("; ");
  });
  if (ok) closeSheet();
}
export async function offPic(id: string) {
  const p = person(id), ar = areasOf(id); if (!p) return;
  if (me()!.id === id) { notify("er", "Tidak bisa dinonaktifkan", { detail: "Akun ini sedang dipakai.", key: "form" }); return; }
  let to = "";
  if (ar.length) { const v = await ask(`Nonaktifkan ${p.name}?\nArea ${ar.join(", ")} dipindahkan ke:`, { select: [["","Tanpa PIC (atur nanti)"], ...activePics().filter((x) => x.id !== id).map((x): [string, string] => [x.id, x.name])], ok: "Nonaktifkan", danger: true }); if (v === null) return; to = v; }
  else if (!(await ask(`Nonaktifkan ${p.name}? Riwayat kerjanya tetap tersimpan.`, { ok: "Nonaktifkan", danger: true }))) return;
  const ok = await commit("PIC", (c) => { const x = c.people.find((q) => q.id === id)!; x.active = false; const log = [`Nonaktifkan ${x.name}`];
    c.areas.filter((a) => a.pic === id).forEach((a) => { log.push(`Area ${a.code}: ${x.name} → ${to ? nm(c, to) : "tanpa PIC"}`); moveArea(a, to); });
    c.sched.forEach((s) => { if (s.who.length === 1 && s.who[0] === id) { s.active = false; log.push(`Deadline ${s.name} dinonaktifkan (hanya untuk ${x.name})`); } else s.who = s.who.filter((w) => w !== id); });
    return log.join("; "); });
  if (ok) closeSheet();
}
export async function onPic(id: string) { if (await commit("PIC", (c) => { const x = c.people.find((q) => q.id === id)!; x.active = true; return `Aktifkan kembali ${x.name}`; })) closeSheet(); }

export async function reassign(code: string, to: string) {
  const cur = owner(code)?.id || ""; if (cur === to) return;
  if (!(await ask(`Pindahkan Area ${code}\ndari ${pname(cur) || "tanpa PIC"} ke ${pname(to) || "tanpa PIC"}?\n\nHasil SO yang sudah tersimpan tetap tercatat atas nama yang mengerjakan.`))) { emit(); return; }
  await commit("Area", (c) => { const a = c.areas.find((x) => x.code === code)!, from = nm(c, a.pic); return moveArea(a, to) ? `Area ${code}: ${from} → ${nm(c, to)}` : ""; });
}
export interface AreaForm { code: string; master: string; pic: string; active: boolean }
export async function saveArea(old: string, f: AreaForm) {
  const code = old || f.code.trim().toUpperCase(), master = Math.max(0, Math.floor(+f.master || 0)), to = f.pic, active = f.active;
  if (!/^[A-Z0-9]{1,8}$/.test(code)) { salah("Kode area 1–8 huruf/angka, tanpa spasi"); return; }
  const ok = await commit("Area", (c) => { let a = c.areas.find((x) => x.code === code); const log: string[] = [];
    if (!old) { if (a) throw new Error("Kode area sudah ada."); a = { code, master, pic: "", active, moves: [] }; c.areas.push(a); log.push(`Tambah area ${code}`); }
    else { a = a!; if (a.master !== master) { log.push(`Master area ${code}: ${a.master} → ${master}`); a.master = master; } if (a.active !== active) { log.push(`Area ${code} ${active ? "diaktifkan" : "dinonaktifkan"}`); a.active = active; } }
    const from = nm(c, a.pic); if (moveArea(a, to)) log.push(`Area ${code}: ${from} → ${nm(c, to)}`);
    return log.join("; "); });
  if (ok) closeSheet();
}
export interface RackForm { code: string; area: string; on: boolean }
export async function saveRackCfg(old: string, f: RackForm) {
  const code = old || f.code.trim().toUpperCase(), { area, on } = f;
  if (!/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(code)) { salah("Kode rak hanya huruf, angka, titik, strip"); return; }
  if (!area) { salah("Pilih area"); return; }
  const ok = await commit("Rak", (c) => { const o = c.racks[code], cur = o?.area || allRacks()[code]?.area;
    if (!old) { if (o || allRacks()[code]) throw new Error("Kode rak sudah ada."); c.racks[code] = { area, off: !on, add: true }; return `Tambah rak ${code} di area ${area}`; }
    const log: string[] = []; if (cur !== area) log.push(`Rak ${code}: area ${cur || "-"} → ${area}`); if (!!o?.off !== !on) log.push(`Rak ${code} ${on ? "diaktifkan" : "dinonaktifkan"}`);
    if (log.length) c.racks[code] = { area, off: !on, add: !!o?.add }; return log.join("; "); });
  if (ok) closeSheet();
}

export function schedDesc(s: Sched) {
  const when = s.freq === "harian" ? `Setiap hari pukul ${s.time}` : s.freq === "mingguan" ? `Setiap ${HARI[s.weekday]} pukul ${s.time} (minggu mulai ${HARI[s.weekStart]})` : s.freq === "bulanan" ? `Setiap tanggal ${s.monthDay} pukul ${s.time}` : `${s.dueDate ? fdy(dateVal(s.dueDate)) : "tanpa tanggal"} pukul ${s.time}`;
  return `${when} · target ${s.target.val}${s.target.mode === "persen" ? "% rak" : " rak per PIC"}`;
}
export interface DueForm { name: string; freq: Freq; weekStart: string; weekday: string; monthDay: string; startDate: string; dueDate: string; time: string; mode: "persen" | "rak"; val: string; warn: string; who: string[]; active: boolean; makePrimary: boolean }
export async function saveDue(id: string, v: DueForm) {
  const isP = !!id && id === primary().id, mk = isP || v.makePrimary;
  const f = { name: v.name.trim(), freq: v.freq, weekStart: +v.weekStart, weekday: +v.weekday, monthDay: +v.monthDay, startDate: v.startDate, dueDate: v.dueDate, time: v.time, target: { mode: v.mode, val: Math.floor(+v.val) }, warn: +v.warn, who: mk ? [] : [...v.who], active: mk || v.active };
  const err = !f.name ? "Nama wajib diisi" : !f.time ? "Jam batas wajib diisi" : !(f.monthDay >= 1 && f.monthDay <= 31) ? "Tanggal batas 1–31" : !(f.target.val >= 1) || (f.target.mode === "persen" && f.target.val > 100) ? "Target tidak valid (persen 1–100)" : !(f.warn >= 0) ? "Jam peringatan tidak valid" : f.freq === "sekali" && !f.dueDate ? "Tanggal batas wajib diisi" : f.freq === "sekali" && f.startDate && f.startDate > f.dueDate ? "Tanggal mulai melewati tanggal batas" : "";
  if (err) { salah(err); return; }
  const ok = await commit("Deadline", (c) => { let s = c.sched.find((x) => x.id === id); const log: string[] = [];
    if (!s) { s = baseSched(Object.assign({}, f, { since: Date.now() })); c.sched.push(s); log.push(`Tambah ${f.name}: ${schedDesc(s)}`); }
    else { const before = schedDesc(s), sig = (x: Sched) => JSON.stringify([x.freq, x.weekStart, x.weekday, x.monthDay, x.startDate, x.dueDate, x.time, x.target, x.who, x.active]), a = sig(s), oldName = s.name, oldWarn = s.warn;
      Object.assign(s, f); const changed = a !== sig(s); if (changed) { s.since = Date.now(); log.push(`${s.name}: [${before}] → [${schedDesc(s)}]; berlaku: ${s.who.length ? s.who.map((w) => nm(c, w)).join(", ") : "semua PIC"}; ${s.active ? "aktif" : "nonaktif"}; mulai ${s.startDate || "-"}${s.freq === "sekali" ? ", batas " + s.dueDate : ""}`); }
      if (oldName !== s.name) log.push(`Nama deadline ${oldName} → ${s.name}`); if (oldWarn !== s.warn) log.push(`Peringatan ${s.name}: ${oldWarn} → ${s.warn} jam`); }
    if (mk && c.primary !== s.id) { log.push(`Siklus utama: ${c.sched.find((x) => x.id === c.primary)?.name} → ${s.name}`); c.primary = s.id; }
    return log.join("; "); });
  if (ok) { S.seen = null; closeSheet(); }
}
export async function delDue(id: string) {
  const s = conf().sched.find((x) => x.id === id)!;
  if (!(await ask(`Hapus deadline "${s.name}"? Riwayat pekerjaan tidak terhapus.`, { ok: "Hapus", danger: true }))) return;
  if (await commit("Deadline", (c) => { const x = c.sched.find((q) => q.id === id); if (!x || c.primary === id) return ""; c.sched = c.sched.filter((q) => q.id !== id); return `Hapus ${x.name} [${schedDesc(x)}]`; })) closeSheet();
}
let profBusy = "";
export async function loadProfiles(ids: string[]) {
  const k = ids.join(); if (profBusy === k) return; profBusy = k;
  try { const p = await R.user.profiles(ids); ids.forEach((i) => (R.profiles[i] = p[i]?.name || "")); emit(); } catch { /* abaikan */ }
}
export async function linkAccount(uid: string, pid: string) {
  await commit("Akses", (c) => { const old = c.people.find((p) => p.uid === uid), nw = c.people.find((p) => p.id === pid); if ((old?.id || "") === pid) return ""; if (old) old.uid = ""; if (nw) nw.uid = uid; const label = R.profiles[uid] || "akun"; return nw ? `Tautkan ${label} ke ${nw.name}${old ? ` (sebelumnya ${old.name})` : ""}` : `Lepas tautan ${label} dari ${old!.name}`; });
  emit();
}
export async function setStrict(on: boolean) {
  if (on && !(R.db && (R.owner || (R.uid && conf().people.some((p) => p.uid === R.uid && p.role === "admin"))))) { await info("Aktifkan setelah aplikasi tersambung dan kamu pemiliknya, atau akunmu sudah tertaut sebagai Admin."); emit(); return; }
  await commit("Akses", (c) => { c.strict = on; return `Wajib akun tertaut ${on ? "diaktifkan" : "dimatikan"}`; }); emit();
}
/* target KPI (%): Admin saja; target 1-100, batas waspada 0..target */
export async function saveKpi(target: number, warn: number): Promise<boolean> {
  if (me()?.role !== "admin") return false;
  if (!(target > 0 && target <= 100) || !(warn >= 0 && warn <= target)) { await info("Target harus 1–100 dan batas waspada tidak boleh lebih besar dari target."); return false; }
  return commit("Target", (c) => { const o = c.kpi || { target: 98, warn: 95 }; if (o.target === target && o.warn === warn && c.kpi) return ""; c.kpi = { target, warn }; return `Target KPI: ${o.target}% → ${target}%, batas waspada ${o.warn}% → ${warn}%`; });
}
export function saveAdj(form: Record<AdjKey, string>) {
  const keys = Object.keys(ADJL) as AdjKey[], v = Object.fromEntries(keys.map((k) => [k, form[k].trim()])) as Record<AdjKey, string>;
  return commit("File", (c) => keys.filter((k) => v[k] !== String(c.adj[k])).map((k) => { const t = `${ADJL[k]}: ${c.adj[k]} → ${v[k]}`; c.adj[k] = v[k]; return t; }).join("; "));
}
