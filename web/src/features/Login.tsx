import { useEffect, useRef, useState } from "react";
import type { Person, Role } from "../lib/types.ts";
import { ROLE } from "../domain/config.ts";
import { areasOf, conf } from "../domain/derive.ts";
import { DEMO, R } from "../store/state.ts";
import { loginWith } from "../store/rack.ts";
import { exitDemo, startDemo } from "../store/demo.ts";
import { Btn, Note } from "../components/ui.tsx";
import { CloudLogin } from "./Cloud.tsx";
import { cloudEmail, signOutCloud } from "../store/cloud.ts";
import { Icon, Logo } from "../components/icons.tsx";

const GROUPS: [Role, string][] = [["pic", "PIC"], ["supervisor", "Supervisor"], ["admin", "Admin"]];

export function Login() {
  const [id, setId] = useState(""), [pin, setPin] = useState(""), [show, setShow] = useState(false), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);
  const P = conf().people.filter((p) => p.active && !(p.role === "admin" && R.db && !R.editor));
  const sel: Person | undefined = P.find((p) => p.id === id);
  const needPin = !!sel && !!sel.pin && !R.owner;
  useEffect(() => { if (needPin) pinRef.current?.focus(); }, [id, needPin]);
  const ready = !!sel && (!needPin || pin.trim().length > 0) && !busy;
  const submit = async () => {
    if (!ready) return; setBusy(true);
    try { const e = await loginWith(id, pin); if (e) { setErr(e); setPin(""); pinRef.current?.focus(); } } finally { setBusy(false); }
  };
  const sub = sel ? `${ROLE[sel.role]}${sel.role === "pic" ? ` · Area ${areasOf(sel.id).join(", ") || "belum ditugaskan"}` : ""}` : "";
  return (
    <div className="mx-auto grid w-full lg:min-h-[calc(100dvh-8rem)] lg:max-w-[1120px] lg:grid-cols-[minmax(0,1fr)_460px] lg:items-center lg:gap-14">
    <aside className="brand-panel relative hidden min-h-[560px] flex-col justify-between overflow-hidden rounded-2xl p-10 text-white lg:flex" aria-hidden="true">
      <div className="relative flex items-center gap-2.5"><Logo className="size-8" /><span className="text-[15px] font-semibold tracking-tight">SO Rak WMS</span></div>
      <div className="relative">
        <p className="m-0 max-w-[22ch] text-[34px] leading-[1.12] font-semibold" style={{ letterSpacing: "-.03em" }}>Stock opname rak yang rapi, dari hitung sampai adjustment.</p>
        <ul className="mt-8 mb-0 grid list-none gap-3.5 p-0 text-[14px] text-[#b4bfd3]">
          {["Hitung per rak, tetap jalan saat sinyal gudang putus", "Adjustment 2 tahap siap diunggah ke WMS", "KPI per PIC dan area, terpantau langsung"].map((t) => <li key={t} className="m-0 flex items-start gap-2.5"><Icon name="check" className="mt-0.5 size-4 flex-none text-[#7fa4ff]" /><span>{t}</span></li>)}
        </ul>
      </div>
      <div className="relative text-xs text-[#8593ab]">Gudang · Stock Opname · Adjustment</div>
    </aside>
    <div className="mx-auto w-full max-w-[380px] pt-6 sm:max-w-[460px] sm:pt-[14vh] lg:pt-0">
      <div className="mb-5 flex items-center gap-3 lg:hidden">
        <Logo className="size-11" />
        <div><h1 className="text-xl!">SO Rak WMS</h1><div className="mut">Stock opname per rak</div></div>
      </div>

      {!DEMO && R.sync.on && R.sync.state === "login" && <CloudLogin />}

      <div className="cd p-5! sm:p-6!">
        <h2 className="m-0! text-base!">Masuk</h2>
        <div className="mut">{DEMO ? "Mode demo: pilih peran untuk mencoba. Data hanya contoh." : "Pilih pengguna lalu masukkan PIN."}</div>

        <label htmlFor="lg-user" className="mt-4!">Pengguna</label>
        <select id="lg-user" value={id} onChange={(e) => { setId(e.target.value); setPin(""); setErr(""); }}>
          <option value="">Pilih pengguna…</option>
          {GROUPS.map(([r, l]) => { const g = P.filter((p) => p.role === r); return g.length ? <optgroup key={r} label={l}>{g.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup> : null; })}
        </select>
        {sub && <div className="mut mt-1.5" id="lg-sub">{sub}</div>}
        {!P.length && <div className="mut mt-1.5">Belum ada pengguna aktif.</div>}

        <label htmlFor="lg-pin">PIN</label>
        <div className="relative">
          <input id="lg-pin" ref={pinRef} className="pr-12!" type={show ? "text" : "password"} inputMode="numeric" autoComplete="off" disabled={!needPin} aria-invalid={!!err || undefined} aria-describedby={err ? "lg-err" : undefined}
            placeholder={!sel ? "Pilih pengguna dulu" : needPin ? "Masukkan PIN" : "Tidak perlu PIN"} value={pin}
            onChange={(e) => { setPin(e.target.value); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
          {needPin && (
            <button type="button" aria-label={show ? "Sembunyikan PIN" : "Tampilkan PIN"} aria-pressed={show} onClick={() => setShow(!show)} className="absolute top-1/2 right-0.5 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-mut hover:text-tx compact:size-8">
              <Icon name={show ? "eyeOff" : "eye"} className="size-4.5" />
            </button>
          )}
        </div>
        {err && <Note kind="er" cls="mt-3 mb-0!" role="alert" id="lg-err">{err}</Note>}

        <Btn cls="block lg mt-5" id="lg-go" disabled={!ready} onClick={submit}>{busy ? "Memeriksa…" : "Masuk"}</Btn>
        {!DEMO && <button type="button" data-act="demo" className="btn s block mt-2" onClick={startDemo}>Coba mode demo</button>}
        {DEMO && <Btn cls="s block mt-2" data-act="exit-demo" onClick={exitDemo}>Keluar dari mode demo</Btn>}
      </div>
      <div className="mut text-center">{DEMO ? "Data demo tersimpan di perangkat ini, terpisah dari data asli." : R.db && R.sync.state !== "login" ? "Tersambung ke penyimpanan bersama." : R.sync.on ? "Belum tersambung · data tersimpan di perangkat ini." : "Mode lokal · data tersimpan di perangkat ini."}</div>
      {!DEMO && R.sync.on && R.sync.state !== "login" && <div className="mut text-center"><span className="break-all">{cloudEmail()}</span><button type="button" data-act="cloud-out" className="ml-1 min-h-11 cursor-pointer px-2 font-semibold text-pri compact:min-h-6" onClick={signOutCloud}>Putuskan</button></div>}
    </div>
    </div>
  );
}
