/* db_pg.ts — Postgres 에 **직접** 붙는 어댑터. 주군 결정 2026-12-21.

   왜 PostgREST 를 안 거치나: `lux` 스키마를 바깥에 드러내지 않기 위함이다.
   (2단계 결과 — 공개 키로 `Accept-Profile: lux` 를 보내면 406 "Invalid schema: lux". 이 길을 그대로 둔다.)

   접속 문자열은 **환경값으로만** 읽는다(`LUX_DB_URL`). 저장소에는 값을 한 글자도 적지 않는다.
   이 파일은 **Deno 에서만** 불러온다 — node 시험은 `runner.ts` 에 가짜 Db 를 꽂는다.

   v20 (계획서 E:\md\lux\20261223_서버장부_고침.md §0·§4·§5·§10·§11)
   - tickHead: ledger ver·updated_at + srv_mode(on·at·seq) + 대기 명령 수를 **쿼리 한 번**으로.
   - writeLedgerTx: 장부·decision·exit_log·sig_state·lux.cmd 결과·lux.semi_used·lux.fauto·lux.pulse 를
     `sql.begin` **한 트랜잭션**으로. ver 어긋남이면 아무것도 쓰지 않고 null. 던지면 통째로 되돌려진다
     (커밋 뒤 접속이 끊긴 경우만 "커밋 여부 모름" — 러너가 다시 읽는다).
   - 뺌: writeLedger·ledgerVer·srvMode·writeSigState·insertDecisions·insertExits(→ tickHead·writeLedgerTx),
     initShadowLedger·upsertFauto(HTTP 길을 닫음 → SQL lux_adm_shadow·lux_adm_fauto). */

import postgres from 'https://deno.land/x/postgresjs@v3.4.5/mod.js';
import type { Db, LedgerRow, Head, TxIn, CmdRow, CmdDone } from './runner.ts';
import { applyDiff, diffSize, DIFF_SQL } from './ldiff.ts';
import { zPack, zRead, HAS_Z_SQL, Z_READ_SQL } from './zcol.ts';

export const DB_URL_ENV = 'LUX_DB_URL';          /* 값이 아니라 **이름**이다 */
export const GATE_NAME = 'lux_runner_gate';
export const EXPIRED_MSG = '시간이 지나 처리하지 않았습니다 — 다시 보내 주세요';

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
/** 바뀐 칸만 읽기 상태(일꾼 안에서만). LUX_LDIFF=off 환경값이면 처음부터 끈다(되돌리기 1단계 — 재배포 없이 환경값만) */
export const DIFF = { on: (globalThis as any).Deno?.env?.get('LUX_LDIFF') !== 'off', hit: 0, miss: 0, err: 0, bytes: 0 };
/** 압축 글 칸 상태(일꾼 안에서만). LUX_ZCOL=off 면 z 를 읽지도 쓰지도 않는다. has: 칸이 있는지(일꾼마다 한 번 물음) */
/* 이력 표(lux.ledger_hist) 있는지 — 일꾼마다 한 번만 본다 */
export const HH = { has: null as null | boolean };
export const ZC = { on: (globalThis as any).Deno?.env?.get('LUX_ZCOL') !== 'off', has: null as null | boolean, hit: 0, bad: 0, noz: 0, err: 0, wrote: 0, packErr: 0 };

const DEC_COLS = ['member_id', 'ledger_id', 'at', 'bar_t', 'tf', 'preset', 'act', 'side', 'src',
  'why', 'age', 'el', 'mg', 'blk', 'pos_id', 'note', 'eng'];
const EXIT_COLS = ['ledger_id', 'member_id', 'pos_id', 'src', 'why', 'px', 'pnl', 'fee', 'side',
  'ep', 'qty', 'margin', 'at', 'eng'];

const modeOf = (r: any) => {
  if (!r || r.on === null || r.on === undefined) return null;
  const ms = Number(r.ms);
  if (!isFinite(ms)) return null;
  return { on: r.on === true, at: ms, seq: r.seq == null ? 0 : Number(r.seq) };
};

export function makeDb(sql: any): Db {
  const one = async (q: Promise<any[]>) => { const r = await q; return r && r[0] };
  /* lux.ledger 에 z·z_ver 칸이 있는가(SQL lux_19 뒤). 일꾼마다 한 번만 묻는다. 못 물으면 없다고 본다(지금과 같게) */
  const hasZ = async (): Promise<boolean> => {
    if (ZC.has == null) { try { const r = await one(sql.unsafe(HAS_Z_SQL, [])); ZC.has = !!(r && Number(r.n) === 2) } catch (_e) { ZC.has = false } }
    return ZC.has === true;
  };

  /* 트랜잭션 안에서 쓰는 조각들 (tx = sql.begin 이 넘겨주는 것) */
  const putSigState = async (tx: any, rows: any[]) => {
    for (const r of rows) {
      await tx`
        insert into lux.sig_state (member_id, tf, st, updated_at)
        values (${String(r.member_id)}, ${String(r.tf)}, ${sql.json(r.st || {})}, now())
        on conflict (member_id, tf) do update set st = excluded.st, updated_at = now()`;
    }
  };
  const putFauto = async (tx: any, rows: any[]) => {
    for (const f of rows) {
      await tx`
        insert into lux.fauto (member_id, preset, mg, lev, tp, sl, "on", updated_at)
        values (${String(f.member_id)}, ${String(f.preset || '')}, ${String(f.mg ?? '')}, ${String(f.lev ?? '')},
                ${String(f.tp ?? '')}, ${String(f.sl ?? '')}, ${!!f.on}, now())
        on conflict (member_id) do update
          set preset = excluded.preset, mg = excluded.mg, lev = excluded.lev,
              tp = excluded.tp, sl = excluded.sl, "on" = excluded."on", updated_at = now()`;
    }
  };
  /** 명령 결과. st='wait' 인 줄만 바꾼다 — 이미 끝난(expired 등) 줄이면 던져서 통째로 되돌린다(장부만 바뀌는 것을 막음) */
  const putCmds = async (tx: any, cmds: CmdDone[], ver: number, strict: boolean) => {
    for (const c of cmds) {
      const r = await tx`
        update lux.cmd set st = ${c.st}, res = ${sql.json(c.res || {})}, done_at = now(), ver = ${ver}
         where id = ${c.id} and st = 'wait' returning id`;
      if (strict && !r.length) throw new Error(`명령 ${c.id} 이 이미 끝나 있어 되돌립니다`);
    }
  };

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
      /* 기억이 낡았으면 바뀐 칸만 받는다(ldiff.ts). 실패·맞춰 보기 틀림이면 아래 통째 읽기로. 2026-12-23 */
      if (c && DIFF.on) {
        try {
          const d = await one(sql.unsafe(DIFF_SQL, [id, c.txt]));
          const s2 = d ? applyDiff(JSON.parse(c.txt), d) : null;
          if (s2) {
            const txt = jsonbText(s2), out = jnorm(JSON.parse(txt));
            LC.set(id, { ver: Number(d.ver), ua: String(d.ua), txt, eng: d.eng });
            DIFF.hit++; DIFF.bytes += diffSize(d);
            return { s: out, ver: Number(d.ver), eng: d.eng };
          }
          DIFF.miss++;
        } catch (_e) { DIFF.err++; if (DIFF.err >= 3) DIFF.on = false }   /* 세 번 실패하면 이 일꾼에서는 끈다 */
      }
      /* 압축 글 칸(zcol.ts): z 가 이 판 것이면 z 만 받아 푼다. z 가 못 쓰는 것이면 같은 질의가 s 를 준다. 2026-12-23 */
      if (ZC.on && await hasZ()) {
        try {
          const q = await one(sql.unsafe(Z_READ_SQL, [id]));
          if (!q) { LC.delete(id); return null }
          let s: any = null;
          if (q.z != null) { s = await zRead(q.z, q); if (s) ZC.hit++; else ZC.bad++ }
          else if (q.s != null) { s = q.s; ZC.noz++ }
          if (s) {
            const txt = jsonbText(s);
            LC.set(id, { ver: Number(q.ver), ua: String(q.ua), txt, eng: q.eng });
            return { s: jnorm(JSON.parse(txt)), ver: Number(q.ver), eng: q.eng };
          }
        } catch (_e) { ZC.err++; if (ZC.err >= 3) ZC.on = false }
      }
      const r = await one(sql`select s, ver, eng, updated_at::text as ua from lux.ledger where id = ${id}`);
      if (!r) { LC.delete(id); return null }
      LC.set(id, { ver: Number(r.ver), ua: String(r.ua), txt: JSON.stringify(r.s), eng: r.eng });
      return { s: r.s, ver: Number(r.ver), eng: r.eng };
    },

    /* 판 머리: 쿼리 한 번. 표가 아직 없을 때(lux_16·17 전)는 장부만 읽고 스위치·명령은 따로 조심스럽게(못 읽으면 null·0) */
    async tickHead(id): Promise<Head> {
      try {
        const r = await one(sql`
          select l.ver, l.updated_at::text as ua,
                 m."on" as "on", extract(epoch from m.at) * 1000 as ms, m.seq,
                 (select count(*)::int from lux.cmd where st = 'wait') as ncmd
            from (select 1) z
            left join lux.ledger l on l.id = ${id}
            left join lux.srv_mode m on m.id = 1`);
        return {
          ver: r && r.ver != null ? Number(r.ver) : null, ua: r && r.ua != null ? String(r.ua) : null,
          mode: modeOf(r), nCmd: r ? Number(r.ncmd) || 0 : 0,
        };
      } catch (_e) {
        const l = await one(sql`select ver, updated_at::text as ua from lux.ledger where id = ${id}`);
        let mode = null;
        try { mode = modeOf(await one(sql`select "on" as "on", extract(epoch from at) * 1000 as ms from lux.srv_mode where id = 1`)) } catch (_e2) { mode = null }
        let nCmd = 0;
        try { const c = await one(sql`select count(*)::int as n from lux.cmd where st = 'wait'`); nCmd = c ? Number(c.n) || 0 : 0 } catch (_e3) { nCmd = 0 }
        return { ver: l ? Number(l.ver) : null, ua: l ? String(l.ua) : null, mode, nCmd };
      }
    },

    async takeCmds(limit): Promise<CmdRow[]> {
      /* v24: adm 칸(lux_28)을 같이 읽는다. 칸이 아직 없으면(SQL 전) adm 없이 읽고 모두 false */
      let rows: any[];
      try {
        rows = await sql`
          select id, req::text as req, member_id, kind, arg, extract(epoch from at) * 1000 as ms, coalesce(adm, false) as adm
            from lux.cmd where st = 'wait' order by id limit ${limit}`;
      } catch (_e) {
        rows = await sql`
          select id, req::text as req, member_id, kind, arg, extract(epoch from at) * 1000 as ms
            from lux.cmd where st = 'wait' order by id limit ${limit}`;
      }
      return rows.map((r: any) => ({
        id: Number(r.id), req: String(r.req), member_id: Number(r.member_id), kind: String(r.kind), arg: r.arg, at: Number(r.ms),
        adm: r.adm === true,
      }));
    },

    async semiSeen(rows) {
      const out: string[] = [];
      for (const x of rows) {
        const r = await one(sql`select 1 as y from lux.semi_used where member_id = ${Number(x.member_id)} and key = ${String(x.key)}`);
        if (r) out.push(String(x.member_id) + '|' + String(x.key));
      }
      return out;
    },

    /* 한 트랜잭션(§0). update 가 0줄이면(ver 어긋남) 아무것도 쓰지 않고 null */
    async writeLedgerTx(w: TxIn) {
      let out: { ver: number; ua: string; sv: number } | null;
      const txt = jsonbText(w.s);
      /* 압축 글 칸: 같은 글(txt)에서 만든다. 못 만들면 z 없이 쓴다(트리거가 옛 z 를 비운다) */
      let z: string | null = null;
      if (ZC.on && await hasZ()) { try { z = await zPack(txt) } catch (_e) { ZC.packErr++ } }
      try {
        out = await sql.begin(async (tx: any) => {
          const r = (z != null
            ? await tx`
            update lux.ledger set s = ${sql.json(w.s)}, z = ${z}, z_ver = ver + 1, ver = ver + 1, eng = ${w.eng}, updated_at = now()
             where id = ${w.id} and ver = ${w.fromVer} returning ver, updated_at::text as ua`
            : await tx`
            update lux.ledger set s = ${sql.json(w.s)}, ver = ver + 1, eng = ${w.eng}, updated_at = now()
             where id = ${w.id} and ver = ${w.fromVer} returning ver, updated_at::text as ua`)[0];
          if (!r) return null;
          const nv = Number(r.ver);
          if (w.dec.length) await tx`insert into lux.decision ${tx(w.dec, ...DEC_COLS)} on conflict do nothing`;
          if (w.ex.length) await tx`insert into lux.exit_log ${tx(w.ex, ...EXIT_COLS)}`;
          await putSigState(tx, w.st);
          await putCmds(tx, w.cmds, nv, true);
          if (w.semi.length) {
            const rows = w.semi.map(x => ({ member_id: Number(x.member_id), key: String(x.key) }));
            const ins = await tx`insert into lux.semi_used ${tx(rows, 'member_id', 'key')} on conflict do nothing returning key`;
            if (ins.length !== rows.length) throw new Error('semi_used: 이미 쓴 신호라 되돌립니다');
          }
          await putFauto(tx, w.fauto);
          /* pulse.sv: 보이는 부분 지문(vis)이 다를 때만 올린다(§5) */
          const p = (await tx`
            update lux.pulse set sv = sv + 1, vis = ${w.vis}, at = now()
             where id = 1 and vis is distinct from ${w.vis} returning sv`)[0]
            || (await tx`select sv from lux.pulse where id = 1`)[0];
          return { ver: nv, ua: String(r.ua), sv: p ? Number(p.sv) : 0 };
        });
      } catch (e) { LC.delete(w.id); throw e }
      if (!out) { LC.delete(w.id); return null }
      LC.set(w.id, { ver: out.ver, ua: out.ua, txt, eng: w.eng });
      if (z != null) ZC.wrote++;
      return { ver: out.ver, sv: out.sv };
    },

    /* ---- 2단계 서버 이력(lux_20). 표가 없으면 null → 러너가 하지 않는다 ---- */
    async arcNext(id: number) {
      if (HH.has === null) {
        try {
          const r = await one(sql`select count(*)::int as n from information_schema.tables where table_schema = 'lux' and table_name = 'ledger_hist'`);
          HH.has = !!(r && Number(r.n) > 0);
        } catch (_e) { return null }
      }
      if (!HH.has) return null;
      const r = await one(sql`select coalesce(max(arc), 0) + 1 as n from lux.ledger_hist where ledger_id = ${id}`);
      return r ? Number(r.n) : null;
    },

    /* 한 트랜잭션: 장부(ver 확인, z 같이) → 이력 넣기. 이력 넣기가 하나라도 실패하면(기본 키 겹침 포함) 장부도 되돌아간다 */
    async arcWrite(w) {
      const txt = jsonbText(w.s);
      let z: string | null = null;
      if (ZC.on && await hasZ()) { try { z = await zPack(txt) } catch (_e) { ZC.packErr++ } }
      let out: { ver: number; ua: string } | null;
      try {
        out = await sql.begin(async (tx: any) => {
          const r = (z != null
            ? await tx`
            update lux.ledger set s = ${sql.json(w.s)}, z = ${z}, z_ver = ver + 1, ver = ver + 1, eng = ${w.eng}, updated_at = now()
             where id = ${w.id} and ver = ${w.fromVer} returning ver, updated_at::text as ua`
            : await tx`
            update lux.ledger set s = ${sql.json(w.s)}, ver = ver + 1, eng = ${w.eng}, updated_at = now()
             where id = ${w.id} and ver = ${w.fromVer} returning ver, updated_at::text as ua`)[0];
          if (!r) return null;
          const rows = w.rows.map(x => ({ ledger_id: w.id, arc: w.arc, part: x.part, item_id: x.item_id, item: sql.json(x.item) }));
          const ins = await tx`insert into lux.ledger_hist ${tx(rows, 'ledger_id', 'arc', 'part', 'item_id', 'item')} returning item_id`;
          if (ins.length !== rows.length) throw new Error('ledger_hist: 넣은 줄 수가 다릅니다 — 되돌립니다');
          return { ver: Number(r.ver), ua: String(r.ua) };
        });
      } catch (e) { LC.delete(w.id); throw e }
      if (!out) { LC.delete(w.id); return null }
      LC.set(w.id, { ver: out.ver, ua: out.ua, txt, eng: w.eng });
      return { ver: out.ver };
    },

    /* 장부가 안 바뀐 명령(실패·fauto)만. 장부 줄을 잠가 ver 가 같을 때만 */
    async finishCmds(w) {
      return await sql.begin(async (tx: any) => {
        const r = (await tx`select ver from lux.ledger where id = ${w.id} for share`)[0];
        if (!r || Number(r.ver) !== w.fromVer) return null;
        await putCmds(tx, w.cmds, Number(r.ver), false);
        await putFauto(tx, w.fauto);
        return Number(r.ver);
      });
    },

    async expireCmds(sec) {
      const r = await sql`
        update lux.cmd set st = 'expired', done_at = now(), res = ${sql.json({ msg: EXPIRED_MSG, err: 'expired' })}
         where st = 'wait' and at < now() - make_interval(secs => ${sec}) returning id`;
      return r.length;
    },

    async bumpSv() {
      const r = await one(sql`update lux.pulse set sv = sv + 1, at = now() where id = 1 returning sv`);
      return r ? Number(r.sv) : 0;
    },

    async readFauto() {
      return await sql`select member_id, preset, mg, lev, tp, sl, "on" from lux.fauto`;
    },
    async readSigState() {
      return await sql`select member_id, tf, st from lux.sig_state`;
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
  };
}

export default makeDb;
