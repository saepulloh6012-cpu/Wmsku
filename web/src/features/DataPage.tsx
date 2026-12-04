import { useEffect, useState } from "react";
import { progress, role } from "../domain/derive.ts";
import { DEMO, S, repaint } from "../store/state.ts";
import { backup, dlSO, fileIn, paste, resetSO, restore, resync, wipe } from "../store/data.ts";
import { warmXlsx } from "../store/files.ts";
import { ImportNote } from "./SoCard.tsx";
import { BackupSheet } from "./BackupSheet.tsx";
import { Btn, Card, Note } from "../components/ui.tsx";
import { Icon } from "../components/icons.tsx";
import { M, importMaster, loadMaster, masterTemplate, searchMaster } from "../store/master.ts";
import { fdt } from "../lib/util.ts";

const rich = (s: string) => s.split("\n").map((line, i) => <div key={i}>{line.split("**").map((t, j) => (j % 2 ? <b key={j}>{t}</b> : t))}</div>);
/* kosongkan nilai agar file yang sama bisa dipilih ulang */
const pick = (f: (x?: File) => void) => (e: any) => { f(e.target.files?.[0]); e.target.value = ""; };
const FOCUS = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pri";
/* input file bawaan browser tampil sebagai teks polos (gaya dasar Tailwind), jadi dibungkus label bergaya tombol; input aslinya tetap ada untuk aksesibilitas dan tes */
function FilePick({ id, accept, label, aria, onFile }: { id: string; accept: string; label: string; aria: string; onFile: (x?: File) => void }) {
  return (
    <label htmlFor={id} className={`btn s block m-0! text-tx2! ${FOCUS}`}>
      <Icon name="up" />{label}
      <input type="file" id={id} accept={accept} aria-label={aria} className="sr-only" onChange={pick(onFile)} />
    </label>
  );
}
/* area unggah: ketuk untuk memilih, atau seret file ke sini */
function DropZone({ id, accept, aria, onFile }: { id: string; accept: string; aria: string; onFile: (x?: File) => void }) {
  const [over, setOver] = useState(false);
  return (
    <label htmlFor={id} className={`m-0! mt-3! flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-5 text-center transition-colors ${over ? "border-pri bg-pbg" : "border-bd2 bg-sub hover:border-pri hover:bg-pbg"} ${FOCUS}`}
      onDragOver={(e: any) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e: any) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files?.[0]); }}>
      <span className="btn pointer-events-none"><Icon name="up" />Pilih file</span>
      <span className="mut text-xs!">.xlsx, .xls, .csv, atau .txt · bisa juga diseret ke sini</span>
      <input type="file" id={id} accept={accept} aria-label={aria} className="sr-only" onChange={pick(onFile)} />
    </label>
  );
}
/* cari item di master (kode atau nama), untuk mencari barang yang sesuai saat SO rak tidak cocok */
function MasterSearch() {
  const [q, setQ] = useState(""), r = searchMaster(q);
  return (
    <div className="mt-3">
      <label htmlFor="ms-q">Cari item di master</label>
      <input id="ms-q" type="search" inputMode="search" autoComplete="off" spellCheck={false} placeholder="Ketik kode atau nama barang" value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim() && (
        <div id="ms-res" className="mt-2 text-[13px]" role="status">
          {r.total === 0 ? <div className="mut">Tidak ada item yang cocok.</div> : <>
            <div className="mut mb-1">{r.total > r.rows.length ? `${r.rows.length} dari ${r.total} item. Perjelas kata kunci untuk mempersempit.` : `${r.total} item`}</div>
            <ul className="m-0 list-none p-0">{r.rows.map(([c, n]) => <li key={c} className="flex gap-2 border-t border-bd2 py-2"><b className="num shrink-0">{c}</b><span className="min-w-0 break-words">{n}</span></li>)}</ul>
          </>}
        </div>
      )}
    </div>
  );
}
/* judul lipatan: area ketuk 44px di HP */
const lipat = "min-h-11 py-3 text-[13px] compact:min-h-0 compact:py-1.5";
/* PIC: halaman Data dibuat ringkas (satu langkah utama; tempel-dari-Excel dan cadangan dilipat). Admin/Supervisor: tampilan lengkap seperti semula. */
export function DataPage() {
  useEffect(warmXlsx, []);
  const busy = S.msg === "Memproses file…", so = role() === "pic" ? progress() : null;
  const lanjut = so && so.siap > 0 && (S.msgKind === "ok" || S.msgKind === "wa") && !busy;
  const pic = role() === "pic";
  const pasteBox = (
    <>
      <label htmlFor="pt">{pic ? "Tempel dari Excel" : "Atau tempel dari Excel"} (termasuk baris judul)</label><textarea id="pt" spellCheck={false} value={S.paste} onChange={(e) => { S.paste = e.target.value; repaint(); }} />
      <Btn cls="block mt" data-act="paste" onClick={paste}>Proses data</Btn>
    </>
  );
  const tombolCadangan = (
    <div className="@container mt-3"><div className="grid gap-2 @md:grid-cols-2">
      <Btn cls="s" icon="down" data-act="backup" onClick={backup}>Unduh cadangan</Btn>
      <Btn cls="s" icon="refresh" onClick={resync}>Kirim ulang data</Btn>
      <div className="@md:col-span-2"><FilePick id="rs" accept=".json" label="Pulihkan dari file cadangan" aria="Pulihkan dari file cadangan" onFile={restore} /></div>
    </div></div>
  );
  const tombolHapus = <Btn cls="dg block mt-3" icon="trash" data-act="wipe" onClick={wipe}>Hapus data di HP ini</Btn>;
  return (
    <div className="cols">
      <div>
        <Card title="Import Informasi Rak (tarikan WMS)">
          {so && so.perluImport.length > 0 && <ImportNote areas={so.perluImport} />}
          {pic ? <div className="mut">Tarik file Excel <b>Informasi Rak</b> dari WMS, lalu pilih filenya di sini.</div>
            : <ol className="text-[13px] text-tx2"><li>Tarik data dari WMS (file Excel Informasi Rak).</li><li>Ketuk <b>Pilih file</b>, atau tempel isinya lalu ketuk <b>Proses data</b>.</li></ol>}
          <DropZone id="f" accept=".csv,.txt,.xlsx,.xls" aria="File Informasi Rak" onFile={fileIn} />
          {pic ? <details id="paste-box"><summary className={lipat}>Atau tempel dari Excel</summary>{pasteBox}</details> : pasteBox}
          {S.msg && <div id="msg" role="status" className={`al ${busy ? "in" : S.msgKind === "wa" ? "" : S.msgKind} mt mb-0!`}>{busy ? <i className="spin mt-px text-pri" aria-hidden="true" /> : <Icon name={S.msgKind === "ok" ? "check" : S.msgKind === "er" ? "alert" : S.msgKind === "wa" ? "sel" : "info"} />}<div className="min-w-0 flex-1">{rich(S.msg)}</div></div>}
          {S.msg && lanjut && <Btn cls="o lg block mt-3" icon="check" data-act="lanjut-so" onClick={() => { S.tab = "rak"; S.msg = ""; repaint(); }}>Lanjut SO ({so!.siap} rak)</Btn>}
          <div className="mut mt">Area yang ada di file diperbarui, area lain tidak berubah. Rak yang sudah SO pada siklus ini tidak diubah. {role() === "admin" ? "Data rak dikirim ke semua pengguna." : "Hanya area tugasmu yang diproses."} Riwayat SO tetap tersimpan.</div>
        </Card>
      </div>
      <div>
        {!DEMO && <Card id="master" title="Master item (Supabase)" actions={<Btn cls="s sm" icon="refresh" disabled={M.status === "loading"} onClick={() => loadMaster(true)}>Muat ulang master</Btn>}>
          <div className="mut mt flex items-start gap-2" role="status">
            {M.status === "loading" && <i className="spin mt-0.5" aria-hidden="true" />}
            <span>{M.status === "loading" ? "Memuat master item…"
              : M.status === "ok" ? `${M.items.length} item · diperbarui ${fdt(M.t)}`
              : M.status === "error" ? `Gagal memuat master: ${M.err}.${M.items.length ? ` Memakai salinan terakhir (${M.items.length} item).` : ""}`
              : M.items.length ? `Belum tersambung ke Supabase. Memakai salinan terakhir (${M.items.length} item).` : "Belum tersambung ke Supabase. Daftar \"Barang lain\" memakai nama dari data import."}</span>
          </div>
          {M.items.length > 0 && <MasterSearch />}
          {role() === "admin" && (
            <div id="master-import" className="mt-3">
              <div className="mut mb-2">Import master item (kolom <b>Kode Item</b> dan <b>Nama Item</b>). Item baru ditambahkan, nama yang berubah diperbarui, item lain tidak dihapus.</div>
              <div className="@container"><div className="grid gap-2 @md:grid-cols-2">
                <Btn cls="s" icon="down" data-act="master-template" onClick={masterTemplate}>Unduh template</Btn>
                <FilePick id="mi" accept=".csv,.txt,.xlsx,.xls" label="Import master item" aria="Import master item" onFile={importMaster} />
              </div></div>
            </div>
          )}
        </Card>}
        {pic ? (
          <details className="cd" id="backup-box"><summary className={lipat}>Cadangan &amp; pemeliharaan</summary>{tombolCadangan}{tombolHapus}</details>
        ) : <>
          <Card title="Cadangan" desc="Simpan salinan data di HP ini, atau pulihkan dari file.">{tombolCadangan}</Card>
          {role() === "admin" && !DEMO && <BackupSheet />}
          {(role() === "admin" || role() === "supervisor") && (
            <Card cls="border-ebd!" title="Backup Excel & reset SO" desc={role() === "admin" ? "Unduh semua hasil SO ke Excel. Reset mengunduh backup dulu, lalu mengosongkan hasil SO di semua perangkat (mulai dari 0). Data rak, pengguna, dan jadwal tetap." : "Unduh semua hasil SO ke Excel. Reset SO hanya bisa dilakukan Admin."}>
              <div className="@container mt-3"><div className="grid gap-2 @md:grid-cols-2">
                <Btn cls="s" icon="down" data-act="dl-so" onClick={dlSO}>Unduh Excel hasil SO</Btn>
                {role() === "admin" && <Btn cls="dg" icon="trash" data-act="reset-so" onClick={resetSO}>Backup &amp; reset SO</Btn>}
              </div></div>
            </Card>
          )}
          <Card cls="border-ebd!" title="Hapus data" desc="Menghapus data rak dan hasil SO yang tersimpan di HP ini.">{tombolHapus}</Card>
        </>}
        {DEMO && <Note kind="in">Mode demo: perubahan hanya memengaruhi data contoh.</Note>}
      </div>
    </div>
  );
}
