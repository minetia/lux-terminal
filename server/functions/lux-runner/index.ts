/* index.ts — `lux-runner` Edge Function 들머리. 계획서 docs/plan-server.md 5장 · 7장 4단계.
   **아직 배포하지 않는다.** (주군이 배포 전에 다시 물으라 하셨다.)

   하는 일은 셋뿐이다: ① 시간대 맞추기 ② 어댑터 두 개 만들기 ③ `runner.handle()` 에 넘기기.
   차례(한 판의 순서)는 전부 `runner.ts` 에 있고, Bybit·DB 만지기는 `bybit.ts`·`db_pg.ts` 에 있다.

   환경값 (값이 아니라 **이름**만 적는다 — 저장소에 값은 한 글자도 없다)
     LUX_DB_URL   Postgres 접속 문자열(Supavisor 거래 모드). `db_pg.ts` 가 읽는다.
     TZ           `Asia/Manila`. 엔진 `now()`·`today()` 가 기계 지역 시간을 쓴다(1단계 확인 결과 1번).
   헤더 비밀값은 환경값이 아니라 **Vault `lux_runner_gate`** 에서 DB 로 읽는다(`db_pg.ts` gate()).

   시간대 보장 (세 겹)
     1. 배포할 때 비밀값으로 `TZ=Asia/Manila` 를 넣는다.
     2. 그래도 모자랄 때를 대비해 여기서 `Deno.env.set('TZ','Asia/Manila')` 를 한 번 더 한다
        (Date 를 한 번도 쓰기 전에 — 시간대 캐시가 잡히기 전에 해야 한다).
     3. `runner.runOnce()` 가 `getTimezoneOffset() === -480` 인지 보고, 아니면 **아무것도 쓰지 않고** 끝낸다.
        (하루 어긋난 날짜가 섀도 장부에 들어가면 4단계 대조가 통째로 깨진다.)

   배포할 때 같이 넣어야 하는 것: `lux_sig.js`·`lux_engine.js` 를 `server/functions/_shared/` 로 **복사**한다
   (`lux_load.ts` 가 './' 에서 먼저 찾는다). 저장소에는 복사본을 두지 않는다 — 원본 한 벌만 둔다.

   v24 (계획서 E:\md\lux\20261223_서버진짜장부_분석.md §7)
     - 명령 종류 `act`(엔진 함수 허용 목록, 관리자 함수는 lux.cmd.adm 참일 때만) — `_shared/cmd.ts`.
     - id=1 에서도 현물 봇(botTick)이 돈다. takeCmds 가 lux.cmd.adm 칸(lux_28)을 읽는다(없으면 모두 false).

   v20 (계획서 E:\md\lux\20261223_서버장부_고침.md, 부록 D)
     - `_shared/cmd.ts` 를 같이 넣는다(명령 적용·visSig). runner.ts 가 './_shared/cmd.ts' 로 부른다.
     - 헤더 비밀값은 cron_tick(서버→러너)만 보낸다. 브라우저 CORS 에서 x-lux-gate 를 뺐다(runner.ts CORS).
     - shadow_init·fauto_sync HTTP 동작은 없다(404). 관리자는 SQL lux_adm_shadow·lux_adm_fauto 를 쓴다.
     - 필요한 SQL: lux_15(pulse)·lux_16(cmd·semi_used)·lux_17(srv_mode.seq) 이 먼저 반영돼 있어야 한다.
       없으면 tickHead 가 장부만 읽고 명령 0개로 돈다(db_pg.ts). */

/* ── ① 시간대. 다른 것보다 먼저. ── */
try { (globalThis as any).Deno?.env?.set('TZ', 'Asia/Manila') } catch (_e) { /* 환경값을 못 고치면 runOnce 가 거른다 */ }

import { handle, BLOCK_NAME, CORS, type Deps } from './runner.ts';
import { makeMarket } from './bybit.ts';
import { makeDb, makeSql } from './db_pg.ts';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, Math.max(0, ms)));

/** 시간 제한이 있는 fetch. 바깥 주소 검사는 `bybit.ts` 가 한다. */
async function fetchT(url: string, init?: any): Promise<Response> {
  const ms = (init && init.timeoutMs) || 6000;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { signal: ac.signal, headers: (init && init.headers) || undefined, cache: 'no-store' }) }
  finally { clearTimeout(t) }
}

let SQL: any = null;
const sqlOnce = () => (SQL || (SQL = makeSql()));

function deps(): Deps {
  const db = makeDb(sqlOnce());
  const now = () => Date.now();
  const market = makeMarket({
    fetch: fetchT, now, sleep,
    block: (sec: number) => db.setBlock(BLOCK_NAME, sec),
    blocked: async () => (await db.blockedUntil(BLOCK_NAME)) > now(),
  });
  return { db, market, now, sleep, log: (m: string) => console.error('[lux-runner]', m) };
}

(globalThis as any).Deno?.serve?.(async (req: Request) => {
  try { return await handle(req, deps()) }
  catch (e: any) {
    const msg = String(e && e.message || e);
    console.error('[lux-runner] 최상위 오류:', msg);
    return new Response(JSON.stringify({ ok: false, err: msg }),
      { status: 500, headers: { 'content-type': 'application/json', ...CORS } });
  }
});

