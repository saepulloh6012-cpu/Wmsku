import type { Alert } from "../lib/types.ts";
import { fdt } from "../lib/util.ts";
import { ROLE } from "../domain/config.ts";
import { allRacks, areaObj, conf, curDone, hasDif, owner, primary, remain, summary } from "../domain/derive.ts";
import { Alerts, Bar, Card, Pill, Stats, Table } from "../components/ui.tsx";
import { Week } from "./Home.tsx";
import { AreaReport } from "./AreaReport.tsx";

export function Dashboard({ al }: { al: Alert[] }) {
  const racks = Object.entries(allRacks()), done = curDone(), finished = racks.filter(([c]) => done[c]);
  const areas = conf().areas.filter((a) => a.active), free = areas.filter((a) => !owner(a.code)), active = conf().people.filter((p) => p.active);
  return (
    <>
      <AreaReport />
      <div className="dg">
      <div className="gc12"><h2>Pekerjaan hari ini</h2><Alerts list={al} /></div>
      <div className="cols dgc">
        <Card id="kpi" cls="gc4 go1" title="Rak pada siklus ini" desc={`Siklus utama: ${primary().name}`}><Stats items={[[racks.length, "Rak di data"], [finished.length, "Sudah SO"], [finished.filter(([c]) => hasDif(done[c].e)).length, "Rak selisih"]]} /><Bar a={finished.length} b={racks.length} cls="mb-0!" /></Card>
        <Card cls="gc4 go2" title="Pengguna & area" desc={`${areas.length} area aktif · ${free.length ? `tanpa PIC: ${free.map((a) => a.code).join(", ")}` : "semua punya PIC"}`}><Stats items={[...(["pic", "supervisor", "admin"] as const).map((r): [number, string] => [active.filter((p) => p.role === r).length, ROLE[r] + " aktif"])]} /></Card>
      </div>
      <div className="split dgc">
        <Card flush cls="gc7 go4" title="Deadline aktif">
          <Table cols="minmax(130px,1.5fr) 64px minmax(110px,1fr) minmax(150px,1.5fr) 104px" head={["Deadline", ["Progres", "right"], "Rak target", "Batas", "Status"]}>
            {conf().sched.filter((s) => s.active).map((s) => { const x = summary(s); return (
              <div className="tr" key={s.id}>
                <b className="break-words">{s.name}</b>
                <b className="dk right num">{x.pc}%</b>
                <div className="sub"><span className="mut num"><span className="mo">{x.pc}% · </span>{x.A}/{x.T} rak target</span><Bar a={x.A} b={x.T} cls="my-1!" /></div>
                <span className="sub mut">batas {fdt(x.per.due)}{x.T > 0 && ` · ${remain(x.all)}`}</span>
                <span className="end"><Pill r={x.all} /></span>
              </div>
            ); })}
          </Table>
        </Card>
        <div className="gc4 go3"><Week /></div>
      </div>
      <Card flush cls="gc5 go5" title="Progress per area (rak di data)">
        <Table cols="minmax(0,1.4fr) minmax(0,2fr) 130px" head={["Area & PIC", "Progres", ["Rak", "right"]]}>
          {areas.map((a) => { const x = racks.filter(([, r]) => r.area === a.code), n = x.filter(([c]) => done[c]).length, m = areaObj(a.code)!.master; return (
            <div className="tr" key={a.code}>
              <div><b className="block">Area {a.code}</b><span className="mut block break-words">{owner(a.code)?.name || "Tanpa PIC"}</span></div>
              <div className="sub"><Bar a={n} b={x.length} cls="my-1!" />{x.length > 0 && m > 0 && x.length !== m && <span className="block text-xs text-wa">master {m} rak</span>}</div>
              <span className="end right mut num">{x.length ? `${n}/${x.length} rak` : "belum ada data"}</span>
            </div>
          ); })}
        </Table>
      </Card>
      </div>
    </>
  );
}
