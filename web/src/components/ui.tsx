import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { originOf } from "../lib/origin.ts";
import type { Alert, Eval } from "../lib/types.ts";
import { ST } from "../domain/config.ts";
import { UI, notify } from "../store/ui.ts";
import { Icon, type IconName } from "./icons.tsx";

/* Kunci aksi: cegah ketuk ganda selama aksi async berjalan */
let working = false;
export async function run(f: () => unknown) {
  if (working) return; working = true;
  try { await f(); } catch (e: any) { console.error(e); notify("er", e && e.xlsx ? "Excel belum siap" : "Terjadi kesalahan", { detail: e && e.xlsx ? e.message : "Coba lagi.", key: "run" }); } finally { working = false; }
}
export function Btn({ onClick, cls = "", icon, children, ...p }: { onClick: () => unknown; cls?: string; icon?: IconName; children?: ReactNode; [k: string]: any }) {
  const [busy, setBusy] = useState(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  /* pemutar hanya untuk aksi async, dan tidak ditampilkan selagi menunggu jawaban di dialog */
  const click = () => run(async () => {
    const r = onClick(); if (!r || typeof (r as Promise<unknown>).then !== "function") return;
    setBusy(true); try { await r; } finally { if (alive.current) setBusy(false); }
  });
  const spin = busy && !UI.dlg;
  return <button type="button" className={`btn ${cls}`} {...p} aria-busy={spin || undefined} onClick={click}>{spin ? <i className="spin" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}{children}</button>;
}
export function Chip({ on, onClick, cls = "", children }: { on: boolean; onClick: () => unknown; cls?: string; children?: ReactNode; key?: string }) {
  return <button type="button" className={`chip ${cls} ${on ? "on" : ""}`} aria-pressed={on} onClick={() => run(onClick)}>{children}</button>;
}
export const Pill = ({ r }: { r: Pick<Eval, "st" | "late"> }) => <span className={`tg ${ST[r.st][1]}`}>{ST[r.st][0]}{r.st === "ok" && r.late ? " (terlambat)" : ""}</span>;
export const Bar = ({ a, b, cls = "" }: { a: number; b: number; cls?: string }) => <div className={`bar ${cls}`}><i style={{ width: `${b ? Math.min(100, Math.round((a / b) * 100)) : 0}%` }} /></div>;
export const Stats = ({ items }: { items: [ReactNode, string][] }) => <div className="gr">{items.map(([v, l]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}</div>;

/* Pesan dengan ikon. kind: "" peringatan, "er" kesalahan, "in" informasi. */
export const Note = ({ kind = "", children, cls = "", ...p }: { kind?: "" | "er" | "in"; children?: ReactNode; cls?: string; [k: string]: any }) =>
  <div className={`al ${kind} ${cls}`} {...p}><Icon name={kind === "in" ? "info" : kind === "er" ? "alert" : "sel"} /><div className="min-w-0 flex-1">{children}</div></div>;
/* Panel peringatan ringkas: 3 teratas, sisanya bisa dibuka */
export function Alerts({ list }: { list: Alert[] }) {
  if (!list.length) return null;
  const one = (a: Alert) => <li key={a.k} className={`al ${a.lvl} m-0! rounded-none! border-0! border-t! border-bd! bg-cd! text-tx2!`}><Icon name={a.lvl ? "alert" : "sel"} className={`size-4 ${a.lvl ? "text-er" : "text-wa"}`} /><span className="min-w-0 flex-1">{a.text}</span></li>;
  return (
    <section className="cd flush" aria-label="Peringatan">
      <div className="flex items-center gap-2 px-3.5 py-2.5 compact:px-4"><h2 className="cd-t m-0!">Peringatan</h2><span className={`tg ${list.some((a) => a.lvl) ? "od" : "w"}`}>{list.length}</span></div>
      <ul className="m-0! list-none! p-0!">{list.slice(0, 3).map(one)}</ul>
      {list.length > 3 && <details className="border-t border-bd"><summary className="min-h-11 px-3.5 py-3 text-[13px] text-pri compact:min-h-0 compact:px-4 compact:py-2.5">{list.length - 3} peringatan lain</summary><ul className="m-0! list-none! p-0!">{list.slice(3).map(one)}</ul></details>}
    </section>
  );
}
export const Options = ({ list }: { list: [string | number, string][] }) => <>{list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>;

/* Kartu dengan judul. flush: isi menempel ke tepi (untuk tabel). */
export function Card({ title, desc, actions, flush, cls = "", children, ...p }: { title?: ReactNode; desc?: ReactNode; actions?: ReactNode; flush?: boolean; cls?: string; children?: ReactNode; [k: string]: any }) {
  return (
    <section className={`cd ${flush ? "flush" : ""} ${cls}`} {...p}>
      {(title || actions) && <div className="cd-h"><div className="min-w-0">{title && <h2 className="cd-t m-0!">{title}</h2>}{desc && <div className="cd-d">{desc}</div>}</div>{actions}</div>}
      {children}
    </section>
  );
}
/* Tabel responsif (gaya di index.css). head: [label, rata kanan?]. Baris memakai class "tr"; sel "end" | "sub" | "dk" | "mb". */
export function Table({ cols, head, children, label, ...p }: { cols: string; head: (string | [string, "right"])[]; children?: ReactNode; label?: string; [k: string]: any }) {
  return (
    <div className="tbl" style={{ "--cols": cols } as any} {...p}>
      <div className="th" aria-hidden="true">{head.map((h, i) => (typeof h === "string" ? <span key={i}>{h}</span> : <span key={i} className="right">{h[0]}</span>))}</div>
      {label ? <div role="list" aria-label={label}>{children}</div> : children}
    </div>
  );
}
export function Empty({ icon = "info", title, children, action }: { icon?: IconName; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <span className="mb-3 grid size-10 place-items-center rounded-lg border border-bd bg-sub text-mut"><Icon name={icon} className="size-5" /></span>
      <b className="text-sm">{title}</b>
      {children && <div className="mut mt-1 max-w-sm">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ---- Filter: satu set komponen supaya semua toolbar filter seragam (gaya di index.css: .fb .seg .fchips .fs .fi) ---- */
export const FilterBar = ({ children, cls = "", label = "Filter" }: { children?: ReactNode; cls?: string; label?: string }) =>
  <div className={`fb ${cls}`} role="group" aria-label={label}>{children}</div>;
/* Pilihan tunggal untuk 2–4 opsi pendek (mis. Belum SO / Semua). Tombol dengan aria-pressed, sama seperti Chip. */
export function Seg({ value, options, onChange, label }: { value: string; options: [string, ReactNode][]; onChange: (v: string) => unknown; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => run(() => onChange(v))}>{l}</button>)}</div>;
}
/* Baris chip untuk opsi banyak: satu baris yang bisa digeser di HP, membungkus di layar lebar. */
export const ChipRow = ({ children, label, cls = "" }: { children?: ReactNode; label: string; cls?: string }) =>
  <div className={`fchips ${cls}`} role="group" aria-label={label}>{children}</div>;
/* Dropdown filter. list[0] adalah opsi "semua" (nilai ""); saat nilainya dipilih, kontrol diberi penanda aktif. */
export const FilterSelect = ({ value, onChange, label, list, id, cls = "" }: { value: string; onChange: (v: string) => void; label: string; list: [string | number, string][]; id?: string; cls?: string }) =>
  <select id={id} className={`fs ${cls}`} aria-label={label} data-on={value !== ""} value={value} onChange={(e) => onChange(e.target.value)}><Options list={list} /></select>;
/* Kotak cari dengan ikon dan tombol hapus. Tanpa label → pakai <label htmlFor={id}> dari luar. */
export function SearchBox({ id, value, onChange, placeholder, label, autoFocus }: { id?: string; value: string; onChange: (v: string) => void; placeholder: string; label?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className={`fi ${value !== "" ? "has" : ""}`}>
      <Icon name="search" />
      <input ref={ref} id={id} type="text" autoFocus={autoFocus} autoComplete="off" spellCheck={false} enterKeyHint="search" placeholder={placeholder} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
      {value !== "" && <button type="button" aria-label="Hapus pencarian" onClick={() => { onChange(""); ref.current?.focus(); }}><Icon name="x" /></button>}
    </div>
  );
}
export const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children?: ReactNode; key?: string }) =>
  <label className="ck"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>;

/* Panel modal: fokus dipindah ke dalam, Tab tidak keluar panel, dan fokus dikembalikan saat ditutup */
const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
export function useModal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => { originOf(ref.current); }, []); /* gerak tumbuh dari tombol yang diketuk (lib/origin.ts) */
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const before = document.activeElement as HTMLElement | null;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const f = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => x.offsetParent !== null); if (!f.length) return;
      const first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || a === el)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    };
    el.addEventListener("keydown", key);
    return () => { el.removeEventListener("keydown", key); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  return ref;
}
