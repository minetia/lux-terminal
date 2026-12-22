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
     못 읽음·꺼짐 → `id=2`(섀도)만. 켜짐 + 5분(GRACE_MS) 지남 → `id=1`(진짜)만, **선물만**(현물 봇 안 돎), id=2 는 돌리지 않음.
     켜짐 + 5분 안 → 아무 장부도 판정하지 않고 신호로그만. 응답 `led` 에 고른 장부(1|2|0).
   - 시간대는 **Asia/Manila**여야 한다. 아니면 **아무것도 쓰지 않고** 끝낸다(1단계 확인 결과 1번).
   - 엔진·`step.ts`·`lux_load.ts`를 고치지 않는다. 불러 쓰기만 한다. */

import { ready, step, type StepOut } from './_shared/step.ts';
import { Blocked, TFSEC, confirmed, type Market } from './bybit.ts';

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

export type LedgerRow = { s: any; ver: number; eng?: string | null };

export interface Db {
  gate(): Promise<string | null>;                                   /* Vault 비밀값 */
  takeLock(name: string, sec: number, holder: string): Promise<boolean>;
  freeLock(name: string): Promise<void>;
  readLedger(id: number): Promise<LedgerRow | null>;
  ledgerVer(id: number): Promise<number | null>;
  /** 성공하면 새 `ver`, `where ver = 읽은 ver` 에 걸리면 **null** */
  writeLedger(id: number, s: any, fromVer: number, eng: string): Promise<number | null>;
  readFauto(): Promise<any[]>;
  readSigState(): Promise<any[]>;
  writeSigState(rows: any[]): Promise<void>;
  insertDecisions(rows: any[]): Promise<number>;
  insertExits(rows: any[]): Promise<number>;
  insertKlines(cat: string, tf: string, bars: any[]): Promise<number>;
  insertSigLog(rows: any[]): Promise<number>;
  sigLogPending(limit: number): Promise<any[]>;
  updateSigLog(id: number, post: any): Promise<void>;
  insertRunLog(row: any): Promise<void>;
  blockedUntil(name: string): Promise<number>;                      /* ms. 0 이면 안 쉬는 중 */
  setBlock(name: string, sec: number): Promise<void>;
  /** id=2 행을 처음 만든다. 이미 있으면 false(덮어쓰지 않는다). id=1은 건드리지 않는다. */
  initShadowLedger(s: any): Promise<boolean>;
  /** lux.fauto 에 upsert. member_id(또는 who) 기준. 넣은/갱신한 행 수를 돌려준다. */
  upsertFauto(rows: any[]): Promise<number>;
  /** 서버 장부 전환 스위치 `lux.srv_mode` id=1. at 은 ms. 표가 없거나 오류면 null (v19) */
  srvMode(): Promise<{ on: boolean; at: number } | null>;
}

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

  /* --- 장부 고르기 (v19, 전환계획 2단계) ---
     d.ledgerId 가 주어지면(시험) 그것을 쓰고 스위치는 보지 않는다.
     id=1 을 돌리는 호출에서는 id=2 를 **돌리지 않는다**: lux.sig_state 가 (member_id, tf) 하나뿐이라
     두 장부가 같이 돌면 한쪽이 처리한 신호를 다른 쪽이 "이미 처리한 신호"로 보고 서로 막는다. */
  const fixed = d.ledgerId != null;
  const readMode = async () => { try { return await db.srvMode() } catch (_e) { return null } };   /* 못 읽으면 null → id=1 안 씀 */
  const pick = fixed ? { id: d.ledgerId as number, wait: 0 } : pickLedger(await readMode(), d.now());
  const ledgerId = pick.id;

  let ticks = 0, wrote = 0, fills = 0, acts = 0, conflicts = 0;
  const errs: string[] = [];
  let blockedNote = '';

  /* no_shadow 블록은 **id=2 전용**이다. id=2 를 돌릴 차례일 때만 본다(블록 중이면 run_log 없이 바로 끝 — 1분마다 쌓이지 않게) */
  if (ledgerId === LEDGER_ID && !fixed) {
    let until = 0;
    try { until = await db.blockedUntil('no_shadow') } catch (_e) { until = 0 }
    if (until && until > d.now()) {
      try { await db.freeLock(LOCK) } catch (_e) {}
      return { ok: true, skip: 'no_shadow', led: LEDGER_ID };
    }
  }

  try {
    const E = await ready();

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

    /* --- 신호로그 (1분에 한 번 = 러너 한 번에 한 번). 장부와 상관없다 --- */
    const sigLog = async (fauto: any[]) => {
      try {
        const cached = mk.cached();
        const pres = new Set<string>();
        for (const fa of fauto) { const p = fa && (fa.preset != null ? fa.preset : fa.p); if (p && E.LuxSig.known(p)) pres.add(E.LuxSig.preName(p)) }
        pres.add(E.LuxSig.DEFAULT);
        const rows = sigRows(E, cached, [...pres], Math.floor(d.now() / 1000));
        if (rows.length) await db.insertSigLog(rows);                    /* (bar_t,tf,preset) 중복은 DB 가 무시한다 */
        for (const old of await db.sigLogPending(20)) {
          const arr = cached[old.tf];
          if (!arr) continue;
          const post = postOf(old, arr);
          if (post && (post.r15 != null || post.r60 != null || post.r240 != null)) await db.updateSigLog(old.id, post);
        }
      } catch (e: any) { errs.push('신호로그: ' + String(e && e.message || e)) }
    };

    /* --- 전환 대기(켠 지 5분 안): 아무 장부도 판정하지 않고 봉만 받아 신호로그만 --- */
    if (ledgerId === 0) {
      errs.push(`전환 대기 ${Math.ceil(pick.wait / 1000)}초`);
      const fauto = fixMem(await db.readFauto());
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
        else errs.push(String(e && e.message || e));
      }
      if (!blockedNote) await sigLog(fauto);
      throw new Done();
    }

    const led = await db.readLedger(ledgerId);
    if (!led) {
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
    let S = led.s, ver = led.ver;
    const fauto = fixMem(await db.readFauto());
    let stRows = fixMem(await db.readSigState());
    /* id=1 은 선물만(futTick·futBar·futSig). 현물 봇은 부하 분석 뒤 옮긴다(주군 결정 2026-12-23) */
    const stepOpts = ledgerId === REAL_ID ? { spot: false } : undefined;

    /* 쓰기가 성공할 때까지 들고 있는 것 (5장 3-6 · 계획서 "판단 기록은 쓰기가 성공했을 때만") */
    let pend: { dec: any[]; ex: any[]; st: any[] } = { dec: [], ex: [], st: [] };
    let dirty = false;                                   /* lastTick 만 바뀐 것도 포함 */
    const drop = () => { pend = { dec: [], ex: [], st: [] }; dirty = false };

    const flush = async () => {
      if (pend.dec.length) wrote += await db.insertDecisions(pend.dec);
      if (pend.ex.length) wrote += await db.insertExits(pend.ex);
      if (pend.st.length) await db.writeSigState(pend.st);
      pend = { dec: [], ex: [], st: [] };
    };

    /** 장부 쓰기 한 번. 성공하면 참. 어긋나면 새로 읽고 **그동안 들고 있던 기록은 버린다.**
        신호 상태도 DB 에서 다시 읽는다 — 버린 판의 sig_state 는 DB 에 안 들어갔는데 메모리에만 "처리함"이 남으면
        다음 판이 그 신호를 "이미 처리한 신호"로 보고 진입을 잃는다(설계 3-3 "쓰기 실패 뒤 신호 상태" 틈, v19). */
    const save = async (s2: any): Promise<boolean> => {
      const v2 = await db.writeLedger(ledgerId, s2, ver, E.eng);
      if (v2 == null) {
        conflicts++;
        const re = await db.readLedger(ledgerId);
        if (re) { S = re.s; ver = re.ver }
        stRows = fixMem(await db.readSigState());
        drop();
        return false;
      }
      S = s2; ver = v2; wrote++;
      return true;
    };

    for (let i = 0; i < nTicks; i++) {
      if (i) {
        const w = (t0 + i * tickMs) - d.now();
        if (w > 0) await d.sleep(w);
      }
      if (d.now() - t0 > budget) break;

      /* --- 판마다 스위치를 다시 본다 (v19). 고를 장부가 바뀌었으면(켜짐→꺼짐, 대기 끝, 읽기 실패 포함)
             **이 판부터** 판정·장부 쓰기를 멈추고, 지금까지 들고 있던 것만 아래에서 한 번 정리하고 끝낸다(겹침 막기).
             읽기 실패는 직전 값을 이어 쓰지 않는다 — null → id=2 로 골라져 id=1 이면 멈춘다(안전 쪽). --- */
      if (i && !fixed) {
        const now2 = pickLedger(await readMode(), d.now());
        if (now2.id !== ledgerId) {
          errs.push(`장부 전환 감지(id ${ledgerId}→${now2.id}) — ${i}판째부터 멈춤`);
          break;
        }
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
        errs.push(String(e && e.message || e));
        continue;
      }
      ticks++;

      /* --- 남이 썼으면 다시 읽는다 (api 가 수동 주문을 넣었을 때) --- */
      const v = await db.ledgerVer(ledgerId);
      if (v != null && v !== ver) {
        const re = await db.readLedger(ledgerId);
        if (re) { S = re.s; ver = re.ver }
        stRows = fixMem(await db.readSigState());
        drop();
      }

      /* --- 한 판 --- */
      let r: StepOut;
      try { r = step(S, fauto, stRows, bars, tk, stepOpts) } catch (e: any) { errs.push(String(e && e.message || e)); continue }
      for (const x of r.errs) errs.push(`[${x.unit}${x.who == null ? '' : ' ' + x.who}] ${x.why}`);
      fills += r.fills.length; acts += r.decisions.length + r.exits.length;

      const at = tk && tk.now;
      pend.dec.push(...r.decisions.map((x: any) => ({
        member_id: String(x.member_id), ledger_id: ledgerId, at: x.at == null ? at : x.at, bar_t: x.bar,
        tf: x.tf, preset: x.pre, act: x.act, side: x.side, src: x.src, why: x.why,
        age: x.age, el: x.el, mg: x.mg, blk: x.blk, pos_id: x.pos, note: x.note, eng: E.eng,
      })));
      pend.ex.push(...r.exits.map((x: any) => ({
        ledger_id: ledgerId, member_id: String(x.who), pos_id: x.id, src: x.src, why: x.why,
        px: x.px, pnl: x.pnl, fee: x.fee, side: x.side, ep: x.ep, qty: x.qty, margin: x.margin,
        at: at, eng: E.eng,
      })));
      for (const s of r.st2) {
        const k = String(s.member_id) + '|' + String(s.tf);
        pend.st = pend.st.filter(y => String(y.member_id) + '|' + String(y.tf) !== k);
        pend.st.push(s);
      }
      /* 다음 판이 이어지도록 신호 상태는 메모리에서도 이어 쓴다 */
      for (const s of r.st2) {
        const k = String(s.member_id) + '|' + String(s.tf);
        stRows = stRows.filter((y: any) => String(y.member_id != null ? y.member_id : y.who) + '|' + String(y.tf) !== k).concat([s]);
      }

      if (r.changed) {
        if (await save(r.S2)) await flush();
      } else if (r.touched) {
        S = r.S2;                                     /* 쓰지 않고 들고만 있는다(5장 3-5) */
        dirty = true;
      }
    }

    /* --- 끝낼 때 한 번은 꼭 쓴다 (그리드 60초 기준이 끊기지 않게) --- */
    if (dirty || pend.dec.length || pend.ex.length || pend.st.length) {
      if (await save(S)) await flush();
    }

    /* --- 신호로그 (1분에 한 번 = 러너 한 번에 한 번) --- */
    await sigLog(fauto);

  } catch (e: any) {
    if (!(e instanceof Done)) errs.push(String(e && e.message || e));
  } finally {
    try { await db.freeLock(LOCK) } catch (_e) { /* 잠금은 70초 뒤 저절로 풀린다 */ }
  }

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
/** 관리자 화면(GitHub Pages)에서 부를 수 있게 하는 CORS 헤더. 모든 응답에 붙인다. 2026-12-22 */
export const CORS: Record<string, string> = {
  'access-control-allow-origin': 'https://minetia.github.io',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-lux-gate',
  'access-control-max-age': '600',
  'vary': 'origin',
};
const short = (o: any, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...CORS } });

/** shadow_init: id=2 가 없을 때만 만든다. id=1 은 읽지도 쓰지도 않는다. */
/** fauto_sync: 관리자가 브라우저 자동매매 설정(lux_fauto)을 서버 fauto 표로 다시 보낸다. 장부는 건드리지 않는다(v17) */
async function handleFautoSync(body: any, d: Deps): Promise<Response> {
  const rows = (Array.isArray(body && body.fauto) ? body.fauto : []).map(fautoRow).filter(Boolean);
  if (!rows.length) return short({ ok: false, err: 'no_fauto' }, 400);
  const n = await d.db.upsertFauto(rows);
  return short({ ok: true, fauto: n });
}

async function handleShadowInit(body: any, d: Deps): Promise<Response> {
  const s = (body && typeof body.s === 'object' && body.s !== null) ? body.s : {};
  const created = await d.db.initShadowLedger(s);
  if (!created) return short({ ok: true, already: true, created: 0, fauto: 0 });
  const fautoRows: any[] = (Array.isArray(body && body.fauto) ? body.fauto : []).map(fautoRow).filter(Boolean);
  const fautoCreated = fautoRows.length > 0 ? await d.db.upsertFauto(fautoRows) : 0;
  /* 섀도 없음 블록 해제 — 1초 뒤 풀린다(take_lock greatest(sec,1) 규칙에 맞춤) */
  try { await d.db.setBlock('no_shadow', -1) } catch {}
  return short({ ok: true, already: false, created: 1, fauto: fautoCreated });
}

export async function handle(req: Request, d: Deps): Promise<Response> {
  /* 브라우저 사전 요청(OPTIONS)은 비밀값 없이 바로 통과시킨다 — 그래야 본 요청(POST)이 온다 */
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  /* 관리자 [서버 확인]: 비밀값 없이 살아 있는지만 알린다(DB·Bybit 안 부름) */
  try { const pb = await req.clone().json(); if (pb && pb.action === 'ping') return short({ ok: true, ping: true }) } catch {}
  let gate: string | null = null;
  try { gate = await d.db.gate() } catch (e: any) {
    const gateMsg = String(e && e.message || e);
    if (d.log) d.log('gate() 오류: ' + gateMsg);
    return short({ ok: false, err: 'gate: ' + gateMsg }, 500);
  }
  const got = req.headers.get(GATE_HEADER);
  if (!sameGate(got, gate)) return short({ ok: false }, 401);

  /* body 파싱 — shadow_init action */
  let body: any = {};
  try { body = await req.clone().json() } catch {}
  if (body && body.action === 'shadow_init') return handleShadowInit(body, d);
  if (body && body.action === 'fauto_sync') return handleFautoSync(body, d);

  /* no_shadow(id=2 없음) 블록은 v19 부터 runOnce 안에서 **id=2 를 돌릴 차례일 때만** 본다 — id=1 은 막지 않는다 */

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

