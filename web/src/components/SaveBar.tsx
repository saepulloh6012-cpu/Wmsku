/* Poka-yoke "lupa Simpan SO": selama ada rak selesai yang belum disimpan, bilah ini tampil di semua halaman (kecuali Beranda dan Rak, yang sudah
   punya tombol Simpan sendiri). Warnanya naik jadi kuning bila ada hasil dari hari sebelumnya atau sudah lebih dari 3 jam. */
import { belumSimpan } from "../domain/derive.ts";
import { S } from "../store/state.ts";
import { saveDay } from "../store/rack.ts";
import { Btn } from "./ui.tsx";
import { Icon } from "./icons.tsx";

export function SaveBar() {
  const b = belumSimpan(); if (!b.n || S.sheet || S.tab === "rak" || S.tab === "home") return null;
  const wa = b.lama > 0 || b.jam >= 3;
  return (
    <div id="savebar" role="status" data-tone={wa ? "wa" : "in"} className={`border-b text-[13px] font-medium text-tx2 ${wa ? "border-wbd bg-wbg" : "border-bd bg-sub"}`}>
      <div className="mx-auto flex w-full cw items-center justify-between gap-3 px-3.5 py-1.5 md:px-6">
        <span className="flex min-w-0 items-center gap-2"><Icon name={wa ? "alert" : "info"} className={`size-4 flex-none ${wa ? "text-wa" : "text-pri"}`} /><span className="min-w-0">{b.n} rak selesai belum disimpan{b.lama ? `, ${b.lama} dari hari sebelumnya` : ""}. File adjustment baru dibuat setelah Simpan SO.</span></span>
        <Btn cls="sm min-h-11! flex-none compact:min-h-8!" data-act="save-bar" icon="down" onClick={saveDay}>Simpan SO</Btn>
      </div>
    </div>
  );
}
