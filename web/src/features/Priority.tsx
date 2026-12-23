/* Prioritas SO: rak yang paling layak dihitung lebih dulu (risk-based). Hanya baca. Rumus: domain/priority.ts. */
import { useState } from "react";
import { priorities, tierOf, W, type Prio, type Tier } from "../domain/priority.ts";
import { visibleAreas } from "../domain/derive.ts";
import { VirtualList } from "../components/VirtualList.tsx";
import { Btn, Card, Chip, ChipRow, Empty, FilterBar, Seg } from "../components/ui.tsx";
import { notify } from "../store/ui.ts";

const TIER: Record<Tier, { l: string; cls: string; bar: string }> = { tinggi: { l: "Tinggi", cls: "er", bar: "var(--er)" }, sedang: { l: "Sedang", cls: "w", bar: "var(--wa)" }, rendah: { l: "Rendah", cls: "", bar: "var(--bd2)" } };

export function Priority() {
  const [area, setArea] = useState(""), [tier, setTier] = useState<"all" | Tier>("all");
  const all = priorities(), inArea = all.filter((p) => !area || p.area === area), rows = inArea.filter((p) => tier === "all" || p.tier === tier);
  const n = (t: Tier) => inArea.filter((p) => p.tier === t).length, top = rows.slice(0, 20);
  const copy = async () => {
    const tx = top.map((p) => p.code).join("\n");
    try { await navigator.clipboard.writeText(tx); notify("ok", "Tersalin", { detail: `${top.length} rak prioritas`, key: "copy" }); }
    catch { notify("wa", "Tidak bisa menyalin otomatis", { detail: "Salin kode rak dari daftar di bawah.", key: "copy" }); }
  };
  if (!all.length) return <div className="cd"><Empty icon="pri" title="Belum ada rak.">Daftar prioritas muncul setelah data rak diimport.</Empty></div>;
  return (
    <>
      <Card id="pri-info" title="Prioritas SO" desc="Rak yang paling layak dihitung lebih dulu, supaya tenaga SO dipakai di tempat yang paling berisiko selisih. Diurutkan dari skor tertinggi.">
        <div className="grid grid-cols-3 gap-2" data-pri="sum">
          {(["tinggi", "sedang", "rendah"] as Tier[]).map((t) => <button key={t} type="button" className={`rounded-lg border p-3 text-left ${tier === t ? "border-pri bg-sub" : "border-bd"}`} data-pri-tier={t} onClick={() => setTier(tier === t ? "all" : t)}><div className="mut">{TIER[t].l}</div><div className="big num">{n(t)}</div></button>)}
        </div>
        <div className="mut mt-2.5">Skor 0–100 dari: selisih pada SO terakhir ({W.selisih}), selisih berulang dalam 180 hari ({W.berulang}), lama tidak dihitung ({W.lama}), dan volume stok ({W.volume}). Tinggi ≥ 60, Sedang 35–59.</div>
      </Card>
      <FilterBar>
        {visibleAreas().length > 1 && <ChipRow label="Filter area"><Chip on={!area} onClick={() => setArea("")}>Semua</Chip>{visibleAreas().map((a) => <Chip key={a} on={area === a} onClick={() => setArea(a)}>{a}</Chip>)}</ChipRow>}
        <Seg label="Tingkat" value={tier} options={[["all", "Semua"], ["tinggi", "Tinggi"], ["sedang", "Sedang"]]} onChange={(v) => setTier(v as "all" | Tier)} />
        <Btn cls="s" icon="copy" data-act="pri-copy" disabled={!top.length} onClick={copy}>Salin {top.length} teratas</Btn>
      </FilterBar>
      {rows.length ? (
        <div className="cd flush" id="pri-list">
          <VirtualList items={rows} keyOf={(p) => p.code} est={74} row={(p: Prio, i: number) => (
            <div className="it px-3.5 py-3 compact:px-4" data-pri-row={p.code} data-tier={p.tier}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate"><span className="mut num mr-2">{i + 1}</span><b>{p.code}</b> <span className="mut">{p.area} · {p.pic}</span></span>
                <span className="flex flex-none items-center gap-2"><span className={`tg ${TIER[p.tier].cls}`}>{TIER[tierOf(p.score)].l}</span><b className="num" data-pri-score>{p.score}</b></span>
              </div>
              <div className="bar my-1.5!" aria-hidden="true"><i style={{ width: `${p.score}%`, background: TIER[p.tier].bar }} /></div>
              <div className="mut">{p.reasons.length ? p.reasons.join(" · ") : "Tidak ada sinyal risiko"}</div>
            </div>
          )} />
        </div>
      ) : <div className="cd"><Empty icon="pri" title="Tidak ada rak pada filter ini." /></div>}
    </>
  );
}
