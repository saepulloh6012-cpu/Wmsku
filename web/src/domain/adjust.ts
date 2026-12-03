/* Dua berkas adjustment untuk logika 2 tahap. Format kolom adalah kontrak dengan WMS: jangan diubah.
   Qty SELALU penambah/pengurang stok WMS (delta): file NOL = minus stok sistem; file Stock = aktual − sistem, atau + qty aktual untuk item baru. */
import { conf, scope } from "./derive.ts";
import { r6 } from "../lib/util.ts";

export const HEAD = ["Tanggal","Site","Location","Rak","Kode Item","Keterangan","Qty","Kode Kategori"];
export const NM = { n0: "adjust_item_1_NOL", st: "adjust_stock" } as const;
export type AdjFile = keyof typeof NM;
/* Kode rak di berkas = kode rak apa adanya (A1-03-A). WMS memakai tanda hubung; dulu dihapus (A1-03A) dan baris ditolak WMS ("0 baris"). */
export const adjRak = (c: string) => c;
export type Cell = string | number;
/* LOGIKA 2 TAHAP (lihat docs/ADJUSTMENT_LOGIC.md). Hanya 2 berkas WMS:
   Tahap 1  : adjust_item_1_NOL = item WMS yang SALAH (ada di sistem, tidak ada fisiknya) dikeluarkan seluruh qty-nya (Qty = −stok sistem).
   Tahap 2  : adjust_stock      = satu berkas penyesuaian stok (− / +) berdasarkan fisik:
                - item benar, qty beda        → (aktual − sistem), Keterangan ketS
                - item aktual tidak ada di WMS → + qty aktual,     Keterangan ketA
   Item yang sudah sesuai (item dan qty sama) tidak masuk berkas mana pun. Tahap 1 dilewati bila tidak ada item WMS yang salah. */
export interface AdjRow { sku: string; sys: number; act: number; x?: unknown }
export interface AdjEntry { type: "stock" | "item"; rows: AdjRow[] }
/* Teks sel: tab/baris baru jadi spasi (merusak hasil Salin dan sel Excel). */
export const clean = (v: unknown) => String(v ?? "").replace(/[\t\r\n\u2028\u2029]+/g, " ").trim();
/* Kode Item jadi angka HANYA bila angkanya persis sama (tanpa nol di depan, ≤15 digit). Selain itu tetap teks, supaya "001234" tidak menjadi 1234
   dan kode panjang tidak dibulatkan (itu akan meng-adjust item yang salah di WMS). */
export const kodeItem = (s: string): Cell => { const t = clean(s); return /^(0|[1-9]\d{0,14})$/.test(t) ? +t : t; };
export function buildFrom(list: [string, AdjEntry][], C: ReturnType<typeof conf>["adj"], t = new Date()) {
  const ser = Math.floor(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5) + 25569;
  const row = (c: string, s: string, ket: string, q: number): Cell[] => [ser, +C.site || clean(C.site), clean(C.loc), clean(adjRak(c)), kodeItem(s), clean(ket), q, +C.kat || clean(C.kat)];
  const st: Cell[][] = [], n0: Cell[][] = [], bad: string[] = []; let cs = 0, ci = 0;
  /* qty harus angka terhingga; selisih dibulatkan (galat pecahan biner) dan selisih 0 tidak ditulis */
  const ok = (c: string, x: AdjRow) => { if (Number.isFinite(x.sys) && Number.isFinite(x.act)) return true; bad.push(`${adjRak(c)} · ${clean(x.sku)}: qty sistem/aktual bukan angka`); return false; };
  const delta = (c: string, x: AdjRow, ket: string) => { const d = r6(x.act - x.sys); if (d !== 0) st.push(row(c, x.sku, ket, d)); };
  list.forEach(([c, d]) => {
    if (d.type === "stock") { cs++; d.rows.forEach((x) => { if (ok(c, x)) delta(c, x, C.ketS); }); }
    else {
      ci++;
      d.rows.forEach((x) => {
        if (!ok(c, x)) return;
        if (x.x) { if (x.act > 0) st.push(row(c, x.sku, C.ketA, x.act)); } /* Tahap 2: item aktual yang tidak ada di WMS → + qty aktual */
        else if (x.sys > 0 && x.act === 0) n0.push(row(c, x.sku, C.ketN, -x.sys)); /* Tahap 1: item WMS salah → keluarkan seluruh qty (minus stok sistem) */
        else delta(c, x, C.ketS); /* Tahap 2: item benar, qty beda → sesuaikan selisih */
      });
    }
  });
  return { st, n0, cs, ci, bad };
}
/* hanya rak pada cakupan yang dipilih di halaman Hasil (semua, belum disimpan, atau satu simpanan) */
export const build = () => buildFrom(scope().sel.map(([c, d]) => [c, d] as [string, AdjEntry]), conf().adj);
