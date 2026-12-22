/* Asal gerak: menu/panel/dialog tumbuh dari tombol yang diketuk. Titik ketuk terakhir disimpan; saat panel muncul di DOM,
   transform-origin-nya dihitung relatif terhadap kotak panel itu (dipakai animasi di index.css lewat --ox/--oy).
   Tanpa ketukan (pintasan papan ketik) origin kembali ke bawaan CSS. */
let pt: { x: number; y: number; t: number } | null = null;
const TARGET = ".pn, .drw, .pal-in";
function place(el: Element) {
  if (!pt || Date.now() - pt.t > 1500) return; /* ketukan lama bukan pemicu panel ini */
  /* ukur tanpa animasi: kalau tidak, kotak yang terbaca sudah mengecil oleh keyframe awal (scale) */
  const h = el as HTMLElement; h.style.animation = "none"; const r = h.getBoundingClientRect(); h.style.animation = "";
  if (!r.width || !r.height) return;
  const x = Math.min(Math.max(pt.x - r.left, 0), r.width), y = Math.min(Math.max(pt.y - r.top, 0), r.height);
  h.style.setProperty("--ox", x + "px"); h.style.setProperty("--oy", y + "px");
}
export function initMotion() {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
  /* titik ketuk sebenarnya (clientX/Y), hanya bila mengenai sesuatu yang bisa diketuk */
  const rec = (e: Event) => {
    const t = (e.target as Element | null)?.closest?.("button,[role=button],a,[data-act],[data-rack],li,label"), m = e as PointerEvent; if (!t) { pt = null; return; }
    pt = { x: m.clientX, y: m.clientY, t: Date.now() };
  };
  document.addEventListener("pointerdown", rec, true);
  document.addEventListener("keydown", () => { pt = null; }, true);
  new MutationObserver((ms) => {
    for (const m of ms) m.addedNodes.forEach((n) => {
      if (n.nodeType !== 1) return; const e = n as Element;
      if (e.matches(TARGET)) place(e); e.querySelectorAll(TARGET).forEach(place);
    });
  }).observe(document.body, { childList: true, subtree: true });
}
