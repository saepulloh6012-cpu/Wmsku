/* Baris backup ke Google Sheet: hasil SO + adjustment (tanpa pengguna dan master item). Murni; tiap baris punya ID unik di kolom A
   supaya backup berulang tidak menggandakan (Apps Script melewati ID yang sudah ada). */
import { lines, uploadedIds } from "./adjDate.ts";
import { r6, ymd } from "../lib/util.ts";
import type { Entry } from "../lib/types.ts";

export interface Sheet { name: string; head: string[]; rows: unknown[][]; text: number[]; widths: number[] }
export type PicName = (id: string, fallback: string) => string;
const jam = (t: string) => new Date(t).toTimeString().slice(0, 8);

export function buildSheets(list: Entry[], pic: PicName): Sheet[] {
  const up = uploadedIds(), so: unknown[][] = [], adj: unknown[][] = [], log: unknown[][] = [];
  for (const e of list) {
    const tipe = e.type === "item" ? "Item" : "Stock", who = pic(e.pic, e.name);
    if (e.a === "ok" || e.a === "batal") {
      const aksi = e.a === "ok" ? "Selesai" : e.rs ? "Reset rak" : "Batal";
      if (!e.rows.length) so.push([`${e.id}#0`, ymd(e.t), jam(e.t), e.rack, e.area, who, aksi, e.a === "ok" ? tipe : "", "", "", "", "", "", ""]);
      e.rows.forEach((x, i) => so.push([`${e.id}#${i}`, ymd(e.t), jam(e.t), e.rack, e.area, who, aksi, tipe, String(x.sku), x.name, +x.sys, +x.act, r6(+x.act - +x.sys), x.x ? "Ya" : ""]));
    }
    if (e.a === "ok") for (const [i, l] of lines([[e.rack, e]]).entries()) adj.push([`${e.id}|${l.sku}|${l.tahap}|${i}`, ymd(e.t), l.rak, e.area, who, l.tahap === "1" ? "Tahap 1 (NOL)" : "Tahap 2 (Stock)", String(l.sku), l.name, l.sys, l.act, l.adj, up.has(e.id) ? "Sudah" : "Belum"]);
    if (e.a === "adj") log.push([e.id, `${ymd(e.t)} ${jam(e.t)}`, e.dt || "", e.un ? "Tanda dibatalkan" : "Ditandai sudah di-upload", e.ids?.length || 0, who]);
  }
  return [
    { name: "Hasil SO", head: ["ID", "Tanggal", "Jam", "Rak", "Area", "PIC", "Aksi", "Tipe", "Kode Item", "Nama Item", "Qty Sistem", "Qty Aktual", "Selisih", "Item Baru"], rows: so, text: [0, 3, 8], widths: [150, 90, 70, 90, 60, 120, 70, 60, 130, 260, 90, 90, 80, 80] },
    { name: "Adjustment", head: ["ID", "Tanggal SO", "Rak", "Area", "PIC", "Berkas", "Kode Item", "Nama Item", "Qty Sistem", "Qty Aktual", "Qty Adjustment", "Upload WMS (saat backup)"], rows: adj, text: [0, 2, 6], widths: [150, 90, 90, 60, 120, 110, 130, 260, 90, 90, 110, 150] },
    { name: "Log Upload WMS", head: ["ID", "Waktu", "Tanggal SO", "Aksi", "Jumlah rak", "Oleh"], rows: log, text: [0], widths: [150, 150, 90, 170, 90, 120] },
  ];
}
