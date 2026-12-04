/* Kapasitas database Supabase (paket gratis 500 MB). Hasil RPC so_usage() diolah menjadi angka tampilan. */
export const DB_LIMIT = 500 * 1024 * 1024;
export interface RawUsage { db_bytes: number; docs_bytes: number; docs_rows: number; by_coll?: Record<string, number>; coll_bytes?: Record<string, number> }
export interface UsageView { used: number; limit: number; free: number; pct: number; tone: "ok" | "wa" | "er"; docs: number; rows: number; parts: { coll: string; label: string; rows: number; bytes: number }[] }
const NAMA: Record<string, string> = { so_log: "Hasil SO (log)", so_racks: "Data rak", so_hist: "Riwayat pengaturan", so_cfg: "Pengaturan", so_akun: "Akun", so_done: "Rak selesai" };
export const mb = (b: number) => (b / 1048576).toFixed(b >= 10485760 ? 0 : 1).replace(".", ",") + " MB";
export function usageView(u: RawUsage, limit = DB_LIMIT): UsageView {
  const used = +u.db_bytes || 0, pct = Math.round((used / limit) * 1000) / 10;
  const bc = u.by_coll || {}, parts = Object.keys(bc).map((c) => ({ coll: c, label: NAMA[c] || c, rows: +bc[c] || 0, bytes: +((u.coll_bytes || {})[c]) || 0 })).sort((a, b) => b.bytes - a.bytes);
  return { used, limit, free: Math.max(0, limit - used), pct, tone: pct >= 90 ? "er" : pct >= 70 ? "wa" : "ok", docs: +u.docs_bytes || 0, rows: +u.docs_rows || 0, parts };
}
