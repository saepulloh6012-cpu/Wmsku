import type { Alert } from "../lib/types.ts";
import { addDays, dayStart, fdt, fdy, ymd } from "../lib/util.ts";
import { areaObj, areasOf, bantuan, conf, curDone, cycle, entries, me, mine, primary, remain, scopeOf, statusOf } from "../domain/derive.ts";
import { S, repaint } from "../store/state.ts";
import { Alerts, Bar, Btn, Card, Empty, Pill, Stats } from "../components/ui.tsx";
import { SoCard, menyatu } from "./SoCard.tsx";
import { Icon } from "../components/icons.tsx";

/* jumlah rak unik yang selesai per hari, 7 hari terakhir (satu kali lintasan atas riwayat) */
export function Week({ pid }: { pid?: string }) {
  const W = [...Array(7)].map((_, i) => addDays(dayStart(Date.now()), i - 6)), keys = W.map((d) => ymd(d)), sets = W.map(() => new Set<string>()), from = W[0].getTime();
  const areaPic = pid ? new Set(areasOf(pid)) : null; /* hasil bantuan Admin di area PIC ikut dihitung (KPI-nya juga atas nama PIC) */
  for (const e of entries()) {
    if (e.a !== "ok" || (pid && e.pic !== pid && !(bantuan(e) && areaPic!.has(e.area)))) continue;
    const t = Date.parse(e.t); if (t < from) continue;
    const i = keys.indexOf(ymd(t)); if (i >= 0) sets[i].add(e.rack);
  }
  const cnt = sets.map((s) => s.size), mx = Math.max(1, ...cnt);
  return <Card title="7 hari terakhir" desc="Rak selesai per hari"><div className="wk">{W.map((d, i) => <div key={i} className={i === 6 ? "tdy" : ""}><b>{cnt[i]}</b><i style={{ height: Math.round((cnt[i] / mx) * 40) + 3 }} /><span>{d.toLocaleDateString("id-ID", { weekday: "short" })}</span></div>)}</div></Card>;
}
export function Home({ al }: { al: Alert[] }) {
  const p = me()!, areas = areasOf(p.id), rs = mine(), s = primary(), done = curDone(), per = cycle();
  const toTab = (tab: string, area?: string) => () => { if (area !== undefined) S.area = area; S.tab = tab; repaint(); };
  if (!areas.length) return <><Alerts list={al} /><div className="cd"><Empty icon="rak" title="Belum ada area untukmu.">Minta Admin menugaskan area di Pengaturan → Area & Rak.</Empty></div></>;
  if (!rs.length) return <div className="cd"><Empty icon="data" title={`Belum ada data rak untuk area ${areas.join(", ")}.`} action={<Btn onClick={toTab("data")}>Ke Data</Btn>}>Data masuk otomatis setelah di-import, atau import sendiri file Informasi Rak.</Empty></div>;
  const now = Date.now();
  return (
    <>
      <Alerts list={al} />
      <div className="split">
        <div>
          <SoCard />
          {conf().sched.filter((x) => x.active && !(x.id === s.id && menyatu()) && scopeOf(x).some((q) => q.id === p.id)).sort((a, b) => Number(b.id === s.id) - Number(a.id === s.id)).map((x) => {
            const r = statusOf(x, p.id), days = Math.max(1, Math.ceil((r.due - now) / 864e5)), tip = x.id === s.id && r.left && now < r.due && days > 1 ? ` · saran ${Math.ceil(r.left / days)} rak per hari` : "";
            return <Card key={x.id} title={x.name} actions={<Pill r={r} />}><Stats items={[[r.T, "Target"], [r.A, "Actual"], [r.left, "Sisa rak"]]} /><Bar a={r.A} b={r.T} /><div className="mut">Batas {fdt(r.due)} · <b>{remain(r)}</b>{tip}</div></Card>;
          })}
          <Card flush title="Per area">
            {areas.map((a) => {
              const x = mine(a), n = x.filter(([c]) => done[c]).length, m = areaObj(a)!.master;
              return (
                <button type="button" className="rk pick px-3.5! compact:px-4!" key={a} data-area={a} onClick={toTab("rak", a)}>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3"><b className="truncate">Area {a}</b><span className="mut num flex-none">{x.length ? `${n}/${x.length} rak` : "belum ada data"}</span></span>
                    <Bar a={n} b={x.length} cls="mt-1.5! mb-0.5!" />
                    {x.length > 0 && m > 0 && x.length !== m && <span className="block text-xs text-wa">Data WMS: {x.length} rak, master: {m} rak</span>}
                  </span>
                  <Icon name="right" className="size-4 flex-none text-mut" />
                </button>
              );
            })}
          </Card>
        </div>
        <div>
          <Week pid={p.id} />
          <details className="cd"><summary className="min-h-11 py-3 text-sm compact:min-h-0 compact:py-0">Cara pakai (4 langkah)</summary><ol className="text-[13px] text-tx2"><li>Ketuk tombol <b>Mulai SO</b>.</li><li>Hitung barang di rak. Jumlah sama? Ketuk <b>Semua Sesuai</b>. Beda? Ubah angkanya. Ada barang lain? Ketuk <b>+ Barang lain</b>.</li><li>Selesai untuk hari ini? Ketuk <b>Simpan SO hari ini</b>, lalu unduh file adjustment di tab <b>Hasil</b>.</li><li>Sebelum melanjutkan sisa rak, <b>import data WMS terbaru</b> di tab <b>Data</b>. Rak yang sudah SO tidak berubah.</li></ol></details>
          <div className="mut mb-3">Status rak diulang otomatis setiap siklus {s.name} (sejak {fdy(per.start)}).</div>
        </div>
      </div>
    </>
  );
}
