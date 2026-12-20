/* Analisis akurasi interaktif (Dashboard): filter dan breakdown yang saling terhubung. Murni (tanpa state/DOM), mudah diuji. Lihat docs/KPI.md.
   Dua jenis filter:
   - CAKUPAN (Area, PIC): mengubah persentase akurasi = rak sesuai ÷ total rak pada cakupan (rumus sama dengan areaKpi/verdict).
     Tanpa filter, angkanya IDENTIK dengan kartu "Semua area".
   - SOROT (Status, Penyebab, Item, Cari): hanya mempersempit daftar rak dan hitungan masalah. Persentase tidak berubah, karena pembaginya
     tetap seluruh rak pada cakupan (menyaring rak buruk tidak boleh membuat akurasi tampak lebih bagus atau lebih jelek). */
import type { DoneMap, Row } from "../lib/types.ts";
import { nat } from "../lib/util.ts";
import { sumKpi, verdict, KPI_DEFAULT, type Kpi, type KpiT } from "./kpi.ts";

export type Metric = "item" | "bin";
export type Status = "ok" | "bad" | "wait";
export type Cause = "hilang" | "sistem0" | "asing" | "kurang" | "lebih";
export const CAUSES: Cause[] = ["hilang", "sistem0", "asing", "kurang", "lebih"];
export const CAUSE_LABEL: Record<Cause, string> = { hilang: "Tidak ada di rak", sistem0: "Ada fisik, sistem 0", asing: "Barang di luar sistem", kurang: "Qty kurang", lebih: "Qty lebih" };
/* penyebab yang membuat rak TIDAK sesuai pada Kesesuaian Item; qty kurang/lebih hanya memengaruhi Stock per Bin */
export const CAUSE_ITEM: Record<Cause, boolean> = { hilang: true, sistem0: true, asing: true, kurang: false, lebih: false };
export const causesFor = (m: Metric): Cause[] => (m === "item" ? CAUSES.filter((c) => CAUSE_ITEM[c]) : CAUSES);
const q = (n: unknown) => +(n as number) || 0;

/* penyebab satu baris; null = baris sesuai. Konsisten dengan kpi.ts: tidak sesuai Item ⇔ hilang/sistem0/asing; tidak sesuai Bin ⇔ penyebab apa pun. */
export function causeOf(r: Row): Cause | null {
  if (r.x) return "asing";
  const s = q(r.sys), a = q(r.act);
  if (s > 0 && a <= 0) return "hilang";
  if (s <= 0 && a > 0) return "sistem0";
  if (a === s) return null;
  return a < s ? "kurang" : "lebih";
}

export interface Line { sku: string; name: string; sys: number; act: number; cause: Cause | null }
export interface Rec { code: string; area: string; pic: string; picName: string; done: boolean; t: string | number; who: string; item: boolean; bin: boolean; lines: Line[]; causes: Cause[] }
export interface AreaLike { code: string; master: number; codes: string[]; k: Kpi }
export interface PicInfo { id: string; name: string }

/* satu catatan per rak yang ada di data (rak belum dicek: done=false) */
export function buildRecs(rows: AreaLike[], done: DoneMap, picOf: (area: string) => PicInfo | null, whoName: (id: string) => string = (x) => x): Rec[] {
  const out: Rec[] = [];
  for (const a of rows) {
    const p = picOf(a.code), pic = p?.id || "", picName = p?.name || "Tanpa PIC";
    for (const c of a.codes) {
      const g = done[c];
      if (!g) { out.push({ code: c, area: a.code, pic, picName, done: false, t: 0, who: "", item: false, bin: false, lines: [], causes: [] }); continue; }
      const lines = g.e.rows.map((r): Line => ({ sku: String(r.sku ?? ""), name: String(r.name ?? ""), sys: q(r.sys), act: q(r.act), cause: causeOf(r) }));
      const causes = CAUSES.filter((c2) => lines.some((l) => l.cause === c2));
      out.push({ code: c, area: a.code, pic, picName, done: true, t: g.e.t, who: whoName(g.e.pic) || g.e.name || "", item: !causes.some((x) => CAUSE_ITEM[x]), bin: causes.length === 0, lines, causes });
    }
  }
  return out;
}

export interface Filter { metric: Metric; areas: string[]; pic: string; status: "" | Status; cause: "" | Cause; sku: string; q: string }
export const F0 = (metric: Metric = "item"): Filter => ({ metric, areas: [], pic: "", status: "", cause: "", sku: "", q: "" });
/* kunci batang untuk area tanpa PIC */
export const NO_PIC = "-";
export const isScope = (f: Filter) => f.areas.length > 0 || !!f.pic;
export const isLens = (f: Filter) => !!(f.status || f.cause || f.sku || f.q.trim());
/* ganti metrik: penyebab yang tidak berlaku di metrik baru dibuang */
export function withMetric(f: Filter, metric: Metric): Filter { return { ...f, metric, cause: f.cause && !causesFor(metric).includes(f.cause) ? "" : f.cause }; }

export const statusOf = (r: Rec, m: Metric): Status => (!r.done ? "wait" : (m === "item" ? r.item : r.bin) ? "ok" : "bad");
/* baris yang dihitung sebagai masalah pada metrik ini */
export const issueLines = (r: Rec, m: Metric) => r.lines.filter((l) => l.cause && (m === "bin" || CAUSE_ITEM[l.cause]));
const lineHas = (r: Rec, m: Metric, c: Cause) => issueLines(r, m).some((l) => l.cause === c);

const inScope = (code: string, pic: string, f: Filter, skip?: "area" | "pic") => (skip === "area" || !f.areas.length || f.areas.includes(code)) && (skip === "pic" || !f.pic || pic === f.pic || (f.pic === NO_PIC && !pic));
export const scopeAreas = <T extends AreaLike>(rows: T[], picOf: (a: string) => string, f: Filter, skip?: "area" | "pic"): T[] => rows.filter((a) => inScope(a.code, picOf(a.code), f, skip));
/* lens: skip = dimensi yang dilewati (untuk hitungan breakdown dimensi itu sendiri) */
export function matchLens(r: Rec, f: Filter, skip?: "status" | "cause" | "sku" | "q"): boolean {
  if (skip !== "status" && f.status && statusOf(r, f.metric) !== f.status) return false;
  if (skip !== "cause" && f.cause && !lineHas(r, f.metric, f.cause)) return false;
  if (skip !== "sku" && f.sku && !issueLines(r, f.metric).some((l) => l.sku === f.sku)) return false;
  const t = f.q.trim().toLowerCase();
  if (skip !== "q" && t && !(r.code.toLowerCase().includes(t) || r.lines.some((l) => l.sku.toLowerCase().includes(t) || l.name.toLowerCase().includes(t)))) return false;
  return true;
}

export interface Head { k: Kpi; ok: number; bad: number; wait: number; p: number | null; tone: ReturnType<typeof verdict>["tone"]; sementara: boolean }
/* akurasi untuk sekumpulan area (cakupan) pada metrik terpilih */
export function headline(areas: AreaLike[], m: Metric, T: KpiT = KPI_DEFAULT): Head {
  const k = sumKpi(areas.map((a) => a.k)), ok = m === "item" ? k.itemOk : k.binOk, v = verdict(ok, k.done, k.total, T);
  return { k, ok, bad: k.done - ok, wait: v.wait, p: v.p, tone: v.tone, sementara: v.wait > 0 && k.done > 0 };
}

export type Dim = "area" | "pic" | "cause" | "item";
export interface Group { key: string; label: string; sub?: string; head?: Head; match: number; issues: number; racks: number; lines?: number; on: boolean }
/* breakdown satu dimensi. Area/PIC: akurasi di cakupan dimensi LAIN (dimensi sendiri dilewati agar semua batang tetap terlihat);
   Penyebab/Item: jumlah rak dan baris bermasalah pada cakupan + sorotan lain (dimensi sendiri dilewati). */
export function breakdown(dim: Dim, rows: AreaLike[], recs: Rec[], f: Filter, picOf: (a: string) => PicInfo | null, T: KpiT = KPI_DEFAULT): Group[] {
  const m = f.metric, pid = (a: string) => picOf(a)?.id || "";
  if (dim === "area" || dim === "pic") {
    const ar = scopeAreas(rows, pid, f, dim), by = new Map<string, AreaLike[]>(), label = new Map<string, string>();
    for (const a of ar) { const key = dim === "area" ? a.code : pid(a.code) || NO_PIC, l = by.get(key); if (l) l.push(a); else by.set(key, [a]); label.set(key, dim === "area" ? `Area ${a.code}` : picOf(a.code)?.name || "Tanpa PIC"); }
    const out: Group[] = [];
    for (const [key, list] of by) {
      const codes = new Set(list.map((a) => a.code)), mine = recs.filter((r) => codes.has(r.area)), head = headline(list, m, T);
      out.push({ key, label: label.get(key)!, sub: dim === "pic" ? `Area ${list.map((a) => a.code).join(", ")}` : picOf(list[0].code)?.name || "Tanpa PIC", head, match: mine.filter((r) => matchLens(r, f)).length, issues: head.bad, racks: mine.length, on: dim === "area" ? f.areas.includes(key) : f.pic === key });
    }
    return out.sort((a, b) => ((a.head!.p ?? 101) - (b.head!.p ?? 101)) || b.issues - a.issues || nat(a.key, b.key));
  }
  const ar = new Set(scopeAreas(rows, pid, f).map((a) => a.code)), pool = recs.filter((r) => ar.has(r.area) && r.done && matchLens(r, f, dim === "cause" ? "cause" : "sku"));
  if (dim === "cause") {
    return causesFor(m).map((c): Group => { const hit = pool.filter((r) => lineHas(r, m, c)); return { key: c, label: CAUSE_LABEL[c], match: hit.length, racks: hit.length, issues: hit.length, lines: hit.reduce((n, r) => n + issueLines(r, m).filter((l) => l.cause === c).length, 0), on: f.cause === c }; })
      .filter((g) => g.racks > 0 || g.on) /* penyebab tanpa rak disembunyikan, kecuali yang sedang dipilih (agar bisa dilepas) */
      .sort((a, b) => b.racks - a.racks || CAUSES.indexOf(a.key as Cause) - CAUSES.indexOf(b.key as Cause));
  }
  const by = new Map<string, { name: string; racks: Set<string>; lines: number }>();
  for (const r of pool) for (const l of issueLines(r, m)) { if (f.cause && l.cause !== f.cause) continue; const g = by.get(l.sku) || { name: l.name, racks: new Set<string>(), lines: 0 }; g.racks.add(r.code); g.lines++; if (!g.name) g.name = l.name; by.set(l.sku, g); }
  return [...by.entries()].map(([sku, g]): Group => ({ key: sku, label: g.name || sku, sub: sku, match: g.racks.size, racks: g.racks.size, issues: g.racks.size, lines: g.lines, on: f.sku === sku })).sort((a, b) => b.racks - a.racks || (b.lines ?? 0) - (a.lines ?? 0) || nat(a.key, b.key));
}

/* daftar rak untuk drill-down: cakupan + semua sorotan; bermasalah dulu, lalu paling banyak baris bermasalah */
export function rackList(rows: AreaLike[], recs: Rec[], f: Filter, picOf: (a: string) => string): Rec[] {
  const ar = new Set(scopeAreas(rows, picOf, f).map((a) => a.code)), rank: Record<Status, number> = { bad: 0, wait: 1, ok: 2 };
  return recs.filter((r) => ar.has(r.area) && matchLens(r, f)).sort((a, b) => rank[statusOf(a, f.metric)] - rank[statusOf(b, f.metric)] || issueLines(b, f.metric).length - issueLines(a, f.metric).length || nat(a.code, b.code));
}
/* baris tabel untuk diekspor: satu baris per baris bermasalah; rak sesuai/belum dicek satu baris saja */
export const EXPORT_HEAD = ["Area", "PIC", "Rak", "Status", "Kode Item", "Nama Item", "Sistem", "Fisik", "Selisih", "Penyebab", "Waktu SO", "Pencatat"];
export function exportRows(list: Rec[], m: Metric, fmtT: (t: string | number) => string = String): (string | number)[][] {
  const S: Record<Status, string> = { ok: "Sesuai", bad: "Tidak sesuai", wait: "Belum dicek" }, out: (string | number)[][] = [];
  for (const r of list) {
    const st = S[statusOf(r, m)], il = issueLines(r, m), base = [r.area, r.picName, r.code, st];
    if (!il.length) out.push([...base, "", "", "", "", "", "", r.done ? fmtT(r.t) : "", r.who]);
    else for (const l of il) out.push([...base, l.sku, l.name, l.sys, l.act, Math.round((l.act - l.sys) * 1e6) / 1e6, CAUSE_LABEL[l.cause!], fmtT(r.t), r.who]);
  }
  return out;
}
