/* bybit.ts — Bybit 공개 시세만 받는 작은 어댑터. 계획서 docs/plan-server.md 4장.

   지키는 것
   - 부르는 주소는 `api.bybit.com`·`api.bytick.com`의 **`/v5/market/` 공개 시세뿐**이다. 다른 길은 던진다.
   - `retCode===0`이고 `result.list`가 **배열일 때만** 쓴다(btc-pon v44 실수 반복 금지).
   - 실패하면 1초·2초 뒤 두 번 더, 그래도 안 되면 `api.bytick.com`으로 한 번.
   - **HTTP 403이면 10분 쉰다**(`block(600)`). 쉬는 동안은 아예 부르지 않는다.
   - 값 바꾸기는 브라우저와 **글자까지 같게** 한다:
       시세 µUSDT = `lux_ui.js`의 `usd6()` (문자열로 자른다. `Number(v)*1e6` 이 아니다)
       봉        = `bot.html`의 `faBars()` (limit 400, 10초 캐시, time 은 초)
   - `fetch`·`now`·`sleep`을 **인자로 받는다** — 시험에서 가짜로 갈아 끼울 수 있게(작업방에서는 Bybit가 막혀 있다).
   - DB를 건드리지 않는다. 403 쉬기 기억은 `block`/`blocked` 콜백으로 밖에 맡긴다. */

export const HOSTS = ['https://api.bybit.com', 'https://api.bytick.com'];
export const SPOT = 'category=spot&symbol=BTCUSDT';
/* bot.html FIV 와 같다 */
export const FIV: Record<string, string> = { '1m': '1', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '4h': '240', '1d': 'D' };
/* lux_sig.js TFSEC 와 같은 뜻(여기서는 쓰는 봉 단위만) */
export const TFSEC: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };

/** lux_ui.js usd6() 그대로 — 문자열 가격 → µUSDT 정수 */
export const usd6 = (v: any): number => {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(String(v ?? '').trim());
  if (!m) return 0;
  const n = Number(m[1] + (m[2] || '').slice(0, 6).padEnd(6, '0'));
  return Number.isSafeInteger(n) ? n : 0;
};

export class Blocked extends Error { constructor(msg = 'Bybit 403 — 10분 쉬는 중입니다.') { super(msg); this.name = 'Blocked' } }

export type MarketDeps = {
  fetch: (url: string, init?: any) => Promise<any>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** 403 으로 쉬어야 할 때 부른다(초). 밖에서 DB에 적어 둔다. */
  block?: (sec: number) => Promise<void> | void;
  /** 지금 쉬는 중인가. 참이면 아예 부르지 않는다. */
  blocked?: () => Promise<boolean> | boolean;
  timeoutMs?: number;
  /** 403 쉬는 길이(초). 계획서 4장 = 600 */
  blockSec?: number;
};

export type Tick = { now: number; px: number | null; at: number | null };

export function makeMarket(d: MarketDeps) {
  const timeoutMs = d.timeoutMs == null ? 6000 : d.timeoutMs;
  const blockSec = d.blockSec == null ? 600 : d.blockSec;
  let calls = 0, errs = 0, blocks = 0;
  let last: { px: number | null; at: number | null } = { px: null, at: null };
  const cache = new Map<string, { at: number; arr: any[] }>();

  /** 주소 검사 — btc-pon fetchW 와 같은 뜻 */
  function checkUrl(u: string) {
    const ok = HOSTS.some(h => u.startsWith(h + '/v5/market/'));
    if (!ok) throw new Error('부를 수 없는 주소입니다(공개 시세만 됩니다): ' + u.slice(0, 60));
  }

  async function once(url: string): Promise<any[] | null> {
    checkUrl(url);
    calls++;
    let res: any;
    try {
      res = await d.fetch(url, { signal: undefined, headers: { accept: 'application/json' }, timeoutMs });
    } catch (_e) { errs++; return null }
    if (res && res.status === 403) {
      errs++; blocks++;
      if (d.block) await d.block(blockSec);
      throw new Blocked();
    }
    if (!res || res.ok === false || (typeof res.status === 'number' && res.status >= 400)) { errs++; return null }
    let j: any = null;
    try { j = await res.json() } catch (_e) { errs++; return null }
    if (!(j && j.retCode === 0 && j.result && Array.isArray(j.result.list))) { errs++; return null }
    return j.result.list;
  }

  /** 1초·2초 뒤 두 번 더, 그래도 안 되면 예비 주소로 한 번 */
  async function get(path: string): Promise<any[] | null> {
    if (d.blocked && await d.blocked()) throw new Blocked();
    for (let i = 0; i < 3; i++) {
      if (i) await d.sleep(i * 1000);
      const r = await once(HOSTS[0] + path);
      if (r) return r;
    }
    return await once(HOSTS[1] + path);
  }

  return {
    stat: () => ({ calls, errs, blocks }),
    /** 마지막으로 받은 값(브라우저 PX 와 같은 뜻). 못 받으면 지난 값을 그대로 둔다. */
    lastPx: () => ({ px: last.px, at: last.at }),
    /** `tk={now,px,at}` — 브라우저 `tkNow()` 와 같은 꼴. 받지 못하면 지난 값으로 만든다. */
    async ticker(): Promise<Tick> {
      const list = await get('/v5/market/tickers?' + SPOT);
      const px = list ? usd6(list[0] && list[0].lastPrice) : 0;
      if (px > 0) last = { px, at: d.now() };
      return { now: d.now(), px: last.px, at: last.at };
    },
    /** bot.html faBars() 와 같다(10초 캐시). 돌려주는 것: {arr, fresh} — fresh 면 이번에 새로 받은 것이다. */
    async bars(tf: string): Promise<{ arr: any[]; fresh: boolean }> {
      const iv = FIV[tf];
      if (!iv) throw new Error('모르는 봉 단위입니다: ' + String(tf).slice(0, 8));
      const n = d.now(), c = cache.get(tf);
      if (c && n - c.at < 10000) return { arr: c.arr, fresh: false };
      const list = await get('/v5/market/kline?' + SPOT + '&interval=' + iv + '&limit=400');
      if (!list) { if (c) return { arr: c.arr, fresh: false }; throw new Error('캔들을 받지 못했습니다') }
      const arr = list
        .map((k: any) => ({ time: Math.floor(+k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] || 0 }))
        .filter((x: any) => x.time > 0 && x.open > 0 && x.high > 0 && x.low > 0 && x.close > 0)
        .sort((x: any, y: any) => x.time - y.time);
      if (arr.length < 3) { if (c) return { arr: c.arr, fresh: false }; throw new Error('캔들이 모자랍니다') }
      cache.set(tf, { at: n, arr });
      return { arr, fresh: true };
    },
    /** 캐시에 있는 봉만 모아 준다(step()에 넘기는 꼴) */
    cached(): Record<string, any[]> {
      const o: Record<string, any[]> = {};
      for (const [tf, v] of cache) o[tf] = v.arr;
      return o;
    },
  };
}

/** 아직 끝나지 않은 봉은 빼고, 확정된 마지막 몇 개만 고른다(`klines` 에 넣을 것). */
export function confirmed(arr: any[], tf: string, nowSec: number, take = 5): any[] {
  const span = TFSEC[tf];
  if (!span || !Array.isArray(arr)) return [];
  const out = arr.filter(d => d && d.time + span <= nowSec);
  return out.slice(Math.max(0, out.length - take));
}

export type Market = ReturnType<typeof makeMarket>;
export default makeMarket;
