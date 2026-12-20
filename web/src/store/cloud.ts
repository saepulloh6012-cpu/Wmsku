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
/* "Ingat di perangkat ini": akun tim disimpan di perangkat supaya sesi yang hilang (data browser dibersihkan, sesi diputus server) tersambung lagi otomatis.
   Hanya disandikan (bukan dienkripsi): siapa pun yang memegang perangkat ini bisa membacanya, jadi jangan dipakai di perangkat bersama. Dihapus saat "Putuskan". */
const CK = "so_sync_cred_v1";
/* akun otomatis dari konfigurasi (SUPABASE_AUTO_EMAIL/PASSWORD saat build): perangkat tersambung tanpa form dan tanpa bergantung pada sesi di browser */
let auto: { e: string; p: string } | undefined, autoBad = false;
const storedCred = (): { e: string; p: string } | null => { try { const j = JSON.parse(unb64(localStorage.getItem(CK) || "")); return j?.e && j?.p ? { e: j.e, p: j.p } : null; } catch { return null; } };
const loadCred = () => storedCred() || (autoBad ? null : auto || null);
const saveCred = (e: string, p: string) => { try { localStorage.setItem(CK, b64(JSON.stringify({ e: e.trim(), p }))); } catch { /* abaikan */ } };
const clearCred = () => { try { localStorage.removeItem(CK); } catch { /* abaikan */ } };
export const rememberedOn = () => !!loadCred();
let trying = false, lastTry = 0;
/* masuk ulang diam-diam dengan akun yang diingat. true = tersambung kembali. Password salah (diganti) → hapus ingatan dan minta masuk manual. */
async function relogin(): Promise<boolean> {
  const c = loadCred(); if (!c || !cloud || trying || Date.now() - lastTry < 30000) return false;
  trying = true; lastTry = Date.now();
  try { await cloud.signIn(c.e, c.p); R.sync.state = "wait"; R.sync.err = ""; start(); emit(); return true; }
  catch (e: any) { if (e?.kind === "login") { if (storedCred()) clearCred(); else autoBad = true; } return false; }
  finally { trying = false; }
}
function onState(s: CloudState, err: string) {
  if (s === "login" && cloud && loadCred()) { if (!trying) relogin().then((ok) => { if (!ok && !loadCred()) onState("login", "Sesi berakhir, masuk lagi"); }); return; }
  const old = R.sync.state; R.sync.state = s; R.sync.err = err; if (s === "ok") R.sync.last = Date.now();
  if (old !== s) { if (s === "login" && old === "ok") notify("wa", "Perlu masuk lagi ke data bersama", { detail: err, key: "cloud" }); emit(); }
}
async function readConfig(): Promise<{ base: string; key: string; open?: boolean; auto?: { e: string; p: string } } | null> {
  try {
    const r = await fetch("./supabase-config.json", { cache: "no-store" }); if (!r.ok) return null;
    const c = await r.json(), base = String(c?.url ?? "").trim().replace(/\/+$/, ""), key = String(c?.anonKey ?? "").trim();
    const open = c?.open === true;
    const auto = typeof c?.auto?.e === "string" && typeof c?.auto?.p === "string" && c.auto.e && c.auto.p ? { e: c.auto.e.trim(), p: c.auto.p } : undefined;
    try { localStorage.setItem(SK + "_cfg", c?.sync === true ? JSON.stringify({ base, key, auto, open }) : ""); } catch { /* abaikan */ }
    return c?.sync === true && /^https:\/\/[^\s/]+$/.test(base) && key ? { base, key, auto, open } : null;
  } catch {
    /* dibuka saat offline: pakai konfigurasi terakhir agar antrean tetap terkirim begitu online */
    try { return JSON.parse(localStorage.getItem(SK + "_cfg") || "null"); } catch { return null; }
  }
}
/* dipanggil sekali saat start (di luar host). onAttach memasang pendengar data di sync.ts */
export async function initCloud(onAttach: (db: any) => void) {
  const cfg = await readConfig(); if (!cfg) return;
  attach = onAttach; auto = cfg.auto;
  cloud = createCloud(cfg, { load: () => load() || memory, save: store, onState, hidden: () => document.hidden, online: () => NET.online });
  R.sync.on = true;
  /* link masuk langsung: alamat ber-"#tim=..." berisi akun tim; dipakai sekali lalu dihapus dari bilah alamat dan riwayat */
  const l = linkLogin();
  if (cloud.session()) { R.sync.state = "wait"; start(); } else R.sync.state = l || loadCred() ? "wait" : "login";
  /* minta penyimpanan permanen agar browser tidak menghapus sesi saat ruang penuh atau perangkat jarang dipakai */
  try { navigator.storage?.persist?.(); } catch { /* abaikan */ }
  if (!cloud.session() && !l && loadCred()) relogin().then((ok) => { if (!ok) { R.sync.state = "login"; R.sync.err = ""; emit(); } });
  emit();
  if (l) { if (!cloud.session()) { const e = await signInCloud(l.e, l.p, true); if (e) { R.sync.state = "login"; R.sync.err = e; emit(); notify("er", "Link masuk tidak berlaku", { detail: e + " Masuk manual dengan akun tim.", key: "cloud" }); } } }
}
/* membuat / membaca link masuk langsung (#tim=base64url(JSON{e,p})). Hash tidak pernah dikirim ke server. */
const b64 = (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (t: string) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
export function makeLoginLink(email: string, pass: string) { return `${location.origin}${location.pathname}#tim=${b64(JSON.stringify({ e: email.trim(), p: pass }))}`; }
function linkLogin(): { e: string; p: string } | null {
  try {
    const m = /(?:^#|&)tim=([\w-]+)/.exec(location.hash); if (!m) return null;
    history.replaceState(null, "", location.pathname + location.search);
    const j = JSON.parse(unb64(m[1])); return typeof j?.e === "string" && typeof j?.p === "string" && j.e && j.p ? { e: j.e, p: j.p } : null;
  } catch { return null; }
}
function start() { if (!R.db) attach(cloud!.db); cloud!.poke(); }
/* mengembalikan "" bila berhasil, atau pesan kesalahan */
export async function signInCloud(email: string, password: string, remember = false): Promise<string> {
  if (!cloud) return "Data bersama belum diaktifkan.";
  try { await cloud.signIn(email.trim(), password); } catch (e: any) { return e?.message || "Gagal masuk"; }
  if (remember) saveCred(email, password); else clearCred();
  R.sync.state = "wait"; R.sync.err = ""; start(); emit(); notify("ok", "Tersambung ke data bersama", { detail: "Hasil SO dibagikan otomatis.", key: "cloud" }); return "";
}
export function signOutCloud() { cloud?.stop(); clearCred(); store(null); location.reload(); }
export function refreshCloud() { if (cloud?.session()) { cloud.poke(); repaint(); } }
