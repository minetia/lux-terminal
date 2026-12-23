/* node test/arc.test.js — 2단계 서버 이력(server/functions/_shared/arc.ts) 목 시험. 외부 라이브러리 없음. 엔진은 그대로 쓴다 */
const Lux = require('../lux_engine.js');
let bad = 0, n = 0; const T = (c, m) => { n++; if (!c) { bad++; console.log('실패:', m) } };
const J = x => JSON.stringify(x), U = 1e6;
const ALL = '9999-12-31 00:00', NONE = '0000-01-01 00:00';
(async () => {
  const { arcPlan, arcUndo, balPrint } = await import('../server/functions/_shared/arc.ts');
  const tk = (now, px, at = now) => ({ now, px, at });
  /* 시험 장부: 변환(LUX 낀 것·현물끼리)·이체·선물 열고 닫기·DCA 익절·그리드 짝·정산한 봇 */
  function world() {
    const S = Lux.seed(); Lux.setCfg(S, { dayMaxLux: 0 }); Lux.botSwitch(S, true);
    for (const id of [1, 2, 3]) { Lux.credit(S, id, 2e6, '시험'); const t = Date.now(), q = Lux.quote(S, id, 'LUX', 'tUSDT', 2e6, { btc: null, now: t }); Lux.convert(S, id, q, t + 1) }
    let t = 4e12;
    for (const a of [500, 300]) { const q = Lux.quote(S, 1, 'tUSDT', 'tBTC', a * U, { btc: 90000 * U, now: t }); Lux.convert(S, 1, q, t + 1) }
    Lux.xfer(S, 2, 's2f', 3000 * U); Lux.xfer(S, 2, 'f2s', 500 * U); Lux.xfer(S, 2, 's2f', 100 * U);
    try { Lux.setCfg(S, { futOn: true }) } catch { S.ex.cfg.futOn = true }
    const op = (px) => { t += 60000; Lux.futOpen(S, 2, 1, { margin: 200 * U, lev: 5, tpPct: 0, slPct: 0 }, tk(t, px)) };
    const cl = (px) => { t += 60000; Lux.futClose(S, 2, '시험', px, tk(t, px)) };
    op(90000 * U); cl(91000 * U); op(91000 * U); cl(89000 * U); op(90000 * U);           /* 닫힘 2, 열림 1 */
    /* DCA: 첫 매수 → 익절(보유 0) → 다시 매수 */
    const d = Lux.botCreate(S, 1, { type: 'dca', name: '적립', budget: 1000 * U, intervalMin: 15, perUsdt: 100 * U, tpBp: 100, firstNow: true }, t);
    Lux.botOn(S, 1, d, t); t += 5000; Lux.botTick(S, tk(t, 90000 * U)); t += 5000; Lux.botTick(S, tk(t, 92000 * U));
    t += 16 * 60000; Lux.botTick(S, tk(t, 91000 * U));
    /* 그리드: 내렸다 올랐다 두 번 */
    const g = Lux.botCreate(S, 3, { type: 'grid', name: '그리드', budget: 1000 * U, low: 80000 * U, high: 100000 * U, cells: 4, perCell: 100 * U, stopPx: 0 }, t);
    Lux.botOn(S, 3, g, t);
    for (const p of [99000, 93000, 88000, 96000, 99500, 93000, 87000, 96000, 99500, 93000]) { t += 5000; Lux.botTick(S, tk(t, p * U)) }
    /* 정산한 봇 */
    const c = Lux.botCreate(S, 2, { type: 'grid', name: '닫을것', budget: 500 * U, low: 80000 * U, high: 100000 * U, cells: 4, perCell: 100 * U, stopPx: 0 }, t);
    Lux.botOn(S, 2, c, t); for (const p of [99000, 93000, 96000]) { t += 5000; Lux.botTick(S, tk(t, p * U)) }
    t += 5000; Lux.botClose(S, 2, c, tk(t, 96000 * U));
    return S;
  }
  const S0 = world(), s0 = J(S0);
  T(Lux.check(S0), '시험 장부가 엔진 검사를 통과');
  T(S0.ex.bt.length >= 6 && S0.ex.pos.filter(p => p.st === 'closed').length === 2, `체결 ${S0.ex.bt.length}건·닫힌 포지션 2`);

  /* 1. 잔고 일치 */
  const r = arcPlan(Lux, S0, { cut: ALL, arc: 1 });
  T(r.ok, '이력 빼내기 ok ' + (r.why || ''));
  T(J(S0) === s0, '입력 장부를 바꾸지 않음');
  if (r.ok) {
    const S2 = r.S2;
    T(Lux.check(S2), '빼낸 뒤 엔진 검사 통과');
    T(balPrint(Lux, S0) === balPrint(Lux, S2), '모든 (회원·계정·자산) 잔고와 봇 잔고가 앞뒤 같음');
    for (const who of [1, 2, 3]) for (const a of ['spot', 'fut']) for (const s of ['tUSDT', 'tBTC'])
      T(Lux.exBal(S0, who, a, s) === Lux.exBal(S2, who, a, s), `회원 ${who} ${a} ${s} 잔고 같음`);
    for (const b of S0.ex.bots) T(J(Lux.botView(S0, b.id, 90000 * U).cash) === J(Lux.botView(S2, b.id, 90000 * U).cash), `봇 ${b.id} 현금 같음`);
    T(r.out.conv.length === 1 && r.out.conv[0].luxTx === null, '현물끼리 변환 1건만 빠짐(LUX 낀 변환은 남음)');
    T(S2.ex.conv.every(c => c.luxTx !== null || c.id === Math.max(...S0.ex.conv.map(x => x.id))), '남은 변환은 LUX 낀 것(또는 가장 큰 번호)');
    T(r.out.pos.length === 2 && S2.ex.pos.some(p => p.st === 'open'), '닫힌 포지션 2개 빠지고 열린 포지션 남음');
    T(r.out.bt.length > 0 && r.out.led.length > 0, `빠진 체결 ${r.out.bt.length}·줄 ${r.out.led.length}`);
    T(r.plan.carry.every(e => e.arc === 1) && r.plan.carry.length > 0, '이월 줄에 arc 표시');
    T(r.plan.after.bytes < r.plan.before.bytes, `장부 크기 ${r.plan.before.bytes} → ${r.plan.after.bytes}`);
    const mx = k => Math.max(...S0.ex[k].map(x => x.id));
    for (const k of ['bt', 'pos', 'conv']) T(S2.ex[k].some(x => x.id === mx(k)), `${k} 가장 큰 번호는 남음`);
    T(S2.ex.led.some(e => e.id === mx('led')) && !r.out.led.some(e => e.id === mx('led')), 'led 가장 큰 번호는 남음');
    T(S2.ex.bots.length === S0.ex.bots.length, '봇 항목은 모두 남음');
    const closed = S2.ex.bots.find(b => b.st === 'closed');
    T(closed && !S2.ex.bt.some(f => f.bot === closed.id) && closed.arc && closed.arc.n > 0, '정산한 봇의 체결은 모두 빠지고 누계(arc)가 남음');
    /* 새 번호가 겹치지 않음: 빼낸 뒤 거래를 더 해도 이력 번호와 안 겹침 */
    const S3 = JSON.parse(J(S2)); Lux.xfer(S3, 2, 's2f', 1 * U); Lux.xfer(S3, 2, 'f2s', 1 * U);
    const ids = new Set(r.out.led.map(e => e.id)); T(!S3.ex.led.slice(-4).some(e => ids.has(e.id)) && Lux.check(S3), '빼낸 뒤 새 거래 가능·번호 안 겹침');
    /* 2. 두 번 돌리기: 이월 줄이 접혀 늘지 않음 */
    const r2 = arcPlan(Lux, S3, { cut: ALL, arc: 2 });
    T(r2.ok, '두 번째 빼내기 ok ' + (r2.why || ''));
    if (r2.ok) {
      T(Lux.check(r2.S2) && balPrint(Lux, S3) === balPrint(Lux, r2.S2), '두 번째도 잔고 같음');
      T(r2.S2.ex.led.filter(e => e.arc !== undefined).length <= r.plan.carry.length + 2, `이월 줄 수 ${r.plan.carry.length} → ${r2.S2.ex.led.filter(e => e.arc !== undefined).length} (쌓이지 않음)`);
      T(r2.S2.ex.led.every(e => e.arc === undefined || e.arc === 2), '지난 이월 줄은 접힘');
      const u2 = arcUndo(Lux, r2.S2, r2.out, r2.plan);
      T(u2.ok && balPrint(Lux, u2.S) === balPrint(Lux, S3), '두 번째 되돌리기 잔고 같음');
    }
    /* 3. 되돌리기 */
    const u = arcUndo(Lux, S2, r.out, r.plan);
    T(u.ok, '되돌린 장부 엔진 검사 통과');
    T(J(u.S.ex.led.map(e => e.id).sort((a, b) => a - b)) === J(S0.ex.led.map(e => e.id).sort((a, b) => a - b)), '되돌리면 led 번호가 원래와 같음');
    T(J(u.S.ex.led) === J(S0.ex.led) && J(u.S.ex.bt) === J(S0.ex.bt) && J(u.S.ex.pos) === J(S0.ex.pos) && J(u.S.ex.conv) === J(S0.ex.conv), '되돌리면 led·bt·pos·conv가 원래와 글자까지 같음');
    T(J(u.S.ex.bots) === J(S0.ex.bots), '되돌리면 봇 항목(arc 누계 포함)이 원래와 같음');

    /* 8. 화면 되붙이기(lux_srv.js arcUndoAll · lux_30 · 러너 v26): 이력 표 줄로 빼기 전 장부를 다시 만든다.
          거래 이력 화면이 지난 기록을 잃지 않는지, [끄기] 합치기가 옮긴 기록까지 받는지 둘 다 이것 하나로 본다 */
    const LuxSrv = require('../lux_srv.js');
    T(typeof LuxSrv.arcUndoAll === 'function', '8 LuxSrv.arcUndoAll 이 있다');
    const rb = arcPlan(Lux, S3, { cut: ALL, arc: 2 });
    if (typeof LuxSrv.arcUndoAll === 'function' && rb.ok) {
      const rowsOf = x => [...['led', 'bt', 'pos', 'conv'].flatMap(k => x.out[k].map(i => ({ arc: x.plan.arc, part: k, item: i }))), { arc: x.plan.arc, part: 'plan', item: x.plan }];
      const rows = JSON.parse(J([...rowsOf(r), ...rowsOf(rb)])), cur = JSON.parse(J(rb.S2)), cj = J(cur);
      const V = LuxSrv.arcUndoAll(cur, rows);
      /* 기대값: 두 번째 묶음 전 장부(S3, 첫 묶음 이월 줄이 있음)에서 첫 묶음도 서버 arcUndo 로 되돌린 것 = 처음 장부 + 그 뒤 이체 두 줄 */
      const EX = arcUndo(Lux, S3, r.out, r.plan).S;
      T(J(cur) === cj, '8 입력 장부를 바꾸지 않음');
      for (const k of ['led', 'bt', 'pos', 'conv', 'bots']) T(J(V.ex[k]) === J(EX.ex[k]), `8 두 묶음을 되붙이면 ${k} 가 처음 장부(+뒤 거래)와 글자까지 같음`);
      T(Lux.check(V) && balPrint(Lux, V) === balPrint(Lux, S3) && balPrint(Lux, V) === balPrint(Lux, cur), '8 되붙인 장부 검사 통과·잔고 같음');
      T(J(EX.ex.led.slice(0, S0.ex.led.length)) === J(S0.ex.led) && EX.ex.led.length > S0.ex.led.length && !EX.ex.led.some(e => e.arc !== undefined), '8 (기대값 확인) 이월 줄 없이 처음 줄 그대로 + 뒤 이체 줄');
      T(J(LuxSrv.arcUndoAll(cur, rows.slice().reverse())) === J(V), '8 줄 순서가 섞여 와도 같음');
      T(J(LuxSrv.arcUndoAll(cur, rows.concat(rowsOf(rb)))) === J(V), '8 같은 묶음이 두 번 와도 줄이 겹치지 않음');
      const noPlan2 = rows.filter(x => !(x.part === 'plan' && x.arc === 2));
      T(J(LuxSrv.arcUndoAll(cur, noPlan2)) === cj, '8 최근 묶음의 plan 이 없으면 아무것도 붙이지 않음(잔고 두 번 세기 방지)');
      T(J(LuxSrv.arcUndoAll(cur, [])) === cj && LuxSrv.arcUndoAll(null, rows) === null, '8 이력 없음·장부 없음은 그대로');
      /* 회원 화면: lux_s_get 과 같은 거르기(회원 줄·회원 봇 체결만) + lux_hist_get 과 같은 거르기(plan 의 carry·folded·botArc 도 회원 것만) */
      const mv = (S, w) => { const X = JSON.parse(J(S)).ex, bots = X.bots.filter(b => b.who === w), bid = new Set(bots.map(b => b.id));
        return { ex: Object.assign(X, { bots, bt: X.bt.filter(t => bid.has(t.bot)), led: X.led.filter(t => t.who === w), pos: X.pos.filter(t => t.who === w), conv: X.conv.filter(t => t.who === w) }) } };
      const mrows = (R, w, bid) => R.filter(x => x.part === 'plan' || (x.part === 'bt' ? bid.has(x.item.bot) : x.item.who === w)).map(x => x.part !== 'plan' ? x : { arc: x.arc, part: 'plan', item: {
        arc: x.item.arc, cut: x.item.cut, carry: x.item.carry.filter(e => e.who === w), folded: x.item.folded.filter(e => e.who === w),
        botArc: Object.fromEntries(Object.entries(x.item.botArc).filter(([k]) => bid.has(Number(k)))) } });
      for (const w of [1, 2, 3]) {
        const bid = new Set(cur.ex.bots.filter(b => b.who === w).map(b => b.id)), mr = mrows(rows, w, bid), Vm = LuxSrv.arcUndoAll(mv(cur, w), mr), Em = mv(EX, w);
        T(['led', 'bt', 'pos', 'conv', 'bots'].every(k => J(Vm.ex[k]) === J(Em.ex[k])), `8 회원 ${w} 화면: 되붙이면 빼기 전 회원 화면과 같음 (줄 ${Em.ex.led.length})`);
      }
      if (process.env.ARC_DUMP) require('fs').writeFileSync(process.env.ARC_DUMP, J({ rows, bots: cur.ex.bots.map(b => ({ id: b.id, who: b.who })),
        m: Object.fromEntries([1, 2, 3].map(w => [w, mrows(rows, w, new Set(cur.ex.bots.filter(b => b.who === w).map(b => b.id)))])) }));
    } else T(false, '8 두 번째 빼내기 준비 ' + (rb.why || ''));
  }
  /* 4. 빈 장부·뺄 것 없음 */
  { const E = Lux.seed(), e0 = J(E); const x = arcPlan(Lux, E, { cut: ALL, arc: 1 }); T(!x.ok && J(E) === e0, '빈 장부: 하지 않음 ' + x.why) }
  { const x = arcPlan(Lux, S0, { cut: NONE, arc: 1 }); T(!x.ok && /없습니다/.test(x.why), '기준 시각보다 오래된 것 없음: 하지 않음') }
  /* 5. 잘못된 입력은 거절 */
  T(!arcPlan(Lux, S0, { cut: ALL, arc: 0 }).ok && !arcPlan(Lux, S0, { arc: 1 }).ok && !arcPlan(null, S0, { cut: ALL, arc: 1 }).ok, 'opt·엔진 없음 거절');
  { const B = JSON.parse(s0); B.ex.led[3].amt += 1; T(!arcPlan(Lux, B, { cut: ALL, arc: 1 }).ok, '검사 실패 장부는 손대지 않음') }
  /* 6. 오래된 것만: 가운데 시각을 기준으로 하면 그 앞 묶음만 빠짐 */
  { const B = JSON.parse(s0); B.ex.led.forEach((e, i) => { e.at = i < B.ex.led.length / 2 ? '2026-12-01 00:00' : '2026-12-23 00:00' });
    const x = arcPlan(Lux, B, { cut: '2026-12-10 00:00', arc: 1 });
    T(!x.ok || x.out.led.every(e => e.at < '2026-12-10 00:00'), '기준 시각 뒤의 줄은 빼지 않음');
    T(!x.ok || balPrint(Lux, B) === balPrint(Lux, x.S2), '일부만 빼도 잔고 같음') }
  /* 7. 이월 줄이 가장 최근 줄이면 하지 않음(번호 다시 쓰기 방지) */
  if (r.ok) { const x = arcPlan(Lux, r.S2, { cut: ALL, arc: 2 }); T(!x.ok, '이월 줄이 맨 끝이면 하지 않음 ' + (x.why || '')) }
  console.log(`arc: ${n - bad}/${n} 통과`); process.exit(bad ? 1 : 0);
})();
