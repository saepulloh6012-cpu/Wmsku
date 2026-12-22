import { useState, useEffect } from "react";
import { fdl, fdt, r6 } from "../lib/util.ts";
import { build, buildFrom, type AdjEntry, type AdjFile } from "../domain/adjust.ts";
import { activePics, areasOf, conf, cycle, dq, doneList, grupPic, hasDif, pname, primary, ringkas, role, scope } from "../domain/derive.ts";
import { S, repaint } from "../store/state.ts";
import { copyAdj, diunduh, dlAdj, hapusTanda, dlTgl, dlVerif, markTgl, warmFresh } from "../store/files.ts";
import { cocok, dateGroups, diganti, lines, tglLabel, ulang, buildDate, type DateGroup, type Line } from "../domain/adjDate.ts";
import type { ReactNode } from "react";
import { Chip } from "../components/ui.tsx";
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
        <Card flush title={<span className="flex flex-wrap items-center gap-2">{c}<span className="tg">{e.type === "item" ? "Item" : "Stock"}</span></span>} desc={`${pname(e.pic) || e.name} · ${fdt(e.t)}`} actions={<span className="tg w num">Selisih {dq(e)} Btg</span>}>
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
/* ---- Admin: adjustment per tanggal SO, tidak digabung ---- */
/* qty bertanda persis seperti di berkas (+ / −); warna: tambah hijau, kurang merah */
const sq = (n: number) => (n > 0 ? "+" : "") + r6(n), qc = (n: number) => (n > 0 ? "text-ok" : n < 0 ? "text-er" : "text-mut");
const Tile = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <div className="min-w-0 rounded-lg border border-bd bg-sub px-3 py-2.5">
    <div className="mut text-xs">{label}</div><div className="num text-lg leading-tight font-bold break-words">{value}</div>{sub && <div className="mut num text-xs break-words">{sub}</div>}
  </div>
);
const TAHAP = { n0: { no: 1, judul: "Tahap 1 · NOL", ket: "item WMS yang salah dikeluarkan" }, st: { no: 2, judul: "Tahap 2 · Stock", ket: "selisih qty (− / +) dan item aktual baru" } } as const;
/* satu tahap dalam kartu tanggal: judul, tombol Unduh, dan baris pemeriksaan (rak, item, sistem → aktual, adjust) dalam urutan berkas */
function Seksi({ date, k, rows, ul, aksi }: { date: string; k: AdjFile; rows: Line[]; ul: Map<string, unknown>; aksi: ReactNode; key?: string }) {
  const [shown, setShown] = useState(10), n = rows.length, T = TAHAP[k];
  return (
    <section className="border-t border-bd" data-seksi={`${date}:${k}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5 compact:px-4">
        <span className="grid size-7 flex-none place-items-center rounded-full bg-pbg text-sm font-bold text-pri" aria-hidden="true">{T.no}</span>
        <div className="min-w-0 flex-1"><h3 className="m-0 text-[15px] font-semibold">{T.judul}</h3><div className="mut text-xs">{T.ket}</div></div>
        <span className={`tg num ${n ? "ip" : ""}`}>{n ? `${n} baris` : "Kosong"}</span>
        {n > 0 && <div className="flex w-full sm:w-auto">{aksi}</div>}
      </div>
      {n === 0 ? <div className="mut px-3.5 pb-3 text-sm compact:px-4">Tidak ada baris, tahap ini dilewati.</div> : <>
        <Table label={`Pemeriksaan ${date} · ${T.judul}`} cols="minmax(0,.9fr) minmax(0,2fr) 128px 84px" head={["Rak", "Item", ["Sistem → Aktual", "right"], ["Adjust", "right"]]}>
          {rows.slice(0, shown).map((x, i) => (
            <div className="tr" key={i}>
              <span className="num truncate"><b>{x.rak}</b>{ul.has(x.rak) && <span className="tg w ml-1">Ulang</span>}</span>
              <div className="dk truncate">{x.name} <span className="mut num">{x.sku}</span></div>
              <span className="dk right num">{x.sys} → <b>{x.act}</b></span>
              <b className={`end right num ${qc(x.adj)}`}>{sq(x.adj)}</b>
              <span className="mb sub mut"><span className="num">{x.name} · {x.sku} · {x.sys} → <b>{x.act}</b></span></span>
            </div>
          ))}
        </Table>
        {n > shown && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bd px-3.5 py-2.5 compact:px-4"><span className="mut text-sm">Menampilkan {shown} dari {n} baris</span><Btn cls="s" data-act={`more-${date}:${k}`} onClick={() => setShown(shown + 50)}>Tampilkan {Math.min(50, n - shown)} lagi</Btn></div>}
      </>}
    </section>
  );
}
function TglCard({ g, semua, giliran }: { g: DateGroup; semua: boolean; giliran: boolean; key?: string }) {
  const list = semua ? g.all : g.pend, b = buildDate(list, g.date), ln = lines(list), beda = cocok(list, g.date);
  const masalah = [...checkAdj(b.st, b.bad), ...checkAdj(b.n0), ...beda];
  const ul = ulang(), dg = diganti(g.date), ulIni = list.filter(([c]) => ul.has(c)).map(([c]) => ul.get(c)!), lamaUp = ulIni.some((u) => u.prev.some((x) => x.up));
  const sts = !g.pend.length ? ["Sudah di-upload", "ok"] : g.done.length ? ["Sebagian di-upload", "w"] : ["Belum di-upload", "w"];
  const L1 = ln.filter((x) => x.tahap === "1"), L2 = ln.filter((x) => x.tahap === "2"), n1 = L1.length, n2 = L2.length;
  const tambah = r6(L2.filter((x) => x.adj > 0).reduce((t, x) => t + x.adj, 0)), kurang = r6(L2.filter((x) => x.adj < 0).reduce((t, x) => t + x.adj, 0)), keluar = r6(L1.reduce((t, x) => t + x.adj, 0));
  const dl = (k: AdjFile, t: string, n: number) => <Btn cls="flex-1" icon="down" disabled={!n || masalah.length > 0} data-dl={`${g.date}:${k}`} onClick={() => dlTgl(g.date, k, semua)}>Unduh {t} · {n} baris</Btn>;
  return (
    <Card flush data-tgl={g.date} title={<span className="flex flex-wrap items-center gap-2">{tglLabel(g.date)}<span className={`tg ${sts[1]}`}>{sts[0]}</span>{giliran && <span className="tg ip" data-giliran="1">Upload lebih dulu</span>}</span>}
      desc={`${g.all.length} rak selesai SO · ${g.pend.length} belum di-upload${g.done.length ? ` · ${g.done.length} sudah` : ""}`}>
      {ulIni.length > 0 && <div className="it"><Note kind="in" id={`ulang-${g.date}`}><b>SO ulang: {ulIni.length} rak memakai hasil terbaru.</b><br />{ulIni.slice(0, 6).map((u) => `${u.rak} (menggantikan SO ${u.prev.map((x) => tglLabel(x.date).split(", ")[1] || x.date).join(", ")}${u.prev.some((x) => x.up) ? " · sudah di-upload" : ""})`).join("; ")}{ulIni.length > 6 ? ` +${ulIni.length - 6} lagi` : ""}.<br />Berkas hanya memuat hasil terbaru tiap rak.{lamaUp ? " Hasil lama sudah di-upload: pastikan data WMS sudah di-import ulang sebelum SO ulang ini, supaya selisih dihitung dari stok WMS terbaru." : ""}</Note></div>}
      {dg.length > 0 && <div className="it"><Note kind="in" id={`diganti-${g.date}`}><b>{dg.length} rak diganti SO ulang di tanggal lain.</b><br />{dg.slice(0, 6).map((x) => `${x.rak} → ${tglLabel(x.ke).split(", ")[1] || x.ke}${x.up ? " (hasil lama sudah di-upload)" : ""}`).join("; ")}{dg.length > 6 ? ` +${dg.length - 6} lagi` : ""}. Rak ini tidak ada lagi di berkas tanggal ini.</Note></div>}
      {masalah.length > 0 && <div className="it"><Note kind="er"><b>Berkas tanggal ini tidak dibuat: {masalah.length} masalah.</b><br />{masalah.slice(0, 3).join("; ")}</Note></div>}
      {list.length === 0 ? <div className="it mut px-3.5 py-3">Semua rak tanggal ini sudah ditandai di-upload. Centang "termasuk yang sudah di-upload" untuk unduh ulang.</div> : <>
        <div className="grid grid-cols-2 gap-2 px-3.5 py-3 compact:px-4" data-ringkas={g.date}>
          <Tile label="Tahap 1 · NOL" value={`${n1} baris`} sub={n1 ? `Keluar ${sq(keluar)} Btg` : "Dilewati"} />
          <Tile label="Tahap 2 · Stock" value={`${n2} baris`} sub={n2 ? `${sq(tambah)} / ${sq(kurang)} · bersih ${sq(r6(tambah + kurang))} Btg` : "Tidak ada selisih"} />
        </div>
        {ln.length === 0 && <div className="it mut px-3.5 py-2.5">Semua item sesuai, tidak ada yang perlu di-adjust.</div>}
        {ln.length > 0 && <>
          <Seksi key="n0" date={g.date} k="n0" rows={L1} ul={ul} aksi={dl("n0", "Tahap 1 (NOL)", b.n0.length)} />
          <Seksi key="st" date={g.date} k="st" rows={L2} ul={ul} aksi={dl("st", "Tahap 2 (Stock)", b.st.length)} />
        </>}
        <div className="it px-3.5 py-2.5 mut" data-cocok={beda.length ? "tidak" : "ya"}>{beda.length ? "✗ Tabel tidak cocok dengan berkas" : `✓ Cocok dengan berkas · T1: ${n1} baris · T2: ${n2} baris`}</div></>}
      <div className="it flex flex-col gap-2 px-3.5 py-3 sm:flex-row">
        <Btn cls="s flex-1" icon="down" data-verif={g.date} onClick={() => dlVerif(g.date)}>Excel pemeriksaan</Btn>
        {g.pend.length > 0 && <Btn cls="flex-1" icon="check" data-mark={g.date} onClick={() => markTgl(g.date)}>Tandai sudah di-upload</Btn>}
        {g.done.length > 0 && <Btn cls="s flex-1" data-unmark={g.date} onClick={() => markTgl(g.date, true)}>Batalkan tanda</Btn>}
      </div>
    </Card>
  );
}
function PerTanggal() {
  const [pilih, setSemua] = useState(false), gs = dateGroups(), pend = gs.reduce((n, g) => n + g.pend.length, 0), pertama = gs.find((g) => g.pend.length > 0)?.date, adaDone = gs.some((g) => g.done.length > 0), semua = pilih && adaDone;
  if (!gs.length) return <><ResultFilters /><div className="cd"><Empty icon="file" title="Belum ada rak yang selesai SO pada siklus ini.">Hasil muncul per tanggal setelah ada rak yang selesai.</Empty></div></>;
  return (
    <>
      <ResultFilters />
      <Card title={`${gs.length} tanggal · ${pend} rak belum di-upload`} desc="Proses dari tanggal terlama ke terbaru." />
      <Note kind="in" id="adj-alur">Tiap tanggal = satu paket, tidak digabung; kolom <b>Tanggal</b> di berkas = tanggal SO. Urutan: periksa tabel → unduh <b>Tahap 1</b> → <b>Tahap 2</b> → upload ke WMS → <b>Tandai sudah di-upload</b>.</Note>
      {adaDone && <div className="my-2"><Chip cls="max-w-full whitespace-normal! py-1.5 text-left" on={semua} onClick={() => setSemua(!semua)}>Termasuk yang sudah di-upload (unduh ulang)</Chip></div>}
      {gs.map((g) => <TglCard key={g.date} g={g} semua={semua} giliran={g.date === pertama && gs.length > 1} />)}
    </>
  );
}
function Results() { return role() === "admin" ? <AdminResults /> : <Gabungan />; }
function AdminResults() {
  return (<>
    <Seg label="Tampilan hasil" value={S.hv} onChange={(v) => { S.hv = v as "tgl" | "all"; repaint(); }} options={[["all", "Per PIC"], ["tgl", "Per tanggal"]]} />
    {S.hv === "tgl" ? <PerTanggal /> : <Gabungan />}
  </>);
}
const jam = (t: number) => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
export { Results };
function Gabungan() {
  const [copy, setCopy] = useState("");
  useEffect(warmFresh, []);
  const sc = scope(), b = build(), per = cycle(S.per), semua = role() !== "pic", masalah = [...checkAdj(b.st, b.bad), ...checkAdj(b.n0)]; /* kontrak berkas: ada masalah = Unduh/Salin dikunci */
  /* kelompok "Simpan SO hari ini"; pemilihnya baru tampil setelah ada simpanan */
  const m = sc.batch?.m, batal = m ? (m.ids?.length || 0) - sc.sel.length : 0;
  const pilih = sc.items.length > 0 && <FilterBar label="Kelompok simpanan">
    <FilterSelect id="batch" cls="flex-[1_1_100%]! md:flex-[0_1_26rem]!" label="Kelompok SO yang diunduh" value={sc.key} onChange={(v) => { S.batch = v; setCopy(""); repaint(); }} list={[
      ...(sc.fresh.length ? [["new", `Belum disimpan · ${sc.fresh.length} rak`] as [string, string]] : []),
      ...sc.items.map((x): [string, string] => [x.m.id, `Disimpan ${fdt(x.m.t)} · ${x.list.length} rak${role() === "pic" ? "" : ` · ${pname(x.m.pic) || x.m.name}`}`]),
      ["all", `Semua rak siklus ini · ${sc.list.length} rak`],
    ]} />
  </FilterBar>;
  if (semua ? !sc.list.length : !b.cs && !b.ci) return <><ResultFilters /><div className="cd"><Empty icon="file" title="Belum ada rak yang selesai SO pada siklus ini.">File adjustment muncul setelah ada rak yang disimpan.</Empty></div></>;
  const file = (k: AdjFile, t: string, d: string, n: number, cl: string) => { const du = diunduh(k); return (
    <div className="it flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3.5 py-3 compact:px-4">
      <span className="hidden size-9 flex-none place-items-center rounded-lg border border-bd bg-sub text-mut sm:grid"><Icon name="file" className="size-4.5" /></span>
      <div className="min-w-52 flex-1"><b>{t}</b><div className="mut">{d}</div></div>
      <span className={`tg num ${n ? "" : "text-mut!"}`}>{n ? `${n} baris adjust` : "Tanpa adjust"}</span>
      {du > 0 && <span className="tg ok" data-dl-ok={k} title="Sudah diunduh di perangkat ini"><Icon name="check" className="mr-1 inline size-3.5" />Sudah diunduh · {jam(du)}</span>}
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <Btn cls={`${du > 0 ? "s" : cl} flex-1`} icon={du > 0 ? "refresh" : "down"} disabled={!n || masalah.length > 0} data-dl={k} aria-label={`${du > 0 ? "Unduh ulang" : "Unduh"} ${t}`} onClick={() => dlAdj(k)}>{du > 0 ? "Unduh ulang" : "Unduh"}</Btn>
        <Btn cls="s flex-1" icon="copy" disabled={!n || masalah.length > 0} data-copy={k} onClick={async () => { const tx = await copyAdj(k); if (tx !== null) { setCopy(tx); setTimeout(() => (document.getElementById("cp") as HTMLTextAreaElement | null)?.select(), 0); } }}>Salin</Btn>
        {du > 0 && <><Btn cls="g sm" data-dl-link={k} onClick={() => dlAdj(k, true)}>Tidak terunduh?</Btn><Btn cls="g sm" data-dl-unmark={k} onClick={() => hapusTanda(k)}>Hapus tanda</Btn></>}
      </div>
    </div>
  ); };
  /* catatan + dua berkas untuk kelompok yang sedang dipilih (dipakai PIC di bawah ringkasan, dan Admin/Supervisor di dalam baris kelompok terpilih) */
  const panel = (
    <>
      {masalah.length > 0 && <Note kind="er" id="adj-masalah"><b>Berkas adjustment tidak dibuat: {masalah.length} masalah pada data.</b><br />{masalah.slice(0, 3).join("; ")}{masalah.length > 3 ? "; …" : ""}<br />Perbaiki data rak yang disebut (SO ulang atau import ulang), lalu buka halaman ini lagi.</Note>}
      {batal > 0 && <Note>{batal} rak dari simpanan ini sudah dibatalkan atau di-SO ulang, jadi tidak ikut file ini.</Note>}
      {sc.key === "all" && sc.items.length > 0 && <Note>Pilihan ini <b>termasuk rak dari simpanan sebelumnya dan semua PIC</b>. Jangan upload ulang yang sudah masuk WMS.</Note>}
      <Card flush title="File adjustment">
        <div className="it bg-sub px-3.5 py-2.5 compact:px-4"><Note cls="mb-0!"><b>Tahap 1</b> dulu sampai selesai: keluarkan item WMS yang salah (NOL). Baru <b>Tahap 2</b>: satu berkas Stock berisi penyesuaian − / + (selisih qty dan item aktual). Tahap 1 kosong = dilewati.</Note></div>
        {file("n0", "Adjustment Tahap 1 · Keluarkan item WMS yang salah (NOL)", "Minus sebesar stok sistem", b.n0.length, "")}
        {file("st", "Adjustment Tahap 2 · Stock (− / +)", "Selisih jumlah dan item aktual baru", b.st.length, "")}
      </Card>
      {copy && <textarea id="cp" readOnly value={copy} aria-label="Isi untuk disalin" />}
    </>
  );
  if (semua) {
    /* Admin/Supervisor: hasil dikelompokkan per PIC. Satu kelompok terbuka sekali waktu; berkas yang diunduh persis isi kelompok itu. */
    const gs = grupPic(), C = conf().adj;
    const baris = (key: string, judul: string, l: [string, any][], ket?: string) => {
      const on = sc.key === key, r = ringkas(l), st = buildFrom(l.map(([c, d]) => [c, d] as [string, AdjEntry]), C), n = st.n0.length + st.st.length;
      return (
        <div className={on ? "bg-sub" : ""} key={key} data-grp={key} data-on={on ? "1" : "0"}>
          <button type="button" aria-expanded={on} className="it flex w-full items-center gap-3 px-3.5 py-3 text-left compact:px-4" onClick={() => { S.batch = on ? "" : key; setCopy(""); repaint(); }}>
            <div className="min-w-0 flex-1"><b>{judul}</b>
              <div className="mut">{r.rak} rak · Stock {r.stock} · Item {r.item} · Selisih {r.selisih} Btg{r.bantu ? ` · ${r.bantu} dibantu Admin` : ""}{ket ? ` · ${ket}` : ""}</div></div>
            <span className={`tg num ${n ? "" : "text-mut!"}`}>{n} baris</span><span className="tg">{on ? "Tutup" : "Buka"}</span>
          </button>
          {on && <div className="it px-3.5 py-3 compact:px-4">{panel}</div>}
        </div>
      );
    };
    const tot = ringkas(sc.list);
    return (
      <>
        <ResultFilters />
        <Card title={`${tot.rak} rak selesai SO · ${gs.length} PIC`} desc={`Sejak ${fdt(per.start)} · ${tot.stock} rak koreksi Stock · ${tot.item} rak koreksi Item`} />
        <div className="mut mb-2">Pilih satu kelompok untuk mengunduh file adjustment-nya. Tiap kelompok hanya berisi hasil satu PIC, jadi tidak tercampur.</div>
        {gs.map((g) => (
          <Card flush key={g.id || "-"} data-pic-group={g.id || "-"} title={<span className="flex flex-wrap items-center gap-2">{g.name}{g.id && areasOf(g.id).map((a) => <span key={a} className="tg">{a}</span>)}</span>}
            desc={`${g.items.reduce((n, x) => n + x.list.length, 0)} rak sudah disimpan · ${g.fresh.length} rak belum disimpan`}>
            {g.fresh.length > 0 && baris(`new:${g.id}`, "Belum disimpan", g.fresh, "menunggu PIC menekan Simpan SO hari ini · terbaru " + fdt(Math.max(...g.fresh.map(([, e]) => +new Date(e.t)))))}
            {g.items.map((x) => baris(x.m.id, `Disimpan ${fdl(x.m.t)}`, x.list))}
          </Card>
        ))}
        {sc.items.length > 0 && <Card flush title="Gabungan semua PIC" desc="Hanya bila perlu satu berkas untuk seluruh siklus">{baris("all", "Semua rak siklus ini", sc.list)}</Card>}
      </>
    );
  }
  return (
    <>
      <ResultFilters />
      {pilih}
      <Card title={`${b.cs + b.ci} rak selesai SO`} desc={`${m ? `Disimpan ${fdt(m.t)} oleh ${pname(m.pic) || m.name}` : sc.key === "new" ? "Belum disimpan" : `Sejak ${fdt(per.start)}`} · ${b.cs} rak koreksi Stock · ${b.ci} rak koreksi Item`} />
      {panel}
    </>
  );
}
