/* archive.ts — 서버 용량 관리: 지난 기록 DB → Supabase 저장소(임시) → 주군 PC  (현황 34, 주군 2026-12-22 "보내")

   흐름과 약속
     1. 서버(이 함수)가 하루 한 번 지난 기록을 **표·날(UTC)별 압축 파일**(NDJSON + gzip)로 저장소 `lux-archive` 에 넣는다.
        넣은 파일을 **다시 받아 풀어서** 줄 수·내용이 DB 에서 읽은 것과 같을 때만, **그 줄들만**(열쇠로) DB 에서 지운다.
        PC 가 켜져 있든 꺼져 있든 매일 한다.
     2. PC 프로그램(tools/lux_archive_pull.py)이 켜지면 아직 안 받은 파일을 받아 PC 폴더에 저장하고,
        sha256·줄 수를 확인한 뒤에만 `ack` 를 보낸다. 그때 이 함수가 저장소에서 지운다. 파일마다 한 번만 받는다.
     3. 지난 봉(klines)은 학습용이라 **어느 단계에서도 버리지 않는다** — 확인이 안 되면 그대로 둔다.

   절대 지우지 않는 표(NEVER): 장부·열린 포지션(ledger 안), fauto, 전환 스위치, 신호 상태, 잠금, 현황판, 빈 구간 기록, 보관 목록.
   신호 계산에 필요한 최근 봉: 러너는 신호를 **Bybit 에서 매번 400개**(bybit.ts limit=400) 받아 계산하고 lux.klines 는 읽지 않는다.
   그래도 klines 는 봉 단위마다 **max(7일, 500봉)** 을 DB 에 남긴다(가장 긴 지표 EMA200 × 2 + 여유, 4h 면 약 83일).

   이 파일은 바깥(DB·저장소·압축·해시)을 **꽂아서** 쓴다. node 시험은 가짜를 꽂는다(test/archive.test.js). */

export const BUCKET = 'lux-archive';
export const DAY = 86400;
export const TFSEC: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };
export const KEEP_BARS = 500, KEEP_MIN_DAYS = 7;

/* 보관하는 표. unit: 날짜 칸의 단위 — s(초)·ms(밀리초)·ts(timestamptz). keepDays: DB 에 남기는 날 수 */
export type Spec = { t: string; key: string[]; day: string; unit: 's' | 'ms' | 'ts'; keepDays: number; grp?: string[] };
export const PLAN: Spec[] = [
  { t: 'klines',      key: ['cat', 'tf', 't'], day: 't',     unit: 's',  keepDays: KEEP_MIN_DAYS, grp: ['cat', 'tf'] },
  { t: 'sig_log',     key: ['id'],             day: 'bar_t', unit: 's',  keepDays: 14 },  /* r15~mae 가 뒤에 채워지므로 넉넉히 */
  { t: 'decision',    key: ['id'],             day: 'at',    unit: 'ms', keepDays: 14 },
  { t: 'exit_log',    key: ['id'],             day: 'at',    unit: 'ms', keepDays: 14 },
  { t: 'run_log',     key: ['id'],             day: 'at',    unit: 'ts', keepDays: 3 },   /* 예전 cleanup 과 같은 3일 */
  { t: 'ledger_snap', key: ['id'],             day: 'at',    unit: 'ts', keepDays: 7 },   /* 예전 cleanup 과 같은 7일 */
];
export const NEVER = ['ledger', 'fauto', 'srv_mode', 'srv_mode_log', 'sig_state', 'run_lock', 'work_status', 'kline_gap', 'backfill_state', 'archive_file'];

/** 이 표·무리(klines 는 cat|tf)에서 지워도 되는 가장 늦은 날의 **끝**(초). 이 시각 이전에 끝나는 날만 보관한다 */
export function cutoff(s: Spec, grp: string, nowSec: number): number {
  let keep = s.keepDays * DAY;
  if (s.t === 'klines') { const tf = grp.split('|')[1]; keep = Math.max(KEEP_MIN_DAYS * DAY, KEEP_BARS * (TFSEC[tf] || DAY)) }
  return Math.floor((nowSec - keep) / DAY) * DAY;
}
export const ymd = (daySec: number) => new Date(daySec * 1000).toISOString().slice(0, 10);
export const pathOf = (s: Spec, grp: string, daySec: number, n = 0) =>
  `${s.t}/${grp ? grp.replace('|', '_') + '/' : ''}${ymd(daySec)}${n ? '.' + n : ''}.ndjson.gz`;
const keyOf = (s: Spec, r: any) => s.key.map(k => String(r[k])).join('|');

export type Cand = { grp: string; day: number };
export interface Db {
  groups(s: Spec): Promise<string[]>;                                  /* klines 의 cat|tf 목록, 나머지는 [''] */
  candidates(s: Spec, grp: string, beforeSec: number, limit: number): Promise<number[]>;  /* 보관할 날(시작 초), 오래된 것부터 */
  rows(s: Spec, grp: string, day: number): Promise<any[]>;             /* 그날 줄 전부, 열쇠 순 */
  del(s: Spec, grp: string, day: number, keys: any[][]): Promise<number>;  /* 그날 안에서 그 열쇠만 */
  fileAdd(f: FileRec): Promise<void>;
  pending(limit: number): Promise<FileRec[]>;
  file(path: string): Promise<FileRec | null>;
  markPulled(path: string): Promise<void>;
}
export interface Store {
  put(path: string, bytes: Uint8Array): Promise<'ok' | 'exists'>;
  get(path: string): Promise<Uint8Array | null>;
  sign(path: string, sec: number): Promise<string>;
  del(path: string): Promise<void>;
}
export type FileRec = { path: string; tbl: string; grp: string; day: string; rows: number; bytes: number; sha256: string };
export type Deps = { db: Db; store: Store; gzip(b: Uint8Array): Promise<Uint8Array>; gunzip(b: Uint8Array): Promise<Uint8Array>; sha256(b: Uint8Array): Promise<string>; now(): number };

const TE = new TextEncoder(), TD = new TextDecoder();
export const toNd = (rows: any[]) => rows.map(r => JSON.stringify(r)).join('\n') + '\n';
export const fromNd = (txt: string) => txt.split('\n').filter(l => l.length);

/** 한 표·한 무리·한 날을 보관한다. 실패하면 던진다 — DB 는 그대로 남는다 */
export async function archiveOne(s: Spec, grp: string, day: number, d: Deps) {
  if (NEVER.includes(s.t)) throw new Error('지우면 안 되는 표: ' + s.t);
  const rows = await d.db.rows(s, grp, day);
  if (!rows.length) return { path: null, rows: 0, deleted: 0 };
  const lines = rows.map(r => JSON.stringify(r));
  const want = new Map(rows.map((r, i) => [keyOf(s, r), lines[i]]));
  /* 같은 이름이 이미 있으면(지난번에 넣고 지우기 전에 끊긴 경우) 그 파일이 지금 줄을 모두 담고 있으면 그대로 쓰고, 아니면 .1 .2 로 새 이름 */
  let path = '', bytes: Uint8Array | null = null;
  for (let n = 0; n < 10 && !path; n++) {
    const p = pathOf(s, grp, day, n), old = await d.store.get(p);
    if (old) { if (await covers(old, want, s, d)) { path = p; bytes = old } continue }
    const gz = await d.gzip(TE.encode(lines.join('\n') + '\n'));
    if ((await d.store.put(p, gz)) === 'exists') continue;
    const back = await d.store.get(p);                                   /* 다시 받아 확인 */
    if (!back || !(await covers(back, want, s, d))) throw new Error('다시 읽은 파일이 DB 와 다릅니다: ' + p);
    path = p; bytes = back;
  }
  if (!path || !bytes) throw new Error('파일 이름을 정하지 못했습니다');
  const txt = TD.decode(await d.gunzip(bytes)), n = fromNd(txt).length;
  await d.db.fileAdd({ path, tbl: s.t, grp, day: ymd(day), rows: n, bytes: bytes.length, sha256: await d.sha256(bytes) });
  const deleted = await d.db.del(s, grp, day, rows.map(r => s.key.map(k => r[k])));
  return { path, rows: rows.length, deleted };
}
/** 파일(gzip)에 want 의 줄이 모두, 글자 그대로 들어 있는가 */
async function covers(gz: Uint8Array, want: Map<string, string>, s: Spec, d: Deps): Promise<boolean> {
  let L: string[];
  try { L = fromNd(TD.decode(await d.gunzip(gz))) } catch { return false }
  const have = new Map<string, string>();
  for (const l of L) { try { have.set(keyOf(s, JSON.parse(l)), l) } catch { return false } }
  for (const [k, v] of want) if (have.get(k) !== v) return false;
  return true;
}

/** 하루 한 번(크론): 표마다 오래된 날부터. 시간(budgetMs)·파일 수(maxFiles)를 넘으면 다음 번에 잇는다 */
export async function runArchive(d: Deps, budgetMs = 40000, maxFiles = 30) {
  const t0 = d.now(), nowSec = Math.floor(t0 / 1000), out: any[] = [], errs: string[] = [];
  outer: for (const s of PLAN) {
    let groups: string[];
    try { groups = await d.db.groups(s) } catch (e: any) { errs.push(s.t + ': ' + (e && e.message || e)); continue }
    for (const g of groups) {
      let days: number[];
      try { days = await d.db.candidates(s, g, cutoff(s, g, nowSec), maxFiles) } catch (e: any) { errs.push(s.t + ': ' + (e && e.message || e)); continue }
      for (const day of days) {
        if (d.now() - t0 > budgetMs || out.length >= maxFiles) break outer;
        try { const r = await archiveOne(s, g, day, d); if (r.path) out.push(r) }
        catch (e: any) { errs.push(`${s.t} ${g} ${ymd(day)}: ` + (e && e.message || e)); break }  /* 이 무리는 멈추고(차례 지킴) 다음 표로 */
      }
    }
  }
  return { ok: errs.length === 0, files: out.length, rows: out.reduce((a, r) => a + r.rows, 0), deleted: out.reduce((a, r) => a + r.deleted, 0), list: out, errs };
}

/* ── PC 쪽이 부르는 세 가지 ── */
export async function listPending(d: Deps, limit = 100) { return { ok: true, files: await d.db.pending(limit) } }
export async function signUrl(d: Deps, path: string) {
  const f = await d.db.file(String(path || ''));
  if (!f) return { ok: false, err: 'unknown' };
  return { ok: true, url: await d.store.sign(f.path, 600), rows: f.rows, sha256: f.sha256, bytes: f.bytes };
}
/** PC 가 받아 확인했다고 알림 → 목록과 맞으면 저장소에서 지우고 받은 시각을 적는다 */
export async function ack(d: Deps, path: string, rows: number, sha256: string) {
  const f = await d.db.file(String(path || ''));
  if (!f) return { ok: false, err: 'unknown' };
  if (f.rows !== Number(rows) || f.sha256 !== String(sha256)) return { ok: false, err: 'mismatch' };
  await d.store.del(f.path);
  await d.db.markPulled(f.path);
  return { ok: true };
}
