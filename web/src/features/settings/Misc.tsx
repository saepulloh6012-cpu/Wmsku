import { useEffect, useState } from "react";
import type { AdjKey } from "../../lib/types.ts";
import { fdt } from "../../lib/util.ts";
import { ADJL, FREQ, ROLE } from "../../domain/config.ts";
import { conf, kpiT, period, pname, primary } from "../../domain/derive.ts";
import { R } from "../../store/state.ts";
import { makeLoginLink } from "../../store/cloud.ts";
import { editDue, linkAccount, loadProfiles, saveAdj, saveKpi, schedDesc, setStrict } from "../../store/admin.ts";
import { Btn, Card, Check, Empty, Note, Options, Table, run } from "../../components/ui.tsx";

export function Deadlines() {
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="mut max-w-xl">Siklus utama menentukan kapan status rak kembali menjadi Belum SO. Riwayat pekerjaan tidak dihapus.</div>
        <Btn cls="w-full md:w-auto" onClick={() => editDue("")}>+ Tambah deadline</Btn>
      </div>
      <div className="cd flush">
        <Table cols="minmax(160px,1.4fr) minmax(180px,2fr) minmax(90px,1fr) minmax(130px,1.1fr)" head={["Deadline", "Jadwal & target", "Berlaku untuk", "Batas berikut"]}>
          {conf().sched.map((s) => { const p = period(s); return (
            <button type="button" className={`rk tr ${s.active ? "" : "text-mut"}`} key={s.id} data-due={s.id} onClick={() => run(() => editDue(s.id))}>
              <span className="flex flex-wrap items-center gap-1.5"><b>{s.name}</b> <span className="tg">{FREQ[s.freq]}</span>{s.id === primary().id && <> <span className="tg ip">Siklus utama</span></>}{!s.active && <> <span className="tg w">Nonaktif</span></>}</span>
              <span className="sub mut">{schedDesc(s)}</span>
              <span className="sub mut truncate">{s.who.length ? s.who.map(pname).join(", ") : "Semua PIC"}</span>
              <span className="sub mut num">{s.active ? <><span className="mo">Batas berikut </span>{fdt(p.due)}{Date.now() > p.due ? " (sudah lewat)" : ""}</> : "–"}</span>
              <span className="mb end mut" aria-hidden="true">›</span>
            </button>); })}
        </Table>
      </div>
    </>
  );
}
const RIGHTS: [string, string][] = [["Admin", "Mengatur PIC, area, rak, deadline, dan akses."], ["Supervisor", "Memantau progress, selisih, hasil, dan riwayat. Tidak bisa mengubah."], ["PIC", "Hanya melihat dan mengerjakan area yang ditugaskan."]];
/* Admin membuat link yang langsung menyambungkan perangkat ke data bersama (tanpa mengetik akun tim). Akun tidak disimpan di aplikasi. */
function LoginLink() {
  const [email, setEmail] = useState(""), [pass, setPass] = useState(""), [link, setLink] = useState(""), [ok, setOk] = useState(false);
  return (
    <Card id="login-link" title="Link masuk langsung" desc="Bagikan link ini ke PIC: sekali buka, perangkat langsung tersambung tanpa mengetik akun tim. PIC tetap memilih nama dan PIN.">
      <label htmlFor="ll-email" className="mt-3!">Email tim</label>
      <input id="ll-email" type="text" inputMode="email" autoCapitalize="none" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setLink(""); }} />
      <label htmlFor="ll-pass">Kata sandi tim</label>
      <input id="ll-pass" type="password" autoComplete="new-password" value={pass} onChange={(e) => { setPass(e.target.value); setLink(""); }} />
      <Btn cls="block mt-3" id="ll-go" disabled={!email.trim() || !pass} onClick={() => { setLink(makeLoginLink(email, pass)); setOk(false); }}>Buat link</Btn>
      {link && <>
        <input id="ll-out" readOnly className="mt-3" value={link} onFocus={(e: { currentTarget: HTMLInputElement }) => e.currentTarget.select()} aria-label="Link masuk langsung" />
        <Btn cls="s block mt-2" id="ll-copy" onClick={async () => { try { await navigator.clipboard.writeText(link); setOk(true); } catch { (document.getElementById("ll-out") as HTMLInputElement | null)?.select(); } }}>{ok ? "Tersalin" : "Salin link"}</Btn>
      </>}
      <Note cls="mt-3 mb-0!">Siapa pun yang memegang link ini bisa membuka data tim. Bagikan hanya lewat chat pribadi, dan ganti kata sandi tim di Supabase bila link bocor.</Note>
    </Card>
  );
}
export function Access() {
  const ak = Object.entries(R.akun).sort((a, b) => String(b[1].t).localeCompare(String(a[1].t))), people = conf().people.filter((p) => p.active);
  const ids = ak.map((a) => a[0]);
  useEffect(() => { if (R.db && R.user && ids.length) loadProfiles(ids); }, [ids.join()]);
  return (
    <div className="cols">
      <div>
        <Card flush title="Hak akses">{RIGHTS.map(([r, d]) => <div className="it flex gap-3 px-3.5 py-2.5 compact:px-4" key={r}><b className="w-24 flex-none">{r}</b><span className="mut">{d}</span></div>)}</Card>
        <Card><Check checked={conf().strict} onChange={(v) => setStrict(v)}><b>Wajib akun tertaut</b></Check><div className="mut">Aktif: pengguna tidak bisa memilih nama sendiri. Akunnya harus ditautkan di Tautkan akun ke pengguna. Pemilik aplikasi tetap bisa masuk.</div></Card>
        {R.sync.on && <LoginLink />}
        <Note kind="in">Pengaturan dan riwayat perubahan hanya bisa ditulis oleh pemilik atau Editor (dijaga database). PIN, penautan akun, dan batas area PIC dijaga oleh aplikasi, jadi beri akses hanya kepada orang yang dipercaya.</Note>
      </div>
      <Card flush title="Tautkan akun ke pengguna">
        {R.sync.on ? <Empty title="Memakai akun tim">Pada data bersama, semua perangkat masuk dengan akun tim lalu memilih pengguna. Lindungi Admin dan Supervisor dengan PIN.</Empty>
          : !R.db ? <Empty title="Belum tersambung">Penautan akun tersedia setelah aplikasi dibuka dari link yang dibagikan. Dalam mode lokal, gunakan PIN.</Empty>
          : !ak.length ? <Empty title="Belum ada akun.">Akun muncul setelah PIC membuka link aplikasi dan punya akses tulis.</Empty>
          : ak.map(([uid, a]) => { const linked = conf().people.find((p) => p.uid === uid), name = R.profiles[uid] || "Akun tanpa nama"; return <div className="it px-3.5 py-3 compact:px-4" key={uid}><b>{name}{uid === R.uid ? " (kamu)" : ""}</b><div className="mut">Terakhir memilih: {pname(a.who) || "-"} · {a.t ? fdt(a.t) : ""}</div><select className="mt-2" data-link={uid} aria-label={`Tautkan akun ${name}`} value={linked?.id || ""} onChange={(e) => linkAccount(uid, e.target.value)}><Options list={[["", "Tidak ditautkan"], ...people.map((p): [string, string] => [p.id, `${p.name} (${ROLE[p.role]})`])]} /></select></div>; })}
      </Card>
    </div>
  );
}
export function TargetSettings() {
  const t = kpiT(), [f, setF] = useState({ target: String(t.target), warn: String(t.warn) });
  const tg = +f.target, wr = +f.warn, bad = !(tg > 0 && tg <= 100) || !(wr >= 0 && wr <= tg);
  return (
    <Card title="Target kesesuaian SO (%)" desc="Dipakai di Dashboard (Ringkasan per area) dan laporan harian. Persentase = rak sesuai ÷ total rak area." cls="max-w-3xl">
      <div className="grid gap-x-4 sm:grid-cols-2">
        <div><label htmlFor="kt-target">Target (hijau, Sesuai target)</label><input type="number" id="kt-target" inputMode="decimal" min="1" max="100" step="0.1" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></div>
        <div><label htmlFor="kt-warn">Batas waspada (kuning; di bawahnya merah, Perlu tindakan)</label><input type="number" id="kt-warn" inputMode="decimal" min="0" max="100" step="0.1" value={f.warn} onChange={(e) => setF({ ...f, warn: e.target.value })} /></div>
      </div>
      {bad && <Note kind="er" id="kt-err">Target harus 1–100 dan batas waspada tidak boleh lebih besar dari target.</Note>}
      <div className="mt-4 flex justify-end"><Btn cls="w-full sm:w-auto sm:min-w-32" data-act="saveKpi" disabled={bad} onClick={() => saveKpi(tg, wr)}>Simpan</Btn></div>
    </Card>
  );
}
export function FileSettings() {
  const [f, setF] = useState(() => ({ ...conf().adj }));
  return (
    <Card title="Isi file adjustment" desc="Kolom Rak ditulis apa adanya sesuai kode rak (contoh A1-03-A), format WMS." cls="max-w-3xl">
      <div className="grid gap-x-4 sm:grid-cols-2">{(Object.entries(ADJL) as [AdjKey, string][]).map(([k, l]) => <div key={k}><label htmlFor={`j_${k}`}>{l}</label><input type="text" id={`j_${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>)}</div>
      <div className="mt-4 flex justify-end"><Btn cls="w-full sm:w-auto sm:min-w-32" data-act="saveAdj" onClick={() => saveAdj(f)}>Simpan</Btn></div>
    </Card>
  );
}
