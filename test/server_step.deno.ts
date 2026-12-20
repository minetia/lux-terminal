/* deno run --allow-read test/server_step.deno.ts
   — `step()`이 **deno에서도 node와 똑같은 결과**를 내는지 본다. (계획서 docs/plan-server.md 7장 1단계)

   먼저 `node test/server_step.test.js` 를 돌려야 한다. 그 시험이 견줄 자료를
   `/tmp/lux_server_step_fixture.json` 에 내놓는다(같은 장부·같은 봉·같은 5초 시세 12판과 그 답).

   바깥 주소를 부르지 않는다. 쓰기 권한도 필요 없다(읽기만). 실패하면 종료코드 1. */

import { ready, step } from '../server/functions/_shared/step.ts';

const FIXTURE = '/tmp/lux_server_step_fixture.json';
const SHA = {
  sig: 'f5a3cfd9ff2a5784019373e33e720ab2f760d18d1a14f3a96d5130e4870e4c11',
  engine: 'fa69f83081ab1c65e75f220535896e8e6b4bbc06095bb8babd9f7743ff15e4e3',
};

let bad = 0, n = 0;
const T = (c: boolean, m: string) => { n++; if (!c) { bad++; console.log('실패:', m) } };
const J = (o: unknown) => JSON.stringify(o);

/* 엔진의 now()·today()가 기계 시각을 쓰므로 node 쪽과 같은 값으로 묶는다(엔진은 고치지 않는다) */
function freezeDate(fixedMs: number) {
  const Real = Date;
  class FixedDate extends Real {
    constructor(...a: any[]) { if (a.length === 0) super(fixedMs); else super(...(a as [any])) }
    static override now() { return fixedMs }
  }
  (globalThis as any).Date = FixedDate;
}

let fx: any = null;
try { fx = JSON.parse(await Deno.readTextFile(FIXTURE)); }
catch {
  console.log('실패: 견줄 자료가 없습니다. 먼저 `node test/server_step.test.js` 를 돌리세요 —', FIXTURE);
  Deno.exit(1);
}

freezeDate(fx.fixedMs);

const E = await ready();
T(E.sha.sig === SHA.sig && E.sha.engine === SHA.engine, 'deno에서 읽은 lux_sig.js·lux_engine.js의 sha256이 적어 둔 값과 같다');
T(typeof E.Lux.futSig === 'function' && typeof E.LuxSig.build === 'function', 'deno에서도 엔진이 불러와진다(globalThis.LuxSig → 엔진)');

function mergeSt(rows: any[], st2: any[]) {
  const m = new Map(rows.map((r: any) => [r.member_id + '|' + r.tf, r]));
  for (const r of st2) m.set(r.member_id + '|' + r.tf, r);
  return [...m.values()];
}

let S = structuredClone(fx.S0), stRows: any[] = [];
const dec: any[] = [], exits: any[] = [], fills: any[] = [], errs: any[] = [];
for (const tk of fx.ticks) {
  const o = step(S, fx.fa, stRows, fx.bars, tk);
  S = o.S2; stRows = mergeSt(stRows, o.st2);
  dec.push(...o.decisions); exits.push(...o.exits); fills.push(...o.fills); errs.push(...o.errs);
}

T(errs.length === 0, `버린 묶음이 없다 (errs ${errs.length}: ${J(errs)})`);
T(J(S) === J(fx.want.S), 'deno의 장부 S가 node와 글자까지 같다');
T(J(dec) === J(fx.want.dec), `deno의 판단 기록이 node와 같다 (${dec.length}줄)`);
T(J(exits) === J(fx.want.exits), 'deno의 청산 기록이 node와 같다');
T(J(fills) === J(fx.want.fills), `deno의 봇 체결이 node와 같다 (${fills.length}건)`);
T(J(stRows) === J(fx.want.stRows), 'deno의 신호 상태가 node와 같다');

console.log(`검사 ${n}개`);
console.log(bad ? `실패 ${bad}건` : '전체 통과');
Deno.exit(bad ? 1 : 0);
