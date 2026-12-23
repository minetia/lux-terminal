/* cmd.ts — 러너 v24(act 추가) · v20: 화면 명령(lux.cmd)을 장부에 적용하고, 보이는 부분 지문(visSig)을 만든다.
   계획서 E:\md\lux\20261223_서버장부_고침.md §4 · §5 · §10 "러너 Db 추가".

   지키는 것
   - **Bybit도 DB도 부르지 않는다.** 순수 함수. 들어온 S 는 건드리지 않고 복사본에서 돈다.
   - 엔진(`lux_engine.js`·`lux_sig.js`)·`step.ts` 를 고치지 않는다. 불러 쓰기만 한다.
   - 값은 화면 입력 그대로 엔진에 넘긴다(고치지 않음). 실패 문구는 **엔진 오류 글 그대로**.
   - 명령 하나 = 브라우저 `app.run` 한 번: 복사본에 적용 → `Lux.check` 통과할 때만 반영.

   applyCmds(E, S, cmds, tk, bars, cfgOf, used?) → {S2, done, semi, fauto, changed, exits}
     cmds   CmdRow[] (id 순). 같은 id·같은 req 는 한 번만 본다.
     tk     {now, px, at} — 서버 시세
     bars   {'15m':[{time,open,high,low,close}], …} — semi 확인용 서버 봉
     cfgOf  (member_id) => 그 회원의 지금 fauto 줄 | null — semi 는 자동매매가 켜진 회원이면 거절(브라우저 semiGate 와 같다)
     used   (추가) 이미 lux.semi_used 에 있는 'member_id|key' 모음. 없으면 빈 것
   돌려주는 것
     done    CmdDone[] — {id, st:'ok'|'fail', res:{msg, pos?, err?}}
     semi    [{member_id, key}] — 성공한 semi (writeLedgerTx 가 lux.semi_used 에 넣는다)
     fauto   [{member_id(글자), preset, mg, lev, tp, sl, on}] — 성공한 fauto (lux.fauto upsert)
     changed 장부가 실제로 바뀌었는가(open·close·semi 성공)
     exits   (추가) close 명령이 낸 청산 줄(futClose 가 돌려준 것) — exit_log 에 적는다 */

import { faCfg, normBars } from './step.ts';

export type CmdRow = { id: number; req: string; member_id: number; kind: string; arg: any; at: number; adm?: boolean };
export type CmdDone = { id: number; st: 'ok' | 'fail'; res: { msg: string; pos?: number; err?: string; ret?: any } };
export type CmdOut = {
  S2: any; done: CmdDone[]; semi: { member_id: number; key: string }[]; fauto: any[]; changed: boolean; exits: any[];
};

const isObj = (o: any) => !!o && typeof o === 'object' && !Array.isArray(o);
const msgOf = (e: any) => String(e && e.message || e);
/** semi 봉 나이 한도: key 의 봉이 마지막(진행 중) 봉에서 2봉 안이어야 한다(§4) */
export const SEMI_MAX_AGE = 2;
const SEMI_KEY = /^([^|]{1,40})\|([0-9a-z]{1,4})\|(\d{1,12})$/;

/* ---- v24 act: 엔진 함수 허용 목록 (계약 E:\md\lux\20261223_서버진짜장부_분석.md §7) ----
   회원 번호(me)는 명령 줄의 member_id 이지 인자가 아니다. 관리자 함수는 명령 줄 adm 이 참일 때만.
   nowMs = 서버 시각(tk.now), tk = 서버 시세 {now, px, at}. 값은 화면 입력 그대로 엔진에 넘긴다. */
const ACT_MEMBER: Record<string, (L: any, S: any, me: any, a: any[], tk: any) => any> = {
  send: (L, S, me, a) => L.send(S, me, a[0], a[1], a[2]),
  xfer: (L, S, me, a) => L.xfer(S, me, a[0], a[1]),
  convert: (L, S, me, a, tk) => {
    const nowMs = tk && tk.now;
    const q = L.quote(S, me, a[0], a[1], a[2], { btc: tk && tk.px != null ? tk.px : null, now: nowMs });
    return L.convert(S, me, q, nowMs);
  },
  botCreate: (L, S, me, a, tk) => L.botCreate(S, me, a[0], tk && tk.now),
  botOn: (L, S, me, a, tk) => L.botOn(S, me, a[0], tk && tk.now),
  botOff: (L, S, me, a, tk) => L.botOff(S, me, a[0], tk && tk.now),
  botHide: (L, S, me, a) => L.botHide(S, me, a[0]),
  botClose: (L, S, me, a, tk) => L.botClose(S, me, a[0], tk),
};
const ACT_ADMIN: Record<string, (L: any, S: any, a: any[], tk: any) => any> = {
  corpSend: (L, S, a) => L.corpSend(S, a[0], a[1], a[2]),
  decide: (L, S, a) => L.decide(S, a[0], a[1]),
  addMember: (L, S, a) => L.addMember(S, a[0]),
  setOff: (L, S, a) => L.setOff(S, a[0], a[1]),
  fund: (L, S, a) => L.fund(S, a[0], a[1]),
  setCfg: (L, S, a) => L.setCfg(S, a[0]),
  botSwitch: (L, S, a) => L.botSwitch(S, a[0]),
  botForceOff: (L, S, a, tk) => L.botForceOff(S, a[0], tk && tk.now),
  futSwitch: (L, S, a) => L.futSwitch(S, a[0]),
};
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function applyCmds(E: any, S: any, cmds: CmdRow[], tk: any, bars: any, cfgOf: (m: any) => any, used?: Set<string>): CmdOut {
  const L = E.Lux, Sig = E.LuxSig;
  let cur = structuredClone(S);
  const done: CmdDone[] = [], semi: { member_id: number; key: string }[] = [], fauto: any[] = [], exits: any[] = [];
  let changed = false;
  const seenId = new Set<number>(), seenReq = new Set<string>();
  const usedNow = new Set<string>(used ? [...used] : []);
  const fail = (id: number, msg: string, err: string) => done.push({ id, st: 'fail', res: { msg, err } });

  /** 한 묶음 = 브라우저 app.run 한 번. 던지면 엔진 글 그대로, check 에 걸리면 반영하지 않는다 */
  const unit = (fn: (c: any) => any): { ok: true; out: any } | { ok: false; msg: string; err: string } => {
    const c = structuredClone(cur);
    let out: any;
    try { out = fn(c) } catch (e: any) { return { ok: false, msg: msgOf(e), err: 'engine' } }
    if (!L.check(c)) return { ok: false, msg: '자료 검사에 걸려 반영하지 않았습니다.', err: 'check' };
    cur = c;
    return { ok: true, out };
  };

  const list = (Array.isArray(cmds) ? cmds.slice() : []).filter(isObj).sort((a, b) => Number(a.id) - Number(b.id));
  for (const c of list) {
    const id = Number(c.id);
    if (seenId.has(id) || seenReq.has(String(c.req))) continue;          /* 같은 줄·같은 req 는 한 번만 */
    seenId.add(id); seenReq.add(String(c.req));
    const who = typeof c.member_id === 'string' && /^\d+$/.test(c.member_id) ? Number(c.member_id) : c.member_id;
    const a = isObj(c.arg) ? c.arg : {};

    if (c.kind === 'open') {
      const o: any = { margin: a.margin, lev: a.lev, tpPct: a.tpPct, slPct: a.slPct };
      if (a.feeBp !== undefined && a.feeBp !== null) o.feeBp = a.feeBp;
      const u = unit(s => L.futOpen(s, who, a.side, o, tk));
      if (!u.ok) { fail(id, u.msg, u.err); continue }
      changed = true;
      done.push({ id, st: 'ok', res: { msg: (Number(a.side) > 0 ? '롱' : '숏') + ' 포지션을 열었습니다. (시험용)', pos: u.out } });
    } else if (c.kind === 'close') {
      const u = unit(s => L.futClose(s, who, '수동 청산', tk && tk.px, tk));
      if (!u.ok) { fail(id, u.msg, u.err); continue }
      changed = true;
      exits.push(u.out);
      done.push({ id, st: 'ok', res: { msg: '청산했습니다. (시험용)', pos: u.out && u.out.id } });
    } else if (c.kind === 'semi') {
      const key = String(a.key == null ? '' : a.key);
      const m = SEMI_KEY.exec(key);
      if (!m) { fail(id, '신호 열쇠가 올바르지 않습니다.', 'key'); continue }
      const [, pre, tf, tS] = m, barT = Number(tS);
      const fa = cfgOf ? cfgOf(who) : null;
      if (fa && fa.on) { fail(id, '자동매매가 켜져 있어요. 자동매매를 끄면 반자동으로 들어갈 수 있어요.', 'fauto_on'); continue }
      if (usedNow.has(String(who) + '|' + key)) { fail(id, '이미 이 신호로 들어갔습니다.', 'used'); continue }
      if (!Sig.known(pre) || Sig.preset(pre).tf !== tf) { fail(id, '모르는 프리셋입니다: ' + pre, 'key'); continue }
      const arr = normBars(bars && bars[tf]);
      const i = arr ? arr.findIndex((d: any) => d.time === barT) : -1;
      const age = arr && i >= 0 ? (arr.length - 1) - i : Infinity;
      /* 묵은 신호: 봉이 없거나, 아직 안 끝난 봉(age 0)이거나, 2봉보다 오래됨 */
      if (!(age >= 1 && age <= SEMI_MAX_AGE)) { fail(id, '묵은 신호예요. 다시 확인하세요.', 'stale'); continue }
      let sd = 0;
      try { sd = Sig.build(arr, Sig.preset(pre)).sideAt(i) } catch (e: any) { fail(id, msgOf(e), 'engine'); continue }
      if (!sd || sd !== Number(a.side)) { fail(id, '신호 방향이 바뀌었어요. 다시 확인하세요.', 'side'); continue }
      const o = { margin: a.margin, lev: a.lev, tpPct: a.tpPct, slPct: a.slPct, semi: true };
      const u = unit(s => L.futOpen(s, who, sd, o, tk));
      if (!u.ok) { fail(id, u.msg, u.err); continue }
      changed = true;
      usedNow.add(String(who) + '|' + key);
      semi.push({ member_id: who, key });
      done.push({ id, st: 'ok', res: { msg: (sd > 0 ? '롱' : '숏') + ' 포지션을 반자동으로 열었습니다. (시험용)', pos: u.out } });
    } else if (c.kind === 'fauto') {
      const row = {
        member_id: String(who), preset: a.preset, mg: a.mg == null ? '' : String(a.mg), lev: a.lev == null ? '' : String(a.lev),
        tp: a.tp == null ? '' : String(a.tp), sl: a.sl == null ? '' : String(a.sl), on: !!a.on,
      };
      try { faCfg(cur, row) } catch (e: any) { fail(id, msgOf(e), 'fauto'); continue }
      /* 같은 묶음에 같은 회원 fauto 가 둘이면 뒤엣것 */
      for (let k = fauto.length - 1; k >= 0; k--) if (fauto[k].member_id === row.member_id) fauto.splice(k, 1);
      fauto.push(row);
      done.push({ id, st: 'ok', res: { msg: row.on ? '자동매매를 켰습니다. (시험용)' : '자동매매 설정을 저장했습니다. (시험용)' } });
    } else if (c.kind === 'act') {
      const fn = typeof a.fn === 'string' ? a.fn : '';
      const args = Array.isArray(a.a) ? a.a : (a.a == null ? [] : null);
      const isM = has(ACT_MEMBER, fn), isA = has(ACT_ADMIN, fn);
      if (!isM && !isA) { fail(id, '모르는 기능입니다: ' + String(fn).slice(0, 20), 'fn'); continue }
      if (isA && c.adm !== true) { fail(id, '관리자만 쓸 수 있는 기능입니다.', 'adm'); continue }
      if (!args || args.length > 4) { fail(id, '인자가 올바르지 않습니다.', 'arg'); continue }
      const u = unit(s => isM ? ACT_MEMBER[fn](L, s, who, args, tk) : ACT_ADMIN[fn](L, s, args, tk));
      if (!u.ok) { fail(id, u.msg, u.err); continue }
      changed = true;
      const res: any = { msg: '처리했습니다. (시험용)' };
      if (typeof u.out === 'number' || typeof u.out === 'string') res.ret = u.out;   /* 새 번호 같은 작은 값만 */
      done.push({ id, st: 'ok', res });
    } else {
      fail(id, '모르는 명령입니다: ' + String(c.kind).slice(0, 20), 'kind');
    }
  }
  return { S2: cur, done, semi, fauto, changed, exits };
}

/* ===================== visSig — 화면에 보이는 부분의 지문 (§5) ===================== */
const TE = new TextEncoder();
/** FNV-1a 32비트 한 겹. basis 를 바꿔 두 번 돌린다 */
function fnv32(bytes: Uint8Array, basis: number): number {
  let h = basis >>> 0;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0 }
  return h >>> 0;
}
/** FNV-1a 두 겹 → 16자리 16진. 첫 겹은 표준 basis, 둘째 겹은 첫 겹 결과를 basis 로 쓴다 */
export function fnv64(s: string): string {
  const b = TE.encode(s);
  const h1 = fnv32(b, 0x811c9dc5);
  const h2 = fnv32(b, (h1 ^ 0x9e3779b9) >>> 0);
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
/** 키를 정렬한 JSON(값이 undefined 인 칸은 뺀다) */
export function sortedJson(v: any): string {
  const norm = (x: any): any => {
    if (Array.isArray(x)) return x.map(norm);
    if (!x || typeof x !== 'object') return x;
    const o: any = {};
    for (const k of Object.keys(x).sort()) if (x[k] !== undefined) o[k] = norm(x[k]);
    return o;
  };
  return JSON.stringify(norm(v));
}
/** 대상: pos(tickAt·ext 뺌), fut·spot 잔고 합, cfg.futOn·maxLev·futFeeBp, 회원 id·code·name·off.
    tickAt·ext 는 판마다 바뀌어 sv 를 쓸데없이 올리므로 뺀다. */
export function visSig(S: any): string {
  const ex = (S && S.ex) || {};
  const pos = (Array.isArray(ex.pos) ? ex.pos : []).map((p: any) => {
    const c: any = Object.assign({}, p);
    delete c.tickAt; delete c.ext;
    return c;
  });
  const bal: Record<string, number> = {};
  for (const e of (Array.isArray(ex.led) ? ex.led : [])) {
    if (!e || (e.acct !== 'fut' && e.acct !== 'spot')) continue;
    const k = String(e.who) + '|' + e.acct + '|' + String(e.asset);
    bal[k] = (bal[k] || 0) + Number(e.amt || 0);
  }
  const cfg = ex.cfg || {};
  const mem = (Array.isArray(S && S.members) ? S.members : []).map((m: any) => ({ id: m.id, code: m.code, name: m.name, off: !!m.off }));
  return fnv64(sortedJson({ pos, bal, cfg: { futOn: !!cfg.futOn, maxLev: cfg.maxLev ?? null, futFeeBp: cfg.futFeeBp ?? null }, mem }));
}

export default applyCmds;
