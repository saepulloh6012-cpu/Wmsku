/* KPI akurasi per area dari hasil SO. Murni (tanpa state) supaya mudah diuji. Lihat docs/KPI.md.
   Persentase = jumlah rak sesuai / TOTAL rak area (rak yang belum dicek ikut jadi pembagi).
   - Kesesuaian Item: rak sesuai bila SEMUA barisnya sesuai (item sistem ditemukan, dan tidak ada item asing). Selisih jumlah TIDAK dihitung.
   - Stock per Bin: rak (bin) akurat bila semua jumlah fisik sama persis dengan sistem dan tidak ada item asing. */
import type { DoneMap, Entry, Row } from "../lib/types.ts";
import { nat } from "../lib/util.ts";

export const KPI_TARGET = 98, KPI_WARN = 95; /* bawaan; Admin bisa mengubahnya di Pengaturan (conf.kpi) */
export type KpiT = { target: number; warn: number };
export const KPI_DEFAULT: KpiT = { target: KPI_TARGET, warn: KPI_WARN };
const q = (n: unknown) => +(n as number) || 0;
export const itemOk = (r: Row) => !r.x && (q(r.sys) > 0) === (q(r.act) > 0);
export const binOk = (e: Entry) => !e.rows.some((r) => r.x || q(r.act) !== q(r.sys));
export const rackItemOk = (e: Entry) => e.rows.every(itemOk);
/* dibulatkan ke bawah satu desimal agar angka tidak pernah terlihat lebih bagus dari kenyataan */
export const pct = (a: number, b: number): number | null => (b > 0 ? Math.floor((a * 1000) / b) / 10 : null);
export type Tone = "ok" | "wa" | "er" | "none";
export const tone = (p: number | null, T: KpiT = KPI_DEFAULT): Tone => (p == null ? "none" : p >= T.target ? "ok" : p >= T.warn ? "wa" : "er");
/* racks = rak yang ada di data; total = pembagi persentase; done = rak sudah SO; itemOk/binOk = rak sesuai; lines/lineOk = baris item */
export interface Kpi { racks: number; total: number; done: number; itemOk: number; bins: number; binOk: number; lines: number; lineOk: number; itemDiff: string[]; diff: string[] }
export const kpiZero = (): Kpi => ({ racks: 0, total: 0, done: 0, itemOk: 0, bins: 0, binOk: 0, lines: 0, lineOk: 0, itemDiff: [], diff: [] });
/* racks: kode rak milik satu area; done: rak selesai; master: jumlah rak master area (0 = tidak dipakai).
   Total = yang terbesar antara master dan rak di data, sehingga persentase tidak pernah lebih dari 100%. */
export function areaKpi(racks: string[], done: DoneMap, master = 0): Kpi {
  const k = kpiZero(); k.racks = racks.length; k.total = Math.max(master, racks.length);
  for (const c of racks) {
    const g = done[c]; if (!g) continue; k.done++; k.bins++;
    if (rackItemOk(g.e)) k.itemOk++; else k.itemDiff.push(c);
    if (binOk(g.e)) k.binOk++; else k.diff.push(c);
    for (const r of g.e.rows) { k.lines++; if (itemOk(r)) k.lineOk++; }
  }
  k.itemDiff.sort(nat); k.diff.sort(nat); return k;
}
export function sumKpi(list: Kpi[]): Kpi {
  return list.reduce((a, k) => ({ racks: a.racks + k.racks, total: a.total + k.total, done: a.done + k.done, itemOk: a.itemOk + k.itemOk, bins: a.bins + k.bins, binOk: a.binOk + k.binOk, lines: a.lines + k.lines, lineOk: a.lineOk + k.lineOk, itemDiff: [...a.itemDiff, ...k.itemDiff], diff: [...a.diff, ...k.diff] }), kpiZero());
}
/* Status satu indikator. Selama masih ada rak belum dicek, warna merah/kuning hanya muncul bila target SUDAH tidak mungkin tercapai. */
export function verdict(ok: number, done: number, total: number, T: KpiT = KPI_DEFAULT): { p: number | null; tone: Tone; wait: number } {
  const wait = Math.max(0, total - done);
  if (!done) return { p: null, tone: "none", wait };
  const p = pct(ok, total); if (!wait) return { p, tone: tone(p, T), wait };
  const best = tone(pct(ok + wait, total), T);
  return { p, tone: best === "ok" ? "none" : best, wait };
}
