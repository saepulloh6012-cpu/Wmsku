/* Layar tablet/HP tetap menyala selama pengguna menghitung (Screen Wake Lock). Aman dipanggil di peramban yang tidak mendukung. */
import { useEffect } from "react";

interface Sentinel { release(): Promise<void> }
export function useWake(active = true) {
  useEffect(() => {
    const wl = (navigator as unknown as { wakeLock?: { request(t: "screen"): Promise<Sentinel> } }).wakeLock;
    if (!active || !wl) return;
    let s: Sentinel | null = null, off = false;
    const get = async () => { if (off || s || document.visibilityState !== "visible") return; try { s = await wl.request("screen"); if (off) { void s.release().catch(() => {}); s = null; } } catch { s = null; } };
    const back = () => { if (document.visibilityState === "visible") { s = null; void get(); } }; /* kunci dilepas otomatis saat layar disembunyikan; ambil lagi saat kembali */
    void get(); document.addEventListener("visibilitychange", back);
    return () => { off = true; document.removeEventListener("visibilitychange", back); if (s) void s.release().catch(() => {}); s = null; };
  }, [active]);
}
