/* db_pg.ts — Postgres 에 **직접** 붙는 어댑터. 주군 결정 2026-12-21.

   왜 PostgREST 를 안 거치나: `lux` 스키마를 바깥에 드러내지 않기 위함이다.
   (2단계 결과 — 공개 키로 `Accept-Profile: lux` 를 보내면 406 "Invalid schema: lux". 이 길을 그대로 둔다.)

   접속 문자열은 **환경값으로만** 읽는다(`LUX_DB_URL`). 저장소에는 값을 한 글자도 적지 않는다.
   이 파일은 **Deno 에서만** 불러온다 — node 시험은 `runner.ts` 에 가짜 Db 를 꽂는다. */

import postgres from 'https://deno.land/x/postgresjs@v3.4.5/mod.js';
import type { Db, LedgerRow } from './runner.ts';

export const DB_URL_ENV = 'LUX_DB_URL';          /* 값이 아니라 **이름**이다 */
export const GATE_NAME = 'lux_runner_gate';

export function makeSql(url?: string) {
  const u = url || (globalThis as any).Deno?.env?.get(DB_URL_ENV);
  if (!u) throw new Error(`환경값 ${DB_URL_ENV} 가 없습니다. 접속 문자열은 환경값으로만 넣습니다.`);
  /* Supavisor 거래 모드에서는 준비문(prepared statement)을 쓰지 않는다 */
  /* fetch_types:false — 새 접속마다 pg_type 수백 줄을 읽던 것을 끈다(lux 표에 배열 칸이 없다). 2026-12-22 전송량 줄이기 */
  return postgres(u, { prepare: false, max: 2, idle_timeout: 20, connect_timeout: 10, fetch_types: false });
}

/** 장부 기억(모듈 수준 — 같은 일꾼 안에서만 산다). 일꾼이 새로 뜨면 비어 있어 통째로 읽는다. */
const LC = new Map<number, { ver: number; ua: string; txt: string; eng: any }>();
/** jsonb 와 같은 키 순서(짧은 키 먼저, 같으면 UTF-8 바이트 순)로 맞춘 JSON 글. DB 에서 새로 읽은 것과 똑같은 모양이 되게 한다. */
const TE = new TextEncoder();
const bcmp = (x: string, y: string) => { const a = TE.encode(x), b = TE.encode(y); if (a.length !== b.length) return a.length - b.length;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0 };
const jnorm = (v: any): any => { if (Array.isArray(v)) return v.map(jnorm); if (!v || typeof v !== 'object') return v;
  const o: any = {}; for (const k of Object.keys(v).sort(bcmp)) { if (v[k] !== undefined) o[k] = jnorm(v[k]) } return o };
export const jsonbText = (s: any) => JSON.stringify(jnorm(JSON.parse(JSON.stringify(s))));

export function makeDb(sql: any): Db {
  const one = async (q: Promise<any[]>) => { const r = await q; return r && r[0] };
  return {
    async gate() {
      const r = await one(sql`select decrypted_secret as v from vault.decrypted_secrets where name = ${GATE_NAME}`);
      return r ? String(r.v) : null;
    },
    async takeLock(name, sec, holder) {
      const r = await one(sql`select lux.take_lock(${name}, ${sec}, ${holder}) as ok`);
      return !!(r && r.ok);
    },
    async freeLock(name) { await sql`select lux.free_lock(${name})` },

    /* 장부 기억: 같은 일꾼이 다시 불리면 ver·updated_at 만 읽고, 같으면 기억해 둔 s 를 쓴다(전송량 줄이기, 2026-12-22).
       ver 가 같아도 updated_at 이 다르면(장부를 지우고 다시 만든 경우) 통째로 다시 읽는다. 돌려줄 때는 늘 새 사본이다. */
    async readLedger(id): Promise<LedgerRow | null> {
      const h = await one(sql`select ver, updated_at::text as ua from lux.ledger where id = ${id}`);
      if (!h) { LC.delete(id); return null }
      const c = LC.get(id);
      if (c && c.ver === Number(h.ver) && c.ua === String(h.ua)) return { s: JSON.parse(c.txt), ver: c.ver, eng: c.eng };
      const r = await one(sql`select s, ver, eng, updated_at::text as ua from lux.ledger where id = ${id}`);
      if (!r) { LC.delete(id); return null }
      LC.set(id, { ver: Number(r.ver), ua: String(r.ua), txt: JSON.stringify(r.s), eng: r.eng });
      return { s: r.s, ver: Number(r.ver), eng: r.eng };
    },
    async ledgerVer(id) {
      const r = await one(sql`select ver from lux.ledger where id = ${id}`);
      return r ? Number(r.ver) : null;
    },
    async writeLedger(id, s, fromVer, eng) {
      const r = await one(sql`
        update lux.ledger set s = ${sql.json(s)}, ver = ver + 1, eng = ${eng}, updated_at = now()
         where id = ${id} and ver = ${fromVer} returning ver, updated_at::text as ua`);
      if (!r) { LC.delete(id); return null }
      LC.set(id, { ver: Number(r.ver), ua: String(r.ua), txt: jsonbText(s), eng });
      return Number(r.ver);
    },

    /* 서버 장부 전환 스위치(lux_09). 표가 없거나 오류·줄 없음이면 null — 러너는 null 이면 id=1 을 쓰지 않는다(안전 쪽). v19 */
    async srvMode() {
      try {
        const r = await one(sql`select "on", extract(epoch from at) * 1000 as ms from lux.srv_mode where id = 1`);
        if (!r) return null;
        const ms = Number(r.ms);
        if (!isFinite(ms)) return null;
        return { on: r.on === true, at: ms };
      } catch (_e) { return null }
    },

    async readFauto() {
      return await sql`select member_id, preset, mg, lev, tp, sl, "on" from lux.fauto`;
    },
    async readSigState() {
      return await sql`select member_id, tf, st from lux.sig_state`;
    },
    async writeSigState(rows) {
      for (const r of rows) {
        await sql`
          insert into lux.sig_state (member_id, tf, st, updated_at)
          values (${String(r.member_id)}, ${String(r.tf)}, ${sql.json(r.st || {})}, now())
          on conflict (member_id, tf) do update set st = excluded.st, updated_at = now()`;
      }
    },

    async insertDecisions(rows) {
      if (!rows.length) return 0;
      const r = await sql`insert into lux.decision ${sql(rows,
        'member_id', 'ledger_id', 'at', 'bar_t', 'tf', 'preset', 'act', 'side', 'src',
        'why', 'age', 'el', 'mg', 'blk', 'pos_id', 'note', 'eng')}
        on conflict do nothing returning id`;
      return r.length;
    },
    async insertExits(rows) {
      if (!rows.length) return 0;
      const r = await sql`insert into lux.exit_log ${sql(rows,
        'ledger_id', 'member_id', 'pos_id', 'src', 'why', 'px', 'pnl', 'fee', 'side',
        'ep', 'qty', 'margin', 'at', 'eng')} returning id`;
      return r.length;
    },
    async insertKlines(cat, tf, bars) {
      if (!bars.length) return 0;
      const rows = bars.map((b: any) => ({ cat, tf, t: b.time, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume, to: null }));
      const r = await sql`insert into lux.klines ${sql(rows, 'cat', 'tf', 't', 'o', 'h', 'l', 'c', 'v', 'to')}
        on conflict (cat, tf, t) do nothing returning t`;
      return r.length;
    },
    async insertSigLog(rows) {
      if (!rows.length) return 0;
      const r = await sql`insert into lux.sig_log ${sql(rows, 'bar_t', 'tf', 'preset', 'side', 'px', 'mg', 'blk', 'ok')}
        on conflict do nothing returning id`;
      return r.length;
    },
    async sigLogPending(limit) {
      return await sql`
        select id, bar_t, tf, preset, side, px from lux.sig_log
         where r240 is null and bar_t < extract(epoch from now()) - 14400
         order by bar_t desc limit ${limit}`;
    },
    async updateSigLog(id, p) {
      await sql`update lux.sig_log set r15 = ${p.r15}, r60 = ${p.r60}, r240 = ${p.r240},
                                       mfe = ${p.mfe}, mae = ${p.mae} where id = ${id}`;
    },
    async insertRunLog(row) {
      await sql`insert into lux.run_log (ms, ticks, bybit_calls, bybit_err, bot_fills, fut_acts, wrote, err)
        values (${row.ms}, ${row.ticks}, ${row.bybit_calls}, ${row.bybit_err},
                ${row.bot_fills}, ${row.fut_acts}, ${row.wrote}, ${row.err})`;
    },

    /* 403 쉬기는 이미 있는 `lux.run_lock` 을 그대로 쓴다(새 표를 만들지 않는다) */
    async blockedUntil(name) {
      const r = await one(sql`select extract(epoch from lock_until) * 1000 as ms from lux.run_lock where name = ${name}`);
      return r ? Number(r.ms) : 0;
    },
    async setBlock(name, sec) {
      await sql`
        insert into lux.run_lock (name, lock_until, holder, taken_at)
        values (${name}, now() + make_interval(secs => ${sec}), 'lux-runner', now())
        on conflict (name) do update set lock_until = excluded.lock_until,
                                         holder = excluded.holder, taken_at = excluded.taken_at`;
    },

    /* shadow_init: id=2 가 없을 때만 만든다. id=1 은 건드리지 않는다. */
    async initShadowLedger(s) {
      const r = await one(sql`
        insert into lux.ledger (id, s, ver, updated_at)
        values (2, ${sql.json(s)}, 1, now())
        on conflict (id) do nothing returning id`);
      return !!r;
    },
    async upsertFauto(rows) {
      if (!rows.length) return 0;
      let n = 0;
      for (const row of rows) {
        await sql`
          insert into lux.fauto (member_id, preset, mg, lev, tp, sl, "on")
          values (${String(row.member_id)}, ${String(row.preset || '')},
                  ${String(row.mg ?? '')}, ${String(row.lev ?? '')},
                  ${String(row.tp ?? '')}, ${String(row.sl ?? '')},
                  ${!!row.on})
          on conflict (member_id) do update
            set preset = excluded.preset, mg = excluded.mg, lev = excluded.lev,
                tp = excluded.tp, sl = excluded.sl, "on" = excluded."on"`;
        n++;
      }
      return n;
    },
  };
}

export default makeDb;
