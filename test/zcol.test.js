/* node test/zcol.test.js — 장부 "압축 글 칸"(server/functions/lux-runner/zcol.ts + db_pg.ts readLedger·writeLedgerTx) 목 시험. 2026-12-23
   설계 E:\md\lux\20261223_압축글칸_전.md 6번.
   보는 것: 새 일꾼 읽기(z 로) · z 와 s 불일치(z_ver≠ver, 다른 함수가 s 만 씀) · z 깨짐(base64·gzip·JSON·지문) ·
            칸 없음(SQL 전) · 쓰기 실패(던짐·ver 어긋남) · 압축 실패 · 끔 · 트리거 규칙.
   진짜 DB 는 쓰지 않는다. db_pg.ts 는 Deno 주소 import 한 줄만 바꾼 임시 사본을 시나리오마다 새로 불러온다. */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..'), FN = path.join(ROOT, 'server/functions/lux-runner');
const Lux = require('../lux_engine.js');
let bad = 0, n = 0;
const T = (c, m) => { n++; if (!c) { bad++; console.log('실패:', m) } };
const canon = v => Array.isArray(v) ? v.map(canon) : (v && typeof v === 'object') ? Object.keys(v).sort().reduce((o, k) => (v[k] !== undefined && (o[k] = canon(v[k])), o), {}) : v;
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const alen = v => Array.isArray(v) ? v.length : null;

(async () => {
  const Z = await import(pathToFileURL(path.join(FN, 'zcol.ts')).href);

  /* ---------- 1. 순수 함수 ---------- */
  const S0 = Lux.seed(); S0.ex.cfg.futOn = true; S0.audit.push({ at: '2026-12-23T00:00:00Z', msg: '한글 설정 변경 — "따옴표", 쉼표' });
  for (let i = 0; i < 300; i++) S0.ex.led.push({ id: 5000 + i, at: '2026-12-23T00:00:00Z', day: '2026-12-23', acct: 'spot', who: 1, asset: 'tUSDT', amt: (i * 7919) % 100000, kind: 'fee' });
  const txt0 = JSON.stringify(S0);
  const z0 = await Z.zPack(txt0);
  T(typeof z0 === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(z0), 'zPack 은 base64 글');
  T(await Z.zUnpack(z0) === txt0, '풀면 같은 글(한글·따옴표 포함)');
  T(z0.length * 3 < Buffer.byteLength(txt0), `압축 글이 원래의 1/3 아래 (${z0.length} / ${Buffer.byteLength(txt0)})`);
  const fp = s => ({ nk: Object.keys(s).length, nled: alen(s.ex && s.ex.led), npos: alen(s.ex && s.ex.pos), nbots: alen(s.ex && s.ex.bots) });
  T(Z.zMatch(S0, fp(S0)), '지문이 맞으면 참');
  T(same(await Z.zRead(z0, fp(S0)), S0), 'zRead 는 같은 장부를 준다');
  /* 깨짐 */
  T(await Z.zRead(z0.slice(0, -8) + '!!!!!!!!', fp(S0)) === null, 'base64 깨짐 → null');
  { const raw = Buffer.from(z0, 'base64'); raw[raw.length >> 1] ^= 0xff; T(await Z.zRead(raw.toString('base64'), fp(S0)) === null, 'gzip 깨짐 → null') }
  T(await Z.zRead(await Z.zPack('{"a":1,'), fp(S0)) === null, '풀었는데 JSON 이 깨짐 → null');
  T(await Z.zRead(z0, Object.assign(fp(S0), { nk: fp(S0).nk + 1 })) === null, '맨 위 키 개수 다름 → null');
  T(await Z.zRead(z0, Object.assign(fp(S0), { nled: fp(S0).nled - 1 })) === null, 'led 줄 수 다름 → null');
  T(await Z.zRead(z0, Object.assign(fp(S0), { npos: 99 })) === null, 'pos 개수 다름 → null');
  T(await Z.zRead(z0, Object.assign(fp(S0), { nbots: 99 })) === null, 'bots 개수 다름 → null');
  T(await Z.zRead(null, fp(S0)) === null && await Z.zRead('', fp(S0)) === null && await Z.zRead(z0, null) === null, '빈 값 → null');
  /* 트리거 규칙(JS 사본) */
  const G = Z.guardRule;
  T(same(G(null, { s: S0, z: 'a', z_ver: 1 }, same), { z: 'a', z_ver: 1 }), 'insert + z → 그대로');
  T(same(G(null, { s: S0, z: null, z_ver: 5 }, same), { z: null, z_ver: null }), 'insert, z 없음 → z_ver 도 비움');
  T(same(G({ s: S0, z: 'a', z_ver: 1 }, { s: { v: 2 }, z: 'a', z_ver: 1 }, same), { z: null, z_ver: null }), 's 만 바꾼 쓰기(다른 함수) → z 비움');
  T(same(G({ s: S0, z: 'a', z_ver: 1 }, { s: { v: 2 }, z: 'b', z_ver: 2 }, same), { z: 'b', z_ver: 2 }), '러너처럼 s·z 같이 → 새 z');
  T(same(G({ s: S0, z: 'a', z_ver: 1 }, { s: S0, z: 'a', z_ver: 1 }, same), { z: 'a', z_ver: 1 }), 's 도 z 도 그대로(다른 칸만) → 그대로');
  /* SQL 글 */
  const sqlTxt = fs.readFileSync(path.join(ROOT, 'server/migrations/20261223_lux_19_ledger_z.sql'), 'utf8');
  T(/new\.z is not distinct from old\.z and new\.s is distinct from old\.s/.test(sqlTxt) && /if new\.z is null then\s+new\.z_ver := null/.test(sqlTxt), 'SQL 트리거가 JS 규칙과 같은 조건');
  T(/add column if not exists z text/.test(sqlTxt) && !/\bdelete\b|\btruncate\b|update lux\.ledger/i.test(sqlTxt.replace(/^--.*$/mg, '')), 'SQL 은 칸·트리거만 더한다(지우기·장부 쓰기 없음)');
  T(/z_ver = ver/.test(Z.Z_READ_SQL) && /z_ver is distinct from ver then s/.test(Z.Z_READ_SQL), '읽기 질의: z 가 이 판 것일 때만 z, 아니면 s');

  /* ---------- 2. db_pg.ts 를 가짜 DB 에 ---------- */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lux_zcol_'));
  let src = fs.readFileSync(path.join(FN, 'db_pg.ts'), 'utf8');
  src = src.replace(/import postgres from '[^']+';/, 'const postgres: any = null;');
  fs.writeFileSync(path.join(tmp, 'db_pg.ts'), src);
  for (const f of ['ldiff.ts', 'zcol.ts']) fs.copyFileSync(path.join(FN, f), path.join(tmp, f));
  fs.writeFileSync(path.join(tmp, 'runner.ts'), 'export type Db = any; export type LedgerRow = any; export type Head = any; export type TxIn = any; export type CmdRow = any; export type CmdDone = any;\n');
  let gen = 0;
  const fresh = async () => import(pathToFileURL(path.join(tmp, 'db_pg.ts')).href + '?g=' + (++gen));   /* 새 일꾼 = 새 모듈(기억 없음) */

  /* 가짜 DB: 장부 한 줄 + 트리거(guardRule). 바이트 수도 센다 */
  function makeFake(o) {
    const st = Object.assign({ cols: true, hasErr: false, zErr: false, failTx: false, row: null }, o || {});
    const cnt = { has: 0, zread: 0, full: 0, head: 0, upd: 0, updZ: 0 }, bytes = { recv: 0 };
    const put = (row) => { const g = Z.guardRule(st.row, row, same); st.row = Object.assign({}, row, g) };
    const fpOf = s => ({ nk: isObj(s) ? Object.keys(s).length : null, nled: alen(s && s.ex && s.ex.led), npos: alen(s && s.ex && s.ex.pos), nbots: alen(s && s.ex && s.ex.bots) });
    const sql = (strs, ...vals) => {
      const q = strs.join('?');
      if (/select ver, updated_at::text as ua from lux\.ledger/.test(q)) { cnt.head++; return Promise.resolve(st.row ? [{ ver: st.row.ver, ua: st.row.ua }] : []) }
      if (/select s, ver, eng, updated_at::text as ua from lux\.ledger/.test(q)) { cnt.full++; if (!st.row) return Promise.resolve([]); bytes.recv += Buffer.byteLength(JSON.stringify(st.row.s)); return Promise.resolve([{ s: structuredClone(st.row.s), ver: st.row.ver, eng: 'e', ua: st.row.ua }]) }
      return Promise.reject(new Error('모르는 질의: ' + q.slice(0, 60)));
    };
    sql.json = v => ({ __json: v });
    sql.unsafe = (text, params) => {
      if (text === Z.HAS_Z_SQL) { cnt.has++; return st.hasErr ? Promise.reject(new Error('권한')) : Promise.resolve([{ n: st.cols ? 2 : 0 }]) }
      if (text === Z.Z_READ_SQL) {
        cnt.zread++; if (st.zErr) return Promise.reject(new Error('가짜 실패'));
        const r = st.row; if (!r) return Promise.resolve([]);
        const useZ = r.z != null && r.z_ver === r.ver;
        const out = Object.assign({ ver: r.ver, eng: 'e', ua: r.ua, z: useZ ? r.z : null, s: useZ ? null : structuredClone(r.s) }, fpOf(r.s));
        bytes.recv += useZ ? Buffer.byteLength(r.z) : Buffer.byteLength(JSON.stringify(r.s));
        return Promise.resolve([out]);
      }
      return Promise.reject(new Error('모르는 unsafe 질의'));
    };
    sql.begin = async (fn) => {
      const snap = st.row ? Object.assign({}, st.row) : null;
      const tx = (strs, ...vals) => {
        const q = strs.join('?');
        if (/update lux\.ledger set s = /.test(q)) {
          cnt.upd++; const withZ = /z = \?/.test(q); if (withZ) cnt.updZ++;
          const s = vals[0].__json, z = withZ ? vals[1] : (st.row && st.row.z), eng = withZ ? vals[2] : vals[1], id = withZ ? vals[3] : vals[2], from = withZ ? vals[4] : vals[3];
          if (!st.row || st.row.ver !== from) return Promise.resolve([]);
          const nv = st.row.ver + 1;
          put({ s: structuredClone(s), ver: nv, ua: 'u' + nv, z, z_ver: withZ ? nv : st.row.z_ver });
          return Promise.resolve([{ ver: nv, ua: 'u' + nv }]);
        }
        if (/update lux\.pulse/.test(q)) { if (st.failTx) return Promise.reject(new Error('접속 끊김')); return Promise.resolve([{ sv: 1 }]) }
        if (/select sv from lux\.pulse/.test(q)) return Promise.resolve([{ sv: 1 }]);
        return Promise.reject(new Error('모르는 tx 질의: ' + q.slice(0, 60)));
      };
      try { return await fn(tx) } catch (e) { st.row = snap; throw e }       /* 던지면 통째로 되돌림 */
    };
    /* 다른 SQL 함수(관리자 올리기 등)가 s 만 쓰는 흉내 */
    const otherWrite = (s) => { const nv = st.row.ver + 1; put({ s: structuredClone(s), ver: nv, ua: 'o' + nv, z: st.row.z, z_ver: st.row.z_ver }) };
    return { st, cnt, bytes, sql, otherWrite, reset() { for (const k in cnt) cnt[k] = 0; bytes.recv = 0 } };
  }
  const W = (P, D, s, fromVer) => D.writeLedgerTx({ id: 2, s, fromVer, eng: 'e', vis: 'v', dec: [], ex: [], st: [], cmds: [], semi: [], fauto: [] });

  /* 2-1 칸 없음(SQL 전): 지금과 똑같이 */
  { const F = makeFake({ cols: false }); F.st.row = { s: structuredClone(S0), ver: 1, ua: 'u1', z: null, z_ver: null };
    const P = await fresh(), D = P.makeDb(F.sql);
    const r = await D.readLedger(2);
    T(F.cnt.has === 1 && F.cnt.zread === 0 && F.cnt.full === 1 && same(r.s, S0), 'SQL 전: 칸 없음 → 예전 통째 읽기');
    const S1 = structuredClone(S0); S1.ex.cfg.feeBp = 11;
    const w = await W(P, D, S1, 1);
    T(w && w.ver === 2 && F.cnt.updZ === 0 && F.st.row.z == null, 'SQL 전: 쓸 때 z 를 넣지 않는다');
    T(F.cnt.has === 1, '칸 여부는 일꾼마다 한 번만 묻는다') }

  /* 2-2 칸 있음: 러너가 쓰면 z 가 차고, 새 일꾼은 z 로 읽는다 */
  const F2 = makeFake(); F2.st.row = { s: structuredClone(S0), ver: 1, ua: 'u1', z: null, z_ver: null };
  { const P = await fresh(), D = P.makeDb(F2.sql);
    const r1 = await D.readLedger(2);
    T(F2.cnt.zread === 1 && F2.cnt.full === 0 && same(r1.s, S0) && P.ZC.noz === 1, 'z 가 아직 없음 → 같은 질의에서 s 를 받는다(질의 한 번)');
    const S1 = structuredClone(r1.s); S1.ex.led.push({ id: 9999, at: 'x', day: 'd', acct: 'spot', who: 1, asset: 'tUSDT', amt: 1, kind: 'fee' });
    const w = await W(P, D, S1, 1);
    T(w && w.ver === 2 && F2.cnt.updZ === 1 && F2.st.row.z_ver === 2, '러너 쓰기: s·z·z_ver 를 한 update 로');
    T(await Z.zUnpack(F2.st.row.z) === P.jsonbText(S1), 'z 는 쓴 장부와 같은 글(jsonb 순서)') }
  { F2.reset(); const P = await fresh(), D = P.makeDb(F2.sql);     /* 새 일꾼 */
    const want = F2.st.row.s;
    const r = await D.readLedger(2);
    T(F2.cnt.zread === 1 && F2.cnt.full === 0 && P.ZC.hit === 1, '새 일꾼: z 로 읽는다(통째 질의 없음)');
    T(same(r.s, want) && r.ver === 2, '새 일꾼: 같은 장부·같은 판');
    T(JSON.stringify(r.s) === P.jsonbText(want), '키 순서도 통째 읽기와 같은 jsonb 순서');
    const full = Buffer.byteLength(JSON.stringify(want));
    console.log(`받은 양: z ${F2.bytes.recv}B / 통째 ${full}B`);
    T(F2.bytes.recv * 3 < full, '받은 양이 통째의 1/3 아래');
    F2.reset(); const r2 = await D.readLedger(2);
    T(F2.cnt.zread === 0 && F2.cnt.full === 0 && same(r2.s, want), '같은 일꾼 다음 판: 기억을 쓴다(아무것도 안 받음)') }

  /* 2-3 불일치: 다른 함수가 s 만 씀 → 트리거가 z 를 비움 → 새 일꾼은 s 로 */
  { const S3 = structuredClone(F2.st.row.s); S3.ex.cfg.feeBp = 33; F2.otherWrite(S3);
    T(F2.st.row.z == null && F2.st.row.z_ver == null, '다른 함수가 s 만 쓰면 z 가 비워진다(트리거)');
    F2.reset(); const P = await fresh(), D = P.makeDb(F2.sql);
    const r = await D.readLedger(2);
    T(F2.cnt.zread === 1 && F2.cnt.full === 0 && same(r.s, S3) && P.ZC.noz === 1, '그 뒤 새 일꾼은 s 로 읽는다(낡은 z 를 쓰지 않음)') }
  /* z_ver ≠ ver 인데 z 가 남은 경우(트리거가 없다고 쳐도) → 쓰지 않는다 */
  { const F = makeFake(); const SA = structuredClone(S0), SB = structuredClone(S0); SB.ex.cfg.feeBp = 77;
    F.st.row = { s: SB, ver: 5, ua: 'u5', z: await Z.zPack(JSON.stringify(SA)), z_ver: 4 };
    const P = await fresh(), D = P.makeDb(F.sql); const r = await D.readLedger(2);
    T(same(r.s, SB) && P.ZC.hit === 0, 'z_ver ≠ ver 면 z 를 믿지 않고 s 를 쓴다') }

  /* 2-4 z 깨짐 → 통째 질의로 다시 */
  for (const [name, mk] of [['base64', z => z.slice(0, -4) + '@@@@'], ['gzip', z => { const b = Buffer.from(z, 'base64'); b[b.length >> 1] ^= 0xff; return b.toString('base64') }],
                            ['JSON', async () => Z.zPack('{"v":1,')], ['지문', async () => Z.zPack(JSON.stringify(Object.assign({}, S0, { extra: 1 })))]]) {
    const F = makeFake(); F.st.row = { s: structuredClone(S0), ver: 3, ua: 'u3', z: await mk(await Z.zPack(JSON.stringify(S0))), z_ver: 3 };
    const P = await fresh(), D = P.makeDb(F.sql); const r = await D.readLedger(2);
    T(F.cnt.zread === 1 && F.cnt.full === 1 && same(r.s, S0) && P.ZC.bad === 1, `z 깨짐(${name}) → 통째로 다시 읽어 같은 장부`);
  }

  /* 2-5 읽기 질의 실패: 통째로, 세 번이면 끔 */
  { const F = makeFake({ zErr: true }); F.st.row = { s: structuredClone(S0), ver: 1, ua: 'u1', z: null, z_ver: null };
    const P = await fresh(), D = P.makeDb(F.sql);
    const r = await D.readLedger(2);
    T(F.cnt.full === 1 && same(r.s, S0) && P.ZC.on === true, 'z 읽기 질의 실패 → 통째로(한 번은 끄지 않음)');
    for (let i = 0; i < 2; i++) { F.st.row.ver++; F.st.row.ua = 'x' + F.st.row.ver; P.ZC.has = true; await (P.makeDb(F.sql)).readLedger(2) }
    T(P.ZC.on === false, '세 번 실패하면 이 일꾼에서는 z 를 끈다');
    F.reset(); F.st.row.ver++; F.st.row.ua = 'y'; F.st.zErr = false;
    await P.makeDb(F.sql).readLedger(2);
    T(F.cnt.full === 1 && F.cnt.zread === 0, '꺼진 뒤에는 z 질의 없이 통째로') }
  /* 칸 여부 질의 실패 → 없다고 본다 */
  { const F = makeFake({ hasErr: true }); F.st.row = { s: structuredClone(S0), ver: 1, ua: 'u1', z: null, z_ver: null };
    const P = await fresh(), D = P.makeDb(F.sql); const r = await D.readLedger(2);
    T(F.cnt.full === 1 && F.cnt.zread === 0 && same(r.s, S0) && P.ZC.has === false, '칸 여부를 못 물으면 없다고 보고 지금처럼') }

  /* 2-6 쓰기 실패 */
  { const F = makeFake(); F.st.row = { s: structuredClone(S0), ver: 1, ua: 'u1', z: null, z_ver: null };
    const P = await fresh(), D = P.makeDb(F.sql); await D.readLedger(2);
    const S1 = structuredClone(S0); S1.ex.cfg.feeBp = 5;
    F.st.failTx = true; let threw = false; try { await W(P, D, S1, 1) } catch (e) { threw = true }
    T(threw && F.st.row.ver === 1 && F.st.row.z == null && same(F.st.row.s, S0), '쓰기 중 던짐 → 장부·z 모두 그대로(되돌림)');
    F.st.failTx = false; F.reset(); const r = await D.readLedger(2);
    T(F.cnt.head === 1 && same(r.s, S0) && (F.cnt.zread + F.cnt.full) === 1, '던진 뒤에는 기억을 버리고 DB 에서 다시 읽는다');
    const w2 = await W(P, D, S1, 0);
    T(w2 === null && F.st.row.ver === 1, 'ver 어긋남 → null, 아무것도 안 씀');
    F.reset(); await D.readLedger(2);
    T((F.cnt.zread + F.cnt.full) === 1, 'ver 어긋남 뒤에도 기억을 버리고 다시 읽는다') }
  /* 압축 실패 → z 없이 쓰고, 트리거가 옛 z 를 비움 */
  { const F = makeFake(); F.st.row = { s: structuredClone(S0), ver: 1, ua: 'u1', z: await Z.zPack(JSON.stringify(S0)), z_ver: 1 };
    const P = await fresh(), D = P.makeDb(F.sql); await D.readLedger(2);
    const CS = globalThis.CompressionStream; globalThis.CompressionStream = function () { throw new Error('압축 못 함') };
    const S1 = structuredClone(S0); S1.ex.cfg.feeBp = 6;
    let w; try { w = await W(P, D, S1, 1) } finally { globalThis.CompressionStream = CS }
    T(w && w.ver === 2 && F.cnt.updZ === 0 && P.ZC.packErr === 1, '압축 실패 → z 없이 장부만 쓴다');
    T(F.st.row.z == null && same(F.st.row.s, S1), '옛 z 는 트리거가 비운다(낡은 z 가 남지 않음)') }

  /* 2-7 끔 환경값 / 바뀐 칸 읽기와 함께 */
  T(/LUX_ZCOL/.test(src) && /'off'/.test(src), '환경값 LUX_ZCOL=off 로 끈다(재배포 없이)');
  { const F = makeFake(); F.st.row = { s: structuredClone(S0), ver: 1, ua: 'u1', z: null, z_ver: null };
    const P = await fresh(); P.ZC.on = false; const D = P.makeDb(F.sql);
    await D.readLedger(2); const S1 = structuredClone(S0); S1.ex.cfg.feeBp = 8; await W(P, D, S1, 1);
    T(F.cnt.has === 0 && F.cnt.zread === 0 && F.cnt.updZ === 0 && F.cnt.full === 1, '끄면 칸 여부도 묻지 않고 예전 그대로') }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${n - bad}/${n} 통과`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('실패:', e && e.stack || e); process.exit(1) });
