/* Master item (kode + nama) dari Supabase. Aplikasi hanya MEMBACA; upload dilakukan lewat dashboard Supabase.
   Konfigurasi dibaca saat jalan dari ./supabase-config.json (tanpa build ulang): { "url": "...", "anonKey": "...", "table": "items_master" }.
   Salinan terakhir disimpan di localStorage agar daftar tetap tersedia saat offline. */
import { emit } from "./state.ts";
import { ask, notify } from "./ui.ts";
import { HttpError, fetchRetry } from "../lib/net.ts";
import { diffMaster, parseMasterRows, TEMPLATE_HEAD, TEMPLATE_ROWS, templateCsv } from "../domain/masterImport.ts";
import { txt } from "../domain/parse.ts";
import { loadXlsx, saveFile, sheetFile, XLSX_MSG } from "./files.ts";
import { cloudReady, cloudRequest } from "./cloud.ts";

const MK = "so_master_v1", PAGE = 1000, MAX_PAGES = 200, FRESH = 30 * 60 * 1000, PARALLEL = 4;
const COLL = new Intl.Collator(undefined, { numeric: true }); /* satu collator dipakai ulang: jauh lebih cepat daripada localeCompare per pasangan */
export type MasterStatus = "off" | "loading" | "ok" | "error";
export const M = { items: [] as [string, string][], status: "off" as MasterStatus, t: 0, err: "" };

/* data dari luar tidak tepercaya: rapikan sebelum dipakai */
function clean(rows: unknown): [string, string][] {
  const m = new Map<string, string>();
  if (Array.isArray(rows)) rows.forEach((r: any) => {
    const c = String(r?.code ?? r?.[0] ?? "").trim().slice(0, 60), n = String(r?.name ?? r?.[1] ?? "").trim().slice(0, 200);
    if (c && !m.has(c)) m.set(c, n || c);
  });
  return [...m.entries()].sort((a, b) => COLL.compare(a[1], b[1]));
}
export function loadMasterCache() {
  try { const x = JSON.parse(localStorage.getItem(MK) as string); if (x && Array.isArray(x.items)) { M.items = clean(x.items); M.t = +x.t || 0; if (M.items.length) M.status = "ok"; /* salinan lokal dianggap valid; loadMaster(false) memeriksa umurnya */ } } catch { /* cache rusak: abaikan */ }
}
async function readConfig(): Promise<{ base: string; key: string; table: string } | null> {
  try {
    const r = await fetch("./supabase-config.json", { cache: "no-store" });
    if (!r.ok) return null;
    const c = await r.json(), base = String(c?.url ?? "").trim().replace(/\/+$/, ""), key = String(c?.anonKey ?? "").trim(), table = String(c?.table || "items_master").trim();
    if (!/^https?:\/\/[^\s/]+/.test(base) || !key || !/^[A-Za-z0-9_]{1,63}$/.test(table)) return null;
    return { base, key, table };
  } catch { return null; }
}
let busy = false;
export async function loadMaster(force = true) {
  if (busy) return;
  if (!force && M.status === "ok" && Date.now() - M.t < FRESH) return;
  busy = true; M.status = "loading"; M.err = ""; emit();
  try {
    const cfg = await readConfig();
    if (!cfg) { M.status = "off"; return; }
    /* kunci lama berbentuk JWT dikirim juga sebagai Bearer; kunci baru (sb_publishable_…) cukup lewat header apikey */
    const h: Record<string, string> = { apikey: cfg.key, Accept: "application/json" };
    if (cfg.key.startsWith("eyJ")) h.Authorization = "Bearer " + cfg.key;
    /* Halaman 1 membawa jumlah total (Content-Range). Sisanya diambil paralel (maks. PARALLEL); hasil dicek lengkap sebelum menggantikan
       salinan lama, supaya daftar tidak pernah terpotong. Tanpa total, jatuh ke pengambilan berurutan. Tiap permintaan: timeout + retry. */
    const url = (off: number) => `${cfg.base}/rest/v1/${cfg.table}?select=code,name&order=code.asc&limit=${PAGE}&offset=${off}`;
    const get = async (off: number, hh: Record<string, string>) => {
      try { const r = await fetchRetry(url(off), { headers: hh }); const rows = await r.json(); if (!Array.isArray(rows)) throw new Error("jawaban tidak dikenali"); return { rows, range: r.headers.get("content-range") || "" }; }
      catch (e) { if (e instanceof HttpError) throw new Error(e.status === 401 || e.status === 403 ? "akses ditolak (cek kunci dan kebijakan RLS)" : e.status === 404 ? "tabel tidak ditemukan" : "HTTP " + e.status); throw e; }
    };
    const first = await get(0, { ...h, Prefer: "count=exact" }), all: unknown[] = [...first.rows], total = +(/\/(\d+)$/.exec(first.range)?.[1] ?? NaN);
    if (first.rows.length >= PAGE) {
      if (Number.isFinite(total)) {
        const offs: number[] = []; for (let o = PAGE; o < total && offs.length < MAX_PAGES; o += PAGE) offs.push(o);
        const parts: unknown[][] = []; let next = 0;
        await Promise.all(Array.from({ length: Math.min(PARALLEL, offs.length) }, async () => { while (next < offs.length) { const i = next++; parts[i] = (await get(offs[i], h)).rows; } }));
        parts.forEach((p) => all.push(...p));
        if (all.length < total) throw new Error(`data belum lengkap (${all.length} dari ${total}), coba lagi`);
      } else {
        for (let p = 1; p < MAX_PAGES; p++) { const rows = (await get(p * PAGE, h)).rows; all.push(...rows); if (rows.length < PAGE) break; }
      }
    }
    M.items = clean(all); M.t = Date.now(); M.status = "ok";
    try { localStorage.setItem(MK, JSON.stringify({ t: M.t, items: M.items })); } catch { /* penyimpanan penuh: tetap dipakai di memori */ }
  } catch (e: any) {
    M.status = "error"; M.err = e && e.message ? String(e.message) : "gagal terhubung";
  } finally {
    busy = false; emit();
    /* hanya saat diminta lewat tombol; pemuatan otomatis tetap diam */
    if (force) {
      const st = M.status as MasterStatus;
      if (st === "ok") notify("ok", "Master item diperbarui", { detail: `${M.items.length} item`, key: "master" });
      else if (st === "error") notify("er", "Gagal memuat master", { detail: M.err, key: "master" });
      else notify("wa", "Belum tersambung ke Supabase", { key: "master" });
    }
  }
}

/* ---------- Import master item (Admin) ----------
   Menulis ke tabel items_master yang sudah ada (kolom code, name, updated_at): TANPA mengubah struktur tabel.
   Butuh izin tulis untuk anggota tim: jalankan supabase/master_import.sql sekali. Yang dikirim hanya item baru / nama berubah. */
const WRITE = 500, SETUP_MSG = "Izin tulis master belum dipasang atau akun bukan anggota tim. Jalankan supabase/master_import.sql di Supabase (sekali), lalu coba lagi.";
export async function masterTemplate() {
  try { return await saveFile("template_master_item.xlsx", await sheetFile(TEMPLATE_HEAD, TEMPLATE_ROWS, "Master Item")); }
  catch { return saveFile("template_master_item.csv", templateCsv()); } /* SheetJS gagal dimuat (offline): CSV tetap bisa dibuka Excel */
}
async function readRows(f: File): Promise<unknown[][]> {
  if (/\.xlsx?$/i.test(f.name)) {
    const X = await loadXlsx(); const buf = await f.arrayBuffer(), w = X.read(buf, { type: "array" });
    return X.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, defval: "" });
  }
  return txt(await f.text());
}
const errMsg = (e: any) => e?.kind === "denied" || e?.kind === "setup" ? SETUP_MSG : e?.kind === "login" ? "Sesi berakhir. Masuk lagi ke data bersama." : e?.kind === "net" ? "Tidak bisa menghubungi server. Coba lagi saat online." : e?.message || "Gagal menyimpan";
export async function importMaster(f?: File) {
  if (!f) return;
  if (!cloudReady()) { notify("wa", "Belum masuk ke data bersama", { detail: "Import master disimpan ke Supabase. Masuk dengan akun tim dulu.", key: "master" }); return; }
  let p;
  try { p = parseMasterRows(await readRows(f)); }
  catch (e: any) { notify("er", "File tidak bisa dibaca", { detail: e?.xlsx ? XLSX_MSG + " Atau pakai file CSV." : f.name, key: "master" }); return; }
  if (!p.items.length) { notify("er", "Tidak ada item yang bisa diimport", { detail: p.header ? "Semua baris kosong atau tanpa kode/nama." : "Kolom Kode Item dan Nama Item tidak ditemukan. Pakai template.", key: "master" }); return; }
  const d = diffMaster(p.items, M.items), kirim = [...d.baru, ...d.ubah];
  const lewat = [p.noCode && `${p.noCode} baris tanpa kode`, p.noName && `${p.noName} baris tanpa nama`, p.dupe && `${p.dupe} kode kembar (baris terakhir dipakai)`].filter(Boolean).join(", ");
  if (!kirim.length) { notify("in", "Master sudah sama", { detail: `${d.sama} item di file sudah ada dengan nama yang sama.${lewat ? " Dilewati: " + lewat + "." : ""}`, key: "master" }); return; }
  if (!(await ask(`Import master item dari ${f.name}\n${d.baru.length} item baru · ${d.ubah.length} nama diperbarui · ${d.sama} tanpa perubahan${lewat ? "\nDilewati: " + lewat : ""}\nItem lain di master tidak dihapus. Lanjut?`, { ok: "Import" }))) return;
  const now = new Date().toISOString(), table = (await readConfig())?.table || "items_master"; let sent = 0;
  try {
    for (let i = 0; i < kirim.length; i += WRITE) {
      const part = kirim.slice(i, i + WRITE).map(([code, name]) => ({ code, name, updated_at: now }));
      notify("load", "Mengirim master item…", { detail: `${Math.min(i + WRITE, kirim.length)} dari ${kirim.length}`, key: "master" });
      await cloudRequest(`${table}?on_conflict=code`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(part) });
      sent += part.length;
    }
  } catch (e: any) { notify("er", "Import master gagal", { detail: (sent ? `${sent} item sudah terkirim. ` : "") + errMsg(e), key: "master" }); if (sent) await loadMaster(false); return; }
  /* langsung tersedia di perangkat ini; lalu baca ulang dari server sebagai pemeriksaan */
  const m = new Map(M.items); kirim.forEach(([c, n]) => m.set(c, n)); M.items = [...m.entries()].sort((a, b) => COLL.compare(a[1], b[1])); M.t = Date.now(); M.status = "ok";
  try { localStorage.setItem(MK, JSON.stringify({ t: M.t, items: M.items })); } catch { /* penuh: tetap di memori */ }
  emit(); await loadMaster(true);
  notify("ok", "Import master selesai", { detail: `${d.baru.length} baru · ${d.ubah.length} diperbarui · total ${M.items.length} item`, key: "master" });
}
/* cari item di master: semua kata harus cocok (kode atau nama) */
export function searchMaster(q: string, max = 30): { rows: [string, string][]; total: number } {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return { rows: [], total: 0 };
  const hit = M.items.filter(([c, n]) => { const t = (c + " " + n).toLowerCase(); return w.every((x) => t.includes(x)); });
  return { rows: hit.slice(0, max), total: hit.length };
}
