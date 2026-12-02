/* Excel dan unduhan. Berkas adjustment ditulis sendiri mengikuti template WMS (lib/xlsxAdj.ts); SheetJS dari CDN untuk impor dan berkas lain. */
import { HEAD, NM, build, type AdjFile } from "../domain/adjust.ts";
import { dq, entries, me, pname, role, scope } from "../domain/derive.ts";
import { today } from "../lib/util.ts";
import { adjXlsx } from "../lib/xlsxAdj.ts";
import { freshRecently, isOutdated } from "../lib/version.ts";
import { D, R, S, emit } from "./state.ts";
import { UI, ask, notify } from "./ui.ts";

export const xlsx = (): any => (globalThis as any).XLSX;
export const XLSX_MSG = "Library Excel belum termuat. Periksa koneksi internet, lalu coba lagi.";
/* SheetJS (±900 KB) dimuat saat dibutuhkan, bukan di <head> (dulu memblokir render awal). Dicoba 2x; hasilnya di-cache oleh browser. */
const XLSX_URL = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
let xlP: Promise<any> | null = null;
const XLSX_TIMEOUT = 20000;
export function loadXlsx(): Promise<any> {
  if (xlsx()) return Promise.resolve(xlsx()); if (xlP) return xlP;
  const once = () => new Promise<any>((ok, no) => { const s = document.createElement("script"); s.src = XLSX_URL; s.async = true; const gagal = () => { clearTimeout(t); s.remove(); no(new Error("xlsx")); }, t = setTimeout(gagal, XLSX_TIMEOUT); s.onload = () => { clearTimeout(t); if (xlsx()) ok(xlsx()); else gagal(); }; s.onerror = gagal; document.head.appendChild(s); });
  return (xlP = once().catch(() => new Promise((r) => setTimeout(r, 1500)).then(once)).catch(() => { xlP = null; const e: any = new Error(XLSX_MSG); e.xlsx = true; throw e; }));
}
/* panggil saat halaman yang akan mengunduh/mengimpor Excel dibuka, agar library sudah siap saat tombol diketuk */
/* panggil saat halaman unduhan dibuka: cek versi lebih dulu, supaya ketukan Unduh langsung membuat berkas (tanpa jeda jaringan) */
export function warmFresh() { if (!freshRecently()) void isOutdated(); }
export function warmXlsx() { if (xlsx() || xlP) return; const f = (globalThis as any).requestIdleCallback || ((g: () => void) => setTimeout(g, 800)); f(() => { loadXlsx().catch(() => {}); }); }
const MIME: Record<string, string> = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", json: "application/json" };
export async function sheetFile(head: string[], rows: unknown[][], name: string) {
  const X = await loadXlsx(), ws = X.utils.aoa_to_sheet([head, ...rows]);
  ws["!cols"] = head.map(() => ({ wch: 18 }));
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, name); return X.write(wb, { bookType: "xlsx", type: "array" });
}
/* di luar host Claude (R.dl tidak ada): unduh lewat Blob + anchor; berjalan sinkron */
const gagalSimpan = (nama: string) => notify("er", "Gagal menyimpan file", { detail: nama, key: "file" });
/* iPhone/iPad (termasuk aplikasi di layar utama): unduhan lewat tautan sering tidak berbuat apa-apa, tetapi lembar Bagikan → "Simpan ke File" selalu jalan */
const iOS = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
async function shareSave(filename: string, blob: Blob): Promise<boolean> {
  const nav: any = navigator, f = new File([blob], filename, { type: blob.type });
  if (!iOS() || !nav.canShare || !nav.canShare({ files: [f] })) return false;
  try { await nav.share({ files: [f], title: filename }); notify("ok", "File siap", { detail: `${filename} · pilih "Simpan ke File"`, key: "file" }); return true; }
  catch (e: any) { if (e && e.name === "AbortError") return true; return false; } /* dibatalkan pengguna = selesai; gagal lain = coba cara tautan */
}
async function browserSave(filename: string, data: any) {
  const ext = filename.split(".").pop()!.toLowerCase(), blob = new Blob([data], { type: MIME[ext] || "application/octet-stream" });
  if (await shareSave(filename, blob)) return;
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = filename; a.rel = "noopener"; a.style.display = "none"; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 30000); notify("ok", "File diunduh", { detail: `${filename} · cek folder Unduhan`, key: "file" });
}
export async function saveFile(filename: string, data: any) {
  if (!R.dl) { try { await browserSave(filename, data); } catch (e) { console.error(e); gagalSimpan(filename); } return; }
  try { await R.dl.save({ filename, data }); notify("ok", "File siap", { detail: filename, key: "file" }); } catch (e: any) { if (e && e.code !== "declined") gagalSimpan(filename); }
}
/* Berkas adjustment hanya boleh dibuat dari versi aplikasi terbaru: logikanya bisa berubah (mis. Qty file NOL). Gagal cek (offline) = lanjut. */
async function freshOrReload(): Promise<boolean> {
  if (freshRecently()) return true; /* sudah dicek beberapa menit lalu: jangan menunda unduhan dengan menunggu jaringan */
  if (!(await isOutdated())) return true;
  UI.stale = true; emit();
  if (await ask("Ada versi baru aplikasi. Berkas adjustment dari versi lama bisa salah, jadi tidak dibuat. Muat ulang sekarang?", { ok: "Muat ulang" })) location.reload();
  return false;
}
export async function dlAdj(k: AdjFile) { if (!(await freshOrReload())) return; const a = build()[k]; if (!a.length) return; const who = role() === "pic" ? me()!.name : pname(S.hpic) || "semua"; const b = scope().batch, jam = b ? "_" + new Date(b.m.t).toTimeString().slice(0, 5).replace(":", "") : ""; /* beberapa simpanan sehari: nama berbeda */
  return saveFile(`${NM[k]}_${who.replace(/[^\w]+/g, "")}_${today()}${jam}.xlsx`, adjXlsx(HEAD, a)); }
const LABEL: Record<AdjFile, string> = { n0: "Tahap 1 · NOL", st: "Tahap 2 · Stock" };
/* teks tab-separated; mengembalikan null bila sudah tersalin, atau teks untuk disalin manual */
export async function copyAdj(k: AdjFile): Promise<string | null> {
  if (!(await freshOrReload())) return null;
  const a = build()[k], tgl = today().split("-").reverse().join("/"), tx = [HEAD, ...a.map((r) => { const c = r.slice(); c[0] = tgl; return c; })].map((r) => r.join("\t")).join("\n");
  try { await navigator.clipboard.writeText(tx); notify("ok", "Tersalin", { detail: `${LABEL[k]} · ${a.length} baris`, key: "copy" }); return null; }
  catch { notify("wa", "Salin manual", { detail: "Tekan lama teksnya, lalu pilih Salin.", key: "copy" }); return tx; }
}
export const histList = () => (R.db ? R.hist : D.hist);
export async function dlWork() {
  const rows = entries().map((e) => { const so = e.a === "ok"; return [new Date(e.t).toLocaleString("id-ID"), e.a === "simpan" ? `${e.ids?.length || 0} rak` : e.rack, e.area, pname(e.pic) || e.name, e.a === "batal" ? "Batal" : so ? "Selesai" : "Simpan SO harian", so ? e.type : "", so ? dq(e) : ""]; });
  return saveFile(`riwayat_so_${today()}.xlsx`, await sheetFile(["Waktu","Rak","Area","PIC","Aksi","Tipe koreksi","Selisih pcs"], rows, "Pekerjaan"));
}
export async function dlHist() { return saveFile(`riwayat_pengaturan_${today()}.xlsx`, await sheetFile(["Waktu","Oleh","Bagian","Perubahan"], histList().map((x) => [new Date(x.t).toLocaleString("id-ID"), x.by, x.sec, x.text]), "Perubahan")); }
