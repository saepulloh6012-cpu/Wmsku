/* DC (Daily Check): draf hitungan, simpan, tandai upload, dan berkas adjustment. Logika hitung ada di domain/dc.ts. */
import type { DcCheck } from "../lib/types.ts";
import { HEAD } from "../domain/adjust.ts";
import { checkAdj } from "../domain/adjCheck.ts";
import { calc, dcBuild, lastOf, mergeDc, monthKey, monthLabel, needsAdj, recap, stateOf, summary, wmsOf, rackKey } from "../domain/dc.ts";
import { allRacks, conf, me, role } from "../domain/derive.ts";
import { adjXlsx, verifyXlsx } from "../lib/xlsxAdj.ts";
import { rid, today } from "../lib/util.ts";
import { D, DEMO, R, S, emit, repaint, save } from "./state.ts";
import { ask, info, notify } from "./ui.ts";
import { knownItems } from "./rack.ts";
import { flush } from "./sync.ts";
import { freshOrReload, saveFile, sheetFile } from "./files.ts";

/* ---- draf (bertahan saat pindah halaman / muat ulang) ---- */
export interface DcDraft { sku: string; item: string; qad: string; rows: { rack: string; val: string; wms: boolean }[] }
const DK = DEMO ? "so_dc_draft_demo" : "so_dc_draft";
const loadDraft = (): DcDraft | null => { try { const d = JSON.parse(localStorage.getItem(DK) as string); return d && typeof d.sku === "string" && Array.isArray(d.rows) ? { ...d, qad: typeof d.qad === "string" ? d.qad : "" } : null; } catch { return null; } };
export const DR: { d: DcDraft | null } = { d: loadDraft() };
const keep = () => { try { if (DR.d) localStorage.setItem(DK, JSON.stringify(DR.d)); else localStorage.removeItem(DK); } catch { /* abaikan */ } };

export const dcReady = () => Object.keys(D.racks).length > 0;
export const dcAll = (): DcCheck[] => mergeDc(D.dc, R.dc);
/* versi data WMS saat ini: berubah bila data rak diimpor ulang (dipakai menandai DC yang acuannya sudah usang) */
export const wmsVersion = () => Math.max(0, ...Object.values(D.rackUpd).map((v) => +v || 0));
export const dcStale = (c: DcCheck) => !!c.w && c.w !== wmsVersion();
export const dcWms = () => (DR.d ? wmsOf(D.racks, DR.d.sku) : {});
export const dcCalc = () => (DR.d ? calc(dcWms(), DR.d.rows, allRacks(), DR.d.qad) : null);

export async function startDc() {
  if (!me() || me()!.role === "supervisor") return;
  if (!dcReady()) { await info("Data WMS belum ada. Import data WMS dulu (menu Data), supaya hasil DC punya acuan stok sistem."); return; }
  if (DR.d && !(await ask(`Ada DC yang belum disimpan (${DR.d.item}). Mulai DC baru dan buang yang itu?`, { ok: "Buang, mulai baru", danger: true }))) return;
  const list = knownItems(new Set());
  const r = await ask("Pilih item yang akan di-DC.", { pick: list, ok: "Ketik manual" });
  if (r === null) return;
  let sku = typeof r === "string" ? r : "";
  if (!sku) { sku = ((await ask("Ketik Kode Item yang akan di-DC", { input: "text", ok: "Mulai" })) || "").trim(); if (!sku) return; }
  const item = list.find(([c]) => c === sku)?.[1] || D.names[sku] || "(item di luar data)";
  const prev = lastOf(dcAll(), sku, monthKey(Date.now()));
  if (prev && !(await ask(`${item} sudah di-DC bulan ini oleh ${prev.name} (${summary(prev).diff ? "selisih " + summary(prev).diff : "sesuai"}).\nDC ulang akan MENGGANTIKAN hasil sebelumnya di rekap bulan ini.`, { ok: "DC ulang", danger: true }))) return;
  const wms = wmsOf(D.racks, sku), racks = Object.keys(wms);
  /* QAD diketik manual; usulan awal = total stok WMS item ini (bisa diubah). Rak dipilih sendiri oleh pengguna. */
  const tot = racks.reduce((a, k) => a + wms[k], 0);
  DR.d = { sku, item, qad: racks.length ? String(Math.round(tot * 1e6) / 1e6) : "", rows: [] }; keep(); S.msg = ""; repaint();
}
const upd = (f: (d: DcDraft) => void) => { if (!DR.d) return; f(DR.d); keep(); repaint(); };
export const setDcQad = (v: string) => upd((d) => { d.qad = v; });
export const addDcRack = (rack: string) => upd((d) => { if (!d.rows.some((r) => r.rack === rack)) d.rows.push({ rack, val: "", wms: true }); });
export const setDcVal = (i: number, v: string) => upd((d) => { if (d.rows[i]) d.rows[i].val = v; });
export const setDcRack = (i: number, v: string) => upd((d) => { if (d.rows[i] && !d.rows[i].wms) d.rows[i].rack = v; });
export const addDcRow = () => { upd((d) => { d.rows.push({ rack: "", val: "", wms: false }); }); setTimeout(() => (document.querySelector("[data-dc-new]:last-of-type") as HTMLInputElement | null)?.focus(), 50); };
export const delDcRow = (i: number) => upd((d) => { if (d.rows[i]) d.rows.splice(i, 1); });
export async function cancelDc() {
  if (!DR.d) return;
  if ((DR.d.rows.some((r) => r.val !== "") || DR.d.qad !== "") && !(await ask("Buang hitungan DC ini? Isian yang sudah diketik hilang.", { ok: "Buang", danger: true }))) return;
  DR.d = null; keep(); repaint();
}
export async function saveDc() {
  const d = DR.d, p = me(); if (!d || !p || p.role === "supervisor") return;
  const c = dcCalc()!; if (c.err) { notify("er", "Belum bisa disimpan", { detail: c.err, key: "dc" }); return; }
  if (!c.lines.some((l) => !l.unc)) { notify("er", "Belum ada hitungan", { detail: "Pilih rak, lalu isi jumlah fisiknya. Ketuk Kosong bila rak itu memang tidak ada barangnya.", key: "dc" }); return; }
  const asing = c.lines.filter((l) => !l.known).map((l) => l.rack);
  if (asing.length && !(await ask(`Lokasi ini tidak ada di data WMS: ${asing.join(", ")}.\nTetap dipakai? Stok sistemnya dianggap 0, jadi hasilnya + (tambah stok).`, { ok: "Tetap pakai" }))) return;
  const unc = c.lines.filter((l) => l.unc);
  const fmt = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
  const pesan = `Simpan DC ${d.item}?\nFisik ${c.act} · QAD ${c.sys} · Selisih ${fmt(c.diff)}${c.beda ? ` · ${c.beda} lokasi beda` : ""}.`
    + (unc.length ? `\n\n${unc.length} rak dipilih tapi jumlahnya kosong, dianggap 0: ${unc.map((l) => l.rack).join(", ")}.` : "")
    + (c.sys !== c.wmsTot && c.wmsTot ? `\n\nQAD yang diketik (${c.sys}) beda dari total stok WMS (${c.wmsTot}).` : "");
  if (!(await ask(pesan, { ok: "Simpan DC" }))) return;
  if (DR.d !== d) return;
  const x: DcCheck = { id: D.dev + "-" + rid(), t: new Date().toISOString(), pic: p.id, name: p.name, sku: d.sku, item: d.item, qad: c.sys, lines: c.lines.map((l) => ({ rack: l.rack, sys: l.sys, act: l.act })), w: wmsVersion(), m: Date.now(), s: 0 };
  const lama = dcAll().filter((y) => y.sku === x.sku && !y.del && !y.sup && !y.up && monthKey(y.t) === monthKey(x.t)).map((y) => y.id);
  (D.dc ||= []).push(x); DR.d = null; keep(); emit(); save(true); flush();
  lama.forEach((id) => ubah(id, (n) => { n.sup = x.id; })); /* DC ulang bulan ini menggantikan yang lama (yang sudah di-upload tetap berlaku) */
  notify("ok", c.diff || c.beda ? "DC tersimpan, ada selisih" : "DC tersimpan, sesuai", { detail: `${d.item} · Fisik ${c.act} · QAD ${c.sys}`, key: "dc" });
}
/* ubah satu DC yang sudah ada (tanda upload / pembatalan) lalu kirim */
function ubah(id: string, f: (c: DcCheck) => void) {
  const c = dcAll().find((x) => x.id === id); if (!c) return;
  const n: DcCheck = JSON.parse(JSON.stringify(c)); f(n); n.m = Math.max(Date.now(), (+c.m || 0) + 1); n.s = 0;
  D.dc = (D.dc || []).filter((y) => y.id !== id); D.dc.push(n); emit(); save(true); flush();
}
export async function hapusDc(id: string) {
  const c = dcAll().find((x) => x.id === id), p = me(); if (!c || !p) return;
  if (!(role() === "admin" || (c.pic === p.id && !c.up))) return;
  if (!(await ask(`Batalkan DC ${c.item}?${c.up ? "\nDC ini sudah ditandai di-upload ke WMS." : ""}`, { ok: "Batalkan DC", danger: true }))) return;
  ubah(id, (n) => { n.del = 1; }); notify("in", "DC dibatalkan", { detail: c.item, key: "dc" });
}
export async function tandaiDc(ids: string[], un = false) {
  if (role() !== "admin" || !ids.length) return;
  if (!(await ask(un ? `Batalkan tanda "sudah di-upload" untuk ${ids.length} DC?` : `Tandai ${ids.length} DC SUDAH di-upload ke WMS? Setelah ditandai, DC ini tidak ikut diunduh lagi.`, { ok: un ? "Batalkan tanda" : "Ya, sudah di-upload" }))) return;
  ids.forEach((id) => ubah(id, (n) => { if (un) delete n.up; else n.up = Date.now(); }));
  notify("ok", un ? "Tanda dibatalkan" : "Ditandai sudah di-upload", { detail: `${ids.length} DC`, key: "dc" });
}
/* ---- berkas adjustment DC (template, pemeriksaan kontrak, dan verifikasi sama dengan berkas SO) ---- */
export const dcPending = () => dcAll().filter(needsAdj);
async function siap(list: DcCheck[]) {
  if (role() !== "admin" || !list.length || !(await freshOrReload())) return null;
  const usang = list.filter(dcStale);
  if (usang.length && !(await ask(`${usang.length} DC dibuat sebelum data WMS diperbarui, jadi stok sistem acuannya bisa sudah berubah:\n${usang.slice(0, 5).map((c) => c.item).join(", ")}${usang.length > 5 ? ", …" : ""}.\n\nTetap buat berkas adjustment?`, { ok: "Tetap buat", danger: true }))) return null;
  const b = dcBuild(list, conf().adj), masalah = checkAdj(b.st, b.bad);
  if (masalah.length) { notify("er", "Berkas adjustment TIDAK dibuat", { detail: `${masalah.length} masalah. ${masalah.slice(0, 3).join("; ")}${masalah.length > 3 ? "; …" : ""}`, key: "file" }); return null; }
  return b.st.length ? b.st : null;
}
export async function dlDc(list: DcCheck[]) {
  const a = await siap(list); if (!a) return;
  const buf = adjXlsx(HEAD, a), salah = verifyXlsx(buf, HEAD, a);
  if (salah.length) { console.error("verifikasi berkas gagal", salah); notify("er", "Berkas adjustment TIDAK dibuat", { detail: `Pemeriksaan isi berkas gagal (${salah[0]}). Muat ulang aplikasi lalu coba lagi.`, key: "file" }); return; }
  return saveFile(`adjust_stock_DC_${today()}.xlsx`, buf);
}
export async function copyDc(list: DcCheck[]): Promise<string | null> {
  const a = await siap(list); if (!a) return null;
  const tgl = today().split("-").reverse().join("/"), tx = [HEAD, ...a.map((r) => { const c = r.slice(); c[0] = tgl; return c; })].map((r) => r.join("\t")).join("\n");
  try { await navigator.clipboard.writeText(tx); notify("ok", "Tersalin", { detail: `DC · ${a.length} baris`, key: "copy" }); return null; }
  catch { notify("wa", "Salin manual", { detail: "Tekan lama teksnya, lalu pilih Salin.", key: "copy" }); return tx; }
}
export { summary, rackKey };

/* ---- rekap bulanan ---- */
export const dcRecap = (key: string, pic?: string) => recap(dcAll().filter((c) => !pic || c.pic === pic), key);
export async function dlRecap(key: string, pic?: string) {
  const r = dcRecap(key, pic); if (!r.n) return;
  const st = { ok: "Sesuai", lokasi: "Lokasi beda", selisih: "Selisih" };
  const rows = r.items.map((c) => { const m = summary(c); return [c.sku, c.item, m.sys, m.act, m.diff, st[stateOf(c)], c.name, new Date(c.t).toLocaleDateString("id-ID"), c.lines.filter((l) => l.act !== l.sys).map((l) => `${l.rack} ${l.sys}→${l.act}`).join("; ")]; });
  return saveFile(`rekap_DC_${key}.xlsx`, await sheetFile(["Kode Item", "Nama Item", "QAD", "Fisik", "Selisih", "Status", "PIC", "Tanggal", "Lokasi beda"], rows, monthLabel(key).slice(0, 31)));
}
