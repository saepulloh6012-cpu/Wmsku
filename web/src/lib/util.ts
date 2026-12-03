/* urut natural (A2 < A10). Satu Collator dipakai ulang: hasil sama dengan localeCompare(…, {numeric:true}) tetapi jauh lebih cepat untuk ribuan rak. */
const COLL = new Intl.Collator(undefined, { numeric: true });
export const nat = (a: unknown, b: unknown) => COLL.compare(String(a), String(b));
/* buang galat pecahan biner (2.2 + 1 = 3.2000000000000002) untuk qty desimal; angka bulat tidak berubah */
export const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
export const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (t: number | string | Date) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const today = () => ymd(Date.now());
export const slug = (s: string) => "p_" + String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_");
/* Satu formatter dipakai ulang: hasil sama dengan toLocaleString, tetapi jauh lebih cepat untuk daftar panjang */
const formatter = (o: Intl.DateTimeFormatOptions) => { let f: Intl.DateTimeFormat | undefined; return (t: number | string) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? "Invalid Date" : (f ||= new Intl.DateTimeFormat("id-ID", o)).format(d); }; };
export const fdt = formatter({ weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const fdl = formatter({ weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const fdy = formatter({ day: "numeric", month: "short" });
export function dur(ms: number) {
  const m = Math.max(0, Math.floor(Math.abs(ms) / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d} hari ${h} jam` : h ? `${h} jam ${m % 60} mnt` : `${m % 60} mnt`;
}
export const dayStart = (t: number | Date) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const atTime = (d: Date, hm: string) => { const [h, m] = hm.split(":").map(Number), x = new Date(d); x.setHours(h, m, 0, 0); return x.getTime(); };
export const dateVal = (s: string) => (/^\d{4}-\d\d-\d\d$/.test(s) ? new Date(s + "T00:00:00").getTime() : 0);
export async function hashPin(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("so-rak:" + s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/* inisial untuk avatar, mis. "Admin Demo" menjadi "AD" */
export const ini = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => (w[0] || "").toUpperCase()).join("") || "?";
