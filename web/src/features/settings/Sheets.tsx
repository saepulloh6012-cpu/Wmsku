import { useState } from "react";
import type { Freq, Role } from "../../lib/types.ts";
import { today } from "../../lib/util.ts";
import { FREQ, HARI, ROLE, baseSched } from "../../domain/config.ts";
import { activePics, allRacks, areaObj, conf, owner, person, pname, primary } from "../../domain/derive.ts";
import { delDue, offPic, onPic, saveArea, saveDue, savePic, saveRackCfg, type DueForm } from "../../store/admin.ts";
import { Btn, Check, Note, Options } from "../../components/ui.tsx";
import { SheetHead } from "../../components/Shell.tsx";

const toggle = (l: string[], v: string, on: boolean) => (on ? [...l, v] : l.filter((x) => x !== v));
const pics = (): [string, string][] => [["", "Tanpa PIC"], ...activePics().map((p): [string, string] => [p.id, p.name])];

export function PicSheet({ id, preset }: { id: string; preset?: string }) {
  const p = person(id) || { id: "", name: "", role: (preset || "pic") as Role, active: true, pin: "" };
  const [f, setF] = useState(() => ({ name: p.name, role: p.role as Role, pin: "", clear: false, dc: !!(p as { dc?: boolean }).dc, areas: conf().areas.filter((a) => a.active && id && a.pic === id).map((a) => a.code) }));
  return (
    <>
      <SheetHead title={id ? "Ubah pengguna" : "Tambah pengguna"} />
      <div className="sb">
      <label htmlFor="fn">Nama</label><input type="text" id="fn" maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <label htmlFor="fr">Role</label><select id="fr" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}><Options list={Object.entries(ROLE)} /></select>
      {f.role === "pic" && <div id="fa"><label>Area kerja (khusus role PIC)</label><div className="cks">{conf().areas.filter((a) => a.active).map((a) => <Check key={a.code} checked={f.areas.includes(a.code)} onChange={(v) => setF({ ...f, areas: toggle(f.areas, a.code, v) })}>{a.code}{a.pic && a.pic !== id && <><br /><span className="mut">{pname(a.pic)}</span></>}</Check>)}</div><div className="mut">Mencentang area milik PIC lain akan memindahkannya ke pengguna ini.</div></div>}
      {f.role !== "admin" && <Check checked={!!f.dc} onChange={(v) => setF({ ...f, dc: v })}>Boleh memakai menu DC (Daily Check)</Check>}
      <label htmlFor="fp">PIN (4–8 angka, opsional)</label><input type="password" id="fp" inputMode="numeric" maxLength={8} autoComplete="new-password" placeholder={p.pin ? "Kosongkan jika tidak diubah" : "Tanpa PIN"} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value })} />
      {p.pin && <Check checked={f.clear} onChange={(v) => setF({ ...f, clear: v })}>Hapus PIN</Check>}
      </div>
      <div className="sf">
        <Btn data-act="savePic" onClick={() => savePic(id, f)}>Simpan</Btn>
        {id && (p.active ? <Btn cls="dg order-first flex-none!" data-act="offPic" onClick={() => offPic(id)}>Nonaktifkan</Btn> : <Btn cls="o order-first flex-none!" data-act="onPic" onClick={() => onPic(id)}>Aktifkan kembali</Btn>)}
      </div>
    </>
  );
}
export function AreaSheet({ code }: { code: string }) {
  const a = areaObj(code);
  const [f, setF] = useState(() => ({ code: "", master: String(a ? a.master : 0), pic: a ? owner(code)?.id || "" : "", active: !a || a.active }));
  return (
    <>
      <SheetHead title={a ? "Ubah area " + code : "Tambah area"} />
      <div className="sb">
      {!a && <><label htmlFor="fc">Kode area (huruf/angka, sama dengan awalan kode rak)</label><input type="text" id="fc" maxLength={8} autoCapitalize="characters" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></>}
      <label htmlFor="fm">Jumlah rak master (0 jika tidak dipakai)</label><input type="number" id="fm" min="0" inputMode="numeric" value={f.master} onChange={(e) => setF({ ...f, master: e.target.value })} />
      <label htmlFor="fo">PIC penanggung jawab</label><select id="fo" value={f.pic} onChange={(e) => setF({ ...f, pic: e.target.value })}><Options list={pics()} /></select>
      <div className="mt-2"><Check checked={f.active} onChange={(v) => setF({ ...f, active: v })}>Area aktif</Check></div>
      </div>
      <div className="sf"><Btn data-act="saveArea" onClick={() => saveArea(code, f)}>Simpan</Btn></div>
    </>
  );
}
export function RackCfgSheet({ code }: { code: string }) {
  const areas = conf().areas.filter((a) => a.active);
  const [f, setF] = useState(() => { const o = conf().racks[code], cur = o?.area || allRacks()[code]?.area || ""; return { code: "", area: areas.some((a) => a.code === cur) ? cur : areas[0]?.code || "", on: !o?.off }; });
  return (
    <>
      <SheetHead title={code ? "Ubah rak " + code : "Tambah rak"} />
      <div className="sb">
      {!code && <><label htmlFor="fc">Kode rak</label><input type="text" id="fc" maxLength={40} placeholder="Contoh: A1-37-A" autoCapitalize="characters" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></>}
      <label htmlFor="fo">Area</label><select id="fo" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}><Options list={areas.map((a): [string, string] => [a.code, `Area ${a.code} · ${pname(a.pic) || "tanpa PIC"}`])} /></select>
      <div className="mt-2"><Check checked={f.on} onChange={(v) => setF({ ...f, on: v })}>Rak aktif (ikut dihitung)</Check></div>
      <div className="mut">Isi barang rak berasal dari import WMS. Rak yang ditambah manual diisi saat SO lewat tombol + Barang lain.</div>
      </div>
      <div className="sf"><Btn data-act="saveRack2" onClick={() => saveRackCfg(code, f)}>Simpan</Btn></div>
    </>
  );
}
export function DueSheet({ id }: { id: string }) {
  const s = conf().sched.find((x) => x.id === id) || baseSched({ id: "", startDate: today(), dueDate: today() }), isP = !!id && id === primary().id;
  const [f, setF] = useState<DueForm>(() => ({ name: s.name, freq: s.freq, weekStart: String(s.weekStart), weekday: String(s.weekday), monthDay: String(s.monthDay), startDate: s.startDate, dueDate: s.dueDate, time: s.time, mode: s.target.mode, val: String(s.target.val), warn: String(s.warn), who: [...s.who], active: s.active, makePrimary: false }));
  const field = (k: keyof DueForm, label: string, domId: string, p: Record<string, unknown>) => <><label htmlFor={domId}>{label}</label><input id={domId} {...p} value={f[k] as string} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></>;
  const select = (k: keyof DueForm, label: string, domId: string, list: [string | number, string][]) => <><label htmlFor={domId}>{label}</label><select id={domId} value={f[k] as string} onChange={(e) => setF({ ...f, [k]: e.target.value as Freq })}><Options list={list} /></select></>;
  const days = HARI.map((h, i): [number, string] => [i, h]);
  return (
    <>
      <SheetHead title={id ? "Ubah deadline" : "Tambah deadline"} />
      <div className="sb">
        {field("name", "Nama", "dn", { type: "text", maxLength: 40, placeholder: "Contoh: Target harian" })}
        {select("freq", "Jadwal", "df", Object.entries(FREQ))}
        {f.freq === "mingguan" && <div className="grid grid-cols-2 gap-3"><div>{select("weekStart", "Minggu mulai", "dws", days)}</div><div>{select("weekday", "Hari batas", "dwd", days)}</div></div>}
        {f.freq === "bulanan" && <div>{field("monthDay", "Tanggal batas setiap bulan (1–31)", "dmd", { type: "number", min: "1", max: "31" })}</div>}
        <div className="grid grid-cols-2 gap-3"><div>{field("startDate", "Tanggal mulai berlaku", "dsd", { type: "date" })}</div>{f.freq === "sekali" && <div>{field("dueDate", "Tanggal batas", "ddd", { type: "date" })}</div>}<div>{field("time", "Jam batas", "dt", { type: "time" })}</div></div>
        <div className="grid grid-cols-2 gap-3"><div>{select("mode", "Jenis target", "dm", [["persen", "Persen rak PIC"], ["rak", "Jumlah rak per PIC"]])}</div><div>{field("val", "Target", "dv", { type: "number", min: "1", inputMode: "numeric" })}</div></div>
        {field("warn", "Peringatan sebelum batas (jam)", "dw", { type: "number", min: "0", max: "744", inputMode: "numeric" })}
        {isP ? <Note kind="in" cls="mt-3 mb-0!">Ini siklus utama: berlaku untuk semua PIC dan selalu aktif.</Note> : <>
          <label>Berlaku untuk (tanpa centang = semua PIC)</label>
          <div className="cks">{activePics().map((p) => <Check key={p.id} checked={f.who.includes(p.id)} onChange={(v) => setF({ ...f, who: toggle(f.who, p.id, v) })}>{p.name}</Check>)}</div>
          <div className="mt-2">
            <Check checked={f.active} onChange={(v) => setF({ ...f, active: v })}>Aktif</Check>
            <Check checked={f.makePrimary} onChange={(v) => setF({ ...f, makePrimary: v })}>Jadikan siklus utama</Check>
          </div>
        </>}
      </div>
      <div className="sf">
        <Btn data-act="saveDue" onClick={() => saveDue(id, f)}>Simpan</Btn>
        {id && !isP && <Btn cls="dg order-first flex-none!" data-act="delDue" onClick={() => delDue(id)}>Hapus deadline</Btn>}
      </div>
    </>
  );
}
