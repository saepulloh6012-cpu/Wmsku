/* DC (Daily Check). Murni hitungan, tanpa DOM/penyimpanan, supaya bisa dites langsung (tests/dc.mjs).
   Aturan:
   - QAD = total stok WMS item itu di SEMUA lokasi pada data hasil import. Fisik = jumlah hitungan di semua lokasi.
   - Lokasi WMS yang menyimpan item tetapi tidak dihitung dianggap 0 (fisik kosong); pengguna diminta mengonfirmasi sebelum menyimpan.
   - Adjustment dibuat per lokasi: Qty = fisik − stok WMS lokasi itu (− / +), pada berkas Stock yang sama dengan SO rak (template WMS tidak berubah).
     Lokasi tanpa selisih tidak ditulis. Selisih total 0 tetapi lokasi berbeda tetap menghasilkan baris (+/−) karena stok WMS dicatat per lokasi. */
import type { DcCheck, DcLine, Rack } from "../lib/types.ts";
import { buildFrom, type AdjEntry } from "./adjust.ts";
import type { conf } from "./derive.ts";
import { r6 } from "../lib/util.ts";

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
export interface DcCalc { lines: DcCalcLine[]; sys: number; act: number; diff: number; beda: number; unc: number; err: string }
/* val kosong ("") = belum dihitung. Lokasi dobel / jumlah tidak valid dilaporkan lewat err (berisi pesan pertama); lines tetap diisi supaya tampilan hidup. */
export function calc(wms: Record<string, number>, rows: DcRowIn[], allRacks: Record<string, unknown> = {}): DcCalc {
  const seen = new Set<string>(); let err = "";
  const lines: DcCalcLine[] = rows.map((r) => {
    const rack = rackKey(r.rack), s = String(r.val ?? "").trim().replace(",", "."), unc = s === "", act = unc ? 0 : Number(s);
    if (!rack) err ||= "Isi kode lokasi.";
    else if (seen.has(rack)) err ||= `Lokasi ${rack} dobel.`; else seen.add(rack);
    if (!unc && !(Number.isFinite(act) && act >= 0)) err ||= `Jumlah di lokasi ${rack || "?"} tidak valid.`;
    const sys = wms[rack] || 0, a = Number.isFinite(act) && act >= 0 ? r6(act) : 0;
    return { rack, sys, act: a, diff: r6(a - sys), unc, known: rack in allRacks };
  });
  /* lokasi WMS yang belum ada barisnya ikut ditampilkan sebagai belum dihitung */
  Object.entries(wms).forEach(([rack, sys]) => { if (!seen.has(rack)) lines.push({ rack, sys, act: 0, diff: r6(-sys), unc: true, known: true }); });
  const sys = r6(Object.values(wms).reduce((a, b) => a + b, 0)), act = r6(lines.reduce((a, l) => a + l.act, 0));
  return { lines, sys, act, diff: r6(act - sys), beda: lines.filter((l) => l.diff !== 0).length, unc: lines.filter((l) => l.unc).length, err };
}
/* ringkasan satu DC yang sudah tersimpan */
export function summary(c: Pick<DcCheck, "lines">) {
  const sys = r6(c.lines.reduce((a, l) => a + (+l.sys || 0), 0)), act = r6(c.lines.reduce((a, l) => a + (+l.act || 0), 0));
  return { sys, act, diff: r6(act - sys), beda: c.lines.filter((l) => diffOf(l) !== 0).length };
}
/* perlu adjustment = ada lokasi dengan selisih, belum ditandai di-upload, tidak dibatalkan */
export const needsAdj = (c: DcCheck) => !c.del && !c.up && summary(c).beda > 0;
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
