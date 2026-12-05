/* Login dan alur hitung rak */
import type { Entry, Item } from "../lib/types.ts";
import { clone, fdt, hashPin, r6, rid, nat } from "../lib/util.ts";
import { allRacks, canWork, curDone, cycle, dq, belumSimpan, freshAdmin, hasDif, me, mine, owner, person, pname, progress, savedBy, staleAreas } from "../domain/derive.ts";
import { ROLE } from "../domain/config.ts";
import { NET } from "../lib/net.ts";
import { D, R, S, emit, repaint, save, type Sheet } from "./state.ts";
import { ask, clearNotes, dismissKey, info, notify } from "./ui.ts";
import { flush, notifyCheck, writeAccount } from "./sync.ts";
import { M } from "./master.ts";

function enter(id: string) {
  D.who = id; S.tab = ""; S.area = ""; S.batch = ""; S.seen = null; save(); emit();
  const p = me(); clearNotes(); if (p) notify("ok", `Masuk sebagai ${p.name}`, { detail: ROLE[p.role], key: "auth" });
  notifyCheck(); writeAccount();
}
export async function doLogin(id: string) {
  const p = person(id); if (!p) return;
  if (p.pin && !R.owner) { const v = await ask(`Masukkan PIN ${p.name}`, { input: "password", ok: "Masuk" }); if (v === null) return; if ((await hashPin(v)) !== p.pin) { notify("er", "PIN salah", { detail: "Coba masukkan PIN lagi.", key: "auth" }); return; } }
  enter(id);
}
/* Login lewat formulir (pilih pengguna + PIN). Mengembalikan pesan kesalahan, atau "" bila berhasil. Aturan PIN sama dengan doLogin. */
export async function loginWith(id: string, pin: string): Promise<string> {
  const p = person(id); if (!p) return "Pilih pengguna dulu.";
  if (p.pin && !R.owner) { if (!pin.trim()) return "Masukkan PIN."; if ((await hashPin(pin.trim())) !== p.pin) return "PIN salah. Coba lagi."; }
  enter(id); return "";
}
/* Poka-yoke: keluar akun saat masih ada rak belum disimpan harus disengaja (simpan dulu, atau keluar tanpa menyimpan) */
export async function logout() {
  const b = belumSimpan();
  if (b.n) {
    if (await ask(`Ada ${b.n} rak selesai yang belum disimpan${b.lama ? ` (${b.lama} dari hari sebelumnya)` : ""}.\nTanpa Simpan SO, file adjustment belum dibuat.`, { ok: "Simpan SO dulu" })) { await saveDay(); return; }
    if (!(await ask("Tetap keluar tanpa menyimpan?\nHasil rak tidak hilang; Simpan SO bisa dilakukan setelah masuk lagi.", { ok: "Keluar", danger: true }))) return;
  }
  keluar();
}
function keluar() { D.who = ""; S.tab = ""; S.seen = null; save(); emit(); clearNotes(); notify("in", "Kamu sudah keluar", { key: "auth" }); }
/* pesan tentang isian panel (barang, formulir) tidak relevan lagi setelah panelnya diganti atau ditutup */
const bersihkan = () => dismissKey("item", "form");
export function closeSheet() { S.sheet = null; S.auto = false; bersihkan(); repaint(); }

type RackSheet = Extract<Sheet, { kind: "rack" }>;
let seq = 0;
export function openRack(c: string) {
  if (!canWork(c)) { notify("er", "Rak ini bukan area tugasmu", { key: "rack" }); return; }
  const r = allRacks()[c], d = curDone()[c]?.e;
  if (!d && staleAreas().has(r.area)) { void mintaImport([r.area]); return; }
  const items: Item[] = clone(r.items), val: Record<number, number> = {};
  if (d) {
    d.rows.filter((x) => x.x).forEach((x) => { if (!items.some((i) => i.s === x.sku)) items.push({ s: x.sku, n: x.name, q: 0, x: 1 }); });
    const used = new Set<number>(); items.forEach((i, n) => { const k = d.rows.findIndex((x, j) => x.sku === i.s && !used.has(j)); if (k >= 0) { used.add(k); val[n] = d.rows[k].act; } });
  }
  /* hasil lama dengan barang lain: barang WMS yang fisiknya 0 ditampilkan ringkas lagi */
  const swapped = items.some((i) => i.x), gone: Record<number, boolean> = {};
  if (swapped) items.forEach((i, n) => { if (!i.x && val[n] === 0) gone[n] = true; });
  bersihkan(); S.sheet = { kind: "rack", n: ++seq, c, items, val, type: d ? d.type! : "stock", was: !!d, gone, base: d && !swapped ? d.type! : "stock" }; repaint();
}
const sheet = () => (S.sheet?.kind === "rack" ? (S.sheet as RackSheet) : null);
export function setVal(n: number, v: string | number) { const sh = sheet(); if (!sh) return; sh.val[n] = v; repaint(); }
export function step(n: number, d: number) { const sh = sheet()!, v = String(sh.val[n] ?? ""), b = v === "" ? +sh.items[n].q || 0 : +v; setVal(n, Math.max(0, r6(b + d))); }
export const same = (n: number) => setVal(n, +sheet()!.items[n].q || 0);
export function setType(t: "stock" | "item") { const sh = sheet()!; sh.type = sh.base = t; repaint(); }
/* Ada barang lain di rak: barang WMS yang belum disentuh dianggap tidak ada (fisik 0) dan diringkas. Yang sudah diisi atau dikembalikan tidak diubah.
   Mengembalikan jumlah barang berstok yang baru saja diringkas. */
function swapIn(sh: RackSheet) {
  let n0 = 0;
  sh.items.forEach((i, n) => { if (!i.x && sh.gone[n] === undefined && String(sh.val[n] ?? "") === "") { sh.gone[n] = true; sh.val[n] = 0; if ((+i.q || 0) > 0) n0++; } });
  sh.type = "item"; return n0;
}
export function restoreItem(n: number) {
  const sh = sheet(); if (!sh) return; sh.gone[n] = false; delete sh.val[n]; repaint();
  notify("in", "Barang dikembalikan", { detail: `${sh.items[n].n} · isi jumlah yang ada di rak.`, key: "item" });
}
/* hapus barang lain yang salah pilih; bila tidak ada lagi, barang WMS dan cara koreksi kembali seperti semula */
export function removeItem(n: number) {
  const sh = sheet(); if (!sh || !sh.items[n]?.x) return;
  const shift = <T,>(o: Record<number, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => +k !== n).map(([k, v]) => [+k > n ? +k - 1 : +k, v])) as Record<number, T>;
  const name = sh.items[n].n; sh.items.splice(n, 1); sh.val = shift(sh.val); sh.gone = shift(sh.gone);
  const balik = !sh.items.some((i) => i.x) && Object.values(sh.gone).some(Boolean);
  if (!sh.items.some((i) => i.x)) { Object.entries(sh.gone).forEach(([k, g]) => { if (g) delete sh.val[+k]; }); sh.gone = {}; sh.type = sh.base; }
  repaint();
  notify("in", "Barang dihapus", { detail: balik ? `${name} · barang sistem ditampilkan lagi.` : name, key: "item" });
}
/* SO sudah disimpan, data WMS belum diperbarui: arahkan ke halaman import */
export async function mintaImport(areas: string[]) {
  if (!(await ask(`SO sudah disimpan atau di-reset, jadi data WMS area ${areas.join(", ")} harus di-import lagi (tarikan terbaru) sebelum lanjut.\nHanya rak yang belum SO yang diperbarui.`, { ok: "Import data" }))) return;
  S.sheet = null; S.auto = false; S.tab = "data"; S.msg = ""; repaint();
}
/* Simpan SO hari ini: hasil yang belum disimpan jadi satu kelompok file adjustment, lalu sisa rak menunggu import baru */
export async function saveDay() {
  if (me()?.role === "admin") return saveAdmin();
  const awal = progress(); if (!awal.fresh.length) { notify("in", "Belum ada hasil baru", { detail: "Selesaikan minimal satu rak dulu.", key: "simpan" }); return; }
  const tanya = `Simpan SO hari ini?\n${awal.fresh.length} rak jadi satu kelompok file adjustment${awal.lama ? ` (termasuk ${awal.lama} rak dari hari sebelumnya)` : ""}.${awal.sisa ? `\nSisa ${awal.sisa} rak baru bisa dikerjakan setelah import data WMS terbaru.` : ""}`;
  if (!(await ask(tanya, { ok: "Simpan" }))) return;
  const p = progress(), saya = me(); if (!p.fresh.length || saya?.role !== "pic") return;
  const upd: Record<string, number> = {};
  mine().forEach(([c, r]) => { if (D.racks[c]) upd[r.area] = D.rackUpd[r.area] || 1; }); /* minimal 1: pengiriman pertama memberi versi 1, bukan data baru */
  const m = addLog({ a: "simpan", rack: "", area: "", rows: [], ids: p.fresh.map((e) => e.id), upd });
  S.per = 0; S.batch = m.id; S.sheet = null; S.auto = false; S.tab = "adj"; repaint();
  notify("ok", "SO hari ini tersimpan", { detail: `${p.fresh.length} rak · unduh file Tahap 1 lalu Tahap 2`, key: "simpan" });
}
export function addLog(e: Partial<Entry> & Pick<Entry, "a" | "rack" | "area" | "rows">) {
  if (e.a !== "simpan" && e.a !== "adj") S.batch = ""; /* ada hasil baru: pilihan kelompok di halaman Hasil kembali otomatis */
  const p = me()!; const full = Object.assign({ id: D.dev + "-" + rid(), t: new Date().toISOString(), pic: p.id, name: p.name, s: 0 }, e) as Entry;
  D.log.push(full); emit(); save(true); flush(); return full;
}
export async function finishRack(auto: boolean) {
  const sh = sheet(); if (!sh) return; const c = sh.c;
  if (!canWork(c)) { await info("Pembagian area sudah berubah. Rak ini bukan tugasmu lagi, jadi hasilnya tidak disimpan."); closeSheet(); return; }
  if (!curDone()[c] && staleAreas().has(allRacks()[c].area)) { await mintaImport([allRacks()[c].area]); return; }
  if (auto) { sh.items.forEach((i, n) => (sh.val[n] = +i.q || 0)); emit(); }
  const rows = sh.items.map((i, n) => { const v = String(sh.val[n] ?? ""); return { sku: i.s, name: i.n, sys: +i.q || 0, act: v === "" ? null : +v, x: i.x ? 1 : 0 }; });
  /* angka bulat, kecuali barang yang stok sistemnya memang desimal (mis. 12,5 meter hasil import) */
  const bad = rows.findIndex((x) => x.act !== null && !(Number.isFinite(x.act) && x.act >= 0 && (Number.isInteger(x.act) || !Number.isInteger(x.sys)))); if (bad >= 0) { notify("er", "Jumlah belum benar", { detail: "Jumlah harus angka bulat, 0 atau lebih.", key: "rack" }); document.getElementById("a" + bad)?.focus(); return; }
  if (rows.some((x) => x.act === null) && !(await ask("Ada barang yang kotaknya belum diisi. Dianggap jumlahnya 0?"))) return;
  if (S.sheet !== sh) return;
  const out = sh.items.filter((i, n) => sh.gone[n] && (+i.q || 0) > 0);
  if (out.length && !(await ask(`${out.length} barang WMS tidak ada di rak dan akan dikeluarkan:\n${out.slice(0, 8).map((i) => `• ${i.n}: −${+i.q}`).join("\n")}${out.length > 8 ? `\n… dan ${out.length - 8} lainnya` : ""}\n\nSimpan?`, { ok: "Simpan" }))) return;
  if (S.sheet !== sh) return;
  const lama = curDone()[c]?.e, simpanan = lama && savedBy(lama.id);
  /* Admin membantu: jangan diam-diam menimpa hasil orang lain (mis. PIC baru saja menyelesaikan rak ini di perangkatnya) */
  if (lama && me()!.role === "admin" && lama.pic !== me()!.id && !(await ask(`Rak ${c} sudah di-SO oleh ${pname(lama.pic) || lama.name} (${fdt(lama.t)}).\nHasilmu akan menggantikan hasil itu. KPI tetap atas nama PIC area ${allRacks()[c].area}.`, { ok: "Ganti hasil" }))) return;
  if (S.sheet !== sh) return;
  if (simpanan && !(await ask(`Rak ini sudah masuk SO yang disimpan ${fdt(simpanan.t)}.\nSimpan ulang hanya bila file simpanan itu belum di-upload ke WMS.`, { ok: "Simpan ulang" }))) return;
  if (S.sheet !== sh) return;
  const done = rows.map((x) => ({ ...x, act: x.act ?? 0 }));
  if (done.some((x) => x.x) && sh.type === "stock") { sh.type = "item"; emit(); await info("Ada barang yang berbeda dengan sistem, jadi otomatis memakai Hitung ulang dari nol (Item)."); }
  const e = addLog({ a: "ok", rack: c, area: allRacks()[c].area, type: sh.type, rows: done, cycle: cycle().start });
  const hasil = hasDif(e) ? `Selisih ${dq(e)} Btg · koreksi ${e.type === "item" ? "Item" : "Stock"}` : "Semua sesuai sistem";
  const milik = me()!.role === "admin" ? ` · KPI ${owner(e.area)?.name ? "atas nama " + owner(e.area)!.name : "area " + e.area + " (belum ada PIC)"}` : "";
  notify("ok", `Rak ${c} tersimpan`, { detail: (R.db && !NET.online ? `${hasil} · dikirim saat online` : hasil) + milik, key: "rack" }); if (S.auto) nextRack(); else closeSheet();
}
export function nextRack() {
  const adm = me()?.role === "admin", done = curDone(), stale = staleAreas(), p = mine(adm ? S.area : undefined).filter(([c]) => !done[c]), siap = p.filter(([, r]) => !stale.has(r.area));
  if (!p.length) { closeSheet(); notify("ok", "Semua rak selesai", { detail: adm ? "Tekan Simpan SO hari ini untuk membuat file adjustment atas namamu." : "Ketuk Simpan SO hari ini, lalu unduh filenya.", key: "rack-all" }); return; }
  if (!siap.length) { closeSheet(); void mintaImport([...new Set(p.map(([, r]) => r.area))].sort(nat)); return; }
  openRack(siap[0][0]);
}
export function startSO() { S.auto = true; nextRack(); }
/* Item yang dikenal aplikasi: master Supabase (diutamakan) + nama dari import (D.names) + semua item di data rak lokal. Kode (article) inilah yang masuk ke file adjustment. */
export function knownItems(skip: Set<string>): [string, string][] {
  const m = new Map<string, string>();
  M.items.forEach(([c, n]) => m.set(c, n));
  Object.entries(D.names).forEach(([c, n]) => { if (c && n && !m.has(c)) m.set(c, n); });
  Object.values(D.racks).forEach((r) => (r.items || []).forEach((i) => { if (i.s && !m.has(i.s)) m.set(i.s, i.n || i.s); }));
  return [...m.entries()].filter(([c]) => !skip.has(c)).sort((a, b) => nat(a[1], b[1])); /* urutan sama dengan localeCompare numerik, jauh lebih cepat untuk ribuan item */
}
export async function addItem() {
  const sh = sheet(); if (!sh) return;
  const list = knownItems(new Set(sh.items.map((i) => i.s)));
  let s = "", typed = false;
  if (list.length) {
    const r = await ask("Pilih barang yang ada di rak ini, tapi tidak sesuai sistem.", { pick: list, ok: "Ketik manual" });
    if (r === null || S.sheet !== sh) return;
    if (typeof r === "string") s = r; else typed = true;
  } else typed = true;
  if (typed) {
    s = ((await ask("Ketik Kode Item barang yang ada di rak", { input: "text", ok: "Tambah" })) || "").trim(); if (!s || S.sheet !== sh) return;
    if (!/^\d+$/.test(s) && !(await ask("Kode item bukan angka semua. Tetap dipakai?"))) return;
  }
  if (sh.items.some((i) => i.s === s)) { notify("wa", "Item sudah ada di daftar", { detail: `Kode item ${s}`, key: "item" }); return; }
  const name = list.find(([c]) => c === s)?.[1] || D.names[s] || "(item di luar sistem)";
  sh.items.push({ s, n: name, q: 0, x: 1 }); const keluar = swapIn(sh); emit();
  notify("ok", "Barang ditambahkan", { detail: keluar ? `${name} · ${keluar} barang sistem ditandai tidak ada di rak.` : `${name} · isi jumlah yang ada di rak.`, key: "item" });
}
export async function undoRack() {
  const sh = sheet()!; const lama = curDone()[sh.c]?.e, orang = lama && me()!.role === "admin" && lama.pic !== me()!.id ? `\nHasil ini dicatat oleh ${pname(lama.pic) || lama.name}.` : "";
  if (!(await ask("Batalkan hasil SO rak ini?" + orang + "\nPembatalan tetap tercatat di riwayat.", { ok: "Batalkan SO", danger: true }))) return;
  if (!canWork(sh.c)) return closeSheet(); addLog({ a: "batal", rack: sh.c, area: allRacks()[sh.c].area, rows: [], from: cycle().start }); closeSheet();
  notify("in", `SO rak ${sh.c} dibatalkan`, { detail: "Pembatalan tercatat di riwayat.", key: "rack" });
}

/* Admin menyimpan SO rak yang ia kerjakan sendiri: jadi satu kelompok file adjustment atas nama Admin (terpisah dari PIC) */
async function saveAdmin() {
  const fresh = freshAdmin(); if (!fresh.length) { notify("in", "Belum ada hasil baru", { detail: "Selesaikan minimal satu rak dulu.", key: "simpan" }); return; }
  if (!(await ask(`Simpan SO atas nama ${me()!.name}?\n${fresh.length} rak jadi satu kelompok file adjustment atas nama ${me()!.name}.\nData WMS area terkait harus di-import ulang setelahnya.`, { ok: "Simpan" }))) return;
  const now = freshAdmin(); if (!now.length) return;
  const upd: Record<string, number> = {};
  now.forEach((e) => { const a = allRacks()[e.rack]?.area || e.area; if (a) upd[a] = D.rackUpd[a] || 1; });
  const m = addLog({ a: "simpan", rack: "", area: "", rows: [], ids: now.map((e) => e.id), upd });
  S.hpic = ""; S.per = 0; S.batch = m.id; S.sheet = null; S.auto = false; S.tab = "adj"; repaint();
  notify("ok", "SO tersimpan atas nama " + me()!.name, { detail: `${now.length} rak · unduh file Tahap 1 lalu Tahap 2`, key: "simpan" });
}
