/* Data contoh untuk mode demo. Semua nama dan angka fiktif; dibangkitkan deterministik agar tampilan demo selalu sama. */
import type { Conf, Item, Person } from "../lib/types.ts";
import { defaultConf } from "../domain/config.ts";
import { D, dirty, emit, save, setMode, S } from "./state.ts";
import { ask, notify } from "./ui.ts";

const CATALOG: [string, string][] = [
  ["10001", "Pipa PVC 3 inch"], ["10002", "Pipa PVC 4 inch"], ["10003", "Lem Pipa 100 g"], ["10004", "Kran Air 1/2 inch"], ["10005", "Keran Bola 3/4 inch"],
  ["10006", "Sambungan T 3 inch"], ["10007", "Knee 90° 3 inch"], ["10008", "Selang Spiral 5 m"], ["10009", "Seal Tape"], ["10010", "Kunci Pipa 14 inch"],
  ["10011", "Gergaji Besi"], ["10012", "Mata Bor 6 mm"], ["10013", "Obeng Set 6 pcs"], ["10014", "Baut 10 mm (box)"], ["10015", "Mur 10 mm (box)"],
  ["10016", "Cat Tembok 5 kg"], ["10017", "Kuas 3 inch"], ["10018", "Roller Cat"], ["10019", "Paku 5 cm (kg)"], ["10020", "Semen 40 kg"],
  ["10021", "Keramik 40x40"], ["10022", "Lakban Bening"], ["10023", "Sarung Tangan Kerja"], ["10024", "Helm Proyek"], ["10025", "Kabel NYM 2x1,5"],
  ["10026", "Stop Kontak"], ["10027", "Saklar Tunggal"], ["10028", "Lampu LED 12 W"],
];
const AREAS: [string, number, string][] = [["A1", 6, "demo-andi"], ["A2", 6, "demo-andi"], ["B1", 6, "demo-budi"], ["B2", 6, "demo-budi"], ["C1", 6, "demo-citra"]];
const rng = (seed: number) => { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };

function demoConf(): Conf {
  const c = defaultConf(), p = (id: string, name: string, role: Person["role"]): Person => ({ id, name, role, active: true, pin: "", uid: "", ...(role !== "admin" ? { dc: true } : {}) });
  c.people = [p("demo-admin", "Admin Demo", "admin"), p("demo-spv", "Supervisor Demo", "supervisor"), p("demo-andi", "Andi", "pic"), p("demo-budi", "Budi", "pic"), p("demo-citra", "Citra", "pic")];
  c.areas = AREAS.map(([code, master, pic]) => ({ code, master, pic, active: true, moves: [] }));
  return c;
}
export function buildDemo() {
  const r = rng(20261128), now = Date.now();
  D.conf = demoConf(); D.racks = {}; D.rackUpd = {}; D.names = {}; D.log = []; D.hist = []; D.who = "";
  CATALOG.forEach(([c, n]) => (D.names[c] = n));
  AREAS.forEach(([a]) => {
    ["01-A", "01-B", "02-A", "02-B", "03-A", "03-B"].forEach((k) => {
      const pool = CATALOG.slice(), items: Item[] = [], n = 3 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) { const [s, nm] = pool.splice(Math.floor(r() * pool.length), 1)[0]; items.push({ s, n: nm, q: 5 + Math.floor(r() * 60), ag: null, sg: "", bs: 0, bm: 0 }); }
      D.racks[`${a}-${k}`] = { area: a, status: "", items };
    });
    D.rackUpd[a] = now;
  });
  /* beberapa rak sudah selesai supaya Monitor, Dashboard, dan Selisih langsung terisi */
  const finish = (code: string, mins: number, diff: boolean) => {
    const rk = D.racks[code], who = D.conf.people.find((x) => x.id === D.conf.areas.find((a) => a.code === rk.area)!.pic)!, it = rk.items[0];
    D.log.push({ id: `demo|${code}`, t: new Date(now - mins * 60000).toISOString(), a: "ok", rack: code, area: rk.area, pic: who.id, name: who.name, type: "stock", rows: diff ? [{ sku: it.s, name: it.n, sys: it.q, act: Math.max(0, it.q - 2), x: 0 }] : [], s: 1 });
  };
  finish("A1-01-A", 6, false); finish("A1-01-B", 4, true); finish("A2-01-A", 3, false); finish("B1-01-A", 2, false);
  save(); dirty();
}
/* dipanggil saat start: isi data contoh hanya kalau penyimpanan demo masih kosong */
export function seedDemo() { if (!D.conf.people.some((p) => p.id === "demo-admin") || !Object.keys(D.racks).length) buildDemo(); }
export const startDemo = () => setMode(true);
export const exitDemo = () => setMode(false);
export async function resetDemo() {
  if (!(await ask("Reset demo? Data contoh dikembalikan seperti awal.", { ok: "Reset" }))) return;
  buildDemo(); S.tab = ""; S.msg = ""; S.sheet = null; emit(); notify("ok", "Demo direset", { detail: "Data contoh dikembalikan seperti awal.", key: "demo" });
}
