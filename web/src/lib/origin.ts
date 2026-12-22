/* Asal gerak overlay: menu, dialog, panel, dan palet "tumbuh" dari tombol yang baru diketuk, bukan dari tengah layar.
   Mencatat titik tengah kontrol terakhir yang diklik (juga lewat keyboard, karena Enter/Spasi pada tombol menghasilkan click); overlay memanggil
   originOf(el) saat dipasang untuk menjadikannya transform-origin. Tanpa ketukan baru (mis. pintasan keyboard), asalnya tetap di tengah. */
let last: { x: number; y: number; t: number } | null = null;
const CONTROL = 'button,a[href],[role="button"],summary,label.btn,.chip,.pick,[data-tab],input[type="search"]';
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => {
    const t = (e.target as Element | null)?.closest?.(CONTROL), r = t?.getBoundingClientRect();
    last = r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2, t: performance.now() } : e.clientX || e.clientY ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  }, true);
}
/* batas umur: ketukan yang sudah lama (mis. overlay dibuka otomatis oleh data masuk) tidak dianggap sebagai pemicu */
export function originOf(el: HTMLElement | null, maxAge = 1500) {
  if (!el || !last || performance.now() - last.t > maxAge) return;
  const r = el.getBoundingClientRect(); if (!r.width) return;
  el.style.transformOrigin = `${Math.round(last.x - r.left)}px ${Math.round(last.y - r.top)}px`;
}
