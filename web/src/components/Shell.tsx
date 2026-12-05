import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { VirtualList } from "./VirtualList.tsx";
import type { Role } from "../lib/types.ts";
import { ROLE } from "../domain/config.ts";
import { identity, me } from "../domain/derive.ts";
import { dcOn } from "../domain/dc.ts";
import { D, DEMO, R, S, isWide, repaint, setNav } from "../store/state.ts";
import { ini } from "../lib/util.ts";
import { exitDemo, resetDemo } from "../store/demo.ts";
import { closeSheet, logout } from "../store/rack.ts";
import { UI, dismiss, type NKind } from "../store/ui.ts";
import { NET } from "../lib/net.ts";
import { Btn, SearchBox, run, useModal } from "./ui.tsx";
import { SaveBar } from "./SaveBar.tsx";
import { openPalette } from "./Palette.tsx";
import { Icon, Logo, type IconName } from "./icons.tsx";
import { RackSheet } from "../features/RackSheet.tsx";
import { AreaSheet, DueSheet, PicSheet, RackCfgSheet } from "../features/settings/Sheets.tsx";

export const TABS: Record<Role, [IconName, string][]> = {
  pic: [["home","Beranda"],["rak","Rak"],["dc","DC"],["adj","Hasil"],["data","Data"]],
  supervisor: [["mon","Monitor"],["dash","Dashboard"],["sel","Selisih"],["adj","Hasil"],["dc","DC"],["hist","Riwayat"]],
  admin: [["mon","Monitor"],["dash","Dashboard"],["sel","Selisih"],["adj","Hasil"],["rak","Rak"],["dc","DC"],["data","Data"],["set","Pengaturan"]],
};
/* menu DC hanya tampil untuk pengguna yang diberi akses (Admin selalu) */
export const tabsOf = (role: Role) => TABS[role].filter((t) => t[0] !== "dc" || dcOn(me()));
export function Header() {
  const who = identity(), p = who.p, pend = D.log.filter((e) => !e.s).length;
  const local = !R.db && (R.connected || !(window as any).claude);
  const s = R.sync, putus = s.on && (s.state === "offline" || s.state === "error");
  const net = DEMO ? "Demo" : s.on && s.state === "login" ? "Belum tersambung · data hanya di HP ini" : putus && NET.online ? "Data bersama terputus · mencoba lagi" : s.on && s.state === "wait" && NET.online ? "Memuat data bersama…" : !NET.online ? (pend ? `Offline · ${pend} hasil menunggu dikirim` : "Offline · data tersimpan di HP") : !R.db ? (local ? "Mode lokal (hanya di HP ini)" : "Menghubungkan…") : pend ? `${pend} hasil belum terkirim${R.blocked ? " (akun hanya bisa lihat)" : ""}` : "Tersinkron";
  const dot = !DEMO && (!NET.online || putus || s.state === "login" || s.state === "wait") ? "bg-(--wa-d)" : DEMO || local ? "bg-(--idle-d)" : !R.db || pend ? "bg-(--wa-d)" : "bg-(--ok-d)";
  /* layar login punya hero sendiri; bilah atas hanya muncul setelah masuk atau saat menunggu/ditolak */
  const login = !p && !who.wait && !who.block;
  if (login && !DEMO) return null;
  const title = p ? tabsOf(p.role).find((t) => t[0] === S.tab)?.[1] || "" : "SO Rak WMS";
  return (
    <header id="ab" className="sticky top-[env(safe-area-inset-top,0px)] z-5 border-b border-bd bg-cd/90 backdrop-blur-md">
      {UI.stale && (
        <div id="stalebar" role="status" className="border-b border-bd bg-pbg text-[13px] font-semibold text-pri">
          <div className="mx-auto flex w-full cw items-center justify-between gap-2 px-3.5 py-1 md:px-6">
            <span>Versi baru aplikasi tersedia.</span>
            <Btn cls="sm min-h-11! flex-none compact:min-h-8!" data-act="reload" onClick={() => location.reload()}>Muat ulang</Btn>
          </div>
        </div>
      )}
      {DEMO && (
        <div id="demobar" className="border-b border-bd bg-sub text-xs font-medium text-tx2">
          <div className="mx-auto flex w-full cw items-center justify-between gap-2 px-3.5 py-1 md:px-6">
            <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="size-1.5 rounded-full bg-(--wa-d)" /><span className="font-semibold tracking-[.03em] uppercase">Mode demo</span><span className="text-mut">· data contoh</span></span>
            <span className="flex gap-1">
              <button type="button" data-act="reset-demo" className="min-h-8 cursor-pointer rounded-md px-2.5 font-semibold text-tx2 hover:bg-track compact:min-h-6" onClick={() => run(resetDemo)}>Reset</button>
              <button type="button" data-act="exit-demo" className="min-h-8 cursor-pointer rounded-md border border-bd2 bg-cd px-2.5 font-semibold text-tx2 hover:bg-sub compact:min-h-6" onClick={exitDemo}>Keluar</button>
            </span>
          </div>
        </div>
      )}
      {!login && (
        <div className="mx-auto flex min-h-13 w-full cw items-center justify-between gap-3 px-3.5 py-1.5 md:min-h-14 md:px-6">
          <div className="flex min-w-0 items-center gap-1.5">
            {p && (
              <button type="button" data-act="menu" aria-label="Buka menu" onClick={() => setNav(true)} className="-ml-2.5 grid size-11 flex-none cursor-pointer place-items-center rounded-lg text-tx2 hover:bg-bg md:hidden">
                <Icon name="menu" className="size-5" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="m-0! block truncate text-base! leading-tight tracking-tight md:text-[17px]!">{title || "Pilih pengguna"}</h1>
              <div className="flex items-center gap-1.5 text-xs text-mut"><i aria-hidden="true" className={`size-1.5 flex-none rounded-full ${dot}`} /><span className="truncate">{net}</span></div>
            </div>
          </div>
          {p && (
            <div className="flex flex-none items-center gap-2.5">
              <button type="button" data-act="palette" aria-label="Cari rak atau menu (Ctrl+K)" title="Cari (Ctrl+K)" onClick={openPalette} className="grid size-11 flex-none cursor-pointer place-items-center rounded-lg text-tx2 hover:bg-bg compact:size-9"><Icon name="search" className="size-5" /></button>
              <span className="av" aria-hidden="true">{ini(p.name)}</span>
              <div className="hidden min-w-0 leading-tight sm:block"><b className="block max-w-40 truncate text-[13px]">{p.name}</b><span className="block text-xs text-mut">{ROLE[p.role]}</span></div>
              {!who.locked && <button type="button" className="btn s sm ml-1 hidden! min-h-11! sm:inline-flex! compact:min-h-8!" onClick={() => run(logout)}>Ganti</button>}
            </div>
          )}
        </div>
      )}
      {p && <SaveBar />}
    </header>
  );
}
const MAXBAR = 4; /* bilah bawah di HP maksimal 4 tab utama (peran dengan 5 menu, mis. PIC, menampilkan semuanya); semua menu ada di drawer lewat tombol ☰ di bilah atas */
function RailBtn({ label, icon, onClick, expanded }: { label: string; icon: IconName; onClick: () => void; expanded: boolean }) {
  return (
    <button type="button" aria-label={label} aria-expanded={expanded} aria-controls="nav-items" data-act="nav-toggle" onClick={onClick} className="grid size-11 flex-none cursor-pointer place-items-center rounded-lg text-mut transition-colors hover:bg-bg hover:text-tx compact:size-9">
      <Icon name={icon} className="size-5" />
    </button>
  );
}
const go = (k: string) => run(() => { S.tab = k; S.msg = ""; if (S.nav && !isWide()) S.nav = false; repaint(); });
/* pemisah kelompok menu administrasi */
const startsGroup = (role: Role, k: string) => role === "admin" && k === "data";
const Count = ({ n, cls }: { n: number; cls: string }) => <em className={`min-w-4.5 rounded-full bg-er px-1 text-center text-[11px] leading-4.5 font-semibold not-italic tabular-nums text-onp ${cls}`}>{n}</em>;
/* HP: bilah tab di bawah (maks. 4 tab utama) + drawer menu penuh dari bilah atas (☰). Tablet/desktop: sidebar kiri (rail ikon+label, bisa dilebarkan). Satu elemen <nav>, tampilan dibedakan CSS. */
export function Nav({ role, badge }: { role: Role; badge: number }) {
  const open = S.nav, tabs = tabsOf(role);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Escape" && !UI.dlg && !S.sheet && S.nav && !isWide()) setNav(false); };
    document.addEventListener("keydown", f); return () => document.removeEventListener("keydown", f);
  }, []);
  const badgeOf = (k: string) => (k === "home" || k === "mon") && badge > 0 ? badge : 0;
  return (
    <>
      {open && <div className="fixed inset-0 z-6 hidden bg-[rgb(16_24_40/.3)] md:block lg:hidden" aria-hidden="true" onClick={() => setNav(false)} />}
      <nav id="nav" aria-label="Menu utama" className={`fixed inset-x-0 bottom-0 z-7 flex flex-row border-t border-bd bg-cd pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] md:inset-x-auto md:inset-y-0 md:left-0 md:flex-col md:border-t-0 md:border-r md:pt-[env(safe-area-inset-top,0px)] md:pr-0 md:transition-[width] md:duration-200 ${open ? "md:w-58 md:shadow-(--sh3) lg:shadow-none" : "md:w-19"}`}>
        <div className={`hidden h-14 flex-none items-center border-b border-bd md:flex ${open ? "justify-between px-3" : "justify-center"}`}>
          {open ? (
            <>
              <div className="flex min-w-0 items-center gap-2.5"><Logo /><b className="truncate text-sm tracking-tight">SO Rak WMS</b></div>
              <RailBtn label="Ciutkan menu" icon="left" expanded onClick={() => setNav(false)} />
            </>
          ) : <RailBtn label="Buka menu" icon="menu" expanded={false} onClick={() => setNav(true)} />}
        </div>
        <div id="nav-items" className={`flex w-full flex-1 flex-row items-stretch md:flex-col md:gap-0.5 md:overflow-y-auto ${open ? "md:p-2" : "md:px-1 md:py-2"}`}>
          {tabs.map(([k, l], i) => {
            const on = S.tab === k, b = badgeOf(k), hide = i >= (tabs.length <= 5 ? 5 : MAXBAR);
            return (
              <div key={k} className="contents">
                {startsGroup(role, k) && <hr aria-hidden="true" className="mx-2 my-1.5 hidden border-bd md:block" />}
                <button type="button" data-tab={k} aria-label={l} aria-current={on ? "page" : undefined} title={l}
                  className={`relative min-w-0 cursor-pointer select-none items-center justify-center font-medium transition-colors ${hide ? "hidden md:flex" : "flex"} min-h-14 flex-1 flex-col gap-0.5 px-1 text-[11px] md:flex-none md:rounded-lg ${open ? "md:min-h-11 md:w-full md:compact:min-h-10 md:flex-row md:justify-start md:gap-3 md:px-3 md:text-sm" : "md:min-h-13 md:w-full md:px-0.5 md:py-1.5 md:text-[11px]"} ${on ? "font-semibold text-pri md:bg-pbg" : "text-mut md:hover:bg-bg md:hover:text-tx"}`}
                  onClick={() => go(k)}>
                  <span className="relative grid flex-none place-items-center">
                    <Icon name={k} className="size-5" />
                    {b > 0 && <Count n={b} cls="absolute -top-1.5 left-3 md:hidden" />}
                  </span>
                  {on && <i aria-hidden="true" className="absolute inset-x-0 top-0 mx-auto h-0.5 w-9 rounded-b-full bg-pri md:hidden" />}
                  <span className={`max-w-full truncate leading-tight ${open ? "md:flex-1 md:text-left" : ""}`}>{l}</span>
                  {b > 0 && <Count n={b} cls={`hidden md:block ${open ? "md:ml-auto" : "md:absolute md:top-0.5 md:right-1.5"}`} />}
                </button>
              </div>
            );
          })}
        </div>
      </nav>
      {open && <Drawer role={role} badgeOf={badgeOf} />}
    </>
  );
}
function Drawer({ role, badgeOf }: { role: Role; badgeOf: (k: string) => number }) {
  const who = identity(), p = who.p, ref = useModal<HTMLElement>();
  return (
    <div id="drawer" className="fixed inset-0 z-9 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="drb absolute inset-0 bg-[rgb(16_24_40/.45)]" onClick={() => setNav(false)} />
      <aside ref={ref} tabIndex={-1} className="drw absolute inset-y-0 left-0 flex w-[280px] max-w-[86vw] flex-col bg-cd pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] shadow-(--sh3) outline-none">
        <div className="flex h-14 flex-none items-center justify-between border-b border-bd pr-2 pl-4">
          <div className="flex min-w-0 items-center gap-2.5"><Logo /><b className="truncate text-[15px] tracking-tight">SO Rak WMS</b></div>
          <button type="button" data-act="menu-close" aria-label="Tutup menu" onClick={() => setNav(false)} className="grid size-11 cursor-pointer place-items-center rounded-lg text-mut hover:bg-bg hover:text-tx"><Icon name="x" className="size-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {tabsOf(role).map(([k, l]) => {
            const on = S.tab === k, b = badgeOf(k);
            return (
              <div key={k}>
                {startsGroup(role, k) && <hr aria-hidden="true" className="mx-2 my-1.5 border-bd" />}
                <button type="button" data-tab={k} aria-current={on ? "page" : undefined} onClick={() => go(k)}
                  className={`mb-0.5 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium transition-colors ${on ? "bg-pbg font-semibold text-pri" : "text-tx2 hover:bg-bg"}`}>
                  <Icon name={k} className="size-5" />
                  <span className="flex-1">{l}</span>
                  {b > 0 && <Count n={b} cls="" />}
                </button>
              </div>
            );
          })}
        </div>
        {p && (
          <div className="flex-none border-t border-bd p-3">
            <div className="flex items-center gap-3 px-1">
              <span className="av" aria-hidden="true">{ini(p.name)}</span>
              <div className="min-w-0 leading-tight"><b className="block truncate text-sm">{p.name}</b><span className="mut">{ROLE[p.role]}</span></div>
            </div>
            {!who.locked && <button type="button" data-act="switch-user" onClick={() => { setNav(false); run(logout); }} className="btn s block mt-3"><Icon name="out" />Ganti pengguna</button>}
          </div>
        )}
      </aside>
    </div>
  );
}

export function SheetHost() {
  const s = S.sheet; if (!s) return null;
  const key = s.kind === "rack" ? `rack-${s.n}` : s.kind === "area" || s.kind === "rackcfg" ? `${s.kind}-${s.code}` : `${s.kind}-${s.id}`;
  return <SheetPanel key={key} />;
}
function SheetPanel() {
  const ref = useModal<HTMLDivElement>(), s = S.sheet!;
  return (
    <div id="sh" className="ov">
      <div ref={ref} tabIndex={-1} className="pn" id="shc" role="dialog" aria-modal="true" aria-label="Detail">
        {s.kind === "rack" ? <RackSheet sh={s} /> : s.kind === "pic" ? <PicSheet id={s.id} preset={s.role} /> : s.kind === "area" ? <AreaSheet code={s.code} /> : s.kind === "rackcfg" ? <RackCfgSheet code={s.code} /> : <DueSheet id={s.id} />}
      </div>
    </div>
  );
}
/* Susunan isi panel: SheetHead, lalu .sb (isi yang bisa digulir), lalu .sf (aksi utama, selalu terlihat) */
export function SheetHead({ title, sub }: { title: string; sub?: string }) {
  return <div className="sh-h"><div className="min-w-0"><h1 className="truncate">{title}</h1>{sub && <div className="mut">{sub}</div>}</div><Btn cls="s icon -mr-1" aria-label="Tutup" title="Tutup (Esc)" icon="x" onClick={closeSheet} /></div>;
}
/* Daftar item yang bisa dicari (nama atau kode). Penyaringan memakai indeks + useDeferredValue; daftar divirtualisasi, jadi ribuan item tetap ringan */
function PickList({ list, onPick }: { list: [string, string][]; onPick: (code: string) => void }) {
  const [q, setQ] = useState(""), dq = useDeferredValue(q); /* tanpa jeda tetap: penyaringan berindeks murah; React menunda render daftar bila pengguna masih mengetik */
  const low = useMemo(() => list.map(([c, n]) => (c + "\n" + n).toLowerCase()), [list]); /* indeks huruf kecil: sekali per daftar, bukan per ketikan */
  const k = dq.trim().toLowerCase(), hit = useMemo(() => (k ? list.filter((_, i) => low[i].includes(k)) : list), [list, low, k]);
  return (
    <>
      <div className="flex"><SearchBox id="pickq" autoFocus label="Cari nama atau kode item" placeholder="Cari nama atau kode item" value={q} onChange={setQ} /></div>
      <div className="mut mt-2 mb-1.5">{hit.length} item</div>
      <div className="max-h-[40dvh] overflow-auto rounded-lg border border-bd" id="picklist">
        <VirtualList items={hit} keyOf={([c]) => c} est={52} overscan={300} row={([c, n]) => (
          <button type="button" className="rk pick" data-pick={c} onClick={() => onPick(c)}>
            <span className="min-w-0 flex-1"><b className="block truncate">{n}</b><span className="mut">Kode Item {c}</span></span>
            <Icon name="plus" className="size-4 text-mut" />
          </button>
        )} />
        {!hit.length && <div className="mut p-3">Tidak ada yang cocok. Ketuk "Ketik manual" kalau barangnya belum ada di daftar.</div>}
      </div>
    </>
  );
}
function DialogBody() {
  const d = UI.dlg!, o = d.o, ref = useModal<HTMLDivElement>();
  const [v, setV] = useState<string>(o.select ? o.select[0]?.[0] ?? "" : "");
  const yes = () => d.done(o.input || o.select ? v : true);
  return (
    <div id="dlg" className="ov dlg">
      <div ref={ref} tabIndex={-1} className="pn" id="dlgc" role="alertdialog" aria-modal="true" aria-label="Konfirmasi">
        <div className="min-h-0 overflow-y-auto p-4 md:p-5">
          <div className="flex items-start gap-3">
            {!(o.pick || o.input || o.select) && <span className={`grid size-9 flex-none place-items-center rounded-lg ${o.danger ? "bg-ebg text-er" : "bg-pbg text-pri"}`} aria-hidden="true"><Icon name={o.danger ? "alert" : "info"} className="size-4.5" /></span>}
            <div className={`min-w-0 flex-1 text-sm leading-relaxed whitespace-pre-line ${o.pick || o.input || o.select ? "mb-3 font-semibold" : "pt-1.5"}`}>{d.msg}</div>
          </div>
          {o.file && (
            <div className="mt-3 grid gap-2">
              {/* tautan sungguhan yang diketuk pengguna: satu-satunya cara unduh yang diterima semua browser tablet, termasuk browser dalam aplikasi */}
              <a className="btn" href={o.file.url} download={o.file.name} rel="noopener" data-dlg="file"><Icon name="down" className="size-4" />Simpan file</a>
              {o.file.canShare && <button type="button" className="btn s" data-dlg="share" onClick={() => o.file!.share()}>Bagikan / Simpan ke File</button>}
            </div>
          )}
          {o.pick && <PickList list={o.pick} onPick={(c) => d.done(c)} />}
          {o.input && <input id="dlgi" autoFocus type={o.input} {...(o.input === "password" ? { inputMode: "numeric" as const, autoComplete: "off" } : {})} aria-label="Isian" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); yes(); } }} />}
          {o.select && <select id="dlgi" autoFocus aria-label="Pilihan" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); yes(); } }}>{o.select.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        </div>
        <div className="sf md:justify-end md:[&>.btn]:flex-none md:[&>.btn]:min-w-24">
          {!o.info && <button type="button" className="btn s" data-dlg="no" onClick={() => d.done(null)}>Batal</button>}
          <button type="button" className={`btn ${o.danger ? "border-er! bg-er! text-onp!" : ""}`} data-dlg="yes" autoFocus={!o.input && !o.select && !o.pick} onClick={yes}>{o.ok || "Ya"}</button>
        </div>
      </div>
    </div>
  );
}
export const Dialog = () => (UI.dlg ? <DialogBody key={UI.dlg.n} /> : null);
const NICON: Record<Exclude<NKind, "load">, IconName> = { ok: "check", er: "alert", wa: "sel", in: "info" };
/* Notifikasi ringkas: kartu kecil di bawah (di atas menu bawah di HP; pojok kanan bawah di layar lebar), satu baris judul + isi.
   Saat panel/dialog terbuka: HP memindahkannya ke atas (panel menutup bawah layar); layar lebar menggesernya ke kiri panel.
   Kartu tidak menghalangi ketukan ke halaman di bawahnya; hanya tombol aksi dan Tutup yang bisa ditekan. */
export function Toasts() {
  const busy = !!(S.sheet || UI.dlg);
  const pos = busy
    ? "top-[calc(10px+env(safe-area-inset-top,0px))] md:top-auto md:right-[524px] md:bottom-6 md:left-auto md:translate-x-0"
    : "bottom-[calc(76px+env(safe-area-inset-bottom,0px))] md:right-6 md:bottom-6 md:left-auto md:translate-x-0";
  return (
    <div id="toasts" role="region" aria-label="Notifikasi" aria-live="polite" className={`pointer-events-none fixed left-1/2 z-99 flex w-[min(24rem,calc(100%-24px))] -translate-x-1/2 flex-col-reverse gap-2 md:w-88 ${pos}`}>
      {UI.notes.map((n) => (
        <div key={n.id} className={`note ${n.kind}`} data-kind={n.kind} role={n.kind === "er" ? "alert" : undefined}>
          <span className="note-i" aria-hidden="true">{n.kind === "load" ? <i className="spin" /> : <Icon name={NICON[n.kind]} className="size-3 stroke-[2.5]!" />}</span>
          <div className="min-w-0 flex-1">
            <b className="note-t" data-t>{n.title}</b>
            {n.detail && <div className="note-d">{n.detail}</div>}
            {n.tab && !busy && S.tab !== n.tab[0] && <div className="note-ac"><button type="button" className="note-a" onClick={() => { S.tab = n.tab![0]; S.msg = ""; dismiss(n.id); repaint(); }}>{n.tab[1]}</button></div>}
          </div>
          {(n.kind === "er" || n.kind === "wa") && <button type="button" className="note-x" aria-label="Tutup notifikasi" onClick={() => dismiss(n.id)}><Icon name="x" /></button>}
        </div>
      ))}
    </div>
  );
}
export function useKeys() {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Escape") { if (UI.dlg) UI.dlg.done(null); else if (S.sheet) closeSheet(); } };
    document.addEventListener("keydown", f); return () => document.removeEventListener("keydown", f);
  }, []);
}
