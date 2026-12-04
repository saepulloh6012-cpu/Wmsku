/* Data (Admin): backup hasil SO + adjustment ke Google Sheet, dan sisa kapasitas database. Cara pasang: docs/backup/README.md. */
import { useEffect, useState } from "react";
import { GS_SCRIPT } from "../lib/gsheetScript.ts";
import { mb } from "../lib/usage.ts";
import { G, backupSheet, bkCfg, bkReady, loadUsage, setBkCfg, ujiKoneksi } from "../store/gsheet.ts";
import { notify } from "../store/ui.ts";
import { Btn, Card, Note } from "../components/ui.tsx";

const TONE = { ok: ["var(--ok)", "Aman"], wa: ["var(--wa)", "Hampir penuh, segera backup & reset"], er: ["var(--er)", "Kritis, backup & reset sekarang"] } as const;

export function BackupSheet() {
  const c = bkCfg(), [f, setF] = useState({ url: c.url, token: c.token }), u = G.usage, ok = bkReady(), sibuk = !!G.busy;
  useEffect(() => { loadUsage(); }, []);
  const simpan = () => { setBkCfg({ ...bkCfg(), url: f.url.trim(), token: f.token.trim() }); notify("ok", "Pengaturan disimpan", { detail: "Tersimpan di perangkat ini.", key: "bk" }); };
  const salin = async () => { try { await navigator.clipboard.writeText(GS_SCRIPT); notify("ok", "Kode script disalin", { detail: "Tempel di Apps Script lalu ganti TOKEN.", key: "bk" }); } catch { notify("er", "Tidak bisa menyalin", { detail: "Buka docs/backup/Code.gs di repositori.", key: "bk" }); } };
  const last = c.last;
  return (
    <Card id="gsheet" title="Backup ke Google Sheet & kapasitas database" desc="Hasil SO dan adjustment disalin ke Google Sheet (pengguna dan master item tidak ikut). Backup berulang aman: baris yang sudah ada dilewati.">
      <div className="mt-3" id="usage-box">
        <div className="flex items-baseline justify-between gap-3"><b>Kapasitas database</b>{u && <span className="text-sm tabular-nums" data-usage="pct"><b style={{ color: TONE[u.tone][0] }}>{String(u.pct).replace(".", ",")}%</b> terpakai</span>}</div>
        {u ? <>
          <div className="bar my-1.5!" role="img" aria-label={`Terpakai ${mb(u.used)} dari ${mb(u.limit)}`}><i style={{ width: `${Math.max(1, Math.min(100, u.pct))}%`, background: TONE[u.tone][0] }} /></div>
          <div className="text-sm" data-usage="text">Terpakai <b>{mb(u.used)}</b> dari {mb(u.limit)} · sisa <b>{mb(u.free)}</b> · <span style={{ color: TONE[u.tone][0] }}>{TONE[u.tone][1]}</span></div>
          <div className="mut mt-1 text-xs">Data aplikasi: {u.rows.toLocaleString("id-ID")} dokumen ({mb(u.docs)}){u.parts.length ? ` · ${u.parts.filter((p) => p.bytes > 0).slice(0, 3).map((p) => `${p.label} ${p.rows}`).join(", ")}` : ""}. Batas paket gratis Supabase 500 MB.</div>
          {u.tone !== "ok" && <Note cls="mt-2" kind={u.tone === "er" ? "er" : ""}>Backup ke Google Sheet dulu, lalu <b>Backup &amp; reset SO</b> di bawah untuk mengosongkan hasil SO lama.</Note>}
        </> : <div className="mut mt-1 text-sm" data-usage="err">{G.usageErr || "Memuat…"}</div>}
        <Btn cls="s sm mt-2" icon="refresh" data-act="usage" onClick={loadUsage}>Cek kapasitas</Btn>
      </div>
      <div className="mt-4 border-t border-bd pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><b>Google Sheet</b><span className="mut text-xs" data-bk="last">{last ? `Terakhir: ${new Date(last.t).toLocaleString("id-ID")} · +${last.so} hasil SO, +${last.adj} adjustment` : "Belum pernah backup"}</span></div>
        {G.busy === "backup" && <Note kind="in" cls="mt-2" role="status">{G.msg}</Note>}
        <div className="mt-2 grid gap-2 @md:grid-cols-2"><Btn icon="up" data-act="bk-run" disabled={!ok || sibuk} onClick={() => backupSheet()}>Backup ke Google Sheet</Btn><Btn cls="s" icon="check" data-act="bk-test" disabled={!ok || sibuk} onClick={ujiKoneksi}>Tes koneksi</Btn></div>
        {!ok && <div className="mut mt-2 text-xs">Isi URL dan token di bawah (sekali per perangkat), lalu Simpan.</div>}
        <details className="mt-3" open={!ok}>
          <summary className="min-h-11 cursor-pointer py-3 text-[13px] font-semibold">Pengaturan & cara pasang</summary>
          <label htmlFor="bk-url">URL Web App (berakhiran /exec)</label><input id="bk-url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://script.google.com/macros/s/…/exec" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
          <label htmlFor="bk-token">Token rahasia (sama dengan di script)</label><input id="bk-token" type="password" autoComplete="off" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} />
          <div className="mt-3 flex flex-col gap-2 sm:flex-row"><Btn cls="flex-1" data-act="bk-save" onClick={simpan}>Simpan</Btn><Btn cls="s flex-1" icon="copy" data-act="bk-copy" onClick={salin}>Salin kode script</Btn></div>
          <ol className="mut mt-3 list-decimal space-y-1 pl-5 text-sm">
            <li>Buat Google Sheet kosong, menu <b>Ekstensi &gt; Apps Script</b>.</li>
            <li>Hapus isi editor, tempel kode (tombol <b>Salin kode script</b>), ganti <b>TOKEN</b> dengan kata sandi bebas.</li>
            <li><b>Deploy &gt; New deployment &gt; Web app</b>: Execute as <b>Me</b>, Who has access <b>Anyone</b>. Izinkan akses.</li>
            <li>Salin URL <b>/exec</b>, tempel di sini bersama token yang sama, <b>Simpan</b>, lalu <b>Tes koneksi</b>.</li>
          </ol>
          <div className="mut mt-2 text-xs">URL dan token hanya tersimpan di perangkat ini dan tidak terbaca PIC.</div>
        </details>
      </div>
    </Card>
  );
}
