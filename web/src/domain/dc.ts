/* DC (Daily Check). Murni hitungan, tanpa DOM/penyimpanan, supaya bisa dites langsung (tests/dc.mjs).
   Aturan:
   - QAD = total stok sistem item itu, DIKETIK MANUAL oleh pengguna (usulan awalnya: total stok WMS item itu). Fisik = jumlah hitungan di rak yang DIPILIH pengguna.
   - Rak dipilih bebas; rak WMS yang tidak dipilih tidak dianggap kosong (hanya diberi tahu). Rak yang dipilih tetapi jumlahnya dikosongkan dianggap 0 setelah dikonfirmasi.
   - Selisih utama = Fisik − QAD (total). Adjustment dibuat per rak yang dihitung: Qty = fisik − stok WMS rak itu (− / +), pada berkas Stock yang sama dengan SO rak (template WMS tidak berubah).
     Lokasi tanpa selisih tidak ditulis. Selisih total 0 tetapi lokasi berbeda tetap menghasilkan baris (+/−) karena stok WMS dicatat per lokasi. */
import type { DcCheck, DcLine, Rack } from "../lib/types.ts";
import { buildFrom, type AdjEntry } from "./adjust.ts";
import type { conf } from "./derive.ts";
import { r6, ymd } from "../lib/util.ts";

/* menu DC hanya untuk Admin dan pengguna yang diberi akses (Person.dc) */
export const dcOn = (p?: { role: string; dc?: boolean } | null) => !!p && (p.role === "admin" || !!p.dc);
/* kode lokasi diseragamkan: huruf besar, tanpa spasi (A1-03-A) */
export const rackKey = (s: unknown) => String(s ?? "").trim().toUpperCase().replace(/\s+/g, "");
export const diffOf = (l: Pick<DcLine, "sys" | "act">) => r6((+l.act || 0) - (+l.sys || 0));

/* stok WMS item ini per lokasi (hanya lokasi yang menyimpannya, qty > 0 atau tercatat) */
export function wmsOf(racks: Record<string, Rack>, sku: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [c, r] of Object.entries(racks)) for (const i of r.items || []) if (i.s === sku) out[c] = r6((out[c] || 0) + (+i.q || 0));
  return out;
}
export interface DcRowIn { rack: string; val: string | number | undefined }
export interface DcCalcLine extends DcLine { diff: number; unc: boolean; known: boolean }
export interface DcCalc { lines: DcCalcLine[]; sys: number; act: number; diff: number; beda: number; unc: number; err: string; wmsTot: number; skip: { rack: string; sys: number }[] }
/* val kosong ("") = belum dihitung. Lokasi dobel / jumlah tidak valid dilaporkan lewat err (berisi pesan pertama); lines tetap diisi supaya tampilan hidup. */
/* qad: total stok sistem yang diketik pengguna ("" = belum diisi); undefined = pakai total WMS */
export function calc(wms: Record<string, number>, rows: DcRowIn[], allRacks: Record<string, unknown> = {}, qad?: string | number): DcCalc {
  const seen = new Set<string>(); let err = "";
  const lines: DcCalcLine[] = rows.map((r) => {
    const rack = rackKey(r.rack), s = String(r.val ?? "").trim().replace(",", "."), unc = s === "", act = unc ? 0 : Number(s);
    if (!rack) err ||= "Isi kode lokasi.";
    else if (seen.has(rack)) err ||= `Lokasi ${rack} dobel.`; else seen.add(rack);
    if (!unc && !(Number.isFinite(act) && act >= 0)) err ||= `Jumlah di lokasi ${rack || "?"} tidak valid.`;
    const sys = wms[rack] || 0, a = Number.isFinite(act) && act >= 0 ? r6(act) : 0;
    return { rack, sys, act: a, diff: r6(a - sys), unc, known: rack in allRacks };
  });
  const wmsTot = r6(Object.values(wms).reduce((a, b) => a + b, 0)), q = qad === undefined ? String(wmsTot) : String(qad).trim().replace(",", ".");
  const sys = q === "" ? 0 : Number(q);
  if (q === "") err ||= "Isi stok QAD (total stok sistem item ini)."; else if (!(Number.isFinite(sys) && sys >= 0)) err ||= "Stok QAD tidak valid.";
  const act = r6(lines.reduce((a, l) => a + l.act, 0)), s0 = Number.isFinite(sys) && sys >= 0 ? r6(sys) : 0;
  const skip = Object.entries(wms).filter(([rack]) => !seen.has(rack)).map(([rack, s]) => ({ rack, sys: s }));
  return { lines, sys: s0, act, diff: r6(act - s0), beda: lines.filter((l) => l.diff !== 0).length, unc: lines.filter((l) => l.unc).length, err, wmsTot, skip };
}
/* ringkasan satu DC yang sudah tersimpan */
export function summary(c: Pick<DcCheck, "lines" | "qad">) {
  const sys = c.qad !== undefined && c.qad !== null ? r6(+c.qad || 0) : r6(c.lines.reduce((a, l) => a + (+l.sys || 0), 0)), act = r6(c.lines.reduce((a, l) => a + (+l.act || 0), 0));
  return { sys, act, diff: r6(act - sys), beda: c.lines.filter((l) => diffOf(l) !== 0).length };
}
/* perlu adjustment = ada lokasi dengan selisih, belum ditandai di-upload, tidak dibatalkan */
export const needsAdj = (c: DcCheck) => !c.del && !c.sup && !c.up && summary(c).beda > 0;
/* baris adjustment per lokasi; semuanya tipe "stock" (item benar, qty beda → Keterangan ketS) */
export const dcEntries = (list: DcCheck[]): [string, AdjEntry][] =>
  list.flatMap((c) => c.lines.filter((l) => diffOf(l) !== 0).map((l): [string, AdjEntry] => [l.rack, { type: "stock", rows: [{ sku: c.sku, sys: +l.sys, act: +l.act }] }]));
export const dcBuild = (list: DcCheck[], C: ReturnType<typeof conf>["adj"], t = new Date()) => buildFrom(dcEntries(list), C, t);
/* gabungkan salinan lokal dan data bersama: id sama → yang `m`-nya lebih baru menang; yang dibatalkan dibuang */
export function mergeDc(...lists: (DcCheck[] | undefined)[]): DcCheck[] {
  const m = new Map<string, DcCheck>();
  for (const l of lists) for (const c of l || []) { const o = m.get(c.id); if (!o || (+c.m || 0) >= (+o.m || 0)) m.set(c.id, c); }
  return [...m.values()].filter((c) => !c.del).sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0));
}
export function validDc(x: any): x is DcCheck {
  return !!x && typeof x.id === "string" && typeof x.t === "string" && !isNaN(Date.parse(x.t)) && typeof x.sku === "string" && x.sku !== "" && Array.isArray(x.lines)
    && x.lines.every((l: any) => l && typeof l.rack === "string" && Number.isFinite(+l.sys) && Number.isFinite(+l.act));
}

/* ---- siklus bulanan ----
   Siklus DC = satu bulan kalender. Satu item cukup di-DC sekali per siklus; DC ulang pada bulan yang sama MENGGANTIKAN yang lama (yang lama tetap tersimpan, ditandai "digantikan",
   tidak masuk rekap maupun antrean adjustment). Rekap memakai hasil terbaru tiap item. */
export const monthKey = (t: number | string | Date) => ymd(t).slice(0, 7);
export const monthLabel = (k: string) => new Date(k + "-15T12:00:00").toLocaleDateString("id-ID", { month: "long", year: "numeric" });
export const shiftMonth = (k: string, n: number) => { const [y, m] = k.split("-").map(Number); return monthKey(new Date(y, m - 1 + n, 15)); };
/* sisa hari siklus (termasuk hari ini) */
export const daysLeft = (now = new Date()) => new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
export type DcState = "ok" | "lokasi" | "selisih";
/* selisih = total fisik ≠ QAD; lokasi = total sama tetapi ada lokasi yang berbeda; ok = semua cocok */
export const stateOf = (c: Pick<DcCheck, "lines" | "qad">): DcState => { const s = summary(c); return s.diff !== 0 ? "selisih" : s.beda > 0 ? "lokasi" : "ok"; };
/* DC yang masih berlaku di bulan itu: tidak dibatalkan, tidak digantikan; bila item sama muncul lagi, yang terbaru */
export function liveIn(list: DcCheck[], key: string): DcCheck[] {
  const m = new Map<string, DcCheck>();
  for (const c of list) { if (c.del || c.sup || monthKey(c.t) !== key) continue; const o = m.get(c.sku); if (!o || c.t > o.t) m.set(c.sku, c); }
  return [...m.values()];
}
export interface DcRecap { key: string; items: DcCheck[]; n: number; ok: number; lokasi: number; selisih: number; plus: number; minus: number; net: number; abs: number; perPic: { pic: string; name: string; n: number; selisih: number; net: number }[] }
export function recap(list: DcCheck[], key: string): DcRecap {
  const items = liveIn(list, key).sort((a, b) => Math.abs(summary(b).diff) - Math.abs(summary(a).diff) || (a.item < b.item ? -1 : 1));
  let ok = 0, lokasi = 0, selisih = 0, plus = 0, minus = 0; const pp = new Map<string, DcRecap["perPic"][number]>();
  for (const c of items) {
    const st = stateOf(c), d = summary(c).diff; if (st === "ok") ok++; else if (st === "lokasi") lokasi++; else selisih++;
    if (d > 0) plus = r6(plus + d); else if (d < 0) minus = r6(minus + d);
    const e = pp.get(c.pic) || { pic: c.pic, name: c.name, n: 0, selisih: 0, net: 0 }; e.n++; if (st === "selisih") e.selisih++; e.net = r6(e.net + d); pp.set(c.pic, e);
  }
  return { key, items, n: items.length, ok, lokasi, selisih, plus, minus, net: r6(plus + minus), abs: r6(plus - minus), perPic: [...pp.values()].sort((a, b) => (a.name < b.name ? -1 : 1)) };
}
/* DC terbaru item ini pada bulan itu (untuk peringatan "sudah di-DC bulan ini") */
export const lastOf = (list: DcCheck[], sku: string, key: string) => liveIn(list, key).find((c) => c.sku === sku);
export const dcSummary = summary;
