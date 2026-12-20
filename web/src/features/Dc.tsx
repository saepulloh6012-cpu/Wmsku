/* Menu DC (Daily Check): pilih item bebas, hitung per lokasi, bandingkan dengan stok WMS (QAD). Admin membuat berkas adjustment dari hasilnya. */
import { useState } from "react";
import { me, role } from "../domain/derive.ts";
import { daysLeft, diffOf, monthKey, monthLabel, shiftMonth, stateOf, summary } from "../domain/dc.ts";
import { fdt, ymd } from "../lib/util.ts";
import { repaint } from "../store/state.ts";
import { DR, addDcRack, addDcRow, setDcQad, cancelDc, copyDc, dcAll, dcCalc, dcPending, dcReady, dcRecap, dlRecap, dcStale, delDcRow, dlDc, hapusDc, saveDc, setDcRack, setDcVal, startDc, tandaiDc } from "../store/dc.ts";
import { Btn, Card, Empty, Note, Seg, Stats } from "../components/ui.tsx";
import { Icon } from "../components/icons.tsx";
import { useWake } from "../lib/wake.ts";

const sg = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
const Selisih = ({ n, unc }: { n: number; unc?: boolean }) => (unc ? <span className="tg">Belum dihitung</span> : <span className={`tg num ${n ? "w" : "ok"}`}>{n ? `Selisih ${sg(n)}` : "Sesuai"}</span>);

function Editor() {
  useWake();
  const d = DR.d!, c = dcCalc()!, pilih = c.skip;
  return (
    <Card id="dc-edit" cls="border-pri!" title={<span className="clip">{d.item}</span>} desc={`Kode ${d.sku} · isi QAD, pilih rak, lalu isi fisik tiap rak`}
      actions={<button type="button" className="link" data-act="dc-cancel" onClick={cancelDc}>Buang</button>}>
      <label htmlFor="dc-qad">Stok QAD (total sistem item ini)</label>
      <input id="dc-qad" data-dc="qad" type="number" inputMode="decimal" step="any" min="0" placeholder="Ketik total stok QAD" value={d.qad} onFocus={(e: { currentTarget: HTMLInputElement }) => e.currentTarget.select()} onChange={(e: { target: HTMLInputElement }) => setDcQad(e.target.value)} />
      {c.wmsTot > 0 && c.sys !== c.wmsTot && d.qad !== "" && <div className="mut mt-1">Total stok WMS item ini: <b className="text-tx">{c.wmsTot}</b></div>}
      <Stats items={[[<span data-dc="act">{c.act}</span>, "Fisik"], [<span data-dc="sys">{c.sys}</span>, "QAD"], [<span data-dc="diff">{sg(c.diff)}</span>, "Selisih"]]} />
      {c.lines.length > 0 && <div className="overflow-hidden rounded-lg border border-bd">
        {c.lines.map((l, i) => {
          const r = d.rows[i]; if (!r) return null;
          return (
            <div className="it flex flex-wrap items-center gap-x-3 gap-y-2 p-3" key={i} data-dc-row={l.rack || "baru"}>
              <div className="min-w-36 flex-1">
                {r.wms ? <b className="block">{l.rack}</b> : <input data-dc-new className="uppercase" placeholder="Kode rak, mis. A1-03-A" aria-label="Kode rak" autoCapitalize="characters" value={r.rack} onChange={(e) => setDcRack(i, e.target.value)} />}
                <div className="mut num">{l.known ? <>WMS: <b className="text-tx">{l.sys}</b></> : l.rack ? "Rak tidak ada di data WMS" : "Rak lain"}</div>
                {r.val !== "" && l.sys !== l.act && <div className="mt-1"><Selisih n={l.diff} /></div>}
              </div>
              <div className="qty w-full sm:ml-auto sm:w-auto">
                <input type="number" inputMode="decimal" step="any" min="0" enterKeyHint="next" onKeyDown={(e: { key: string; preventDefault: () => void; currentTarget: HTMLInputElement }) => { if (e.key !== "Enter") return; e.preventDefault(); const q = [...document.querySelectorAll<HTMLInputElement>("#dc-edit .qty input[type=number]")]; q[q.indexOf(e.currentTarget) + 1]?.focus(); }} onFocus={(e: { currentTarget: HTMLInputElement }) => e.currentTarget.select()} value={r.val} placeholder="Fisik" aria-label={`Jumlah di ${l.rack || "rak baru"}`} onChange={(e: { target: HTMLInputElement }) => setDcVal(i, e.target.value)} />
                <Btn cls={`s flex-none ${r.val === "0" ? "o" : ""}`} aria-label={`Kosong di ${l.rack || "rak baru"}`} onClick={() => setDcVal(i, "0")}>Kosong</Btn>
                <Btn cls="dg icon" aria-label={`Hapus rak ${l.rack || "baru"}`} onClick={() => delDcRow(i)}><Icon name="trash" /></Btn>
              </div>
            </div>
          );
        })}
      </div>}
      {c.lines.length === 0 && <div className="mut mt-2">Belum ada rak. Ketuk rak di bawah, atau tambah rak lain.</div>}
      {pilih.length > 0 && <div className="mt-3"><div className="mut mb-1">Rak WMS yang menyimpan item ini (ketuk untuk dihitung)</div><div className="flex flex-wrap gap-2">{pilih.map((x) => <Btn key={x.rack} cls="s" data-dc-pick={x.rack} onClick={() => addDcRack(x.rack)}>{x.rack} <span className="mut num">· {x.sys}</span></Btn>)}</div></div>}
      <Btn cls="s block mt" icon="plus" data-act="dc-add" onClick={addDcRow}>Tambah rak lain (ketik kode rak)</Btn>
      {c.unc > 0 && c.lines.some((l) => !l.unc) && <Note cls="mt-3 mb-0!">{c.unc} rak belum diisi jumlahnya. Saat disimpan, rak itu dianggap kosong (0).</Note>}
      {c.err && d.rows.length > 0 && <Note kind="er" cls="mt-3 mb-0!">{c.err}</Note>}
      <div className="sticky bottom-0 -mx-4 mt-4 flex items-center gap-3 border-t border-bd bg-sf px-4 py-3">
        <span className="num min-w-0 flex-1 text-[13px] text-mut">Fisik <b className="text-tx">{c.act}</b> · QAD <b className="text-tx">{c.sys}</b> · <b className={c.diff ? "text-wa" : "text-tx"}>{sg(c.diff)}</b></span>
        <Btn cls="lg flex-none" data-act="dc-save" onClick={saveDc}>Simpan hasil DC</Btn>
      </div>
    </Card>
  );
}
function Row({ c, admin }: { c: ReturnType<typeof dcAll>[number]; admin: boolean }) {
  const s = summary(c), p = me(), can = admin || (p?.id === c.pic && !c.up);
  return (
    <details className="it" data-dc-id={c.id}>
      <summary className="flex min-h-14 list-none flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 compact:px-4">
        <span className="min-w-44 flex-1"><b className="block leading-snug">{c.item}</b><span className="mut num">{c.sku} · {c.name} · {fdt(c.t)}</span></span>
        <span className="num text-[13px] text-mut">Fisik <b className="text-tx">{s.act}</b> · QAD <b className="text-tx">{s.sys}</b></span>
        <Selisih n={s.diff} />
        {c.sup ? <span className="tg" data-dc="sup">Digantikan DC ulang</span> : c.up ? <span className="tg ip">Sudah di-upload</span> : s.beda > 0 ? <span className="tg">Menunggu adjustment</span> : null}
        {dcStale(c) && !c.up && !c.sup && s.beda > 0 && <span className="tg w" title="Data WMS diimpor ulang setelah DC ini">WMS berubah</span>}
      </summary>
      <div className="border-t border-bd bg-sub px-3.5 py-2.5 compact:px-4">
        {c.lines.map((l, i) => { const d = diffOf(l); return <div className="flex items-baseline justify-between gap-3 py-1 text-[13px]" key={i}><b>{l.rack}</b><span className="num text-mut">WMS {l.sys} → fisik <b className="text-tx">{l.act}</b> {d ? <b className="text-wa">{sg(d)}</b> : null}</span></div>; })}
        {can && <button type="button" className="link mt-1 text-er!" data-act="dc-del" onClick={() => hapusDc(c.id)}>Batalkan DC ini</button>}
      </div>
    </details>
  );
}
const stTag = (c: Parameters<typeof stateOf>[0]) => { const k = stateOf(c); return k === "ok" ? <span className="tg num ok">Sesuai</span> : k === "lokasi" ? <span className="tg num w">Lokasi beda</span> : <span className="tg num w">Selisih {sg(summary(c).diff)}</span>; };
function Rekap({ pic }: { pic?: string }) {
  const now = monthKey(Date.now()), [k, setK] = useState(now), r = dcRecap(k, pic);
  return (
    <div id="dc-recap" className="dcg">
      <div>
      <Card id="dc-month" title={<span data-dc="month">{monthLabel(k)}</span>} desc={k === now ? `Siklus berjalan · ${daysLeft()} hari lagi` : k < now ? "Siklus selesai" : "Belum dimulai"}
        actions={<span className="flex gap-1"><Btn cls="s icon" aria-label="Bulan sebelumnya" data-act="dc-prev" onClick={() => { setK(shiftMonth(k, -1)); repaint(); }}><Icon name="left" /></Btn><Btn cls="s icon" aria-label="Bulan berikutnya" data-act="dc-next" disabled={k >= now} onClick={() => { setK(shiftMonth(k, 1)); repaint(); }}><Icon name="right" /></Btn></span>}>
        {k !== shiftMonth(now, -1) && k === now && <button type="button" className="link mt-1" data-act="dc-last" onClick={() => { setK(shiftMonth(now, -1)); repaint(); }}>Lihat bulan lalu</button>}
        {r.n === 0 ? <Empty icon="rak" title="Belum ada DC di bulan ini">Hasil DC yang disimpan di bulan ini akan dirangkum di sini.</Empty> : <>
          <Stats items={[[<span data-dc="r-n">{r.n}</span>, "Item di-DC"], [<span data-dc="r-ok">{r.ok}</span>, "Sesuai"], [<span data-dc="r-lok">{r.lokasi}</span>, "Lokasi beda"], [<span data-dc="r-sel">{r.selisih}</span>, "Selisih"]]} />
          <Stats items={[[<span data-dc="r-plus">{sg(r.plus)}</span>, "Lebih"], [<span data-dc="r-minus">{sg(r.minus)}</span>, "Kurang"], [<span data-dc="r-net">{sg(r.net)}</span>, "Bersih"]]} />
          <Btn cls="s block mt" icon="down" data-act="dc-recap-dl" onClick={() => dlRecap(k, pic)}>Unduh rekap Excel</Btn>
        </>}
      </Card>
      {r.n > 0 && !pic && r.perPic.length > 1 && (
        <Card flush title="Per PIC">
          <table className="kt"><thead><tr><th>PIC</th><th>Item</th><th>Selisih</th><th>Bersih</th></tr></thead>
            <tbody>{r.perPic.map((x) => <tr key={x.pic}><td>{x.name}</td><td>{x.n}</td><td>{x.selisih}</td><td>{sg(x.net)}</td></tr>)}</tbody></table>
        </Card>
      )}
      </div>
      {r.n > 0 && (
        <Card flush id="dc-recap-list" title="Rincian item" desc="Selisih terbesar di atas">
          <div role="list" aria-label="Rincian DC bulan ini">{r.items.map((c) => <Row key={c.id} c={c} admin={role() === "admin"} />)}</div>
        </Card>
      )}
    </div>
  );
}
export function Dc() {
  const [v, setV] = useState<"hari" | "semua">("hari"), [tab, setTab] = useState<"kerja" | "rekap">("kerja");
  const r = role(), p = me()!, admin = r === "admin", ro = r === "supervisor", ready = dcReady();
  const all = dcAll().filter((c) => r !== "pic" || c.pic === p.id), hari = ymd(Date.now()), list = v === "hari" ? all.filter((c) => ymd(c.t) === hari) : all;
  const pend = dcPending(), nBaris = pend.reduce((n, c) => n + summary(c).beda, 0);
  const tabs = <div className="mb-3"><Seg label="Tampilan DC" value={tab} onChange={(x) => { setTab(x as "kerja" | "rekap"); repaint(); }} options={[["kerja", "Kerjakan"], ["rekap", "Rekap bulanan"]]} /></div>;
  if (tab === "rekap") return <>{tabs}<Rekap pic={r === "pic" ? p.id : undefined} /></>;
  return (
    <>
      {tabs}
      <div className="dcg">
      <div>
      <Card id="dc-head" title="DC · Daily Check" desc="Pilih item apa saja, ketik stok QAD-nya, pilih rak yang dihitung, lalu isi fisik tiap rak. Hasil dengan selisih bisa jadi dasar adjustment.">
        {!ready && <Note cls="mt-3 mb-0!" data-dc="no-wms">Data WMS belum ada. Import data WMS dulu{r === "supervisor" ? " (minta Admin atau PIC)" : " di menu Data"}, supaya DC punya acuan stok sistem.</Note>}
        {!ro && <Btn cls="block lg mt-3" icon="plus" data-act="dc-start" onClick={startDc}>{DR.d ? "Ganti item DC" : "Mulai DC"}</Btn>}
        <div className="mut mt-2" data-dc="cycle">Siklus {monthLabel(monthKey(Date.now()))} · {daysLeft()} hari lagi · {new Set(dcRecap(monthKey(Date.now()), r === "pic" ? p.id : undefined).items.map((c) => c.sku)).size} item sudah di-DC</div>
        {DR.d && <div className="mut mt-2">Ada DC yang sedang dikerjakan: <b className="text-tx">{DR.d.item}</b></div>}
      </Card>
      {DR.d && !ro && <Editor />}
      {admin && (
        <Card id="dc-adj" title="Adjustment DC" desc={pend.length ? `${pend.length} DC dengan selisih belum di-upload · ${nBaris} baris adjustment (per lokasi)` : "Tidak ada DC yang menunggu adjustment."}>
          {pend.length > 0 && <>
            <Note kind="in" cls="mt-3">Qty = fisik − stok WMS per lokasi, dalam satu berkas Stock (template WMS sama dengan SO rak). Upload setelah itu tandai sudah di-upload agar tidak terunduh dua kali.</Note>
            <div className="flex flex-wrap gap-2">
              <Btn cls="flex-1" icon="down" data-act="dc-dl" onClick={() => dlDc(pend)}>Unduh Excel</Btn>
              <Btn cls="s flex-1" icon="copy" data-act="dc-copy" onClick={() => copyDc(pend)}>Salin</Btn>
              <Btn cls="s flex-1" icon="check" data-act="dc-mark" onClick={() => tandaiDc(pend.map((c) => c.id))}>Tandai sudah di-upload</Btn>
            </div>
          </>}
        </Card>
      )}
      </div>
      <Card flush id="dc-list" title="Hasil DC" actions={<Seg label="Rentang" value={v} onChange={(x) => { setV(x as "hari" | "semua"); repaint(); }} options={[["hari", "Hari ini"], ["semua", "Semua"]]} />}>
        {list.length === 0 ? <Empty icon="rak" title={v === "hari" ? "Belum ada DC hari ini" : "Belum ada DC"}>{ro ? "Hasil DC tim akan tampil di sini." : "Ketuk Mulai DC, pilih item, isi QAD, lalu hitung fisik di tiap rak."}</Empty> : <div role="list" aria-label="Hasil DC">{list.map((c) => <Row key={c.id} c={c} admin={admin} />)}</div>}
      </Card>
      </div>
    </>
  );
}
