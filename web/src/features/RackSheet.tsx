/* Panel isi rak. Dibuat ringkas untuk HP; area ketuk tetap minimal 44px, tombol Simpan menempel di bawah. */
import { useWake } from "../lib/wake.ts";
import { allRacks, curDone, mine, savedBy } from "../domain/derive.ts";
import { fdt } from "../lib/util.ts";
import type { Sheet } from "../store/state.ts";
import { addItem, finishRack, removeItem, restoreItem, same, setType, setVal, step, undoRack } from "../store/rack.ts";
import { Btn, Note, Seg } from "../components/ui.tsx";
import { Icon } from "../components/icons.tsx";
import { r6 } from "../lib/util.ts";
import { SheetHead } from "../components/Shell.tsx";

/* Enter pada isian jumlah: pindah ke barang berikutnya */
const nextQty = (n: number) => (e: any) => {
  if (e.key !== "Enter") return; e.preventDefault();
  const el = document.getElementById("a" + (n + 1)) as HTMLInputElement | null;
  if (el) { el.focus(); el.select(); } else (e.target as HTMLInputElement).blur();
};
/* selisih langsung terlihat saat mengisi; hanya tampilan, perhitungan tetap saat disimpan */
function Diff({ v, q }: { v: string | number | undefined; q: number }) {
  const s = String(v ?? ""); if (s === "" || isNaN(+s)) return null;
  const d = r6(+s - q);
  return <span className={`tg num ${d ? "w" : "ok"}`}>{d ? `Selisih ${d > 0 ? "+" : "−"}${Math.abs(d)}` : "Sesuai"}</span>;
}
/* dua tombol bersebelahan di HP: label tetap satu baris */
const duaTombol = "whitespace-nowrap max-[400px]:px-2.5! max-[400px]:text-sm!";
export function RackSheet({ sh }: { sh: Extract<Sheet, { kind: "rack" }> }) {
  useWake();
  const { c, items, val, type, was, gone } = sh, r = allRacks()[c] || { area: "", status: "", items: [] }, done = curDone(), rem = mine().filter(([x]) => !done[x]).length;
  const bk = items.some((i) => i.bs || i.bm), empty = !items.length, swapped = items.some((i) => i.x);
  const hidden = items.map((i, n) => ({ i, n })).filter(({ n }) => gone[n]);
  const simpanan = done[c] && savedBy(done[c].e.id);
  return (
    <>
      <SheetHead title={`Rak ${c}`} sub={[`Area ${r.area}`, r.status || "", `sisa ${rem} rak`].filter(Boolean).join(" · ")} />
      <div className="sb">
        {simpanan && <Note cls="mt-3 mb-0!">Sudah masuk SO yang disimpan {fdt(simpanan.t)}. Kalau filenya sudah di-upload ke WMS dan rak perlu dihitung ulang: <b>Batalkan SO rak ini</b>, import data terbaru, lalu SO lagi.</Note>}
        {/* disembunyikan bila ada barang lain: "semua sesuai" akan membuang isian tersebut */}
        {!swapped && <Btn cls="o block my-3 max-[360px]:px-2 max-[360px]:text-[13px]" icon="check" data-act="allok" onClick={() => finishRack(true)}>{empty ? "Rak kosong, selesai" : "Semua Sesuai (langsung selesai)"}</Btn>}
        {bk && <Note cls={swapped ? "mt-3" : ""}>Ada booking susun/muat di rak ini. Pastikan barang yang dibooking ikut dihitung.</Note>}
        {!empty && <>
          <div className={`mut mb-2 ${swapped && !bk ? "mt-3" : ""}`}>{swapped ? "Isi jumlah barang yang ada di rak." : "Kalau ada yang beda, ubah angkanya. Ketuk ✓ kalau jumlahnya sama dengan sistem."}</div>
          <div className="rounded-lg border border-bd">
            {items.map((i, n) => {
              if (gone[n]) return null;
              const q = +i.q || 0, eq = String(val[n] ?? "") !== "" && +val[n] === q;
              return (
                <div className="it flex flex-wrap items-center gap-x-3 gap-y-2 p-3" key={n}>
                  <div className={`flex flex-1 items-start gap-2 ${i.x ? "min-w-64" : "min-w-44"}`}>
                    <div className="min-w-0 flex-1">
                      <b className="leading-snug">{i.n}</b>{i.x ? <> <span className="tg ip">baru</span></> : null}
                      <div className="mut">{i.s} · Sistem: <b className="text-tx">{q}</b>{i.ag != null && !i.x ? ` · Aging ${i.ag} hari` : ""}</div>
                      <div className="mt-1 empty:hidden"><Diff v={val[n]} q={q} /></div>
                    </div>
                    {i.x ? <Btn cls="dg flex-none text-sm!" data-remove={n} aria-label={`Hapus ${i.n}`} onClick={() => removeItem(n)}>Hapus</Btn> : null}
                  </div>
                  <div className="qty w-full sm:ml-auto sm:w-auto">
                    <Btn cls="s icon" onClick={() => step(n, -1)} aria-label="Kurangi"><Icon name="minus" /></Btn>
                    <input type="number" inputMode={Number.isInteger(q) ? "numeric" : "decimal"} step={Number.isInteger(q) ? 1 : "any"} min="0" enterKeyHint="next" onFocus={(e: { currentTarget: HTMLInputElement }) => e.currentTarget.select()} id={`a${n}`} value={val[n] ?? ""} placeholder={String(q)} aria-label={`Jumlah ${i.n}`} onKeyDown={nextQty(n)} onChange={(e: { target: HTMLInputElement }) => setVal(n, e.target.value)} />
                    <Btn cls="s icon" onClick={() => step(n, 1)} aria-label="Tambah"><Icon name="plus" /></Btn>
                    <Btn cls={`icon ml-1 ${eq ? "o" : "s text-ok!"}`} onClick={() => same(n)} aria-label="Samakan dengan sistem" title="Samakan dengan sistem"><Icon name="check" className="size-4.5 stroke-[2.25]!" /></Btn>
                  </div>
                </div>
              );
            })}
          </div>
        </>}
        {hidden.length > 0 && (
          <section className="mt-3 overflow-hidden rounded-lg border border-bd" id="gone" aria-label="Barang sistem yang tidak ada di rak">
            <div className="border-b border-bd bg-sub px-3 py-2 text-xs font-semibold text-mut">Tidak ada di rak · otomatis keluar</div>
            {hidden.map(({ i, n }) => (
              <div className="it flex items-center gap-3 px-3 py-2" key={n} data-gone={n}>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] leading-snug font-medium">{i.n}</div>
                  <div className="num text-xs text-mut">{i.s} · WMS {+i.q || 0} → <b className="text-[13px] text-er">{+i.q ? `−${+i.q}` : 0}</b></div>
                </div>
                <Btn cls="s flex-none text-sm!" onClick={() => restoreItem(n)}>Masih ada</Btn>
              </div>
            ))}
          </section>
        )}
        <Btn cls="s block mt" onClick={addItem}>+ Barang lain (beda dengan sistem)</Btn>
        {swapped ? <Note kind="in" cls="mt-3 mb-0!">Koreksi otomatis <b>Item</b>: Tahap 1 keluarkan barang sistem yang tidak ada, Tahap 2 sesuaikan fisik.</Note> : <>
          <h2>Cara koreksi (kalau ada selisih)</h2>
          <div className="flex"><Seg label="Cara koreksi" value={type} onChange={(v) => setType(v as "stock" | "item")} options={[["stock", "Selisih (Stock)"], ["item", "Hitung ulang (Item)"]]} /></div>
          <div className="mut mt-1.5">{type === "stock" ? "Barang benar, jumlah beda: hanya selisihnya yang disesuaikan." : "Barang sistem yang tidak ada dikeluarkan dulu (minus sebesar stoknya), lalu stok disesuaikan sesuai fisik."}</div>
        </>}
      </div>
      <div className="sf">
        <Btn cls={`lg ${was ? duaTombol : ""}`} data-act="saveRack" onClick={() => finishRack(false)}>{was ? "Simpan SO ulang" : "Simpan hasil rak ini"}</Btn>
        {was && <Btn cls={`dg lg order-first min-[360px]:flex-none! ${duaTombol}`} data-act="undo" onClick={undoRack}>Batalkan SO rak ini</Btn>}
      </div>
    </>
  );
}
