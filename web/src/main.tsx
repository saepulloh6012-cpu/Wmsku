import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App.tsx";
import { DEMO, R, emit, loadLocal, save, setOnStorageFull } from "./store/state.ts";
import { connect, flush, notifyCheck, syncNow } from "./store/sync.ts";
import { watchNet } from "./lib/net.ts";
import { watchVersion } from "./lib/version.ts";
import { UI, notify } from "./store/ui.ts";
import { loadMaster, loadMasterCache } from "./store/master.ts";
import { seedDemo } from "./store/demo.ts";
import { initMotion } from "./lib/motion.ts";

setOnStorageFull(() => notify("er", "Penyimpanan HP penuh", { detail: "Unduh cadangan di tab Data.", key: "storage", ms: 12000 }));
initMotion();
loadLocal();
/* demo: data contoh terpisah, tanpa host Claude dan tanpa Supabase supaya data asli tidak tersentuh */
if (DEMO) seedDemo(); else loadMasterCache();
save();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
if (DEMO) { R.connected = R.ready = true; emit(); } else { connect(); loadMaster(false); }

/* offline/online: tampilkan status, dan begitu online kembali kirim antrean + segarkan master (hanya bila sudah kedaluwarsa) */
if (!DEMO) watchNet((on) => { emit(); if (on) { notify("ok", "Kembali online", { detail: "Mengirim data…", key: "net" }); syncNow(); loadMaster(false); } else notify("wa", "Sedang offline", { detail: "Data tetap tersimpan di HP dan dikirim otomatis nanti.", key: "net" }); });
/* cache cangkang aplikasi + bisa dibuka offline (hanya di https/localhost; gagal = abaikan). Tidak mencakup data: lihat public/sw.js */
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => {}); try { setTimeout(() => sessionStorage.removeItem("so_chunk_reload"), 10000); } catch { /* abaikan */ } });
watchVersion(() => { UI.stale = true; emit(); }); /* tertinggal versi → pita "Versi baru tersedia" + blokir unduh adjustment */
setInterval(() => { if (document.hidden) return; emit(); notifyCheck(); if (!DEMO) flush(); }, 60000); /* tab tersembunyi: tidak perlu render; visibilitychange menyegarkan saat kembali */
document.addEventListener("visibilitychange", () => { if (!document.hidden) { emit(); notifyCheck(); if (!DEMO) { flush(); loadMaster(false); } } });
