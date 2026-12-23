/* runner.ts — 러너 한 판의 **차례**만. 계획서 docs/plan-server.md 5장.

   여기에는 Bybit·Postgres를 직접 부르는 코드가 **하나도 없다.** 둘 다 작은 어댑터(`deps.market`·`deps.db`)로만 만진다.
   그래야 작업방(Bybit·Supabase 막힘)에서도 차례를 시험할 수 있다 — `test/runner.test.js`가 가짜를 꽂는다.

   한 판 (5장)
     1. 헤더 비밀값 확인 — Vault `lux_runner_gate` 와 다르면 **401**
     2. 잠금 `lux.take_lock('runner',70,…)` — 못 잡으면 바로 끝(200, {ok:true,skip:'lock'})
     3. 장부를 한 번 읽고 5초 간격으로 약 50초(10판):
        시세 → 봉(10초 캐시, 확정 봉은 `lux.klines`) → `ver` 바뀌었으면 다시 읽기 → `step()`
        → **진짜 바뀐 것이 있으면** 그 자리에서 쓰기(`where ver = 읽은 ver`)
        → 판단·청산·`sig_state`는 **장부 쓰기가 성공했을 때만**
        → `lastTick`만 바뀐 판은 그때 쓰지 않고, **끝날 때 한 번은 꼭 쓴다**
     4. 신호로그 — 1분에 한 번(= 러너 한 번에 한 번), 프리셋마다 최근 3봉, `(bar_t,tf,preset)` 중복 무시,
        지난 줄의 사후 수익(r15/r60/r240·mfe/mae) 채우기
     5. `lux.run_log` 한 줄, 잠금 풀기, **짧은 응답**

   꼭 지키는 것
   - 장부 고르기(v19, 주군 결정 2026-12-23): `lux.srv_mode` 를 호출 처음과 판마다 읽는다.
     못 읽음·꺼짐 → `id=2`(섀도)만. 켜짐 + 5분(GRACE_MS) 지남 → `id=1`(진짜)만(v24: 현물 봇도 돈다), id=2 는 돌리지 않음.
     켜짐 + 5분 안 → 아무 장부도 판정하지 않고 신호로그만. 응답 `led` 에 고른 장부(1|2|0).
   - 시간대는 **Asia/Manila**여야 한다. 아니면 **아무것도 쓰지 않고** 끝낸다(1단계 확인 결과 1번).
   - 엔진·`step.ts`·`lux_load.ts`를 고치지 않는다. 불러 쓰기만 한다.

   v20 (계획서 E:\md\lux\20261223_서버장부_고침.md §0·§4·§5·§6)
   - 판마다: `tickHead`(ver·ua·스위치·대기 명령 수, 쿼리 한 번) → 필요하면 `takeCmds(5)` → `applyCmds`(명령 먼저)
     → `step()` → 장부가 바뀌었으면 `writeLedgerTx`(장부·판단·청산·sig_state·명령 결과·semi_used·fauto·pulse 한 트랜잭션),
     안 바뀌었는데 끝낼 명령이 있으면 `finishCmds`.
   - writeLedgerTx 가 null(ver 어긋남)이거나 던지면 S·ver·stRows(+fauto)를 **DB 에서 다시 읽고** pend 를 버린다.
     던졌으면 그 판을 끝내고 다음 판에서 tickHead 부터 다시 한다(커밋 여부를 모르니 DB 가 정답).
   - 호출 처음에 `expireCmds(300)`. 신호로그를 넣거나 고쳤으면 `bumpSv()`.
   - 할 일이 없으면(열린 포지션 없음·현물 봇 없음·fauto 꺼짐·명령 없음, 그리고 지난번과 같은 ver·ua) 장부를 읽지 않는다.
   - shadow_init·fauto_sync HTTP 길은 닫았다(SQL lux_adm_shadow·lux_adm_fauto 로). CORS 에서 x-lux-gate 를 뺐다. */

import { ready, step, type StepOut } from './_shared/step.ts';
import { applyCmds, visSig, type CmdRow, type CmdDone, type CmdOut } from './_shared/cmd.ts';
import { Blocked, TFSEC, confirmed, type Market } from './bybit.ts';
import { arcPlan } from './_shared/arc.ts';

/** 섀도 장부 id. 스위치(lux.srv_mode)가 꺼져 있거나 못 읽으면 이것만 쓴다. */
export const LEDGER_ID = 2;
/** 진짜 장부 id (v19). 스위치가 켜지고 GRACE_MS 가 지난 뒤에만 쓴다 — 그때는 선물만 돌린다(현물 봇은 아직 브라우저). */
export const REAL_ID = 1;
/** 스위치를 켠 뒤 id=1 을 쓰기 전 기다리는 시간. 브라우저 확인 간격 2분 + 여유(전환계획 2단계 3). */
export const GRACE_MS = 300000;
export const LOCK = 'runner';
export const LOCK_SEC = 70;
export const GATE_HEADER = 'x-lux-gate';
export const BLOCK_NAME = 'bybit403';          /* 403 쉬기 기억. `lux.run_lock` 을 그대로 쓴다(새 표 없음) */
export const TICKS = 10, TICK_MS = 5000, BUDGET_MS = 50000;
/** Asia/Manila = UTC+8 → getTimezoneOffset() === -480. 여름시간이 없어 늘 같다. */
export const TZ_OFFSET = -480;

/** 명령 대기를 이보다 오래 한 것은 expired (§4, 초) */
export const CMD_EXPIRE_SEC = 300;
/** 한 판에 받는 명령 수 (§4) */
export const CMD_TAKE = 5;

export type LedgerRow = { s: any; ver: number; eng?: string | null };
export type SrvMode = { on: boolean; at: number; seq: number };
export type Head = { ver: number | null; ua: string | null; mode: SrvMode | null; nCmd: number };
export type TxIn = {
  id: number; s: any; fromVer: number; eng: string; vis: string;
  dec: any[]; ex: any[]; st: any[]; cmds: CmdDone[]; semi: { member_id: number; key: string }[]; fauto: any[];
};
export type { CmdRow, CmdDone };

export interface Db {
  gate(): Promise<string | null>;                                   /* Vault 비밀값 (cron 전용) */
  takeLock(name: string, sec: number, holder: string): Promise<boolean>;
  freeLock(name: string): Promise<void>;
  readLedger(id: number): Promise<LedgerRow | null>;
  readFauto(): Promise<any[]>;
  readSigState(): Promise<any[]>;
  insertKlines(cat: string, tf: string, bars: any[]): Promise<number>;
  insertSigLog(rows: any[]): Promise<number>;
  sigLogPending(limit: number): Promise<any[]>;
  updateSigLog(id: number, post: any): Promise<void>;
  insertRunLog(row: any): Promise<void>;
  blockedUntil(name: string): Promise<number>;                      /* ms. 0 이면 안 쉬는 중 */
  setBlock(name: string, sec: number): Promise<void>;
  /* ---- v20 ---- */
  /** 쿼리 한 번: 그 장부의 ver·updated_at, srv_mode(on·at ms·seq, 없으면 null), 대기 명령 수 */
  tickHead(id: number): Promise<Head>;
  /** st='wait' 만 id 순. 읽기만 한다(상태를 바꾸지 않는다) */
  takeCmds(limit: number): Promise<CmdRow[]>;
  /** 한 트랜잭션. null = ver 어긋남(아무것도 안 씀). 던지면 커밋 여부를 모른다 */
  writeLedgerTx(w: TxIn): Promise<{ ver: number; sv: number } | null>;
  /** 장부가 안 바뀐 명령 결과·fauto. ver ≠ fromVer 면 null */
  finishCmds(w: { id: number; fromVer: number; cmds: CmdDone[]; fauto: any[] }): Promise<number | null>;
  expireCmds(maxWaitSec: number): Promise<number>;
  bumpSv(): Promise<number>;
  /** (계약 추가) 이미 lux.semi_used 에 있는 것을 'member_id|key' 로. 없으면 트랜잭션의 유일 제약만 믿는다 */
  semiSeen?(rows: { member_id: number; key: string }[]): Promise<string[]>;
  /* ---- 2단계 서버 이력(v23, lux_20) — 없으면 하지 않는다 ---- */
  /** 다음 이력 묶음 번호. 표가 없으면 null */
  arcNext?(id: number): Promise<number | null>;
  /** 한 트랜잭션: ver 확인 → 장부 바꾸기 → lux.ledger_hist 넣기. null = ver 어긋남(아무것도 안 씀) */
  arcWrite?(w: { id: number; fromVer: number; s: any; eng: string; arc: number; rows: { part: string; item_id: number; item: any }[] }): Promise<{ ver: number } | null>;
}

/* 2단계 서버 이력 스위치. LUX_ARC: 'off'(기본) 또는 장부 번호 목록 '1'·'2'·'1,2'.
   v26: id=1(진짜 장부)도 받는다. id=1 은 스위치가 켜져 러너가 id=1 을 고른 판에서만 옮긴다.
   화면은 lux_hist_get 으로 이력 표 줄을 받아 되붙이고(lux_srv.js arcUndoAll), [끄기] 합치기는 lux_merge_get 의 hist 로 되붙인 뒤 합친다(lux_30) */
export const arcIds = (v: string) => new Set<number>(String(v ?? 'off').trim() === 'off' ? [] :
  String(v ?? '').split(',').map(x => Number(x.trim())).filter(x => x === 1 || x === 2));
const ARC_ENV = String((globalThis as any).Deno?.env?.get('LUX_ARC') ?? 'off');
export const ARC = {
  ids: arcIds(ARC_ENV),
  everyMs: 3600_000, keepMs: 48 * 3600_000, minLed: 200,
  last: new Map<number, number>(), done: 0, skip: 0, conflict: 0, err: 0, dead: false,
};

export type Deps = {
  db: Db;
  market: Market;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** 시험에서 시간대를 흉내 낼 때만 넘긴다. 기본은 진짜 기계 시간대. */
  tzOffset?: () => number;
  ticks?: number;
  tickMs?: number;
  budgetMs?: number;
  ledgerId?: number;
  log?: (m: string) => void;
};

/** led: 이 호출에서 고른 장부 — 1(진짜)·2(섀도)·0(전환 대기, 아무 장부도 판정 안 함). run_log 칸은 늘리지 않고 응답으로만 알린다(v19). */
export type RunOut = { ok: boolean; n?: number; w?: number; led?: number; skip?: string; err?: string };

/** 스위치 값으로 장부 고르기 (전환계획 2단계 1~5). 순수 함수.
    - null(못 읽음)·꺼짐 → 2 (id=1 은 절대 안 씀)
    - 켜짐 + 바꾼 때로부터 GRACE_MS 지남 → 1
    - 켜짐 + 아직 → 0 (아무 장부도 판정 안 함. 아직 모르는 브라우저가 판정 중일 수 있는 빈 시간 — 겹침은 없다). wait 는 남은 ms */
export function pickLedger(m: { on: boolean; at: number } | null | undefined, now: number): { id: number; wait: number } {
  if (!m || typeof m !== 'object' || m.on !== true) return { id: LEDGER_ID, wait: 0 };
  const at = Number(m.at);
  if (!isFinite(at)) return { id: LEDGER_ID, wait: 0 };
  const left = at + GRACE_MS - now;
  return left <= 0 ? { id: REAL_ID, wait: 0 } : { id: 0, wait: left };
}

const num = (v: any) => (typeof v === 'number' && isFinite(v)) ? v : null;

/** DB 의 `member_id` 는 **글자**인데 장부의 회원 번호는 **숫자**다(`lux_engine.js` `get()` 은 `===` 로 찾는다).
    읽어 올 때 숫자로 되돌리고, 적을 때는 다시 글자로 적는다. */
export const toId = (v: any) => (typeof v === 'string' && /^-?\d+$/.test(v)) ? Number(v) : v;
/* 브라우저 lux_fauto {who,p,…} 와 표 이름 {member_id,preset,…} 둘 다 받는다. 회원 번호·프리셋이 없으면 버린다(v17) */
export const fautoRow = (o: any): any => {
  if (!o || typeof o !== 'object') return null;
  const id = String(o.member_id != null ? o.member_id : o.who);
  const p = o.preset != null ? o.preset : o.p;
  if (!/^\d+$/.test(id) || typeof p !== 'string' || !p.trim()) return null;
  return { member_id: id, preset: p, mg: o.mg, lev: o.lev, tp: o.tp, sl: o.sl, on: !!o.on };
};

const fixMem = (rows: any[]) => (Array.isArray(rows) ? rows : []).map((r: any) =>
  (r && typeof r === 'object') ? Object.assign({}, r, {
    member_id: r.member_id !== undefined ? toId(r.member_id) : r.member_id,
    who: r.who !== undefined ? toId(r.who) : r.who,
  }) : r);

/* ===================== 신호로그 (계획서 7장 3단계 → 4단계, 주군 지시) ===================== */

/** 프리셋 한 개의 최근 확정 3봉 신호. `build()` 안의 식을 그대로 쓴다(엔진을 고치지 않는다). */
export function sigRows(E: any, bars: Record<string, any[]>, presets: string[], nowSec: number): any[] {
  const out: any[] = [];
  const seen = new Set<string>();
  for (const pre of presets) {
    const Sig = E.LuxSig;
    if (!Sig.known(pre)) continue;
    const cfg = Sig.preset(pre);
    const arr = bars && bars[cfg.tf];
    if (!Array.isArray(arr) || arr.length < 210) continue;          /* stkOf 가 202봉을 본다 */
    const b = Sig.build(arr, cfg), span = TFSEC[cfg.tf] || 0;
    const idx: number[] = [];
    for (let i = arr.length - 2; i >= 1 && idx.length < 3; i--) {
      if (span && arr[i].time + span > nowSec) continue;            /* 아직 안 끝난 봉은 넣지 않는다 */
      idx.push(i);
    }
    for (const i of idx) {
      const side = b.sideAt(i);
      if (!side) continue;                                         /* 신호가 난 봉만 적는다 */
      const K = b.K, Ln = b.Ln;
      const mg = (cfg.sm === 'cross' || cfg.sm === 'xany' || cfg.sm === 'xturn') ? 999
        : cfg.sm === 'both' ? Math.abs(K[i] - K[i - 1])
          : (side > 0 ? Ln[i] - Ln[i - 1] : Ln[i - 1] - Ln[i]);
      const arb = cfg.arb ? b.arbBlock(i, side) : null;
      /* 배열 필터는 "지금"의 배열(stkOf = n-2 봉)로 센다. 그래서 **가장 새 확정 봉에만** 적는다. */
      const gate = (i === arr.length - 2) ? Sig.gate(side, b, cfg) : null;
      /* 화면(bot.html sgCalc)과 같은 판정(v18): 배열 필터 먼저, 심판은 decide()가 enter 가 아닐 때만 막음 */
      const go = Sig.decide(side, arb, cfg) === 'enter' && !gate;
      const key = [arr[i].time, cfg.tf, pre].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        bar_t: arr[i].time, tf: cfg.tf, preset: pre, side,
        px: arr[i].close, mg: num(mg), blk: go ? null : (gate || (arb ? '심판 ' + arb : '막힘')), ok: go,
      });
    }
  }
  return out;
}

/** 지난 줄의 사후 수익. 신호 봉이 **닫힌 때**부터 15·60·240분 뒤 종가로 센다. */
export function postOf(row: any, arr: any[]): any | null {
  if (!row || !Array.isArray(arr) || !arr.length) return null;
  const span = TFSEC[row.tf] || 0;
  if (!span) return null;
  const i = arr.findIndex(d => d && d.time === Number(row.bar_t));
  if (i < 0) return null;
  const px = Number(row.px), s = Number(row.side) > 0 ? 1 : -1;
  if (!(px > 0)) return null;
  const pct = (v: number) => Math.round(s * (v - px) / px * 1e6) / 1e4;     /* % 소수 넷째 자리 */
  const closeAt = (min: number) => {
    const T = Number(row.bar_t) + span + min * 60;
    let last: any = null;
    for (let k = i + 1; k < arr.length; k++) { if (arr[k].time + span <= T) last = arr[k]; else break }
    return last;
  };
  const o: any = {};
  for (const [k, min] of [['r15', 15], ['r60', 60], ['r240', 240]] as [string, number][]) {
    const d = closeAt(min);
    o[k] = d ? pct(d.close) : null;
  }
  let mfe: number | null = null, mae: number | null = null;
  const T = Number(row.bar_t) + span + 240 * 60;
  for (let k = i + 1; k < arr.length && arr[k].time + span <= T; k++) {
    const up = pct(s > 0 ? arr[k].high : arr[k].low), dn = pct(s > 0 ? arr[k].low : arr[k].high);
    mfe = mfe == null ? up : Math.max(mfe, up);
    mae = mae == null ? dn : Math.min(mae, dn);
  }
  o.mfe = mfe; o.mae = mae;
  return o;
}

/* ===================== 헤더 비밀값 ===================== */
/** 글자마다 모두 견준 뒤에 답한다(빨리 끝내지 않는다 — 앞자리를 하나씩 맞혀 보는 길을 막는다). */
export function sameGate(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length);
  return diff === 0;
}

/* ===================== 한 번 돌기 ===================== */

/** "할 일 없음" 기억 — 장부 id → 그때 본 ver·ua. 같은 일꾼 안에서만 산다(db_pg 의 장부 기억 LC 와 같은 뜻).
    같은 ver·ua 이고 fauto 가 다 꺼져 있고 명령이 없으면 장부를 읽지 않는다(§14 전송량, R-6). */
const IDLE = new Map<number, { ver: number; ua: string | null }>();
export function resetIdle(): void { IDLE.clear() }

/** 장부 스스로 할 일이 없는가: 열린 포지션 없음 + (현물을 돌리는 장부면) 켜진 현물 봇 없음 */
export function idleLedger(S: any, spot: boolean): boolean {
  const ex = S && S.ex;
  if (!ex) return true;
  if ((Array.isArray(ex.pos) ? ex.pos : []).some((p: any) => p && p.st === 'open')) return false;
  if (spot && ex.cfg && ex.cfg.botOn && (Array.isArray(ex.bots) ? ex.bots : []).some((b: any) => b && b.st === 'on')) return false;
  return true;
}

const memOf = (o: any) => (o && (o.member_id != null ? o.member_id : o.who));
const msgOf = (e: any) => String(e && e.message || e);

export async function runOnce(d: Deps): Promise<RunOut> {
  const db = d.db, mk = d.market, t0 = d.now();
  const nTicks = d.ticks == null ? TICKS : d.ticks;
  const tickMs = d.tickMs == null ? TICK_MS : d.tickMs;
  const budget = d.budgetMs == null ? BUDGET_MS : d.budgetMs;
  // Deno Edge Runtime은 TZ env를 getTimezoneOffset()에 반영하지 않아 항상 0 반환
  // Intl.DateTimeFormat으로 Manila 오프셋을 직접 계산 (TZ env 무관)
  const tzo = d.tzOffset ? d.tzOffset() : (() => {
    try {
      const now = new Date();
      const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: 'numeric', minute: 'numeric', hour12: false });
      const parts = fmt.formatToParts(now);
      const mH = Number(parts.find(p => p.type === 'hour')?.value ?? 0);
      const mM = Number(parts.find(p => p.type === 'minute')?.value ?? 0);
      let diff = (mH * 60 + mM) - (now.getUTCHours() * 60 + now.getUTCMinutes());
      if (diff > 720) diff -= 1440;
      if (diff < -720) diff += 1440;
      return -diff; // Asia/Manila = UTC+8 → -480
    } catch { return new Date().getTimezoneOffset(); }
  })();

  /* 시간대가 Asia/Manila 가 아니면 장부에 하루 어긋난 날짜가 들어간다 → 아무것도 쓰지 않는다 */
  if (tzo !== TZ_OFFSET) {
    const err = `시간대가 Asia/Manila(UTC+8)가 아닙니다(offset ${tzo}). 아무것도 쓰지 않았습니다.`;
    try { await db.insertRunLog({ ms: d.now() - t0, ticks: 0, bybit_calls: 0, bybit_err: 0, bot_fills: 0, fut_acts: 0, wrote: 0, err }) } catch (_e) { /* 기록조차 안 되면 그냥 끝낸다 */ }
    return { ok: false, err: 'tz' };
  }

  const holder = 'runner-' + t0;
  if (!await db.takeLock(LOCK, LOCK_SEC, holder)) return { ok: true, skip: 'lock' };

  /* d.ledgerId 가 주어지면(시험) 그것을 쓰고 스위치는 보지 않는다 */
  const fixed = d.ledgerId != null;
  let ledgerId = fixed ? (d.ledgerId as number) : LEDGER_ID;

  let ticks = 0, wrote = 0, fills = 0, acts = 0, conflicts = 0;
  const errs: string[] = [];
  let blockedNote = '';
  let skipOut: RunOut | null = null;

  try {
    const E = await ready();

    /* --- 명령 시간 지남(§4): 5분 넘게 기다린 명령은 expired --- */
    try {
      const k = await db.expireCmds(CMD_EXPIRE_SEC);
      if (k) errs.push(`명령 ${k}개 시간 지남`);
    } catch (e: any) { errs.push('명령 정리: ' + msgOf(e)) }

    /* --- 장부 고르기 (v19 그대로, 읽기는 tickHead 하나로) ---
       id=1 을 돌리는 호출에서는 id=2 를 **돌리지 않는다**: lux.sig_state 가 (member_id, tf) 하나뿐이라
       두 장부가 같이 돌면 한쪽이 처리한 신호를 다른 쪽이 "이미 처리한 신호"로 보고 서로 막는다.
       tickHead 가 던지면(DB 못 닿음) 아무 장부도 돌리지 않는다(안전 쪽). */
    let head: Head;
    let pick: { id: number; wait: number };
    try {
      if (fixed) { head = await db.tickHead(ledgerId); pick = { id: ledgerId, wait: 0 } }
      else {
        head = await db.tickHead(REAL_ID);
        pick = pickLedger(head.mode, d.now());
        if (pick.id === LEDGER_ID) {
          head = await db.tickHead(LEDGER_ID);
          const p2 = pickLedger(head.mode, d.now());
          if (p2.id !== LEDGER_ID) { errs.push(`장부 전환 감지(처음, id ${LEDGER_ID}→${p2.id}) — 다음 호출에서 다시`); throw new Done() }
        }
      }
    } catch (e: any) {
      if (e instanceof Done) throw e;
      errs.push('tickHead: ' + msgOf(e));
      throw new Done();
    }
    ledgerId = pick.id;

    /* no_shadow 블록은 **id=2 전용**이다. 블록 중이면 run_log 없이 바로 끝 — 1분마다 쌓이지 않게 */
    if (ledgerId === LEDGER_ID && !fixed) {
      let until = 0;
      try { until = await db.blockedUntil('no_shadow') } catch (_e) { until = 0 }
      if (until && until > d.now()) { skipOut = { ok: true, skip: 'no_shadow', led: LEDGER_ID }; throw new Done() }
    }

    const tfsOf = (fauto: any[]) => {
      const set = new Set<string>();
      for (const fa of fauto) {
        if (!fa || !fa.on) continue;
        const p = fa.preset != null ? fa.preset : fa.p;
        if (E.LuxSig.known(p)) set.add(E.LuxSig.preset(p).tf);
      }
      if (!set.size) set.add(E.LuxSig.preset(E.LuxSig.DEFAULT).tf);     /* 신호로그는 늘 낸다 */
      return [...set];
    };

    /** 판정 없이 봉만 받는다(전환 대기·할 일 없음일 때 신호로그용) */
    const barsOnce = async (fauto: any[]) => {
      try {
        for (const tf of tfsOf(fauto)) {
          const r = await mk.bars(tf);
          if (r.fresh) {
            const cf = confirmed(r.arr, tf, Math.floor(d.now() / 1000));
            if (cf.length) await db.insertKlines('spot', tf, cf);
          }
        }
      } catch (e: any) {
        if (e instanceof Blocked) blockedNote = 'Bybit 403 — 10분 쉽니다.';
        else errs.push(msgOf(e));
      }
    };

    /* --- 신호로그 (1분에 한 번 = 러너 한 번에 한 번). 장부와 상관없다. 넣거나 고쳤으면 pulse.sv 올림(§5) --- */
    const sigLog = async (fauto: any[]) => {
      let touched = 0;
      try {
        const cached = mk.cached();
        const pres = new Set<string>();
        for (const fa of fauto) { const p = fa && (fa.preset != null ? fa.preset : fa.p); if (p && E.LuxSig.known(p)) pres.add(E.LuxSig.preName(p)) }
        pres.add(E.LuxSig.DEFAULT);
        const rows = sigRows(E, cached, [...pres], Math.floor(d.now() / 1000));
        if (rows.length) touched += Number(await db.insertSigLog(rows)) || 0;      /* (bar_t,tf,preset) 중복은 DB 가 무시한다 */
        for (const old of await db.sigLogPending(20)) {
          const arr = cached[old.tf];
          if (!arr) continue;
          const post = postOf(old, arr);
          if (post && (post.r15 != null || post.r60 != null || post.r240 != null)) { await db.updateSigLog(old.id, post); touched++ }
        }
      } catch (e: any) { errs.push('신호로그: ' + msgOf(e)) }
      if (touched) { try { await db.bumpSv() } catch (e: any) { errs.push('pulse: ' + msgOf(e)) } }
    };

    /* --- 전환 대기(켠 지 5분 안): 아무 장부도 판정하지 않고 봉만 받아 신호로그만 --- */
    if (ledgerId === 0) {
      errs.push(`전환 대기 ${Math.ceil(pick.wait / 1000)}초`);
      const fauto = fixMem(await db.readFauto());
      await barsOnce(fauto);
      if (!blockedNote) await sigLog(fauto);
      throw new Done();
    }

    if (head.ver == null) {
      if (ledgerId === REAL_ID) {
        /* id=1 없음 → 쓰지 않는다. no_shadow 블록은 id=2 전용이라 걸지 않는다 */
        errs.push('id 1 장부 없음 — 서버 장부로 옮기기를 먼저');
      } else {
        /* id=2 없음 → 5분 블록(run_log 반복 쌓임 방지) */
        try { await db.setBlock('no_shadow', 300) } catch {}
        errs.push(`장부(id=${ledgerId})가 없습니다. 섀도 시작을 먼저 하세요.`);
      }
      throw new Done();
    }

    let fauto = fixMem(await db.readFauto());
    /* v24: id=1 도 현물 봇(botTick)까지 돈다 — 서버 장부가 모든 것의 단일 쓰기 주체(20261223_서버진짜장부_분석.md §7) */
    const spot = true;
    const stepOpts = undefined;
    /* 명령은 진짜 장부(id=1)에만 — lux_cmd_put 이 켜짐+유예 지남일 때만 받는다 */
    const cmdOn = ledgerId === REAL_ID;

    let S: any = null, ver = 0, stRows: any[] = [], loaded = false;
    /* 쓰기가 성공할 때까지 들고 있는 것 (판단·청산·신호 상태는 장부와 한 트랜잭션으로만 들어간다) */
    let pend: { dec: any[]; ex: any[]; st: any[] } = { dec: [], ex: [], st: [] };
    let dirty = false;                                   /* lastTick·tickAt 만 바뀐 것 */
    const drop = () => { pend = { dec: [], ex: [], st: [] }; dirty = false };
    let last: Head = head;
    const mem = IDLE.get(ledgerId);
    const needLoad = (h: Head) => !(mem && mem.ver === h.ver && mem.ua === h.ua
      && !fauto.some((f: any) => f && f.on) && !(cmdOn && h.nCmd > 0));

    /** S·ver·stRows(·fauto)를 DB 에서 다시 읽고 들고 있던 것을 버린다. 트랜잭션이라 셋은 늘 같은 판이다(§0) */
    const reread = async (withFauto: boolean): Promise<boolean> => {
      drop();
      try {
        const re = await db.readLedger(ledgerId);
        if (!re) { loaded = false; return false }
        S = re.s; ver = re.ver;
        stRows = fixMem(await db.readSigState());
        if (withFauto) fauto = fixMem(await db.readFauto());
        loaded = true;
        return true;
      } catch (e: any) { loaded = false; errs.push('다시 읽기: ' + msgOf(e)); return false }
    };

    const exitRow = (x: any, at: any) => ({
      ledger_id: ledgerId, member_id: String(x.who), pos_id: x.id, src: x.src == null ? null : x.src, why: x.why,
      px: x.px, pnl: x.pnl, fee: x.fee, side: x.side, ep: x.ep, qty: x.qty, margin: x.margin,
      at: at, eng: E.eng,
    });

    /** 장부 + 들고 있던 것 + 명령 결과를 한 트랜잭션으로. 성공하면 참.
        null(ver 어긋남)·던짐(커밋 여부 모름) 둘 다 DB 를 다시 읽어 맞춘다 — 메모리에만 "처리함"이 남으면
        다음 판이 신호를 잃거나(어긋남) 두 번 처리한다(커밋됨). §0 G1·G2·G3 */
    const save = async (s2: any, ac: CmdOut | null): Promise<boolean> => {
      const w: TxIn = {
        id: ledgerId, s: s2, fromVer: ver, eng: E.eng, vis: visSig(s2),
        dec: pend.dec, ex: pend.ex, st: pend.st,
        cmds: ac ? ac.done : [], semi: ac ? ac.semi : [], fauto: ac ? ac.fauto : [],
      };
      let res: { ver: number; sv: number } | null;
      try { res = await db.writeLedgerTx(w) } catch (e: any) {
        errs.push('장부 쓰기 오류(커밋 여부 모름 — 다시 읽음): ' + msgOf(e));
        await reread(true);
        return false;
      }
      if (res == null) { conflicts++; await reread(true); return false }
      S = s2; ver = res.ver; wrote += 1 + w.dec.length + w.ex.length;
      pend = { dec: [], ex: [], st: [] }; dirty = false;
      return true;
    };
    /** 장부가 안 바뀐 명령(실패·fauto)만 끝낸다. ver 가 같을 때만 */
    const finish = async (ac: CmdOut) => {
      try {
        const v = await db.finishCmds({ id: ledgerId, fromVer: ver, cmds: ac.done, fauto: ac.fauto });
        if (v == null) { conflicts++; await reread(true) }
      } catch (e: any) { errs.push('명령 결과 쓰기 오류(다시 읽음): ' + msgOf(e)); await reread(true) }
    };

    let h = head;
    for (let i = 0; i < nTicks; i++) {
      if (i) {
        const w = (t0 + i * tickMs) - d.now();
        if (w > 0) await d.sleep(w);
      }
      if (d.now() - t0 > budget) break;

      /* --- 판마다 머리를 다시 본다 (v19 스위치 다시 읽기 + ver + 명령 수를 쿼리 한 번으로).
             고를 장부가 바뀌었으면(켜짐→꺼짐, 대기 끝, 읽기 실패 포함) **이 판부터** 판정·명령을 멈추고,
             들고 있던 것만 아래에서 한 번 쓰고 끝낸다(겹침 막기). 첫 판은 방금 읽은 머리를 쓴다. --- */
      if (i) {
        try { h = await db.tickHead(ledgerId) } catch (e: any) { errs.push('tickHead: ' + msgOf(e)); break }
        if (!fixed) {
          const now2 = pickLedger(h.mode, d.now());
          if (now2.id !== ledgerId) {
            errs.push(`장부 전환 감지(id ${ledgerId}→${now2.id}) — ${i}판째부터 멈춤`);
            break;
          }
        }
      }
      last = h;
      if (h.ver == null) { errs.push(`장부(id=${ledgerId})가 사라졌습니다`); break }

      if (!loaded) {
        if (!needLoad(h)) continue;                      /* 할 일 없음: 장부를 읽지 않는다(R-6) */
        if (!await reread(false)) { errs.push(`장부(id=${ledgerId})를 읽지 못했습니다`); break }
      } else if (h.ver !== ver) {
        /* 남이 썼다(관리자 push 등) → 다시 읽고 들고 있던 것은 버린다 */
        if (!await reread(false)) break;
      }

      /* --- 시세·봉 --- */
      let tk: any, bars: Record<string, any[]> = {};
      try {
        tk = await mk.ticker();
        for (const tf of tfsOf(fauto)) {
          const r = await mk.bars(tf);
          bars[tf] = r.arr;
          if (r.fresh) {
            const cf = confirmed(r.arr, tf, Math.floor(d.now() / 1000));
            if (cf.length) await db.insertKlines('spot', tf, cf);
          }
        }
      } catch (e: any) {
        if (e instanceof Blocked) { blockedNote = 'Bybit 403 — 10분 쉽니다.'; break }   /* 403 이면 이 판을 끝낸다 */
        errs.push(msgOf(e));
        continue;
      }
      ticks++;

      /* --- 명령 먼저 (§4) --- */
      let ac: CmdOut | null = null;
      if (cmdOn && h.nCmd > 0) {
        let cmds: CmdRow[] = [];
        try { cmds = await db.takeCmds(CMD_TAKE) } catch (e: any) { errs.push('명령 읽기: ' + msgOf(e)) }
        if (cmds.length) {
          let okBars = true;
          const semiRows: { member_id: number; key: string }[] = [];
          for (const c of cmds) {
            if (!c || c.kind !== 'semi') continue;
            const key = String(c.arg && c.arg.key != null ? c.arg.key : '');
            const tf = key.split('|')[1];
            if (tf && !bars[tf] && TFSEC[tf]) {
              try { bars[tf] = (await mk.bars(tf)).arr } catch (e: any) {
                okBars = false;
                if (e instanceof Blocked) blockedNote = 'Bybit 403 — 10분 쉽니다.'; else errs.push(msgOf(e));
              }
            }
            semiRows.push({ member_id: c.member_id, key });
          }
          let used = new Set<string>();
          if (okBars && semiRows.length && db.semiSeen) {
            try { used = new Set(await db.semiSeen(semiRows)) } catch (e: any) { errs.push('semi_used 읽기: ' + msgOf(e)) }
          }
          /* 봉을 못 받았으면 이번 판은 명령을 건드리지 않는다(다음 판에 다시) */
          if (okBars) {
            const cfgOf = (m: any) => fauto.find((f: any) => f && String(memOf(f)) === String(m)) || null;
            ac = applyCmds(E, S, cmds, tk, bars, cfgOf, used);
            for (const f of ac.fauto) fauto = fauto.filter((x: any) => String(memOf(x)) !== String(f.member_id)).concat(fixMem([f]));
            for (const x of ac.exits) pend.ex.push(exitRow(x, tk && tk.now));
            acts += ac.exits.length;
          }
        }
      }

      /* --- 한 판 (자동) --- */
      const S1 = ac ? ac.S2 : S;
      let r: StepOut | null = null;
      try { r = step(S1, fauto, stRows, bars, tk, stepOpts) } catch (e: any) { errs.push(msgOf(e)) }
      if (r) {
        for (const x of r.errs) errs.push(`[${x.unit}${x.who == null ? '' : ' ' + x.who}] ${x.why}`);
        fills += r.fills.length; acts += r.decisions.length + r.exits.length;
        const at = tk && tk.now;
        pend.dec.push(...r.decisions.map((x: any) => ({
          member_id: String(x.member_id), ledger_id: ledgerId, at: x.at == null ? at : x.at, bar_t: x.bar,
          tf: x.tf, preset: x.pre, act: x.act, side: x.side, src: x.src, why: x.why,
          age: x.age, el: x.el, mg: x.mg, blk: x.blk, pos_id: x.pos, note: x.note, eng: E.eng,
        })));
        pend.ex.push(...r.exits.map((x: any) => exitRow(x, at)));
        for (const s of r.st2) {
          const k = String(s.member_id) + '|' + String(s.tf);
          pend.st = pend.st.filter(y => String(y.member_id) + '|' + String(y.tf) !== k);
          pend.st.push(s);
        }
        /* 다음 판이 이어지도록 신호 상태는 메모리에서도 이어 쓴다(쓰기가 실패하면 reread 가 DB 값으로 되돌린다) */
        for (const s of r.st2) {
          const k = String(s.member_id) + '|' + String(s.tf);
          stRows = stRows.filter((y: any) => String(memOf(y)) + '|' + String(y.tf) !== k).concat([s]);
        }
      }
      const S2 = r ? r.S2 : S1;

      if ((ac && ac.changed) || (r && r.changed)) {
        await save(S2, ac);                              /* 던지거나 null 이면 이 판은 여기서 끝, 다음 판은 tickHead 부터 */
      } else {
        if (r && r.touched) { S = S2; dirty = true }      /* 쓰지 않고 들고만 있는다(5장 3-5) */
        if (ac && ac.done.length) await finish(ac);
      }
    }

    /* --- 끝낼 때 한 번은 꼭 쓴다 (그리드 60초 기준이 끊기지 않게). 스위치가 바뀌었어도 들고 있던 것만 한 번 --- */
    if (loaded && (dirty || pend.dec.length || pend.ex.length || pend.st.length)) await save(S, null);

    /* --- 2단계 서버 이력: 한 시간에 한 번, LUX_ARC 에 있는 장부만. 들고 있던 것을 다 쓴 뒤에만(설계 20261223_서버이력_2단계_설계.md) --- */
    if (loaded && !dirty && !pend.dec.length && !pend.ex.length && !pend.st.length
      && ARC.ids.has(ledgerId) && !ARC.dead && db.arcNext && db.arcWrite) {
      const nowMs = d.now();
      if (nowMs - (ARC.last.get(ledgerId) || 0) >= ARC.everyMs && S && S.ex && Array.isArray(S.ex.led) && S.ex.led.length >= ARC.minLed) {
        ARC.last.set(ledgerId, nowMs);
        try {
          const n = await db.arcNext(ledgerId);
          if (n != null) {
            /* 엔진 now() 와 같은 모양(이 기계 시간대) */
            const c = new Date(nowMs - ARC.keepMs), p2 = (v: number) => String(v).padStart(2, '0');
            const cut = `${c.getFullYear()}-${p2(c.getMonth() + 1)}-${p2(c.getDate())} ${p2(c.getHours())}:${p2(c.getMinutes())}`;
            const r = arcPlan(E.Lux, S, { cut, arc: n });
            if (!r.ok) ARC.skip++;
            else {
              const rows = [
                ...r.out.led.map((x: any) => ({ part: 'led', item_id: x.id, item: x })),
                ...r.out.bt.map((x: any) => ({ part: 'bt', item_id: x.id, item: x })),
                ...r.out.pos.map((x: any) => ({ part: 'pos', item_id: x.id, item: x })),
                ...r.out.conv.map((x: any) => ({ part: 'conv', item_id: x.id, item: x })),
                { part: 'plan', item_id: n, item: r.plan },
              ];
              const res = await db.arcWrite({ id: ledgerId, fromVer: ver, s: r.S2, eng: E.eng, arc: n, rows });
              if (res == null) { ARC.conflict++; conflicts++; await reread(true) }
              else { S = r.S2; ver = res.ver; wrote++; ARC.done++ }   /* 기록은 lux.ledger_hist 의 plan 줄에 남는다(run_log err 는 비워 둔다) */
            }
          }
        } catch (e: any) {
          ARC.err++; if (ARC.err >= 3) ARC.dead = true;
          errs.push('이력 옮기기 오류(다시 읽음): ' + msgOf(e)); await reread(true);
        }
      }
    }

    /* --- 할 일 없음 기억: 마지막에 본 머리와 ver 가 같을 때만(우리가 썼으면 ua 를 모른다) --- */
    if (loaded) {
      if (last.ver === ver && idleLedger(S, spot)) IDLE.set(ledgerId, { ver, ua: last.ua });
      else IDLE.delete(ledgerId);
    }

    /* --- 신호로그 (1분에 한 번 = 러너 한 번에 한 번). 판정을 안 해 봉이 없으면 봉만 받는다 --- */
    if (!blockedNote && !Object.keys(mk.cached()).length) await barsOnce(fauto);
    await sigLog(fauto);

  } catch (e: any) {
    if (!(e instanceof Done)) errs.push(msgOf(e));
  } finally {
    try { await db.freeLock(LOCK) } catch (_e) { /* 잠금은 70초 뒤 저절로 풀린다 */ }
  }

  if (skipOut) return skipOut;

  const st = mk.stat();
  if (blockedNote) errs.push(blockedNote);
  if (conflicts) errs.push(`장부 ver 어긋남 ${conflicts}번`);
  try {
    await db.insertRunLog({
      ms: d.now() - t0, ticks, bybit_calls: st.calls, bybit_err: st.errs,
      bot_fills: fills, fut_acts: acts, wrote, err: errs.length ? errs.slice(0, 20).join(' / ').slice(0, 2000) : null,
    });
  } catch (e: any) { if (d.log) d.log('run_log 를 적지 못했습니다: ' + (e && e.message)) }

  return { ok: true, n: ticks, w: wrote, led: ledgerId };
}

class Done extends Error {}

/* ===================== HTTP ===================== */
/** 짧은 응답만 돌려준다(계획서 3장 1번 — btc-pon `_http_response` 가 24MB였다). */
/** 관리자 화면(GitHub Pages)에서 ping 을 부를 수 있게 하는 CORS 헤더. 모든 응답에 붙인다. 2026-12-22
    v20: x-lux-gate 를 뺐다 — 비밀값은 cron_tick(서버→러너)만 보낸다. 브라우저는 비밀값을 보낼 길이 없다(§11 lux_18). */
export const CORS: Record<string, string> = {
  'access-control-allow-origin': 'https://minetia.github.io',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '600',
  'vary': 'origin',
};
const short = (o: any, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...CORS } });

/** v20 에서 닫은 HTTP 동작. SQL `lux_adm_shadow`·`lux_adm_fauto`(관리자, Bearer)로 옮겼다(§10 "뺌") */
export const GONE_ACTIONS = ['shadow_init', 'fauto_sync'];

export async function handle(req: Request, d: Deps): Promise<Response> {
  /* 브라우저 사전 요청(OPTIONS)은 비밀값 없이 바로 통과시킨다 — 그래야 본 요청(POST)이 온다 */
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  /* 관리자 [서버 확인]: 비밀값 없이 살아 있는지만 알린다(DB·Bybit 안 부름) */
  let body: any = {};
  try { body = await req.clone().json() } catch {}
  if (body && body.action === 'ping') return short({ ok: true, ping: true });
  let gate: string | null = null;
  try { gate = await d.db.gate() } catch (e: any) {
    const gateMsg = String(e && e.message || e);
    if (d.log) d.log('gate() 오류: ' + gateMsg);
    return short({ ok: false, err: 'gate: ' + gateMsg }, 500);
  }
  const got = req.headers.get(GATE_HEADER);
  if (!sameGate(got, gate)) return short({ ok: false }, 401);

  /* 닫은 동작은 아무것도 하지 않고 404 */
  if (body && typeof body.action === 'string' && GONE_ACTIONS.includes(body.action)) return short({ ok: false, err: 'gone' }, 404);

  /* no_shadow(id=2 없음) 블록은 runOnce 안에서 **id=2 를 돌릴 차례일 때만** 본다 — id=1 은 막지 않는다 */

  /* 403 쉬는 중이면 Bybit 를 아예 부르지 않는다 */
  try {
    const until = await d.db.blockedUntil(BLOCK_NAME);
    if (until && until > d.now()) return short({ ok: true, skip: 'bybit' });
  } catch (_e) { /* 못 읽으면 그냥 간다 */ }

  let out: RunOut;
  try { out = await runOnce(d) } catch (e: any) {
    const runMsg = String(e && e.message || e);
    if (d.log) d.log('runOnce() 오류: ' + runMsg);
    return short({ ok: false, err: runMsg }, 500);
  }
  return short(out, out.ok ? 200 : 500);
}

export default runOnce;
