/* index.ts — `lux-archive` Edge Function 들머리 (현황 34). **아직 배포하지 않는다**(배포는 주군 CLI, 23시 묶음 뒤).
   차례는 전부 archive.ts 에 있고, 여기는 바깥(DB·저장소·압축·해시)을 꽂는 일만 한다.

   부르는 쪽
     - pg_cron `lux-archive-daily` (lux_10): {"action":"archive"} — 하루 한 번.
     - 주군 PC tools/lux_archive_pull.py: {"action":"list"} · {"action":"url","path"} · {"action":"ack","path","rows","sha256"}
   모두 헤더 x-lux-gate 가 Vault `lux_runner_gate` 와 같아야 한다(러너와 같은 비밀값). 브라우저용 CORS 는 열지 않는다.

   환경값 (값이 아니라 **이름**만 적는다)
     LUX_DB_URL     Postgres 접속 문자열 (러너와 같음)
     SUPABASE_URL   프로젝트 주소 (Supabase 가 넣어 줌)
     LUX_STORE_KEY  저장소에 쓰는 서버 전용 키. 주군이 CLI 로 함수 환경값에 넣는다. 브라우저·저장소(git)에는 절대 두지 않는다. */
import postgres from 'https://deno.land/x/postgresjs@v3.4.5/mod.js';
import { BUCKET, PLAN, runArchive, listPending, signUrl, ack, type Deps, type Spec, type FileRec } from './archive.ts';

const env = (k: string) => (globalThis as any).Deno?.env?.get(k) || '';
const J = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
let SQL: any = null;
const sql = () => SQL || (SQL = postgres(env('LUX_DB_URL'), { prepare: false, max: 2, idle_timeout: 20, connect_timeout: 10, fetch_types: false }));

/* 날짜 칸 → 초. 표·칸 이름은 PLAN 상수에서만 온다(바깥 입력 아님) */
const ex = (s: Spec) => s.unit === 's' ? `"${s.day}"` : s.unit === 'ms' ? `("${s.day}"/1000)` : `extract(epoch from "${s.day}")::bigint`;
const gw = (s: Spec, g: string, p0: number) => s.grp ? { w: ` and cat = $${p0} and tf = $${p0 + 1}`, a: g.split('|') } : { w: '', a: [] as string[] };

function makeDb(q: any) {
  return {
    async groups(s: Spec) { if (!s.grp) return ['']; const r = await q.unsafe(`select distinct cat||'|'||tf as g from lux.klines`); return r.map((x: any) => x.g) },
    async candidates(s: Spec, g: string, before: number, lim: number) {
      const G = gw(s, g, 3);
      const r = await q.unsafe(`select distinct (floor(${ex(s)}/86400)*86400)::bigint as d from lux."${s.t}" where ${ex(s)} < $1 ${G.w} order by d limit $2`, [before, lim, ...G.a]);
      return r.map((x: any) => Number(x.d));
    },
    async rows(s: Spec, g: string, day: number) {
      const G = gw(s, g, 3);
      return await q.unsafe(`select * from lux."${s.t}" where ${ex(s)} >= $1 and ${ex(s)} < $2 ${G.w} order by ${s.key.map(k => `"${k}"`).join(',')}`, [day, day + 86400, ...G.a]);
    },
    async del(s: Spec, g: string, day: number, keys: any[][]) {
      const G = gw(s, g, 4);const col = s.grp ? 't' : 'id';const ix = s.grp ? 2 : 0;
      const r = await q.unsafe(`delete from lux."${s.t}" where ${ex(s)} >= $1 and ${ex(s)} < $2 and "${col}" = any($3::bigint[]) ${G.w} returning 1`,
        [day, day + 86400, keys.map(k => String(k[ix])), ...G.a]);
      return r.length;
    },
    async fileAdd(f: FileRec) {
      await q`insert into lux.archive_file (path, tbl, grp, day, rows, bytes, sha256) values (${f.path}, ${f.tbl}, ${f.grp}, ${f.day}, ${f.rows}, ${f.bytes}, ${f.sha256})
        on conflict (path) do update set rows = excluded.rows, bytes = excluded.bytes, sha256 = excluded.sha256, made_at = now(), pulled_at = null`;
    },
    async pending(lim: number) { return await q`select path, tbl, grp, day::text as day, rows, bytes, sha256 from lux.archive_file where pulled_at is null order by id limit ${lim}` },
    async file(p: string) { const r = await q`select path, tbl, grp, day::text as day, rows, bytes, sha256 from lux.archive_file where path = ${p} and pulled_at is null`; return r[0] || null },
    async markPulled(p: string) { await q`update lux.archive_file set pulled_at = now() where path = ${p}` },
  };
}

function makeStore() {
  const U = env('SUPABASE_URL'), K = env('LUX_STORE_KEY');
  if (!U || !K) throw new Error('저장소 환경값(SUPABASE_URL·LUX_STORE_KEY)이 없습니다');
  const H = (x: any = {}) => ({ apikey: K, authorization: 'Bearer ' + K, ...x });
  const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');
  return {
    async put(p: string, b: Uint8Array) {
      const r = await fetch(`${U}/storage/v1/object/${BUCKET}/${enc(p)}`, { method: 'POST', headers: H({ 'content-type': 'application/gzip', 'x-upsert': 'false' }), body: u8(b) });
      if (r.ok) return 'ok' as const;
      const t = await r.text();
      if (r.status === 409 || /exists|Duplicate/i.test(t)) return 'exists' as const;
      throw new Error('저장소 넣기 ' + r.status + ' ' + t.slice(0, 120));
    },
    async get(p: string) {
      const r = await fetch(`${U}/storage/v1/object/authenticated/${BUCKET}/${enc(p)}`, { headers: H() });
      if (r.status === 400 || r.status === 404) { await r.body?.cancel(); return null }
      if (!r.ok) throw new Error('저장소 읽기 ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    },
    async sign(p: string, sec: number) {
      const r = await fetch(`${U}/storage/v1/object/sign/${BUCKET}/${enc(p)}`, { method: 'POST', headers: H({ 'content-type': 'application/json' }), body: JSON.stringify({ expiresIn: sec }) });
      const j = await r.json();if (!r.ok || !j.signedURL) throw new Error('받을 주소 만들기 ' + r.status);
      return `${U}/storage/v1${j.signedURL}`;
    },
    async del(p: string) {
      const r = await fetch(`${U}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers: H({ 'content-type': 'application/json' }), body: JSON.stringify({ prefixes: [p] }) });
      if (!r.ok) throw new Error('저장소 지우기 ' + r.status);
    },
  };
}

/* Uint8Array 를 보통 ArrayBuffer 로 된 사본으로(타입 검사용 — 내용은 같다) */
const u8 = (b: Uint8Array) => new Uint8Array(b) as Uint8Array<ArrayBuffer>;
const pipe = async (b: Uint8Array, t: any) => new Uint8Array(await new Response(new Blob([u8(b)]).stream().pipeThrough(t)).arrayBuffer());
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
function sameGate(a: string | null, b: string | null) { if (!a || !b || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0 }

(globalThis as any).Deno?.serve?.(async (req: Request) => {
  try {
    if (req.method !== 'POST') return J({ ok: false }, 405);
    const q = sql();
    const g = (await q`select decrypted_secret as v from vault.decrypted_secrets where name = 'lux_runner_gate'`)[0];
    if (!sameGate(req.headers.get('x-lux-gate'), g ? String(g.v) : null)) return J({ ok: false }, 401);
    let body: any = {};try { body = await req.json() } catch {}
    const d: Deps = { db: makeDb(q), store: makeStore(), now: () => Date.now(),
      gzip: b => pipe(b, new CompressionStream('gzip')), gunzip: b => pipe(b, new DecompressionStream('gzip')),
      sha256: async b => hex(await crypto.subtle.digest('SHA-256', u8(b))) };
    if (body.action === 'list') return J(await listPending(d));
    if (body.action === 'url') return J(await signUrl(d, body.path));
    if (body.action === 'ack') return J(await ack(d, body.path, body.rows, body.sha256));
    if (body.action === 'archive') {
      const lk = (await q`select lux.take_lock('archive', 120, 'lux-archive') as ok`)[0];
      if (!lk || !lk.ok) return J({ ok: true, skip: 'locked' });
      try { const r = await runArchive(d);const { list, ...short } = r;return J(short) }
      finally { await q`select lux.free_lock('archive')` }
    }
    return J({ ok: false, err: 'action' }, 400);
  } catch (e: any) { return J({ ok: false, err: String(e && e.message || e).slice(0, 200) }, 500) }
});
