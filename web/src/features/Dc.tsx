/* Menu DC (Daily Check): pilih item bebas, hitung per lokasi, bandingkan dengan stok WMS (QAD). Admin membuat berkas adjustment dari hasilnya. */
import { useState } from "react";
import { me, role } from "../domain/derive.ts";
import { diffOf, summary } from "../domain/dc.ts";
import { fdt, ymd } from "../lib/util.ts";
import { repaint } from "../store/state.ts";
import { DR, addDcRow, cancelDc, copyDc, dcAll, dcCalc, dcPending, dcReady, dcStale, delDcRow, dlDc, hapusDc, saveDc, setDcRack, setDcVal, startDc, tandaiDc } from "../store/dc.ts";
import { Btn, Card, Empty, Note, Seg, Stats } from "../components/ui.tsx";
import { Icon } from "../components/icons.tsx";

const sg = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
const Selisih = ({ n, unc }: { n: number; unc?: boolean }) => (unc ? <span className="tg">Belum dihitung</span> : <span className={`tg num ${n ? "w" : "ok"}`}>{n ? `Selisih ${sg(n)}` : "Sesuai"}</span>);

function Editor() {
  const d = DR.d!, c = dcCalc()!;
  return (
    <Card id="dc-edit" cls="border-pri!" title={<span className="clip">{d.item}</span>} desc={`Kode ${d.sku} · hitung semua lokasi item ini`}
      actions={<button type="button" className="link" data-act="dc-cancel" onClick={cancelDc}>Buang</button>}>
      <Stats items={[[<span data-dc="act">{c.act}</span>, "Fisik"], [<span data-dc="sys">{c.sys}</span>, "QAD (WMS)"], [<span data-dc="diff">{sg(c.diff)}</span>, "Selisih"]]} />
      {d.rows.length === 0 && <div className="mut mb-2">Item ini tidak ada di data WMS. Tambahkan lokasi tempat barang ditemukan.</div>}
      <div className="overflow-hidden rounded-lg border border-bd">
        {c.lines.map((l, i) => {
          const r = d.rows[i]; if (!r) return null; /* baris WMS yang belum punya isian ditambahkan di akhir; lihat bawah */
          return (
            <div className="it flex flex-wrap items-center gap-x-3 gap-y-2 p-3" key={i} data-dc-row={l.rack || "baru"}>
              <div className="min-w-36 flex-1">
                {r.wms ? <b className="block">{l.rack}</b> : <input data-dc-new className="uppercase" placeholder="Kode lokasi, mis. A1-03-A" aria-label="Kode lokasi" autoCapitalize="characters" value={r.rack} onChange={(e) => setDcRack(i, e.target.value)} />}
                <div className="mut num">{r.wms ? <>WMS: <b className="text-tx">{l.sys}</b></> : l.known ? <>WMS: <b className="text-tx">{l.sys}</b></> : l.rack ? "Lokasi tidak ada di data WMS" : "Lokasi tambahan"}</div>
                {r.val !== "" && <div className="mt-1"><Selisih n={l.diff} /></div>}
              </div>
              <div className="qty w-full sm:ml-auto sm:w-auto">
                <input type="number" inputMode="decimal" step="any" min="0" enterKeyHint="next" onFocus={(e) => e.currentTarget.select()} value={r.val} placeholder="Jumlah" aria-label={`Jumlah di ${l.rack || "lokasi baru"}`} onChange={(e) => setDcVal(i, e.target.value)} />
                {r.wms ? <Btn cls={`s flex-none ${r.val === "0" ? "o" : ""}`} aria-label={`Kosong di ${l.rack}`} onClick={() => setDcVal(i, "0")}>Kosong</Btn> : <Btn cls="dg icon" aria-label="Hapus lokasi" onClick={() => delDcRow(i)}><Icon name="trash" /></Btn>}
              </div>
            </div>
          );
        })}
      </div>
      <Btn cls="s block mt" icon="plus" data-act="dc-add" onClick={addDcRow}>Lokasi lain (barang ada di tempat lain)</Btn>
      {c.unc > 0 && c.lines.some((l) => !l.unc) && <Note cls="mt-3 mb-0!">{c.unc} lokasi belum diisi. Saat disimpan, lokasi itu dianggap kosong (0).</Note>}
      {c.err && <Note kind="er" cls="mt-3 mb-0!">{c.err}</Note>}
      <Btn cls="lg block mt-4" data-act="dc-save" onClick={saveDc}>Simpan hasil DC</Btn>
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
        {c.up ? <span className="tg ip">Sudah di-upload</span> : s.beda > 0 ? <span className="tg">Menunggu adjustment</span> : null}
        {dcStale(c) && !c.up && s.beda > 0 && <span className="tg w" title="Data WMS diimpor ulang setelah DC ini">WMS berubah</span>}
      </summary>
      <div className="border-t border-bd bg-sub px-3.5 py-2.5 compact:px-4">
        {c.lines.map((l, i) => { const d = diffOf(l); return <div className="flex items-baseline justify-between gap-3 py-1 text-[13px]" key={i}><b>{l.rack}</b><span className="num text-mut">sistem {l.sys} → fisik <b className="text-tx">{l.act}</b> {d ? <b className="text-wa">{sg(d)}</b> : null}</span></div>; })}
        {can && <button type="button" className="link mt-1 text-er!" data-act="dc-del" onClick={() => hapusDc(c.id)}>Batalkan DC ini</button>}
      </div>
    </details>
  );
}
export function Dc() {
  const [v, setV] = useState<"hari" | "semua">("hari");
  const r = role(), p = me()!, admin = r === "admin", ro = r === "supervisor", ready = dcReady();
  const all = dcAll().filter((c) => r !== "pic" || c.pic === p.id), hari = ymd(Date.now()), list = v === "hari" ? all.filter((c) => ymd(c.t) === hari) : all;
  const pend = dcPending(), nBaris = pend.reduce((n, c) => n + summary(c).beda, 0);
  return (
    <>
      <Card id="dc-head" title="DC · Daily Check" desc="Pilih item apa saja, hitung semua lokasinya, lalu bandingkan dengan stok WMS (QAD). Hasil dengan selisih bisa jadi dasar adjustment.">
        {!ready && <Note cls="mt-3 mb-0!" data-dc="no-wms">Data WMS belum ada. Import data WMS dulu{r === "supervisor" ? " (minta Admin atau PIC)" : " di menu Data"}, supaya DC punya acuan stok sistem.</Note>}
        {!ro && <Btn cls="block lg mt-3" icon="plus" data-act="dc-start" onClick={startDc}>{DR.d ? "Ganti item DC" : "Mulai DC"}</Btn>}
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
      <Card flush id="dc-list" title="Hasil DC" actions={<Seg label="Rentang" value={v} onChange={(x) => { setV(x as "hari" | "semua"); repaint(); }} options={[["hari", "Hari ini"], ["semua", "Semua"]]} />}>
        {list.length === 0 ? <Empty icon="rak" title={v === "hari" ? "Belum ada DC hari ini" : "Belum ada DC"}>{ro ? "Hasil DC tim akan tampil di sini." : "Ketuk Mulai DC, pilih item, lalu hitung di tiap lokasinya."}</Empty> : <div role="list" aria-label="Hasil DC">{list.map((c) => <Row key={c.id} c={c} admin={admin} />)}</div>}
      </Card>
    </>
  );
}
