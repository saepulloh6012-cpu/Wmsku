/* Penulis berkas .xlsx adjustment, mengikuti template upload WMS (adjust_item_*.xlsx):
   satu sheet "Area Rak", teks di sharedStrings, Tanggal berformat dd/mm/yyyy, Kode Item berformat angka bulat, rata tengah
   pada kolom yang di template juga rata tengah. Tanpa pustaka luar, jadi tetap bisa diunduh saat CDN tidak termuat. */
import type { Cell } from "../domain/adjust.ts";

const SHEET = "Area Rak";
/* indeks gaya per kolom A..H (lihat STYLES): 1 teks tengah, 2 angka bulat tengah, 3 tanggal tengah, 0 tanpa gaya */
const COL_STYLE = [3, 1, 1, 1, 2, 0, 0, 1];
const WIDTH = [12, 8, 10, 12, 18, 22, 8, 14];

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
const TYPES = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TYPE}sharedStrings+xml"/></Types>`;
const ROOT_RELS = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
const WORKBOOK = `${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets><sheet name="${SHEET}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
const BOOK_RELS = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
const xf = (fmt: number, extra = "") => `<xf numFmtId="${fmt}" fontId="0" fillId="0" borderId="0" xfId="0"${extra} applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`;
const STYLES = `${XML}<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\/mm\\/yyyy;@"/></numFmts><fonts count="1"><font><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(0)}${xf(1, ' applyNumberFormat="1"')}${xf(164, ' applyNumberFormat="1"')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/* karakter yang tidak sah di XML dibuang agar berkas tidak rusak */
export const bersih = (s: string) => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g, "");
const esc = (s: string) => bersih(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function sheetParts(head: string[], rows: Cell[][]) {
  const text: string[] = [], seen = new Map<string, number>(); let uses = 0;
  const shared = (s: string) => { uses++; let i = seen.get(s); if (i === undefined) { i = text.push(s) - 1; seen.set(s, i); } return i; };
  const cell = (v: Cell, c: number, r: number, style: number) => {
    const at = `r="${String.fromCharCode(65 + c)}${r}"${style ? ` s="${style}"` : ""}`;
    return typeof v === "number" && Number.isFinite(v) ? `<c ${at}><v>${v}</v></c>` : `<c ${at} t="s"><v>${shared(String(v))}</v></c>`;
  };
  const row = (v: Cell[], r: number, style: (c: number) => number) => `<row r="${r}">${v.map((x, c) => cell(x, c, r, style(c))).join("")}</row>`;
  const body = [row(head, 1, () => 1), ...rows.map((v, i) => row(v, i + 2, (c) => COL_STYLE[c]))].join("");
  const last = String.fromCharCode(64 + head.length) + (rows.length + 1);
  const cols = WIDTH.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w + 0.83203125}" customWidth="1"/>`).join("");
  const sheet = `${XML}<worksheet xmlns="${NS}" xmlns:r="${REL}"><dimension ref="A1:${last}"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="14.5"/><cols>${cols}</cols><sheetData>${body}</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
  const sst = `${XML}<sst xmlns="${NS}" count="${uses}" uniqueCount="${text.length}">${text.map((s) => `<si><t${s !== s.trim() ? ' xml:space="preserve"' : ""}>${esc(s)}</t></si>`).join("")}</sst>`;
  return { sheet, sst };
}

/* ---- ZIP tanpa kompresi (metode "stored"), cukup untuk .xlsx ---- */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/* angka little-endian: [nilai, jumlah byte] */
const le = (...f: [number, number][]) => { const out: number[] = []; f.forEach(([v, n]) => { for (let i = 0; i < n; i++) out.push((v >>> (8 * i)) & 255); }); return new Uint8Array(out); };
const join = (list: Uint8Array[]) => { const out = new Uint8Array(list.reduce((n, a) => n + a.length, 0)); let at = 0; list.forEach((a) => { out.set(a, at); at += a.length; }); return out; };
function zip(files: [string, string][]) {
  const enc = new TextEncoder(), local: Uint8Array[] = [], central: Uint8Array[] = []; let offset = 0;
  files.forEach(([path, content]) => {
    const name = enc.encode(path), data = enc.encode(content);
    /* versi 20, tanpa flag, stored, waktu 00:00 tanggal 1980-01-01, CRC, ukuran, panjang nama, tanpa extra */
    const meta: [number, number][] = [[20, 2], [0, 2], [0, 2], [0, 2], [33, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    const head = le([0x04034b50, 4], ...meta);
    local.push(head, name, data);
    central.push(le([0x02014b50, 4], [20, 2], ...meta, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), name);
    offset += head.length + name.length + data.length;
  });
  const dir = join(central);
  return join([...local, dir, le([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [dir.length, 4], [offset, 4], [0, 2])]);
}

export function adjXlsx(head: string[], rows: Cell[][]): ArrayBuffer {
  const { sheet, sst } = sheetParts(head, rows);
  return zip([["[Content_Types].xml", TYPES], ["_rels/.rels", ROOT_RELS], ["xl/workbook.xml", WORKBOOK], ["xl/_rels/workbook.xml.rels", BOOK_RELS], ["xl/styles.xml", STYLES], ["xl/sharedStrings.xml", sst], ["xl/worksheets/sheet1.xml", sheet]]).buffer as ArrayBuffer;
}

/* Pemeriksaan bundar: baca ulang berkas yang baru dibuat dan cocokkan SETIAP sel dengan baris sumbernya (struktur ZIP, CRC, sheet, sharedStrings).
   Mengembalikan daftar masalah; kosong = berkas utuh dan isinya persis sama. Dipakai sebelum berkas diberikan ke pengguna. */
const unesc = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
export function verifyXlsx(buf: ArrayBuffer, head: string[], rows: Cell[][]): string[] {
  const b = new Uint8Array(buf), dv = new DataView(buf), dec = new TextDecoder(), files = new Map<string, string>();
  const e = b.length - 22;
  if (e < 0 || dv.getUint32(e, true) !== 0x06054b50) return ["berkas bukan ZIP yang sah"];
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) return ["direktori ZIP rusak"];
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), size = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + nl));
    if (at + 30 > b.length || dv.getUint32(at, true) !== 0x04034b50) return [`bagian ${name}: header lokal rusak`];
    const start = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true), data = b.subarray(start, start + size);
    if (method !== 0 || size !== usize || start + size > b.length) return [`bagian ${name}: ukuran tidak sesuai`];
    if (crc32(data) !== crc) return [`bagian ${name}: CRC tidak cocok (data rusak)`];
    files.set(name, dec.decode(data)); p += 46 + nl + el + cl;
  }
  for (const f of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/styles.xml", "xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"]) if (!files.has(f)) return [`bagian ${f} tidak ada`];
  const sst = [...files.get("xl/sharedStrings.xml")!.matchAll(/<si><t[^>]*>([\s\S]*?)<\/t><\/si>/g)].map((m) => unesc(m[1]));
  const xr = [...files.get("xl/worksheets/sheet1.xml")!.matchAll(/<row r="(\d+)">([\s\S]*?)<\/row>/g)], all = [head, ...rows], out: string[] = [];
  if (xr.length !== all.length) return [`jumlah baris di berkas ${xr.length}, seharusnya ${all.length}`];
  xr.forEach((m, i) => {
    const cells = [...m[2].matchAll(/<c r="([A-Z]+)(\d+)"(?: s="\d+")?( t="s")?><v>([^<]*)<\/v><\/c>/g)], want = all[i];
    if (+m[1] !== i + 1 || cells.length !== want.length) { out.push(`baris ${i + 1}: jumlah kolom ${cells.length}, seharusnya ${want.length}`); return; }
    cells.forEach((c, k) => {
      const v = want[k], isText = !!c[3], got = isText ? sst[+c[4]] : Number(c[4]);
      const same = typeof v === "number" && Number.isFinite(v) ? !isText && got === v : isText && got === bersih(String(v));
      if (c[1] !== String.fromCharCode(65 + k) || +c[2] !== i + 1 || !same) out.push(`baris ${i + 1}, kolom ${head[k] ?? k + 1}: isi berkas tidak sama dengan sumber`);
    });
  });
  return out.slice(0, 20);
}
