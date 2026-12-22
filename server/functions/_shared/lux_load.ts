/* lux_load.ts — 브라우저 엔진 두 파일을 서버에서 쓰게 불러온다.
   Supabase Edge Runtime은 파일시스템 접근이 불가하므로 lux_sig_src.ts·lux_engine_src.ts에
   소스를 내장하여 인라인으로 로드한다.

   지키는 것
   - `lux_sig.js`·`lux_engine.js`는 텍스트 그대로 평가한다. 한 글자도 고치지 않는다.
   - `globalThis.LuxSig`를 먼저 만든 뒤 엔진을 평가한다.
   - sha256을 내놓는다(`eng`). 브라우저가 보여 주는 해시와 다르면 섀도 대조를 하지 않는다.

   쓰는 법
     const E = await loadEngine();          // {Lux, LuxSig, eng, sha, src}
     E.Lux.botTick(S, tk); */

import { SIG_SRC_GZ } from './lux_sig_src.ts';
import { ENGINE_SRC_GZ } from './lux_engine_src.ts';

export type EngSha = { sig: string; engine: string };
export type Engine = {
  Lux: any;
  LuxSig: any;
  eng: string;           /* `${sig sha256}:${engine sha256}` — decision.eng / run_log 에 그대로 적는다 */
  sha: EngSha;
  src: { sig: string; engine: string };
  from: string;          /* 어디서 읽었는지 */
};


/* ---------- gzip+base64 압축 해제 (Deno/브라우저 DecompressionStream) ---------- */
async function gunzipBase64(gz: string): Promise<string> {
  const bytes = Uint8Array.from(atob(gz), (c: string) => c.charCodeAt(0));
  const ds = new (globalThis as any).DecompressionStream('gzip');
  const blob = new Blob([bytes]);
  const stream = blob.stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new TextDecoder().decode(ab);
}
/* ---------- sha256 (WebCrypto — Deno·node 둘 다 전역에 있다) ---------- */
export async function sha256(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const d = await (globalThis as any).crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(d)).map((b: number) => b.toString(16).padStart(2, '0')).join('');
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
  /* 엔진보다 먼저 전역에 올려 둔다 — 엔진의 SIG()가 globalThis.LuxSig를 찾는다 */
  (globalThis as any).LuxSig = LuxSig;
  const Lux = evalCjs(engineSrc, 'lux_engine.js');
  if (typeof Lux.futSig !== 'function' || typeof Lux.botTick !== 'function' || typeof Lux.check !== 'function')
    throw new Error('lux_engine.js에서 futSig·botTick·check를 찾지 못했습니다.');
  if (typeof LuxSig.build !== 'function' || typeof LuxSig.preset !== 'function')
    throw new Error('lux_sig.js에서 build·preset을 찾지 못했습니다.');
  const sha: EngSha = { sig: await sha256(sigSrc), engine: await sha256(engineSrc) };
  return { Lux, LuxSig, eng: `${sha.sig}:${sha.engine}`, sha, src: { sig: sigSrc, engine: engineSrc }, from };
}

/* ---------- 인라인 소스로 불러오기 ---------- */
let CACHE: Engine | null = null;

export async function loadEngine(opts?: { reload?: boolean }): Promise<Engine> {
  if (CACHE && !(opts && opts.reload)) return CACHE;
    const sigSrc = await gunzipBase64(SIG_SRC_GZ);
  const engineSrc = await gunzipBase64(ENGINE_SRC_GZ);
  CACHE = await loadEngineFromText(sigSrc, engineSrc, 'inline-gz');
  return CACHE;
}

export function cached(): Engine | null { return CACHE; }

