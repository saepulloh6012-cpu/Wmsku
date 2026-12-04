import { bantuan, curDone, freshAdmin, me, mine, owner, pname, saves, staleAreas, visibleAreas } from "../domain/derive.ts";
import { r6 } from "../lib/util.ts";
import type { Item } from "../lib/types.ts";
import { useDebouncedInput } from "../lib/hooks.ts";
import { VirtualList } from "../components/VirtualList.tsx";
import { S, repaint } from "../store/state.ts";
import { openRack, saveDay } from "../store/rack.ts";
import { SoCard } from "./SoCard.tsx";
import { Btn, Chip, ChipRow, Empty, FilterBar, SearchBox, Seg, Table, run } from "../components/ui.tsx";

export const signalClass = (s: string) => (/merah/i.test(s) ? "od" : /kuning/i.test(s) ? "w" : "ok");
/* teks pencarian per rak (huruf kecil) dibuat sekali per daftar item; ikut hilang otomatis saat data rak diganti */
const IDX = new WeakMap<Item[], string>();
const hay = (c: string, items: Item[]) => { let s = IDX.get(items); if (s === undefined) { s = items.map((i) => i.s + " " + i.n).join("\n").toLowerCase(); IDX.set(items, s); } return c.toLowerCase() + "\n" + s; };
/* Admin: membantu SO rak mana pun. Hasil dihitung ke PIC pemilik area (KPI per rak/area), bukan ke Admin. */
function BantuCard({ rs }: { rs: [string, { area: string }][] }) {
  const done = curDone(), n = rs.filter(([c]) => done[c]).length, o = S.area ? owner(S.area) : null, f = freshAdmin().length;
  return (
    <section className="cd" id="bantu-card" aria-label="Mode bantu Admin">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-52 flex-1">
          <div className="cd-t" data-so="bantu">Mode bantu Admin · {n} dari {rs.length} rak selesai{S.area ? ` (area ${S.area})` : ""}</div>
          <div className="mut">Kamu bisa SO rak di semua area. KPI tetap atas nama PIC pemilik area{o ? ` (area ${S.area}: ${o.name})` : ""}. Tekan Simpan SO hari ini untuk membuat file adjustment atas namamu.{!S.area && " Pilih satu area untuk memakai tombol Mulai SO."}{f > 0 && ` ${f} rak belum disimpan.`}</div>
        </div>
        <Btn cls="s w-full sm:w-auto" icon="down" disabled={!f} data-act="save-day" onClick={saveDay}>Simpan SO hari ini{f ? ` (${f})` : ""}</Btn>
      </div>
    </section>
  );
}
export function Racks() {
  const set = (f: () => void) => () => { f(); repaint(); };
  const [qv, setQv] = useDebouncedInput(S.q, (v) => { S.q = v; repaint(); });
  const q = S.q.toLowerCase(), done = curDone();
  let rs = mine(S.area).filter(([c, r]) => !q || hay(c, r.items).includes(q));
  if (S.stat !== "all") rs = rs.filter(([c]) => !!done[c] === (S.stat === "done"));
  /* dihitung sekali per render, bukan per baris */
  const adm = me()?.role === "admin", saved = new Set(saves().flatMap((m) => m.ids || [])), stale = staleAreas(), semua = mine();
  const status = (c: string, area: string): [string, string] | null => (done[c] ? (saved.has(done[c].e.id) ? ["Tersimpan", "ok"] : ["Belum disimpan", "w"]) : stale.has(area) ? ["Perlu import", "ip"] : null);
  return (
    <>
      {me()?.role === "admin" ? <BantuCard rs={mine(S.area)} /> : <SoCard ringkas />}
      <FilterBar>
        <ChipRow label="Filter area"><Chip on={!S.area} onClick={set(() => (S.area = ""))}>Semua</Chip>{visibleAreas().map((a) => { const x = semua.filter(([, r]) => r.area === a); return <Chip key={a} on={S.area === a} onClick={set(() => (S.area = a))}>{a}{x.length > 0 && <span aria-hidden="true" className="num font-normal opacity-75"> {x.filter(([c]) => done[c]).length}/{x.length}</span>}</Chip>; })}</ChipRow>
        <SearchBox id="q" placeholder="Cari rak, kode item, atau nama" label="Cari rak" value={qv} onChange={setQv} />
        <Seg label="Status SO" value={S.stat} options={[["pend", "Belum SO"], ["done", "Selesai"], ["all", "Semua"]]} onChange={(v) => { S.stat = v as typeof S.stat; repaint(); }} />
      </FilterBar>
      <div id="ls">
        {rs.length ? (
          <>
            <div className="mut mb-1.5">{rs.length} rak{S.stat === "done" ? " · ketuk rak untuk SO ulang" : ""}</div>
            <div className="cd flush">
              <Table cols="minmax(130px,1fr) minmax(0,2fr) 48px 116px 88px" head={["Rak", "Item utama", ["Item", "right"], ["Qty sistem", "right"], "Sinyal"]}>
                {/* daftar virtual: semua rak terjangkau tanpa merender ribuan baris */}
                <VirtualList items={rs} keyOf={([c]) => c} est={52} row={([c, r]) => {
                  const f = r.items[0], qty = r6(r.items.reduce((s, i) => s + (+i.q || 0), 0)), st = status(c, r.area);
                  return (
                    <button type="button" className="rk tr" data-rack={c} onClick={() => run(() => openRack(c))}>
                      <span className="flex items-center gap-2.5"><span className={`ic ${done[c] ? "ok" : ""}`} title={done[c] ? `Sudah SO oleh ${pname(done[c].e.pic) || done[c].e.name}` : `Area ${r.area}`}>{done[c] ? "✓" : r.area}</span><b className="truncate">{c}</b></span>
                      <span className="sub mut truncate">{st && <span className={`tg ${st[1]} mr-1.5`}>{st[0]}</span>}{done[c] && bantuan(done[c].e) && <span className="tg mr-1.5" data-bantu="1">Dibantu Admin</span>}{adm && <span className="tg mr-1.5" data-pic="1">{owner(r.area)?.name || "Tanpa PIC"}</span>}{f ? <>{f.n}<span className="mo"> · {qty} Btg{r.items.length > 1 ? ` · ${r.items.length} item` : ""}</span></> : "Rak tanpa data item"}</span>
                      <span className="dk right num">{r.items.length}</span>
                      <span className="dk right num">{qty.toLocaleString("id-ID")}</span>
                      <span className="end">{f?.sg ? <span className={`tg ${signalClass(f.sg)}`}>{f.sg}</span> : <span className="mut" aria-hidden="true"><span className="mo">›</span><span className="hidden @min-[640px]:inline">–</span></span>}</span>
                    </button>
                  );
                }} />
              </Table>
            </div>
          </>
        ) : <div className="cd"><Empty icon="rak" title={!mine().length ? "Belum ada data rak untuk areamu." : S.stat === "done" ? "Tidak ada rak selesai yang cocok." : "Tidak ada rak yang cocok, atau semua sudah SO."} /></div>}
      </div>
    </>
  );
}
