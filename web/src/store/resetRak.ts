/* Reset Rak (Admin): rak yang sudah selesai SO dikembalikan ke "belum SO" supaya dihitung ulang, bersyarat (bukan menunggu jadwal).
   Hasil lama TIDAK dibuang: (1) yang belum disimpan otomatis disimpan lebih dulu (Simpan SO atas nama Admin) sehingga file adjustment-nya ada,
   (2) entri pembatalan menandai id hasil lama (rs:1) sehingga tetap ikut di simpanan lamanya, (3) riwayat dan log tidak dihapus. */
import type { Entry } from "../lib/types.ts";
import { curDone, cycle, allRacks, me, saves } from "../domain/derive.ts";
import { rid } from "../lib/util.ts";
import { D, S, emit, repaint, save } from "./state.ts";
import { flush } from "./sync.ts";
import { ask, notify } from "./ui.ts";

export const RS = { sel: new Set<string>(), q: "", area: "", st: "all" as "all" | "baru" | "simpan" };
export const rsToggle = (c: string, on: boolean) => { if (on) RS.sel.add(c); else RS.sel.delete(c); repaint(); };
export const rsMany = (codes: string[], on: boolean) => { codes.forEach((c) => (on ? RS.sel.add(c) : RS.sel.delete(c))); repaint(); };
export const rsClear = () => { RS.sel.clear(); repaint(); };

export async function resetRak() {
  const p = me(); if (p?.role !== "admin") return;
  const done0 = curDone(), codes = [...RS.sel].filter((c) => done0[c]); if (!codes.length) { notify("in", "Belum ada rak dipilih", { detail: "Centang rak yang sudah selesai SO.", key: "rst" }); return; }
  const saved0 = new Set(saves().flatMap((m) => m.ids || [])), baru0 = codes.filter((c) => !saved0.has(done0[c].e.id)), areas0 = [...new Set(codes.map((c) => allRacks()[c]?.area || done0[c].e.area))];
  const teks = `Reset ${codes.length} rak untuk SO ulang?\n\n• Rak kembali "belum SO" dan bisa dihitung lagi.\n• Hasil sebelumnya tetap tersimpan: ${baru0.length ? `${baru0.length} rak yang belum disimpan otomatis disimpan atas namamu (Simpan SO), ` : ""}file adjustment-nya tetap bisa diunduh di Adjustment.\n• ${baru0.length ? "Setelah itu, data" : "Data"} WMS area ${areas0.join(", ")} perlu di-import ulang (tarikan terbaru) sebelum rak dihitung lagi. Bila file lama belum di-upload ke WMS, upload dulu.\n• Progres dan KPI rak ini turun sampai SO ulang selesai.`;
  if (!(await ask(teks, { ok: "Reset rak", danger: true }))) return;
  /* data bisa berubah selama dialog terbuka: hitung ulang dari keadaan terbaru */
  const done = curDone(), pilih = codes.filter((c) => done[c]); if (!pilih.length) { notify("in", "Tidak ada yang direset", { detail: "Rak yang dipilih sudah tidak berstatus selesai.", key: "rst" }); return; }
  const saved = new Set(saves().flatMap((m) => m.ids || [])), baru = pilih.map((c) => done[c].e).filter((e) => !saved.has(e.id));
  let t = Date.now(); const mk = (e: Partial<Entry> & Pick<Entry, "a" | "rack" | "area" | "rows">) => Object.assign({ id: D.dev + "-" + rid(), t: new Date(t++).toISOString(), pic: p.id, name: p.name, s: 0 }, e) as Entry;
  const out: Entry[] = [];
  if (baru.length) {
    const upd: Record<string, number> = {}; baru.forEach((e) => { const a = allRacks()[e.rack]?.area || e.area; if (a) upd[a] = D.rackUpd[a] || 1; });
    out.push(mk({ a: "simpan", rack: "", area: "", rows: [], ids: baru.map((e) => e.id), upd }));
  }
  const from = cycle().start;
  pilih.forEach((c) => out.push(mk({ a: "batal", rack: c, area: allRacks()[c]?.area || done[c].e.area, rows: [], from, rs: 1, ids: [done[c].e.id] })));
  S.batch = ""; D.log.push(...out); RS.sel.clear(); emit(); save(true); flush();
  notify("ok", `${pilih.length} rak direset`, { detail: `${baru.length ? `${baru.length} hasil lama disimpan otomatis · ` : ""}import data WMS terbaru, lalu SO ulang di tab Rak`, key: "rst", ms: 9000 });
}
