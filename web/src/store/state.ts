/* State global (padanan D / R / S di aplikasi asli). Mutasi lalu panggil emit() agar React render ulang. */
import type { Conf, CorrType, DcCheck, ReconDay, Entry, Hist, Item, LocalData } from "../lib/types.ts";
import { defaultConf, legacyEntry, normalize } from "../domain/config.ts";
import { rid, ymd } from "../lib/util.ts";

/* Mode demo: data contoh di penyimpanan terpisah, tidak tersambung ke host maupun Supabase. Berlaku per tab (sessionStorage),
   jadi menutup tab otomatis kembali ke data asli. Masuk lewat tombol di layar login atau ?demo=1, keluar lewat ?demo=0. */
const MODE = "so_mode";
/* Mode demo HANYA ada di build uji/pengembangan. Build produksi (Vercel) tidak memuatnya: tombol hilang dan ?demo=1 diabaikan,
   supaya tidak ada jalan masuk ke data contoh dari aplikasi asli. Nyalakan sengaja dengan VITE_ENABLE_DEMO=1. */
declare const __DEMO_ON__: boolean | undefined;
export const DEMO_ON = typeof __DEMO_ON__ === "undefined" ? true : __DEMO_ON__;
export const DEMO = DEMO_ON && (() => {
  try {
    const q = new URLSearchParams(location.search).get("demo");
    if (q === "0") sessionStorage.removeItem(MODE); else if (q !== null) sessionStorage.setItem(MODE, "demo");
    return sessionStorage.getItem(MODE) === "demo";
  } catch { return false; }
})();
if (!DEMO_ON) { try { sessionStorage.removeItem(MODE); } catch { /* abaikan */ } }
export function setMode(demo: boolean) {
  try { if (demo) sessionStorage.setItem(MODE, "demo"); else sessionStorage.removeItem(MODE); } catch { /* sessionStorage tidak tersedia */ }
  const u = new URL(location.href); u.searchParams.delete("demo");
  /* alamat ber-"#..." yang tidak berubah hanya menggulir, tidak memuat ulang: paksa muat ulang */
  if (u.hash && u.toString() === location.href) location.reload(); else location.replace(u.toString());
}
export const K = DEMO ? "so_rak_demo_v1" : "so_rak_v3", KOLD = "so_rak_v2";
export const D: LocalData = { dev: rid(), installed: Date.now(), racks: {}, rackUpd: {}, names: {}, log: [], conf: null as unknown as Conf, hist: [], who: "" };
export const R = {
  db: null as any, user: null as any, dl: null as any, connected: false, ready: false, cfgSeen: false, uid: "", owner: false, editor: false,
  log: {} as Record<string, Entry[]>, legacy: [] as Entry[], hist: [] as Hist[], akun: {} as Record<string, { who: string; t: string }>,
  profiles: {} as Record<string, string>, cfgRemote: false, blocked: false, dc: [] as DcCheck[], recon: [] as ReconDay[],
  /* database bersama (store/cloud.ts). on=false: tidak diaktifkan, aplikasi berjalan seperti biasa */
  sync: { on: false, state: "" as "" | "wait" | "ok" | "offline" | "error" | "login", err: "", last: 0 },
};
export type Sheet =
  | { kind: "rack"; n: number; c: string; items: Item[]; val: Record<number, string | number>; type: CorrType; was: boolean;
      /* gone[n]: true = barang WMS disembunyikan (tidak ada di rak, fisik 0); false = dikembalikan pengguna. base = cara koreksi sebelum ada barang lain */
      gone: Record<number, boolean>; base: CorrType }
  | { kind: "pic"; id: string; role?: string } | { kind: "area"; code: string } | { kind: "rackcfg"; code: string } | { kind: "due"; id: string };
/* Sidebar: di layar lebar (lg) bisa dilebarkan permanen dan pilihannya diingat; di layar kecil selalu mulai sebagai rail ikon dan melebar sebagai laci sementara. */
const NAVK = "so_nav", wide = () => typeof matchMedia === "function" && matchMedia("(min-width:1024px)").matches;
export const isWide = wide;
function navInit() { if (!wide()) return false; try { const v = localStorage.getItem(NAVK); if (v !== null) return v === "1"; } catch { /* abaikan */ } return true; }
export const S = {
  tab: "", area: "", q: "", stat: "pend" as "pend" | "done" | "all", msg: "", msgKind: "in" as "ok" | "er" | "wa" | "in", auto: false, sheet: null as Sheet | null, sched: "", per: 0, batch: "", set: "user",
  hpic: "", hv: "all" as "tgl" | "all", rq: "", paste: "", seen: null as Set<string> | null, nav: navInit(),
};
export function setNav(v: boolean) { S.nav = v; if (wide()) try { localStorage.setItem(NAVK, v ? "1" : "0"); } catch { /* abaikan */ } repaint(); }

let version = 0;
const subs = new Set<() => void>();
const caches: (() => void)[] = [];
export const onDirty = (f: () => void) => { caches.push(f); };
export const dirty = () => caches.forEach((f) => f());
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const getVersion = () => version;
/* render ulang saja, untuk perubahan tampilan (S, toast, dialog): cache turunan data tetap dipakai */
export function repaint() { version++; subs.forEach((f) => f()); }
/* WAJIB setelah data (D / R) berubah: kosongkan cache turunan lalu render ulang */
export function emit() { dirty(); repaint(); }

export function loadLocal() {
  let x: any = null; try { x = JSON.parse(localStorage.getItem(K) as string); } catch { /* data rusak: abaikan */ }
  if (x) Object.assign(D, x);
  else if (!DEMO) try {
    const o = JSON.parse(localStorage.getItem(KOLD) as string);
    if (o) { D.racks = o.racks || {}; D.names = o.names || {}; D.log = Object.entries<any>(o.done || {}).map(([c, d]) => legacyEntry(c, d)); D.conf = defaultConf(o.cfg); }
  } catch { /* abaikan */ }
  D.conf = D.conf ? normalize(D.conf) : defaultConf();
  dirty();
}
let saveWarned = false, saveTimer: ReturnType<typeof setTimeout> | 0 = 0;
/* Menulis seluruh D ke localStorage itu mahal (±100 ms untuk 14 MB), jadi save() digabung: banyak panggilan beruntun = 1 tulisan
   setelah SAVE_DELAY ms. Transaksi dan pengaturan memakai save(true) (langsung). Sisa yang tertunda ditulis saat tab disembunyikan/ditutup. */
const SAVE_DELAY = 300;
function writeNow() {
  saveTimer = 0;
  const old = Date.now() - 120 * 864e5;
  if (R.db) { const keep = D.log.filter((e) => !e.s || ymd(e.t) >= ymd(old)); if (keep.length !== D.log.length) D.log = keep; } /* ganti array hanya bila ada yang dibuang (menjaga cache entries()) */
  try { localStorage.setItem(K, JSON.stringify(D)); }
  catch { if (!saveWarned) { saveWarned = true; onFullHandler(); } }
}
export function save(now = false) {
  if (now) { if (saveTimer) clearTimeout(saveTimer); writeNow(); return; }
  if (!saveTimer) saveTimer = setTimeout(writeNow, SAVE_DELAY);
}
export function flushSave() { if (saveTimer) { clearTimeout(saveTimer); writeNow(); } }
try { addEventListener("pagehide", flushSave); document.addEventListener("visibilitychange", () => { if (document.hidden) flushSave(); }); } catch { /* bukan browser (tes Node) */ }
let onFullHandler = () => {};
export const setOnStorageFull = (f: () => void) => { onFullHandler = f; };
