/* Rekonsiliasi SPM: Qty muat di WMS vs Qty Shipped di QAD, per nomor SPM. Murni hitungan (tanpa DOM/penyimpanan), dites di tests/recon.mjs.
   Aturan (sama dengan Excel "Pelajari"):
   - WMS = jumlah "Qty Muat" per "No SPM"; QAD = jumlah "Quantity Shipped" per "Comment Data[01]" (= No SPM).
   - SPM sesuai bila kedua jumlah sama persis. SPM yang hanya ada di satu sisi = tidak sesuai.
   - KPI = SPM sesuai ÷ total SPM. Persentase qty = Qty QAD ÷ Qty WMS (seperti kolom "Persentase" di Excel).
   - Baris tanpa nomor SPM (baris total/kosong) dilewati. Tanggal SPM = Tgl Muat WMS, bila tidak ada pakai Ship Date QAD. */
import type { ReconDay, ReconRow } from "../lib/types.ts";
import { r6 } from "../lib/util.ts";
import { qtyNum } from "./parse.ts";

export type ReconSt = "ok" | "selisih" | "wms" | "qad";
export interface SrcRow { spm: string; qty: number; date: string; cust: string; spmQty: number }
export interface Parsed { rows: SrcRow[]; baris: number; lewat: number; tanpaSpm: number; tanpaSpmQty: number }
export type ParseRes = { ok: true; data: Parsed } | { ok: false; err: string };

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/* nomor SPM: angka Excel 26120990 / teks "26120990" / "26120990.0" → "26120990" */
export const spmKey = (v: unknown): string => {
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v)) : "";
  const s = String(v ?? "").trim().replace(/\.0+$/, ""); return /^\d{5,}$/.test(s) ? s : "";
};
const pad = (n: number) => String(n).padStart(2, "0");
/* tanggal → YYYY-MM-DD. Menerima serial Excel, Date, "18-12-2026", "18/12/2026", "2026-12-18[ jam]". Tidak dikenal = "" */
export function toYmd(v: unknown): string {
  if (v instanceof Date) return isNaN(+v) ? "" : `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v === "number") { if (!(v > 20000 && v < 80000)) return ""; const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
  const s = String(v ?? "").trim(); let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  return /^\d{5}(\.\d+)?$/.test(s) ? toYmd(Number(s)) : "";
}
/* cari baris judul yang memuat semua kolom wajib; kembalikan indeks kolom */
function header(rows: unknown[][], need: Record<string, RegExp>, opt: Record<string, RegExp> = {}) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const h = (rows[i] || []).map(norm), ix: Record<string, number> = {}; let ok = true;
    for (const [k, re] of Object.entries(need)) { ix[k] = h.findIndex((x) => re.test(x)); if (ix[k] < 0) ok = false; }
    if (ok) { for (const [k, re] of Object.entries(opt)) ix[k] = h.findIndex((x) => re.test(x)); return { at: i, ix }; }
  }
  return null;
}
/* QAD: kolom "Comment Data[01]" (No SPM) dan "Quantity Shipped" */
export function parseQad(rows: unknown[][]): ParseRes {
  const h = header(rows, { spm: /^comment data\s*\[0?1\]$/, qty: /^quantity shipped$/ }, { date: /^ship date$/, item: /^container item$/ });
  if (!h) return { ok: false, err: "Kolom Comment Data[01] atau Quantity Shipped tidak ditemukan. Pastikan ini file export QAD (Import - QAD)." };
  const { ix } = h, out: SrcRow[] = []; let baris = 0, lewat = 0, tanpaSpm = 0, tanpaSpmQty = 0;
  for (const r of rows.slice(h.at + 1)) {
    if (!r || r.every((c) => String(c ?? "").trim() === "")) continue; baris++;
    const spm = spmKey(r[ix.spm]);
    if (!spm) { lewat++; if (ix.item >= 0 && String(r[ix.item] ?? "").trim() && qtyNum(r[ix.qty]) !== 0) { tanpaSpm++; tanpaSpmQty = r6(tanpaSpmQty + qtyNum(r[ix.qty])); } continue; } /* baris total tidak punya item; yang punya item tapi tanpa SPM dilaporkan */
    out.push({ spm, qty: qtyNum(r[ix.qty]), date: ix.date >= 0 ? toYmd(r[ix.date]) : "", cust: "", spmQty: 0 });
  }
  return { ok: true, data: { rows: out, baris, lewat, tanpaSpm, tanpaSpmQty } };
}
/* WMS: kolom "No SPM" dan "Qty Muat" (Laporan Persiapan Muat) */
export function parseWms(rows: unknown[][]): ParseRes {
  const h = header(rows, { spm: /^no\.? ?spm$/, qty: /^qty muat$/ }, { date: /^tgl muat$/, cust: /^ship to$/, sq: /^qty spm$/ });
  if (!h) return { ok: false, err: "Kolom No SPM atau Qty Muat tidak ditemukan. Pastikan ini file Laporan Persiapan Muat dari WMS (Import-WMS)." };
  const { ix } = h, out: SrcRow[] = []; let baris = 0, lewat = 0;
  for (const r of rows.slice(h.at + 1)) {
    if (!r || r.every((c) => String(c ?? "").trim() === "")) continue; baris++;
    const spm = spmKey(r[ix.spm]); if (!spm) { lewat++; continue; }
    out.push({ spm, qty: qtyNum(r[ix.qty]), date: ix.date >= 0 ? toYmd(r[ix.date]) : "", cust: ix.cust >= 0 ? String(r[ix.cust] ?? "").trim() : "", spmQty: ix.sq >= 0 ? qtyNum(r[ix.sq]) : 0 });
  }
  return { ok: true, data: { rows: out, baris, lewat, tanpaSpm: 0, tanpaSpmQty: 0 } };
}
/* gabungkan dua sisi per nomor SPM */
export function match(wms: SrcRow[], qad: SrcRow[]): ReconRow[] {
  const m = new Map<string, ReconRow>(), get = (s: string) => { let x = m.get(s); if (!x) m.set(s, (x = { s, w: null, q: null, d: "" })); return x; };
  for (const r of wms) { const x = get(r.spm); x.w = r6((x.w || 0) + r.qty); x.p = r6((x.p || 0) + r.spmQty); x.d ||= r.date; if (r.cust && !x.c) x.c = r.cust; }
  for (const r of qad) { const x = get(r.spm); x.q = r6((x.q || 0) + r.qty); x.d ||= r.date; }
  return [...m.values()].sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0));
}
export const stOf = (r: Pick<ReconRow, "w" | "q">): ReconSt => (r.w === null ? "qad" : r.q === null ? "wms" : r6(r.w) === r6(r.q) ? "ok" : "selisih");
export const gapOf = (r: Pick<ReconRow, "w" | "q">) => r6((r.q || 0) - (r.w || 0)); /* QAD − WMS */
export interface ReconSum { n: number; ok: number; tidak: number; kpi: number; wms: number; qad: number; pct: number; selisih: number; selisihN: number; wmsSaja: number; qadSaja: number }
export function summarize(rows: ReconRow[]): ReconSum {
  let ok = 0, wms = 0, qad = 0, wmsSaja = 0, qadSaja = 0, selisihN = 0;
  for (const r of rows) { const s = stOf(r); if (s === "ok") ok++; else if (s === "wms") wmsSaja++; else if (s === "qad") qadSaja++; else selisihN++; wms = r6(wms + (r.w || 0)); qad = r6(qad + (r.q || 0)); }
  const n = rows.length;
  return { n, ok, tidak: n - ok, kpi: n ? ok / n : 0, wms, qad, pct: wms ? qad / wms : 0, selisih: r6(qad - wms), selisihN, wmsSaja, qadSaja };
}
/* pecah hasil per tanggal (satu dokumen per tanggal). SPM tanpa tanggal dimasukkan ke `fallback`. */
export function splitDays(rows: ReconRow[], fallback: string): Record<string, ReconRow[]> {
  const o: Record<string, ReconRow[]> = {};
  for (const r of rows) { const d = r.d || fallback; (o[d] ||= []).push({ ...r, d }); }
  return o;
}
export const pctText = (x: number, dec = 1) => (x * 100).toFixed(dec).replace(".", ",") + "%";
/* gabungkan salinan lokal dan data bersama: tanggal sama → `m` terbaru menang */
export function mergeRecon(...lists: (ReconDay[] | undefined)[]): ReconDay[] {
  const m = new Map<string, ReconDay>();
  for (const l of lists) for (const c of l || []) { const o = m.get(c.id); if (!o || (+c.m || 0) >= (+o.m || 0)) m.set(c.id, c); }
  return [...m.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
export function validRecon(x: any): x is ReconDay {
  return !!x && typeof x.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Array.isArray(x.rows) && Number.isFinite(+x.m)
    && x.rows.every((r: any) => r && typeof r.s === "string" && (r.w === null || Number.isFinite(+r.w)) && (r.q === null || Number.isFinite(+r.q)));
}
export const monthOf = (date: string) => date.slice(0, 7);
