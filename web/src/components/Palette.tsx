/* Palet perintah (Ctrl/⌘+K, atau tombol cari di bilah atas): pindah halaman, buka rak, dan aksi cepat dari satu kotak cari.
   Panah atas/bawah memilih, Enter menjalankan, Esc menutup. Hanya memuat yang boleh dilakukan peran pengguna. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Icon, type IconName } from "./icons.tsx";
import { tabsOf } from "./Shell.tsx";
import { useModal } from "./ui.tsx";
import { curDone, freshAdmin, identity, mine, progress } from "../domain/derive.ts";
import { S, repaint } from "../store/state.ts";
import { openRack, saveDay } from "../store/rack.ts";

let open = false; const subs = new Set<() => void>();
const set = (v: boolean) => { open = v; subs.forEach((f) => f()); };
export const openPalette = () => set(true);
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const usePaletteKeys = () => useEffect(() => {
  const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && identity().p) { e.preventDefault(); set(!open); } };
  document.addEventListener("keydown", f); return () => document.removeEventListener("keydown", f);
}, []);

interface Cmd { id: string; label: string; hint: string; icon: IconName; run: () => void }
function commands(): Cmd[] {
  const p = identity().p; if (!p) return [];
  const go = (t: string) => () => { S.tab = t; S.msg = ""; repaint(); };
  const out: Cmd[] = tabsOf(p.role).map(([k, l]) => ({ id: "tab-" + k, label: l, hint: "Pindah halaman", icon: k, run: go(k) }));
  const save = p.role === "admin" ? freshAdmin().length : p.role === "pic" ? progress().fresh.length : 0;
  if (p.role !== "supervisor") out.push({ id: "save", label: save ? `Simpan SO hari ini (${save})` : "Simpan SO hari ini", hint: save ? "Aksi" : "Belum ada hasil baru", icon: "down", run: () => { if (save) { if (S.tab !== "rak") S.tab = "rak"; repaint(); void saveDay(); } } });
  if (p.role !== "supervisor") {
    const done = curDone();
    for (const [c, r] of mine()) out.push({ id: "rak-" + c, label: c, hint: `Rak · area ${r.area}${done[c] ? " · selesai" : ""}`, icon: "rak", run: () => { S.tab = "rak"; repaint(); openRack(c); } });
  }
  return out;
}
export function Palette() {
  useSyncExternalStore(sub, () => open);
  if (!open) return null;
  return <Body />;
}
function Body() {
  const [q, setQ] = useState(""), [i, setI] = useState(0), ref = useModal<HTMLDivElement>(), list = useRef<HTMLUListElement>(null), all = useMemo(commands, []);
  const hit = useMemo(() => { const k = q.trim().toLowerCase(); return (k ? all.filter((c) => (c.label + " " + c.hint).toLowerCase().includes(k)) : all.filter((c) => !c.id.startsWith("rak-"))).slice(0, 30); }, [q, all]);
  const sel = Math.min(i, Math.max(0, hit.length - 1));
  useEffect(() => { list.current?.children[sel]?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const jalan = (c?: Cmd) => { if (!c) return; set(false); c.run(); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); set(false); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setI((sel + 1) % Math.max(1, hit.length)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI((sel - 1 + hit.length) % Math.max(1, hit.length)); }
    else if (e.key === "Enter") { e.preventDefault(); jalan(hit[sel]); }
  };
  return (
    <div id="palette" className="fixed inset-0 z-100 grid place-items-start justify-items-center bg-[rgb(16_24_40/.45)] px-3 pt-[12vh]" onMouseDown={(e: { target: unknown; currentTarget: unknown }) => { if (e.target === e.currentTarget) set(false); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label="Cari dan jalankan perintah" tabIndex={-1} onKeyDown={key} className="pal-in w-full max-w-lg overflow-hidden rounded-2xl border border-bd bg-cd shadow-(--sh3)">
        <div className="flex items-center gap-2 border-b border-bd px-3.5">
          <Icon name="search" className="size-4 flex-none text-mut" />
          <input id="pal-q" autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder="Cari rak atau menu…" aria-label="Cari rak atau menu" role="combobox" aria-expanded="true" aria-controls="pal-list" autoComplete="off" className="pal-i min-h-13 w-full" />
          <kbd className="hidden flex-none rounded border border-bd px-1.5 py-0.5 text-[11px] text-mut compact:block">Esc</kbd>
        </div>
        <ul id="pal-list" ref={list} role="listbox" className="m-0 max-h-[50vh] list-none overflow-auto p-1.5">
          {hit.map((c, n) => (
            <li key={c.id} role="option" aria-selected={n === sel} data-cmd={c.id} onMouseMove={() => setI(n)} onClick={() => jalan(c)} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-sm ${n === sel ? "bg-pbg text-pri" : "text-tx"}`}>
              <Icon name={c.icon} className="size-4 flex-none" /><b className="min-w-0 flex-1 truncate font-semibold">{c.label}</b><span className="flex-none text-xs text-mut">{c.hint}</span>
            </li>
          ))}
          {!hit.length && <li className="px-3 py-6 text-center text-sm text-mut">Tidak ada yang cocok</li>}
        </ul>
        <div className="hidden border-t border-bd bg-sub px-3.5 py-2 text-xs text-mut compact:flex gap-4"><span>↑↓ pilih</span><span>Enter jalankan</span><span>Ctrl+K tutup</span></div>
      </div>
    </div>
  );
}
