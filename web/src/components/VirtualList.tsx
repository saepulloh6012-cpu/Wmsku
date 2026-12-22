/* Daftar virtual (windowing): hanya baris di sekitar layar yang dirender, sisanya diganti spacer. Tinggi baris diukur (boleh beda-beda).
   Bekerja di dalam halaman (scroll window) maupun kontainer yang bisa di-scroll (mis. dialog). Daftar kecil (<= MIN) dirender utuh seperti biasa.
   Tanpa dependensi. Lihat docs/PERFORMANCE.md. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

const MIN = 60, STG = 8; /* stagger: hanya 8 baris pertama (jeda 50 ms/baris, lihat .stg di index.css) */
const scrollParent = (el: HTMLElement | null): HTMLElement | null => {
  for (let p = el?.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if (o === "auto" || o === "scroll") return p; }
  return null;
};
export function VirtualList<T>({ items, keyOf, row, est = 72, overscan = 500 }: { items: T[]; keyOf: (t: T, i: number) => string; row: (t: T, i: number) => ReactNode; est?: number; overscan?: number }) {
  const n = items.length, intro = useRef(true), box = useRef<HTMLDivElement>(null), hs = useRef(new Map<string, number>()), avg = useRef({ sum: 0, n: 0 });
  const [range, setRange] = useState<[number, number]>([0, Math.min(n, 24)]), [ver, bump] = useState(0), virt = n > MIN;
  const keys = useMemo(() => items.map(keyOf), [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const offs = useMemo(() => {
    const a = avg.current.n ? avg.current.sum / avg.current.n : est, o = new Array<number>(n + 1); o[0] = 0;
    for (let i = 0; i < n; i++) o[i + 1] = o[i] + (hs.current.get(keys[i]) ?? a);
    return o;
  }, [keys, n, ver, est]);
  const calc = () => {
    const el = box.current; if (!el || !virt) return; const sp = scrollParent(el), r = el.getBoundingClientRect(), sr = sp ? sp.getBoundingClientRect() : null;
    const rel = (sr ? sr.top : 0) - r.top, vh = sr ? sr.height : innerHeight, a = Math.max(0, rel - overscan), b = rel + vh + overscan;
    let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (offs[m] <= a) lo = m; else hi = m - 1; } const s = lo;
    let e = s; while (e < n && offs[e] < b) e++;
    setRange((p) => (p[0] === s && p[1] === Math.min(n, e + 1) ? p : [s, Math.min(n, e + 1)]));
  };
  useEffect(() => {
  if (!virt) return; const sp = scrollParent(box.current) || window; let raf = 0;
    const on = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; calc(); }); };
    sp.addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    return () => { sp.removeEventListener("scroll", on); removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, [virt, offs]); // eslint-disable-line react-hooks/exhaustive-deps
    /* stagger hanya saat daftar pertama tampil; baris yang muncul belakangan (mengetik, menyaring, menambah) tidak ikut berkedip */
  useEffect(() => { const t = setTimeout(() => { intro.current = false; }, 700); return () => clearTimeout(t); }, []);
  useLayoutEffect(() => {
    if (!virt) return; const el = box.current; let changed = false;
    el?.querySelectorAll<HTMLElement>("[data-vk]").forEach((c) => {
      const k = c.dataset.vk!, h = c.getBoundingClientRect().height, old = hs.current.get(k);
      if (h > 0 && (old === undefined || Math.abs(old - h) > 1)) { if (old === undefined) { avg.current.sum += h; avg.current.n++; } hs.current.set(k, h); changed = true; }
    });
    if (changed) bump((v) => v + 1); else calc();
  });
  if (!virt) return <>{items.map((t, i) => <div key={keys[i]} className={intro.current && i < STG ? "vr flow-root stg" : "vr flow-root"} style={intro.current && i < STG ? ({ "--i": i } as CSSProperties) : undefined} data-last={i === n - 1 || undefined}>{row(t, i)}</div>)}</>;
  const s = Math.min(range[0], n), e = Math.min(Math.max(range[1], s), n);
  return (
    <div ref={box} data-virtual={n}>
      <div style={{ height: offs[s] }} aria-hidden="true" />
      {items.slice(s, e).map((t, j) => <div key={keys[s + j]} data-vk={keys[s + j]} className={intro.current && s + j < STG ? "vr flow-root stg" : "vr flow-root"} style={intro.current && s + j < STG ? ({ "--i": s + j } as CSSProperties) : undefined} data-last={s + j === n - 1 || undefined}>{row(t, s + j)}</div>)}
      <div style={{ height: offs[n] - offs[e] }} aria-hidden="true" />
    </div>
  );
}
