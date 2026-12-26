/* node test/cmd.test.js — 러너 v20 `_shared/cmd.ts` 시험 (계획서 §8 C-1 · C-2).

   C-1 visSig: tickAt·ext 만 바뀌면 같고, pos.st·잔고가 바뀌면 다르다. 16자리 16진.
   C-2 applyCmds: 인자 검사(side·margin 정수·lev 가 maxLev 넘음)는 **엔진 오류 글 그대로**, semi 묵은 key 는 거절.

   지키는 것: 바깥 주소 없음. 엔진·step.ts 를 고치지 않는다. 실패하면 종료코드 1. */
'use strict';
const path = require('path'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const Lux = require('../lux_engine.js'), Sig = require('../lux_sig.js');

let bad = 0, n = 0;
const T = (c, m) => { n++; if (!c) { bad++; console.log('실패:', m) } };
const U = 1e6, clone = o => structuredClone(o);

const T_NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(T_NOW); else super(...a) }
  static now() { return T_NOW }
}
globalThis.Date = FixedDate;

/* 봉: runner.test.js 와 같은 고정 난수 */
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
const winAt = e => FULL.slice(Math.max(0, e - 399), e + 1);
const SIG_END = (() => {
  for (let e = FULL.length - 1; e > 420; e--) if (Sig.build(winAt(e), Sig.preset('srv')).sideAt(winAt(e).length - 2)) return e;
  return -1;
})();

function world(openSide) {
  const S = Lux.seed();
  Lux.setCfg(S, { dayMaxLux: 0 });
  Lux.futSwitch(S, true);
  for (const id of [1, 2]) {
    Lux.credit(S, id, 2e6, '시험');
    const q = Lux.quote(S, id, 'LUX', 'tUSDT', 2e6, { btc: null, now: 1 });
    Lux.convert(S, id, q, 2);
  }
  Lux.xfer(S, 2, 's2f', Lux.exBal(S, 2, 'spot', 'tUSDT'));
  if (openSide) Lux.futOpen(S, 2, openSide, { margin: 200 * U, lev: 5, tpPct: 0, slPct: 0 }, { now: T_NOW - 5000, px: 90000 * U, at: T_NOW - 5000 });
  if (!Lux.check(S)) throw new Error('시험 장부가 check 를 통과하지 못했습니다.');
  return S;
}
/* 엔진에 직접 넣어 본 오류 글(기대값) */
const engErr = (S, fn) => { try { fn(clone(S)); return null } catch (e) { return String(e && e.message || e) } };

(async () => {
  let C, ST;
  try {
    ST = await import(pathToFileURL(path.join(ROOT, 'server', 'functions', '_shared', 'step.ts')).href);
    await ST.ready();
    C = await import(pathToFileURL(path.join(ROOT, 'server', 'functions', '_shared', 'cmd.ts')).href);
  } catch (e) { T(false, 'cmd.ts 를 불러오지 못했습니다: ' + (e && e.message || e)); return done() }
  const E = await ST.ready();

  /* ---- C-1. visSig ---- */
  {
    const S = world(1);
    const v0 = C.visSig(S);
    T(typeof v0 === 'string' && /^[0-9a-f]{16}$/.test(v0), 'C-1 visSig 는 16자리 16진: ' + v0);
    T(C.visSig(clone(S)) === v0, 'C-1 같은 장부면 같은 값');
    const a = clone(S); a.ex.pos[0].tickAt = T_NOW + 99999; a.ex.pos[0].ext = { hi: 123 };
    T(C.visSig(a) === v0, 'C-1 tickAt·ext 만 바뀌면 같다');
    const a2 = clone(S); a2.audit.push({ at: 1, msg: 'x' }); a2.ex.botRunAt = 5;
    T(C.visSig(a2) === v0, 'C-1 보이지 않는 칸(audit·botRunAt)만 바뀌면 같다');
    const b = clone(S); b.ex.pos[0].st = 'closed';
    T(C.visSig(b) !== v0, 'C-1 pos.st 가 바뀌면 다르다');
    const c = clone(S); c.ex.led.push({ id: 9999, who: 2, acct: 'fut', asset: 'tUSDT', amt: 1, kind: 'x' });
    T(C.visSig(c) !== v0, 'C-1 잔고가 바뀌면 다르다');
    const d = clone(S); d.ex.cfg.maxLev = 10;
    T(C.visSig(d) !== v0, 'C-1 cfg.maxLev 가 바뀌면 다르다');
    const e = clone(S); e.members[0].name = '새이름';
    T(C.visSig(e) !== v0, 'C-1 회원 이름이 바뀌면 다르다');
    /* 키 순서가 달라도 같다(정렬 JSON) */
    const f = clone(S); f.ex.pos[0] = Object.fromEntries(Object.entries(f.ex.pos[0]).reverse());
    T(C.visSig(f) === v0, 'C-1 키 순서가 달라도 같다');
    T(C.fnv64('') === C.fnv64('') && C.fnv64('a') !== C.fnv64('b'), 'C-1 FNV-1a 두 겹 함수');
  }

  /* ---- C-2. applyCmds 인자 검사 ---- */
  const tk = { now: T_NOW, px: 90000 * U, at: T_NOW };
  const S = world(0);
  const S0 = JSON.stringify(S);
  const noFa = () => null;
  const row = (id, kind, arg, who) => ({ id, req: 'q' + id, member_id: who == null ? 2 : who, kind, arg, at: T_NOW });
  const OK = { side: 1, margin: 100 * U, lev: 5, tpPct: 0, slPct: 0, feeBp: null };
  {
    const cases = [
      ['side 2', Object.assign({}, OK, { side: 2 }), s => Lux.futOpen(s, 2, 2, { margin: 100 * U, lev: 5, tpPct: 0, slPct: 0 }, tk)],
      ['margin 소수', Object.assign({}, OK, { margin: 1.5 }), s => Lux.futOpen(s, 2, 1, { margin: 1.5, lev: 5, tpPct: 0, slPct: 0 }, tk)],
      ['lev 50 > maxLev', Object.assign({}, OK, { lev: 50 }), s => Lux.futOpen(s, 2, 1, { margin: 100 * U, lev: 50, tpPct: 0, slPct: 0 }, tk)],
      ['lev 글자', Object.assign({}, OK, { lev: '5' }), s => Lux.futOpen(s, 2, 1, { margin: 100 * U, lev: '5', tpPct: 0, slPct: 0 }, tk)],
    ];
    for (const [name, arg, fn] of cases) {
      const want = engErr(S, fn);
      const r = C.applyCmds(E, S, [row(1, 'open', arg)], tk, {}, noFa);
      const d = r.done[0];
      T(want && d && d.id === 1 && d.st === 'fail' && d.res.msg === want, 'C-2 ' + name + ' → 엔진 글 그대로: ' + JSON.stringify(d && d.res) + ' / 엔진 ' + want);
      T(r.changed === false && JSON.stringify(r.S2) === S0, 'C-2 ' + name + ' → 장부 그대로');
    }
  }
  {
    const r = C.applyCmds(E, S, [row(1, 'open', OK)], tk, {}, noFa);
    T(r.done[0].st === 'ok' && Number.isInteger(r.done[0].res.pos) && r.changed === true, 'C-2 바른 open → ok, pos 번호: ' + JSON.stringify(r.done[0]));
    T(JSON.stringify(S) === S0 && r.S2.ex.pos.length === 1, 'C-2 들어온 S 는 그대로, S2 에만 포지션');
    const r2 = C.applyCmds(E, r.S2, [row(2, 'open', OK)], tk, {}, noFa);
    T(r2.done[0].st === 'fail' && r2.done[0].res.msg === engErr(r.S2, s => Lux.futOpen(s, 2, 1, { margin: 100 * U, lev: 5 }, tk)), 'C-2 이미 포지션 → 엔진 글: ' + r2.done[0].res.msg);
    const r3 = C.applyCmds(E, S, [row(3, 'close', {})], tk, {}, noFa);
    T(r3.done[0].st === 'fail' && r3.done[0].res.msg === '열린 포지션이 없습니다.', 'C-2 열린 포지션 없이 close → 엔진 글: ' + r3.done[0].res.msg);
    const r4 = C.applyCmds(E, S, [row(4, 'open', OK), row(5, 'close', {})], tk, {}, noFa);
    T(r4.done.map(x => x.st).join(',') === 'ok,ok' && r4.S2.ex.pos[0].st === 'closed' && r4.exits.length === 1 && r4.exits[0].why === '수동 청산', 'C-2 open → close 차례대로, 청산 줄 하나');
    const r5 = C.applyCmds(E, S, [row(6, 'open', OK), Object.assign(row(7, 'open', OK), { req: 'q6' })], tk, {}, noFa);
    T(r5.done.length === 1 && r5.S2.ex.pos.length === 1, 'C-2 같은 req 가 두 번 와도 한 번만');
    const r6 = C.applyCmds(E, S, [row(8, 'boom', {})], tk, {}, noFa);
    T(r6.done[0].st === 'fail' && r6.changed === false, 'C-2 모르는 명령은 fail');
    const r7 = C.applyCmds(E, S, [row(9, 'open', OK, 77)], tk, {}, noFa);
    T(r7.done[0].st === 'fail' && r7.done[0].res.msg === '회원을 찾을 수 없습니다.', 'C-2 없는 회원 → 엔진 글');
  }
  {
    /* fauto: faCfg 검사 그대로 */
    const bad = C.applyCmds(E, S, [row(1, 'fauto', { preset: 'srv', mg: 'abc', lev: '5', tp: '', sl: '', on: true })], tk, {}, noFa);
    T(bad.done[0].st === 'fail' && bad.done[0].res.msg === '증거금은 0보다 큰 숫자로 입력하세요.' && bad.fauto.length === 0, 'C-2 fauto 잘못된 증거금 → faCfg 글: ' + bad.done[0].res.msg);
    const unk = C.applyCmds(E, S, [row(2, 'fauto', { preset: 'zzz', mg: '10', lev: '5', on: true })], tk, {}, noFa);
    T(unk.done[0].st === 'fail' && /모르는 프리셋/.test(unk.done[0].res.msg), 'C-2 fauto 모르는 프리셋');
    const ok = C.applyCmds(E, S, [row(3, 'fauto', { preset: 'srv', mg: '200', lev: '5', tp: '0.6', sl: '0.5', on: true })], tk, {}, noFa);
    T(ok.done[0].st === 'ok' && ok.changed === false && ok.fauto.length === 1 && ok.fauto[0].member_id === '2' && ok.fauto[0].mg === '200' && ok.fauto[0].on === true, 'C-2 fauto ok → fauto 줄(장부는 안 바뀜): ' + JSON.stringify(ok.fauto));
  }
  {
    /* semi */
    const w = winAt(SIG_END), sb = Sig.build(w, Sig.preset('srv')), sd = sb.sideAt(w.length - 2);
    const bars = { '15m': w };
    const tkS = { now: w[w.length - 1].time * 1000 + 20000, px: 90000 * U, at: w[w.length - 1].time * 1000 + 20000 };
    const A = { side: sd, key: 'srv|15m|' + w[w.length - 2].time, margin: 100 * U, lev: 5, tpPct: 0, slPct: 0 };
    const good = C.applyCmds(E, S, [row(1, 'semi', A)], tkS, bars, noFa);
    T(good.done[0].st === 'ok' && good.semi.length === 1 && good.semi[0].key === A.key && good.semi[0].member_id === 2 && good.S2.ex.pos[0].semi === 1, 'C-2 semi 바른 key → ok, 반자동 꼬리표: ' + JSON.stringify(good.done[0]));
    const stale = C.applyCmds(E, S, [row(2, 'semi', Object.assign({}, A, { key: 'srv|15m|' + w[w.length - 6].time }))], tkS, bars, noFa);
    T(stale.done[0].st === 'fail' && stale.done[0].res.err === 'stale' && stale.semi.length === 0 && stale.changed === false, 'C-2 semi 묵은 key 거절: ' + JSON.stringify(stale.done[0].res));
    const wrong = C.applyCmds(E, S, [row(3, 'semi', Object.assign({}, A, { side: -sd }))], tkS, bars, noFa);
    T(wrong.done[0].st === 'fail' && wrong.changed === false, 'C-2 semi 방향이 다르면 거절: ' + JSON.stringify(wrong.done[0].res));
    const junk = C.applyCmds(E, S, [row(4, 'semi', Object.assign({}, A, { key: 'srv|15m' }))], tkS, bars, noFa);
    T(junk.done[0].st === 'fail' && junk.changed === false, 'C-2 semi key 모양이 틀리면 거절');
    const used = C.applyCmds(E, S, [row(5, 'semi', A)], tkS, bars, noFa, new Set(['2|' + A.key]));
    T(used.done[0].st === 'fail' && used.done[0].res.err === 'used', 'C-2 semi_used 에 있으면 거절');
    const twice = C.applyCmds(E, S, [row(6, 'semi', A), row(7, 'semi', A)], tkS, bars, noFa);
    T(twice.done.map(x => x.st).join(',') === 'ok,fail' && twice.semi.length === 1, 'C-2 한 묶음 안 같은 key 는 한 번만');
    const faOn = C.applyCmds(E, S, [row(8, 'semi', A)], tkS, bars, m => (String(m) === '2' ? { member_id: '2', preset: 'srv', on: true } : null));
    T(faOn.done[0].st === 'fail' && faOn.changed === false, 'C-2 자동매매가 켜진 회원의 semi 는 거절');
    T(JSON.stringify(S) === S0, 'C-2 applyCmds 는 들어온 S 를 바꾸지 않는다');
  }
  {
    /* ---- C-3. v24 act — 서버 장부가 유일한 쓰기 주체 (계약 §7) ---- */
    const W = world(0);
    Lux.botSwitch(W, true); Lux.setCfg(W, { botMinMin: 1 });
    Lux.credit(W, 1, 500000, '시험 C-3');
    const W0 = JSON.stringify(W);
    const act = (id, who, fn, a, adm) => Object.assign(row(id, 'act', { fn, a }, who), adm === undefined ? {} : { adm });
    const wTk = { now: T_NOW, px: 90000 * U, at: T_NOW };
    const run = (cmds, S0) => C.applyCmds(E, S0 || W, cmds, wTk, {}, noFa);

    /* send: 회원 1 → 회원 2, 회원은 cmd.member_id */
    const b1 = Lux.bal(W, 1), b2 = Lux.bal(W, 2);
    const r1 = run([act(1, 1, 'send', [Lux.addr(2), 1000, '메모'])]);
    T(r1.done[0].st === 'ok' && r1.changed === true, 'C-3 send ok: ' + JSON.stringify(r1.done[0]));
    T(Lux.bal(r1.S2, 1) === b1 - 1000 && Lux.bal(r1.S2, 2) === b2 + 1000, 'C-3 send 로 잔액이 움직인다');
    T(JSON.stringify(W) === W0, 'C-3 들어온 S 는 그대로');
    /* 회원 2 가 보낸 명령은 회원 2 의 돈만 움직인다(인자로 회원을 바꿀 수 없다) */
    const r2 = run([act(2, 2, 'send', [Lux.addr(1), 700, ''])]);
    T(r2.done[0].st === 'ok' && Lux.bal(r2.S2, 2) === b2 - 700 && Lux.bal(r2.S2, 1) === b1 + 700, 'C-3 member_id=2 명령은 2 의 돈을 보낸다');
    const r2b = run([act(3, 2, 'send', [Lux.addr(2), 5, ''])]);
    T(r2b.done[0].st === 'fail' && r2b.changed === false, 'C-3 자기 주소로 send 는 엔진이 거절: ' + JSON.stringify(r2b.done[0].res));
    const r2c = run([act(4, 2, 'xfer', ['f2s', 100 * U])]);
    T(r2c.done[0].st === 'ok' && Lux.exBal(r2c.S2, 1, 'fut', 'tUSDT') === Lux.exBal(W, 1, 'fut', 'tUSDT') && Lux.exBal(r2c.S2, 2, 'fut', 'tUSDT') === Lux.exBal(W, 2, 'fut', 'tUSDT') - 100 * U, 'C-3 xfer 도 member_id 의 계정만');
    /* 인자에 회원 번호를 더 얹어도(배열 끝·객체 필드) 무시 — 남의 봇은 못 켠다 */
    const mkBot = run([act(5, 1, 'botCreate', [{ type: 'dca', name: '분할', budget: 100 * U, intervalMin: 60, perUsdt: 10 * U, tpBp: 0, firstNow: false, trig: 'time' }])]);
    T(mkBot.done[0].st === 'ok' && Number.isInteger(mkBot.done[0].res.ret), 'C-3 botCreate ok, 새 봇 번호가 res.ret: ' + JSON.stringify(mkBot.done[0]));
    const bid = mkBot.done[0].res.ret;
    const steal = run([act(6, 2, 'botOn', [bid])], mkBot.S2);
    T(steal.done[0].st === 'fail' && steal.changed === false, 'C-3 회원 2 가 회원 1 의 봇을 켤 수 없다: ' + JSON.stringify(steal.done[0].res));
    const on = run([act(7, 1, 'botOn', [bid])], mkBot.S2);
    T(on.done[0].st === 'ok' && on.S2.ex.bots.find(b => b.id === bid).st === 'on', 'C-3 botCreate 뒤 botOn → 켜짐');
    const both = run([act(8, 1, 'botCreate', [{ type: 'dca', name: '분할2', budget: 100 * U, intervalMin: 60, perUsdt: 10 * U, tpBp: 0, firstNow: false, trig: 'time' }]), act(9, 1, 'botOn', [1])]);
    T(both.done.map(x => x.st).join(',') === 'ok,ok', 'C-3 한 묶음 안에서 botCreate → botOn: ' + JSON.stringify(both.done));
    const off = run([act(10, 1, 'botOff', [bid])], on.S2);
    T(off.done[0].st === 'ok' && off.S2.ex.bots.find(b => b.id === bid).st === 'off', 'C-3 botOff');
    const cl = run([act(11, 1, 'botClose', [bid])], off.S2);
    T(cl.done[0].st === 'ok' && cl.S2.ex.bots.find(b => b.id === bid).st === 'closed', 'C-3 botClose(tk 를 넘긴다): ' + JSON.stringify(cl.done[0]));
    const hid = run([act(12, 1, 'botHide', [bid])], cl.S2);
    T(hid.done[0].st === 'ok' && hid.S2.ex.bots.find(b => b.id === bid).hidden === true, 'C-3 botHide');

    /* convert: 견적 → 확정을 서버 시각·서버 시세로 */
    const u0 = Lux.exBal(W, 1, 'spot', 'tUSDT'), l0 = Lux.bal(W, 1);
    const cv = run([act(13, 1, 'convert', ['LUX', 'tUSDT', 100000])]);
    T(cv.done[0].st === 'ok' && cv.S2.ex.conv.length === W.ex.conv.length + 1, 'C-3 convert ok: ' + JSON.stringify(cv.done[0]));
    T(Lux.bal(cv.S2, 1) === l0 - 100000 && Lux.exBal(cv.S2, 1, 'spot', 'tUSDT') > u0, 'C-3 convert 로 LUX 가 줄고 시험 USDT 가 는다');
    const cvBad = run([act(14, 1, 'convert', ['LUX', 'tUSDT', 1e12])]);
    const wantC = engErr(W, s => { const q = Lux.quote(s, 1, 'LUX', 'tUSDT', 1e12, { btc: 90000 * U, now: T_NOW }); Lux.convert(s, 1, q, T_NOW) });
    T(cvBad.done[0].st === 'fail' && cvBad.done[0].res.msg === wantC && cvBad.done[0].res.err === 'engine', 'C-3 convert 실패는 엔진 글 그대로: ' + cvBad.done[0].res.msg + ' / ' + wantC);

    /* 관리자 함수: adm 참일 때만 */
    for (const [fn, a, chk] of [
      ['setOff', [2, true], S2 => S2.members.find(m => m.id === 2).off === true],
      ['addMember', ['새회원'], S2 => S2.members.length === W.members.length + 1],
      ['botSwitch', [false], S2 => S2.ex.cfg.botOn === false],
      ['futSwitch', [false], S2 => S2.ex.cfg.futOn === false],
      ['setCfg', [{ maxLev: 10 }], S2 => S2.ex.cfg.maxLev === 10],
      ['fund', ['tUSDT', 1000 * U], S2 => Lux.exBal(S2, Lux.CORP, 'spot', 'tUSDT') === Lux.exBal(W, Lux.CORP, 'spot', 'tUSDT') + 1000 * U],
    ]) {
      const no = run([act(20, 1, fn, a, false), act(21, 1, fn, a)]);
      T(no.done.every(x => x.st === 'fail' && x.res.err === 'adm' && /관리자/.test(x.res.msg)) && no.changed === false && JSON.stringify(no.S2) === W0, 'C-3 ' + fn + ' adm 거짓·없음 → 거절');
      const yes = run([act(22, 1, fn, a, true)]);
      T(yes.done[0].st === 'ok' && chk(yes.S2), 'C-3 ' + fn + ' adm 참 → 반영: ' + JSON.stringify(yes.done[0]));
    }
    const fo = run([act(30, 1, 'botForceOff', [bid], true)], on.S2);
    T(fo.done[0].st === 'ok' && fo.S2.ex.bots.find(b => b.id === bid).st === 'off', 'C-3 botForceOff(adm)');
    const adm1 = run([act(31, 1, 'setOff', [99, true], true)]);
    T(adm1.done[0].st === 'fail' && adm1.done[0].res.msg === engErr(W, s => Lux.setOff(s, 99, true)), 'C-3 관리자 함수 실패도 엔진 글 그대로');
    const cs = run([act(32, 1, 'corpSend', ['0x' + '1'.repeat(40), 5, 'x'], true)]);
    T(cs.done[0].st === 'ok' && cs.changed === true, 'C-3 corpSend(adm): ' + JSON.stringify(cs.done[0].res));
    const dc = run([act(33, 1, 'decide', [12345, true], true)]);
    T(dc.done[0].st === 'fail' && dc.done[0].res.msg === '이미 처리했거나 없는 출금 요청입니다.', 'C-3 decide 는 엔진 글 그대로');

    /* 모르는 fn · 모양 틀림 · 프로토타입 이름 */
    for (const [name, arg] of [['모르는', { fn: 'boom', a: [] }], ['futOpen 은 act 로 안 됨', { fn: 'futOpen', a: [] }], ['constructor', { fn: 'constructor', a: [] }], ['toString', { fn: 'toString', a: [] }], ['fn 없음', {}]]) {
      const bad = run([Object.assign(row(40, 'act', arg, 1), { adm: true })]);
      T(bad.done[0].st === 'fail' && bad.done[0].res.err === 'fn' && bad.changed === false && /모르는 기능/.test(bad.done[0].res.msg), 'C-3 ' + name + ' → 실패: ' + JSON.stringify(bad.done[0].res));
    }
    const many = run([act(41, 1, 'send', [Lux.addr(2), 1, '', 4, 5])]);
    T(many.done[0].st === 'fail' && many.done[0].res.err === 'arg', 'C-3 인자가 4개 넘으면 거절');
    const notArr = run([Object.assign(row(42, 'act', { fn: 'send', a: 'x' }, 1))]);
    T(notArr.done[0].st === 'fail' && notArr.done[0].res.err === 'arg', 'C-3 a 가 배열이 아니면 거절');
    /* 엔진 글 그대로 + 장부 불변 */
    const sh = run([act(43, 1, 'send', [Lux.addr(2), 1e12, ''])]);
    T(sh.done[0].st === 'fail' && sh.done[0].res.msg === engErr(W, s => Lux.send(s, 1, Lux.addr(2), 1e12, '')) && sh.done[0].res.err === 'engine' && JSON.stringify(sh.S2) === W0, 'C-3 send 실패 → 엔진 글, 장부 그대로: ' + sh.done[0].res.msg);
    /* 명령 줄 member_id 가 글자여도 */
    const strM = run([Object.assign(act(44, '1', 'send', [Lux.addr(2), 10, '']))]);
    T(strM.done[0].st === 'ok' && Lux.bal(strM.S2, 1) === b1 - 10, 'C-3 member_id 가 글자 "1" 이어도 된다');
    /* 서버 장부가 진짜 장부 — 명령 결과 글에 "시험용"을 붙이지 않는다 (대표 17:08Z) */
    T(r1.done[0].res.msg === '처리했습니다.', 'C-3 act 성공 글은 "처리했습니다." 그대로: ' + r1.done[0].res.msg);
    const cmdSrc = require('fs').readFileSync(path.join(__dirname, '..', 'server', 'functions', '_shared', 'cmd.ts'), 'utf8');
    T(!/시험용/.test(cmdSrc), 'C-3 cmd.ts 의 명령 결과 글 어디에도 "시험용" 없음');
  }
  done();
})().catch(e => { console.log('실패: 시험이 터졌습니다 —', e && e.stack || e); bad++; done() });

function done() {
  globalThis.Date = RealDate;
  console.log(`검사 ${n}개`);
  console.log(bad ? `실패 ${bad}건` : '전체 통과');
  process.exitCode = bad ? 1 : 0;
}
