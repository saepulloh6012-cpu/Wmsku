/* Backup hasil SO + adjustment ke Google Sheet lewat Apps Script Web App (docs/backup/Code.gs), dan kapasitas database Supabase.
   URL dan token disimpan hanya di perangkat Admin ini (bukan di database bersama, supaya tidak terbaca PIC). */
import { buildSheets } from "../domain/backupRows.ts";
import { entries, me, pname, role } from "../domain/derive.ts";
import { DB_LIMIT, mb, usageView, type RawUsage, type UsageView } from "../lib/usage.ts";
import { cloudReady, cloudRequest } from "./cloud.ts";
import { R, emit } from "./state.ts";
import { notify } from "./ui.ts";

const KEY = "so_bk_cfg", CHUNK = 400;
export interface BkCfg { url: string; token: string; last?: { t: number; so: number; adj: number } }
export const G = { busy: "", usage: null as UsageView | null, usageErr: "", usageAt: 0, msg: "" };
export const bkCfg = (): BkCfg => { try { const o = JSON.parse(localStorage.getItem(KEY) || "{}"); return { url: String(o.url || ""), token: String(o.token || ""), last: o.last }; } catch { return { url: "", token: "" }; } };
export const setBkCfg = (c: BkCfg) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* penyimpanan diblokir */ } emit(); };
export const bkReady = () => { const c = bkCfg(); return /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(c.url) && !!c.token; };

async function call(body: object): Promise<any> {
  const c = bkCfg(), ac = new AbortController(), to = setTimeout(() => ac.abort(), 90000);
  try {
    const r = await fetch(c.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ token: c.token, ...body }), redirect: "follow", signal: ac.signal, cache: "no-store" });
    const t = await r.text(); let j: any; try { j = JSON.parse(t); } catch { throw new Error("Google tidak menjawab dengan benar. Pastikan Web App di-deploy dengan akses \"Anyone\" dan URL berakhiran /exec."); }
    if (!j.ok) throw new Error(j.err || "Google Script menolak permintaan.");
    return j;
  } catch (e: any) { throw new Error(e?.name === "AbortError" ? "Google Script terlalu lama menjawab." : e?.message === "Failed to fetch" ? "Tidak bisa menghubungi Google Script. Periksa internet dan URL-nya." : e?.message || "Gagal"); }
  finally { clearTimeout(to); }
}

export async function ujiKoneksi(): Promise<boolean> {
  if (!bkReady()) { notify("wa", "Isi URL dan token dulu", { detail: "URL Web App Google Script harus berakhiran /exec.", key: "bk" }); return false; }
  G.busy = "tes"; emit();
  try { const j = await call({ action: "ping" }); notify("ok", "Tersambung ke Google Sheet", { detail: j.name, key: "bk" }); return true; }
  catch (e: any) { notify("er", "Gagal tersambung", { detail: e.message, key: "bk" }); return false; }
  finally { G.busy = ""; emit(); }
}

/* silent: dipakai oleh Reset SO (hasilnya dikembalikan, tidak ada notifikasi sukses) */
export async function backupSheet(silent = false): Promise<boolean> {
  if (role() !== "admin") { notify("er", "Tidak punya izin", { detail: "Hanya Admin yang bisa backup ke Google Sheet.", key: "bk" }); return false; }
  if (!bkReady()) { notify("wa", "Google Sheet belum diatur", { detail: "Isi URL Web App dan token di Data > Backup ke Google Sheet.", key: "bk" }); return false; }
  if (G.busy) return false;
  G.busy = "backup"; G.msg = "Mengambil data terbaru…"; emit();
  try {
    if (R.db?.catchUp) await R.db.catchUp();
    const sheets = buildSheets(entries(), (id, nm) => pname(id) || nm), added: Record<string, number> = {};
    for (const s of sheets) {
      added[s.name] = 0;
      for (let i = 0; i < s.rows.length || i === 0; i += CHUNK) {
        if (!s.rows.length) break;
        G.msg = `Mengirim ${s.name}… ${Math.min(i + CHUNK, s.rows.length)}/${s.rows.length}`; emit();
        const j = await call({ action: "append", sheet: s.name, head: s.head, text: s.text, widths: s.widths, rows: s.rows.slice(i, i + CHUNK) });
        added[s.name] += j.added;
      }
    }
    const t = Date.now(), so = added["Hasil SO"], adj = added["Adjustment"];
    await call({ action: "append", sheet: "Riwayat Backup", head: ["ID", "Waktu", "Oleh", "Baris Hasil SO baru", "Baris Adjustment baru", "Database terpakai"], text: [0], widths: [190, 150, 130, 140, 150, 130],
      rows: [[new Date(t).toISOString(), new Date(t).toLocaleString("id-ID"), me()?.name || "Admin", so, adj, G.usage ? mb(G.usage.used) : ""]] }).catch(() => undefined);
    setBkCfg({ ...bkCfg(), last: { t, so, adj } });
    if (!silent) notify("ok", "Backup ke Google Sheet selesai", { detail: so + adj ? `${so} baris hasil SO dan ${adj} baris adjustment baru ditambahkan.` : "Tidak ada data baru sejak backup terakhir.", key: "bk" });
    return true;
  } catch (e: any) { notify("er", "Backup ke Google Sheet gagal", { detail: e.message + " Data di aplikasi tidak berubah.", key: "bk" }); return false; }
  finally { G.busy = ""; G.msg = ""; emit(); loadUsage(); }
}

/* kapasitas database bersama (Supabase). Perlu aplikasi tersambung ke database bersama. */
export async function loadUsage() {
  if (!cloudReady()) { G.usage = null; G.usageErr = "Belum tersambung ke database bersama."; emit(); return; }
  try { G.usage = usageView((await cloudRequest("rpc/so_usage", { method: "POST", body: "{}" })) as RawUsage, DB_LIMIT); G.usageErr = ""; G.usageAt = Date.now(); }
  catch (e: any) { G.usage = null; G.usageErr = /setup|Tabel belum/i.test(e?.message || "") ? "Fungsi kapasitas belum ada: jalankan supabase/setup.sql terbaru di Supabase." : "Tidak bisa membaca kapasitas: " + (e?.message || "gagal"); }
  emit();
}
