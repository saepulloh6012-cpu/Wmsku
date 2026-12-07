/* Adjustment per tanggal SO (khusus Admin). Hasil rak dikelompokkan menurut tanggal kalender lokal saat rak selesai SO, TIDAK digabung antar tanggal.
   Status "sudah di-upload" dicatat Admin lewat entri a:"adj" (ids = id hasil rak). Hasil SO ulang punya id baru, jadi otomatis kembali "belum". */
import { buildFrom, adjRak, type AdjEntry, type AdjFile } from "./adjust.ts";
import { conf, cycle, doneList, entries } from "./derive.ts";
import { r6, ymd } from "../lib/util.ts";
import { S } from "../store/state.ts";
import type { Entry } from "../lib/types.ts";

export type Line = { rak: string; sku: string; name: string; sys: number; act: number; diff: number; adj: number; tahap: "" | "1" | "2" };
export interface DateGroup { date: string; all: [string, Entry][]; pend: [string, Entry][]; done: [string, Entry][] }

/* id hasil rak yang sudah ditandai di-upload (tanda terbaru menang; un = dibatalkan) */
export function uploadedIds(): Set<string> {
  const s = new Set<string>();
  for (const e of entries()) if (e.a === "adj") for (const id of e.ids || []) { if (e.un) s.delete(id); else s.add(id); }
  return s;
}
/* kelompok per tanggal, tanggal terlama di atas (urutan upload ke WMS) */
export function dateGroups(): DateGroup[] {
  const up = uploadedIds(), m = new Map<string, [string, Entry][]>();
  for (const x of doneList()) { const d = ymd(x[1].t); (m.get(d) || m.set(d, []).get(d)!).push(x); }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, all]) => {
    all.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return { date, all, pend: all.filter(([, e]) => !up.has(e.id)), done: all.filter(([, e]) => up.has(e.id)) };
  });
}
/* berkas satu tanggal; kolom Tanggal = tanggal SO (bukan tanggal unduh) */
export function buildDate(list: [string, Entry][], date: string) {
  const [y, mo, d] = date.split("-").map(Number);
  return buildFrom(list.map(([c, e]) => [c, e as AdjEntry] as [string, AdjEntry]), conf().adj, new Date(y, mo - 1, d));
}
/* tabel pemeriksaan kiri (Sistem) – kanan (Aktual) – Selisih – Adjustment; aturannya identik dengan buildFrom */
export function lines(list: [string, Entry][]): Line[] {
  const out: Line[] = [];
  for (const [c, e] of list) for (const x of e.rows) {
    const sys = +x.sys, act = +x.act, diff = r6(act - sys), rak = adjRak(c);
    if (e.type === "stock") { if (diff) out.push({ rak, sku: x.sku, name: x.name, sys, act, diff, adj: diff, tahap: "2" }); }
    else if (x.x) { if (act > 0) out.push({ rak, sku: x.sku, name: x.name, sys, act, diff, adj: act, tahap: "2" }); }
    else if (sys > 0 && act === 0) out.push({ rak, sku: x.sku, name: x.name, sys, act, diff, adj: -sys, tahap: "1" });
    else if (diff) out.push({ rak, sku: x.sku, name: x.name, sys, act, diff, adj: diff, tahap: "2" });
  }
  return out;
}
const tot = (a: any[][]) => r6(a.reduce((s, r) => s + (+r[6] || 0), 0));
/* cocokkan tabel pemeriksaan dengan isi berkas (jumlah baris dan total Qty per tahap); selisih = ada bug, berkas dikunci */
export function cocok(list: [string, Entry][], date: string): string[] {
  const b = buildDate(list, date), l = lines(list), out: string[] = [];
  for (const k of ["1", "2"] as const) {
    const f = k === "1" ? b.n0 : b.st, t = l.filter((x) => x.tahap === k);
    if (f.length !== t.length || tot(f) !== r6(t.reduce((s, x) => s + x.adj, 0))) out.push(`Tahap ${k}: tabel ${t.length} baris, berkas ${f.length} baris`);
  }
  return out;
}
export const fileOf = (b: ReturnType<typeof buildDate>, k: AdjFile) => b[k];
export const tglLabel = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); };

/* SO ulang: rak yang selesai lebih dari sekali pada siklus terpilih. Berkas adjustment SELALU mengikuti hasil TERBARU rak itu
   (doneList = hasil terakhir per rak); hasil lama tidak ikut lagi. prev = hasil lama (id, tanggal, sudah di-upload atau belum). */
export interface Ulang { rak: string; now: Entry; prev: { id: string; date: string; up: boolean }[] }
export function ulang(): Map<string, Ulang> {
  const p = cycle(S.per), up = uploadedIds(), cur = new Map(doneList().map(([c, e]) => [c, e] as [string, Entry])), seq = new Map<string, Entry[]>();
  for (const e of entries()) {
    const t = Date.parse(e.t); if (!(t >= p.start && t < p.end)) continue;
    if (e.a === "ok") (seq.get(e.rack) || seq.set(e.rack, []).get(e.rack)!).push(e);
    else if (e.a === "batal") seq.delete(e.rack);
  }
  const out = new Map<string, Ulang>();
  for (const [c, now] of cur) {
    const prev = (seq.get(c) || []).filter((e) => e.id !== now.id && Date.parse(e.t) < Date.parse(now.t));
    if (prev.length) out.set(c, { rak: c, now, prev: prev.map((e) => ({ id: e.id, date: ymd(e.t), up: up.has(e.id) })) });
  }
  return out;
}
/* per tanggal lama: rak yang dulu selesai di tanggal itu tetapi kini diganti SO ulang di tanggal lain */
export function diganti(date: string): { rak: string; ke: string; up: boolean }[] {
  const out: { rak: string; ke: string; up: boolean }[] = [];
  for (const u of ulang().values()) { const p = u.prev.filter((x) => x.date === date); if (p.length && ymd(u.now.t) !== date) out.push({ rak: u.rak, ke: ymd(u.now.t), up: p.some((x) => x.up) }); }
  return out.sort((a, b) => (a.rak < b.rak ? -1 : 1));
}
