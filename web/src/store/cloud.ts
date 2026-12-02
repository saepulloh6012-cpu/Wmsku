/* Penghubung aplikasi dengan database bersama (lib/cloudDb.ts). Aktif HANYA bila supabase-config.json berisi "sync": true;
   tanpa itu aplikasi berjalan seperti sebelumnya (data per perangkat). Panduan pemasangan: supabase/README.md. */
import { createCloud, type CloudState, type Session } from "../lib/cloudDb.ts";
import { NET } from "../lib/net.ts";
import { R, emit, repaint } from "./state.ts";
import { notify } from "./ui.ts";

const SK = "so_sync_v1";
let cloud: ReturnType<typeof createCloud> | null = null, attach: (db: any) => void = () => {};
const load = (): Session | null => { try { return JSON.parse(localStorage.getItem(SK) as string); } catch { return null; } };
const store = (s: Session | null) => { try { if (s) localStorage.setItem(SK, JSON.stringify(s)); else localStorage.removeItem(SK); } catch { /* penyimpanan penuh/diblokir: sesi hanya sampai halaman ditutup */ memory = s; } };
let memory: Session | null = null;

export const cloudEmail = () => cloud?.session()?.email || "";
export const cloudReady = () => !!cloud?.session();
export const cloudRequest = (query: string, init?: RequestInit): Promise<any> => { if (!cloud) throw new Error("Data bersama belum aktif"); return cloud.request(query, init); };
function onState(s: CloudState, err: string) {
  const old = R.sync.state; R.sync.state = s; R.sync.err = err; if (s === "ok") R.sync.last = Date.now();
  if (old !== s) { if (s === "login" && old === "ok") notify("wa", "Perlu masuk lagi ke data bersama", { detail: err, key: "cloud" }); emit(); }
}
async function readConfig(): Promise<{ base: string; key: string } | null> {
  try {
    const r = await fetch("./supabase-config.json", { cache: "no-store" }); if (!r.ok) return null;
    const c = await r.json(), base = String(c?.url ?? "").trim().replace(/\/+$/, ""), key = String(c?.anonKey ?? "").trim();
    try { localStorage.setItem(SK + "_cfg", c?.sync === true ? JSON.stringify({ base, key }) : ""); } catch { /* abaikan */ }
    return c?.sync === true && /^https:\/\/[^\s/]+$/.test(base) && key ? { base, key } : null;
  } catch {
    /* dibuka saat offline: pakai konfigurasi terakhir agar antrean tetap terkirim begitu online */
    try { return JSON.parse(localStorage.getItem(SK + "_cfg") || "null"); } catch { return null; }
  }
}
/* dipanggil sekali saat start (di luar host). onAttach memasang pendengar data di sync.ts */
export async function initCloud(onAttach: (db: any) => void) {
  const cfg = await readConfig(); if (!cfg) return;
  attach = onAttach;
  cloud = createCloud(cfg, { load: () => load() || memory, save: store, onState, hidden: () => document.hidden, online: () => NET.online });
  R.sync.on = true;
  if (cloud.session()) { R.sync.state = "wait"; start(); } else R.sync.state = "login";
  emit();
}
function start() { if (!R.db) attach(cloud!.db); cloud!.poke(); }
/* mengembalikan "" bila berhasil, atau pesan kesalahan */
export async function signInCloud(email: string, password: string): Promise<string> {
  if (!cloud) return "Data bersama belum diaktifkan.";
  try { await cloud.signIn(email.trim(), password); } catch (e: any) { return e?.message || "Gagal masuk"; }
  R.sync.state = "wait"; R.sync.err = ""; start(); emit(); notify("ok", "Tersambung ke data bersama", { detail: "Hasil SO dibagikan otomatis.", key: "cloud" }); return "";
}
export function signOutCloud() { cloud?.stop(); store(null); location.reload(); }
export function refreshCloud() { if (cloud?.session()) { cloud.poke(); repaint(); } }
