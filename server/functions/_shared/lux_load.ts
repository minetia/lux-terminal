/* lux_load.ts — 브라우저 엔진 두 파일을 **글자 하나 고치지 않고** 서버에서 쓰게 불러온다.
   계획서 docs/plan-server.md 5장 끝("엔진 불러오기")·7장 1단계.

   지키는 것
   - `lux_sig.js`·`lux_engine.js`는 **읽기만** 한다. 복사도 원본 그대로다.
   - 두 파일을 **텍스트로 읽어** `globalThis.LuxSig`를 **먼저** 만든 뒤 엔진을 평가한다.
     까닭: `lux_engine.js`의 `SIG()`가 ① 전역 `LuxSig` ② `globalThis.LuxSig` ③ `require('./lux_sig.js')` 차례로 찾는다.
     서버(Deno)에는 `require`가 없으므로 ②를 미리 채워 둬야 한다.
   - 두 파일의 sha256을 내놓는다(`eng`). 브라우저가 보여 주는 해시와 다르면 섀도 대조를 하지 않는다(계획서 5장).
   - Deno·node 둘 다에서 같은 길로 돈다. 바깥 주소를 부르지 않고 DB도 건드리지 않는다.

   쓰는 법
     const E = await loadEngine();          // {Lux, LuxSig, eng, sha, src}
     E.Lux.botTick(S, tk);

   주의(2단계에서 확인할 것): 평가에 `new Function`을 쓴다. Supabase Edge Runtime에서 동적 평가가 막혀 있으면
   `loadEngineFromText(sigSrc, engineSrc)`로 소스를 미리 박아 넣는 길을 쓴다(같은 함수를 그대로 쓴다). */

export type EngSha = { sig: string; engine: string };
export type Engine = {
  Lux: any;
  LuxSig: any;
  eng: string;           /* `${sig sha256}:${engine sha256}` — decision.eng / run_log 에 그대로 적는다 */
  sha: EngSha;
  src: { sig: string; engine: string };
  from: string;          /* 어느 폴더에서 읽었는지 */
};

/* ---------- 파일 읽기 (Deno · node 공통) ---------- */
async function readText(u: URL): Promise<string> {
  const D = (globalThis as any).Deno;
  if (D && typeof D.readTextFile === 'function') return await D.readTextFile(u);
  const fs = await import('node:fs/promises');
  return await fs.readFile(u, 'utf8');
}

/* ---------- sha256 (WebCrypto — Deno·node 둘 다 전역에 있다) ---------- */
export async function sha256(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const d = await (globalThis as any).crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(d)).map((b: number) => b.toString(16).padStart(2, '0')).join('');
}

/* 엔진 파일이 있을 만한 곳. 배포 때는 함수 폴더에 그대로 복사하므로 './'가 먼저다.
   './'            = server/functions/_shared/ (배포본)
   '../../../'     = 저장소 뿌리 (로컬 시험) */
export const CANDIDATES = ['./', '../../../'];

async function readPair(base: string): Promise<{ sig: string; engine: string }> {
  const sig = await readText(new URL(base + 'lux_sig.js', import.meta.url));
  const engine = await readText(new URL(base + 'lux_engine.js', import.meta.url));
  return { sig, engine };
}

/* ---------- 텍스트 한 덩이를 CommonJS 꼴로 평가한다 ----------
   두 파일 모두 끝이 `if(typeof module!=='undefined')module.exports=…` 이다.
   `module`을 인자로 넘기면 그 줄이 돌아 내놓는 값을 받을 수 있다 — 파일은 한 글자도 고치지 않는다. */
function evalCjs(src: string, name: string): any {
  const mod: { exports: any } = { exports: {} };
  let fn: Function;
  try {
    fn = new Function('module', 'exports', src + '\n;return module.exports;');
  } catch (e: any) {
    throw new Error(`${name}를 평가할 수 없습니다(동적 평가가 막힌 환경일 수 있습니다): ${e && e.message}`);
  }
  const out = fn(mod, mod.exports);
  if (!out || typeof out !== 'object') throw new Error(`${name}에서 내보낸 것이 없습니다.`);
  return out;
}

/* ---------- 소스 두 개로 엔진 만들기 ---------- */
export async function loadEngineFromText(sigSrc: string, engineSrc: string, from = '(text)'): Promise<Engine> {
  const LuxSig = evalCjs(sigSrc, 'lux_sig.js');
  /* 엔진보다 **먼저** 전역에 올려 둔다 — 엔진의 SIG()가 globalThis.LuxSig를 찾는다 */
  (globalThis as any).LuxSig = LuxSig;
  const Lux = evalCjs(engineSrc, 'lux_engine.js');
  if (typeof Lux.futSig !== 'function' || typeof Lux.botTick !== 'function' || typeof Lux.check !== 'function')
    throw new Error('lux_engine.js에서 futSig·botTick·check를 찾지 못했습니다.');
  if (typeof LuxSig.build !== 'function' || typeof LuxSig.preset !== 'function')
    throw new Error('lux_sig.js에서 build·preset을 찾지 못했습니다.');
  const sha: EngSha = { sig: await sha256(sigSrc), engine: await sha256(engineSrc) };
  return { Lux, LuxSig, eng: `${sha.sig}:${sha.engine}`, sha, src: { sig: sigSrc, engine: engineSrc }, from };
}

/* ---------- 폴더에서 찾아 불러오기 ---------- */
let CACHE: Engine | null = null;

export async function loadEngine(opts?: { reload?: boolean }): Promise<Engine> {
  if (CACHE && !(opts && opts.reload)) return CACHE;
  let lastErr: any = null;
  for (const base of CANDIDATES) {
    let pair: { sig: string; engine: string };
    try { pair = await readPair(base); } catch (e) { lastErr = e; continue; }
    CACHE = await loadEngineFromText(pair.sig, pair.engine, base);
    return CACHE;
  }
  throw new Error('lux_sig.js·lux_engine.js를 찾지 못했습니다: ' + (lastErr && lastErr.message));
}

export function cached(): Engine | null { return CACHE; }
