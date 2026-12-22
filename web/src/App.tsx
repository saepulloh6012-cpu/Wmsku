import { Suspense, lazy, useEffect, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { alerts, identity, progress, siapDi } from "./domain/derive.ts";
import { R, S, getVersion, isWide, repaint, subscribe } from "./store/state.ts";
import { startSO } from "./store/rack.ts";
import { UI } from "./store/ui.ts";
import { Btn } from "./components/ui.tsx";
import { Palette, usePaletteKeys } from "./components/Palette.tsx";
import { Dialog, Header, Nav, SheetHost, tabsOf, Toasts, useKeys } from "./components/Shell.tsx";
import { Login } from "./features/Login.tsx";
import { CloudLogin, LiveStatus } from "./features/Cloud.tsx";
import { Home } from "./features/Home.tsx";
import { Racks } from "./features/Racks.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";

/* Code splitting: halaman yang tidak dibuka saat start dimuat terpisah (muat awal lebih kecil). Home, Racks, dan Login tetap di bundel utama.
   Setelah layar pertama tampil, potongan lain diunduh saat browser menganggur supaya pindah tab tetap instan. */
/* lazyPage: seperti React.lazy, tetapi setelah modul termuat (mis. oleh warmPages saat idle) halaman dirender LANGSUNG tanpa Suspense.
   Dengan React.lazy biasa, kunjungan pertama selalu menampilkan "Memuat…" dan React menahan konten ±300 ms walau file sudah ada. */
function lazyPage(load: () => Promise<any>, pick: (m: any) => ComponentType<any>) {
  let C: ComponentType<any> | null = null;
  const get = () => load().then((m) => (C = pick(m)));
  const L = lazy(() => get().then((c) => ({ default: c })));
  const Page = (props: any) => (C ? <C {...props} /> : <L {...props} />);
  Page.preload = get; return Page;
}
const Monitor = lazyPage(() => import("./features/Monitor.tsx"), (m) => m.Monitor);
const Dashboard = lazyPage(() => import("./features/Dashboard.tsx"), (m) => m.Dashboard);
const Diff = lazyPage(() => import("./features/Results.tsx"), (m) => m.Diff);
const Results = lazyPage(() => import("./features/Results.tsx"), (m) => m.Results);
const History = lazyPage(() => import("./features/History.tsx"), (m) => m.History);
const Dc = lazyPage(() => import("./features/Dc.tsx"), (m) => m.Dc);
const Recon = lazyPage(() => import("./features/Recon.tsx"), (m) => m.Recon);
const DataPage = lazyPage(() => import("./features/DataPage.tsx"), (m) => m.DataPage);
const Settings = lazyPage(() => import("./features/settings/Settings.tsx"), (m) => m.Settings);
const idle = (f: () => void) => ((globalThis as any).requestIdleCallback || ((g: () => void) => setTimeout(g, 1500)))(f);
let warmed = false;
function warmPages() { if (warmed) return; warmed = true; idle(() => [Monitor, Dashboard, Diff, Results, History, DataPage, Settings, Dc, Recon].forEach((pg) => pg.preload().catch(() => { warmed = false; }))); }

/* kerangka sementara selagi menunggu sambungan ke penyimpanan bersama */
const Waiting = () => (
  <div role="status" aria-busy="true">
    <div className="mut mb-3">Menghubungkan…</div>
    <div className="cd"><div className="skel h-4 w-40" /><div className="skel mt-3 h-10" /><div className="skel mt-2 h-10" /></div>
    <div className="cd"><div className="skel h-4 w-28" /><div className="skel mt-3 h-20" /></div>
  </div>
);

/* tampil hanya bila potongan halaman belum selesai diunduh */
const Loading = () => <div className="cd" role="status" aria-live="polite"><div className="mut">Memuat…</div><div className="skel mt-3 h-10" /><div className="skel mt-2 h-10" /></div>;

/* Halaman: kelas stg (stagger) hanya aktif sebentar saat halaman baru tampil, jadi isi yang muncul belakangan (hasil saring, catatan, dll.) tidak ikut beranimasi ulang */
function Page({ children }: { children: ReactNode }) {
  const [enter, setEnter] = useState(true);
  useEffect(() => { const t = setTimeout(() => setEnter(false), 900); return () => clearTimeout(t); }, []);
  return <main className={`w${enter ? " page-in stg" : ""}`}>{children}</main>;
}
export function App() {
  useSyncExternalStore(subscribe, getVersion);
  useKeys(); usePaletteKeys();
  const who = identity(), p = who.p;
  if (p && !tabsOf(p.role).some((t) => t[0] === S.tab)) S.tab = tabsOf(p.role)[0][0];
  const al = p ? alerts(p.role === "pic" ? p.id : "") : [];
  /* tombol mengambang hanya bila ada rak yang bisa dikerjakan sekarang (bukan yang menunggu import) */
  const fab = !!p && S.tab === "rak" && (p.role === "admin" ? !!S.area && siapDi(S.area).length > 0 : progress().siap > 0); /* Admin: Mulai SO hanya setelah memilih area */
  const tab = p ? S.tab : "";
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);
  /* pintasan desktop: "/" langsung ke kolom cari (seperti aplikasi SaaS); tidak aktif saat mengetik atau ada dialog */
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t?.isContentEditable || [...document.querySelectorAll("#dlgc, #shc, #drawer")].some((d) => d.getClientRects().length > 0)) return;
      const q = [...document.querySelectorAll<HTMLInputElement>(".fi input")].find((i) => i.offsetParent !== null); if (q) { e.preventDefault(); q.focus(); q.select(); }
    };
    document.addEventListener("keydown", f); return () => document.removeEventListener("keydown", f);
  }, []);
  useEffect(() => { warmPages(); }, [!p]); /* sejak layar login, agar halaman pertama setelah masuk langsung tampil */
  /* pengguna hilang (nonaktif/keluar): jangan sisakan panel terbuka */
  useEffect(() => { if (!p && S.sheet) { S.sheet = null; S.auto = false; repaint(); } }, [!p]);
  /* halaman di belakang panel/dialog tidak ikut tergulir */
  const locked = !!(S.sheet || UI.dlg || (p && S.nav && !isWide()));
  useEffect(() => { document.documentElement.classList.toggle("lock", locked); }, [locked]);
  const page = () => {
    switch (S.tab) {
      case "home": return <Home al={al} />;
      case "rak": return <Racks />;
      case "mon": return <Monitor al={al} />;
      case "dash": return <Dashboard al={al} />;
      case "sel": return <Diff />;
      case "adj": return <Results />;
      case "data": return <DataPage />;
      case "hist": return <History />;
      case "dc": return <Dc />;
      case "rec": return <Recon />;
      default: return <Settings />;
    }
  };
  return (
    <>
      {p && <Nav role={p.role} badge={al.length} />}
      {/* HP: ruang untuk bilah tab bawah (dan tombol mengambang). Tablet/desktop: konten bergeser selebar sidebar (rail atau penuh) */}
      <div data-dash={S.tab === "dash" && p?.role !== "pic" ? "" : undefined} className={p ? `${fab ? "pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))]" : "pb-[calc(3.6rem+env(safe-area-inset-bottom,0px))]"} transition-[padding] duration-200 md:pb-6 md:pl-19 ${S.nav ? "lg:pl-58" : "lg:pl-19"}` : ""}>
        <Header />
        <Page key={S.tab}>
          {p ? <>
            {R.sync.on && R.sync.state === "login" ? <CloudLogin /> : ["mon", "dash", "sel", "adj", "rec"].includes(S.tab) && p.role !== "pic" ? <LiveStatus /> : null}
            <ErrorBoundary key={S.tab}><Suspense fallback={<Loading />}>{page()}</Suspense></ErrorBoundary>
          </> : who.wait ? <Waiting /> : who.block ? <div className="cd mx-auto max-w-md"><b>Akses belum tersedia</b><div className="mut mt">{who.block}</div></div> : <Login />}
        </Page>
      </div>
      {fab && <Btn cls="o lg fixed! right-4 bottom-[calc(72px+env(safe-area-inset-bottom,0px))] z-4 rounded-full! px-5 shadow-(--sh3)! md:bottom-5" id="fab" icon="check" onClick={startSO}>Mulai SO</Btn>}
      <SheetHost />
      <Dialog />
      <Palette />
      <Toasts />
    </>
  );
}
