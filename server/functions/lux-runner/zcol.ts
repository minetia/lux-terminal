/* zcol.ts — 장부 "압축 글 칸"(lux.ledger.z: gzip 한 장부 글의 base64). 2026-12-23
   설계: E:\md\lux\20261223_압축글칸_전.md
   왜: 새 일꾼(기억 없음)은 장부 전체(약 95KB jsonb 글)를 받는다. gzip 글이면 약 1/5(어림)만 받는다.
   지키는 것: z 는 러너가 쓰기 직전에 **같은 객체**(jsonbText)에서 만든다. 읽을 때는 DB 가 같이 준 키 개수·줄 수로
              맞춰 보고, 풀기·파싱·맞춰 보기 중 하나라도 틀리면 예전처럼 s 를 통째로 읽는다.
   이 파일은 순수 함수만 — node 시험(test/zcol.test.js)이 그대로 불러 쓴다. Deno·node 둘 다 CompressionStream 이 있다. */

async function pipe(bytes: Uint8Array, stream: any): Promise<Uint8Array> {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
const b64e = (u: Uint8Array): string => {
  let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000)));
  return btoa(s);
};
const b64d = (t: string): Uint8Array => {
  if (typeof t !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(t) || t.length % 4) throw new Error('base64 아님');
  const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
};

/** 장부 글 → gzip → base64 */
export async function zPack(txt: string): Promise<string> {
  return b64e(await pipe(new TextEncoder().encode(txt), new (globalThis as any).CompressionStream('gzip')));
}
/** base64 → gunzip → 장부 글. 깨졌으면 던진다 */
export async function zUnpack(z: string): Promise<string> {
  return new TextDecoder('utf-8', { fatal: true }).decode(await pipe(b64d(z), new (globalThis as any).DecompressionStream('gzip')));
}

/** DB 가 같이 준 지문 */
export type ZFp = { nk: any; nled: any; npos: any; nbots: any };
const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
const lenOf = (v: any) => Array.isArray(v) ? v.length : null;
const numOrNull = (v: any) => v == null ? null : Number(v);

/** 푼 장부가 DB 의 지문과 맞는가 */
export function zMatch(s: any, fp: ZFp): boolean {
  if (!isObj(s) || !fp) return false;
  if (Object.keys(s).length !== Number(fp.nk)) return false;
  const ex = isObj(s.ex) ? s.ex : {};
  return lenOf(ex.led) === numOrNull(fp.nled) && lenOf(ex.pos) === numOrNull(fp.npos) && lenOf(ex.bots) === numOrNull(fp.nbots);
}

/** z 로 장부 읽기. 못 쓰면 null(→ 통째 읽기) */
export async function zRead(z: any, fp: ZFp): Promise<any | null> {
  if (typeof z !== 'string' || !z) return null;
  try { const s = JSON.parse(await zUnpack(z)); return zMatch(s, fp) ? s : null } catch (_e) { return null }
}

/** 트리거(lux.ledger_z_guard) 규칙의 JS 사본 — 시험이 SQL 과 같은 뜻인지 본다.
    old 가 없으면 insert. 돌려주는 것은 저장될 {z, z_ver} */
export function guardRule(oldRow: { s: any; z: any; z_ver: any } | null, newRow: { s: any; z: any; z_ver: any }, same: (a: any, b: any) => boolean) {
  let z = newRow.z, zv = newRow.z_ver;
  if (oldRow && same(newRow.z, oldRow.z) && !same(newRow.s, oldRow.s)) { z = null; zv = null }
  if (z == null) zv = null;
  return { z, z_ver: zv };
}

/** 칸이 있는지 묻는 질의(일꾼마다 한 번) */
export const HAS_Z_SQL = `select count(*)::int as n from information_schema.columns
  where table_schema = 'lux' and table_name = 'ledger' and column_name in ('z', 'z_ver')`;

/** 새 일꾼 읽기 질의: z 가 쓸 만하면 z 만, 아니면 s 를 같이(질의 한 번). $1 = 장부 id */
export const Z_READ_SQL = `
select ver, eng, updated_at::text as ua,
       case when z is not null and z_ver = ver then z end as z,
       case when z is null or z_ver is distinct from ver then s end as s,
       case when jsonb_typeof(s) = 'object' then (select count(*) from jsonb_object_keys(s)) end as nk,
       case when jsonb_typeof(s -> 'ex' -> 'led') = 'array' then jsonb_array_length(s -> 'ex' -> 'led') end as nled,
       case when jsonb_typeof(s -> 'ex' -> 'pos') = 'array' then jsonb_array_length(s -> 'ex' -> 'pos') end as npos,
       case when jsonb_typeof(s -> 'ex' -> 'bots') = 'array' then jsonb_array_length(s -> 'ex' -> 'bots') end as nbots
  from lux.ledger where id = $1`;
