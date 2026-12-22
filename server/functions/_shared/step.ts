/* step.ts — 러너 "한 판"을 순수 함수로. 계획서 docs/plan-server.md 5장 3-4 · 7장 1단계.

   step(S, fautoRows, stRows, bars, tk, opts?) → {S2, decisions, exits, fills, st2, changed, ...}
   opts.spot === false → ① 현물 봇을 건너뛴다(v19, 진짜 장부 id=1 용). 기본은 셋 다 돈다.

   지키는 것
   - **Bybit도 DB도 부르지 않는다.** 시각은 `tk`로만 받는다. `Date.now()`·`Math.random()`을 쓰지 않는다.
   - 엔진(`lux_engine.js`·`lux_sig.js`)을 **고치지 않는다.** 불러 쓰기만 한다(`lux_load.ts`).
   - 차례는 브라우저 `bot.html`의 `poll()`과 **똑같다**:
       ① 현물 봇 `BotRun.step` → `Lux.botTick`
       ② 선물 감시 `ftStep`  → `Lux.futTick`
       ③ 회원마다 `faStep`   → `Lux.futBar` → `Lux.futSig` (**한 묶음**, 브라우저가 `app.run` 한 번 안에서 그렇게 한다)
     (`poll()`의 네 번째 `sgStep()`은 화면 계산만 하고 장부를 건드리지 않아 여기에 없다.)
   - **한 묶음 = 브라우저 `app.run` 한 번.** 복사본에 적용 → `Lux.check` 통과할 때만 반영.
     통과하지 못하면 그 묶음은 **버리고**(앞 묶음의 결과는 살린다) 까닭을 `errs`에 적는다. 그 묶음의 판단·청산 기록도 내지 않는다.
   - **판단 기록은 쓰기가 성공했을 때만 낸다** — 브라우저 `faStep`의 `if(ok&&r)`와 같다.
   - `decisions`의 칸은 `lux_flog.js`의 `rowOf`/`fixRow`를 그대로 본떴다(그 파일은 고치지 않았다):
     `at,pre,tf,bar,src,side,act,why,mg,age,el,blk,pos,note` + 서버가 쓰는 `member_id`·`key`.
     `why`가 `/^이미 처리한/`이면, 신호 봉이 없으면 내지 않는다. `src==='ib'`면 신호 봉은 마지막 봉이다.

   들어오는 것
     S          장부(그대로 두고 복사본에서 돈다)
     fautoRows  [{member_id|who, preset|p, on, mg, lev, tp, sl, note?}]  — `lux_fauto` 칸 그대로(mg·lev·tp·sl은 글자)
     stRows     [{member_id|who, tf, st}]  — 신호 상태 `fst`. 없으면 빈 것으로 본다
     bars       {'15m':[{time,open,high,low,close,volume}], '1h':[…]} — 봉 단위별. 시각(time)은 **초**
     tk         {now, px, at}  — ms·µUSDT·ms. 시세가 없으면 px·at 를 null 로.

   돌려주는 것
     S2         반영된 장부(들어온 S는 건드리지 않는다)
     decisions  판단 기록 줄(쓰기 성공분만)
     exits      청산 한 줄씩 [{src:'tick'|'bar'|'sig', …futClose가 돌려준 것}]
     fills      이 판에 새로 생긴 현물 봇 체결(S.ex.bt 에 붙은 줄)
     st2        [{member_id, tf, st}] 바뀐 신호 상태
     changed    **실제로 바뀐 것이 있는가**(체결·진입·청산·봇 상태 …). 판마다 바뀌는 lastTick·tickAt·botRunAt만
                바뀐 경우는 false다 — 계획서 5장 3-5의 "그 판에 쓰지 않음" 판단에 쓴다.
     touched    lastTick까지 포함해 무엇이라도 바뀌었는가(러너가 끝낼 때 한 번 쓰는 판단에 쓴다)
     errs       버린 묶음 [{unit, who, why}]
     notes      판정하지 않고 건너뛴 까닭 [{who, why}] (시세 없음·칸 잘못·봉 모자람)
     ran        돈 묶음 이름들 */

import { loadEngine, type Engine } from './lux_load.ts';

let ENG: Engine | null = null;
/** 엔진을 불러 둔다(한 번). 러너는 요청마다 부르면 된다 — 두 번째부터는 캐시다. */
export async function ready(): Promise<Engine> { if (!ENG) ENG = await loadEngine(); return ENG; }
/** 시험에서 다른 길로 불러온 엔진을 꽂을 때 쓴다. */
export function setEngine(e: Engine | null): void { ENG = e; }
export function engine(): Engine {
  if (!ENG) throw new Error('엔진을 먼저 불러오세요: await ready()');
  return ENG;
}

/* ===================== lux_flog.js 의 줄 만들기 (본뜬 것 — 그 파일은 고치지 않았다) ===================== */
const isObj = (o: any) => !!o && typeof o === 'object' && !Array.isArray(o);
const str = (v: any, n?: number) => String(v == null ? '' : v).trim().slice(0, n == null ? 160 : n);
const num = (v: any) => (typeof v === 'number' && isFinite(v)) ? v : null;
const int = (v: any) => Number.isInteger(v) ? v : null;
const ACTS = ['enter', 'skip', 'hold', 'exitOnly', 'none'];
const DUPWHY = /^이미 처리한/;

/** lux_flog.js fixRow 와 같다. 칸만 서버 꼴(v 없음)이다. */
export function fixRow(r: any): any {
  if (!isObj(r)) return null;
  const bar = num(r.bar); if (bar == null) return null;
  const pre = str(r.pre, 40); if (!pre) return null;
  const act = ACTS.indexOf(r.act) >= 0 ? r.act : 'none';
  return {
    at: num(r.at), pre: pre, tf: r.tf == null ? null : str(r.tf, 8), bar: bar,
    src: r.src === 'ib' ? 'ib' : r.src === 'bar' ? 'bar' : null,
    side: r.side === 1 ? 1 : r.side === -1 ? -1 : 0, act: act, why: str(r.why),
    mg: num(r.mg), age: num(r.age), el: num(r.el), blk: r.blk == null ? null : str(r.blk, 80),
    pos: int(r.pos), note: r.note == null || r.note === '' ? null : str(r.note, 60),
  };
}

/** lux_flog.js rowOf 와 같다. 적을 것이 아니면 null. */
export function rowOf(res: any, meta: any): any {
  if (!isObj(res)) return null;
  meta = meta || {};
  const why = str(res.why);
  if (DUPWHY.test(why)) return null;                       /* 되풀이 확인은 쌓지 않는다 */
  const arr = Array.isArray(meta.arr) ? meta.arr : null;
  const barFix = (arr && Number.isInteger(res.i) && isObj(arr[res.i])) ? num(arr[res.i].time) : num(meta.bar);
  const barNow = (arr && arr.length && isObj(arr[arr.length - 1])) ? num(arr[arr.length - 1].time) : num(meta.barNow);
  const src = res.src === 'ib' ? 'ib' : res.src === 'bar' ? 'bar' : null;
  const bar = src === 'ib' ? (barNow == null ? barFix : barNow) : barFix;
  if (bar == null) return null;                            /* 신호 봉이 없으면 적지 않는다 */
  return fixRow({
    at: meta.at, pre: meta.pre, tf: meta.tf, bar: bar, src: src, side: res.side,
    act: res.act, why: why, mg: res.mg, age: res.age, el: res.el, blk: res.blk,
    pos: Number.isInteger(res.pos) ? res.pos : (isObj(res.pos) ? int(res.pos.id) : null),
    note: meta.note,
  });
}

/** 같은 신호를 가리는 열쇠 — `lux_flog.js`의 `pre|tf|bar|src` 앞에 회원을 더한 것 */
export const keyOf = (member_id: any, r: any) =>
  r ? [member_id, r.pre, r.tf == null ? '' : r.tf, r.bar, r.src || 'bar'].join('|') : '';

/* ===================== 브라우저 bot.html 의 칸 만들기 ===================== */
const MEM = (o: any) => (o && (o.member_id != null ? o.member_id : o.who));
const PRE = (o: any) => (o && (o.preset != null ? o.preset : o.p));

/** 실효 배율 — 브라우저 `faMax()`·`faEff()`. 한도는 **장부**에서 읽는다(fauto가 아니다). */
export const faMax = (S: any) => (S && S.ex && S.ex.cfg && S.ex.cfg.maxLev != null) ? S.ex.cfg.maxLev : 20;
export const faEff = (S: any, lev: any) => Math.min(Number(lev), faMax(S));

/** 브라우저 `faCfg()`와 똑같다(검사 문구까지). 잘못된 칸이면 throw. */
export function faCfg(S: any, fa: any): any {
  const Sig = engine().LuxSig;
  const pre = PRE(fa);
  if (!Sig.known(pre)) throw new Error('모르는 프리셋입니다: ' + str(pre, 40));
  const p = Sig.preset(pre), mg = Number(fa.mg), lev = Number(fa.lev);
  const sMg = String(fa.mg == null ? '' : fa.mg), sLev = String(fa.lev == null ? '' : fa.lev);
  if (!/^\d+(\.\d{1,6})?$/.test(sMg) || !(mg > 0)) throw new Error('증거금은 0보다 큰 숫자로 입력하세요.');
  if (!/^\d+$/.test(sLev) || lev < 1) throw new Error('레버리지는 1 이상의 정수로 입력하세요.');
  for (const k of ['tp', 'sl']) {
    const v = String(fa[k] == null ? '' : fa[k]);
    if (v !== '' && !/^\d+(\.\d+)?$/.test(v)) throw new Error((k === 'tp' ? '익절' : '손절') + '은 0 이상의 숫자로 입력하세요. 비우면 없음입니다.');
  }
  return Object.assign(p, { who: MEM(fa), mg, lev: faEff(S, lev), tp: Sig.pct(fa.tp), sl: Sig.pct(fa.sl) });
}

/** 브라우저 `faBars()`가 Bybit 응답에서 만드는 것과 같은 꼴로 추린다(시각은 초). */
export function normBars(a: any): any[] | null {
  if (!Array.isArray(a)) return null;
  return a
    .filter((d: any) => isObj(d))
    .map((d: any) => ({
      time: Math.floor(+d.time), open: +d.open, high: +d.high, low: +d.low, close: +d.close, volume: +d.volume || 0,
    }))
    .filter((d: any) => d.time > 0 && d.open > 0 && d.high > 0 && d.low > 0 && d.close > 0)
    .sort((x: any, y: any) => x.time - y.time);
}

/* ===================== 바뀐 것 재기 ===================== */
/** 판마다 저절로 바뀌는 칸(lastTick·tickAt·botRunAt·saved)을 뺀 모습 */
function normState(S: any): string {
  const c = structuredClone(S);
  delete c.saved;
  if (c.ex) {
    delete c.ex.botRunAt;
    for (const b of (c.ex.bots || [])) delete b.lastTick;
    for (const p of (c.ex.pos || [])) delete p.tickAt;
  }
  return JSON.stringify(c);
}

/* ===================== 한 판 ===================== */
export type StepOut = {
  S2: any; decisions: any[]; exits: any[]; fills: any[]; st2: any[];
  changed: boolean; touched: boolean; errs: any[]; notes: any[]; ran: string[];
};

/** opts.spot === false 이면 ① 현물 봇 묶음을 건너뛴다(v19 — 진짜 장부 id=1 은 아직 선물만 서버가 돌린다, 주군 결정 2026-12-23).
    opts 를 안 주거나 spot 이 false 가 아니면 지금과 똑같다. */
export type StepOpts = { spot?: boolean };

export function step(S: any, fautoRows: any[], stRows: any[], bars: any, tk: any, opts?: StepOpts): StepOut {
  const E = engine(), L = E.Lux;
  if (!isObj(tk) || !Number.isInteger(tk.now)) throw new Error('시각이 없습니다. tk={now,px,at}로 넘기세요.');
  if (!isObj(S)) throw new Error('장부가 없습니다.');

  const before = JSON.stringify(S), beforeNorm = normState(S);
  let cur = structuredClone(S);
  const bt0 = (cur.ex && cur.ex.bt ? cur.ex.bt.length : 0);

  const decisions: any[] = [], exits: any[] = [], errs: any[] = [], notes: any[] = [], ran: string[] = [];

  /* 신호 상태: 브라우저는 회원마다 `fst` 객체 하나를 들고 있다(프리셋이 하나뿐이라 봉 단위도 하나다).
     서버 표는 (member_id, tf)라 그 열쇠로 담고, 같은 회원·봉 단위면 같은 객체를 쓴다. */
  const stMap = new Map<string, { member_id: any; tf: any; st: any }>();
  for (const r of (Array.isArray(stRows) ? stRows : [])) {
    if (!isObj(r)) continue;
    stMap.set(String(MEM(r)) + '|' + String(r.tf), { member_id: MEM(r), tf: r.tf, st: isObj(r.st) ? structuredClone(r.st) : {} });
  }
  const stBefore = new Map<string, string>();
  for (const [k, v] of stMap) stBefore.set(k, JSON.stringify(v.st));

  /* 한 묶음 = 브라우저 app.run 한 번 */
  function unit(label: string, who: any, fn: (c: any) => any): { ok: boolean; out: any } {
    const c = structuredClone(cur);
    let out: any = null;
    try { out = fn(c); } catch (e: any) { errs.push({ unit: label, who, why: String(e && e.message || e) }); return { ok: false, out: null }; }
    if (!L.check(c)) { errs.push({ unit: label, who, why: '자료 검사에 걸려 반영하지 않았습니다.' }); return { ok: false, out: null }; }
    cur = c; ran.push(label);
    return { ok: true, out };
  }

  const hasPx = !!(tk.px && tk.at);                     /* 브라우저 tkNow(): px·at 둘 다 있어야 한다 */
  const tkPx = hasPx ? { now: tk.now, px: tk.px, at: tk.at } : null;
  const tag = (list: any[], src: string) => (list || []).map((x: any) => Object.assign({ src }, x));

  /* ---- ① 현물 봇 (브라우저 BotRun.step) — spot:false 면 건너뛴다 ---- */
  if (!(opts && opts.spot === false)) {
    const bots = (cur.ex && cur.ex.bots) || [];
    const sw = !!(cur.ex && cur.ex.cfg && cur.ex.cfg.botOn);
    if (sw && bots.some((b: any) => b.st === 'on')) {
      const age = Number.isInteger(tk.at) ? tk.now - tk.at : Infinity;
      let bTk: any = null;
      if (tk.px && tk.at && age <= 60000) bTk = { now: tk.now, px: tk.px, at: tk.at };
      else if (age > 60000) bTk = { now: tk.now, px: null, at: null };   /* 60초 넘게 시세 없음 → "가격 없음" */
      if (bTk) unit('botTick', null, (c: any) => L.botTick(c, bTk));
      else notes.push({ who: null, why: '시세가 묵었지만 아직 60초가 안 되어 봇을 돌리지 않았습니다.' });
    }
  }

  /* ---- ② 선물 감시 (브라우저 ftStep) ---- */
  {
    const open = ((cur.ex && cur.ex.pos) || []).some((x: any) => x.st === 'open');
    if (open) {
      if (!tkPx) notes.push({ who: null, why: '시세가 없어 선물 감시를 하지 않았습니다.' });
      else {
        const u = unit('futTick', null, (c: any) => L.futTick(c, tkPx));
        if (u.ok && u.out) exits.push(...tag(u.out.closed, 'tick'));
      }
    }
  }

  /* ---- ③ 선물 자동매매 (브라우저 faStep) — 회원마다 futBar + futSig 한 묶음 ---- */
  for (const fa of (Array.isArray(fautoRows) ? fautoRows : [])) {
    if (!isObj(fa) || !fa.on) continue;
    const who = MEM(fa);
    if (!tkPx) { notes.push({ who, why: '시세가 없어 판정하지 않았습니다.' }); continue; }
    let cfg: any;
    try { cfg = faCfg(cur, fa); } catch (e: any) { notes.push({ who, why: String(e && e.message || e) }); continue; }
    const arr = normBars(bars && bars[cfg.tf]);
    if (!arr || arr.length < 3) { notes.push({ who, why: '캔들을 받지 못해 판정하지 않았습니다.' }); continue; }
    const sk = String(who) + '|' + String(cfg.tf);
    if (!stMap.has(sk)) stMap.set(sk, { member_id: who, tf: cfg.tf, st: {} });
    const st = stMap.get(sk)!.st;
    const hold: any = { r: null };
    const u = unit('futSig', who, (c: any) => {
      const bar = L.futBar(c, arr, cfg.tf, tkPx);
      hold.r = L.futSig(c, arr, cfg, tkPx, st, tkPx.now);
      return { bar, r: hold.r };
    });
    if (u.ok && hold.r) {
      const out = u.out;
      exits.push(...tag(out.bar && out.bar.closed, 'bar'));
      if (hold.r.closed) exits.push(Object.assign({ src: 'sig' }, hold.r.closed));
      const row = rowOf(hold.r, { at: tkPx.now, pre: PRE(fa), tf: cfg.tf, arr: arr, note: fa.note || '' });
      if (row) decisions.push(Object.assign({ member_id: who }, row, { key: keyOf(who, row) }));
    }
  }

  /* ---- 결과 ---- */
  const st2: any[] = [];
  for (const [k, v] of stMap) {
    if (stBefore.get(k) === JSON.stringify(v.st)) continue;
    st2.push({ member_id: v.member_id, tf: v.tf, st: v.st });
  }
  const bt = (cur.ex && cur.ex.bt) || [];
  return {
    S2: cur, decisions, exits, fills: bt.slice(bt0), st2,
    changed: normState(cur) !== beforeNorm,
    touched: JSON.stringify(cur) !== before,
    errs, notes, ran,
  };
}

export default step;
