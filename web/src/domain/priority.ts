/* Prioritas SO (risk-based): urutan rak yang paling layak dihitung lebih dulu, supaya tenaga SO terbatas dipakai di rak yang paling berisiko menimbulkan selisih stok.
   Murni baca dari hasil SO dan master rak; tidak mengubah data. Skor 0-100, empat faktor (bobot tetap, lihat W):
   - Selisih pada SO terakhir (35)  : SO terakhir rak ini tidak sesuai.
   - Berulang (25)                  : jumlah SO tidak sesuai dalam 180 hari terakhir (3 kali atau lebih = penuh).
   - Lama tidak dihitung (25)       : belum pernah SO = penuh; selain itu naik linear sampai 60 hari.
   - Volume stok (15)               : total qty sistem rak dibanding rak terbesar dalam cakupan.
   Tingkat: Tinggi >= 60, Sedang 35-59, Rendah < 35. SO yang dibatalkan tidak dihitung; Reset Rak (rs) mempertahankan hasil lamanya sebagai riwayat. */
import type { Entry } from "../lib/types.ts";
import { allRacks, entries, owner, visibleAreas } from "./derive.ts";
import { causeOf } from "./accuracy.ts";
import { nat } from "../lib/util.ts";

export const W = { selisih: 35, berulang: 25, lama: 25, volume: 15 } as const, DAY = 86400000, WINDOW = 180, STALE = 60;
export type Tier = "tinggi" | "sedang" | "rendah";
export interface Prio { code: string; area: string; pic: string; score: number; tier: Tier; reasons: string[]; last: number; days: number | null; lastMis: boolean; nMis: number; qty: number }
export const tierOf = (s: number): Tier => (s >= 60 ? "tinggi" : s >= 35 ? "sedang" : "rendah");
const mis = (e: Entry) => e.rows.some((r) => causeOf(r) !== null);

export function priorities(now = Date.now()): Prio[] {
  const hist: Record<string, Entry[]> = {};
  for (const e of entries()) { /* entries() sudah berurutan waktu */
    if (e.a === "ok") (hist[e.rack] = hist[e.rack] || []).push(e);
    else if (e.a === "batal" && !e.rs && hist[e.rack]) { const from = +(e.from as number) || 0; hist[e.rack] = hist[e.rack].filter((x) => Date.parse(x.t) < from); }
  }
  const vis = new Set(visibleAreas()), racks = allRacks(), list = Object.entries(racks).filter(([, r]) => vis.has(r.area));
  const qty = (c: string) => racks[c].items.reduce((s, i) => s + Math.max(0, +i.q || 0), 0), maxQ = Math.max(1, ...list.map(([c]) => qty(c)));
  return list.map(([code, r]) => {
    const h = hist[code] || [], last = h.length ? Date.parse(h[h.length - 1].t) : 0, lastMis = !!h.length && mis(h[h.length - 1]);
    const nMis = h.filter((e) => now - Date.parse(e.t) <= WINDOW * DAY && mis(e)).length, days = last ? Math.max(0, Math.floor((now - last) / DAY)) : null, q = qty(code);
    const sc = { selisih: lastMis ? W.selisih : 0, berulang: (Math.min(nMis, 3) / 3) * W.berulang, lama: days === null ? W.lama : (Math.min(days, STALE) / STALE) * W.lama, volume: (q / maxQ) * W.volume };
    const score = Math.round(sc.selisih + sc.berulang + sc.lama + sc.volume), reasons: string[] = [];
    if (lastMis) reasons.push("Selisih pada SO terakhir");
    if (nMis >= 2) reasons.push(`Berulang ${nMis}× dalam ${WINDOW} hari`);
    if (days === null) reasons.push("Belum pernah di-SO"); else if (days >= 30) reasons.push(`${days} hari belum dihitung`);
    if (q / maxQ >= 0.6) reasons.push("Volume stok besar");
    return { code, area: r.area, pic: owner(r.area)?.name || "Tanpa PIC", score, tier: tierOf(score), reasons, last, days, lastMis, nMis, qty: q };
  }).sort((a, b) => b.score - a.score || nat(a.code, b.code));
}
