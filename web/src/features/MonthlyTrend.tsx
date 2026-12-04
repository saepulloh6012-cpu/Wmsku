/* Dashboard: tren akurasi per bulan (Kesesuaian Item & Stock per Bin) + Pareto penyebab selisih. Hanya baca. Rumus: lihat domain/trend.ts dan docs/KPI.md. */
import { useState } from "react";
import { kpiT, owner } from "../domain/derive.ts";
import { verdict } from "../domain/kpi.ts";
import { fmtPct } from "../domain/report.ts";
import { months, paretoArea, paretoItem, type MonthRow, type ParetoRow } from "../domain/trend.ts";
import { Card, Empty, FilterBar, FilterSelect, Seg } from "../components/ui.tsx";

const pOf = (ok: number, m: MonthRow) => verdict(ok, m.k.done, m.k.total, kpiT()).p;
type Pt = { label: string; item: number | null; bin: number | null };

/* grafik garis dua seri + garis target; teks langsung pada titik (bukan hanya warna) */
function TrendChart({ pts }: { pts: Pt[] }) {
  const T = kpiT(), W = 320, H = 168, L = 34, R = 22, Tp = 14, B = 26, n = pts.length;
  const vals = pts.flatMap((p) => [p.item, p.bin]).filter((v): v is number => v != null);
  const lo = Math.max(0, Math.floor((Math.min(...vals, T.target) - 10) / 10) * 10), hi = 100;
  const x = (i: number) => (n === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (n - 1)), y = (v: number) => Tp + ((hi - v) / (hi - lo)) * (H - Tp - B);
  const path = (k: "item" | "bin") => { let d = "", pen = false; pts.forEach((p, i) => { const v = p[k]; if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; }); return d; };
  const ticks = [lo, Math.round((lo + hi) / 2)], show = (i: number) => n <= 6 || i === n - 1 || i === 0;
  const dots = (k: "item" | "bin", color: string, up: boolean) => pts.map((p, i) => { const v = p[k]; if (v == null) return null; return <g key={k + i}><circle cx={x(i)} cy={y(v)} r="3.2" fill={k === "bin" ? "var(--cd)" : color} stroke={color} strokeWidth="2" />{show(i) && <text x={x(i)} y={y(v) + (up ? -8 : 15)} textAnchor="middle" fontSize="9.5" fontWeight="600" fill={color}>{fmtPct(v).replace("%", "")}</text>}</g>; });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto w-full max-w-xl" role="img" aria-label={`Tren akurasi ${pts.length} bulan: ${pts.map((p) => `${p.label} Item ${fmtPct(p.item)}, Bin ${fmtPct(p.bin)}`).join("; ")}`} data-trend="chart">
      {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--bd)" strokeWidth="1" /><text x={L - 5} y={y(t) + 3} textAnchor="end" fontSize="9" fill="var(--mut)">{t}</text></g>)}
      <line x1={L} x2={W - R} y1={y(100)} y2={y(100)} stroke="var(--bd)" strokeWidth="1" />
      <line x1={L} x2={W - R} y1={y(T.target)} y2={y(T.target)} stroke="var(--ok)" strokeWidth="1.2" strokeDasharray="4 3" />
      <text x={L - 5} y={y(T.target) + 3} textAnchor="end" fontSize="9" fill="var(--ok)" fontWeight="700">{T.target}</text>
      <path d={path("item")} fill="none" stroke="var(--pri)" strokeWidth="2" strokeLinejoin="round" /><path d={path("bin")} fill="none" stroke="var(--wa)" strokeWidth="2" strokeLinejoin="round" strokeDasharray="1 0" />
      {dots("item", "var(--pri)", true)}{dots("bin", "var(--wa)", false)}
      {pts.map((p, i) => <text key={p.label} x={x(i)} y={H - 8} textAnchor="middle" fontSize="9" fill="var(--mut)">{n > 8 && i % 2 ? "" : p.label.replace(" 20", " ’")}</text>)}
    </svg>
  );
}

const Delta = ({ now, prev }: { now: number | null; prev: number | null | undefined }) => {
  if (now == null || prev == null) return <span className="text-xs text-mut">–</span>;
  const d = Math.round((now - prev) * 10) / 10;
  if (!d) return <span className="text-xs text-mut">sama</span>;
  return <span className={`text-xs font-semibold ${d > 0 ? "text-ok" : "text-er"}`}>{d > 0 ? "▲ +" : "▼ "}{String(d).replace(".", ",")} poin</span>;
};

function Pareto({ title, desc, rows, id, unit, more }: { title: string; desc: string; rows: ParetoRow[]; id: string; unit: string; more?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n)), vital = rows.findIndex((r) => r.cum >= 80);
  return (
    <Card flush id={id} title={title} desc={desc}>
      {rows.length === 0 ? <div className="it px-3.5 py-3 text-mut">Tidak ada selisih pada bulan ini.</div> : rows.map((r, i) => (
        <div className="it px-3.5 py-2.5 compact:px-4" key={r.id} data-pareto={r.id}>
          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate"><b>{r.name}</b> <span className="mut">{r.sub}</span></span><span className="flex-none text-sm tabular-nums"><b>{r.n}</b> {unit}</span></div>
          <div className="bar my-1!" aria-hidden="true"><i style={{ width: `${(r.n / max) * 100}%`, background: vital < 0 || i <= vital ? "var(--er)" : "var(--bd2)" }} /></div>
          <div className="flex justify-between gap-2 text-xs text-mut"><span>{r.extra}</span><span className="tabular-nums">kumulatif {String(r.cum).replace(".", ",")}%</span></div>
        </div>
      ))}
      {more && <div className="it px-3.5 py-2 text-xs text-mut">{more}</div>}
    </Card>
  );
}

/* Kedua blok dipasang oleh AreaReport pada grid Dashboard (HP/tablet: bertumpuk; layar lebar: kolom berdampingan) */
const EMPTY = <div className="cd"><Empty icon="dash" title="Belum ada hasil SO.">Tren dan Pareto muncul setelah ada rak yang selesai SO.</Empty></div>;

export function TrendBlock() {
  const all = months(12);
  if (!all.length) return <section aria-label="Tren per bulan" data-trend="sec"><h2>Tren per bulan</h2>{EMPTY}</section>;
  const pts: Pt[] = all.map((m) => ({ label: m.label, item: pOf(m.k.itemOk, m), bin: pOf(m.k.binOk, m) }));
  const rev = [...all].reverse(), prevOf = (m: MonthRow) => all[all.indexOf(m) - 1];
  return (
    <section aria-label="Tren per bulan" data-trend="sec">
      <h2>Tren per bulan</h2>
      <Card id="trend-card" title="Akurasi per bulan" desc={<>Hasil SO terakhir tiap rak pada bulan itu. Persentase = rak sesuai ÷ total rak (sama seperti Ringkasan per area).</>}>
        <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs"><span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-4 rounded" style={{ background: "var(--pri)" }} />Kesesuaian Item</span><span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-4 rounded" style={{ background: "var(--wa)" }} />Stock per Bin</span><span className="flex items-center gap-1.5"><i className="inline-block h-0 w-4 border-t border-dashed" style={{ borderColor: "var(--ok)" }} />Target</span></div>
        <TrendChart pts={pts} />
      </Card>
      <Card flush id="trend-table" title="Perbandingan bulan ke bulan" desc="Selisih dalam poin persentase terhadap bulan sebelumnya.">
        <table className="kt">
          <thead><tr><th>Bulan</th><th>Rak dicek</th><th>Item</th><th>Bin</th></tr></thead>
          <tbody>{rev.map((m) => { const p = prevOf(m), pi2 = pOf(m.k.itemOk, m), pb = pOf(m.k.binOk, m); return (
            <tr key={m.key} data-month={m.key}>
              <td><b>{m.label}</b></td><td>{m.k.done}/{m.k.total}</td>
              <td><b>{fmtPct(pi2)}</b><div><Delta now={pi2} prev={p && pOf(p.k.itemOk, p)} /></div></td>
              <td><b>{fmtPct(pb)}</b><div><Delta now={pb} prev={p && pOf(p.k.binOk, p)} /></div></td>
            </tr>); })}</tbody>
        </table>
      </Card>
    </section>
  );
}

/* anak langsung grid Dashboard: bilah pilihan (penuh), lalu dua kartu Pareto (masing-masing 1/3 lebar di layar lebar) */
export function ParetoBlock() {
  const all = months(12), [pick, setPick] = useState(""), [basis, setBasis] = useState<"item" | "bin">("bin");
  if (!all.length) return null;
  const sel = all.find((m) => m.key === pick) || all[all.length - 1], rev = [...all].reverse();
  const pa = paretoArea(sel.rows, basis, (c) => owner(c)?.name || "Tanpa PIC"), pi = paretoItem(sel.done, 10);
  return (
    <>
      <div className="gc12">
        <h2>Pareto penyebab selisih</h2>
        <FilterBar label="Pilihan Pareto">
          <FilterSelect id="pareto-month" label="Bulan Pareto" value={sel.key} onChange={setPick} list={rev.map((m): [string, string] => [m.key, m.label])} />
          <Seg label="Dasar Pareto" value={basis} onChange={(v) => setBasis(v as "item" | "bin")} options={[["bin", "Stock per Bin"], ["item", "Kesesuaian Item"]]} />
        </FilterBar>
        <div className="mut mb-2">Fokuskan perbaikan pada batang merah: sekitar 80% selisih berasal dari sedikit area/item di urutan teratas.</div>
      </div>
      <div className="gc4"><Pareto id="pareto-area" title="Per area" desc={basis === "bin" ? "Rak tidak sesuai (item atau qty beda)" : "Rak dengan item tidak sesuai"} rows={pa} unit="rak" /></div>
      <div className="gc4"><Pareto id="pareto-item" title="Per item (10 teratas)" desc="Jumlah rak tempat item ini selisih" rows={pi.rows} unit="rak" more={pi.totalItems > pi.rows.length ? `${pi.totalItems - pi.rows.length} item lain tidak ditampilkan.` : ""} /></div>
    </>
  );
}
