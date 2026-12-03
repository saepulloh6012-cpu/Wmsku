/* Tren akurasi per bulan + Pareto penyebab selisih, untuk atasan (Dashboard). Murni baca dari hasil SO; tidak mengubah data.
   Per bulan: tiap rak diambil hasil SO TERAKHIR di bulan itu (SO ulang menggantikan; "batal" membatalkan). Rumus persen sama dengan Ringkasan per area
   (rak sesuai ÷ TOTAL rak area saat ini), jadi bulan yang baru sebagian dicek terlihat rendah; kolom "Rak dicek" menjelaskannya. */
import type { DoneMap } from "../lib/types.ts";
import { doneIn, entries } from "./derive.ts";
import { areaRows, type AreaRow } from "./report.ts";
import { sumKpi, type Kpi } from "./kpi.ts";

export interface MonthRow { key: string; label: string; start: number; end: number; done: DoneMap; rows: AreaRow[]; k: Kpi }
const mStart = (y: number, m: number) => new Date(y, m, 1).getTime();
export const monthLabel = (y: number, m: number) => new Date(y, m, 1).toLocaleDateString("id-ID", { month: "short", year: "numeric" });

/* dari bulan hasil SO pertama sampai bulan ini (maksimal n bulan terakhir), terlama di depan */
export function months(n = 12, now = Date.now()): MonthRow[] {
  const first = entries().find((e) => e.a === "ok"), nd = new Date(now);
  if (!first) return [];
  const f = new Date(first.t); let y = f.getFullYear(), m = f.getMonth();
  const out: MonthRow[] = [];
  while (y < nd.getFullYear() || (y === nd.getFullYear() && m <= nd.getMonth())) {
    const start = mStart(y, m), end = mStart(y, m + 1), done = doneIn(start, end), rows = areaRows(done);
    out.push({ key: `${y}-${String(m + 1).padStart(2, "0")}`, label: monthLabel(y, m), start, end, done, rows, k: sumKpi(rows.map((a) => a.k)) });
    m++; if (m > 11) { m = 0; y++; }
  }
  return out.slice(-n);
}

export interface ParetoRow { id: string; name: string; sub: string; n: number; extra?: string; cum: number }
const withCum = (list: Omit<ParetoRow, "cum">[]): ParetoRow[] => {
  const tot = list.reduce((s, x) => s + x.n, 0); let acc = 0;
  return list.map((x) => { acc += x.n; return { ...x, cum: tot ? Math.round((acc / tot) * 1000) / 10 : 0 }; });
};
/* Pareto per area: jumlah rak tidak sesuai (basis "item" = item salah, "bin" = item/qty beda), terbanyak di atas */
export function paretoArea(rows: AreaRow[], basis: "item" | "bin", pic: (code: string) => string): ParetoRow[] {
  return withCum(rows.map((a) => ({ id: a.code, name: "Area " + a.code, sub: pic(a.code), n: basis === "item" ? a.k.itemDiff.length : a.k.diff.length, extra: `dari ${a.k.done} rak dicek` })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1)));
}
/* Pareto per item: jumlah rak tempat item itu selisih (item asing/tidak ada, atau qty beda), top N */
export function paretoItem(done: DoneMap, top = 10): { rows: ParetoRow[]; totalItems: number } {
  const m = new Map<string, { name: string; n: number; btg: number }>();
  for (const g of Object.values(done)) for (const r of g.e.rows) {
    const sys = +r.sys || 0, act = +r.act || 0; if (!r.x && sys === act) continue;
    const c = m.get(r.sku) || { name: r.name, n: 0, btg: 0 }; c.n++; c.btg += Math.abs(act - sys); m.set(r.sku, c);
  }
  const all = [...m.entries()].map(([sku, c]) => ({ id: sku, name: c.name, sub: sku, n: c.n, extra: `selisih ${Math.round(c.btg * 1e6) / 1e6} Btg` })).sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1));
  const withAll = withCum(all);
  return { rows: withAll.slice(0, top), totalItems: all.length };
}
