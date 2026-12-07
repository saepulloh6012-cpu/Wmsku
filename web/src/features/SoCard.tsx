/* Progres SO yang dicicil per hari (PIC): ringkasan, tombol Simpan SO hari ini, dan pengingat import. Aturan: docs/SO_HARIAN.md */
import { primary, progress, remain, statusOf, me } from "../domain/derive.ts";
import { fdt } from "../lib/util.ts";
import { S, repaint } from "../store/state.ts";
import { saveDay, startSO } from "../store/rack.ts";
import { Bar, Btn, Note, Pill } from "../components/ui.tsx";

const keImport = () => { S.tab = "data"; S.msg = ""; repaint(); };
/* data WMS area tertentu harus di-import lagi */
export const ImportNote = ({ areas, children }: { areas: string[]; children?: any }) => (
  <Note kind="in" cls="mt-3 mb-0!" id="perlu-import"><b>Import data WMS terbaru untuk area {areas.join(", ")}</b><br />SO sebelumnya sudah disimpan atau di-reset. Rak yang belum SO bisa dikerjakan setelah di-import; rak yang sudah SO tidak diubah.{children}</Note>
);
/* Deadline utama yang targetnya seluruh rak ditampilkan menyatu di kartu ini, jadi Beranda tidak mengulang angka yang sama */
export const menyatu = (total = progress().total) => { const p = me(), s = primary(); return !!p && s.active && statusOf(s, p.id).T === total; };
/* ringkas = di halaman Rak (daftar rak harus tetap terlihat; "Mulai SO" sudah ada di tombol mengambang) */
/* tiap angka Tugas/Hari ini/Selesai/Sisa membuka daftar rak yang sesuai di tab Rak */
function lihat(k: "tugas" | "hari" | "selesai" | "sisa") {
  S.tab = "rak"; S.stat = k === "tugas" ? "all" : k === "sisa" ? "pend" : "done"; S.q = ""; S.msg = ""; repaint();
}
export function SoCard({ ringkas }: { ringkas?: boolean }) {
  const p = progress(); if (!p.total) return null;
  const s = primary(), r = statusOf(s, me()!.id), now = Date.now(), days = Math.ceil((r.due - now) / 864e5), gabung = !ringkas && menyatu(p.total);
  const saran = p.sisa && now < r.due && days > 1 ? `Saran ${Math.ceil(p.sisa / days)} rak per hari` : "";
  const simpan = <Btn cls={`${p.fresh.length && !p.siap ? "" : "s"} ${ringkas ? "w-full sm:w-auto" : "lg w-full"}`} icon="down" disabled={!p.fresh.length} data-act="save-day" onClick={saveDay}>Simpan SO hari ini{p.fresh.length ? ` (${p.fresh.length})` : ""}</Btn>;
  const catatan = p.fresh.length ? `${p.fresh.length} rak selesai belum disimpan${p.lama ? `, ${p.lama} dari hari sebelumnya` : ""}.` : p.selesai ? "Semua hasil sudah disimpan. File ada di tab Hasil." : "";
  if (ringkas) return (
    <section className="cd" id="so-card" aria-label="Progres SO">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-52 flex-1">
          <div className="cd-t num" data-so="ringkas">{p.selesai} dari {p.total} rak selesai</div>
          <div className="mut num">Hari ini {p.hariIni} · sisa {p.sisa} rak{p.fresh.length ? ` · ${p.fresh.length} belum disimpan` : ""}</div>
          <Bar a={p.selesai} b={p.total} cls="mt-1.5! mb-0!" />
        </div>
        {simpan}
      </div>
      {p.perluImport.length > 0 && <ImportNote areas={p.perluImport}><br /><Btn cls="s sm mt-2 min-h-11! compact:min-h-8!" icon="up" data-act="to-import" onClick={keImport}>Import data</Btn></ImportNote>}
    </section>
  );
  return (
    <section className="cd" id="so-card" aria-label="Progres SO">
      <div className="flex items-center justify-between gap-3"><h2 className="cd-t m-0!">{gabung ? s.name : "Tugas SO"}</h2>{gabung && <Pill r={r} />}</div>
      <div className="gr grid-cols-4!">{([["tugas", "Tugas", p.total], ["hari", "Hari ini", p.hariIni], ["selesai", "Selesai", p.selesai], ["sisa", "Sisa", p.sisa]] as const).map(([k, l, v]) => <button type="button" key={k} data-so={k} className="gt" aria-label={`${l}: ${v} rak. Ketuk untuk melihat daftar`} onClick={() => lihat(k)}><b>{v}</b><span>{l}</span></button>)}</div>
      <div className="mut -mt-1 mb-1 text-xs">Ketuk angka untuk melihat daftar rak.</div>
      <Bar a={p.selesai} b={p.total} />
      <div className="mut">{gabung && <>Batas {fdt(r.due)} · <b>{remain(r)}</b>{saran && " · "}</>}{saran && <span data-so-saran>{saran}</span>}</div>
      {p.perluImport.length > 0 && <ImportNote areas={p.perluImport} />}
      {!p.sisa && <Note kind="in" cls="mt-3 mb-0!">Semua rak di areamu sudah SO pada siklus ini.</Note>}
      <div className={`mt-3 grid gap-2 ${p.sisa ? "sm:grid-cols-2" : ""}`}>
        {p.siap > 0 ? <Btn cls="o lg w-full" icon="check" onClick={startSO}>Mulai SO rak berikutnya ({p.siap})</Btn>
          : p.sisa > 0 ? <Btn cls="o lg w-full" icon="up" data-act="to-import" onClick={keImport}>Import data WMS</Btn> : null}
        {simpan}
      </div>
      {catatan && <div className="mut mt-2">{catatan}</div>}
    </section>
  );
}
