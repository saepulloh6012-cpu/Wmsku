/* Analisis akurasi interaktif (Dashboard, Admin/Supervisor, hanya baca): filter + breakdown yang saling terhubung + drill-down Rak → baris item.
   Logika dan definisi: domain/accuracy.ts dan docs/KPI.md. Angka tanpa filter identik dengan kartu "Semua area". */
import { useState } from "react";
import type { DoneMap } from "../lib/types.ts";
import { fdt } from "../lib/util.ts";
import { kpiT, owner, pname } from "../domain/derive.ts";
import { fmtPct, type AreaRow } from "../domain/report.ts";
import { sheetFile, saveFile } from "../store/files.ts";
import { notify } from "../store/ui.ts";
import {
  CAUSE_LABEL, EXPORT_HEAD, F0, NO_PIC, breakdown, buildRecs, exportRows, headline, isLens, isScope, issueLines, rackList, scopeAreas, statusOf, withMetric,
  type Cause, type Dim, type Filter, type Group, type Metric, type Rec, type Status,
} from "../domain/accuracy.ts";
import { Btn, Card, Chip, ChipRow, FilterBar, FilterSelect, Note, Seg } from "../components/ui.tsx";

const TONE: Record<string, string> = { ok: "text-ok", wa: "text-wa", er: "text-er", none: "text-mut" };
const ST: Record<Status, [string, string]> = { ok: ["Sesuai", "ok"], bad: ["Tidak sesuai", "od"], wait: ["Belum dicek", ""] };
const DIMS: [Dim, string][] = [["area", "Area"], ["pic", "PIC"], ["cause", "Penyebab"], ["item", "Item"]];
const TARGET_LEN = 12;

/* Tombol di bawah ini sengaja bertumpuk (kartu-baris dan tile angka + label), bukan label satu baris: ditandai `gt` untuk pengecualian di tests/tap-audit.cjs.
   Tinggi tetap ≥ 44px (min-h-11); `gt` di luar `.gr` tidak membawa gaya apa pun. */
/* bar tiga warna: sesuai / tidak sesuai / belum dicek, dalam proporsi total rak */
const Tri = ({ ok, bad, total }: { ok: number; bad: number; total: number }) => {
  const w = (n: number) => `${total ? (n / total) * 100 : 0}%`;
  return <div className="bar my-1! flex" aria-hidden="true"><i className="rounded-none!" style={{ width: w(ok) }} /><i className="rounded-none!" style={{ width: w(bad), background: "var(--idle-d)" }} /></div>;
};

function GroupRow({ g, dim, lens, onPick }: { g: Group; dim: Dim; lens: boolean; onPick: () => void; key?: string }) {
  const h = g.head;
  return (
    <button type="button" className={`gt flex min-h-11 w-full flex-col gap-0.5 border-t border-bd2 px-3.5 py-2.5 text-left first:border-t-0 compact:min-h-9 ${g.on ? "bg-pbg" : "hover:bg-sub"}`} aria-pressed={g.on} data-bar={`${dim}:${g.key}`} onClick={onPick}>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0"><b className="break-words">{g.label}</b>{g.sub && <span className="mut ml-2 text-xs break-words">{g.sub}</span>}</span>
        {h ? <b className={`tabular-nums ${TONE[h.tone]}`} data-pct>{fmtPct(h.p)}</b> : <b className="tabular-nums">{g.racks} rak</b>}
      </span>
      {h ? <>
        <Tri ok={h.ok} bad={h.bad} total={h.k.total} />
        <span className="flex flex-wrap gap-x-3 text-xs"><span>Sesuai <b>{h.ok}</b></span><span>Tidak sesuai <b>{h.bad}</b></span><span className="mut">Belum dicek <b>{h.wait}</b></span>{lens && <span className="tg ip" data-match>{g.match} cocok filter</span>}</span>
      </> : <span className="mut text-xs">{g.racks} rak · {g.lines ?? 0} baris{dim === "item" && g.sub ? ` · ${g.sub}` : ""}</span>}
    </button>
  );
}

function RackRow({ r, f, open, toggle }: { r: Rec; f: Filter; open: boolean; toggle: () => void; key?: string }) {
  const st = statusOf(r, f.metric), il = issueLines(r, f.metric), other = r.lines.filter((l) => l.cause && !il.includes(l));
  const causes = [...new Set(il.map((l) => l.cause!))];
  return (
    <div className="border-t border-bd2 first:border-t-0" data-rack={r.code} data-status={st}>
      <button type="button" className="gt flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-left compact:min-h-9" aria-expanded={open} onClick={toggle}>
        <b className="num">{r.code}</b>
        <span className={`tg ${ST[st][1]}`}>{ST[st][0]}</span>
        <span className="mut text-xs">{r.picName}</span>
        <span className="ml-auto flex flex-wrap gap-1">{causes.map((c) => <span className="tg w" key={c}>{CAUSE_LABEL[c]}</span>)}</span>
        <span className="mut text-xs">{open ? "Tutup" : il.length ? `${il.length} baris` : st === "wait" ? "" : "Detail"}</span>
      </button>
      {open && (
        <div className="bg-sub px-3.5 py-2.5 text-[13px]" data-detail={r.code}>
          {!r.done ? <div className="mut">Rak belum dicek pada posisi ini.</div> : <>
            <div className="mut mb-1.5">SO oleh {r.who || "-"} · {fdt(r.t)} · Area {r.area}</div>
            {il.length + other.length === 0 && <div className="mut">Semua baris sesuai ({r.lines.length} item).</div>}
            {[...il, ...other].map((l, i) => (
              <div className={`flex flex-wrap items-baseline justify-between gap-x-3 border-t border-bd2 py-1.5 first:border-t-0 ${f.sku && l.sku === f.sku ? "font-semibold" : ""}`} key={i} data-line={l.sku}>
                <span className="min-w-0 break-words">{l.name || l.sku}<span className="mut ml-2 text-xs">{l.sku}</span></span>
                <span className="flex items-baseline gap-2">
                  <span className="num">{l.sys} → <b>{l.act}</b></span>
                  <b className={`num ${l.act - l.sys > 0 ? "text-ok" : l.act - l.sys < 0 ? "text-er" : "text-mut"}`}>{l.act - l.sys > 0 ? "+" : ""}{Math.round((l.act - l.sys) * 1e6) / 1e6}</b>
                  <span className={`tg ${il.includes(l) ? "w" : ""}`}>{CAUSE_LABEL[l.cause!]}{!il.includes(l) ? " · tidak memengaruhi Item" : ""}</span>
                </span>
              </div>
            ))}
          </>}
        </div>
      )}
    </div>
  );
}

const csv = (head: string[], rows: unknown[][]) => "\uFEFF" + [head, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n") + "\r\n";
async function exportList(list: Rec[], m: Metric, day: number) {
  const rows = exportRows(list, m, (t) => fdt(t)), d = new Date(day), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, base = `akurasi_${m === "item" ? "item" : "bin"}_${stamp}`;
  try { return await saveFile(`${base}.xlsx`, await sheetFile(EXPORT_HEAD, rows, "Akurasi")); }
  catch { notify("in", "Excel tidak tersedia, diunduh sebagai CSV", { key: "acc-export" }); return saveFile(`${base}.csv`, csv(EXPORT_HEAD, rows)); } /* SheetJS gagal dimuat (offline): CSV tetap terbaca Excel */
}

export function AccuracyExplorer({ rows, done, day }: { rows: AreaRow[]; done: DoneMap; day: number }) {
  const [f, setF] = useState<Filter>(F0("item")), [dim, setDim] = useState<Dim>("area"), [open, setOpen] = useState<Record<string, boolean>>({}), [lim, setLim] = useState(20), [all, setAll] = useState(false);
  const T = kpiT(), picOf = (a: string) => { const o = owner(a); return o ? { id: o.id, name: o.name } : null; }, pid = (a: string) => picOf(a)?.id || "";
  const recs = buildRecs(rows, done, picOf, pname), set = (p: Partial<Filter>) => { setF({ ...f, ...p }); setLim(20); };
  const scope = scopeAreas(rows, pid, f), h = headline(scope, f.metric, T), groups = breakdown(dim, rows, recs, f, picOf, T), list = rackList(rows, recs, f, pid), lens = isLens(f);
  const pics = [...new Map(rows.map((a) => [pid(a.code) || NO_PIC, picOf(a.code)?.name || "Tanpa PIC"])).entries()];
  const toggleArea = (c: string) => set({ areas: f.areas.includes(c) ? f.areas.filter((x) => x !== c) : [...f.areas, c] });
  const pick = (g: Group) => { if (dim === "area") toggleArea(g.key); else if (dim === "pic") set({ pic: f.pic === g.key ? "" : g.key }); else if (dim === "cause") set({ cause: f.cause === g.key ? "" : (g.key as Cause) }); else set({ sku: f.sku === g.key ? "" : g.key }); };
  const chips: [string, string, () => void][] = [
    ...f.areas.map((a): [string, string, () => void] => [`a${a}`, `Area ${a}`, () => toggleArea(a)]),
    ...(f.pic ? [["pic", `PIC: ${pics.find(([k]) => k === f.pic)?.[1] || f.pic}`, () => set({ pic: "" })] as [string, string, () => void]] : []),
    ...(f.status ? [["st", `Status: ${ST[f.status][0]}`, () => set({ status: "" })] as [string, string, () => void]] : []),
    ...(f.cause ? [["ca", `Penyebab: ${CAUSE_LABEL[f.cause]}`, () => set({ cause: "" })] as [string, string, () => void]] : []),
    ...(f.sku ? [["sk", `Item: ${f.sku}`, () => set({ sku: "" })] as [string, string, () => void]] : []),
    ...(f.q.trim() ? [["q", `Cari: ${f.q.trim()}`, () => set({ q: "" })] as [string, string, () => void]] : []),
  ];
  const shown = list.slice(0, lim), more = list.length - shown.length, groupsShown = dim === "item" && !all ? groups.slice(0, TARGET_LEN) : groups;
  const tile = (st: Status, n: number, label: string) => <button type="button" className={`gt min-h-11 min-w-0 rounded-lg border px-2.5 py-2 text-left sm:px-3 compact:min-h-9 ${f.status === st ? "border-pri bg-pbg" : "border-bd bg-sub hover:border-bd2"}`} aria-pressed={f.status === st} data-tile={st} onClick={() => set({ status: f.status === st ? "" : st })}><span className="mut block text-xs">{label}</span><b className="num text-lg">{n}</b></button>;
  return (
    <Card id="acc" title="Analisis akurasi" desc={<>Filter dan klik batang untuk menelusuri: <b>Area / PIC</b> mengubah persentase (rak sesuai ÷ total rak pada cakupan); <b>Status, Penyebab, Item, Cari</b> hanya mempersempit daftar. Posisi: {new Date(day).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}.</>}>
      <FilterBar label="Filter akurasi">
        <Seg label="Metrik akurasi" value={f.metric} onChange={(v) => { setF(withMetric(f, v as Metric)); setLim(20); }} options={[["item", "Kesesuaian Item"], ["bin", "Stock per Bin"]]} />
        <FilterSelect id="acc-pic" label="Filter PIC" value={f.pic} onChange={(v) => set({ pic: v })} list={[["", "Semua PIC"], ...pics.map(([k, n]): [string, string] => [k, n])]} />
        <FilterSelect id="acc-status" label="Filter status rak" value={f.status} onChange={(v) => set({ status: v as Filter["status"] })} list={[["", "Semua status"], ["bad", "Tidak sesuai"], ["ok", "Sesuai"], ["wait", "Belum dicek"]]} />
        <input id="acc-q" type="search" inputMode="search" className="fs" autoComplete="off" spellCheck={false} placeholder="Cari rak, kode, atau nama item" aria-label="Cari rak atau item" value={f.q} onChange={(e) => set({ q: e.target.value })} />
      </FilterBar>
      <ChipRow label="Filter area"><Chip on={!f.areas.length} onClick={() => set({ areas: [] })}>Semua area</Chip>{rows.map((a) => <Chip key={a.code} cls="min-w-11 justify-center" on={f.areas.includes(a.code)} onClick={() => toggleArea(a.code)}>{a.code}</Chip>)}</ChipRow>
      {chips.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5" data-chips>{chips.map(([k, l, off]) => <button type="button" key={k} className="chip on" data-chip={k} aria-label={`Hapus filter ${l}`} onClick={off}>{l} ✕</button>)}<Btn cls="s sm" data-act="acc-reset" onClick={() => { setF(F0(f.metric)); setLim(20); }}>Reset filter</Btn></div>}

      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]" role="status" aria-live="polite">
        <div className="col-span-3 rounded-lg border border-bd bg-sub px-3 py-2.5 sm:col-span-1" data-kpi="head">
          <div className="mut text-xs">Akurasi {f.metric === "item" ? "Kesesuaian Item" : "Stock per Bin"}{isScope(f) ? " (cakupan terpilih)" : " (semua area)"}</div>
          <div className="flex items-baseline gap-3"><b className={`text-3xl leading-tight tabular-nums ${TONE[h.tone]}`} id="acc-pct">{fmtPct(h.p)}</b><span className="mut text-xs">target {T.target}%</span></div>
          <Tri ok={h.ok} bad={h.bad} total={h.k.total} />
          <div className="mut text-xs">{h.k.total ? `${h.ok} sesuai dari ${h.k.total} rak${h.sementara ? ` · sementara, ${h.wait} belum dicek` : ""}` : "Belum ada data rak"}</div>
        </div>
        {tile("ok", h.ok, "Sesuai")}{tile("bad", h.bad, "Tidak sesuai")}{tile("wait", h.wait, "Belum dicek")}
      </div>

      <div className="mt-4 grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-label="Breakdown">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><b>Breakdown</b><Seg label="Dimensi breakdown" value={dim} onChange={(v) => { setDim(v as Dim); setAll(false); }} options={DIMS} /></div>
          <div className="cd flush m-0!" id="acc-groups" data-dim={dim}>
            {groupsShown.length === 0 ? <div className="mut px-3.5 py-3">{dim === "cause" || dim === "item" ? "Tidak ada baris bermasalah pada pilihan ini." : "Tidak ada data."}</div> : groupsShown.map((g) => <GroupRow key={g.key} g={g} dim={dim} lens={lens && (dim === "area" || dim === "pic")} onPick={() => pick(g)} />)}
            {dim === "item" && groups.length > TARGET_LEN && <button type="button" className="min-h-11 w-full border-t border-bd2 px-3.5 py-2 text-left text-sm text-pri compact:min-h-9" data-act="acc-more-items" onClick={() => setAll(!all)}>{all ? "Tampilkan 12 teratas" : `Tampilkan semua ${groups.length} item`}</button>}
          </div>
          {dim === "cause" && f.metric === "item" && <div className="mut mt-1.5 text-xs">Qty kurang/lebih tidak memengaruhi Kesesuaian Item; lihat di metrik Stock per Bin.</div>}
        </section>
        <section aria-label="Daftar rak">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <b data-count>{list.length} rak{lens || isScope(f) ? " cocok filter" : ""}</b>
            <Btn cls="s sm" icon="down" disabled={!list.length} data-act="acc-export" onClick={() => exportList(list, f.metric, day)}>Unduh hasil filter</Btn>
          </div>
          <div className="cd flush m-0!" id="acc-racks">
            {shown.length === 0 ? <div className="mut px-3.5 py-3">Tidak ada rak yang cocok dengan filter.</div> : shown.map((r) => <RackRow key={r.code} r={r} f={f} open={!!open[r.code]} toggle={() => setOpen({ ...open, [r.code]: !open[r.code] })} />)}
            {more > 0 && <button type="button" className="min-h-11 w-full border-t border-bd2 px-3.5 py-2 text-left text-sm text-pri compact:min-h-9" data-act="acc-more" onClick={() => setLim(lim + 50)}>Tampilkan {Math.min(50, more)} lagi ({more} rak tersisa)</button>}
          </div>
          <div className="mut mt-1.5 text-xs">Bermasalah ditampilkan dulu. Ketuk rak untuk melihat baris item: sistem → fisik, selisih, dan penyebab.</div>
        </section>
      </div>
      {!list.length && lens && <Note kind="in" cls="mt-3">Tidak ada rak yang cocok. Coba hapus salah satu filter di atas.</Note>}
    </Card>
  );
}
