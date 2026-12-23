/* ldiff.ts — 장부 "바뀐 칸만 읽기" (전송량 줄이기 1단계, 2026-12-23. 설계 E:\md\lux\20261223_장부줄이기_서버이력_설계.md)

   왜: 러너는 장부를 일꾼 메모리에 기억한다(db_pg.ts LC). 그런데 장부가 거의 매분 다시 쓰이고(봇 lastTick 등),
       일꾼이 둘 이상 번갈아 뜨면 기억이 낡아 장부 전체(약 92KB)를 다시 읽는다. 바뀐 칸은 대개 ex.bots·ex.pos 정도다.
   어떻게: 낡은 기억(글)을 DB 에 보내고(들어가는 쪽이라 전송량 아님) DB 가 jsonb 로 비교해
           1단(맨 위 키)·2단(ex 안의 키)에서 **값이 다른 칸과 없어진 키만** 돌려준다. 러너는 기억 + 바뀐 칸으로 새 장부를 만든다.
           ex 안 배열이 뒤에만 붙었으면(led 처럼) 붙은 줄만 받는다(ex_add).
   한계(2026-12-23 실측): 통째 읽기의 약 71%는 새 일꾼(기억 없음)이라 이것으로는 줄지 않는다 — E:\md\lux\20261223_장부읽기_1단계.md 6번.
   안전: 돌려받은 키 개수·led 줄 수로 다시 맞춰 보고, 하나라도 어긋나거나 질의가 실패하면 **예전처럼 통째로** 읽는다.
         엔진·정산은 건드리지 않는다. 만든 장부는 통째로 읽은 것과 같은 jsonb 값이다(같은 키 순서로 맞춤).
   이 파일은 순수 함수만 — node 시험(test/ldiff.test.js)이 그대로 불러 쓴다. */

export type DiffRow = {
  ver: any; ua: any; eng: any;
  exobj: boolean;               /* 두 장부 모두 ex 가 객체면 참 → ex 는 2단으로 비교 */
  top: Record<string, any>;     /* 맨 위에서 값이 다른 키(ex 는 exobj 면 빠짐) */
  top_del: string[];            /* 기억에는 있고 지금은 없는 맨 위 키 */
  ex: Record<string, any> | null;
  ex_del: string[] | null;
  /* ex 안 배열이 **뒤에만 붙은** 경우(앞부분이 기억과 같음): 붙은 줄만. { 키: { n: 새 길이, add: [붙은 줄] } } */
  ex_add?: Record<string, { n: any; add: any[] }> | null;
  nk: any;                      /* 지금 장부 맨 위 키 개수 */
  nkex: any;                    /* 지금 장부 ex 키 개수(exobj 일 때) */
  nled: any;                    /* 지금 장부 ex.led 줄 수(배열일 때, 아니면 null) */
};

const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);

/** 낡은 장부(oldS, 새로 파싱한 것이라 고쳐도 됨) + DB 가 준 바뀐 칸 → 새 장부. 맞춰 보기가 틀리면 null(통째로 읽기로) */
export function applyDiff(oldS: any, d: DiffRow): any | null {
  if (!isObj(oldS) || !d || !isObj(d.top) || !Array.isArray(d.top_del)) return null;
  const s: any = Object.assign({}, oldS);
  for (const k of d.top_del) delete s[k];
  for (const k of Object.keys(d.top)) s[k] = d.top[k];
  if (d.exobj) {
    if (!isObj(s.ex) || !isObj(d.ex) || !Array.isArray(d.ex_del)) return null;
    const ex: any = Object.assign({}, s.ex);
    for (const k of d.ex_del) delete ex[k];
    for (const k of Object.keys(d.ex as any)) ex[k] = (d.ex as any)[k];
    const add = d.ex_add || {};
    if (!isObj(add)) return null;
    for (const k of Object.keys(add)) {
      const a = (add as any)[k];
      if (k in (d.ex as any) || !Array.isArray(ex[k]) || !a || !Array.isArray(a.add)) return null;
      const arr = ex[k].concat(a.add);
      if (arr.length !== Number(a.n)) return null;
      ex[k] = arr;
    }
    s.ex = ex;
  }
  /* 다시 맞춰 보기: 키 개수·led 줄 수 */
  if (Object.keys(s).length !== Number(d.nk)) return null;
  if (d.exobj && Object.keys(s.ex).length !== Number(d.nkex)) return null;
  const led = isObj(s.ex) && Array.isArray(s.ex.led) ? s.ex.led.length : null;
  if ((d.nled == null ? null : Number(d.nled)) !== led) return null;
  return s;
}

/** 돌려받은 칸의 글자 수(얼마나 줄었는지 보려는 것. 대략) */
export function diffSize(d: DiffRow): number {
  try { return JSON.stringify([d.top, d.top_del, d.ex, d.ex_del, d.ex_add || null]).length } catch (_e) { return -1 }
}

/** DB 에 보낼 질의 글(postgres.js 태그 없이도 시험에서 볼 수 있게 글로 둔다). $1 = 장부 id, $2 = 낡은 장부 글 */
export const DIFF_SQL = `
with l as (select s, ver, eng, updated_at::text as ua from lux.ledger where id = $1),
     o as (select $2::jsonb as o),
     x as (select jsonb_typeof(l.s -> 'ex') = 'object' and jsonb_typeof(o.o -> 'ex') = 'object' as exobj from l, o),
     c as (select e.k, e.v, o.o -> 'ex' -> e.k as w,
                  (jsonb_typeof(e.v) = 'array' and jsonb_typeof(o.o -> 'ex' -> e.k) = 'array'
                   and jsonb_array_length(o.o -> 'ex' -> e.k) > 0
                   and jsonb_array_length(e.v) > jsonb_array_length(o.o -> 'ex' -> e.k)
                   and jsonb_path_query_array(e.v, '$[0 to $b]', jsonb_build_object('b', jsonb_array_length(o.o -> 'ex' -> e.k) - 1))
                       = o.o -> 'ex' -> e.k) as tail
             from l, o, x, jsonb_each(case when x.exobj then l.s -> 'ex' else '{}'::jsonb end) e(k, v)
            where e.v is distinct from (o.o -> 'ex' -> e.k))
select l.ver, l.eng, l.ua, x.exobj,
  (select coalesce(jsonb_object_agg(e.k, e.v), '{}'::jsonb) from jsonb_each(l.s) e(k, v)
     where not (x.exobj and e.k = 'ex') and e.v is distinct from (o.o -> e.k)) as top,
  (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(o.o) k where not (l.s ? k)) as top_del,
  case when x.exobj then (select coalesce(jsonb_object_agg(c.k, c.v), '{}'::jsonb) from c where not c.tail) end as ex,
  case when x.exobj then (select coalesce(jsonb_object_agg(c.k, jsonb_build_object('n', jsonb_array_length(c.v),
     'add', jsonb_path_query_array(c.v, '$[$a to last]', jsonb_build_object('a', jsonb_array_length(c.w))))), '{}'::jsonb)
     from c where c.tail) end as ex_add,
  case when x.exobj then (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(o.o -> 'ex') k
     where not ((l.s -> 'ex') ? k)) end as ex_del,
  (select count(*) from jsonb_object_keys(l.s)) as nk,
  case when x.exobj then (select count(*) from jsonb_object_keys(l.s -> 'ex')) end as nkex,
  case when jsonb_typeof(l.s -> 'ex' -> 'led') = 'array' then jsonb_array_length(l.s -> 'ex' -> 'led') end as nled
from l, o, x`;
