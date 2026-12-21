/* node test/runner.test.js — (다) lux 서버 4단계 첫 조각: 러너 한 판의 **차례** 시험.
   계획서 docs/plan-server.md 5장 · 7장 4단계.

   보는 것 (지시서 그대로)
     1. 잠금을 못 잡으면 바로 끝난다(장부를 읽지도 않는다).
     2. 헤더 비밀값이 틀리면 401 (그리고 잠금을 잡지도 않는다).
     3. `ver` 가 바뀌면 장부를 다시 읽는다.
     4. 바뀐 것이 없으면 판마다 쓰지 않고, **끝에 한 번** 쓴다.
     5. 장부 쓰기가 실패하면 그 판의 판단·청산을 **안 쓴다.**
     6. Bybit 가 403 이면 **10분 쉰다**(다음 부름은 바로 skip).
     7. `retCode` 가 0 이 아니면 아무것도 쓰지 않는다.
     8. `sig_log` 는 `(bar_t,tf,preset)` 중복을 무시한다.
     9. 응답이 **짧다**(몇십 바이트).
    10. `ledger id=1` 을 건드리지 않는다. 시간대가 Asia/Manila 가 아니면 아무것도 쓰지 않는다.

   지키는 것
     - 바깥 주소를 부르지 않는다. `fetch`·DB·시계를 **전부 가짜로 꽂는다**(작업방은 Bybit·Supabase 둘 다 막혀 있다).
     - 엔진·`step.ts`·`lux_load.ts`를 고치지 않는다.
     - 실패하면 종료코드 1. */
'use strict';
const path = require('path'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const Lux = require('../lux_engine.js'), Sig = require('../lux_sig.js');

let bad = 0, n = 0;
const T = (c, m) => { n++; if (!c) { bad++; console.log('실패:', m) } };
const U = 1e6, clone = o => structuredClone(o);
const GATE = 'g'.repeat(64);                       /* 가짜 비밀값. 진짜 값은 Vault 에만 있다 */

/* ===================== 시각 묶기 (엔진의 now()·today() 글자를 고정) ===================== */
const T_NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(T_NOW); else super(...a) }
  static now() { return T_NOW }
}
globalThis.Date = FixedDate;
const unfreeze = () => { globalThis.Date = RealDate };

/* ===================== 봉 (고정 난수, 바깥 주소 없음) ===================== */
const lcg = s0 => { let s = s0 >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 } };
const r2 = v => Math.round(v * 100) / 100;
const SPAN = 900, LAST0 = Math.floor(T_NOW / 1000 / SPAN) * SPAN;
const WAVE = i => 90000 + 4000 * Math.sin(i / 90) + 700 * Math.sin(i / 2.7);
const FULL = (() => {
  const rnd = lcg(20261220), out = []; let px = 90000;
  for (let i = 0; i < 600; i++) {
    const o = px, c = WAVE(i) + (rnd() - 0.5) * 120;
    out.push({ time: LAST0 - (599 - i) * SPAN, open: r2(o), high: r2(Math.max(o, c) + rnd() * 90), low: r2(Math.min(o, c) - rnd() * 90), close: r2(c), volume: r2(40 + rnd() * 400) });
    px = c;
  }
  return out;
})();
/* Bybit 가 주는 꼴: [t(ms), o, h, l, c, v, turnover] */
const klRow = b => [String(b.time * 1000), String(b.open), String(b.high), String(b.low), String(b.close), String(b.volume), '0'];
const winAt = e => FULL.slice(Math.max(0, e - 399), e + 1);
const klineList = nowMs => {
  const s = Math.floor(nowMs / 1000), a = FULL.filter(b => b.time <= s);
  return a.slice(Math.max(0, a.length - 400)).map(klRow).reverse();   /* Bybit 는 새것이 앞이다 */
};
/* 마지막 확정 봉에 신호가 나는 400봉 창을 찾는다(sig_log 시험용) */
const SIG_END = (() => {
  for (let e = FULL.length - 1; e > 420; e--) if (Sig.build(winAt(e), Sig.preset('srv')).sideAt(winAt(e).length - 2)) return e;
  return -1;
})();

/* ===================== 가짜 fetch ===================== */
function mkFetch(o) {
  o = o || {};
  const st = { calls: 0, urls: [] };
  const f = async (url) => {
    st.calls++; st.urls.push(url);
    if (o.status403) return { status: 403, ok: false, json: async () => ({}) };
    if (o.retCode != null) return { status: 200, ok: true, json: async () => ({ retCode: o.retCode, retMsg: 'x', result: {} }) };
    if (/market\/tickers/.test(url)) {
      const px = o.px ? o.px(st.calls) : '90000.00';
      return { status: 200, ok: true, json: async () => ({ retCode: 0, result: { list: [{ symbol: 'BTCUSDT', lastPrice: px, price24hPcnt: '0.01', highPrice24h: '1', lowPrice24h: '1' }] } }) };
    }
    if (/market\/kline/.test(url)) {
      const list = o.end != null ? winAt(o.end).map(klRow).reverse() : klineList(T_NOW);
      return { status: 200, ok: true, json: async () => ({ retCode: 0, result: { list } }) };
    }
    return { status: 404, ok: false, json: async () => ({}) };
  };
  f.stat = st;
  return f;
}

/* ===================== 가짜 DB ===================== */
function mkDb(S, opt) {
  opt = opt || {};
  const db = {
    calls: [], ids: [], writes: 0, conflict: !!opt.conflict,
    led: { s: clone(S), ver: 7 },
    fauto: opt.fauto || [], stRows: [],
    dec: [], ex: [], kl: [], sig: [], runlog: [], blocks: {},
    onVer: opt.onVer || null, slPending: opt.slPending || [],
    async gate() { return opt.gate === undefined ? GATE : opt.gate },
    async takeLock(name, sec, holder) { db.calls.push('takeLock'); db.lockArgs = [name, sec, holder]; return opt.lock === false ? false : true },
    async freeLock(name) { db.calls.push('freeLock') },
    async readLedger(id) { db.calls.push('readLedger'); db.ids.push(id); if (opt.noLedger) return null; return { s: clone(db.led.s), ver: db.led.ver, eng: null } },
    async ledgerVer(id) { db.calls.push('ledgerVer'); db.ids.push(id); if (db.onVer) db.onVer(db); return db.led.ver },
    async writeLedger(id, s, fromVer, eng) {
      db.calls.push('writeLedger'); db.ids.push(id); db.lastEng = eng;
      if (db.conflict || fromVer !== db.led.ver) return null;
      db.led = { s: clone(s), ver: db.led.ver + 1 }; db.writes++; return db.led.ver;
    },
    async readFauto() { db.calls.push('readFauto'); return clone(db.fauto) },
    async readSigState() { db.calls.push('readSigState'); return clone(db.stRows) },
    async writeSigState(rows) { db.calls.push('writeSigState'); for (const r of rows) { db.stRows = db.stRows.filter(x => !(String(x.member_id) === String(r.member_id) && x.tf === r.tf)).concat([clone(r)]) } },
    async insertDecisions(rows) { db.calls.push('insertDecisions'); let k = 0; for (const r of rows) { const key = [r.member_id, r.preset, r.tf, r.bar_t, r.src].join('|'); if (db.dec.some(x => x.key === key)) continue; db.dec.push(Object.assign({ key }, r)); k++ } return k },
    async insertExits(rows) { db.calls.push('insertExits'); db.ex.push(...rows); return rows.length },
    async insertKlines(cat, tf, bars) { db.calls.push('insertKlines'); let k = 0; for (const b of bars) { const key = cat + '|' + tf + '|' + b.time; if (db.kl.some(x => x.key === key)) continue; db.kl.push({ key, cat, tf, t: b.time, c: b.close }); k++ } return k },
    async insertSigLog(rows) { db.calls.push('insertSigLog'); let k = 0; for (const r of rows) { const key = [r.bar_t, r.tf, r.preset].join('|'); if (db.sig.some(x => x.key === key)) continue; db.sig.push(Object.assign({ key, id: db.sig.length + 1 }, r)); k++ } return k },
    async sigLogPending(limit) { db.calls.push('sigLogPending'); return clone(db.slPending).slice(0, limit) },
    async updateSigLog(id, p) { db.calls.push('updateSigLog'); db.post = db.post || []; db.post.push(Object.assign({ id }, p)) },
    async insertRunLog(row) { db.calls.push('insertRunLog'); db.runlog.push(row) },
    async blockedUntil(name) { return db.blocks[name] || 0 },
    async setBlock(name, sec) { db.calls.push('setBlock'); db.blocks[name] = db.clock() + sec * 1000; db.blockSec = sec },
    async initShadowLedger(s) { db.calls.push('initShadowLedger'); if (db.shadowExists) return false; db.shadowExists = true; db.shadowS = clone(s); return true },
    async upsertFauto(rows) { db.calls.push('upsertFauto'); db.fautoInserted = (db.fautoInserted || 0) + rows.length; return rows.length },
    shadowExists: !!opt.shadowExists,
    clock: () => T_NOW,
  };
  return db;
}

/* ===================== 장부 ===================== */
/* 조용한 장부: 분할매수 봇 하나(간격 60분·첫 매수 안 함) → 판마다 lastTick 만 바뀐다 */
function quietWorld() {
  const S = Lux.seed();
  Lux.setCfg(S, { dayMaxLux: 0, botMinMin: 1 });
  Lux.botSwitch(S, true); Lux.futSwitch(S, true);
  Lux.credit(S, 1, 2e6, '시험');
  const q = Lux.quote(S, 1, 'LUX', 'tUSDT', 2e6, { btc: null, now: 1 });
  Lux.convert(S, 1, q, 2);
  const t0 = T_NOW - 5000;
  const b = Lux.botCreate(S, 1, { type: 'dca', name: '분할매수', budget: 1000 * U, intervalMin: 60, perUsdt: 100 * U, tpBp: 0, firstNow: false, trig: 'time' }, t0);
  Lux.botOn(S, 1, b, t0);
  if (!Lux.check(S)) throw new Error('시험 장부가 check 를 통과하지 못했습니다.');
  return S;
}
/* 움직이는 장부: 그리드 봇(체결이 난다) + 선물 자동매매 켠 회원 */
function activeWorld(openSide, slPct) {
  const S = Lux.seed();
  Lux.setCfg(S, { dayMaxLux: 0, botMinMin: 1 });
  Lux.botSwitch(S, true); Lux.futSwitch(S, true);
  for (const id of [1, 2]) {
    Lux.credit(S, id, 2e6, '시험');
    const q = Lux.quote(S, id, 'LUX', 'tUSDT', 2e6, { btc: null, now: 1 });
    Lux.convert(S, id, q, 2);
  }
  Lux.xfer(S, 2, 's2f', Lux.exBal(S, 2, 'spot', 'tUSDT'));
  const t0 = T_NOW - 5000;
  const g = Lux.botCreate(S, 1, { type: 'grid', name: '그리드', budget: 1000 * U, low: 86000 * U, high: 94000 * U, cells: 4, perCell: 100 * U, stopPx: 0 }, t0);
  Lux.botOn(S, 1, g, t0);
  if (openSide) Lux.futOpen(S, 2, openSide, { margin: 200 * U, lev: 5, tpPct: 0, slPct: slPct || 0, auto: 1, stk: null, tf: '15m' }, { now: t0, px: 90000 * U, at: t0 });
  if (!Lux.check(S)) throw new Error('시험 장부가 check 를 통과하지 못했습니다.');
  return S;
}
const FA = [{ member_id: '2', preset: 'srv', on: true, mg: '200', lev: '5', tp: '0.6', sl: '0.5' }];

/* ===================== 러너 한 번 돌리기 (가짜 시계) ===================== */
async function runWith(RN, MK, db, o) {
  o = o || {};
  let NOW = T_NOW; const slept = [];
  db.clock = () => NOW;
  const market = MK.makeMarket({
    fetch: o.fetch, now: () => NOW, sleep: async ms => { NOW += ms; slept.push(ms) },
    block: sec => db.setBlock(RN.BLOCK_NAME, sec),
    blocked: async () => (await db.blockedUntil(RN.BLOCK_NAME)) > NOW,
  });
  const deps = {
    db, market, now: () => NOW, sleep: async ms => { NOW += ms; slept.push(ms) },
    tzOffset: () => (o.tzOffset == null ? -480 : o.tzOffset),
    ticks: o.ticks, tickMs: o.tickMs, budgetMs: o.budgetMs,
  };
  const out = o.http
    ? await RN.handle(new Request('https://x/lux-runner', { method: 'POST', headers: o.headers || { 'x-lux-gate': GATE }, ...(o.body ? { body: o.body } : {}) }), deps)
    : await RN.runOnce(deps);
  return { out, slept, market, nowEnd: NOW, deps };
}

(async () => {
  const u = p => pathToFileURL(path.join(ROOT, 'server', 'functions', 'lux-runner', p)).href;
  let RN, MK, ST;
  try { RN = await import(u('runner.ts')); MK = await import(u('bybit.ts')); ST = await import(pathToFileURL(path.join(ROOT, 'server', 'functions', '_shared', 'step.ts')).href); await ST.ready() }
  catch (e) { T(false, '러너를 불러오지 못했습니다: ' + (e && e.stack || e)); return done() }

  /* ---- 0. 작은 함수들 ---- */
  T(RN.LEDGER_ID === 2, '러너는 섀도 장부(id=2)만 쓴다');
  T(RN.sameGate(GATE, GATE) === true, '같은 비밀값은 통과');
  T(RN.sameGate(GATE, 'g'.repeat(63)) === false, '길이가 다르면 거절');
  T(RN.sameGate(GATE, 'g'.repeat(63) + 'h') === false, '한 글자만 달라도 거절');
  T(RN.sameGate(null, GATE) === false && RN.sameGate('', '') === false, '빈 값은 거절');
  T(MK.usd6('90000.5') === 90000500000 && MK.usd6('') === 0 && MK.usd6('abc') === 0,
    'µUSDT 바꾸기가 lux_ui.js usd6() 와 같다');
  {
    const arr = FULL.slice(-5);
    const cf = MK.confirmed(arr, '15m', arr[arr.length - 1].time + 10, 5);
    T(cf.length === 4 && cf.every(b => b.time + SPAN <= arr[arr.length - 1].time + 10), '아직 안 끝난 봉은 klines 에 넣지 않는다');
  }
  {
    /* 사후 수익: 신호 봉이 **닫힌 때**부터 15·60·240분 뒤 종가 */
    const base = FULL.slice(0, 40).map((b, i) => ({ time: LAST0 - (40 - i) * SPAN, open: 100, high: 110, low: 90, close: 100 + i }));
    const row = { bar_t: base[0].time, tf: '15m', side: 1, px: base[0].close };
    const p = RN.postOf(row, base);
    T(p && p.r15 != null && p.r60 != null && p.r240 != null, '사후 수익 r15·r60·r240 이 나온다');
    T(p && p.mfe >= p.mae, 'mfe 가 mae 보다 크거나 같다');
    const pS = RN.postOf({ bar_t: base[0].time, tf: '15m', side: -1, px: base[0].close }, base);
    T(pS && pS.r60 < 0 && p.r60 > 0, '숏이면 부호가 뒤집힌다');
    T(RN.postOf({ bar_t: 1, tf: '15m', side: 1, px: 100 }, base) === null, '없는 봉이면 null');
  }

  /* ---- 1. 잠금을 못 잡으면 바로 끝 ---- */
  {
    const db = mkDb(quietWorld(), { lock: false });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({}) });
    T(out.ok === true && out.skip === 'lock', '잠금을 못 잡으면 {ok:true,skip:"lock"}');
    T(db.calls.join(',') === 'takeLock', '잠금을 못 잡으면 장부를 읽지도 쓰지도 않는다 — 부른 것: ' + db.calls.join(','));
    T(JSON.stringify(out).length < 40, '잠금 건너뛴 응답이 짧다');
  }

  /* ---- 2. 비밀값이 틀리면 401 ---- */
  {
    const db = mkDb(quietWorld());
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true, headers: { 'x-lux-gate': 'h'.repeat(64) } });
    T(out.status === 401, '비밀값이 틀리면 401 (받은 것 ' + out.status + ')');
    T(db.calls.length === 0, '401 이면 잠금을 잡지도 않는다 — ' + db.calls.join(','));
    const body = await out.text();
    T(body.length < 40, '401 응답이 짧다: ' + body);
  }
  {
    const db = mkDb(quietWorld());
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true, ticks: 2, headers: {} });
    T(out.status === 401, '헤더가 아예 없으면 401');
    T(db.calls.length === 0, '헤더가 없으면 잠금을 잡지 않는다');
  }
  {
    const db = mkDb(quietWorld());
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true, ticks: 2 });
    T(out.status === 200, '비밀값이 맞으면 200 (받은 것 ' + out.status + ')');
    const body = await out.text();
    T(body.length < 60, '보통 응답이 짧다(몇십 바이트): ' + body + ' = ' + body.length + '바이트');
    T(/"ok":true/.test(body) && !/"s":/.test(body), '응답에 장부가 들어가지 않는다');
  }

  /* ---- 3. 바뀐 것이 없으면 판마다 안 쓰고 끝에 한 번 쓴다 ---- */
  {
    const db = mkDb(quietWorld());
    const f = mkFetch({});
    const { out, slept } = await runWith(RN, MK, db, { fetch: f, ticks: 10 });
    T(out.n === 10, '10판을 돌았다 (' + out.n + ')');
    T(slept.length === 9 && slept.every(x => x === 5000), '판 사이를 5초씩 쉬었다: ' + slept.join(','));
    T(db.writes === 1, '바뀐 것이 없으면 장부를 끝에 **한 번만** 쓴다 (' + db.writes + '번)');
    const wi = db.calls.map((c, i) => [c, i]).filter(x => x[0] === 'writeLedger').map(x => x[1]);
    T(wi.length === 1 && wi[0] > db.calls.lastIndexOf('ledgerVer'), '그 한 번은 마지막 판 뒤다');
    T(db.runlog.length === 1 && db.runlog[0].ticks === 10 && db.runlog[0].wrote >= 1, 'run_log 한 줄을 적었다');
    T(db.calls[db.calls.length - 1] === 'insertRunLog' && db.calls.includes('freeLock'), '잠금을 풀고 run_log 를 적는다');
    T(db.ids.every(x => x === 2), 'ledger id=1 은 건드리지 않았다');
    T(db.kl.length > 0 && db.kl.every(k => k.cat === 'spot' && k.tf === '15m'), '확정 봉을 klines(cat=spot) 에 넣었다');
    T(f.stat.urls.every(x => /^https:\/\/api\.(bybit|bytick)\.com\/v5\/market\//.test(x)), '부른 주소는 공개 시세뿐이다');
    /* 10초 캐시: 5초 간격 10판이면 봉은 약 절반만 새로 받는다 */
    const kl = f.stat.urls.filter(x => /kline/.test(x)).length;
    T(kl >= 4 && kl <= 6, '봉은 10초 캐시로 ' + kl + '번만 받았다(10판)');
  }

  /* ---- 4. ver 가 바뀌면 다시 읽는다 ---- */
  {
    const db = mkDb(quietWorld(), {
      onVer: d => { if (d.calls.filter(c => c === 'ledgerVer').length === 3 && !d.bumped) { d.bumped = true; d.led = { s: clone(d.led.s), ver: d.led.ver + 5 } } },
    });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({}), ticks: 5 });
    const reads = db.calls.filter(c => c === 'readLedger').length;
    T(db.bumped === true, '시험이 가운데서 ver 를 바꿨다');
    T(reads >= 2, 'ver 가 바뀌면 장부를 다시 읽는다 (readLedger ' + reads + '번)');
    T(db.writes >= 1 && out.ok, '다시 읽은 뒤에도 끝에 한 번 쓴다');
  }

  /* ---- 5. 장부 쓰기가 실패하면 그 판의 판단·청산을 안 쓴다 ---- */
  let decOk = 0;
  {
    const db = mkDb(activeWorld(), { fauto: FA });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: i => String(90000 + (i % 7) * 600) }), ticks: 6 });
    decOk = db.dec.length;
    T(db.writes >= 1, '쓰기가 되면 장부가 저장된다 (' + db.writes + '번)');
    T(decOk >= 1, '쓰기가 되면 판단 기록이 들어간다 (' + decOk + '줄)');
    T(db.dec.every(d => d.ledger_id === 2 && d.eng && /^[0-9a-f]{64}:[0-9a-f]{64}$/.test(d.eng)), '판단 줄에 ledger_id=2 와 엔진 해시가 붙는다');
    T(db.dec.every(d => ['enter', 'skip', 'hold', 'exitOnly', 'none'].includes(d.act)), 'act 가 다섯 중 하나다');
  }
  {
    const db = mkDb(activeWorld(), { fauto: FA, conflict: true });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: i => String(90000 + (i % 7) * 600) }), ticks: 6 });
    T(db.writes === 0, '쓰기가 다 실패하면 장부가 저장되지 않는다');
    T(db.dec.length === 0, '장부 쓰기가 실패하면 판단 기록을 **안 쓴다** (' + db.dec.length + '줄)');
    T(db.ex.length === 0, '장부 쓰기가 실패하면 청산 기록을 안 쓴다');
    T(db.calls.filter(c => c === 'writeSigState').length === 0, '장부 쓰기가 실패하면 sig_state 도 안 쓴다');
    T(/ver 어긋남/.test(String(db.runlog[0] && db.runlog[0].err)), 'run_log.err 에 어긋남을 적는다: ' + (db.runlog[0] && db.runlog[0].err || '').slice(0, 60));
    T(out.ok === true, '그래도 200 으로 끝난다(다음 크론이 이어 간다)');
  }

  /* ---- 5-2. 청산이 나면 exit_log 에 한 줄 ---- */
  {
    const db = mkDb(activeWorld(1, 0.1), { fauto: FA });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: i => (i <= 2 ? '90000.00' : '88000.00') }), ticks: 4 });
    T(db.ex.length >= 1, '손절이 걸리면 exit_log 에 줄이 들어간다 (' + db.ex.length + '줄)');
    const e0 = db.ex[0] || {};
    T(e0.ledger_id === 2 && e0.member_id === '2' && Number.isInteger(e0.pos_id), 'exit_log 줄에 섀도 id·회원·포지션 번호가 있다');
    T(e0.src === 'tick' && typeof e0.why === 'string' && e0.why.length > 0 && e0.px > 0, '청산 줄에 사유·가격이 있다: ' + e0.why);
    T(typeof e0.pnl === 'number' && typeof e0.fee === 'number' && [1, -1].includes(e0.side), '손익·수수료·방향이 숫자다');
    T(db.ids.every(x => x === 2), 'ledger id=1 은 건드리지 않았다');
    T(db.writes >= 1 && out.ok, '청산이 난 판은 바로 장부를 쓴다');
  }

  /* ---- 6. Bybit 403 이면 10분 쉰다 ---- */
  {
    const db = mkDb(quietWorld());
    const f = mkFetch({ status403: true });
    const { out } = await runWith(RN, MK, db, { fetch: f, ticks: 10 });
    T(db.blockSec === 600, '403 이면 10분(600초) 쉬기를 적는다 (' + db.blockSec + '초)');
    T(f.stat.calls === 1, '403 을 받으면 더 부르지 않는다 (' + f.stat.calls + '번 불렀다)');
    T(out.n === 0 && db.writes === 0, '403 이면 그 판을 끝낸다 — 판 ' + out.n + ', 쓰기 ' + db.writes);
    T(/403/.test(String(db.runlog[0] && db.runlog[0].err)), 'run_log 에 403 을 남긴다');
    T(db.runlog[0].bybit_err >= 1, 'run_log.bybit_err 가 올라간다');
    /* 쉬는 중이면 다음 부름은 잠금도 잡지 않는다 */
    db.calls.length = 0;
    const r2 = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true, ticks: 10 });
    T(r2.out.status === 200, '쉬는 중에도 200 으로 답한다');
    const b2 = await r2.out.text();
    T(/"skip":"bybit"/.test(b2), '쉬는 중이면 skip:"bybit" 로 바로 끝난다: ' + b2);
    T(db.calls.length === 0, '쉬는 중이면 잠금을 잡지 않는다 — ' + db.calls.join(','));
  }

  /* ---- 7. retCode 가 0 이 아니면 아무것도 쓰지 않는다 ---- */
  {
    const db = mkDb(activeWorld(), { fauto: FA });
    const f = mkFetch({ retCode: 10001 });
    const { out } = await runWith(RN, MK, db, { fetch: f, ticks: 3 });
    T(db.writes === 0 && db.dec.length === 0 && db.kl.length === 0, 'retCode 가 0 이 아니면 장부·판단·봉을 쓰지 않는다');
    T(out.n === 0, '판정한 판이 없다 (' + out.n + ')');
    T(db.runlog[0].bybit_err >= 3, '실패를 bybit_err 로 센다 (' + db.runlog[0].bybit_err + ')');
    T(f.stat.urls.filter(x => /bytick/.test(x)).length >= 1, '세 번 실패하면 예비 주소(api.bytick.com)를 한 번 쓴다');
  }

  /* ---- 8. sig_log — 최근 3봉, (bar_t,tf,preset) 중복 무시, 사후 수익 채우기 ---- */
  {
    T(SIG_END > 0, '마지막 확정 봉에 신호가 나는 창을 찾았다 (e=' + SIG_END + ')');
    const w = winAt(SIG_END), b = Sig.build(w, Sig.preset('srv'));
    let want = 0; for (let i = w.length - 2; i >= w.length - 4; i--) if (b.sideAt(i)) want++;
    const db = mkDb(quietWorld());
    await runWith(RN, MK, db, { fetch: mkFetch({ end: SIG_END }), ticks: 3 });
    T(db.sig.length === want && want >= 1, 'sig_log 에 최근 확정 3봉의 신호만 들어간다 (넣은 것 ' + db.sig.length + ', 바라는 것 ' + want + ')');
    T(db.sig.every(r => r.tf === '15m' && r.preset === 'srv' && r.side !== 0 && r.px > 0), 'sig_log 줄에 봉 단위·프리셋·방향·가격이 있다');
    T(db.sig.every(r => r.bar_t + SPAN <= Math.floor(T_NOW / 1000)), '아직 안 끝난 봉은 sig_log 에 넣지 않는다');
    const before = db.sig.map(r => r.key).join(',');
    await runWith(RN, MK, db, { fetch: mkFetch({ end: SIG_END }), ticks: 3 });
    T(db.sig.map(r => r.key).join(',') === before, '같은 (bar_t,tf,preset) 은 중복으로 쌓이지 않는다 (' + db.sig.length + '줄)');
    T(db.calls.filter(c => c === 'sigLogPending').length === 2, '러너 한 번에 신호로그를 한 번만 돌린다(1분에 한 번)');
  }
  {
    /* 지난 줄의 사후 수익 채우기 */
    const old = FULL[FULL.length - 40];
    const db = mkDb(quietWorld(), { slPending: [{ id: 11, bar_t: old.time, tf: '15m', preset: 'srv', side: 1, px: old.close }] });
    await runWith(RN, MK, db, { fetch: mkFetch({}), ticks: 2 });
    T(db.post && db.post.length === 1 && db.post[0].id === 11, '지난 sig_log 줄의 사후 수익을 채운다');
    T(db.post && db.post[0].r15 != null && db.post[0].mfe != null, 'r15 와 mfe 가 채워진다');
  }

  /* ---- 9. 시간대가 Asia/Manila 가 아니면 아무것도 쓰지 않는다 ---- */
  {
    const db = mkDb(quietWorld(), { fauto: FA });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({}), ticks: 3, tzOffset: 0 });
    T(out.ok === false && out.err === 'tz', '시간대가 UTC 면 ok:false, err:"tz"');
    T(db.calls.filter(c => c !== 'insertRunLog').length === 0, '시간대가 틀리면 잠금도 안 잡고 아무것도 안 쓴다 — ' + db.calls.join(','));
    T(/Asia\/Manila/.test(String(db.runlog[0].err)), 'run_log 에 까닭을 남긴다');
    T(RN.TZ_OFFSET === -480, 'Asia/Manila = UTC+8 → offset -480');
  }

  /* ---- 10. 50초 예산을 넘지 않는다 ---- */
  {
    const db = mkDb(quietWorld());
    const { out, nowEnd } = await runWith(RN, MK, db, { fetch: mkFetch({}), ticks: 30 });
    T(nowEnd - T_NOW <= 55000, '예산(50초)을 크게 넘지 않는다 (' + (nowEnd - T_NOW) + 'ms)');
    T(out.n <= 11, '판 수가 11을 넘지 않는다 (' + out.n + ')');
  }

  /* ---- 11. 공개 시세 말고 다른 주소는 못 부른다 ---- */
  {
    let threw = '';
    const m = MK.makeMarket({ fetch: async () => ({ status: 200, ok: true, json: async () => ({}) }), now: () => T_NOW, sleep: async () => {} });
    try { await m.bars('99y') } catch (e) { threw = String(e.message) }
    T(/모르는 봉 단위/.test(threw), '모르는 봉 단위는 거절한다: ' + threw);
  }

  /* ---- 12. shadow_init ---- */
  /* A. 처음 — id=2 없을 때 → {ok:true,already:false,created:1} */
  {
    const db = mkDb(quietWorld());
    const r = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true,
      body: JSON.stringify({ action: 'shadow_init', s: {}, fauto: [{ member_id: 'L001', preset: 'srv', on: true, mg: '200', lev: '5', tp: '0.6', sl: '0.5' }] }) });
    const j = await r.out.clone().json();
    T(r.out.status === 200 && j.ok === true && j.already === false && j.created === 1 && j.fauto === 1,
      'shadow_init 처음: {ok:true,already:false,created:1,fauto:1}: ' + JSON.stringify(j));
  }
  /* B. 두 번째 — 이미 있으면 → {ok:true,already:true,created:0} */
  {
    const db = mkDb(quietWorld(), { shadowExists: true });
    const r = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true,
      body: JSON.stringify({ action: 'shadow_init' }) });
    const j = await r.out.clone().json();
    T(r.out.status === 200 && j.ok === true && j.already === true && j.created === 0,
      'shadow_init 두 번째: {ok:true,already:true,created:0}: ' + JSON.stringify(j));
  }
  /* C. gate 틀리면 shadow_init 도 401 */
  {
    const db = mkDb(quietWorld());
    const r = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true,
      headers: { 'x-lux-gate': 'h'.repeat(64) },
      body: JSON.stringify({ action: 'shadow_init' }) });
    T(r.out.status === 401, 'gate 틀리면 shadow_init 도 401: ' + r.out.status);
  }
  /* D. no_shadow 블록 — id=2 없어서 블록 등록, 두 번째 호출은 run_log 없이 skip */
  {
    const db = mkDb(quietWorld(), { noLedger: true });
    await runWith(RN, MK, db, { fetch: mkFetch({}) });                          /* 첫 호출: 블록 등록 */
    const r2 = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true });   /* 블록 중 호출 */
    const j2 = await r2.out.text();
    T(/"skip":"no_shadow"/.test(j2) && db.runlog.length === 1,
      'no_shadow 블록이면 run_log 추가 없이 skip:"no_shadow": ' + j2 + ' / runlog=' + db.runlog.length);
  }

  done();
})().catch(e => { console.log('실패: 시험이 터졌습니다 —', e && e.stack || e); bad++; done() });

function done() {
  unfreeze();
  console.log(`검사 ${n}개`);
  console.log(bad ? `실패 ${bad}건` : '전체 통과');
  process.exitCode = bad ? 1 : 0;
}
