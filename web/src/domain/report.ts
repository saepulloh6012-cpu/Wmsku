/* Laporan harian untuk dibagikan ke atasan: angka yang sama dengan Dashboard, disusun sebagai data dan teks. Lihat docs/KPI.md. */
import type { DoneMap } from "../lib/types.ts";
import { addDays, dateVal, fdy, nat, ymd } from "../lib/util.ts";
import { allRacks, asOf, conf, kpiT, owner, primary } from "./derive.ts";
import { areaKpi, sumKpi, verdict, type Kpi } from "./kpi.ts";
import type { Period } from "../lib/types.ts";

export const fmtPct = (p: number | null) => (p == null ? "–" : `${p.toFixed(1).replace(/\.0$/, "")}%`);
/* belum ada rak dicek = "–", bukan 0% */
export const kpiPct = (ok: number, k: Kpi) => verdict(ok, k.done, k.total).p;
export const periodRange = (per: Period) => (per.end === Infinity ? `sejak ${fdy(per.start)}` : per.end - per.start <= 864e5 * 1.5 ? fdy(per.start) : `${fdy(per.start)} – ${fdy(addDays(new Date(per.end), -1).getTime())}`);

export type AreaRow = { code: string; master: number; codes: string[]; k: Kpi };
export function areaRows(done: DoneMap): AreaRow[] {
  const by = new Map<string, string[]>();
  Object.entries(allRacks()).forEach(([c, r]) => { const l = by.get(r.area); if (l) l.push(c); else by.set(r.area, [c]); });
  return conf().areas.filter((a) => a.active).map((a) => { const codes = by.get(a.code) || []; return { code: a.code, master: a.master, codes, k: areaKpi(codes, done, a.master) }; });
}

export interface Report {
  day: string; date: string; time: string; period: string;
  rows: (AreaRow & { pic: string })[]; all: Kpi; fresh: number; notes: string[];
}
/* date: "YYYY-MM-DD"; now: jam saat laporan dibuat; local: data hanya dari perangkat ini; demo: data contoh */
export function buildReport(date: string, now: number, o: { local?: boolean; stale?: boolean; demo?: boolean } = {}): Report {
  const day = dateVal(date), { per, done } = asOf(day), s = primary();
  const rows = areaRows(done).map((a) => ({ ...a, pic: owner(a.code)?.name || "Tanpa PIC" })), all = sumKpi(rows.map((a) => a.k));
  const clock = new Date(now).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }), wait = Math.max(0, all.total - all.done);
  const notes = [`Persentase = rak sesuai ÷ total rak area. Target ${kpiT().target}%.`];
  if (wait) notes.push(`Angka sementara: ${wait} rak belum dicek (ikut dihitung sebagai pembagi).`);
  if (o.local) notes.push("Data hanya dari perangkat ini; hasil SO dari HP lain belum ikut.");
  if (o.stale) notes.push("Data bersama belum terbaru (koneksi belum tersambung penuh).");
  if (o.demo) notes.push("DATA CONTOH (demo), bukan hasil SO asli.");
  return {
    day: date, date: new Date(day).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    time: date === ymd(now) ? `Posisi pukul ${clock}` : "Posisi akhir hari", period: `${s.name}: ${periodRange(per)}`,
    rows, all, fresh: rows.reduce((n, a) => n + a.codes.filter((c) => done[c] && ymd(done[c].e.t) === date).length, 0), notes,
  };
}

const MAX_CODES = 8;
const detail = (ok: number, k: Kpi) => `sesuai ${ok} · tidak sesuai ${k.done - ok} · belum dicek ${Math.max(0, k.total - k.done)}`;
/* teks siap tempel di WhatsApp (*tebal*) */
export function reportText(r: Report): string {
  const a = r.all, bad = r.rows.filter((x) => x.k.itemDiff.length);
  return [
    "*Laporan Harian SO Rak*", r.date, `${r.time} · ${r.period}`, "",
    "*SEMUA AREA*",
    `Kesesuaian Item WMS: *${fmtPct(kpiPct(a.itemOk, a))}* (${detail(a.itemOk, a)})`,
    `Stock per Bin: *${fmtPct(kpiPct(a.binOk, a))}* (${detail(a.binOk, a)})`,
    `Rak dicek: ${a.done} dari ${a.total} (dicek hari itu: ${r.fresh})`, "",
    "*PER AREA* (Item WMS | Per Bin | rak dicek)",
    ...r.rows.map((x) => `${x.code} – ${x.pic}: ${fmtPct(kpiPct(x.k.itemOk, x.k))} | ${fmtPct(kpiPct(x.k.binOk, x.k))} | ${x.k.done}/${x.k.total}`),
    ...(bad.length ? ["", `*RAK ITEM TIDAK SESUAI* (${a.itemDiff.length})`, ...bad.map((x) => { const c = x.k.itemDiff.slice().sort(nat), more = c.length - MAX_CODES; return `${x.code}: ${c.slice(0, MAX_CODES).join(", ")}${more > 0 ? `, +${more} rak lagi` : ""}`; })] : []),
    "", ...r.notes,
  ].join("\n");
}
