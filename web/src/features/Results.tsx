import { useState, useEffect } from "react";
import { fdt, r6 } from "../lib/util.ts";
import { build, type AdjFile } from "../domain/adjust.ts";
import { activePics, cycle, dq, doneList, hasDif, pname, primary, role, scope } from "../domain/derive.ts";
import { S, repaint } from "../store/state.ts";
import { copyAdj, dlAdj, warmFresh } from "../store/files.ts";
import { checkAdj } from "../domain/adjCheck.ts";
import { Btn, Card, Empty, FilterBar, FilterSelect, Note, Seg, Table } from "../components/ui.tsx";
import { Icon } from "../components/icons.tsx";
import { VirtualList } from "../components/VirtualList.tsx";

const PerSeg = () => <Seg label="Siklus" value={String(S.per)} onChange={(v) => { S.per = +v; S.batch = ""; repaint(); }} options={[["0", "Siklus ini"], ["1", "Siklus lalu"]]} />;
/* siklus (kecuali jadwal "sekali") dan, untuk Admin/Supervisor, filter PIC dalam satu toolbar.
   Filter PIC berlaku untuk Hasil dan Selisih, jadi keduanya menampilkannya. */
function ResultFilters() {
  const once = primary().freq === "sekali", withPic = role() !== "pic"; if (once && !withPic) return null;
  return <FilterBar label="Filter hasil">{!once && <PerSeg />}{withPic && <FilterSelect label="Filter PIC" value={S.hpic} onChange={(v) => { S.hpic = v; S.batch = ""; repaint(); }} list={[["", "Semua PIC"], ...activePics().map((p): [string, string] => [p.id, p.name])]} />}</FilterBar>;
}

export function Diff() {
  const l = doneList().filter(([, e]) => hasDif(e)).sort((a, b) => dq(b[1]) - dq(a[1]));
  if (!l.length) return <><ResultFilters /><div className="cd"><Empty icon="check" title="Belum ada rak dengan selisih." /></div></>;
  return (
    <>
      <ResultFilters />
      <div className="mut mb-2">{l.length} rak dengan selisih (terbesar di atas)</div>
      <VirtualList items={l} keyOf={([c]) => c} est={150} row={([c, e]) => (
        <Card flush title={<span className="flex flex-wrap items-center gap-2">{c}<span className="tg">{e.type === "item" ? "Item" : "Stock"}</span></span>} desc={`${pname(e.pic) || e.name} · ${fdt(e.t)}`} actions={<span className="tg w num">Selisih {dq(e)} pcs</span>}>
          <Table cols="minmax(0,2fr) minmax(0,1fr) 84px 84px 84px" head={["Item", "Kode", ["Sistem", "right"], ["Aktual", "right"], ["Selisih", "right"]]}>
            {e.rows.filter((x) => x.act !== x.sys || x.x).map((x, i) => {
              const d = r6(x.act - x.sys), txt = (d > 0 ? "+" : "") + d;
              return (
                <div className="tr" key={i}>
                  <div className="truncate"><b>{x.name}</b>{x.x ? <> <span className="tg ip">baru</span></> : null}</div>
                  <span className="dk num truncate text-mut">{x.sku}</span>
                  <span className="dk right num">{+x.sys}</span><b className="dk right num">{+x.act}</b>
                  <b className={`end right num ${d ? (d > 0 ? "text-wa" : "text-er") : "text-mut"}`}>{txt}</b>
                  <span className="mb sub mut num">{x.sku} · sistem {+x.sys} → aktual <b>{+x.act}</b></span>
                </div>
              );
            })}
          </Table>
        </Card>
      )} />
    </>
  );
}
export function Results() {
  const [copy, setCopy] = useState("");
  useEffect(warmFresh, []);
  const sc = scope(), b = build(), per = cycle(S.per), masalah = [...checkAdj(b.st, b.bad), ...checkAdj(b.n0)]; /* kontrak berkas: ada masalah = Unduh/Salin dikunci */
  /* kelompok "Simpan SO hari ini"; pemilihnya baru tampil setelah ada simpanan */
  const m = sc.batch?.m, batal = m ? (m.ids?.length || 0) - sc.sel.length : 0;
  const pilih = sc.items.length > 0 && <FilterBar label="Kelompok simpanan">
    <FilterSelect id="batch" cls="flex-[1_1_100%]! md:flex-[0_1_26rem]!" label="Kelompok SO yang diunduh" value={sc.key} onChange={(v) => { S.batch = v; setCopy(""); repaint(); }} list={[
      ...(sc.fresh.length ? [["new", `Belum disimpan · ${sc.fresh.length} rak`] as [string, string]] : []),
      ...sc.items.map((x): [string, string] => [x.m.id, `Disimpan ${fdt(x.m.t)} · ${x.list.length} rak${role() === "pic" ? "" : ` · ${pname(x.m.pic) || x.m.name}`}`]),
      ["all", `Semua rak siklus ini · ${sc.list.length} rak`],
    ]} />
  </FilterBar>;
  if (!b.cs && !b.ci) return <><ResultFilters /><div className="cd"><Empty icon="file" title="Belum ada rak yang selesai SO pada siklus ini.">File adjustment muncul setelah ada rak yang disimpan.</Empty></div></>;
  const file = (k: AdjFile, t: string, d: string, n: number, cl: string) => (
    <div className="it flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3.5 py-3 compact:px-4">
      <span className="hidden size-9 flex-none place-items-center rounded-lg border border-bd bg-sub text-mut sm:grid"><Icon name="file" className="size-4.5" /></span>
      <div className="min-w-52 flex-1"><b>{t}</b><div className="mut">{d}</div></div>
      <span className={`tg num ${n ? "" : "text-mut!"}`}>{n} baris</span>
      <div className="flex w-full gap-2 sm:w-auto">
        <Btn cls={`${cl} flex-1`} icon="down" disabled={!n || masalah.length > 0} data-dl={k} aria-label={`Unduh ${t}`} onClick={() => dlAdj(k)}>Unduh</Btn>
        <Btn cls="s flex-1" icon="copy" disabled={!n || masalah.length > 0} data-copy={k} onClick={async () => { const tx = await copyAdj(k); if (tx !== null) { setCopy(tx); setTimeout(() => (document.getElementById("cp") as HTMLTextAreaElement | null)?.select(), 0); } }}>Salin</Btn>
      </div>
    </div>
  );
  return (
    <>
      <ResultFilters />
      {pilih}
      <Card title={`${b.cs + b.ci} rak selesai SO`} desc={`${m ? `Disimpan ${fdt(m.t)} oleh ${pname(m.pic) || m.name}` : sc.key === "new" ? "Belum disimpan" : `Sejak ${fdt(per.start)}`} · ${b.cs} rak koreksi Stock · ${b.ci} rak koreksi Item`} />
      {masalah.length > 0 && <Note kind="er" id="adj-masalah"><b>Berkas adjustment tidak dibuat: {masalah.length} masalah pada data.</b><br />{masalah.slice(0, 3).join("; ")}{masalah.length > 3 ? "; …" : ""}<br />Perbaiki data rak yang disebut (SO ulang atau import ulang), lalu buka halaman ini lagi.</Note>}
      {batal > 0 && <Note>{batal} rak dari simpanan ini sudah dibatalkan atau di-SO ulang, jadi tidak ikut file ini.</Note>}
      {sc.key === "all" && sc.items.length > 0 && <Note>Pilihan ini <b>termasuk rak dari simpanan sebelumnya</b>. Jangan upload ulang yang sudah masuk WMS.</Note>}
      <Card flush title="File adjustment">
        <div className="it bg-sub px-3.5 py-2.5 compact:px-4"><Note cls="mb-0!"><b>Tahap 1</b> dulu sampai selesai: keluarkan item WMS yang salah (NOL). Baru <b>Tahap 2</b>: satu berkas Stock berisi penyesuaian − / + (selisih qty dan item aktual). Tahap 1 kosong = dilewati.</Note></div>
        {file("n0", "Adjustment Tahap 1 · Keluarkan item WMS yang salah (NOL)", "Minus sebesar stok sistem", b.n0.length, "")}
        {file("st", "Adjustment Tahap 2 · Stock (− / +)", "Selisih jumlah dan item aktual baru", b.st.length, "")}
      </Card>
      {copy && <textarea id="cp" readOnly value={copy} aria-label="Isi untuk disalin" />}
    </>
  );
}
