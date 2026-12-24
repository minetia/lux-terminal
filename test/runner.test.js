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
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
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
let DBN = 0;
function mkDb(S, opt) {
  opt = opt || {};
  const sn = ++DBN;                                  /* ua 가 시험마다 다르게(러너의 "할 일 없음" 기억이 섞이지 않게) */
  const sameMem = (a, b) => String(a) === String(b);
  const db = {
    calls: [], ids: [], wIds: [], headIds: [], writes: 0, writes1: 0, conflict: !!opt.conflict, conflictLeft: opt.conflictOnce ? 1 : 0,
    led: { s: clone(S), ver: 7 },
    /* 진짜 장부 id=1 (v19). opt.real 이 없으면 id=1 은 없다 */
    led1: opt.real ? { s: clone(opt.real), ver: 3 } : null,
    nMode: 0, nHead: 0,
    /* v20: lux.cmd · lux.semi_used · lux.pulse 가짜 */
    cmd: [], semi: [], pulse: { sv: 0, vis: null }, txLog: [],
    stThrowLeft: opt.stThrowOnce ? 1 : 0, commitThrowLeft: opt.commitThrowOnce ? 1 : 0,
    modeNow() {
      db.nMode++;
      const m = typeof opt.mode === 'function' ? opt.mode(db.nMode, db) : opt.mode;
      if (m instanceof Error) throw m;
      return m == null ? null : clone(m);
    },
    L(id) { return id === 1 ? db.led1 : (opt.noLedger ? null : db.led) },
    ua(id) { const l = db.L(id); return l ? 'u' + sn + '-' + id + '-' + l.ver : null },
    /* lux_cmd_put 흉내: 같은 req 면 기존 줄 그대로(유일) */
    put(req, member_id, kind, arg, adm) {
      if (db.cmd.some(c => c.req === req)) return false;
      db.cmd.push({ id: db.cmd.length + 1, req, member_id, kind, arg: clone(arg || {}), st: 'wait', at: db.clock(), res: null, ver: null, adm: adm === true });
      return true;
    },
    cmdOf(req) { return db.cmd.find(c => c.req === req) },
    /* v20 tickHead: ledger ver·ua + srv_mode + 대기 명령 수 — 쿼리 한 번 */
    async tickHead(id) {
      db.calls.push('tickHead'); db.headIds.push(id); db.nHead++;
      if (db.onVer) db.onVer(db);
      if (opt.onHead) opt.onHead(db.nHead, db);
      let m = null; try { m = db.modeNow() } catch (_e) { m = null }
      const l = db.L(id);
      return { ver: l ? l.ver : null, ua: db.ua(id), mode: m ? { on: m.on, at: m.at, seq: m.seq || 0 } : null, nCmd: db.cmd.filter(c => c.st === 'wait').length };
    },
    async takeCmds(limit) {
      db.calls.push('takeCmds');
      return db.cmd.filter(c => c.st === 'wait').sort((a, b) => a.id - b.id).slice(0, limit)
        .map(c => ({ id: c.id, req: c.req, member_id: c.member_id, kind: c.kind, arg: clone(c.arg), at: c.at, adm: c.adm === true }));
    },
    async semiSeen(rows) { db.calls.push('semiSeen'); return rows.filter(r => db.semi.some(x => sameMem(x.member_id, r.member_id) && x.key === r.key)).map(r => r.member_id + '|' + r.key) },
    _fauto(rows) { for (const f of rows || []) { db.fauto = db.fauto.filter(x => !sameMem(x.member_id, f.member_id)).concat([clone(f)]) } },
    _cmds(list, ver) { for (const d of list || []) { const c = db.cmd.find(x => x.id === d.id && x.st === 'wait'); if (c) { c.st = d.st; c.res = clone(d.res); c.ver = ver } } },
    _dec(rows) { let k = 0; for (const r of rows) { const key = [r.member_id, r.preset, r.tf, r.bar_t, r.src].join('|'); if (db.dec.some(x => x.key === key)) continue; db.dec.push(Object.assign({ key }, r)); k++ } return k },
    _st(rows) { for (const r of rows) { db.stRows = db.stRows.filter(x => !(String(x.member_id) === String(r.member_id) && x.tf === r.tf)).concat([clone(r)]) } },
    /* v20 한 트랜잭션: 하나라도 던지면 아무것도 안 들어간다. ver 어긋남이면 null */
    async writeLedgerTx(w) {
      db.calls.push('writeLedgerTx'); db.ids.push(w.id); db.wIds.push(w.id); db.lastEng = w.eng;
      const L = db.L(w.id);
      if (w.id !== 1 && db.conflictLeft > 0) { db.conflictLeft--; return null }
      if (!L || (w.id !== 1 && db.conflict) || w.fromVer !== L.ver) return null;
      if (db.stThrowLeft > 0 && w.st.length) { db.stThrowLeft--; throw new Error('sig_state 쓰기 실패(가짜) — 통째로 되돌림') }
      for (const r of w.semi || []) if (db.semi.some(x => sameMem(x.member_id, r.member_id) && x.key === r.key)) throw new Error('semi_used 유일 위반(가짜) — 통째로 되돌림');
      const nv = L.ver + 1;
      if (w.id === 1) { db.led1 = { s: clone(w.s), ver: nv }; db.writes1++ } else { db.led = { s: clone(w.s), ver: nv }; db.writes++ }
      const nd = db._dec(w.dec || []);
      db.ex.push(...(w.ex || []));
      db._st(w.st || []);
      db._cmds(w.cmds, nv);
      for (const r of w.semi || []) db.semi.push(clone(r));
      db._fauto(w.fauto);
      if (w.vis !== db.pulse.vis) { db.pulse.sv++; db.pulse.vis = w.vis }
      db.txLog.push({ id: w.id, ver: nv, cmds: (w.cmds || []).map(c => c.id), dec: nd, st: (w.st || []).length, semi: (w.semi || []).length, fauto: (w.fauto || []).length });
      if (db.commitThrowLeft > 0) { db.commitThrowLeft--; throw new Error('접속 끊김(가짜) — 커밋은 됐음') }
      return { ver: nv, sv: db.pulse.sv };
    },
    async finishCmds(w) {
      db.calls.push('finishCmds');
      const L = db.L(w.id);
      if (!L || L.ver !== w.fromVer) return null;
      db._cmds(w.cmds, L.ver); db._fauto(w.fauto);
      return L.ver;
    },
    async expireCmds(sec) {
      db.calls.push('expireCmds'); let k = 0;
      for (const c of db.cmd) if (c.st === 'wait' && c.at < db.clock() - sec * 1000) { c.st = 'expired'; c.res = { msg: '시간이 지나 처리하지 않았습니다 — 다시 보내 주세요' }; k++ }
      return k;
    },
    async bumpSv() { db.calls.push('bumpSv'); return ++db.pulse.sv },
    fauto: opt.fauto || [], stRows: [],
    dec: [], ex: [], kl: [], sig: [], runlog: [], blocks: {},
    onVer: opt.onVer || null, slPending: opt.slPending || [],
    async gate() { return opt.gate === undefined ? GATE : opt.gate },
    async takeLock(name, sec, holder) { db.calls.push('takeLock'); db.lockArgs = [name, sec, holder]; return opt.lock === false ? false : true },
    async freeLock(name) { db.calls.push('freeLock') },
    async readLedger(id) {
      db.calls.push('readLedger'); db.ids.push(id);
      if (id === 1) return db.led1 ? { s: clone(db.led1.s), ver: db.led1.ver, eng: null } : null;
      if (opt.noLedger) return null; return { s: clone(db.led.s), ver: db.led.ver, eng: null };
    },
    async readFauto() { db.calls.push('readFauto'); return clone(db.fauto) },
    async readSigState() { db.calls.push('readSigState'); return clone(db.stRows) },
    async insertKlines(cat, tf, bars) { db.calls.push('insertKlines'); let k = 0; for (const b of bars) { const key = cat + '|' + tf + '|' + b.time; if (db.kl.some(x => x.key === key)) continue; db.kl.push({ key, cat, tf, t: b.time, c: b.close }); k++ } return k },
    async insertSigLog(rows) { db.calls.push('insertSigLog'); let k = 0; for (const r of rows) { const key = [r.bar_t, r.tf, r.preset].join('|'); if (db.sig.some(x => x.key === key)) continue; db.sig.push(Object.assign({ key, id: db.sig.length + 1 }, r)); k++ } return k },
    async sigLogPending(limit) { db.calls.push('sigLogPending'); return clone(db.slPending).slice(0, limit) },
    async updateSigLog(id, p) { db.calls.push('updateSigLog'); db.post = db.post || []; db.post.push(Object.assign({ id }, p)) },
    async insertRunLog(row) { db.calls.push('insertRunLog'); db.runlog.push(row) },
    async blockedUntil(name) { return db.blocks[name] || 0 },
    async setBlock(name, sec) { db.calls.push('setBlock'); db.blocks[name] = db.clock() + sec * 1000; db.blockSec = sec },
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
const botsOff = w => { Lux.botSwitch(w, false); return w };
const FA = [{ member_id: '2', preset: 'srv', on: true, mg: '200', lev: '5', tp: '0.6', sl: '0.5' }];

/* ===================== 러너 한 번 돌리기 (가짜 시계) ===================== */
async function runWith(RN, MK, db, o) {
  o = o || {};
  let NOW = o.start == null ? T_NOW : o.start; const slept = [];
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
  /* 배포와 같은 꼴로 불러온다(12-24): runner.ts 는 './_shared/…' 를 부른다(12-22 2316ad9 부터, 배포본 v26 도 그 꼴 —
     배포 폴더는 lux-runner/_shared/ 에 server/functions/_shared 를 복사해 넣는다). 저장소에는 _shared 가 한 단계 위라서
     그대로 부르면 못 찾는다 → 임시 폴더에 lux-runner/*.ts + lux-runner/_shared/*.ts 를 복사해 그것을 부른다(파일은 고치지 않고 복사만). */
  const DEP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'lux-runner-'));
  fs.mkdirSync(path.join(DEP, 'lux-runner', '_shared'), { recursive: true });
  for (const [from, to] of [[['server', 'functions', 'lux-runner'], ['lux-runner']], [['server', 'functions', '_shared'], ['lux-runner', '_shared']]])
    for (const f of fs.readdirSync(path.join(ROOT, ...from))) if (f.endsWith('.ts')) fs.copyFileSync(path.join(ROOT, ...from, f), path.join(DEP, ...to, f));
  process.on('exit', () => { try { fs.rmSync(DEP, { recursive: true, force: true }) } catch (e) {} });
  const u = p => pathToFileURL(path.join(DEP, 'lux-runner', p)).href;
  let RN, MK, ST;
  try { RN = await import(u('runner.ts')); MK = await import(u('bybit.ts')); ST = await import(u('_shared/step.ts')); await ST.ready() }
  catch (e) { T(false, '러너를 불러오지 못했습니다: ' + (e && e.stack || e)); return done() }

  /* ---- 0. 작은 함수들 ---- */
  /* v19: 스위치(lux.srv_mode)가 꺼져 있거나 못 읽으면 섀도(id=2)만 — 아래 13번에서 실제 동작을 본다 */
  T(RN.LEDGER_ID === 2 && RN.REAL_ID === 1, '섀도 id=2, 진짜 id=1 상수');
  T(RN.GRACE_MS === 300000, '전환 대기 GRACE_MS = 5분');
  T(RN.pickLedger(null, T_NOW).id === 2, '스위치를 못 읽으면 id=2');
  T(RN.pickLedger({ on: false, at: 0 }, T_NOW).id === 2, '스위치 꺼짐이면 id=2');
  T(RN.pickLedger({ on: true, at: T_NOW - 180000 }, T_NOW).id === 0, '켠 지 3분이면 아무 장부도 안 씀');
  T(RN.pickLedger({ on: true, at: T_NOW - 300000 }, T_NOW).id === 1, '켠 지 딱 5분이면 id=1');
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
    const wi = db.calls.map((c, i) => [c, i]).filter(x => x[0] === 'writeLedgerTx').map(x => x[1]);
    T(wi.length === 1 && wi[0] > db.calls.lastIndexOf('tickHead'), '그 한 번은 마지막 판 뒤다');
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
      onVer: d => { if (d.calls.filter(c => c === 'tickHead').length === 3 && !d.bumped) { d.bumped = true; d.led = { s: clone(d.led.s), ver: d.led.ver + 5 } } },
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
    T(db.stRows.length === 0, '장부 쓰기가 실패하면 sig_state 도 안 쓴다');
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

  /* ---- 12. shadow_init (v20: HTTP 길을 닫았다 — SQL lux_adm_shadow 로. 자세한 것은 R-7) ---- */
  /* A. 비밀값이 맞아도 shadow_init 은 404, 장부를 만들지 않는다 */
  {
    const db = mkDb(quietWorld(), { noLedger: true });
    const r = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true,
      body: JSON.stringify({ action: 'shadow_init', s: {}, fauto: [{ member_id: '1', preset: 'srv', on: true, mg: '200', lev: '5', tp: '0.6', sl: '0.5' }] }) });
    const j = await r.out.clone().json();
    T(r.out.status === 404 && j.ok === false && db.calls.length === 0,
      'shadow_init 은 404 이고 DB 를 건드리지 않는다: ' + r.out.status + ' ' + JSON.stringify(j) + ' / ' + db.calls.join(','));
  }
  /* B. 응답이 짧고 장부·fauto 가 들어가지 않는다 */
  {
    const db = mkDb(quietWorld());
    const r = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true,
      body: JSON.stringify({ action: 'shadow_init' }) });
    const t = await r.out.text();
    T(r.out.status === 404 && t.length < 40 && db.fauto.length === 0 && db.writes === 0,
      'shadow_init 두 번째도 404, 짧은 답: ' + t);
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

  /* ---- 13. v19 장부 고르기 (lux.srv_mode) ---- */
  const ON6 = { on: true, at: T_NOW - 6 * 60000 }, ON3 = { on: true, at: T_NOW - 3 * 60000 }, OFF = { on: false, at: T_NOW - 3600000 };
  const pxMove = i => String(90000 + (i % 7) * 600);
  /* A. 못 읽음(null) → id=2 만 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld() });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 3 });
    T(out.led === 2 && db.ids.every(x => x === 2) && db.writes1 === 0, '스위치 못 읽음 → id=2 만 (led=' + out.led + ', ids=' + [...new Set(db.ids)] + ')');
  }
  /* A-2. 읽다 오류 → id=2 만 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld(), mode: () => new Error('표 없음') });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 3 });
    T(out.led === 2 && db.ids.every(x => x === 2) && db.writes1 === 0, '스위치 읽기 오류 → id=2 만');
  }
  /* B. 꺼짐 → id=2 만 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld(), mode: OFF });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 3 });
    T(out.led === 2 && db.ids.every(x => x === 2) && db.writes1 === 0 && db.writes >= 1, '스위치 꺼짐 → id=2 만 쓴다');
  }
  /* C. 켠 지 3분 → 아무 장부도 판정·쓰기 안 함, 신호로그만, err 에 전환 대기 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld(), mode: ON3 });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ end: SIG_END }), ticks: 3 });
    T(out.led === 0 && out.n === 0, '켠 지 3분 → led=0, 판정 0 (n=' + out.n + ')');
    T(!db.calls.includes('readLedger') && !db.calls.includes('writeLedgerTx') && db.dec.length === 0 && db.ex.length === 0 && db.stRows.length === 0,
      '켠 지 3분 → 장부를 읽지도 쓰지도 않는다 — ' + db.calls.join(','));
    T(db.calls.includes('insertSigLog') && db.sig.length >= 1, '전환 대기 중에도 신호로그는 적는다 (' + db.sig.length + '줄)');
    T(/전환 대기 120초/.test(String(db.runlog[0] && db.runlog[0].err)), 'run_log.err 에 전환 대기 n초: ' + (db.runlog[0] && db.runlog[0].err));
  }
  /* D. 켠 지 6분 → id=1 만, id=2 안 씀, 현물 봇(botTick) 돎(v24) */
  {
    const real = activeWorld();
    const db = mkDb(activeWorld(), { fauto: FA, real, mode: ON6 });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 6 });
    T(out.led === 1, '켠 지 6분 → led=1');
    T(!db.ids.includes(2) && db.writes === 0, 'id=1 을 돌릴 때 id=2 는 읽지도 쓰지도 않는다 — ids ' + [...new Set(db.ids)]);
    T(db.writes1 >= 1 && db.wIds.every(x => x === 1), 'id=1 장부를 썼다 (' + db.writes1 + '번)');
    T(real.ex.cfg.botOn === true && real.ex.bots.some(b => b.st === 'on'), '(시험 확인) id=1 장부에 현물 봇이 켜져 있다');
    T(Number.isInteger(db.led1.s.ex.botRunAt), 'v24: id=1 에서도 현물 봇 botTick 이 돈다 (botRunAt ' + db.led1.s.ex.botRunAt + ')');
    T(db.led1.s.ex.bots.some(b => b.st === 'on' && b.lastTick > 0), 'v24: id=1 현물 봇이 판마다 lastTick 을 올린다');
    T(db.dec.length >= 1 && db.dec.every(x => x.ledger_id === 1), '판단 기록 ledger_id=1 (' + db.dec.length + '줄)');
    T(Number.isInteger(db.runlog[0].bot_fills), 'run_log.bot_fills 숫자');
    /* 같은 장부를 섀도로 돌리면 봇이 돈다(위 확인이 헛것이 아님을 보인다) */
    const db2 = mkDb(activeWorld(), { fauto: FA, mode: OFF });
    await runWith(RN, MK, db2, { fetch: mkFetch({ px: pxMove }), ticks: 6 });
    T(Number.isInteger(db2.led.s.ex.botRunAt), '(대조) id=2 에서는 현물 봇이 돈다');
  }
  /* D-2. 청산 줄도 ledger_id=1 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld(1, 0.1), mode: ON6 });
    await runWith(RN, MK, db, { fetch: mkFetch({ px: i => (i <= 2 ? '90000.00' : '88000.00') }), ticks: 4 });
    T(db.ex.length >= 1 && db.ex.every(x => x.ledger_id === 1), 'exit_log ledger_id=1 (' + db.ex.length + '줄)');
  }
  /* E. 돌다가 꺼짐으로 바뀌면 그 판부터 판정·쓰기 멈춤 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld(), mode: k => (k <= 3 ? ON6 : OFF) });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 6 });
    const mi = db.calls.map((c, i) => [c, i]).filter(x => x[0] === 'tickHead').map(x => x[1]);
    const after = db.calls.slice(mi[3] || 0);
    T(out.n === 3, '꺼짐을 본 판부터 판정하지 않는다 (판 ' + out.n + ', 바라는 것 3)');
    T(mi.length === 4, '판마다 스위치를 다시 읽고, 바뀐 뒤엔 더 읽지 않는다 (' + mi.length + '번)');
    T(after.filter(c => c === 'tickHead').length === 1 && after.filter(c => c === 'writeLedgerTx').length <= 1,
      '바뀐 뒤엔 새 판정 없이 들고 있던 것만 한 번 정리 — ' + after.join(','));
    T(!db.ids.includes(2) && db.writes === 0, '같은 호출에서 id=2 로 갈아타지 않는다');
    T(/전환/.test(String(db.runlog[0].err)), 'run_log.err 에 전환 감지를 적는다: ' + db.runlog[0].err);
  }
  /* E-2. 돌다가 스위치 읽기가 한 번 실패해도 id=1 쓰기 멈춤(안전 쪽) */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld(), mode: k => (k === 3 ? new Error('끊김') : ON6) });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 6 });
    T(out.n === 2 && db.nMode === 3, '스위치 읽기 실패 한 번이면 그 판부터 id=1 멈춤 (판 ' + out.n + ')');
  }
  /* F. id=1 이 없으면 아무것도 쓰지 않고 no_shadow 블록도 안 건다 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, mode: ON6 });
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 3 });
    T(!db.calls.includes('writeLedgerTx') && db.dec.length === 0 && !db.ids.includes(2), 'id=1 없음 → 장부 쓰기 0, id=2 로 가지 않음');
    T(/id 1 장부 없음 — 서버 장부로 옮기기를 먼저/.test(String(db.runlog[0].err)), 'run_log.err: ' + db.runlog[0].err);
    T(db.blocks.no_shadow === undefined, 'id=1 없음으로는 no_shadow 블록을 걸지 않는다');
    T(out.led === 1, '응답 led=1 (고른 장부)');
  }
  /* G. no_shadow 블록은 id=2 전용 — 걸려 있어도 id=1 은 돈다 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld(), mode: ON6 });
    db.blocks.no_shadow = T_NOW + 3600000;
    const r = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 2, http: true });
    const j = await r.out.json();
    T(j.led === 1 && db.writes1 >= 1, 'no_shadow 블록 중에도 id=1 은 돈다: ' + JSON.stringify(j));
    const db2 = mkDb(activeWorld(), { fauto: FA, mode: OFF });
    db2.blocks.no_shadow = T_NOW + 3600000;
    const r2 = await runWith(RN, MK, db2, { fetch: mkFetch({}), ticks: 2, http: true });
    const j2 = await r2.out.json();
    T(j2.skip === 'no_shadow' && db2.runlog.length === 0 && !db2.calls.includes('readLedger'), '꺼짐 + no_shadow 블록이면 그대로 skip: ' + JSON.stringify(j2));
  }
  /* H. d.ledgerId 가 주어지면 그것이 먼저 */
  {
    const db = mkDb(activeWorld(), { fauto: FA, real: activeWorld(), mode: ON6 });
    let NOW = T_NOW;
    const market = MK.makeMarket({ fetch: mkFetch({ px: pxMove }), now: () => NOW, sleep: async ms => { NOW += ms } });
    const out = await RN.runOnce({ db, market, now: () => NOW, sleep: async ms => { NOW += ms }, tzOffset: () => -480, ticks: 2, ledgerId: 2 });
    T(out.led === 2 && db.ids.every(x => x === 2) && !db.headIds.includes(1), 'ledgerId=2 를 주면 스위치를 보지 않고 id=2');
  }

  /* ---- 14. step 여섯째 인자 {spot:false} ---- */
  {
    const S = activeWorld();
    const tk = { now: T_NOW, px: 90000 * U, at: T_NOW };
    const a = ST.step(S, [], [], {}, tk), b = ST.step(S, [], [], {}, tk, { spot: false }), c = ST.step(S, [], [], {}, tk, { spot: true });
    T(a.ran.includes('botTick') && c.ran.includes('botTick'), '기본·spot:true 는 현물 봇을 돈다: ' + a.ran);
    T(!b.ran.includes('botTick') && b.S2.ex.botRunAt === undefined, 'spot:false 면 현물 봇을 건너뛴다: ' + b.ran);
  }

  /* ---- 15. 장부 쓰기가 ver 어긋남이면 신호 상태도 DB 에서 다시 읽는다 (설계 3-3 틈) ---- */
  {
    const run = async (opt) => {
      const db = mkDb(activeWorld(), Object.assign({ fauto: FA }, opt));
      /* 시계를 신호 창의 마지막(진행 중) 봉 시작 + 20초로 — 그래야 신호가 묵지 않는다 */
      await runWith(RN, MK, db, { fetch: mkFetch({ end: SIG_END }), ticks: 3, start: FULL[SIG_END].time * 1000 + 20000 });
      return db;
    };
    const base = await run({});
    const hit = await run({ conflictOnce: true });
    const enters = db => db.dec.filter(x => x.act === 'enter').length;
    const opens = db => (db.led.s.ex.pos || []).filter(p => p.st === 'open' && p.who === 2).length;
    T(hit.calls.filter(c => c === 'readSigState').length >= 2, '어긋난 뒤 sig_state 를 DB 에서 다시 읽는다 (' + hit.calls.filter(c => c === 'readSigState').length + '번)');
    T(/ver 어긋남 1번/.test(String(hit.runlog[0].err)), '어긋남 1번을 적었다');
    T(enters(base) >= 1, '(시험 확인) 어긋남이 없으면 이 창에서 진입한다 (' + enters(base) + ')');
    T(enters(hit) === enters(base) && opens(hit) === opens(base), '첫 쓰기가 어긋나도 그 신호의 진입이 사라지지 않는다 (진입 ' + enters(hit) + '/' + enters(base) + ', 열린 포지션 ' + opens(hit) + '/' + opens(base) + ')');
  }

  /* ===================== v20 (계획서 §8 R-1 ~ R-7) ===================== */
  const SIG_START = FULL[SIG_END].time * 1000 + 20000;      /* 신호 창의 진행 중 봉 시작 + 20초 */
  const enters2 = db => db.dec.filter(x => x.act === 'enter' && String(x.member_id) === '2').length;
  const posOf = (s, who) => ((s && s.ex && s.ex.pos) || []).filter(p => p.who === who);
  const stHas = (db, who, tf) => db.stRows.some(r => String(r.member_id) === String(who) && r.tf === tf);
  const sigRun = async (opt, ticks) => {
    const db = mkDb(activeWorld(), Object.assign({ fauto: FA }, opt));
    const r = await runWith(RN, MK, db, { fetch: mkFetch({ end: SIG_END }), ticks: ticks || 3, start: SIG_START });
    return Object.assign(db, { out: r.out });
  };

  /* ---- R-1. 장부 쓰기 성공 + sig_state 쓰기 던짐 → 통째 되돌림, 다음 판에 진입 하나 ---- */
  {
    const base = await sigRun({});
    T(enters2(base) === 1 && stHas(base, 2, '15m'), '(R-1 시험 확인) 던짐이 없으면 진입 1 + sig_state 2|15m 이 남는다 (진입 ' + enters2(base) + ')');
    const db = await sigRun({ stThrowOnce: true });
    const opens = posOf(db.led.s, 2).filter(p => p.st === 'open').length;
    T(enters2(db) === 1, 'R-1 sig_state 쓰기가 던져도 진입 기록은 정확히 1줄 (' + enters2(db) + ')');
    T(opens === 1 && posOf(db.led.s, 2).length === 1, 'R-1 열린 포지션 정확히 1개(사라지지도 두 번도 아님) (' + opens + ')');
    T(stHas(db, 2, '15m'), 'R-1 장부에 진입이 있으면 sig_state 에도 그 신호가 처리됨으로 남는다(어긋남 없음)');
    T(db.txLog.length >= 1 && db.txLog.every(t => !db.calls.includes('writeSigState')), 'R-1 sig_state 는 장부와 한 트랜잭션(writeLedgerTx)으로만 쓴다');
  }

  /* ---- R-2. writeLedgerTx null → stRows 를 DB 값으로 되돌리고 다음 판 진입이 살아남 ---- */
  {
    const db = await sigRun({ conflictOnce: true });
    T(db.calls.filter(c => c === 'writeLedgerTx').length >= 2, 'R-2 어긋난 뒤 다시 writeLedgerTx 로 쓴다 (' + db.calls.filter(c => c === 'writeLedgerTx').length + '번)');
    T(db.calls.filter(c => c === 'readSigState').length >= 2, 'R-2 null 뒤 sig_state 를 DB 에서 다시 읽는다');
    T(enters2(db) === 1 && posOf(db.led.s, 2).filter(p => p.st === 'open').length === 1, 'R-2 다음 판 진입이 살아남는다 (진입 ' + enters2(db) + ')');
    T(stHas(db, 2, '15m') && db.txLog.length >= 1 && db.txLog[0].st >= 1, 'R-2 진입과 sig_state 가 같은 트랜잭션에 들어갔다');
  }

  /* ---- R-3. writeLedgerTx 던짐(커밋 여부 모름) → 그 판 종료, 다음 판에서 S·ver·st 다시 읽음 ---- */
  {
    const db = await sigRun({ commitThrowOnce: true }, 4);
    const reads = db.calls.filter(c => c === 'readLedger').length;
    T(reads >= 2, 'R-3 던진 뒤 장부를 다시 읽는다 (readLedger ' + reads + '번)');
    T(db.calls.filter(c => c === 'readSigState').length >= 2, 'R-3 던진 뒤 sig_state 도 다시 읽는다');
    T(enters2(db) === 1 && posOf(db.led.s, 2).length === 1, 'R-3 커밋된 진입은 하나뿐(두 번 들어가지 않음) (진입 ' + enters2(db) + ', 포지션 ' + posOf(db.led.s, 2).length + ')');
    T(db.out && db.out.ok === true && /장부 쓰기/.test(String(db.runlog[0] && db.runlog[0].err)), 'R-3 run_log.err 에 쓰기 오류를 적고 200 으로 끝: ' + String(db.runlog[0] && db.runlog[0].err).slice(0, 80));
  }

  /* ---- R-4. 판 중간에 스위치 꺼짐 → 그 판부터 판정 없음, 들고 있던 것 한 번만 씀 ---- */
  {
    const ON6b = { on: true, at: T_NOW - 6 * 60000, seq: 3 }, OFFb = { on: false, at: T_NOW, seq: 4 };
    const db = mkDb(quietWorld(), { real: botsOff(activeWorld(1)), mode: k => (k <= 3 ? ON6b : OFFb) });   /* v24: id=1 도 현물 봇이 돌므로 이 시험은 봇 전체 스위치를 꺼 둔다 */
    const { out } = await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 6 });
    const hi = db.calls.map((c, i) => [c, i]).filter(x => x[0] === 'tickHead').map(x => x[1]);
    const after = db.calls.slice(hi[hi.length - 1]);
    T(out.n === 3 && hi.length === 4, 'R-4 꺼짐을 본 판부터 판정하지 않는다 (판 ' + out.n + ', tickHead ' + hi.length + ')');
    T(after.filter(c => c === 'writeLedgerTx').length === 1 && db.writes1 === 1, 'R-4 들고 있던 것(tickAt)만 트랜잭션으로 한 번 쓴다 — ' + after.join(','));
    T(!after.includes('takeCmds') && !db.ids.includes(2), 'R-4 꺼진 뒤 명령·id=2 로 가지 않는다');
  }

  /* ---- R-4b. v24: act 명령 + id=1 현물 봇 + idleLedger ---- */
  {
    const ON6e = { on: true, at: T_NOW - 6 * 60000, seq: 1 };
    const real = activeWorld();
    const f0 = Lux.exBal(real, 1, 'fut', 'tUSDT');
    const db = mkDb(quietWorld(), { real, mode: ON6e,
      onHead: (k, d) => {
        if (k === 2) {
          d.put('a-xfer', 1, 'act', { fn: 'xfer', a: ['s2f', 100 * U] });
          d.put('a-adm0', 2, 'act', { fn: 'setCfg', a: [{ maxLev: 10 }] }, false);
          d.put('a-adm1', 1, 'act', { fn: 'botSwitch', a: [true] }, true);
          d.put('a-bad', 1, 'act', { fn: 'nope', a: [] });
        }
      } });
    await runWith(RN, MK, db, { fetch: mkFetch({ px: pxMove }), ticks: 5 });
    const x = db.cmdOf('a-xfer'), a0 = db.cmdOf('a-adm0'), a1 = db.cmdOf('a-adm1'), ab = db.cmdOf('a-bad');
    T(x && x.st === 'ok', 'v24 act xfer → ok: ' + JSON.stringify(x && x.res));
    T(Lux.exBal(db.led1.s, 1, 'fut', 'tUSDT') === f0 + 100 * U, 'v24 act xfer 로 id=1 장부 선물 잔고가 늘었다');
    T(a0 && a0.st === 'fail' && a0.res.err === 'adm' && db.led1.s.ex.cfg.maxLev === real.ex.cfg.maxLev, 'v24 adm 거짓 관리자 함수 → fail, 설정 그대로: ' + JSON.stringify(a0 && a0.res));
    T(a1 && a1.st === 'ok', 'v24 adm 참 관리자 함수 → ok');
    T(ab && ab.st === 'fail' && ab.res.err === 'fn', 'v24 모르는 fn → fail');
    T(Lux.check(db.led1.s), 'v24 명령 뒤에도 장부 check 통과');
    T(db.led1.s.ex.bots.some(b => b.st === 'on') && Number.isInteger(db.led1.s.ex.botRunAt), 'v24 id=1 현물 봇 판정 도는 중');
  }
  {
    /* idleLedger: 켜진 봇이 있고 cfg.botOn 이면 한가하지 않다 (id=1 에서도) */
    const S = quietWorld();
    T(RN.idleLedger(S, true) === false, 'v24 idleLedger: 켜진 봇 + botOn → 한가하지 않다');
    const S2 = clone(S); S2.ex.cfg.botOn = false;
    T(RN.idleLedger(S2, true) === true, 'v24 idleLedger: botOn 꺼짐 → 한가하다');
    const S3 = clone(S); S3.ex.bots.forEach(b => { b.st = 'off' });
    T(RN.idleLedger(S3, true) === true, 'v24 idleLedger: 켜진 봇 없음 → 한가하다');
  }

  /* ---- R-5. 명령 open·close·fauto·semi ---- */
  {
    const ON6c = { on: true, at: T_NOW - 6 * 60000, seq: 1 };
    const db = mkDb(quietWorld(), { real: activeWorld(), mode: ON6c,
      onHead: (k, d) => {
        if (k === 3) d.put('r-close', 2, 'close', {});
        if (k === 4) { d.put('r-fauto', 2, 'fauto', { preset: 'srv', mg: '150', lev: '4', tp: '0.6', sl: '0.5', on: false }); d.put('r-close2', 2, 'close', {}) }
      } });
    const OPEN = { side: 1, margin: 100 * U, lev: 5, tpPct: 0, slPct: 0, feeBp: null };
    db.put('r-open', 2, 'open', OPEN);
    db.put('r-open', 2, 'open', OPEN);                     /* 같은 req 두 번(두 번 누르기) */
    await runWith(RN, MK, db, { fetch: mkFetch({}), ticks: 5 });
    const o = db.cmdOf('r-open'), c = db.cmdOf('r-close'), f = db.cmdOf('r-fauto'), c2 = db.cmdOf('r-close2');
    T(db.cmd.filter(x => x.req === 'r-open').length === 1 && o.st === 'ok' && Number.isInteger(o.res && o.res.pos), 'R-5 open ok, 같은 req 는 한 줄: ' + JSON.stringify(o && o.res));
    const p2 = posOf(db.led1 && db.led1.s, 2);
    T(p2.length === 1, 'R-5 같은 req 두 번이어도 포지션은 하나 (' + p2.length + ')');
    const txO = db.txLog.find(t => t.cmds.includes(o.id));
    T(!!txO && txO.ver === o.ver && txO.id === 1, 'R-5 open 결과가 장부 쓰기와 한 트랜잭션(ver ' + (txO && txO.ver) + '=' + o.ver + ')');
    T(c && c.st === 'ok' && p2[0] && p2[0].st === 'closed' && db.txLog.some(t => t.cmds.includes(c.id)), 'R-5 close ok, 포지션 닫힘');
    T(db.ex.some(e => e.ledger_id === 1 && e.member_id === '2' && e.why === '수동 청산'), 'R-5 명령 청산도 exit_log 에 한 줄');
    T(f && f.st === 'ok' && db.fauto.some(x => String(x.member_id) === '2' && x.preset === 'srv' && x.mg === '150' && x.on === false), 'R-5 fauto 명령이 fauto 표에 들어간다: ' + JSON.stringify(db.fauto));
    T(c2 && c2.st === 'fail' && c2.res && c2.res.msg === '열린 포지션이 없습니다.', 'R-5 실패 문구는 엔진 글 그대로: ' + JSON.stringify(c2 && c2.res));
    T(db.calls.includes('finishCmds'), 'R-5 장부가 안 바뀐 명령(fauto·실패)은 finishCmds 로 끝낸다');
  }
  {
    /* semi: 서버 봉으로 key 봉이 2봉 안 + 신호 방향이 같을 때만, semi_used 로 한 번만 */
    const ON6c = { on: true, at: SIG_START - 6 * 60000, seq: 1 };
    const w = winAt(SIG_END), sb = Sig.build(w, Sig.preset('srv')), sd = sb.sideAt(w.length - 2);
    const key = 'srv|15m|' + w[w.length - 2].time, old = 'srv|15m|' + w[w.length - 6].time;
    const db = mkDb(quietWorld(), { real: activeWorld(), mode: ON6c });
    const SEMI = { side: sd, key, margin: 100 * U, lev: 5, tpPct: 0, slPct: 0 };
    db.put('s-1', 2, 'semi', SEMI);
    db.put('s-2', 2, 'semi', SEMI);                         /* 같은 key 다른 req → 두 번째는 거절 */
    db.put('s-old', 2, 'semi', Object.assign({}, SEMI, { key: old }));
    await runWith(RN, MK, db, { fetch: mkFetch({ end: SIG_END }), ticks: 3, start: SIG_START });
    const a = db.cmdOf('s-1'), b = db.cmdOf('s-2'), z = db.cmdOf('s-old');
    T(sd === 1 || sd === -1, '(R-5 시험 확인) 신호 봉 방향 ' + sd);
    T(a.st === 'ok' && posOf(db.led1.s, 2).filter(p => p.semi === 1).length === 1, 'R-5 semi ok → 반자동 포지션 하나: ' + JSON.stringify(a.res));
    T(db.semi.length === 1 && db.semi[0].key === key && db.txLog.some(t => t.cmds.includes(a.id) && t.semi === 1), 'R-5 semi_used 가 장부와 한 트랜잭션');
    T(b.st === 'fail' && z.st === 'fail', 'R-5 같은 key 두 번째·묵은 key 는 거절: ' + JSON.stringify([b.res, z.res]));
  }

  /* ---- R-6. 할 일 없음(열린 pos 없음·fauto 꺼짐·명령 없음) → readLedger 0번 ---- */
  {
    const ON6d = { on: true, at: T_NOW - 6 * 60000, seq: 1 };
    const db = mkDb(quietWorld(), { real: botsOff(activeWorld()), mode: ON6d });   /* v24: 켜진 봇이 있으면 한가하지 않다 → 봇 스위치를 꺼 둔다 */
    await runWith(RN, MK, db, { fetch: mkFetch({}), ticks: 3 });          /* 첫 호출: 한 번 읽고 "할 일 없음"을 기억 */
    db.calls.length = 0;
    const r2 = await runWith(RN, MK, db, { fetch: mkFetch({}), ticks: 3 });
    T(db.calls.filter(c => c === 'readLedger').length === 0, 'R-6 할 일 없으면 readLedger 0번 — ' + db.calls.join(','));
    T(!db.calls.includes('writeLedgerTx') && r2.out.ok === true && r2.out.led === 1, 'R-6 쓰지도 않고 ok 로 끝 (led ' + r2.out.led + ')');
    /* v24: 켜진 현물 봇 + 봇 스위치 켜짐이면 id=1 도 한가하지 않아 매번 읽는다(봇 굶김 방지) */
    const dbB = mkDb(quietWorld(), { real: activeWorld(), mode: ON6d });
    await runWith(RN, MK, dbB, { fetch: mkFetch({}), ticks: 3 });
    dbB.calls.length = 0;
    await runWith(RN, MK, dbB, { fetch: mkFetch({}), ticks: 3 });
    T(dbB.calls.filter(c => c === 'readLedger').length >= 1 || dbB.calls.includes('writeLedgerTx'), 'v24 R-6 켜진 봇이 있으면 id=1 도 한가하지 않다 — ' + dbB.calls.join(','));
    /* 명령이 오면 그때 읽는다 */
    db.calls.length = 0;
    db.put('r6-open', 2, 'open', { side: -1, margin: 100 * U, lev: 3, tpPct: 0, slPct: 0, feeBp: null });
    await runWith(RN, MK, db, { fetch: mkFetch({}), ticks: 2 });
    T(db.calls.includes('readLedger') && db.cmdOf('r6-open').st === 'ok', 'R-6 명령이 있으면 읽고 처리한다');
  }

  /* ---- R-7. CORS 에 x-lux-gate 없음, shadow_init·fauto_sync HTTP 막힘 ---- */
  {
    const ah = String(RN.CORS && RN.CORS['access-control-allow-headers'] || '');
    T(!/x-lux-gate/i.test(ah) && /content-type/.test(ah), 'R-7 CORS allow-headers 에 x-lux-gate 가 없다: ' + ah);
    for (const act of ['shadow_init', 'fauto_sync']) {
      const db = mkDb(quietWorld());
      const r = await runWith(RN, MK, db, { fetch: mkFetch({}), http: true,
        body: JSON.stringify({ action: act, s: {}, fauto: [{ member_id: '1', preset: 'srv', on: true, mg: '200', lev: '5', tp: '0.6', sl: '0.5' }] }) });
      T(r.out.status === 404 || r.out.status === 400, 'R-7 ' + act + ' HTTP 는 404·400 (받은 것 ' + r.out.status + ')');
      T(!db.calls.includes('initShadowLedger') && !db.calls.includes('upsertFauto') && !db.calls.includes('takeLock'), 'R-7 ' + act + ' 는 아무것도 하지 않는다 — ' + db.calls.join(','));
    }
  }

  /* ---- A. 2단계 서버 이력(v23): LUX_ARC·한 시간에 한 번·경쟁 쓰기·실패 시 원상 ---- */
  {
    const AR = await import(u('_shared/arc.ts'));   /* 러너가 쓰는 것과 같은 모듈 */
    /* 오래된 기록이 있는 장부: 현물끼리 변환 2·이체 짝·닫힌 포지션 2. 모든 줄 시각을 오래전으로 */
    const arcWorld = () => {
      const S = quietWorld(); let t = T_NOW - 3600_000;
      for (const a of [300, 200]) { const q = Lux.quote(S, 1, 'tUSDT', 'tBTC', a * U, { btc: 90000 * U, now: t }); Lux.convert(S, 1, q, t + 1) }
      Lux.credit(S, 2, 2e6, '시험'); { const q = Lux.quote(S, 2, 'LUX', 'tUSDT', 2e6, { btc: null, now: 1 }); Lux.convert(S, 2, q, 2) }
      Lux.xfer(S, 2, 's2f', 1000 * U); Lux.xfer(S, 2, 'f2s', 100 * U); Lux.xfer(S, 2, 's2f', 10 * U);
      for (const [a, b] of [[90000, 91000], [91000, 90500]]) {
        t += 60000; Lux.futOpen(S, 2, 1, { margin: 100 * U, lev: 5, tpPct: 0, slPct: 0 }, { now: t, px: a * U, at: t });
        t += 60000; Lux.futClose(S, 2, '시험', b * U, { now: t, px: b * U, at: t });
      }
      Lux.xfer(S, 2, 'f2s', 1 * U);
      for (const e of S.ex.led) e.at = '2026-01-01 00:00';
      if (!Lux.check(S)) throw new Error('이력 시험 장부 check 실패');
      return S;
    };
    const withArc = (db, o) => {
      o = o || {};
      db.hist = []; db.arcCalls = 0;
      db.arcNext = async (id) => { db.calls.push('arcNext'); if (o.noTable) return null; return db.hist.reduce((m, h) => Math.max(m, h.arc), 0) + 1 };
      db.arcWrite = async (w) => {
        db.calls.push('arcWrite'); db.arcCalls++; db.arcW = w;
        if (o.conflict) return null;
        if (o.throwIt) throw new Error('이력 넣기 실패(가짜) — 통째로 되돌림');
        if (w.fromVer !== db.led.ver) return null;
        for (const r of w.rows) if (db.hist.some(h => h.part === r.part && h.item_id === r.item_id)) throw new Error('기본 키 겹침(가짜)');
        db.led = { s: clone(w.s), ver: db.led.ver + 1 };
        db.hist.push(...w.rows.map(r => ({ arc: w.arc, part: r.part, item_id: r.item_id, item: clone(r.item) })));
        return { ver: db.led.ver };
      };
      return db;
    };
    const keep = { ids: new Set(RN.ARC.ids), minLed: RN.ARC.minLed };
    const reset = () => { RN.ARC.last.clear(); RN.ARC.err = 0; RN.ARC.dead = false; RN.ARC.minLed = 1 };

    /* A-1 꺼짐(기본): 부르지도 않는다 */
    RN.ARC.ids.clear(); reset();
    { const db = withArc(mkDb(arcWorld())); await runWith(RN, MK, db, { fetch: mkFetch({}) });
      T(!db.calls.includes('arcNext') && !db.calls.includes('arcWrite'), 'A-1 LUX_ARC 꺼짐이면 이력 일을 하지 않는다') }

    RN.ARC.ids.add(2);
    /* A-2 켜짐: 한 번 쓰고, 잔고는 그대로, 장부는 작아지고, 이력에 plan 이 남는다 */
    reset();
    { const S0 = arcWorld(), db = withArc(mkDb(S0)); const r = await runWith(RN, MK, db, { fetch: mkFetch({}) });
      const S1 = db.led.s;
      T(db.arcCalls === 1, 'A-2 이력 쓰기 한 번 ' + db.calls.filter(c => c.startsWith('arc')).join(','));
      T(Lux.check(S1) && AR.balPrint(Lux, S0) === AR.balPrint(Lux, S1), 'A-2 쓴 뒤 장부 검사 통과·잔고 같음(판 중 lastTick 외 체결 없음)');
      T(JSON.stringify(S1).length < JSON.stringify(S0).length, `A-2 장부 크기 ${JSON.stringify(S0).length} → ${JSON.stringify(S1).length}`);
      T(db.hist.some(h => h.part === 'plan' && h.arc === 1) && db.hist.some(h => h.part === 'pos') && db.hist.some(h => h.part === 'conv'), 'A-2 이력 표에 plan·pos·conv 가 들어감');
      T(!r.out.err && !(db.runlog[0] && db.runlog[0].err), 'A-2 run_log err 없음 ' + (db.runlog[0] && db.runlog[0].err));
      /* A-3 한 시간 안에 다시 돌면 하지 않는다 */
      const n0 = db.arcCalls; await runWith(RN, MK, db, { fetch: mkFetch({}), start: T_NOW + 120_000 });
      T(db.arcCalls === n0, 'A-3 한 시간 안에는 다시 하지 않는다') }

    /* A-4 경쟁 쓰기(ver 어긋남): 장부·이력 그대로, 다시 읽음 */
    reset();
    { const S0 = arcWorld(), db = withArc(mkDb(S0), { conflict: true }); const v0 = () => db.led.ver;
      const before = JSON.stringify(db.led.s); const vb = v0();
      await runWith(RN, MK, db, { fetch: mkFetch({}) });
      T(db.arcCalls === 1 && db.hist.length === 0, 'A-4 ver 어긋남이면 이력에 아무것도 안 들어감');
      T(AR.balPrint(Lux, db.led.s) === AR.balPrint(Lux, JSON.parse(before)) && Lux.check(db.led.s), 'A-4 장부 잔고 그대로');
      T(/ver 어긋남/.test(db.runlog[0] && db.runlog[0].err || ''), 'A-4 run_log 에 어긋남 표시 ' + (db.runlog[0] && db.runlog[0].err)); }

    /* A-5 이력 넣기 실패(던짐): 원상, 다시 읽음, 3번이면 그 일꾼에서 끔 */
    reset();
    { const S0 = arcWorld(), db = withArc(mkDb(S0), { throwIt: true }); const before = JSON.stringify(db.led.s);
      await runWith(RN, MK, db, { fetch: mkFetch({}) });
      T(db.hist.length === 0 && AR.balPrint(Lux, db.led.s) === AR.balPrint(Lux, JSON.parse(before)), 'A-5 실패하면 장부·이력 원상');
      T(/이력 옮기기 오류/.test(db.runlog[0] && db.runlog[0].err || '') && db.calls.lastIndexOf('readLedger') > db.calls.indexOf('arcWrite'), 'A-5 오류를 적고 DB 에서 다시 읽음');
      for (let k = 0; k < 3; k++) { RN.ARC.last.clear(); await runWith(RN, MK, db, { fetch: mkFetch({}), start: T_NOW + (k + 1) * 3700_000 }) }
      T(RN.ARC.dead === true, 'A-5 오류 3번이면 이 일꾼에서 끈다') }

    /* A-6 표가 없으면(lux_20 전) 하지 않는다 */
    reset();
    { const db = withArc(mkDb(arcWorld()), { noTable: true }); await runWith(RN, MK, db, { fetch: mkFetch({}) });
      T(db.calls.includes('arcNext') && !db.calls.includes('arcWrite') && !(db.runlog[0] && db.runlog[0].err), 'A-6 이력 표가 없으면 쓰지 않고 오류도 없음') }

    /* A-7 줄 수가 기준보다 적으면 하지 않는다 */
    reset(); RN.ARC.minLed = 100000;
    { const db = withArc(mkDb(arcWorld())); await runWith(RN, MK, db, { fetch: mkFetch({}) });
      T(!db.calls.includes('arcNext'), 'A-7 led 가 기준(200줄)보다 적으면 하지 않는다') }

    /* A-8 (v26) LUX_ARC 값 읽기: 1·2 만 받는다 */
    T(typeof RN.arcIds === 'function' && JSON.stringify([...RN.arcIds('1')]) === '[1]' && JSON.stringify([...RN.arcIds(' 2 , 1 ')].sort()) === '[1,2]'
      && RN.arcIds('off').size === 0 && RN.arcIds('3').size === 0 && RN.arcIds('').size === 0, 'A-8 LUX_ARC 값 읽기: 1·2 만 받는다');
    /* A-9 (v26) 스위치가 켜져 id=1 을 돌릴 때 LUX_ARC=1 이면 진짜 장부에서도 옮긴다. 잔고·check 같음, 되붙이면 빼기 전과 같음 */
    RN.ARC.ids.clear(); RN.ARC.ids.add(1); reset();
    { const S0 = arcWorld(), db = withArc(mkDb(quietWorld(), { real: S0, mode: ON6 }));
      db.arcWrite = async (w) => { db.calls.push('arcWrite'); db.arcCalls++; db.arcW = w;
        if (w.id !== 1 || w.fromVer !== db.led1.ver) return null;
        db.led1 = { s: clone(w.s), ver: db.led1.ver + 1 };
        db.hist.push(...w.rows.map(r => ({ arc: w.arc, part: r.part, item_id: r.item_id, item: clone(r.item) }))); return { ver: db.led1.ver } };
      const { out } = await runWith(RN, MK, db, { fetch: mkFetch({}) });
      const S1 = db.led1.s;
      T(out.led === 1 && db.arcCalls === 1 && db.arcW && db.arcW.id === 1, 'A-9 id=1 에서 이력 쓰기 한 번 — ' + db.calls.filter(c => c.startsWith('arc')).join(','));
      T(Lux.check(S1) && AR.balPrint(Lux, S0) === AR.balPrint(Lux, S1), 'A-9 진짜 장부 check 통과·잔고 앞뒤 같음');
      T(JSON.stringify(S1).length < JSON.stringify(S0).length, `A-9 진짜 장부 크기 ${JSON.stringify(S0).length} → ${JSON.stringify(S1).length}`);
      const LS = require('../lux_srv.js');
      const V = typeof LS.arcUndoAll === 'function' ? LS.arcUndoAll(S1, db.hist) : null;
      T(V && ['led', 'pos', 'bt', 'conv'].every(k => JSON.stringify(V.ex[k]) === JSON.stringify(S0.ex[k])), 'A-9 이력 표 줄로 되붙이면 led·pos·bt·conv 가 빼기 전과 같음');
      T(!db.ids.includes(2) || db.writes === 0, 'A-9 id=2 는 쓰지 않음') }
    /* A-10 LUX_ARC=1 이어도 스위치가 꺼져 섀도 id=2 를 돌리면 옮기지 않는다 */
    reset();
    { const db = withArc(mkDb(arcWorld())); await runWith(RN, MK, db, { fetch: mkFetch({}) });
      T(!db.calls.includes('arcWrite'), 'A-10 LUX_ARC=1 은 id=2 를 옮기지 않는다') }

    RN.ARC.ids.clear(); for (const x of keep.ids) RN.ARC.ids.add(x); RN.ARC.minLed = keep.minLed; RN.ARC.last.clear(); RN.ARC.err = 0; RN.ARC.dead = false;
  }

  done();
})().catch(e => { console.log('실패: 시험이 터졌습니다 —', e && e.stack || e); bad++; done() });

function done() {
  unfreeze();
  console.log(`검사 ${n}개`);
  console.log(bad ? `실패 ${bad}건` : '전체 통과');
  process.exitCode = bad ? 1 : 0;
}
