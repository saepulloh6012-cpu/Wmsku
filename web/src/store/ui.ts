/* Notifikasi dan dialog konfirmasi */
import { repaint } from "./state.ts";

/* pick: daftar [kode, nama] yang bisa dicari; mengetuk satu baris menutup dialog dengan kodenya. Tombol ok menutup dengan true (mis. "ketik manual"). */
export interface AskOpts { file?: { name: string; url: string; canShare: boolean; share: () => void; onSave?: () => void }; input?: "text" | "password"; select?: [string, string][]; pick?: [string, string][]; info?: boolean; ok?: string; danger?: boolean }

/* Jenis: ok berhasil, er gagal, wa perlu perhatian, in keterangan, load sedang diproses (diganti hasilnya lewat key yang sama). */
export type NKind = "ok" | "er" | "wa" | "in" | "load";
/* key: notifikasi dengan key sama saling menggantikan. tab: tombol "Lihat" menuju tab itu. */
export interface NOpts { detail?: string; key?: string; tab?: [string, string]; ms?: number }
export interface Notif extends NOpts { id: number; kind: NKind; title: string; key: string }
export const UI = { notes: [] as Notif[], stale: false, dlg: null as null | { n: number; msg: string; o: AskOpts; done: (v: string | boolean | null) => void } };
const MS: Record<NKind, number> = { ok: 3200, in: 3500, wa: 5500, er: 7000, load: 30000 }, MAX = 3;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const stop = (n: Notif) => { clearTimeout(timers.get(n.id)); timers.delete(n.id); };
function remove(match: (n: Notif) => boolean) { const out = UI.notes.filter(match); if (!out.length) return; out.forEach(stop); UI.notes = UI.notes.filter((n) => !out.includes(n)); repaint(); }
export const dismiss = (id: number) => remove((n) => n.id === id);
export const clearNotes = () => remove(() => true);
export const dismissKey = (...keys: string[]) => remove((n) => keys.includes(n.key));
let seq = 0;
export function notify(kind: NKind, title: string, o: NOpts = {}) {
  /* getar singkat di perangkat sentuh: berhasil = ringan, gagal = dua denyut (peringatan deadline sudah getar sendiri) */
  if ((kind === "ok" || kind === "er") && o.key !== "deadline") try { if ((navigator as any).userActivation?.hasBeenActive !== false) navigator.vibrate?.(kind === "ok" ? 12 : [40, 60, 40]); } catch { /* tidak didukung */ }
  const n: Notif = { ...o, kind, title, id: ++seq, key: o.key || `${kind}|${title}|${o.detail || ""}` };
  UI.notes.filter((x) => x.key === n.key).forEach(stop);
  const list = [n, ...UI.notes.filter((x) => x.key !== n.key)];
  /* penuh: buang yang paling lama, tetapi pesan gagal dipertahankan selama masih ada pilihan lain */
  while (list.length > MAX) { let i = list.length - 1; while (i > 0 && list[i].kind === "er") i--; stop(list.splice(i || list.length - 1, 1)[0]); }
  UI.notes = list; timers.set(n.id, setTimeout(() => dismiss(n.id), o.ms ?? MS[kind])); repaint();
}
export function ask(msg: string, o: AskOpts = {}): Promise<any> {
  return new Promise((res) => {
    UI.dlg?.done(null);
    UI.dlg = { n: ++seq, msg, o, done: (v) => { UI.dlg = null; repaint(); res(v); } };
    repaint();
  });
}
export const info = (m: string) => ask(m, { info: true, ok: "Mengerti" });
