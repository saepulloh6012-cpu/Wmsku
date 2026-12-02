/* Import master item (kode + nama) dari Excel/CSV/tempel. Murni (tanpa DOM/jaringan) supaya mudah dites.
   Header dikenali dari nama kolom (Kode Item / Nama Item / code / name, dll). Tanpa header, dua kolom pertama dipakai. */
export interface MasterParse { items: [string, string][]; noCode: number; noName: number; dupe: number; header: boolean }
const CODE = /^(kode( ?item| ?barang| ?artikel)?|code|item ?code|article|artikel|sku|material)$/i;
const NAME = /^(nama( ?item| ?barang| ?artikel)?|name|item ?name|deskripsi|description|desc|keterangan)$/i;
/* angka Excel jadi teks tanpa notasi ilmiah/.0; kode lain apa adanya */
const cell = (v: unknown): string => (typeof v === "number" && isFinite(v) ? (Number.isInteger(v) ? v.toFixed(0) : String(v)) : String(v ?? "")).trim();
export function parseMasterRows(rows: unknown[][]): MasterParse {
  const out: MasterParse = { items: [], noCode: 0, noName: 0, dupe: 0, header: false };
  const hi = rows.findIndex((r) => r.some((c) => CODE.test(cell(c))) && r.some((c) => NAME.test(cell(c))));
  let ci = 0, ni = 1, from = 0;
  if (hi >= 0) { const h = rows[hi].map(cell); ci = h.findIndex((x) => CODE.test(x)); ni = h.findIndex((x) => NAME.test(x)); from = hi + 1; out.header = true; }
  const seen = new Map<string, number>();
  rows.slice(from).forEach((r) => {
    if (!r.some((c) => cell(c) !== "")) return;
    const c = cell(r[ci]).slice(0, 60), n = cell(r[ni]).slice(0, 200);
    if (!c) { out.noCode++; return; }
    if (!n) { out.noName++; return; }
    if (seen.has(c)) { out.dupe++; out.items[seen.get(c)!] = [c, n]; return; } /* kode kembar di file: baris terakhir dipakai */
    seen.set(c, out.items.length); out.items.push([c, n]);
  });
  return out;
}
/* bandingkan dengan master yang sudah ada: yang dikirim hanya item baru atau yang namanya berubah */
export function diffMaster(next: [string, string][], cur: [string, string][]) {
  const old = new Map(cur), baru: [string, string][] = [], ubah: [string, string][] = []; let sama = 0;
  next.forEach(([c, n]) => { if (!old.has(c)) baru.push([c, n]); else if (old.get(c) !== n) ubah.push([c, n]); else sama++; });
  return { baru, ubah, sama };
}
export const TEMPLATE_HEAD = ["Kode Item", "Nama Item"];
export const TEMPLATE_ROWS: string[][] = [["1001", "Pipa PVC 3 inch"], ["1002", "Lem Pipa"], ["2001", "Kran Air"]];
/* CSV template (BOM supaya Excel membaca UTF-8); kode tetap teks */
export const templateCsv = () => "\uFEFF" + [TEMPLATE_HEAD, ...TEMPLATE_ROWS].map((r) => r.join(",")).join("\r\n") + "\r\n";
