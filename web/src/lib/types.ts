export type Role = "admin" | "supervisor" | "pic";
export type Freq = "harian" | "mingguan" | "bulanan" | "sekali";
export type CorrType = "stock" | "item";
export type Status = "ns" | "ip" | "ok" | "od" | "none" | "soon";

export interface Person { id: string; name: string; role: Role; active: boolean; pin: string; uid: string; dc?: boolean }
export interface Move { t: number; from: string; to: string }
export interface Area { code: string; master: number; pic: string; active: boolean; moves: Move[] }
export interface RackCfg { area: string; off: boolean; add: boolean }
export interface Sched {
  id: string; name: string; freq: Freq; weekStart: number; weekday: number; time: string; monthDay: number;
  startDate: string; dueDate: string; target: { mode: "persen" | "rak"; val: number }; who: string[];
  warn: number; active: boolean; since: number;
}
export type AdjKey = "site" | "loc" | "ketN" | "ketA" | "ketS" | "kat";
export interface Conf {
  rev: number; people: Person[]; areas: Area[]; racks: Record<string, RackCfg>; sched: Sched[];
  primary: string; strict: boolean; adj: Record<AdjKey, string>;
  /* waktu (ms) "Reset SO": hasil SO yang lebih lama dianggap sudah dikosongkan di semua perangkat. Tidak ada = tidak pernah direset. */
  resetAt?: number;
  /* target KPI persen (Admin di Pengaturan > Target): >= target hijau, >= warn kuning, selain itu merah. Tidak ada = 98 / 95. */
  kpi?: { target: number; warn: number };
}
export interface Item { s: string; n: string; q: number; x?: number; ag?: number | null; sg?: string; bs?: number; bm?: number }
export interface Rack { area: string; status: string; items: Item[] }
export interface Row { sku: string; name: string; sys: number; act: number; x: number }
export interface Entry {
  id: string; t: string; a: "ok" | "batal" | "simpan" | "adj"; rack: string; area: string; pic: string; name: string;
  type?: CorrType; rows: Row[]; s?: number; from?: number; cycle?: number;
  /* a = "simpan" (tombol Simpan SO hari ini): ids = hasil rak yang ikut disimpan; upd = versi data rak per area saat disimpan */
  ids?: string[]; upd?: Record<string, number>;
  /* a = "adj" (Admin menandai hasil per tanggal sudah di-upload ke WMS): ids = id hasil rak; dt = tanggal SO (YYYY-MM-DD); un = 1 membatalkan tanda */
  dt?: string; un?: 1;
  /* a = "batal" dengan rs = 1: Reset Rak (Admin) supaya rak di-SO ulang. ids = id hasil lama yang dipertahankan di simpanannya (tetap bisa diunduh). */
  rs?: 1;
}
/* DC (Daily Check): satu item dihitung di semua lokasinya, dibandingkan dengan stok WMS (QAD) hasil import. Data sendiri, terpisah dari SO rak (tidak masuk KPI).
   lines: per lokasi, sys = stok WMS di lokasi itu saat DC (acuan adjustment), act = hasil hitung. w = versi data WMS saat DC. m = waktu ubah terakhir (menang yang terbaru).
   up = waktu ditandai sudah di-upload ke WMS; del = dibatalkan; sup = id DC ulang yang menggantikan (item sama, bulan sama); s = sudah terkirim ke data bersama. */
export interface DcLine { rack: string; sys: number; act: number }
export interface DcCheck { id: string; t: string; pic: string; name: string; sku: string; item: string; qad?: number; lines: DcLine[]; w: number; m: number; up?: number; del?: 1; sup?: string; s?: number }
/* Rekonsiliasi SPM (WMS vs QAD): satu dokumen per tanggal. rows: s = No SPM, w = Qty muat WMS (null = tidak ada di WMS), q = Qty Shipped QAD (null = tidak ada di QAD), d = tanggal, c = pelanggan, p = Qty SPM.
   m = waktu ubah terakhir (impor ulang tanggal yang sama menggantikan; yang terbaru menang). s = sudah terkirim ke data bersama. */
export interface ReconRow { s: string; w: number | null; q: number | null; d: string; c?: string; p?: number }
export interface ReconDay { id: string; date: string; rows: ReconRow[]; by: string; t: string; m: number; s?: number }
export interface Hist { t: string; by: string; sec: string; text: string }
export interface LocalData {
  dev: string; installed: number; racks: Record<string, Rack>; rackUpd: Record<string, number>;
  names: Record<string, string>; log: Entry[]; conf: Conf; hist: Hist[]; who: string; dc?: DcCheck[]; recon?: ReconDay[];
  /* tanda "sudah diunduh" berkas adjustment (bukan Admin), per perangkat: kunci = tahap + isi kelompok, nilai = waktu unduh */
  dlm?: Record<string, number>;
}
export interface Period { start: number; end: number; due: number; begins: number }
export type DoneMap = Record<string, { e: Entry; first: number }>;
export interface Eval {
  pid: string; n: number; T: number; A: number; left: number; other: number; bantu: number; st: Status; late: boolean;
  due: number; per: Period; last: string; diff: number;
}
export interface Alert { k: string; lvl: "" | "er"; text: string }
