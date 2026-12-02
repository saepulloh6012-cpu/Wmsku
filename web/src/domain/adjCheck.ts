/* Pemeriksaan kontrak berkas adjustment sebelum diberikan ke pengguna (murni, tanpa DOM). Satu pelanggaran = berkas TIDAK dibuat,
   karena berkas ini langsung mengubah stok di WMS. Format kolom adalah kontrak dengan WMS (lihat domain/adjust.ts). */
import type { Cell } from "./adjust.ts";
export const nilaiOk = (v: Cell) => (typeof v === "number" ? Number.isFinite(v) : String(v).trim() !== "");
/* kembalikan daftar masalah (kosong = aman). `bad` = qty tak valid yang ditemukan saat membangun baris. */
export function checkAdj(rows: Cell[][], bad: string[] = [], nCol = 8): string[] {
  const out = [...bad];
  rows.forEach((r, i) => {
    const at = `baris ${i + 2}${r[3] ? ` (${r[3]}${r[4] !== undefined ? " · " + r[4] : ""})` : ""}`;
    if (r.length !== nCol) { out.push(`${at}: jumlah kolom ${r.length}, seharusnya ${nCol}`); return; }
    if (!(typeof r[0] === "number" && Number.isInteger(r[0]) && r[0] > 40000 && r[0] < 80000)) out.push(`${at}: tanggal tidak valid`);
    if (!nilaiOk(r[1])) out.push(`${at}: Site kosong`);
    if (!nilaiOk(r[2])) out.push(`${at}: Location kosong`);
    if (!nilaiOk(r[3])) out.push(`${at}: Rak kosong`);
    if (!nilaiOk(r[4])) out.push(`${at}: Kode Item kosong`);
    if (!nilaiOk(r[5])) out.push(`${at}: Keterangan kosong`);
    if (!(typeof r[6] === "number" && Number.isFinite(r[6]) && r[6] !== 0)) out.push(`${at}: Qty harus angka dan tidak 0`);
    if (!nilaiOk(r[7])) out.push(`${at}: Kode Kategori kosong`);
  });
  return out;
}
