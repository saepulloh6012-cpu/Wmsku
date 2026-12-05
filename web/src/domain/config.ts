import type { AdjKey, Area, Conf, Entry, Freq, Role, Sched, Status } from "../lib/types.ts";
import { rid, slug } from "../lib/util.ts";

const SEED: [string, number, string][] = [["A1",36,"wirja"],["A2",36,"wirja"],["B1",36,"dede"],["B2",36,"dede"],["C1",36,"darto"],["C2",36,"darto"],["D1",36,"trsmadi"],["D2",36,"trsmadi"],["E",44,"saefurrohman"],["F",43,"rosadi"],["G",43,"encup"],["H",50,"Syaiful Amri"],["L",53,"kelik"],["M",15,"kelik"],["N",8,"encup"],["O",62,"Saepulloh"],["P",82,"Nopian"]];
export const ADJ0: Record<AdjKey, string> = { site: "10021", loc: "C-PIPA", ketN: "Setting awal stok", ketA: "Setting awal stok", ketS: "Adjustment stock SO", kat: "1" };
export const ADJL: Record<AdjKey, string> = { site: "Site", loc: "Location", ketN: "Keterangan file 1 (NOL)", ketA: "Keterangan item aktual baru (di file Stock)", ketS: "Keterangan Stock", kat: "Kode Kategori" };
export const ROLE: Record<Role, string> = { admin: "Admin", supervisor: "Supervisor", pic: "PIC" };
export const FREQ: Record<Freq, string> = { harian: "Harian", mingguan: "Mingguan", bulanan: "Bulanan", sekali: "Sekali" };
export const HARI = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];
export const ST: Record<Status, [string, string]> = { ns: ["Belum mulai",""], ip: ["Berjalan","ip"], ok: ["Selesai","ok"], od: ["Terlambat","od"], none: ["Belum ada rak",""], soon: ["Belum berlaku",""] };

export const baseSched = (o: Partial<Sched>): Sched =>
  Object.assign({ id: "s" + rid(), name: "", freq: "mingguan" as Freq, weekStart: 1, weekday: 6, time: "17:00", monthDay: 28, startDate: "", dueDate: "", target: { mode: "persen" as const, val: 100 }, who: [] as string[], warn: 24, active: true, since: 0 }, o);

export function defaultConf(adj?: Partial<Record<AdjKey, string>>): Conf {
  const names = [...new Set(SEED.map((a) => a[2]))];
  const people: { id: string; name: string; role: Role }[] = [{ id: "admin", name: "Admin", role: "admin" }, { id: "spv", name: "Supervisor", role: "supervisor" }, ...names.map((n) => ({ id: slug(n), name: n, role: "pic" as Role }))];
  return {
    rev: 0,
    people: people.map((p) => Object.assign({ active: true, pin: "", uid: "" }, p)),
    areas: SEED.map(([code, master, p]) => ({ code, master, pic: slug(p), active: true, moves: [] })),
    racks: {}, sched: [baseSched({ id: "mingguan", name: "SO Mingguan" })], primary: "mingguan", strict: false,
    adj: Object.assign({}, ADJ0, adj),
  };
}

/* Data dari penyimpanan bersama dianggap tidak tepercaya: rapikan sebelum dipakai */
export function normalize(c: any): Conf {
  const d = defaultConf(), id = (s: any) => /^[\w-]{1,60}$/.test(s), str = (s: any, n = 60) => String(s ?? "").slice(0, n),
    own = (o: object, k: any) => Object.prototype.hasOwnProperty.call(o, k), dt = (x: any): string => (/^\d{4}-\d\d-\d\d$/.test(x) ? x : "");
  if (!c || !Array.isArray(c.people) || !Array.isArray(c.areas)) return d;
  const o: Conf = {
    rev: +c.rev || 0, strict: !!c.strict, primary: str(c.primary), people: [], areas: [], sched: [], racks: {},
    adj: Object.fromEntries((Object.keys(ADJ0) as AdjKey[]).map((k) => { const v = c.adj && c.adj[k]; return [k, typeof v === "string" || typeof v === "number" ? str(v, 60) : ADJ0[k]]; })) as Record<AdjKey, string>,
  };
  o.people = c.people.filter((p: any) => p && id(p.id)).map((p: any) => ({ id: p.id, name: str(p.name) || p.id, role: own(ROLE, p.role) ? p.role : "pic", active: p.active !== false, pin: str(p.pin, 80), uid: str(p.uid, 100), ...(p.dc === true && p.role !== "admin" ? { dc: true } : {}) }));
  o.areas = c.areas.filter((a: any) => a && /^[A-Z0-9]{1,8}$/.test(a.code)).map((a: any): Area => ({ code: a.code, master: +a.master || 0, pic: id(a.pic) ? a.pic : "", active: a.active !== false, moves: (Array.isArray(a.moves) ? a.moves : []).slice(-100) }));
  Object.entries<any>(c.racks || {}).forEach(([k, v]) => { if (v && k !== "__proto__") o.racks[str(k, 40)] = { area: str(v.area, 8), off: !!v.off, add: !!v.add }; });
  o.sched = (Array.isArray(c.sched) ? c.sched : []).filter((s: any) => s && id(s.id) && own(FREQ, s.freq)).map((s: any) => {
    const t = s.target || {};
    return baseSched({ id: s.id, freq: s.freq, startDate: dt(s.startDate), dueDate: dt(s.dueDate), name: str(s.name) || "Deadline", time: /^\d\d:\d\d$/.test(s.time) ? s.time : "17:00", weekStart: (+s.weekStart || 0) % 7, weekday: (+s.weekday || 0) % 7, monthDay: Math.min(31, Math.max(1, +s.monthDay || 1)), warn: Math.max(0, +s.warn || 0), since: +s.since || 0, active: s.active !== false, who: Array.isArray(s.who) ? s.who.filter(id) : [], target: { mode: t.mode === "rak" ? "rak" : "persen", val: Math.max(1, +t.val || 100) } });
  });
  if (+c.resetAt > 0) o.resetAt = +c.resetAt;
  if (c.kpi && +c.kpi.target > 0 && +c.kpi.target <= 100 && +c.kpi.warn >= 0 && +c.kpi.warn <= +c.kpi.target) o.kpi = { target: +c.kpi.target, warn: +c.kpi.warn };
  if (!o.sched.length) o.sched = d.sched;
  if (!o.sched.some((s) => s.id === o.primary)) o.primary = o.sched[0].id;
  return o;
}

export function legacyEntry(rack: string, d: any): Entry {
  const t = String(d.t || "");
  return { id: `legacy|${rack}|${t}`, t, a: "ok", rack, area: String(d.area || ""), pic: d.pic ? slug(d.pic) : "", name: String(d.pic || ""), type: d.type === "item" ? "item" : "stock", rows: Array.isArray(d.rows) ? d.rows : [] };
}
export function validEntry(e: any): boolean { return e && typeof e.id === "string" && typeof e.t === "string" && !isNaN(Date.parse(e.t)) && typeof e.rack === "string" && (e.a === "ok" || e.a === "batal" || e.a === "simpan" || e.a === "adj"); }
const simpanan = (e: any) => (e.a === "adj" ? { ids: (Array.isArray(e.ids) ? e.ids : []).map(String), dt: /^\d{4}-\d{2}-\d{2}$/.test(e.dt) ? e.dt : "", un: e.un ? 1 : undefined } : e.a !== "simpan" ? {} : { ids: (Array.isArray(e.ids) ? e.ids : []).map(String), upd: Object.fromEntries(Object.entries<any>(e.upd || {}).filter(([k]) => /^[A-Z0-9]{1,8}$/.test(k)).map(([k, v]) => [k, +v || 0])) });
export const fixEntry = (e: any): Entry => Object.assign({}, e, simpanan(e), { rows: (Array.isArray(e.rows) ? e.rows : []).filter(Boolean).map((x: any) => ({ sku: String(x.sku), name: String(x.name), sys: +x.sys || 0, act: +x.act || 0, x: x.x ? 1 : 0 })), type: e.type === "item" ? "item" : "stock" });
