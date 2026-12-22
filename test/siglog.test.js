// lux_siglog.js 시험: 사후 수익은 마감된 봉으로만 계산 · 옛 v1 값은 다시 계산
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'lux_siglog.js'), 'utf8');
let fail = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('실패: ' + m) } };
function fresh(init) {
  const mem = Object.assign({}, init || {});
  const localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v) }, removeItem: k => { delete mem[k] } };
  const ctx = { localStorage, console };
  vm.createContext(ctx); vm.runInContext(src + '\nthis.LuxSigLog=LuxSigLog;', ctx);
  return { L: ctx.LuxSigLog, mem };
}
const bars = (closes, t0 = 1000, step = 900) => closes.map((c, i) => ({ time: t0 + i * step, open: c, high: c, low: c, close: c }));

// 1) 신호 봉 = 끝에서 둘째(확정 봉), 맨 끝 = 진행 중 봉 → 아직 1봉 뒤 값이 없어야 한다
{
  const { L } = fresh();
  const arr = bars([100, 100, 100]); // [0],[1]=확정 신호 봉,[2]=진행 중
  L.put({ bar_t: arr[1].time, tf: '15m', preset: 'srv', side: 1, px: 100, ok: true, r1: null, r4: null, r12: null, at: 1 });
  L.fillPnl(() => arr);
  ok(L.rows(10)[0].r1 === null, '진행 중 봉으로 1봉 뒤 수익을 채우면 안 됨 (지금 ' + L.rows(10)[0].r1 + ')');
  // 다음 봉이 마감되면(뒤에 진행 중 봉이 하나 더 생기면) 채운다: 100 → 102 = +2%
  const arr2 = bars([100, 100, 102, 150]);
  L.fillPnl(() => arr2);
  const r1 = L.rows(10)[0].r1;
  ok(typeof r1 === 'number' && Math.abs(r1 - 2) < 1e-9, '1봉 뒤 = 마감된 다음 봉 종가 기준 +2% (지금 ' + r1 + ')');
}
// 2) 숏은 방향을 곱해 저장: 100 → 98 이면 +2%
{
  const { L } = fresh();
  const arr = bars([100, 100, 98, 50]);
  L.put({ bar_t: arr[1].time, tf: '15m', preset: 'srv', side: -1, px: 100, ok: true, r1: null, r4: null, r12: null, at: 1 });
  L.fillPnl(() => arr);
  ok(Math.abs(L.rows(10)[0].r1 - 2) < 1e-9, '숏 1봉 뒤 +2% (지금 ' + L.rows(10)[0].r1 + ')');
}
// 3) 옛 v1 기록(진행 중 봉으로 굳은 값)은 버리지 않고 사후 수익만 다시 계산 대기로
{
  const old = JSON.stringify({ v: 1, rows: [{ v: 1, bar_t: 1900, tf: '15m', preset: 'srv', side: 1, px: 100, ok: true, r1: 0.0001, r4: 0.0002, r12: false, at: 1 }] });
  const { L } = fresh({ lux_siglog: old });
  const r = L.rows(10);
  ok(r.length === 1, '옛 v1 줄이 남아 있어야 함 (지금 ' + r.length + '줄)');
  ok(r[0] && r[0].r1 === null && r[0].r4 === null && r[0].r12 === null, '옛 v1 사후 수익은 다시 계산 대기(null) (지금 ' + JSON.stringify(r[0] && [r[0].r1, r[0].r4, r[0].r12]) + ')');
}
console.log('검사 ' + n + '개');
console.log(fail ? '실패 ' + fail + '건' : '전체 통과');
process.exit(fail ? 1 : 0);
