/* Rekonsiliasi SPM: Qty muat WMS vs Qty Shipped QAD per nomor SPM. Admin mengimpor dua file; Supervisor memantau hasilnya. */
import { useEffect, useMemo, type ReactNode } from "react";
import { kpiT, role } from "../domain/derive.ts";
import { gapOf, pctText, stOf, summarize, type ReconSt } from "../domain/recon.ts";
import { pct, tone } from "../domain/kpi.ts";
import { RC, clearRecon, dlRecon, pickRecon, reconAll, reconPreview, saveRecon, setRcDay } from "../store/recon.ts";
import { repaint } from "../store/state.ts";
import { warmXlsx } from "../store/files.ts";
import { Btn, Card, Empty, Note, Seg, SearchBox, Stats, Table } from "../components/ui.tsx";
import { Icon } from "../components/icons.tsx";

const nf = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });
const sg = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + nf(Math.abs(n));
const tgl = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const TG: Record<ReconSt, [string, string]> = { ok: ["Sesuai", "ok"], selisih: ["Selisih", "w"], wms: ["Hanya di WMS", "od"], qad: ["Hanya di QAD", "od"] };
const TONE = { ok: "ok", wa: "w", er: "od", none: "" } as const;
/* Penanda "perlu adjustment": ikon yang SAMA dengan menu Adjustment, tampil di mana pun ada selisih (SPM tidak sesuai). Hanya penanda, bukan tombol. */
const AdjMark = ({ cls = "" }: { cls?: string }) => <span role="img" aria-label="Perlu adjustment" title="Perlu adjustment" data-rc-adj className={`inline-grid size-6 flex-none place-items-center rounded-md border border-bd bg-sub text-wa ${cls}`}><Icon name="adj" className="size-4" /></span>;
const FOCUS = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pri";
function FileBtn({ id, label, onFile }: { id: string; label: string; onFile: (f?: File) => void }) {
  return (
    <label htmlFor={id} className={`btn s block m-0! text-tx2! ${FOCUS}`}>
      <Icon name="up" />{label}
      <input type="file" id={id} accept=".xlsx,.xls,.csv,.txt" aria-label={label} className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );
}
function Slot({ k, title, hint }: { k: "qad" | "wms"; title: string; hint: string }) {
  const f = RC[k], err = RC.err[k];
  return (
    <div className="rounded-lg border border-bd p-3" data-rc-slot={k}>
      <b className="block">{title}</b>
      <div className="mut mb-2">{hint}</div>
      {f && <div className="mb-2 text-[13px]" data-rc-ok={k}><Icon name="check" className="mr-1 inline size-4 text-ok" /><b className="break-all">{f.name}</b><div className="mut num">{f.data.rows.length} baris SPM dibaca{f.data.lewat ? ` · ${f.data.lewat} baris tanpa SPM dilewati` : ""}</div></div>}
      {err && <Note kind="er" cls="mb-2! mt-0!">{err}</Note>}
      <FileBtn id={`rc-${k}`} label={f ? "Ganti file" : "Pilih file"} onFile={(x) => pickRecon(k, x)} />
    </div>
  );
}
function Importer({ has }: { has: boolean }) {
  const pv = reconPreview(), idle = has && !RC.open && !RC.qad && !RC.wms && !RC.err.qad && !RC.err.wms;
  if (idle) return <Card id="rc-import"><div className="flex items-center justify-between gap-3"><span className="mut">Import data QAD dan WMS terbaru</span><Btn cls="s sm" icon="up" data-act="rc-open" onClick={() => { RC.open = true; repaint(); }}>Import baru</Btn></div></Card>;
  return (
    <Card id="rc-import" title="Import & cocokkan" desc="Pilih file QAD dan file WMS (boleh dari satu workbook Excel yang sama). Hasilnya dipecah per tanggal.">
      <div className="grid gap-3 sm:grid-cols-2">
        <Slot k="qad" title="1. Import QAD" hint="Export QAD: kolom Comment Data[01] dan Quantity Shipped" />
        <Slot k="wms" title="2. Import WMS" hint="Laporan Persiapan Muat: kolom No SPM dan Qty Muat" />
      </div>
      {RC.busy && <div className="mut mt-3" role="status">Membaca file…</div>}
      {pv && (
        <div className="mt-3" data-rc-preview>
          <Stats items={[[pv.sum.n, "SPM"], [pv.sum.ok, "Sesuai"], [pv.sum.tidak, "Tidak sesuai"]]} />
          <div className="mut mt-2 num">{pctText(pv.sum.kpi)} sesuai · {Object.keys(pv.days).length} tanggal · Qty WMS {nf(pv.sum.wms)} · Qty QAD {nf(pv.sum.qad)}</div>
          {pv.tanpaSpm > 0 && <Note kind="in" cls="mt-3 mb-0!">{pv.tanpaSpm} baris QAD ({nf(pv.tanpaSpmQty)} Btg) punya item tetapi tidak punya nomor SPM, jadi tidak ikut dicocokkan. Cek di QAD.</Note>}
          <div className="mt-3 flex gap-2">
            <Btn cls="flex-1" icon="check" data-act="rc-save" onClick={saveRecon}>Cocokkan & simpan</Btn>
            <Btn cls="s" data-act="rc-clear" onClick={clearRecon}>Batal</Btn>
          </div>
        </div>
      )}
      {!pv && (RC.qad || RC.wms) && <div className="mut mt-3">Pilih kedua file untuk melihat hasil pencocokan.</div>}
    </Card>
  );
}
export function Recon() {
  useEffect(warmXlsx, []);
  const admin = role() === "admin", all = reconAll(), cur = all.find((d) => d.date === RC.day) || all[0];
  const days = useMemo(() => all.map((d) => ({ d, s: summarize(d.rows) })), [all]);
  const s = cur ? summarize(cur.rows) : null, q = RC.q.trim().toLowerCase();
  const list = !cur ? [] : cur.rows.filter((r) => (!RC.only || stOf(r) !== "ok") && (!q || r.s.includes(q) || (r.c || "").toLowerCase().includes(q)))
    .sort((a, b) => (stOf(a) === "ok" ? 1 : 0) - (stOf(b) === "ok" ? 1 : 0) || Math.abs(gapOf(b)) - Math.abs(gapOf(a)) || (a.s < b.s ? -1 : 1));
  const T = kpiT(), tn = s ? tone(pct(s.ok, s.n), T) : "none";
  return (
    <>
      {admin && <Importer has={all.length > 0} />}
      {!cur && <Card><Empty icon="rec" title="Belum ada hasil rekonsiliasi">{admin ? "Import file QAD dan WMS di atas untuk mulai mencocokkan." : "Admin belum mengimpor data QAD dan WMS."}</Empty></Card>}
      {cur && s && (
        <>
          <Card id="rc-detail" title={<span data-rc="date">{tgl(cur.date)}</span>} desc={`Diimpor ${cur.by} · ${new Date(cur.t).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}
            actions={<Btn cls="s sm" icon="down" data-act="rc-dl" onClick={() => dlRecon(cur.date)}>Excel</Btn>}>
            <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-bd bg-bd lg:grid-cols-6" data-rc="strip">
              {([
                [<span data-rc="kpi" className={tn === "er" ? "text-er" : tn === "wa" ? "text-wa" : "text-ok"}>{pctText(s.kpi)}</span>, "SPM sesuai"],
                [<span data-rc="ok">{s.ok}/{s.n}</span>, "SPM sesuai / total"],
                [<span className={`inline-flex items-center gap-1.5 ${s.tidak ? "text-wa" : ""}`}>{s.tidak > 0 && <AdjMark />}{s.tidak}</span>, "SPM tidak sesuai"],
                [nf(s.wms), "Qty WMS"], [nf(s.qad), "Qty QAD"],
                [<span className={s.selisih ? "text-wa" : ""}>{sg(s.selisih)}</span>, "Selisih Qty"],
              ] as [ReactNode, string][]).map(([v, l], i) => (
                <div key={i} className="bg-cd px-3 py-2"><div className="num text-[17px] font-semibold leading-6">{v}</div><div className="mut truncate text-xs">{l}</div></div>
              ))}
            </div>
            {s.tidak > 0 && <div className="mt-2 flex items-center gap-2 text-sm" data-rc="adj-note"><AdjMark /><span><b>{s.tidak} SPM perlu adjustment</b><span className="mut num"> · selisih Qty {sg(s.selisih)}</span></span></div>}
            {(s.wmsSaja > 0 || s.qadSaja > 0) && <div className="mut mt-2 text-xs num">{s.wmsSaja > 0 ? `${s.wmsSaja} SPM hanya di WMS` : ""}{s.wmsSaja > 0 && s.qadSaja > 0 ? " · " : ""}{s.qadSaja > 0 ? `${s.qadSaja} SPM hanya di QAD` : ""} · target {T.target}%</div>}
          </Card>
          <Card id="rc-days" flush title="Ringkasan harian" desc="Ketuk satu tanggal untuk melihat rincian SPM">
            <Table cols="minmax(130px,1.4fr) 64px 100px 96px minmax(90px,1fr) minmax(90px,1fr) 84px" head={["Tanggal", ["SPM", "right"], ["Tidak sesuai", "right"], ["Sesuai", "right"], ["Qty WMS", "right"], ["Qty QAD", "right"], ["QAD÷WMS", "right"]]} label="Ringkasan per tanggal">
              {days.slice(0, 31).map(({ d, s: x }) => (
                <button type="button" key={d.id} data-rc-day={d.date} aria-pressed={d.date === cur.date} onClick={() => setRcDay(d.date)} className={`tr w-full cursor-pointer text-left @min-[640px]:min-h-10! @min-[640px]:py-1.5! ${d.date === cur.date ? "bg-pbg" : ""}`}>
                  <b>{tgl(d.date)}</b>
                  <span className="dk right num">{x.n}</span>
                  <span className={`dk right num ${x.tidak ? "font-semibold text-wa" : ""}`}><span className="inline-flex items-center justify-end gap-1.5">{x.tidak > 0 && <AdjMark />}{x.tidak}</span></span>
                  <span className="end right"><span className={`tg num whitespace-nowrap! ${TONE[tone(pct(x.ok, x.n), T)]}`}>{pctText(x.kpi)}<span className="mo"> sesuai</span></span></span>
                  <span className="dk right num">{nf(x.wms)}</span>
                  <span className="dk right num">{nf(x.qad)}</span>
                  <span className="dk right num">{pctText(x.pct, 2)}</span>
                  <span className="sub mb mut num">{x.tidak > 0 && <AdjMark cls="mr-1.5 align-middle" />}{x.n} SPM · {x.tidak} tidak sesuai · WMS {nf(x.wms)} · QAD {nf(x.qad)} · {pctText(x.pct, 2)}</span>
                </button>
              ))}
            </Table>
          </Card>
          <Card id="rc-list" flush title="Rincian SPM" actions={<Seg label="Tampilkan" value={RC.only ? "bad" : "all"} options={[["bad", `Tidak sesuai (${s.tidak})`], ["all", `Semua (${s.n})`]]} onChange={(v) => { RC.only = v === "bad"; repaint(); }} />}>
            <div className="px-3 pt-2.5 pb-2 sm:max-w-sm"><SearchBox id="rc-q" value={RC.q} onChange={(v) => { RC.q = v; repaint(); }} placeholder="Cari nomor SPM atau pelanggan" label="Cari SPM" /></div>
            {list.length === 0 ? <Empty icon="check" title={RC.only && !q ? "Semua SPM sesuai" : "Tidak ada SPM yang cocok"} /> : (
              <Table cols="minmax(220px,2.4fr) 100px 100px 90px 156px" head={["No SPM", ["Qty WMS", "right"], ["Qty QAD", "right"], ["Selisih", "right"], "Status"]} label="Rincian SPM">
                {list.map((r) => { const st = stOf(r), g = gapOf(r); return (
                  <div className="tr @min-[640px]:min-h-10! @min-[640px]:py-1.5!" key={r.s} data-rc-spm={r.s} data-rc-st={st}>
                    <span className="min-w-0 @min-[640px]:flex @min-[640px]:items-baseline @min-[640px]:gap-3"><b className="num block">{r.s}</b>{r.c && <span className="mut block truncate">{r.c}</span>}</span>
                    <span className="dk right num">{r.w === null ? "–" : nf(r.w)}</span>
                    <span className="dk right num">{r.q === null ? "–" : nf(r.q)}</span>
                    <b className={`dk right num ${g ? "text-wa" : ""}`}>{r.w === null || r.q === null ? "–" : g ? sg(g) : "0"}</b>
                    <span className="end inline-flex items-center gap-1.5">{st !== "ok" && <AdjMark />}<span className={`tg whitespace-nowrap! ${TG[st][1]}`}>{TG[st][0]}</span></span>
                    <span className="sub mb mut num">WMS {r.w === null ? "–" : nf(r.w)} · QAD {r.q === null ? "–" : nf(r.q)}{r.w !== null && r.q !== null && g ? <> · selisih <b className="text-wa">{sg(g)}</b></> : null}</span>
                  </div>
                ); })}
              </Table>
            )}
          </Card>
        </>
      )}
    </>
  );
}
