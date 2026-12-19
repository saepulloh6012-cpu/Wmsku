/* Rekonsiliasi SPM (WMS vs QAD): Admin mengimpor dua file, hasil dipecah per tanggal dan disimpan (lokal + data bersama `so_recon/{tanggal}`).
   Supervisor hanya melihat. Logika hitung ada di domain/recon.ts. */
import type { ReconDay } from "../lib/types.ts";
import { mergeRecon, match, splitDays, summarize, pctText, stOf, gapOf, parseQad, parseWms, type ParseRes, type Parsed } from "../domain/recon.ts";
import { me, role } from "../domain/derive.ts";
import { txt } from "../domain/parse.ts";
import { today } from "../lib/util.ts";
import { D, R, S, emit, repaint, save } from "./state.ts";
import { ask, notify } from "./ui.ts";
import { flush } from "./sync.ts";
import { XLSX_MSG, loadXlsx, saveFile, sheetFile } from "./files.ts";

export const reconAll = (): ReconDay[] => mergeRecon(D.recon, R.recon);

/* ---- impor (sebelum disimpan): dua file dibaca dulu, ditampilkan ringkasannya, baru dicocokkan saat Admin menekan Cocokkan ---- */
export interface Pick { name: string; data: Parsed }
export const RC = { qad: null as Pick | null, wms: null as Pick | null, err: { qad: "", wms: "" }, open: false, day: "", q: "", only: true, busy: false };
const gagal = (k: "qad" | "wms", m: string) => { RC[k] = null; RC.err[k] = m; repaint(); };

/* baca file Excel/CSV dan coba setiap lembar sampai ada yang cocok dengan jenis file (satu workbook boleh memuat kedua lembar) */
async function bacaFile(f: File, parse: (rows: unknown[][]) => ParseRes): Promise<ParseRes> {
  if (/\.xlsx?$/i.test(f.name)) {
    const X = await loadXlsx(), buf = await f.arrayBuffer(), w = X.read(buf, { type: "array", cellDates: false });
    let err = "";
    for (const n of w.SheetNames) { const r = parse(X.utils.sheet_to_json(w.Sheets[n], { header: 1, defval: "" })); if (r.ok) return r; err ||= r.err; }
    return { ok: false, err: err || "File kosong." };
  }
  return parse(txt(await f.text()));
}
export async function pickRecon(k: "qad" | "wms", f?: File) {
  if (!f || role() !== "admin") return;
  RC.err[k] = ""; RC.busy = true; repaint();
  try {
    const r = await bacaFile(f, k === "qad" ? parseQad : parseWms);
    if (!r.ok) gagal(k, r.err);
    else if (!r.data.rows.length) gagal(k, "Tidak ada baris dengan nomor SPM di file ini.");
    else RC[k] = { name: f.name, data: r.data };
  } catch (e: any) { gagal(k, e?.xlsx ? XLSX_MSG : "File tidak bisa dibaca."); }
  RC.busy = false; repaint();
}
export function clearRecon() { RC.open = false; RC.qad = RC.wms = null; RC.err = { qad: "", wms: "" }; repaint(); }
/* hasil pencocokan dari dua file yang sudah dibaca (untuk pratinjau dan simpan) */
export function reconPreview() {
  if (!RC.qad || !RC.wms) return null;
  const rows = match(RC.wms.data.rows, RC.qad.data.rows), days = splitDays(rows, today());
  return { days, sum: summarize(rows), tanpaSpm: RC.qad.data.tanpaSpm, tanpaSpmQty: RC.qad.data.tanpaSpmQty };
}
export async function saveRecon() {
  const p = me(), pv = reconPreview(); if (role() !== "admin" || !p || !pv) return;
  const tgl = Object.keys(pv.days).sort(), ada = tgl.filter((d) => reconAll().some((x) => x.date === d));
  const msg = `Simpan hasil rekonsiliasi ${tgl.length} tanggal (${pv.sum.n} SPM, ${pv.sum.ok} sesuai)?`
    + (ada.length ? `\n\nTanggal ${ada.join(", ")} sudah pernah diimpor. Hasil lama untuk tanggal itu akan DIGANTIKAN.` : "")
    + (pv.tanpaSpm ? `\n\n${pv.tanpaSpm} baris QAD (${pv.tanpaSpmQty} Btg) tidak punya nomor SPM, jadi tidak ikut dicocokkan.` : "");
  if (!(await ask(msg, { ok: "Simpan", danger: ada.length > 0 }))) return;
  const now = Date.now(), baru: ReconDay[] = tgl.map((d) => ({ id: d, date: d, rows: pv.days[d], by: p.name, t: new Date(now).toISOString(), m: Math.max(now, ...reconAll().filter((x) => x.id === d).map((x) => (+x.m || 0) + 1)), s: 0 }));
  D.recon = [...(D.recon || []).filter((x) => !tgl.includes(x.id)), ...baru];
  RC.open = false; RC.qad = RC.wms = null; RC.err = { qad: "", wms: "" }; RC.day = tgl[tgl.length - 1];
  emit(); save(true); flush();
  notify("ok", "Rekonsiliasi tersimpan", { detail: `${tgl.length} tanggal · ${pv.sum.n} SPM · ${pctText(pv.sum.kpi)} sesuai`, key: "recon" });
}
/* unduh hasil satu tanggal: urut dengan yang tidak sesuai di atas */
export async function dlRecon(date: string) {
  const d = reconAll().find((x) => x.date === date); if (!d) return;
  const lb = { ok: "Sesuai", selisih: "Selisih", wms: "Hanya di WMS", qad: "Hanya di QAD" };
  const rows = [...d.rows].sort((a, b) => (stOf(a) === "ok" ? 1 : 0) - (stOf(b) === "ok" ? 1 : 0) || (a.s < b.s ? -1 : 1)).map((r) => [r.s, r.c || "", r.w ?? "", r.q ?? "", gapOf(r), lb[stOf(r)]]);
  return saveFile(`rekonsiliasi_SPM_${date}.xlsx`, await sheetFile(["No SPM", "Pelanggan", "Qty WMS", "Qty QAD", "Selisih (QAD-WMS)", "Status"], rows, date));
}
export const setRcDay = (d: string) => { RC.day = d; repaint(); };
export { S };
