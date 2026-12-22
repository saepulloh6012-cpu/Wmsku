/* Excel dan unduhan. Berkas adjustment ditulis sendiri mengikuti template WMS (lib/xlsxAdj.ts); SheetJS dari CDN untuk impor dan berkas lain. */
import { HEAD, NM, build, type AdjFile } from "../domain/adjust.ts";
import { checkAdj } from "../domain/adjCheck.ts";
import { dq, entries, me, pname, role, scope } from "../domain/derive.ts";
import { today } from "../lib/util.ts";
import { adjXlsx, verifyXlsx } from "../lib/xlsxAdj.ts";
import { freshRecently, isOutdated } from "../lib/version.ts";
import { D, R, S, emit, save } from "./state.ts";
import { addLog } from "./rack.ts";
import { buildDate, cocok, fileOf, lines, dateGroups, tglLabel } from "../domain/adjDate.ts";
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
/* HP/tablet (layar sentuh): unduhan yang dipicu kode setelah jeda sering diam-diam gagal (iPad, aplikasi layar utama, browser dalam aplikasi),
   padahal pemberitahuan "berhasil" tetap muncul. Jadi berkas dibuat dulu, lalu pengguna mengetuk tautan unduh sungguhan (atau Bagikan). */
const sentuh = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
const ukuran = (n: number) => (n < 1024 ? `${n} B` : `${Math.max(1, Math.round(n / 1024))} KB`);
async function browserSave(filename: string, data: any, onSaved?: () => void, paksaLink = false) {
  const ext = filename.split(".").pop()!.toLowerCase(), blob = new Blob([data], { type: MIME[ext] || "application/octet-stream" }), url = URL.createObjectURL(blob);
  if (sentuh() || paksaLink) {
    const nav: any = navigator, f = new File([blob], filename, { type: blob.type }), canShare = !!(nav.canShare && nav.canShare({ files: [f] }));
    await ask(`File siap: ${filename} (${ukuran(blob.size)})\n\n${paksaLink ? "Kalau Chrome memblokir unduhan: klik ikon unduhan di ujung kanan address bar lalu pilih Izinkan (unduhan berganda). " : ""}Ketuk "Simpan file" lalu cek folder Unduhan. Kalau tidak muncul, pakai "Bagikan / Simpan ke File", atau buka aplikasi ini lewat Chrome/Safari (bukan browser di dalam aplikasi lain).`,
      { info: true, ok: "Tutup", file: { name: filename, url, canShare, share: () => { nav.share({ files: [f], title: filename }).catch(() => {}); }, onSave: onSaved } });
    setTimeout(() => URL.revokeObjectURL(url), 10000); return;
  }
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.rel = "noopener"; a.style.display = "none"; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 30000); notify("ok", "File diunduh", { detail: `${filename} · cek folder Unduhan`, key: "file" }); onSaved?.();
}
export async function saveFile(filename: string, data: any, onSaved?: () => void, paksaLink = false) {
  if (!R.dl) { try { await browserSave(filename, data, onSaved, paksaLink); } catch (e) { console.error(e); gagalSimpan(filename); } return; }
  try { await R.dl.save({ filename, data }); notify("ok", "File siap", { detail: filename, key: "file" }); onSaved?.(); } catch (e: any) { if (e && e.code !== "declined") gagalSimpan(filename); }
}
/* Berkas adjustment hanya boleh dibuat dari versi aplikasi terbaru: logikanya bisa berubah (mis. Qty file NOL). Gagal cek (offline) = lanjut. */
export async function freshOrReload(): Promise<boolean> {
  if (freshRecently()) return true; /* sudah dicek beberapa menit lalu: jangan menunda unduhan dengan menunggu jaringan */
  if (!(await isOutdated())) return true;
  UI.stale = true; emit();
  if (await ask("Ada versi baru aplikasi. Berkas adjustment dari versi lama bisa salah, jadi tidak dibuat. Muat ulang sekarang?", { ok: "Muat ulang" })) location.reload();
  return false;
}
/* Gerbang mutu: berkas hanya diberikan bila lolos pemeriksaan kontrak (kolom, tanggal, Qty angka ≠ 0, tidak kosong).
   Satu pelanggaran = berkas TIDAK dibuat, karena langsung mengubah stok WMS. Pesan menyebut baris yang bermasalah. */
function gerbang(k: AdjFile) {
  const b = build(), a = b[k], masalah = checkAdj(a, b.bad);
  if (masalah.length) { notify("er", "Berkas adjustment TIDAK dibuat", { detail: `${masalah.length} masalah. ${masalah.slice(0, 3).join("; ")}${masalah.length > 3 ? "; …" : ""}`, key: "file" }); return null; }
  return a;
}
/* Tanda "sudah diunduh" (semua peran selain Admin). Kunci = tahap + isi kelompok yang sedang dipilih: bila isinya berubah (rak ditambah/dibatalkan), tanda otomatis hilang.
   Disimpan per perangkat. Dipasang SESUDAH unduhan dipicu; bila Chrome memblokirnya, pengguna bisa memakai "Tidak terunduh?" (tautan unduh sungguhan) atau menghapus tandanya. */
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const dlKey = (k: AdjFile) => k + "|" + hash(scope().sel.map(([c, e]) => c + e.id).sort().join(","));
export const diunduh = (k: AdjFile): number => (role() === "admin" ? 0 : D.dlm?.[dlKey(k)] || 0);
function tandai(key: string, on: boolean) {
  const m = (D.dlm = D.dlm || {}); if (on) m[key] = Date.now(); else delete m[key];
  const ks = Object.keys(m); if (ks.length > 300) ks.sort((a, b) => m[a] - m[b]).slice(0, ks.length - 300).forEach((x) => delete m[x]);
  emit(); save();
}
export const hapusTanda = (k: AdjFile) => tandai(dlKey(k), false);
export async function dlAdj(k: AdjFile, paksaLink = false) { if (!(await freshOrReload())) return; const a = gerbang(k); if (!a || !a.length) return;
  const buf = adjXlsx(HEAD, a), salah = verifyXlsx(buf, HEAD, a); /* baca ulang berkas yang baru dibuat dan cocokkan tiap sel dengan sumbernya */
  if (salah.length) { console.error("verifikasi berkas gagal", salah); notify("er", "Berkas adjustment TIDAK dibuat", { detail: `Pemeriksaan isi berkas gagal (${salah[0]}). Muat ulang aplikasi lalu coba lagi; jika berulang, hubungi pengelola.`, key: "file" }); return; }
  const sc = scope(), who = sc.who; const b = sc.batch, jam = b ? "_" + new Date(b.m.t).toTimeString().slice(0, 5).replace(":", "") : ""; /* beberapa simpanan sehari: nama berbeda */
  const key = dlKey(k);
  return saveFile(`${NM[k]}_${who.replace(/[^\w]+/g, "")}_${today()}${jam}.xlsx`, buf, role() === "admin" ? undefined : () => tandai(key, true), paksaLink); }
const LABEL: Record<AdjFile, string> = { n0: "Tahap 1 · NOL", st: "Tahap 2 · Stock" };
/* teks tab-separated; mengembalikan null bila sudah tersalin, atau teks untuk disalin manual */
export async function copyAdj(k: AdjFile): Promise<string | null> {
  if (!(await freshOrReload())) return null;
  const a = gerbang(k); if (!a) return null; const tgl = today().split("-").reverse().join("/"), tx = [HEAD, ...a.map((r) => { const c = r.slice(); c[0] = tgl; return c; })].map((r) => r.join("\t")).join("\n");
  try { await navigator.clipboard.writeText(tx); notify("ok", "Tersalin", { detail: `${LABEL[k]} · ${a.length} baris`, key: "copy" }); return null; }
  catch { notify("wa", "Salin manual", { detail: "Tekan lama teksnya, lalu pilih Salin.", key: "copy" }); return tx; }
}
/* ---- Adjustment per tanggal (Admin) ---- */
const grup = (date: string) => dateGroups().find((g) => g.date === date);
/* semua = termasuk yang sudah ditandai di-upload (unduh ulang); bawaan hanya yang belum, agar tidak ter-upload dua kali */
export async function dlTgl(date: string, k: AdjFile, semua = false) {
  if (role() !== "admin" || !(await freshOrReload())) return;
  const g = grup(date); if (!g) return; const list = semua ? g.all : g.pend; if (!list.length) return;
  const b = buildDate(list, date), a = fileOf(b, k), masalah = [...checkAdj(a, b.bad), ...cocok(list, date)];
  if (masalah.length) { notify("er", "Berkas adjustment TIDAK dibuat", { detail: `${masalah.length} masalah. ${masalah.slice(0, 3).join("; ")}`, key: "file" }); return; }
  if (!a.length) return;
  const buf = adjXlsx(HEAD, a), salah = verifyXlsx(buf, HEAD, a);
  if (salah.length) { console.error("verifikasi berkas gagal", salah); notify("er", "Berkas adjustment TIDAK dibuat", { detail: `Pemeriksaan isi berkas gagal (${salah[0]}). Muat ulang aplikasi lalu coba lagi.`, key: "file" }); return; }
  return saveFile(`${NM[k]}_${date}${semua ? "_ulang" : ""}.xlsx`, buf);
}
/* Excel pemeriksaan: Sistem (kiri) · Aktual (kanan) · Selisih · Adjustment, satu baris per item yang di-adjust */
export async function dlVerif(date: string) {
  const g = grup(date); if (role() !== "admin" || !g) return;
  const st = new Set(g.done.map(([, e]) => e.id)), rows: unknown[][] = [];
  for (const [c, e] of g.all) for (const l of lines([[c, e]])) rows.push([date, l.rak, l.sku, l.name, l.sys, l.act, l.diff, l.adj, l.tahap === "1" ? "Tahap 1 (NOL)" : "Tahap 2 (Stock)", st.has(e.id) ? "Sudah di-upload" : "Belum", e.name]);
  return saveFile(`pemeriksaan_adjustment_${date}.xlsx`, await sheetFile(["Tanggal SO", "Rak", "Kode Item", "Nama Item", "Qty Sistem", "Qty Aktual", "Selisih", "Qty Adjustment", "Berkas", "Status", "PIC"], rows, "Pemeriksaan"));
}
/* tandai kelompok tanggal sudah di-upload ke WMS (un = batalkan tanda) */
export async function markTgl(date: string, un = false) {
  if (role() !== "admin") return; const g = grup(date); if (!g) return; const list = un ? g.done : g.pend; if (!list.length) return;
  const q = un ? `Batalkan tanda "sudah di-upload" untuk ${list.length} rak tanggal ${tglLabel(date)}? Berkas tanggal ini bisa diunduh lagi.` : `Tandai ${list.length} rak tanggal ${tglLabel(date)} SUDAH di-upload ke WMS? Setelah ditandai, berkas tanggal ini tidak ikut diunduh lagi.`;
  if (!(await ask(q, { ok: un ? "Batalkan tanda" : "Ya, sudah di-upload" }))) return;
  addLog({ a: "adj", rack: "", area: "", rows: [], ids: list.map(([, e]) => e.id), dt: date, ...(un ? { un: 1 as const } : {}) });
  notify("ok", un ? "Tanda dibatalkan" : "Ditandai sudah di-upload", { detail: `${tglLabel(date)} · ${list.length} rak`, key: "adjtgl" });
}
export const histList = () => (R.db ? R.hist : D.hist);
export async function dlWork() {
  const rows = entries().map((e) => { const so = e.a === "ok"; return [new Date(e.t).toLocaleString("id-ID"), e.a === "simpan" || e.a === "adj" ? `${e.ids?.length || 0} rak` : e.rack, e.area, pname(e.pic) || e.name, e.a === "batal" ? (e.rs ? "Reset rak" : "Batal") : so ? "Selesai" : e.a === "adj" ? "Tanda upload WMS" : "Simpan SO harian", so ? e.type : "", so ? dq(e) : ""]; });
  return saveFile(`riwayat_so_${today()}.xlsx`, await sheetFile(["Waktu","Rak","Area","PIC","Aksi","Tipe koreksi","Selisih Btg"], rows, "Pekerjaan"));
}
export async function dlHist() { return saveFile(`riwayat_pengaturan_${today()}.xlsx`, await sheetFile(["Waktu","Oleh","Bagian","Perubahan"], histList().map((x) => [new Date(x.t).toLocaleString("id-ID"), x.by, x.sec, x.text]), "Perubahan")); }
