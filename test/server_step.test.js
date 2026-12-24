/* node test/server_step.test.js — (다) lux 서버 1단계 시험.
   계획서 docs/plan-server.md 7장 1단계.

   보는 것
     1. `lux_engine.js`·`lux_sig.js`가 **한 글자도 안 바뀜** (sha256을 여기 적어 두고 견준다).
     2. `server/functions/_shared/lux_load.ts`가 두 파일을 그대로 불러 같은 값을 낸다.
     3. **같은 입력이면 브라우저 경로와 `step()`의 결과가 같다** — 분할매수 봇 하나·그리드 봇 하나·선물 자동 하나를
        같이 켠 상태로 5초 간격 시세를 쭉 먹여 S·판단 기록·체결을 JSON.stringify로 견준다.
     4. **끊고 이어 돌려도 같다** — 50초(10판)마다 S와 신호 상태를 저장했다 다시 읽은 것과 한 번에 쭉 돌린 것.
        그리드 기준(`state.base`)이 끊기지 않는지 포함.
     5. `step()`이 들어온 S를 건드리지 않는다(순수).
     6. CPU: `build`(400봉) 한 번과 `botTick` 한 번의 ms.

   지키는 것
     - 엔진을 고치지 않는다. 읽고 부르기만 한다.
     - 바깥 주소를 부르지 않는다(이 작업방에서는 Bybit가 막혀 있다). 봉·시세는 **고정 난수**로 만든다.
     - `Date.now()`·`Math.random()`을 쓰지 않는다. 시각은 모두 고정값에서 만든다.
     - 실패하면 종료코드 1. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const Lux = require('../lux_engine.js'), Sig = require('../lux_sig.js'), FLog = require('../lux_flog.js');

let bad = 0, n = 0;
const T = (c, m) => { n++; if (!c) { bad++; console.log('실패:', m) } };
const J = o => JSON.stringify(o);
const U = 1e6, MIN = 60000;
const FIXTURE = '/tmp/lux_server_step_fixture.json';
const clone = o => structuredClone(o);

/* ===================== 1. 엔진 파일이 한 글자도 안 바뀜 ===================== */
const SHA = {
  'lux_sig.js': 'f5a3cfd9ff2a5784019373e33e720ab2f760d18d1a14f3a96d5130e4870e4c11',
  'lux_engine.js': 'fa69f83081ab1c65e75f220535896e8e6b4bbc06095bb8babd9f7743ff15e4e3',
  /* 판단 기록 줄을 본떴으므로 이것도 같이 묶어 둔다(바뀌면 step.ts의 rowOf를 다시 맞춰야 한다) */
  'lux_flog.js': '31f928c79711d7aa943c809b73df442a75d3b985ef7ff5165d0729b0a942ef93',
};
/* 적어 둔 값은 git 안의 꼴(줄 끝 LF)로 잰 것이다. 윈도 PC는 git 이 꺼낼 때 줄 끝을 CRLF 로 바꾸므로(core.autocrlf)
   비교는 줄 끝 CRLF→LF 만 맞춘 뒤 한다. 그 밖의 글자가 하나라도 다르면 그대로 실패한다(12-24 확인: CR 개수 = 줄 수).
   RAW_SHA 는 디스크 바이트 그대로의 값 — 서버 러너가 내장해 쓰는 원문과 견줄 때 쓴다. */
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const lfOnly = b => Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const NOW_SHA = {}, RAW_SHA = {};
for (const f of Object.keys(SHA)) {
  const b = fs.readFileSync(path.join(ROOT, f));
  RAW_SHA[f] = sha(b); NOW_SHA[f] = sha(lfOnly(b));
  T(NOW_SHA[f] === SHA[f], `${f} 가 바뀌었습니다 — 적어 둔 sha256(줄 끝 LF) ${SHA[f].slice(0, 12)}… , 지금 ${NOW_SHA[f].slice(0, 12)}… (엔진을 고쳤다면 멈추고 보고해야 합니다)`);
}

/* ===================== 봉·시세 만들기 (고정 난수, 바깥 주소 없음) ===================== */
const lcg = seed => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 } };
const r2 = v => Math.round(v * 100) / 100;

/* 15분봉 — 느린 추세(EMA200 필터가 열리게) 위에 빠른 물결(스토캐스틱 꺾임이 되풀이해 나게) */
const WAVE = i => 90000 + 4000 * Math.sin(i / 90) + 700 * Math.sin(i / 2.7);
function mkBars(count, t0, span, seed) {
  const rnd = lcg(seed), out = []; let px = 90000;
  for (let i = 0; i < count; i++) {
    const wave = WAVE(i);
    const o = px, c = wave + (rnd() - 0.5) * 120;
    const hi = Math.max(o, c) + rnd() * 90, lo = Math.min(o, c) - rnd() * 90;
    out.push({ time: t0 + i * span, open: r2(o), high: r2(hi), low: r2(lo), close: r2(c), volume: r2(40 + rnd() * 400) });
    px = c;
  }
  return out;
}
/* 5초 간격 시세(µUSDT). 그리드 칸(86,000~94,000)을 오르내리도록 흔든다 */
function mkTicks(count, now0, seed, base, gapAt) {
  const rnd = lcg(seed), out = []; let now = now0;
  for (let i = 0; i < count; i++) {
    const w = base * (1 + 0.035 * Math.sin(i / 41) + 0.012 * Math.sin(i / 7) + (rnd() - 0.5) * 0.0009);
    out.push({ now, px: Math.round(w * U), at: now });
    now += 5000;
    if (gapAt && i === gapAt) now += 70000;        /* 러너가 70초 쉬었다 — 그리드 기준(STALE 60초)이 다시 잡히는 자리 */
  }
  return out;
}

const SPAN = 900;
const T_NOW = Date.UTC(2026, 11, 20, 12, 0, 0);                 /* 고정 시각 */
const LAST0 = Math.floor(T_NOW / 1000 / SPAN) * SPAN;
/* 앞 428봉(= 400봉 창 + 28) + 뒤로 더. 시세가 흐르면 봉이 늘어나 창이 앞으로 간다 */
const FULL = mkBars(600, LAST0 - 427 * SPAN, SPAN, 20261220);
/* 그 시각에 Bybit가 줄 봉 400개(맨 끝은 진행 중인 봉) */
function barsAt(nowMs) {
  const s = Math.floor(nowMs / 1000);
  const a = FULL.filter(b => b.time <= s);
  return { '15m': a.slice(Math.max(0, a.length - 400)) };
}

/* ===================== 시각 묶어 두기 =====================
   엔진의 `now()`·`today()`는 **그 기계의 지금 시각**(`new Date()`)으로 장부 줄의 `at`·`day` 글자를 만든다.
   그래서 브라우저 경로와 step() 경로를 몇 초 사이에 돌리면 분이 바뀌어 글자가 달라질 수 있다.
   시험에서만 Date를 고정값으로 묶어 둔다 — **엔진은 한 글자도 고치지 않는다.** */
const RealDate = Date;
function freezeDate(fixedMs) {
  class FixedDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(fixedMs); else super(...a) }
    static now() { return fixedMs }
  }
  globalThis.Date = FixedDate;
}
const unfreezeDate = () => { globalThis.Date = RealDate };

/* ===================== 장부 만들기 ===================== */
/* 회원 1 = 현물 봇 둘(분할매수·그리드), 회원 2 = 선물 자동매매 하나 */
function world(pre, tp, sl, openSide) {
  const S = Lux.seed();
  Lux.setCfg(S, { dayMaxLux: 0, botMinMin: 1 });
  Lux.botSwitch(S, true); Lux.futSwitch(S, true);
  for (const id of [1, 2]) {
    Lux.credit(S, id, 2e6, '시험');
    const q = Lux.quote(S, id, 'LUX', 'tUSDT', 2e6, { btc: null, now: 1 });
    Lux.convert(S, id, q, 2);
  }
  Lux.xfer(S, 2, 's2f', Lux.exBal(S, 2, 'spot', 'tUSDT'));       /* 회원 2는 선물 계정으로 */
  const t0 = T_NOW - 5000;
  const b1 = Lux.botCreate(S, 1, { type: 'dca', name: '분할매수', budget: 1000 * U, intervalMin: 5, perUsdt: 100 * U, tpBp: 0, firstNow: true, trig: 'either', dropBp: 100, dropMult: 1 }, t0);
  const b2 = Lux.botCreate(S, 1, { type: 'grid', name: '그리드', budget: 1000 * U, low: 86000 * U, high: 94000 * U, cells: 4, perCell: 100 * U, stopPx: 0 }, t0);
  Lux.botOn(S, 1, b1, t0); Lux.botOn(S, 1, b2, t0);
  /* 미리 열어 둔 자동 포지션 — 반대 신호가 오면 '신호 반전' 청산이 나는 자리 */
  if (openSide) Lux.futOpen(S, 2, openSide, { margin: 200 * U, lev: 5, tpPct: 0, slPct: 0, auto: 1, stk: null, tf: '15m' }, { now: t0, px: 90000 * U, at: t0 });
  if (!Lux.check(S)) throw new Error('시험 장부가 check를 통과하지 못했습니다.');
  const fa = [{ who: 2, p: pre, on: true, mg: '200', lev: '5', tp: tp == null ? '0.6' : tp, sl: sl == null ? '0.5' : sl }];
  return { S, fa, bots: [b1, b2] };
}

/* ===================== 브라우저 경로 흉내 (bot.html poll() 차례 그대로) ===================== */
/* faBars 가 Bybit 응답에서 만드는 꼴 */
const brBars = a => (a || []).map(k => ({ time: Math.floor(+k.time), open: +k.open, high: +k.high, low: +k.low, close: +k.close, volume: +k.volume || 0 }))
  .filter(d => d.time > 0 && d.open > 0 && d.high > 0 && d.low > 0 && d.close > 0).sort((x, y) => x.time - y.time);
/* bot.html faCfg() 그대로 */
function brFaCfg(S, fa) {
  const p = Sig.preset(fa.p), mg = Number(fa.mg), lev = Number(fa.lev), max = S.ex.cfg.maxLev ?? 20;
  if (!/^\d+(\.\d{1,6})?$/.test(fa.mg) || !(mg > 0)) throw new Error('증거금은 0보다 큰 숫자로 입력하세요.');
  if (!/^\d+$/.test(fa.lev) || lev < 1) throw new Error('레버리지는 1 이상의 정수로 입력하세요.');
  for (const k of ['tp', 'sl']) if (fa[k] !== '' && !/^\d+(\.\d+)?$/.test(fa[k])) throw new Error((k === 'tp' ? '익절' : '손절') + '은 0 이상의 숫자로 입력하세요. 비우면 없음입니다.');
  return Object.assign(p, { who: fa.who, mg, lev: Math.min(lev, max), tp: Sig.pct(fa.tp), sl: Sig.pct(fa.sl) });
}
function browserRun(S0, faRows, ticks) {
  let S = clone(S0);
  const fst = new Map();                 /* 브라우저 탭의 fst — 회원마다 하나, 메모리에만 */
  let flog = FLog.empty();
  const T0 = ticks.length ? ticks[0].at : 0;
  const run = f => { const c = clone(S); try { f(c) } catch (e) { return false } if (!Lux.check(c)) return false; S = c; return true };
  for (const tk of ticks) {
    const bars = barsAt(tk.now);
    /* ① 현물 봇 — BotRun.step */
    if (S.ex.cfg.botOn && (S.ex.bots || []).some(b => b.st === 'on')) {
      const now = tk.now, p = { px: tk.px, at: tk.at }; let btk = null;
      if (p.px && p.at && now - p.at <= 60000) btk = { now, px: p.px, at: p.at };
      else if (now - (p.at || T0) > 60000) btk = { now, px: null, at: null };
      if (btk) run(c => { Lux.botTick(c, btk) });
    }
    /* ② 선물 감시 — ftStep */
    if ((S.ex.pos || []).some(x => x.st === 'open')) {
      const t = tk.px && tk.at ? { now: tk.now, px: tk.px, at: tk.at } : null;
      if (t) run(c => { Lux.futTick(c, t) });
    }
    /* ③ 선물 자동매매 — faStep */
    for (const fa of faRows) {
      if (!fa.on) continue;
      const t = tk.px && tk.at ? { now: tk.now, px: tk.px, at: tk.at } : null;
      if (!t) continue;
      let cfg; try { cfg = brFaCfg(S, fa) } catch (e) { continue }
      const arr = brBars(bars[cfg.tf]); if (arr.length < 3) continue;
      if (!fst.has(fa.who)) fst.set(fa.who, {});
      const st = fst.get(fa.who), now = tk.now;
      let r = null;
      const ok = run(c => { Lux.futBar(c, arr, cfg.tf, t); r = Lux.futSig(c, arr, cfg, t, st, now) });
      if (ok && r) {
        const row = FLog.rowOf(r, { at: now, pre: fa.p, tf: cfg.tf, arr: arr, note: '' });
        if (row) { const o = FLog.add(flog, row); flog = o.state }
      }
    }
  }
  return { S, flog, fst: [...fst.entries()].map(([k, v]) => ({ who: k, st: v })) };
}

/* ===================== 판단 기록 견주기 ===================== */
const DEC = ['at', 'pre', 'tf', 'bar', 'src', 'side', 'act', 'why', 'mg', 'age', 'el', 'blk', 'pos', 'note'];
const only = r => { const o = {}; for (const k of DEC) o[k] = r[k]; return o };
/* 서버 `decision` 표(열쇠 하나당 한 줄)에 쌓인 모습 — lux_flog.add 와 같은 규칙(새것이 앞, 200줄) */
function storedDec(list) {
  let rows = [];
  for (const d of list) { if (rows.some(x => x.key === d.key)) continue; rows.unshift(d); if (rows.length > 200) rows = rows.slice(0, 200) }
  return rows;
}

/* ===================== 서버 경로 ===================== */
function mergeSt(rows, st2) {
  const m = new Map(rows.map(r => [r.member_id + '|' + r.tf, r]));
  for (const r of st2) m.set(r.member_id + '|' + r.tf, r);
  return [...m.values()];
}
function serverRun(ST, S0, faRows, ticks, chunk) {
  let S = clone(S0), stRows = [];
  const dec = [], exits = [], fills = [], errs = [];
  let i = 0, saves = 0;
  for (const tk of ticks) {
    const o = ST.step(S, faRows, stRows, barsAt(tk.now), tk);
    S = o.S2; stRows = mergeSt(stRows, o.st2);
    dec.push(...o.decisions); exits.push(...o.exits); fills.push(...o.fills); errs.push(...o.errs);
    i++;
    if (chunk && i % chunk === 0) {       /* 러너 한 판이 끝나 DB에 쓰고, 다음 러너가 다시 읽는다 */
      S = JSON.parse(J(S)); stRows = JSON.parse(J(stRows)); saves++;
    }
  }
  return { S, dec, exits, fills, errs, stRows, saves };
}

/* ===================== 본 시험 ===================== */
(async () => {
  freezeDate(T_NOW);          /* 아래 시험 내내 엔진의 now()·today()를 고정한다 */
  /* require로 읽은 엔진이 **require로 읽은 LuxSig**를 물도록 먼저 한 번 쓴다.
     (lux_load.ts가 globalThis.LuxSig를 채우기 전에 해야 한다 — 그래야 두 경로가 서로 다른 LuxSig를 쓴다) */
  Lux.futTick(Lux.seed(), { now: T_NOW, px: 90000 * U, at: T_NOW });
  const url = pathToFileURL(path.join(ROOT, 'server', 'functions', '_shared', 'step.ts')).href;
  let ST, E;
  try { ST = await import(url); E = await ST.ready() }
  catch (e) { T(false, 'step.ts·lux_load.ts를 불러오지 못했습니다: ' + (e && e.message)); done(); return }

  /* ---- 2. 불러오기(lux_load.ts)가 원본 그대로인지 ---- */
  /* lux_load.ts 는 _src.ts 에 내장한 원문의 바이트 그대로 sha256 을 낸다. 그 원문 = 이 PC 파일 바이트 그대로여야 하고(위에서 그 파일의 LF 꼴 = 적어 둔 값) */
  T(E.sha.sig === RAW_SHA['lux_sig.js'] && E.sha.engine === RAW_SHA['lux_engine.js'], 'lux_load.ts가 읽은 두 원문의 sha256 = 이 PC 파일 바이트 그대로의 값(내용은 적어 둔 값과 같음)');
  T(E.eng === RAW_SHA['lux_sig.js'] + ':' + RAW_SHA['lux_engine.js'], 'eng 값 = "sig sha256:engine sha256"');
  T(typeof E.Lux.futSig === 'function' && typeof E.LuxSig.build === 'function', '불러온 엔진에 futSig·build가 있다');
  T(globalThis.LuxSig === E.LuxSig && E.LuxSig !== Sig && E.Lux !== Lux, '두 경로가 서로 **다른** 엔진 알맹이를 쓴다(견주는 뜻이 있다)');
  T(J(E.LuxSig.preset('srv')) === J(Sig.preset('srv')) && J(E.LuxSig.PRESETS) === J(Sig.PRESETS), '불러온 LuxSig의 프리셋이 require로 읽은 것과 같다');
  T(E.Lux.futLiq(90000 * U, 1, 5) === Lux.futLiq(90000 * U, 1, 5) && E.Lux.futQty(200 * U, 5, 90000 * U) === Lux.futQty(200 * U, 5, 90000 * U), '불러온 엔진의 돈 계산이 require로 읽은 것과 같다');
  {   /* 엔진이 globalThis.LuxSig 를 찾아 쓰는지 — require 없이도 신호가 돈다 */
    const w = world('t15'), arr = brBars(barsAt(T_NOW)['15m']);
    const c = clone(w.S), cfg = brFaCfg(c, w.fa[0]), tk = { now: T_NOW, px: 90000 * U, at: T_NOW };
    const r1 = E.Lux.futSig(c, arr, Object.assign({}, cfg), tk, {}, T_NOW);
    const c2 = clone(w.S), r2 = Lux.futSig(c2, arr, Object.assign({}, cfg), tk, {}, T_NOW);
    T(J(r1) === J(r2) && J(c) === J(c2), '불러온 엔진의 futSig 한 판이 require로 읽은 것과 글자까지 같다');
  }

  /* ---- 3. 브라우저 경로 ↔ step() ---- */
  const TICKS = 1800;                                  /* 5초 × 1800 = 150분 (15분봉이 10개쯤 새로 확정된다) */
  /* 세 가지 경우: ① 익절·손절 있음(TP·SL 청산이 난다) ② 봉 진행 중 진입(ib) 켠 프리셋 ③ 익절·손절 없음(포지션이 남아 '유지'·'신호 반전'이 난다) */
  const CASES = [
    { pre: 't15', tp: '0.6', sl: '0.5', nm: 't15 익절0.6/손절0.5' },
    { pre: 'srv', tp: '0.6', sl: '0.5', nm: 'srv(ib) 익절0.6/손절0.5' },
    { pre: 'srv', tp: '', sl: '', nm: 'srv(ib) 익절·손절 없음' },
    { pre: 'srv', tp: '', sl: '', open: 1, nm: 'srv(ib) 롱을 미리 열어 둠 → 신호 반전' },
  ];
  const ticks = mkTicks(TICKS, T_NOW, 991, 90000, 400);
  let anyEnter = 0, anyFill = 0, anyExit = 0;
  for (const CS of CASES) {
    const pre = CS.nm;
    const w = world(CS.pre, CS.tp, CS.sl, CS.open);
    const S0 = clone(w.S), before = J(S0);
    const br = browserRun(S0, w.fa, ticks);
    T(J(S0) === before, `[${pre}] 브라우저 흉내가 들어온 장부를 건드리지 않았다`);
    const sv = serverRun(ST, S0, w.fa, ticks, 0);
    T(J(S0) === before, `[${pre}] step()이 들어온 장부를 건드리지 않았다(순수)`);

    T(J(br.S) === J(sv.S), `[${pre}] 같은 입력 → 장부 S가 글자까지 같다`);
    const sd = storedDec(sv.dec).map(only), bd = br.flog.rows.map(only);
    T(J(sd) === J(bd), `[${pre}] 판단 기록이 같다 (서버 ${sd.length}줄 · 브라우저 ${bd.length}줄)`);
    T(J(sv.stRows.map(r => r.st)) === J(br.fst.map(r => r.st)), `[${pre}] 신호 상태(fst)가 같다`);
    T(sv.errs.length === 0, `[${pre}] 버린 묶음이 없다 (errs ${sv.errs.length})`);

    const bt = (sv.S.ex.bt || []), closed = (sv.S.ex.pos || []).filter(p => p.st === 'closed');
    T(J(sv.fills) === J(bt), `[${pre}] step()이 돌려준 체결이 장부의 체결과 같다 (${sv.fills.length}건)`);
    T(sv.exits.length === closed.length, `[${pre}] step()이 돌려준 청산 수(${sv.exits.length})가 장부의 닫힌 포지션 수(${closed.length})와 같다`);
    const enters = sv.dec.filter(d => d.act === 'enter').length;
    const acts = {}; for (const d of sd) acts[d.act] = (acts[d.act] || 0) + 1;
    const whyX = {}; for (const d of sv.dec) whyX[d.act] = (whyX[d.act] || 0) + 1;
    anyEnter += enters; anyFill += bt.length; anyExit += closed.length;
    console.log(`  [${pre}] 판단 ${sv.dec.length}건 ${J(whyX)} · 쌓인 줄 ${sd.length} ${J(acts)} · 봇 체결 ${bt.length}건 · 선물 청산 ${closed.length}건(${closed.map(p => p.why).join('/')}) · 봇 상태 ${(sv.S.ex.bots || []).map(b => b.st).join(',')}`);

    /* ---- 4. 끊고 이어 돌려도 같다 (50초 = 10판마다 저장·다시 읽기) ---- */
    const ch = serverRun(ST, S0, w.fa, ticks, 10);
    T(J(ch.S) === J(sv.S), `[${pre}] 10판마다 저장·다시 읽어도 장부가 같다 (저장 ${ch.saves}번)`);
    T(J(storedDec(ch.dec).map(only)) === J(sd), `[${pre}] 끊고 이어 돌려도 판단 기록이 같다`);
    T(J(ch.fills) === J(sv.fills), `[${pre}] 끊고 이어 돌려도 봇 체결이 같다`);
    T(J(ch.stRows) === J(sv.stRows), `[${pre}] 끊고 이어 돌려도 신호 상태가 같다`);
    const g = (ch.S.ex.bots || []).find(b => b.type === 'grid');
    const g2 = (sv.S.ex.bots || []).find(b => b.type === 'grid');
    T(g && J(g.state) === J(g2.state), `[${pre}] 그리드 기준(state.base·armed·cells)이 끊기지 않는다`);
    T(g && g.state.base === true, `[${pre}] 끊고 이어 돌린 뒤에도 그리드 기준이 잡혀 있다`);
    /* 1판마다 저장해도 같은지 — 가장 거칠게 끊는 경우 */
    const ch1 = serverRun(ST, S0, w.fa, ticks.slice(0, 200), 1);
    const sv1 = serverRun(ST, S0, w.fa, ticks.slice(0, 200), 0);
    T(J(ch1.S) === J(sv1.S) && J(ch1.stRows) === J(sv1.stRows), `[${pre}] 1판마다 저장·다시 읽어도 같다(앞 200판)`);
  }
  T(anyEnter > 0, `시험이 실제로 선물 진입을 냈다 (${anyEnter}건)`);
  T(anyFill > 0, `시험이 실제로 현물 봇 체결을 냈다 (${anyFill}건)`);
  T(anyExit > 0, `시험이 실제로 선물 청산을 냈다 (${anyExit}건)`);

  /* ---- 5. 시세가 없을 때·칸이 잘못됐을 때 ---- */
  {
    const w = world('t15'), S0 = clone(w.S);
    const o = ST.step(S0, w.fa, [], barsAt(T_NOW), { now: T_NOW, px: null, at: null });
    T(o.decisions.length === 0 && o.exits.length === 0, '시세가 없으면 판단·청산을 내지 않는다');
    T(o.notes.some(x => /시세가 없어/.test(x.why)), '시세가 없으면 까닭을 적는다');
    T((o.S2.ex.bots || []).every(b => b.st === 'noprice'), '시세가 60초 넘게 없으면 봇이 "가격 없음"으로 멈춘다(브라우저와 같다)');
    T(o.changed === true, '봇이 멈춘 것은 실제로 바뀐 것이다(changed)');

    const badFa = [{ who: 2, p: 't15', on: true, mg: '0', lev: '5', tp: '', sl: '' }];
    const o2 = ST.step(clone(w.S), badFa, [], barsAt(T_NOW), { now: T_NOW, px: 90000 * U, at: T_NOW });
    T(o2.decisions.length === 0 && o2.notes.some(x => /증거금/.test(x.why)), '증거금이 0이면 판정하지 않고 까닭을 적는다');
    const o3 = ST.step(clone(w.S), [{ who: 2, p: '없는프리셋', on: true, mg: '200', lev: '5', tp: '', sl: '' }], [], barsAt(T_NOW), { now: T_NOW, px: 90000 * U, at: T_NOW });
    T(o3.decisions.length === 0 && o3.notes.some(x => /프리셋/.test(x.why)), '모르는 프리셋이면 판정하지 않고 까닭을 적는다');
    const o4 = ST.step(clone(w.S), w.fa, [], {}, { now: T_NOW, px: 90000 * U, at: T_NOW });
    T(o4.decisions.length === 0 && o4.notes.some(x => /캔들/.test(x.why)), '봉이 없으면 판정하지 않고 까닭을 적는다');
    const o5 = ST.step(clone(w.S), [{ who: 2, p: 't15', on: false, mg: '200', lev: '5', tp: '', sl: '' }], [], barsAt(T_NOW), { now: T_NOW, px: 90000 * U, at: T_NOW });
    T(o5.decisions.length === 0, '꺼진 회원은 판정하지 않는다');
    let threw = false; try { ST.step(clone(w.S), w.fa, [], barsAt(T_NOW), null) } catch (e) { threw = /시각/.test(e.message) }
    T(threw, 'tk가 없으면 거부한다');
  }

  /* ---- 6. 되풀이 신호는 판단 기록을 내지 않는다 (lux_flog 규칙) ---- */
  {
    const w = world('t15'), tk = { now: T_NOW, px: 90000 * U, at: T_NOW };
    let S = clone(w.S), stRows = [], rows = [];
    for (let i = 0; i < 3; i++) {
      const o = ST.step(S, w.fa, stRows, barsAt(tk.now), { now: tk.now + i * 5000, px: tk.px, at: tk.at + i * 5000 });
      S = o.S2; stRows = mergeSt(stRows, o.st2); rows.push(...o.decisions);
    }
    T(!rows.some(r => /^이미 처리한/.test(r.why)), '"이미 처리한 신호"는 판단 기록으로 내지 않는다');
    T(rows.every(r => r.bar != null && r.member_id === 2 && r.key === [2, r.pre, r.tf, r.bar, r.src || 'bar'].join('|')), '판단 기록 열쇠 = member_id|pre|tf|bar|src');
    T(rows.every(r => J(Object.keys(r)) === J(['member_id'].concat(DEC, ['key']))), '판단 기록 칸이 lux_flog.js와 같다(+member_id·key)');
  }

  /* ---- 7. deno 쪽에서 견줄 자료 내놓기 (test/server_step.deno.ts 가 읽는다) ---- */
  {
    const w = world('srv', '0.6', '0.5'), S0 = clone(w.S);
    const bars = barsAt(T_NOW), ticks = mkTicks(12, T_NOW, 991, 90000, 0);
    let S = clone(S0), stRows = [];
    const dec = [], exits = [], fills = [];
    for (const tk of ticks) {
      const o = ST.step(S, w.fa, stRows, bars, tk);
      S = o.S2; stRows = mergeSt(stRows, o.st2);
      dec.push(...o.decisions); exits.push(...o.exits); fills.push(...o.fills);
    }
    const fx = { note: 'node test/server_step.test.js 가 만든 것. deno 쪽 시험이 읽는다.', fixedMs: T_NOW, S0, fa: w.fa, bars, ticks, want: { S, dec, exits, fills, stRows } };
    try { fs.writeFileSync(FIXTURE, J(fx)); } catch (e) { }
    T(fs.existsSync(FIXTURE), `deno 쪽에서 견줄 자료를 내놓았다 (${FIXTURE})`);
    T(fills.length > 0, 'deno 자료에 봇 체결이 들어 있다');
  }

  /* ---- 8. CPU 재기 ---- */
  {
    const arr = brBars(barsAt(T_NOW)['15m']), cfg = Sig.preset('srv');
    const w = world('t15');
    const ms = (f, k) => { const t0 = process.hrtime.bigint(); for (let i = 0; i < k; i++) f(); return Number(process.hrtime.bigint() - t0) / 1e6 / k };
    const mb = ms(() => Sig.build(arr, cfg), 200);
    const S1 = clone(w.S);
    const mt = ms(() => { const c = clone(S1); Lux.botTick(c, { now: T_NOW, px: 90000 * U, at: T_NOW }) }, 200);
    const S2 = clone(w.S);
    const msig = ms(() => { const c = clone(S2); Lux.futSig(c, arr, Object.assign({}, cfg, { who: 2, mg: 200, lev: 5, tp: 0.6, sl: 0.5 }), { now: T_NOW, px: 90000 * U, at: T_NOW }, {}, T_NOW) }, 100);
    const mchk = ms(() => Lux.check(S1), 200);
    console.log(`  CPU: build(${arr.length}봉) ${mb.toFixed(2)}ms · botTick(복사+틱) ${mt.toFixed(2)}ms · futSig(복사+build+판정) ${msig.toFixed(2)}ms · check ${mchk.toFixed(2)}ms`);
    for (const mem of [1, 5, 20]) for (const tf of [1, 3]) {
      const per = mt + mem * tf * msig;
      console.log(`  CPU 어림: 회원 ${mem} × 봉단위 ${tf} × 10판 = ${(per * 10).toFixed(0)}ms`);
    }
    T(mb > 0 && mt > 0, 'CPU 재기 값이 나왔다');
  }

  done();
})().catch(e => { console.log('실패: 시험이 터졌습니다 —', e && e.stack || e); bad++; done() });

function done() {
  unfreezeDate();
  console.log(`검사 ${n}개`);
  console.log(bad ? `실패 ${bad}건` : '전체 통과');
  process.exitCode = bad ? 1 : 0;
}
