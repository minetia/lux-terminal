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
  return postgres(u, { prepare: false, max: 2, idle_timeout: 20, connect_timeout: 10 });
}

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

    async readLedger(id): Promise<LedgerRow | null> {
      const r = await one(sql`select s, ver, eng from lux.ledger where id = ${id}`);
      return r ? { s: r.s, ver: Number(r.ver), eng: r.eng } : null;
    },
    async ledgerVer(id) {
      const r = await one(sql`select ver from lux.ledger where id = ${id}`);
      return r ? Number(r.ver) : null;
    },
    async writeLedger(id, s, fromVer, eng) {
      const r = await one(sql`
        update lux.ledger set s = ${sql.json(s)}, ver = ver + 1, eng = ${eng}, updated_at = now()
         where id = ${id} and ver = ${fromVer} returning ver`);
      return r ? Number(r.ver) : null;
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
