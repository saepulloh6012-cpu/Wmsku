import { useDeferredValue, useState } from "react";
import type { Alert, Entry } from "../lib/types.ts";
import { fdt, nat } from "../lib/util.ts";
import { ST } from "../domain/config.ts";
import { activePics, allRacks, areasOf, conf, dq, entries, grupPic, hasDif, owner, pname, primary, remain, summary } from "../domain/derive.ts";
import { S, repaint } from "../store/state.ts";
import { VirtualList } from "../components/VirtualList.tsx";
import { Alerts, Bar, Card, Chip, ChipRow, Empty, FilterBar, FilterSelect, Note, Pill, SearchBox, Seg, Stats, Table } from "../components/ui.tsx";

/* judul baris riwayat: kode rak, atau "Simpan SO" untuk catatan simpan harian */
export const rackName = (e: Entry) => (e.a === "simpan" ? "Simpan SO" : e.a === "adj" ? "Adjustment" : e.rack);
/* hasil satu entri riwayat: teks dan warna */
export const outcome = (e: Entry): [string, string] =>
  e.a === "adj" ? [`${e.un ? "Tanda upload dibatalkan" : "Sudah di-upload ke WMS"} · ${e.dt || ""} · ${e.ids?.length || 0} rak`, "ip"] : e.a === "simpan" ? [`${e.ids?.length || 0} rak disimpan`, "ip"] : e.a === "batal" ? [e.rs ? "Reset untuk SO ulang" : "SO dibatalkan", ""] : hasDif(e) ? [`Selisih ${dq(e)} Btg (${e.type === "item" ? "Item" : "Stock"})`, "w"] : ["Sesuai", "ok"];
export function EntryLine({ e }: { e: Entry; key?: string }) {
  const [text, tone] = outcome(e);
  return (
    <div className="it flex items-start gap-3 px-3.5 py-2.5 compact:px-4">
      <i aria-hidden="true" className={`mt-1.5 size-2 flex-none rounded-full ${tone === "ok" ? "bg-ok" : tone === "w" ? "bg-wa" : "bg-bd2"}`} />
      <div className="min-w-0 flex-1"><div className="truncate"><b>{rackName(e)}</b> · {pname(e.pic) || e.name}</div><div className="mut">{fdt(e.t)} · {text}</div></div>
    </div>
  );
}
export const activity = (limit: number) => entries().slice(-limit).reverse();

/* Tugas rak: status tiap rak pada periode jadwal terpilih (hanya baca) */
function Tasks({ scheduleId }: { scheduleId: string }) {
  const [filter, setFilter] = useState("todo"), [pic, setPic] = useState(""), [q, setQ] = useState(""), find = useDeferredValue(q).toLowerCase(); /* kotak cari tetap responsif, daftar menyusul */
  const s = conf().sched.find((x) => x.id === scheduleId)!, { done, rows } = summary(s), inScope = new Set(rows.map((x) => x.p.id));
  const list = Object.entries(allRacks()).map(([c, r]) => ({ c, area: r.area, who: owner(r.area), d: done[c]?.e }))
    .filter((t) => t.who && inScope.has(t.who.id) && (!pic || t.who.id === pic) && (!find || t.c.toLowerCase().includes(find)))
    .sort((a, b) => nat(a.c, b.c));
  const match = { todo: list.filter((t) => !t.d), done: list.filter((t) => t.d), diff: list.filter((t) => t.d && hasDif(t.d)) } as Record<string, typeof list>;
  const shown = match[filter];
  return (
    <>
      <FilterBar label="Filter tugas rak">
        <Seg label="Status tugas" value={filter} onChange={setFilter} options={([["todo", "Belum SO"], ["done", "Selesai"], ["diff", "Selisih"]] as const).map(([k, l]): [string, string] => [k, `${l} (${match[k].length})`])} />
        <FilterSelect label="Filter PIC" value={pic} onChange={setPic} list={[["", "Semua PIC"], ...activePics().map((p): [string, string] => [p.id, p.name])]} />
        <SearchBox placeholder="Cari kode rak" label="Cari tugas rak" value={q} onChange={setQ} />
      </FilterBar>
      <div className="cd flush" id="tasks">
        <Table cols="minmax(100px,1fr) 130px 56px minmax(90px,1fr) minmax(150px,1.5fr)" head={["Rak", "Status", "Area", "PIC", "Dikerjakan"]}>
          <VirtualList key={`${filter}|${pic}|${find}`} items={shown} keyOf={(t) => t.c} est={52} row={(t) => (
            <div className="tr">
              <b className="truncate">{t.c}</b>
              <span className="end"><span className={`tg ${t.d ? (hasDif(t.d) ? "w" : "ok") : ""}`}>{t.d ? (hasDif(t.d) ? `Selisih ${dq(t.d)} Btg` : "Selesai") : "Belum SO"}</span></span>
              <span className="dk">{t.area}</span>
              <span className="dk truncate">{t.who!.name}</span>
              <span className="sub mut"><span className="mo">Area {t.area} · {t.who!.name}{t.d ? " · " : ""}</span>{t.d ? `${fdt(t.d.t)} oleh ${pname(t.d.pic) || t.d.name}` : <span className="hidden @min-[640px]:inline">–</span>}</span>
            </div>
          )} />
        </Table>
        {!shown.length && <Empty icon="rak" title="Tidak ada rak pada filter ini." />}
      </div>
    </>
  );
}

/* Pengawasan poka-yoke: PIC/Admin yang punya rak selesai tetapi belum menekan Simpan SO, dengan umur hasil tertua */
function Unsaved() {
  const day = new Date().toDateString(), rows = grupPic().filter((g) => g.fresh.length).map((g) => {
    const t = Math.min(...g.fresh.map(([, e]) => Date.parse(e.t) || Date.now())), lama = g.fresh.some(([, e]) => new Date(e.t).toDateString() !== day);
    return { g, t, wa: lama || Date.now() - t >= 3 * 36e5 };
  }).sort((a, b) => +b.wa - +a.wa || a.t - b.t);
  if (!rows.length) return null;
  const buka = () => { S.tab = "adj"; S.hv = "all"; S.msg = ""; repaint(); };
  return (
    <Card flush title="Belum disimpan" desc="Rak selesai yang belum masuk file adjustment karena Simpan SO belum ditekan" id="unsaved-card">
      {rows.map(({ g, t, wa }) => (
        <div key={g.id || "x"} data-unsaved={g.id} className="flex items-center gap-3 border-b border-bd px-3.5 py-2.5 last:border-b-0 compact:px-4">
          <div className="min-w-0 flex-1"><b className="clip">{g.name}</b><span className="mut clip">{g.fresh.length} rak · sejak {fdt(t)}</span></div>
          <span className={`tg ${wa ? "w" : "ip"}`}>{wa ? "Perlu diingatkan" : "Baru"}</span>
        </div>
      ))}
      <div className="px-3.5 py-2.5 compact:px-4"><button type="button" className="btn s sm" data-act="to-adj" onClick={buka}>Buka halaman Adjustment</button></div>
    </Card>
  );
}
export function Monitor({ al }: { al: Alert[] }) {
  const [view, setView] = useState("sum");
  const act = conf().sched.filter((s) => s.active); if (!act.length) return <div className="cd"><Empty title="Belum ada deadline aktif." /></div>;
  const s = act.find((x) => x.id === S.sched) || act.find((x) => x.id === primary().id) || act[0], { per, rows, T, A, actual, pc, all } = summary(s);
  const count = (k: string) => rows.filter((x) => x.r.st === k).length, order = { od: 0, ns: 1, ip: 2, soon: 3, ok: 4, none: 5 };
  return (
    <>
      {!(window as any).claude && <Note kind="in">Mode lokal: yang tampil hanya data di perangkat ini. Data dari HP PIC masuk otomatis jika aplikasi dibuka dari link yang dibagikan.</Note>}
      <FilterBar label="Tampilan dan deadline">
        <Seg label="Tampilan" value={view} onChange={setView} options={[["sum", "Ringkasan"], ["task", "Tugas rak"]]} />
        <ChipRow label="Deadline" cls="md:flex-1 md:basis-0 md:justify-end">{act.map((x) => <Chip key={x.id} on={x.id === s.id} onClick={() => { S.sched = x.id; repaint(); }}>{x.name}</Chip>)}</ChipRow>
      </FilterBar>
      {view === "task" ? <Tasks scheduleId={s.id} /> : <>
        <section className="cd grid gap-x-8 gap-y-3 md:grid-cols-2 md:items-center">
          <div>
            <div className="flex items-center justify-between gap-3"><span className="mut">Progress seluruh PIC</span><Pill r={all} /></div>
            <div className="big mt-2">{pc}%</div><Bar a={A} b={T} />
            <div className="mut">Batas {fdt(per.due)}{T > 0 && <> · <b>{remain(all)}</b></>}</div>
          </div>
          <div>
            <Stats items={[[T, "Target rak"], [actual, "Aktual"], [T - A, "Kurang"]]} />
            <div className="flex flex-wrap gap-1.5">{(["ns", "ip", "ok", "od"] as const).map((k) => <span key={k} className={`tg ${count(k) ? ST[k][1] : "text-mut!"}`}>{ST[k][0]}: {count(k)}</span>)}</div>
          </div>
        </section>
        <Unsaved />
        <div className="grid items-start gap-x-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
          <div className="min-w-0 lg:col-start-2 lg:row-start-1"><Alerts list={al} /></div>
          <Card flush title="Per PIC" desc="Diurutkan dari yang paling perlu perhatian" cls="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <Table cols="minmax(120px,1.2fr) 52px 52px 52px minmax(160px,1.6fr) 104px" head={["PIC", ["Target", "right"], ["Aktual", "right"], ["Kurang", "right"], "Progres", "Status"]}>
              {[...rows].sort((a, b) => order[a.r.st] - order[b.r.st] || nat(a.p.name, b.p.name)).map(({ p, r, m }) => {
                const none = r.st === "none";
                return (
                  <div className="tr" key={p.id}>
                    <div><b className="clip">{p.name}</b><span className="mut clip">Area {areasOf(p.id).join(", ") || "-"}</span></div>
                    <span className="dk right num">{none ? "–" : r.T}</span><span className="dk right num">{none ? "–" : r.A}</span><span className="dk right num font-semibold">{none ? "–" : r.left}</span>
                    <div className="sub">
                      {!none && <><div className="mut mo">Target {r.T} · Aktual {r.A} · Kurang {r.left}</div><Bar a={r.A} b={r.T} cls="my-1!" /><div className="mut text-xs!"><b>{remain(r)}</b> · {r.diff} rak selisih{r.last ? ` · terakhir ${fdt(r.last)}` : ""}{r.other ? ` · ${r.other} rak dikerjakan PIC lain` : ""}{r.bantu ? ` · ${r.bantu} rak dibantu Admin` : ""}</div>{m && <div className="text-xs text-er">Periode lalu: {m.A}/{m.T} rak</div>}</>}
                    </div>
                    <span className="end"><Pill r={r} /></span>
                  </div>
                );
              })}
            </Table>
            {!rows.length && <Empty title="Belum ada PIC aktif untuk deadline ini." />}
          </Card>
          <Card flush title="Aktivitas terbaru" cls="min-w-0 lg:col-start-2 lg:row-start-2">{activity(10).map((e) => <EntryLine key={e.id} e={e} />)}{!entries().length && <div className="cd-b mut">Belum ada.</div>}</Card>
        </div>
      </>}
    </>
  );
}
