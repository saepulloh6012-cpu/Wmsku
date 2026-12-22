/* Reset Rak (Admin): pilih rak yang sudah selesai SO untuk dihitung ulang. Hasil lama tetap tersimpan (lihat store/resetRak.ts). */
import { curDone, dq, hasDif, owner, pname, saves, staleAreas, visibleAreas } from "../domain/derive.ts";
import { fdt, nat } from "../lib/util.ts";
import { allRacks } from "../domain/derive.ts";
import { useDebouncedInput } from "../lib/hooks.ts";
import { VirtualList } from "../components/VirtualList.tsx";
import { RS, resetRak, rsClear, rsMany, rsToggle } from "../store/resetRak.ts";
import { repaint } from "../store/state.ts";
import { Btn, Card, Chip, ChipRow, Empty, FilterBar, Note, SearchBox, Seg } from "../components/ui.tsx";

export function ResetRak() {
  const [qv, setQv] = useDebouncedInput(RS.q, (v) => { RS.q = v; repaint(); });
  const done = curDone(), racks = allRacks(), saved = new Set(saves().flatMap((m) => m.ids || [])), stale = staleAreas(), q = RS.q.trim().toLowerCase();
  const all = Object.entries(done).map(([c, g]) => ({ c, e: g.e, area: racks[c]?.area || g.e.area, simpan: saved.has(g.e.id) })).sort((a, b) => nat(a.c, b.c));
  const rows = all.filter((r) => (!RS.area || r.area === RS.area) && (RS.st === "all" || (RS.st === "simpan") === r.simpan) && (!q || r.c.toLowerCase().includes(q) || (owner(r.area)?.name || "").toLowerCase().includes(q)));
  const n = [...RS.sel].filter((c) => done[c]).length, semuaDipilih = rows.length > 0 && rows.every((r) => RS.sel.has(r.c));
  const set = (f: () => void) => () => { f(); repaint(); };
  return (
    <>
      <Card id="rst-info" title="Reset Rak untuk SO ulang" desc="Pilih rak yang sudah 100% SO tetapi perlu dihitung lagi (kondisional, di luar jadwal). Hasil sebelumnya tidak hilang: otomatis disimpan, dan file adjustment-nya tetap ada di menu Adjustment.">
        <div className="flex flex-wrap items-center gap-2">
          <Btn cls="dg" icon="rst" data-act="rst-go" disabled={!n} onClick={resetRak}>Reset {n ? `${n} rak` : "rak terpilih"}</Btn>
          <Btn cls="s" data-act="rst-all" disabled={!rows.length} onClick={() => rsMany(rows.map((r) => r.c), !semuaDipilih)}>{semuaDipilih ? "Batal pilih yang tampil" : `Pilih semua yang tampil (${rows.length})`}</Btn>
          {RS.sel.size > 0 && <Btn cls="g" data-act="rst-clear" onClick={rsClear}>Kosongkan pilihan</Btn>}
        </div>
        <Note kind="in" cls="mt-3!">Setelah reset, data WMS area terkait perlu di-import ulang sebelum rak dihitung lagi, agar selisih memakai stok terbaru. Progres dan KPI rak turun sampai SO ulang selesai.</Note>
      </Card>
      <FilterBar>
        <ChipRow label="Filter area"><Chip on={!RS.area} onClick={set(() => (RS.area = ""))}>Semua</Chip>{visibleAreas().map((a) => <Chip key={a} on={RS.area === a} onClick={set(() => (RS.area = a))}>{a}</Chip>)}</ChipRow>
        <SearchBox id="rst-q" placeholder="Cari rak atau nama PIC" label="Cari rak" value={qv} onChange={setQv} />
        <Seg label="Status simpan" value={RS.st} options={[["all", "Semua"], ["baru", "Belum disimpan"], ["simpan", "Tersimpan"]]} onChange={(v) => { RS.st = v as typeof RS.st; repaint(); }} />
      </FilterBar>
      {rows.length ? (
        <>
          <div className="mut mb-1.5" data-rst="count">{rows.length} rak selesai{n ? ` · ${n} dipilih` : ""}</div>
          <div className="cd flush" id="rst-list">
            <VirtualList items={rows} keyOf={(r) => r.c} est={56} row={(r) => (
              <label className="pick cursor-pointer" data-rst-row={r.c}>
                <input type="checkbox" className="size-5 flex-none" aria-label={`Pilih rak ${r.c}`} checked={RS.sel.has(r.c)} onChange={(e) => rsToggle(r.c, e.target.checked)} />
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{r.c}</b>
                  <span className="mut block truncate">Area {r.area} · {owner(r.area)?.name || "Tanpa PIC"} · SO {fdt(r.e.t)} oleh {pname(r.e.pic) || r.e.name}</span>
                </span>
                <span className="flex flex-none flex-col items-end gap-1">
                  <span className={`tg ${r.simpan ? "ok" : "w"}`}>{r.simpan ? "Tersimpan" : "Belum disimpan"}</span>
                  <span className="mut num text-xs">{hasDif(r.e) ? `Selisih ${dq(r.e)} Btg` : "Sesuai"}{stale.has(r.area) ? " · perlu import" : ""}</span>
                </span>
              </label>
            )} />
          </div>
        </>
      ) : <div className="cd"><Empty icon="rst" title={all.length ? "Tidak ada rak yang cocok dengan filter." : "Belum ada rak yang selesai SO pada siklus ini."} /></div>}
    </>
  );
}
