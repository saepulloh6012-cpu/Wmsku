/* Data bersama (Supabase): form sambungan perangkat dan penanda apakah angka di layar sudah data semua perangkat. */
import { useState } from "react";
import { signInCloud } from "../store/cloud.ts";
import { R } from "../store/state.ts";
import { Btn, Card, Note } from "../components/ui.tsx";

export function CloudLogin() {
  const [email, setEmail] = useState(""), [pass, setPass] = useState(""), [mem, setMem] = useState(true), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const ready = email.trim().length > 0 && pass.length > 0 && !busy;
  const submit = async () => { if (!ready) return; setBusy(true); setErr(""); try { const e = await signInCloud(email, pass, mem); if (e) setErr(e); } finally { setBusy(false); } };
  const enter = (e: any) => { if (e.key === "Enter") { e.preventDefault(); submit(); } };
  return (
    <Card id="cloud-login" title="Sambungkan ke data bersama" desc="Cukup sekali per perangkat, memakai akun tim. Hasil SO yang sudah ada di perangkat ini ikut dikirim.">
      <label htmlFor="cl-email" className="mt-3!">Email tim</label>
      <input id="cl-email" type="text" inputMode="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={enter} />
      <label htmlFor="cl-pass">Kata sandi</label>
      <input id="cl-pass" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={enter} />
      <label htmlFor="cl-mem" className="mt-3! flex min-h-11 cursor-pointer items-start gap-2 font-normal!"><input id="cl-mem" type="checkbox" className="mt-0.5 size-5 flex-none" checked={mem} onChange={(e) => setMem(e.target.checked)} /><span>Ingat di perangkat ini<span className="mut block">Masuk lagi otomatis bila sesi habis, tanpa mengetik ulang. Matikan di perangkat bersama.</span></span></label>
      {err && <Note kind="er" cls="mt-3 mb-0!" role="alert" id="cl-err">{err}</Note>}
      <Btn cls="block mt-4" id="cl-go" disabled={!ready} onClick={submit}>{busy ? "Menyambungkan…" : "Sambungkan"}</Btn>
    </Card>
  );
}
/* untuk Manager/SPV: jelas apakah angka sudah gabungan semua perangkat dan masih diperbarui */
export function LiveStatus() {
  const s = R.sync;
  if (!s.on || s.state === "login") return null;
  if (s.state === "ok") return <div id="live" data-state="ok" role="status" className="mut mb-3 flex items-center gap-2"><span className="size-2 flex-none rounded-full bg-[#17b26a]" />Data semua perangkat, diperbarui otomatis.</div>;
  if (s.state === "wait") return <div id="live" data-state="wait" role="status" className="mut mb-3">Memuat data bersama…</div>;
  const last = s.last ? ` Data terakhir diterima pukul ${new Date(s.last).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}.` : " Belum ada data yang diterima.";
  return <Note id="live" data-state={s.state}><b>Data bersama belum diperbarui.</b> {s.err}.{last} Dicoba lagi otomatis.</Note>;
}
