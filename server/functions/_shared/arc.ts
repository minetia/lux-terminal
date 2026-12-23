/* arc.ts — 2단계 "서버 이력": 장부에서 오래된 기록을 묶음째 빼내고, 바뀐 잔고는 이월 줄로 되돌려 넣는다.
   설계: E:\md\lux\20261223_서버이력_2단계_설계.md
   - 엔진(lux_engine.js)은 고치지 않는다. 엔진 함수(check·exBal·botBal)만 부른다.
   - 순수 함수: 입력 S 를 바꾸지 않는다(JSON 복사). 저장·네트워크 없음.
   - 앞뒤 검사(check, 모든 exBal, 모든 botBal, 봇 cells/heldSat, 항목 대조) 중 하나라도 틀리면 {ok:false} — 아무것도 바꾸지 않는다.

   arcPlan(L, S, opt) → { ok, why?, S2?, out?: {led,bt,pos,conv}, plan? }
     opt.cut   : 이 문자열(엔진 now() 모양 'YYYY-MM-DD HH:MM')보다 **앞선** 묶음만 뺀다
     opt.arc   : 이번 이력 묶음 번호(정수 ≥1). 이월 줄과 봇 누계에 붙는다
     opt.min   : 뺄 줄이 이보다 적으면 하지 않는다(기본 1) */

const J = (x: any) => JSON.stringify(x);
const cp = (x: any) => JSON.parse(J(x));
const I = Number.isInteger;
const maxId = (a: any[]) => a.reduce((m, x) => Math.max(m, x.id), 0);

export type ArcOut = { led: any[]; bt: any[]; pos: any[]; conv: any[] };

/** 잔고 지문: 모든 (who,acct,asset) exBal 과 봇별 botBal. 앞뒤 비교용 */
export function balPrint(L: any, S: any): string {
  const keys = new Set<string>();
  for (const e of S.ex.led) keys.add(J([e.who, e.acct, e.asset]));
  const o: Record<string, any> = {};
  for (const k of [...keys].sort()) {
    const [who, a, s] = JSON.parse(k);
    const v = L.exBal(S, who, a, s);
    if (v !== 0) o[k] = v;                                 /* 0 인 칸은 줄이 없어져도 같다 */
  }
  for (const b of (S.ex.bots || [])) {
    o[`bot#${b.id}|tUSDT`] = L.botBal(S, b.id, 'tUSDT');
    o[`bot#${b.id}|tBTC`] = L.botBal(S, b.id, 'tBTC');
    o[`bot#${b.id}|state`] = J(b.type === 'grid' ? (b.state && b.state.cells) : (b.state && b.state.heldSat)) as any;
  }
  return J(o);
}

/** 이 장부에서 0 이 아닌 잔고만 (who,acct,asset)으로 */
function sumBy(rows: any[], keyOf: (e: any) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of rows) { const k = keyOf(e); m.set(k, (m.get(k) || 0) + e.amt) }
  return m;
}

export function arcPlan(L: any, S0: any, opt: { cut: string; arc: number; min?: number }) {
  const no = (why: string) => ({ ok: false as const, why });
  if (!L || typeof L.check !== 'function') return no('엔진이 없습니다.');
  if (!opt || typeof opt.cut !== 'string' || !I(opt.arc) || opt.arc < 1) return no('opt(cut·arc)가 올바르지 않습니다.');
  if (!S0 || !S0.ex || !Array.isArray(S0.ex.led)) return no('장부 모양이 올바르지 않습니다.');
  if (!L.check(S0)) return no('원래 장부가 검사를 통과하지 못합니다.');
  const S = cp(S0), X = S.ex, cut = opt.cut;
  const led: any[] = X.led, bt: any[] = X.bt || [], pos: any[] = X.pos || [], conv: any[] = X.conv || [];
  const bots: any[] = X.bots || [];
  const old = (at: any) => typeof at === 'string' && at < cut;
  const mx = { led: maxId(led), bt: maxId(bt), pos: maxId(pos), conv: maxId(conv) };

  const dropLed = new Set<number>(), dropBt = new Set<number>(), dropPos = new Set<number>(), dropConv = new Set<number>();
  const takeRows = (rows: any[]) => {                     /* 묶음 전체가 오래됐고 가장 큰 id 가 아니면 뺀다 */
    if (!rows.length) return false;
    if (rows.some(e => !old(e.at) || e.id === mx.led || dropLed.has(e.id))) return false;
    for (const e of rows) dropLed.add(e.id);
    return true;
  };

  /* ① 지난번 이월 줄: 늘 접는다(시간 무관). 단 가장 큰 id 는 남긴다 → 그 경우 이번엔 접지 않는다 */
  const arcRows = led.filter(e => e.arc !== undefined);
  if (arcRows.some(e => e.id === mx.led)) return no('가장 최근 줄이 이월 줄이라 이번에는 하지 않습니다.');
  for (const e of arcRows) dropLed.add(e.id);

  /* ② 현물↔현물 변환(LUX 없음) */
  for (const c of conv) {
    if (c.luxTx !== null || c.id === mx.conv) continue;
    const R = led.filter(e => e.ref === c.id && (e.kind === 'conv' || e.kind === 'fee') && e.fut === undefined && e.arc === undefined);
    if (takeRows(R)) dropConv.add(c.id);
  }

  /* ③ 이체 짝: 붙은 id 두 줄(같은 who, xfer, 합 0) */
  {
    const xs = led.filter(e => e.kind === 'xfer' && e.arc === undefined).sort((a, b) => a.id - b.id);
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1];
      if (b.id === a.id + 1 && a.who === b.who && a.asset === b.asset && a.amt + b.amt === 0 && a.acct !== b.acct) {
        if (takeRows([a, b])) i++;
      }
    }
  }

  /* ④ 닫힌 포지션 */
  for (const p of pos) {
    if (p.st !== 'closed' || p.id === mx.pos) continue;
    const R = led.filter(e => e.fut === p.id);
    if (takeRows(R)) dropPos.add(p.id);
  }

  /* ⑤ 봇: 닫힌 봇은 체결·이동 전부, 켜진(닫히지 않은) 봇은 sat 이 맞는 매수·매도 짝(그리드: 같은 cell, DCA: 보유 0 지점까지) */
  const botAdd = new Map<number, any>();                 /* 봇 표시 누계(b.arc)에 더할 몫 */
  const addFills = (bid: number, fs: any[]) => {
    const a = botAdd.get(bid) || { n: 0, buyU: 0, sellU: 0, buySat: 0, sellSat: 0, feeU: 0, feeSat: 0 };
    for (const f of fs) {
      a.n++; if (f.side === 'buy') { a.buyU += f.usdt; a.buySat += f.sat } else { a.sellU += f.usdt; a.sellSat += f.sat }
      if (f.feeAsset === 'tUSDT') a.feeU += f.fee; else a.feeSat += f.fee;
    }
    botAdd.set(bid, a);
  };
  const fillRows = (f: any) => led.filter(e => e.kind === 'bot' && e.ref === f.id && e.bot === f.bot);
  const takeFills = (fs: any[]) => {                     /* 체결 묶음 전체가 뺄 수 있을 때만 */
    if (!fs.length || fs.some(f => f.id === mx.bt || dropBt.has(f.id))) return false;
    const rows = fs.flatMap(fillRows);
    if (rows.length < fs.length * 4) return false;
    if (!takeRows(rows)) return false;
    for (const f of fs) dropBt.add(f.id);
    return true;
  };
  for (const b of bots) {
    const F = bt.filter(f => f.bot === b.id).sort((x, y) => x.id - y.id);
    if (b.st === 'closed') {
      const mv = led.filter(e => e.kind === 'botx' && e.bot === b.id && e.arc === undefined);
      /* 체결·이동을 한꺼번에: 하나라도 못 빼면 그대로 둔다 */
      const rows = [...F.flatMap(fillRows), ...mv];
      if (F.some(f => f.id === mx.bt)) continue;
      if (rows.length && takeRows(rows)) { for (const f of F) dropBt.add(f.id); addFills(b.id, F) }
      continue;
    }
    if (b.type === 'grid') {
      const used = new Set<number>();
      for (let i = 0; i < F.length; i++) {
        const s = F[i]; if (s.side !== 'sell' || used.has(s.id)) continue;
        for (let j = i - 1; j >= 0; j--) {
          const q = F[j];
          if (q.side === 'buy' && !used.has(q.id) && q.cell === s.cell && q.sat === s.sat) {
            if (takeFills([q, s])) { used.add(q.id); used.add(s.id); addFills(b.id, [q, s]) }
            break;
          }
        }
      }
    } else {
      /* DCA: 앞에서부터 보유 sat 이 0 이 되는 마지막 지점까지 */
      let held = 0, cutAt = -1;
      for (let i = 0; i < F.length; i++) { held += F[i].side === 'buy' ? F[i].sat : -F[i].sat; if (held === 0) cutAt = i }
      for (let k = cutAt; k >= 0; k--) {                  /* 가장 긴 오래된 앞부분부터 */
        let h = 0; for (let i = 0; i <= k; i++) h += F[i].side === 'buy' ? F[i].sat : -F[i].sat;
        if (h !== 0) continue;
        const part = F.slice(0, k + 1);
        if (takeFills(part)) { addFills(b.id, part); break }
      }
    }
  }

  const outLed = led.filter(e => dropLed.has(e.id));
  const realOut = outLed.filter(e => e.arc === undefined);
  if (realOut.length < (opt.min ?? 1)) return no('뺄 기록이 없습니다.');

  /* ⑥ 이월 줄 만들기 */
  const keep = led.filter(e => !dropLed.has(e.id));
  const spotC = sumBy(outLed.filter(e => e.acct === 'spot'), e => `${J(e.who)}|${e.asset}`);
  const futC = sumBy(outLed.filter(e => e.acct === 'fut'), e => `${J(e.who)}|${e.asset}`);
  const botC = sumBy(outLed.filter(e => e.acct === 'bot'), e => `${e.bot}|${J(e.who)}|${e.asset}`);
  const carry: any[] = [];
  let nid = mx.led;
  const row = (o: any) => { carry.push(Object.assign({ id: ++nid, at: cut, day: cut.slice(0, 10) }, o, { arc: opt.arc })) };
  const addSpot = (who: any, asset: string, amt: number) => { const k = `${J(who)}|${asset}`; spotC.set(k, (spotC.get(k) || 0) + amt) };
  for (const [k, amt] of botC) {
    if (amt === 0) continue;
    const [bid, w, asset] = k.split('|'), who = JSON.parse(w);
    if (asset !== 'tUSDT') return no(`봇 ${bid}의 빼낸 몫에 BTC 가 남습니다(짝이 맞지 않음).`);
    row({ who, acct: 'bot', asset, amt, kind: 'botx', ref: +bid, bot: +bid });
    row({ who, acct: 'spot', asset, amt: -amt, kind: 'botx', ref: +bid, bot: +bid });
    addSpot(who, asset, amt);
  }
  for (const [k, amt] of futC) {
    if (amt === 0) continue;
    const [w, asset] = k.split('|'), who = JSON.parse(w);
    row({ who, acct: 'fut', asset, amt, kind: 'xfer', ref: null });
    row({ who, acct: 'spot', asset, amt: -amt, kind: 'xfer', ref: null });
    addSpot(who, asset, amt);
  }
  for (const [k, amt] of spotC) {
    if (amt === 0) continue;
    const [w, asset] = k.split('|'), who = JSON.parse(w);
    row({ who, acct: 'spot', asset, amt, kind: 'seed', ref: null });
  }

  X.led = [...keep, ...carry];
  if (X.bt) X.bt = bt.filter(f => !dropBt.has(f.id));
  if (X.pos) X.pos = pos.filter(p => !dropPos.has(p.id));
  if (X.conv) X.conv = conv.filter(c => !dropConv.has(c.id));
  for (const b of bots) {
    const a = botAdd.get(b.id); if (!a) continue;
    const o = b.arc || { n: 0, buyU: 0, sellU: 0, buySat: 0, sellSat: 0, feeU: 0, feeSat: 0 };
    for (const k of Object.keys(a)) o[k] = (o[k] || 0) + a[k];
    b.arc = o;
  }

  /* ⑦ 앞뒤 검사 */
  if (!L.check(S)) return no('빼낸 뒤 장부가 검사를 통과하지 못합니다.');
  if (balPrint(L, S0) !== balPrint(L, S)) return no('빼낸 뒤 잔고가 달라집니다.');
  const out: ArcOut = {
    led: realOut, bt: bt.filter(f => dropBt.has(f.id)),
    pos: pos.filter(p => dropPos.has(p.id)), conv: conv.filter(c => dropConv.has(c.id)),
  };
  const cnt = (a: any[]) => a.length;
  if (cnt(keep) + cnt(outLed) !== cnt(led) || cnt(X.bt || []) + cnt(out.bt) !== cnt(bt)
    || cnt(X.pos || []) + cnt(out.pos) !== cnt(pos) || cnt(X.conv || []) + cnt(out.conv) !== cnt(conv))
    return no('항목 수가 맞지 않습니다.');
  const plan = {
    arc: opt.arc, cut,
    ids: { led: realOut.map(e => e.id), bt: out.bt.map(f => f.id), pos: out.pos.map(p => p.id), conv: out.conv.map(c => c.id) },
    folded: arcRows,                                       /* 접은 지난 이월 줄(되돌릴 때 다시 넣는다) */
    carry, botArc: Object.fromEntries(botAdd),
    before: { bytes: J(S0).length, nled: led.length }, after: { bytes: J(S).length, nled: X.led.length },
  };
  return { ok: true as const, S2: S, out, plan };
}

/** 되돌리기: 이력에서 꺼낸 out·plan 으로 원래 모양을 다시 만든다(시험·되돌리기 SQL 근거) */
export function arcUndo(L: any, S2: any, out: ArcOut, plan: any) {
  const S = cp(S2), X = S.ex;
  const carryIds = new Set(plan.carry.map((e: any) => e.id));
  X.led = [...X.led.filter((e: any) => !carryIds.has(e.id)), ...cp(out.led), ...cp(plan.folded)].sort((a: any, b: any) => a.id - b.id);
  if (X.bt || out.bt.length) X.bt = [...(X.bt || []), ...cp(out.bt)].sort((a: any, b: any) => a.id - b.id);
  if (X.pos || out.pos.length) X.pos = [...(X.pos || []), ...cp(out.pos)].sort((a: any, b: any) => a.id - b.id);
  if (X.conv || out.conv.length) X.conv = [...(X.conv || []), ...cp(out.conv)].sort((a: any, b: any) => a.id - b.id);
  for (const b of (X.bots || [])) {
    const a = plan.botArc[b.id]; if (!a || !b.arc) continue;
    for (const k of Object.keys(a)) b.arc[k] -= a[k];
    if (Object.values(b.arc).every((v: any) => v === 0)) delete b.arc;
  }
  return { ok: !!L.check(S), S };
}
