/* Laporan hasil SO per area untuk Supervisor/Manager (bagian atas Dashboard). Hanya baca. Rumus: lihat docs/KPI.md. */
import { useState } from "react";
import type { DoneMap, Entry, Row } from "../lib/types.ts";
import { addDays, dayStart, fdt, today, ymd, dateVal } from "../lib/util.ts";
import { asOf, conf, kpiT, owner, pname, primary } from "../domain/derive.ts";
import { itemOk, sumKpi, verdict, type Kpi, type Tone } from "../domain/kpi.ts";
import { areaRows, buildReport, fmtPct as fmt, periodRange } from "../domain/report.ts";
import { copyReport } from "../store/report.ts";
import { DEMO, R } from "../store/state.ts";
import { ParetoBlock, TrendBlock } from "./MonthlyTrend.tsx";
import { Btn, Card, FilterBar, FilterSelect, Note, Seg } from "../components/ui.tsx";

const TEXT: Record<Tone, string> = { ok: "text-tx", wa: "text-tx", er: "text-tx", none: "text-tx" };
const DOT: Record<Tone, string> = { ok: "sd ok", wa: "sd wa", er: "sd er", none: "" };
const LABEL: Record<Tone, string> = { ok: "Sesuai target", wa: "Waspada", er: "Perlu tindakan", none: "" };
const longDay = (t: number) => new Date(t).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });

const Pc = ({ ok, k }: { ok: number; k: Kpi }) => { const v = verdict(ok, k.done, k.total, kpiT()); return <b className={`tabular-nums ${TEXT[v.tone]}`}>{fmt(v.p)}</b>; };

/* satu indikator: persentase, bar tiga warna (sesuai / tidak sesuai / belum dicek), lalu jumlah rak masing-masing.
   inRow: dipakai sebagai kolom tabel, jadi label disembunyikan bila sudah ada judul kolom. */
function Metric({ id, label, ok, k, inRow }: { id: string; label: string; ok: number; k: Kpi; inRow?: boolean }) {
  const v = verdict(ok, k.done, k.total, kpiT()), bad = k.done - ok, w = (n: number) => `${k.total ? (n / k.total) * 100 : 0}%`;
  const note = !k.total ? "Belum ada data rak" : !k.done ? "Belum ada rak dicek" : [LABEL[v.tone], v.wait ? `Sementara, ${v.wait} rak belum dicek` : ""].filter(Boolean).join(" · ");
  return (
    <div className={inRow ? "sub py-1" : ""} data-kpi={id}>
      <div className="flex items-baseline justify-between gap-2"><span className={`text-[13px] font-medium text-tx2 ${inRow ? "mo" : ""}`}>{label}</span><b className={`${inRow ? "text-base" : "text-2xl"} leading-tight tabular-nums ${TEXT[v.tone]}`} data-pct>{fmt(v.p)}</b></div>
      <div className="bar my-1! flex" aria-hidden="true"><i className="rounded-none!" style={{ width: w(ok) }} /><i className="rounded-none!" style={{ width: w(bad), background: "var(--er)" }} /></div>
      <div className="flex flex-wrap gap-x-3 text-xs">
        <span className="sd ok">Sesuai <b data-n="ok">{ok}</b></span>
        <span className="sd er">Tidak sesuai <b data-n="bad">{bad}</b></span>
        <span className="text-mut">Belum dicek <b data-n="wait">{v.wait}</b></span>
      </div>
      <div className={`text-xs font-medium ${v.tone === "none" ? "text-mut" : `text-tx2 ${DOT[v.tone]}`}`}>{note}</div>
    </div>
  );
}

/* status satu area terhadap target: yang terburuk dari Item dan Bin */
const RANK: Record<Tone, number> = { er: 3, wa: 2, ok: 1, none: 0 };
const areaTone = (k: Kpi): Tone => { const a = verdict(k.itemOk, k.done, k.total, kpiT()).tone, b = verdict(k.binOk, k.done, k.total, kpiT()).tone; return RANK[a] >= RANK[b] ? a : b; };
const Status = ({ k }: { k: Kpi }) => { const t = areaTone(k); return <span className={`text-xs font-medium ${t === "none" ? "text-mut" : `text-tx2 ${DOT[t]}`}`} data-status={t}>{t === "none" ? (k.total ? "Belum dicek" : "–") : LABEL[t]}</span>; };
const why = (r: Row) => (r.x ? "Barang di luar sistem" : !itemOk(r) ? (+r.act > 0 ? "Ada fisik, sistem 0" : "Tidak ada di rak") : "Qty beda");
function RackIssue({ c, e }: { c: string; e: Entry; key?: string }) {
  return (
    <div className="it py-2" data-issue={c}>
      <b>{c}</b><div className="mut">{pname(e.pic) || e.name} · {fdt(e.t)}</div>
      {e.rows.filter((r) => r.x || r.act !== r.sys).map((r, i) => <div className="mt-1.5 text-[13px]" key={i}><span className={`tg ${itemOk(r) ? "w" : "od"}`}>{why(r)}</span> {r.name}<div className="mut">{r.sku} · sistem {+r.sys} → fisik {+r.act}</div></div>)}
    </div>
  );
}
/* daftar rak bermasalah; isinya baru dirender saat dibuka */
function Issues({ k, done }: { k: Kpi; done: DoneMap }) {
  const [open, setOpen] = useState(false); if (!k.diff.length) return null;
  const bad = new Set(k.itemDiff), qtyOnly = k.diff.filter((c) => !bad.has(c));
  const group = (title: string, codes: string[]) => codes.length > 0 && <><div className="mt-3 text-[13px] font-semibold">{title} ({codes.length} rak)</div>{codes.map((c) => <RackIssue key={c} c={c} e={done[c].e} />)}</>;
  return (
    <details className={open ? "basis-full" : ""} onToggle={(ev: any) => setOpen((ev.target as HTMLDetailsElement).open)}>
      <summary className="min-h-11 py-3 text-[13px] text-pri compact:min-h-0 compact:py-0.5">Lihat rak bermasalah ({k.diff.length})</summary>
      {open && <><div className="mut mt">Baris item sesuai: {k.lineOk} dari {k.lines}</div>{group("Item tidak sesuai", k.itemDiff)}{group("Item sesuai, qty beda", qtyOnly)}</>}
    </details>
  );
}

function Daily({ day }: { day: number }) {
  const [area, setArea] = useState("");
  const days = [...Array(7)].map((_, i) => addDays(dayStart(day), -i));
  return (
    <Card flush id="kpi-daily" title="Perkembangan 7 hari" desc="Item dan Bin = posisi sampai akhir hari tersebut, dalam periodenya."
      actions={<div className="flex"><FilterSelect label="Area perkembangan harian" value={area} onChange={setArea} list={[["", "Semua area"], ...conf().areas.filter((a) => a.active).map((a): [string, string] => [a.code, "Area " + a.code])]} /></div>}>
      <table className="kt">
        <thead><tr><th>Tanggal</th><th>Dicek hari itu</th><th>Item</th><th>Bin</th></tr></thead>
        <tbody>{days.map((d) => {
          const { per, done } = asOf(d.getTime()), rows = areaRows(done).filter((a) => !area || a.code === area), k = sumKpi(rows.map((a) => a.k)), key = ymd(d);
          const fresh = rows.reduce((n, a) => n + a.codes.filter((c) => done[c] && ymd(done[c].e.t) === key).length, 0);
          return <tr key={key} data-day={key}><td>{d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" })}{per.start === d.getTime() && <div className="mut text-xs!">periode baru</div>}</td><td>{fresh} rak</td><td><Pc ok={k.itemOk} k={k} /></td><td><Pc ok={k.binOk} k={k} /></td></tr>;
        })}</tbody>
      </table>
    </Card>
  );
}

/* salin laporan: teks dibuat saat diketuk, mengikuti tanggal yang sedang dipilih */
function Share({ date, empty }: { date: string; empty: boolean }) {
  const [manual, setManual] = useState({ date: "", text: "" });
  const make = () => buildReport(date, Date.now(), { local: !R.db && !DEMO, stale: !!R.db && R.sync.on && R.sync.state !== "ok", demo: !!DEMO });
  return (
    <div id="kpi-share" className="mt-3 border-t border-bd pt-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Btn cls="s w-full sm:order-2 sm:w-auto sm:flex-none" icon="copy" disabled={empty} data-act="report-copy" onClick={async () => { const tx = await copyReport(make()); setManual({ date, text: tx || "" }); if (tx !== null) setTimeout(() => (document.getElementById("rp") as HTMLTextAreaElement | null)?.select(), 0); }}>Salin teks laporan</Btn>
        <span className="cd-d">Laporan harian untuk WhatsApp atau email, sesuai tanggal yang dipilih.</span>
      </div>
      {manual.date === date && manual.text && <textarea id="rp" className="mt-3" readOnly value={manual.text} aria-label="Teks laporan untuk disalin" />}
    </div>
  );
}

export function AreaReport() {
  const [pick, setPick] = useState(""); /* "" = hari ini (ikut berganti hari bila aplikasi dibiarkan terbuka) */
  const now = today(), yesterday = ymd(addDays(dayStart(Date.now()), -1)), date = pick || now, day = dateVal(date);
  const { per, done } = asOf(day), rows = areaRows(done), all = sumKpi(rows.map((a) => a.k)), s = primary();
  const lastDay = addDays(dayStart(per.start), -1), prev = !all.done && s.freq !== "sekali" ? asOf(lastDay.getTime()) : null;
  const set = (v: string) => setPick(v === now ? "" : v);
  return (
    <section aria-label="Hasil per area" className="dg">
      <div className="gc12">
      {!R.db && !DEMO && <Note id="kpi-local">Angka di sini hanya dari data <b>di perangkat ini</b>. Hasil SO dari HP lain belum ikut.</Note>}
      <FilterBar label="Tanggal laporan">
        <Seg label="Tanggal cepat" value={date} onChange={set} options={[[now, "Hari ini"], [yesterday, "Kemarin"]]} />
        <input type="date" id="kpi-date" className="fs" aria-label="Posisi per tanggal" max={now} value={date} onChange={(e) => set(e.target.value && e.target.value < now ? e.target.value : now)} />
      </FilterBar>
      <div className="mb-3"><b>Posisi {longDay(day)}</b><div className="mut">Periode {s.name}: {periodRange(per)}. Persentase = rak sesuai ÷ total rak area.</div></div>
      {prev && Object.keys(prev.done).length > 0 && <Note kind="in">Belum ada rak dicek pada periode ini.<br /><Btn cls="s sm mt-2 min-h-11! compact:min-h-8!" data-act="kpi-prev" onClick={() => set(ymd(lastDay))}>Lihat hasil akhir periode lalu</Btn></Note>}

      </div>
      <div className="gc5">
      <Card id="kpi-all" title="Semua area" actions={<span className="mut num">{all.done}/{all.total} rak SO</span>}>
        <div className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2"><Metric id="item" label="Kesesuaian Item" ok={all.itemOk} k={all} /><Metric id="bin" label="Stock per Bin" ok={all.binOk} k={all} /></div>
        <Share date={date} empty={!all.total} />
      </Card>

      </div>
      <div className="gc7">
      <Card flush id="kpi-sum" title="Ringkasan per area" desc={<><b>Item</b> = kesesuaian item. <b>Bin</b> = item dan qty sama persis. Target <b>{kpiT().target}%</b>, di bawah {kpiT().warn}% perlu tindakan. Target diatur Admin di Pengaturan &gt; Target.</>}>
        <table className="kt">
          <thead><tr><th>Area / PIC</th><th>Rak dicek</th><th>Item</th><th>Bin</th><th>Status</th></tr></thead>
          <tbody>{rows.map((a) => <tr key={a.code} data-row={a.code}><td><b>{a.code}</b><div className="mut text-xs! break-words">{owner(a.code)?.name || "Tanpa PIC"}</div></td><td>{a.k.done}/{a.k.total}</td><td><Pc ok={a.k.itemOk} k={a.k} /></td><td><Pc ok={a.k.binOk} k={a.k} /></td><td><Status k={a.k} /></td></tr>)}</tbody>
          <tfoot><tr data-row="all"><td><b>Semua</b></td><td>{all.done}/{all.total}</td><td><Pc ok={all.itemOk} k={all} /></td><td><Pc ok={all.binOk} k={all} /></td><td><Status k={all} /></td></tr></tfoot>
        </table>
      </Card>

      </div>
      <div className="gc7">
      <h2 className="dg-h">Detail per area</h2>
      <section className="cd flush tbl area-tbl" style={{ "--cols": "minmax(0,1.1fr) 104px minmax(0,1.5fr) minmax(0,1.5fr)" } as any} aria-label="KPI per area">
        <div className="th" aria-hidden="true"><span>Area & PIC</span><span>Rak dicek</span><span>Kesesuaian Item</span><span>Stock per Bin</span></div>
        <div id="kpi-area">{rows.map((a) => {
          const warn = a.master > 0 && a.k.racks !== a.master;
          return (
            <div className="tr items-start!" key={a.code} data-area={a.code}>
              <div><b className="block">Area {a.code}</b><span className="mut block break-words">{owner(a.code)?.name || "Tanpa PIC"}</span></div>
              <span className="end mut num">{a.k.total ? `${a.k.done}/${a.k.total} rak SO` : "belum ada data"}</span>
              <Metric inRow id="item" label="Kesesuaian Item" ok={a.k.itemOk} k={a.k} /><Metric inRow id="bin" label="Stock per Bin" ok={a.k.binOk} k={a.k} />
              {(warn || a.k.diff.length > 0) && <div className="order-3 col-span-full flex flex-wrap items-center gap-x-4">
                <Issues k={a.k} done={done} />
                {warn && <span className="text-xs text-wa" data-warn>{a.k.racks > a.master ? `Data rak ${a.k.racks}, master ${a.master}: total memakai ${a.k.total}. Admin perlu memperbarui master di Pengaturan.` : `Data rak baru ${a.k.racks} dari ${a.master} (master).`}</span>}
              </div>}
            </div>
          );
        })}</div>
      </section>
      </div>
      <div className="gc5"><TrendBlock /></div>
      <ParetoBlock />
      <div className="gc4"><Daily day={day} /></div>
    </section>
  );
}
