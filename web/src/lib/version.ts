/* Deteksi versi lama. Build Vite menanam BUILD_ID dan menerbitkan version.json (tidak pernah di-cache). Bila id di server beda dengan id yang
   sedang berjalan, aplikasi ini TERTINGGAL: tampilkan pita "Versi baru tersedia" dan blokir pembuatan berkas adjustment (logikanya bisa sudah berubah).
   Gagal cek (offline, timeout, tidak ada version.json) = dianggap terbaru, supaya kerja lapangan tidak terhambat. Build offline/dev tidak dicek. */
declare const __BUILD_ID__: string | undefined;
export const BUILD = typeof __BUILD_ID__ === "undefined" ? "dev" : __BUILD_ID__;
const enabled = BUILD !== "dev" && BUILD !== "offline" && typeof location !== "undefined" && /^https?:$/.test(location.protocol);
/* waktu cek terakhir yang BERHASIL dan menyatakan versi terbaru. Tombol unduh memakainya agar tidak menunggu jaringan dulu:
   di tablet/iPad, unduhan yang dimulai setelah jeda jaringan sering diabaikan browser (izin ketukan sudah lewat). */
let freshAt = 0;
export const freshRecently = (ms = 300000) => !enabled || Date.now() - freshAt < ms;
export async function isOutdated(timeout = 3000): Promise<boolean> {
  if (!enabled) return false;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), timeout);
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store", signal: ac.signal }); if (!r.ok) return false;
    const j = await r.json(); const lama = typeof j?.id === "string" && j.id !== BUILD; if (!lama) freshAt = Date.now(); return lama;
  } catch { return false; } finally { clearTimeout(t); }
}
/* cek saat dibuka, saat tab aktif lagi, saat kembali online, dan tiap 10 menit; onStale dipanggil sekali begitu tertinggal */
export function watchVersion(onStale: () => void) {
  if (!enabled) return; let done = false, last = 0;
  const check = async () => { if (done || Date.now() - last < 30000) return; last = Date.now(); if (await isOutdated()) { done = true; onStale(); } };
  setTimeout(check, 2500); setInterval(() => { if (!document.hidden) check(); }, 600000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); }); addEventListener("online", check);
}
