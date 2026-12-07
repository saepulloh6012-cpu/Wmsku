/* Import Informasi Rak, cadangan, pemulihan, hapus data. S.msg memakai **tebal** dan baris baru. */
import { dcAll } from "./dc.ts";
import { validDc } from "../domain/dc.ts";
import type { AdjKey, DcCheck, Entry, Rack } from "../lib/types.ts";
import { nat, rid, today } from "../lib/util.ts";
import { backupSheet, bkReady } from "./gsheet.ts";
import { ADJL, fixEntry, legacyEntry, normalize, validEntry } from "../domain/config.ts";
import { areaObj, conf, curDone, entries, me, pname, role, saves, staleAreas, visibleAreas } from "../domain/derive.ts";
import { qtyNum, txt } from "../domain/parse.ts";
import { D, K, R, S, emit, save } from "./state.ts";
import { ask, info, notify } from "./ui.ts";
import { NET } from "../lib/net.ts";
import { XLSX_MSG, histList, loadXlsx, saveFile } from "./files.ts";
import { commit } from "./commit.ts";
import { flush, flushWait, uploadArea, uploadPending } from "./sync.ts";

function areaOf(c: string) { const l = conf().areas.map((a) => a.code).sort((a, b) => b.length - a.length).find((a) => c.startsWith(a + "-")); return l || "?"; }
export function fileIn(f?: File) {
  if (!f) return; S.msg = "Memproses file…"; S.msgKind = "in"; emit(); notify("load", "Memproses file…", { detail: f.name, key: "import" }); const rd = new FileReader();
  const gagal = (m: string) => { S.msg = m; S.msgKind = "er"; emit(); notify("er", "Import gagal", { detail: m, key: "import" }); };
  rd.onerror = () => gagal("File tidak bisa dibaca.");
  if (/\.xlsx?$/i.test(f.name)) {
    loadXlsx().then((X) => {
      rd.onload = (e) => { try { const w = X.read(e.target!.result, { type: "array" }); proc(X.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, defval: "" })); } catch { gagal("File tidak bisa dibaca."); } };
      rd.readAsArrayBuffer(f);
    }, () => gagal(XLSX_MSG + " Atau tempel data / pakai file CSV."));
  } else { rd.onload = (e) => { try { proc(txt(e.target!.result)); } catch { gagal("File tidak bisa dibaca."); } }; rd.readAsText(f); }
}
export function paste() { if (S.paste.trim()) proc(txt(S.paste)); else { notify("wa", "Belum ada data", { detail: "Tempel data dari Excel dulu, atau pilih file.", key: "import" }); document.getElementById("pt")?.focus(); } }
/* sidik jari import terakhir per area: disimpan di kunci sendiri (bukan di D) supaya format data lokal tidak berubah */
const SIGK = () => K + "_sig";
const readSig = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(SIGK()) as string) || {}; } catch { return {}; } };
const writeSig = (m: Record<string, string>) => { try { localStorage.setItem(SIGK(), JSON.stringify(m)); } catch { /* penuh: abaikan, hanya peringatan file lama yang hilang */ } };
/* sidik jari isi file untuk satu area (kode rak + item + qty), tidak bergantung urutan baris */
function sigOf(X: Record<string, Rack>, a: string): string {
  const t = Object.entries(X).filter(([, r]) => r.area === a).map(([c, r]) => c + "\t" + r.items.map((i) => i.s + ":" + i.q).sort().join(",")).sort().join("\n");
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < t.length; i++) { const ch = t.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0") + ":" + t.length;
}
export function proc(rows: unknown[][], sama = false) {
  /* tanpa ringkasan = gagal; isi pesan lengkap tetap tampil di bawah tombol Proses data */
  const done = (m: string, ok?: { ringkas: string; lewat: boolean }) => {
    S.msg = m; S.msgKind = !ok ? "er" : ok.lewat ? "wa" : "ok"; S.paste = ""; emit();
    notify(S.msgKind, !ok ? "Import gagal" : ok.lewat ? "Import selesai, sebagian dilewati" : "Import berhasil", { detail: ok ? ok.ringkas : m.replace(/\*\*/g, ""), key: "import" });
  };
  const hi = rows.findIndex((r) => r.some((c) => /^rak$/i.test(String(c).trim())));
  if (hi < 0) return done("Kolom **Rak** tidak ditemukan. Pastikan file Informasi Rak lengkap dengan baris judul.");
  const h = rows[hi].map((x) => String(x).toLowerCase().trim()), f = (re: RegExp) => h.findIndex((x) => re.test(x));
  const ix = { rak: f(/^rak$/), ar: f(/^area$/), kd: f(/kode item/), nm: f(/nama/), oh: f(/onhand/), st: f(/status/), ag: f(/aging/), sg: f(/sinyal/), bs: f(/booking susun/), bm: f(/booking muat/) };
  if (ix.kd < 0 || ix.oh < 0) return done("Kolom **Kode Item** atau **Onhand** tidak ditemukan.");
  const g = (r: any, k: keyof typeof ix): any => (ix[k] >= 0 ? r[ix[k]] ?? "" : ""), allowed = new Set(visibleAreas()), known = new Set(conf().areas.map((a) => a.code)), X: Record<string, Rack> = {}; let unknown = 0, skip = 0, n = 0;
  rows.slice(hi + 1).forEach((r) => {
    const c = String(g(r, "rak")).trim().toUpperCase(); if (!c) return;
    let a = String(g(r, "ar")).trim().toUpperCase(); if (!known.has(a)) a = areaOf(c); if (!known.has(a)) { unknown++; return; } if (!allowed.has(a)) { skip++; return; }
    const kd = String(g(r, "kd")).trim(), nmx = String(g(r, "nm")).trim(); if (kd && nmx) D.names[kd] = nmx;
    const o = (X[c] = X[c] || { area: a, status: String(g(r, "st")), items: [] });
    if (kd) { o.items.push({ s: kd, n: nmx || kd, q: qtyNum(g(r, "oh")), ag: g(r, "ag") === "" ? null : Number(g(r, "ag")), sg: String(g(r, "sg")), bs: Number(g(r, "bs")) || 0, bm: Number(g(r, "bm")) || 0 }); n++; }
  });
  const ar = [...new Set(Object.values(X).map((r) => r.area))].sort(nat);
  /* Area yang wajib import ulang (setelah Simpan SO / Reset) tapi isi file sama persis dengan import sebelumnya: kemungkinan file lama */
  const sigs = Object.fromEntries(ar.map((a) => [a, sigOf(X, a)])), basi = staleAreas(), sebelum = readSig(), lama = ar.filter((a) => basi.has(a) && sebelum[a] === sigs[a]);
  if (lama.length && !sama) {
    S.msg = ""; emit();
    void ask(`Isi file untuk area ${lama.join(", ")} SAMA PERSIS dengan import sebelumnya.\nKemungkinan ini file lama, bukan tarikan WMS terbaru, sehingga stok sistem bisa salah.\nTarik ulang dari WMS, lalu import lagi. Tetap pakai file ini?`, { ok: "Tetap pakai", danger: true }).then((y) => {
      if (y) proc(rows, true); else { S.msg = `Import dibatalkan: file area **${lama.join(", ")}** sama dengan import sebelumnya.\nTarik data terbaru dari WMS, lalu import lagi.`; S.msgKind = "wa"; emit(); notify("wa", "Import dibatalkan", { detail: `File area ${lama.join(", ")} sama dengan import sebelumnya.`, key: "import" }); }
    });
    return;
  }
  if (!ar.length) return done(`Tidak ada rak yang bisa diproses.${unknown ? ` ${unknown} baris areanya belum terdaftar.` : ""}${skip ? ` ${skip} baris di luar area tugasmu.` : ""}`);
  /* Hanya rak yang belum SO pada siklus ini yang diperbarui. Rak yang sudah SO dibiarkan (diisi hanya bila belum ada di HP). */
  const sudah = curDone(), lewati = new Set(Object.keys(X).filter((c) => sudah[c]));
  Object.keys(D.racks).forEach((c) => { if (ar.includes(D.racks[c].area) && !sudah[c]) delete D.racks[c]; });
  Object.entries(X).forEach(([c, r]) => { if (!sudah[c] || !D.racks[c]) D.racks[c] = r; });
  const baru = Object.keys(X).length - lewati.size, baris = n - [...lewati].reduce((t, c) => t + X[c].items.length, 0);
  /* versi data harus naik melewati versi saat SO disimpan, walau jam HP berubah */
  const now = Date.now(), batas = saves(), ra = (conf().resetAt || 0) + 1; ar.forEach((a) => { D.rackUpd[a] = Math.max(now, ra, ...batas.map((m) => (m.upd?.[a] ?? -1) + 1)); }); writeSig({ ...readSig(), ...sigs }); save(true); ar.forEach(uploadArea);
  const sm = ar.map((a) => { const m = areaObj(a)!.master, c = Object.values(X).filter((r) => r.area === a).length; return !m || c === m ? `${a}: ${c} rak` : `${a}: ${c} rak dari ${m} (master)`; }).join("\n");
  const sdh = lewati.size ? `\n${lewati.size} rak sudah SO dilewati, datanya tidak diubah.` : "";
  done(`${baru} rak (${baris} baris) berhasil diimport.${sdh}\n${sm}${unknown ? `\n${unknown} baris dilewati karena areanya belum terdaftar.` : ""}${skip ? `\n${skip} baris dilewati karena di luar area tugasmu.` : ""}`,
    { ringkas: `${baru} rak (${baris} baris)${lewati.size ? ` · ${lewati.size} sudah SO dilewati` : ""}${unknown + skip ? ` · ${unknown + skip} baris dilewati` : ""}`, lewat: unknown + skip > 0 });
}
export function backup() { return saveFile(`cadangan_so_rak_${today()}.json`, JSON.stringify({ v: 3, racks: D.racks, rackUpd: D.rackUpd, names: D.names, log: entries(), conf: conf(), hist: histList(), dc: dcAll() })); }
export function restore(f?: File) {
  if (!f) return; const rd = new FileReader(); rd.onload = async (e) => {
    let x: any; try { x = JSON.parse(e.target!.result as string); if (!x || !x.racks || typeof x.racks !== "object" || Array.isArray(x.racks) || (!x.done && !Array.isArray(x.log))) throw 0; } catch { return info("File cadangan tidak valid."); }
    if (!(await ask("Pulihkan cadangan? Data rak di HP ini diganti, riwayat SO digabungkan."))) return;
    let list: any[] = x.log || Object.entries<any>(x.done).map(([c, d]) => legacyEntry(c, d));
    if (role() === "pic") list = list.filter((q) => q && q.pic === me()!.id);
    const have = new Set(entries().map((q) => q.id));
    const sebelum = D.log.length;
    list.filter(validEntry).map(fixEntry).filter((q: Entry) => !have.has(q.id)).forEach((q: Entry) => D.log.push(Object.assign({}, q, { s: 0 })));
    const tambah = D.log.slice(sebelum).filter((q) => q.a !== "simpan" && q.a !== "adj").length;
    const okR = Object.entries<any>(x.racks).filter(([c, r]) => c !== "__proto__" && r && Array.isArray(r.items)), vis = new Set(visibleAreas()), allow = new Set<string>(okR.map(([, r]) => r.area).filter((a) => vis.has(a)));
    Object.keys(D.racks).forEach((c) => { if (allow.has(D.racks[c].area)) delete D.racks[c]; });
    okR.forEach(([c, r]) => { if (allow.has(r.area)) { D.racks[c] = r; D.rackUpd[r.area] = Date.now(); } });
    /* hasil DC: digabung (id sama → yang `m` lebih baru menang); PIC hanya miliknya */
    const dcBaru = (Array.isArray(x.dc) ? x.dc : []).filter(validDc).filter((c: DcCheck) => role() !== "pic" || c.pic === me()!.id), dcAda = new Map(dcAll().map((c) => [c.id, c]));
    const dcMasuk = dcBaru.filter((c: DcCheck) => !dcAda.has(c.id) || (+c.m || 0) > (+dcAda.get(c.id)!.m || 0)).map((c: DcCheck) => ({ ...c, s: 0 }));
    if (dcMasuk.length) D.dc = [...(D.dc || []).filter((y) => !dcMasuk.some((c: DcCheck) => c.id === y.id)), ...dcMasuk];
    Object.assign(D.names, x.names || {}); emit(); save(true); [...allow].forEach(uploadArea); flush();
    if (x.conf && role() === "admin" && (await ask("Pulihkan juga pengaturan PIC, area, dan deadline dari cadangan?"))) await commit("Cadangan", (c) => { const r = c.rev; Object.assign(c, normalize(x.conf), { rev: r }); return "Pengaturan dipulihkan dari file cadangan"; });
    if (!x.conf && x.cfg && role() === "admin") await commit("Cadangan", (c) => (Object.keys(ADJL) as AdjKey[]).filter((k) => x.cfg[k] !== undefined && String(x.cfg[k]) !== String(c.adj[k])).map((k) => { const t = `${ADJL[k]}: ${c.adj[k]} → ${x.cfg[k]}`; c.adj[k] = String(x.cfg[k]); return t; }).join("; "));
    S.msg = "Cadangan dipulihkan."; S.msgKind = "ok"; emit();
    notify("ok", "Cadangan dipulihkan", { detail: `${okR.filter(([, r]) => allow.has(r.area)).length} rak · ${tambah} hasil SO ditambahkan${dcMasuk.length ? ` · ${dcMasuk.length} hasil DC` : ""}`, key: "restore" });
  };
  rd.readAsText(f);
}
/* ---- Backup Excel hasil SO + Reset SO (Admin) ---- */
const AKSI: Record<string, string> = { ok: "Selesai", batal: "Batal", simpan: "Simpan SO", adj: "Tanda upload WMS" };
/* Excel semua hasil SO yang sedang berlaku: sheet "Hasil SO" (satu baris per item) dan "Ringkasan" (satu baris per kejadian). false = gagal dibuat */
export async function dlSO(): Promise<boolean> {
  let X: any; try { X = await loadXlsx(); } catch { notify("er", "Backup Excel gagal", { detail: XLSX_MSG, key: "so-xlsx" }); return false; }
  const list = entries(), wkt = (e: Entry) => new Date(e.t).toLocaleString("id-ID"), tipe = (e: Entry) => (e.type === "item" ? "Item" : "Stock");
  const detail: unknown[][] = [], ring: unknown[][] = [];
  list.forEach((e) => {
    const rak = e.a === "simpan" ? `${e.ids?.length || 0} rak` : e.rack, pic = pname(e.pic) || e.name, aksi = AKSI[e.a] || e.a;
    const dif = e.rows.reduce((t, x) => t + (+x.act - +x.sys), 0);
    ring.push([wkt(e), rak, e.area, pic, aksi, e.a === "ok" ? tipe(e) : "", e.rows.length, e.a === "ok" ? Math.round(dif * 1e6) / 1e6 : ""]);
    if (!e.rows.length) detail.push([wkt(e), rak, e.area, pic, aksi, e.a === "ok" ? tipe(e) : "", "", "", "", "", "", ""]);
    e.rows.forEach((x) => detail.push([wkt(e), rak, e.area, pic, aksi, tipe(e), x.sku, x.name, +x.sys, +x.act, Math.round((+x.act - +x.sys) * 1e6) / 1e6, x.x ? "Ya" : ""]));
  });
  const wb = X.utils.book_new(), sh = (head: string[], rows: unknown[][], w: number[]) => { const ws = X.utils.aoa_to_sheet([head, ...rows]); ws["!cols"] = w.map((x) => ({ wch: x })); return ws; };
  X.utils.book_append_sheet(wb, sh(["Waktu", "Rak", "Area", "PIC", "Aksi", "Tipe", "Kode Item", "Nama Item", "Sistem", "Aktual", "Selisih", "Item baru"], detail, [20, 14, 8, 18, 10, 8, 16, 34, 10, 10, 10, 10]), "Hasil SO");
  X.utils.book_append_sheet(wb, sh(["Waktu", "Rak", "Area", "PIC", "Aksi", "Tipe", "Jumlah item", "Total selisih"], ring, [20, 14, 8, 18, 10, 8, 12, 14]), "Ringkasan");
  const jam = new Date().toTimeString().slice(0, 5).replace(":", "");
  await saveFile(`hasil_so_${today()}_${jam}.xlsx`, X.write(wb, { bookType: "xlsx", type: "array" })); return true;
}
/* Admin: unduh Excel + cadangan, lalu kosongkan hasil SO di semua perangkat. Data rak, pengguna, area, dan jadwal tidak diubah.
   Caranya: conf.resetAt (semua perangkat mengabaikan hasil yang lebih lama) + dokumen so_log/so_done di database dikosongkan. */
export async function resetSO() {
  if (role() !== "admin") { notify("er", "Tidak punya izin", { detail: "Hanya Admin yang bisa mereset SO.", key: "reset" }); return; }
  const n = entries().filter((e) => e.a === "ok").length;
  if (!(await ask(`Backup lalu reset SO?\n\n1. Excel dan file cadangan (${n} hasil SO) diunduh dulu.\n2. Semua hasil SO dikosongkan di semua perangkat: rak kembali "belum SO".\n\nData rak, pengguna, area, dan jadwal tidak dihapus. Hasil SO yang belum terkirim dari perangkat lain ikut hilang. Tidak bisa dibatalkan.`, { ok: "Lanjut", danger: true }))) return;
  const k = await ask("Ketik RESET untuk melanjutkan.", { input: "text", ok: "Backup & reset SO", danger: true });
  if (String(k ?? "").trim().toUpperCase() !== "RESET") { if (k !== null) notify("in", "Reset dibatalkan", { detail: "Kata konfirmasi tidak cocok.", key: "reset" }); return; }
  /* pastikan semua kiriman terbaru dari HP lain sudah diterima: masuk ke Excel dan ikut dikosongkan. Gagal (offline) = batal. */
  if (R.db?.catchUp) { try { await R.db.catchUp(); } catch { notify("wa", "Reset dibatalkan", { detail: "Tidak bisa mengambil data terbaru dari server. Periksa koneksi, lalu coba lagi.", key: "reset" }); return; } }
  if (!(await dlSO())) { notify("wa", "Reset dibatalkan", { detail: "Backup Excel gagal dibuat, jadi data tidak dihapus.", key: "reset" }); return; }
  if (bkReady() && !(await backupSheet(true))) { notify("wa", "Reset dibatalkan", { detail: "Backup ke Google Sheet gagal, jadi data tidak dihapus. Periksa Data > Backup ke Google Sheet.", key: "reset" }); return; }
  try { await backup(); } catch { /* Excel sudah ada */ }
  const log = R.log, legacy = R.legacy;
  if (!(await commit("Reset", (c) => { c.resetAt = Date.now(); return `Reset SO: ${n} hasil SO dikosongkan (sudah dibackup ke Excel)`; }))) return;
  D.log = []; emit(); save(true);
  let gagal = 0;
  if (R.db) {
    const jobs: [string, unknown][] = [
      ...Object.entries(log).filter(([, l]) => l.length).map(([id]): [string, unknown] => [`so_log/${id}`, { d: id.slice(0, 10), entries: [] }]),
      ...[...new Set(legacy.map((e) => e.id.split("|")[1]).filter(Boolean))].map((c): [string, unknown] => [`so_done/${c}`, {}]),
    ];
    for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map(([p, d]) => R.db.doc(p).set(d).catch(() => { gagal++; })));
  }
  S.msg = ""; emit();
  notify(gagal ? "wa" : "ok", "SO sudah di-reset", { detail: gagal ? `${gagal} dokumen di database belum terkosongkan, tetapi hasil lama tidak ditampilkan lagi.` : "Semua hasil SO kembali 0. Backup sudah diunduh.", key: "reset" });
}
export async function wipe() {
  const pend = D.log.filter((e) => !e.s).length;
  if (!(await ask(`Hapus data rak dan hasil SO di HP ini?${R.db ? `\nData yang sudah terkirim tetap ada dan akan dimuat ulang.${pend ? `\n${pend} hasil BELUM terkirim akan hilang.` : ""}` : "\nData tidak bisa dikembalikan tanpa file cadangan."}`, { ok: "Hapus", danger: true }))) return;
  D.racks = {}; D.rackUpd = {}; D.log = []; D.dev = rid(); S.msg = ""; emit(); save(true);
  if (R.db) location.reload(); else notify("ok", "Data di HP ini dihapus", { key: "wipe" });
}
export function resync() {
  if (!R.db) { info("Belum tersambung. Buka aplikasi dari link yang dibagikan."); return; }
  D.log.forEach((e) => (e.s = 0));
  const areas = [...new Set(Object.values(D.racks).map((r) => r.area))].filter((a) => visibleAreas().includes(a));
  if (!NET.online) { flush(); areas.forEach(uploadArea); notify("wa", "Sedang offline", { detail: "Data dikirim otomatis saat online.", key: "sync" }); return; }
  notify("load", "Mengirim data…", { key: "sync" });
  /* laporan berjalan di latar agar tombol lain tidak ikut terkunci bila jaringan lambat */
  void laporKirim(areas, Promise.all([flushWait(), ...areas.map(uploadArea)]));
}
async function laporKirim(areas: string[], kirim: Promise<unknown>) {
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([kirim.catch(() => {}), new Promise((r) => (t = setTimeout(r, 25000)))]); clearTimeout(t);
  const sisa = D.log.filter((e) => !e.s).length, rak = areas.filter(uploadPending);
  if (R.blocked) notify("er", "Pengiriman ditolak", { detail: "Akun ini harus pemilik atau Editor aplikasi.", key: "sync" });
  else if (sisa || rak.length) notify("wa", "Sebagian data belum terkirim", { detail: [sisa ? `${sisa} hasil SO` : "", rak.length ? `data rak area ${rak.join(", ")}` : ""].filter(Boolean).join(" dan ") + ". Dicoba lagi otomatis.", key: "sync" });
  else notify("ok", "Semua data terkirim", { key: "sync" });
}
