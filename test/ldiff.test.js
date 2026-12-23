/* node test/ldiff.test.js — 러너 "바뀐 칸만 읽기"(server/functions/lux-runner/ldiff.ts + db_pg.ts readLedger) 시험. 2026-12-23
   전: 기억이 낡으면 통째(약 92KB)를 읽던 것 → 후: 바뀐 칸만 받고, 만든 장부가 통째로 읽은 것과 **같은 값**인지 본다.
   중(넘어가는 동안): 질의 실패·맞춰 보기 틀림·끔 환경값이면 **예전처럼 통째로** 읽는지 본다.
   진짜 DB 는 쓰지 않는다. db_pg.ts 는 Deno 주소 import 한 줄만 가짜로 바꿔 임시 파일로 불러온다(원본은 그대로). */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..'), FN = path.join(ROOT, 'server/functions/lux-runner');
const Lux = require('../lux_engine.js');
let bad = 0, n = 0;
const T = (c, m) => { n++; if (!c) { bad++; console.log('실패:', m) } };

/* ---- jsonb 처럼 비교(키 순서 무시) ---- */
const canon = v => Array.isArray(v) ? v.map(canon) : (v && typeof v === 'object') ? Object.keys(v).sort().reduce((o, k) => (v[k] !== undefined && (o[k] = canon(v[k])), o), {}) : v;
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
/* ---- DIFF_SQL 과 같은 뜻을 JS 로(가짜 DB 가 쓴다) ---- */
function refDiff(cur, old, ver, ua) {
  const exobj = isObj(cur.ex) && isObj(old.ex);
  const top = {}; for (const k of Object.keys(cur)) if (!(exobj && k === 'ex') && !(k in old && same(cur[k], old[k]))) top[k] = cur[k];
  const top_del = Object.keys(old).filter(k => !(k in cur));
  let ex = null, ex_del = null, ex_add = null;
  if (exobj) { ex = {}; ex_add = {};
    for (const k of Object.keys(cur.ex)) { const v = cur.ex[k], w = old.ex[k];
      if (k in old.ex && same(v, w)) continue;
      const tail = Array.isArray(v) && Array.isArray(w) && w.length > 0 && v.length > w.length && same(v.slice(0, w.length), w);
      if (tail) ex_add[k] = { n: v.length, add: v.slice(w.length) }; else ex[k] = v }
    ex_del = Object.keys(old.ex).filter(k => !(k in cur.ex)) }
  return { ver, ua, eng: 'e', exobj, top, top_del, ex, ex_del, ex_add, nk: Object.keys(cur).length, nkex: exobj ? Object.keys(cur.ex).length : null,
    nled: isObj(cur.ex) && Array.isArray(cur.ex.led) ? cur.ex.led.length : null };
}

(async () => {
  /* ---- ldiff.ts 순수 함수 ---- */
  const L = await import(pathToFileURL(path.join(FN, 'ldiff.ts')).href);

  /* 진짜 엔진으로 장부 두 판 만들기: 시드 → 변환·이동(led·conv 바뀜) */
  const S0 = Lux.seed(); const id = S0.members[0].id;
  const S1 = structuredClone(S0); S1.ex.cfg.futOn = true;
  const t0 = Date.now(), q = Lux.quote(S1, id, 'LUX', 'tUSDT', 1000, { now: t0, btc: 90000 * 1e6 });
  Lux.convert(S1, id, q, t0 + 1000);
  Lux.xfer(S1, id, 's2f', 1000000);
  T(!same(S0, S1), '시험 장부 두 판이 서로 다르다');

  const d1 = refDiff(S1, S0, 7, 'u7');
  const r1 = L.applyDiff(structuredClone(S0), d1);
  T(r1 && same(r1, S1), '기억(S0) + 바뀐 칸 = 새 장부(S1)');
  T(L.diffSize(d1) < JSON.stringify(S1).length, `받는 양이 통째보다 작다 (${L.diffSize(d1)} < ${JSON.stringify(S1).length})`);
  T(!('members' in d1.top) && !('led' in d1.top), '안 바뀐 칸(members)은 받지 않고 ex.led 는 2단으로만');
  T(d1.ex_add && 'led' in d1.ex_add && !('led' in d1.ex) && !('bots' in d1.ex), 'ex.led 는 뒤에 붙은 줄만(ex_add), 안 바뀐 bots 는 받지 않는다');
  T(d1.ex_add.led.add.length === S1.ex.led.length - S0.ex.led.length, `붙은 led 줄 수만큼만 받는다(${d1.ex_add.led.add.length}줄)`);
  /* 앞 줄이 바뀐 배열은 통째로(ex), 줄이 줄어든 배열도 통째로 */
  { const A2 = structuredClone(S1), B2 = structuredClone(S1); B2.ex.led[0] = Object.assign({}, B2.ex.led[0], { amt: 12345 }); B2.ex.led.push({ id: 99999, amt: 1 });
    const dd2 = refDiff(B2, A2, 11, 'u11'); T('led' in dd2.ex && !('led' in dd2.ex_add), '앞 줄이 바뀌면 led 를 통째로 받는다');
    T(same(L.applyDiff(structuredClone(A2), dd2), B2), '그래도 같다');
    const B3 = structuredClone(S1); B3.ex.led.pop(); const dd3 = refDiff(B3, S1, 12, 'u12');
    T('led' in dd3.ex && same(L.applyDiff(structuredClone(S1), dd3), B3), '줄이 줄면 통째로 받고 같다') }
  /* ex_add 맞춰 보기 */
  T(L.applyDiff(structuredClone(S0), Object.assign({}, d1, { ex_add: { led: { n: d1.ex_add.led.n + 1, add: d1.ex_add.led.add } } })) === null, '붙인 뒤 길이가 n 과 다르면 null');
  T(L.applyDiff(structuredClone(S0), Object.assign({}, d1, { ex_add: { nope: { n: 1, add: [1] } } })) === null, '기억에 없는 배열에 붙이라면 null');

  /* 키가 생기고 없어지는 경우(1단·2단) */
  const A = structuredClone(S1), B = structuredClone(S1);
  delete B.audit; B.zz = { a: 1 }; delete B.ex.bt; B.ex.newk = [1, 2]; B.ex.cfg.botOn = !A.ex.cfg.botOn;
  const r2 = L.applyDiff(structuredClone(A), refDiff(B, A, 8, 'u8'));
  T(r2 && same(r2, B), '키 생김·없어짐(맨 위·ex 안)도 맞게 만든다');

  /* ex 가 객체가 아니게 된 경우 → exobj 거짓, ex 는 맨 위 칸으로 통째 */
  const C = structuredClone(S1); C.ex = null;
  const dC = refDiff(C, S1, 9, 'u9');
  T(dC.exobj === false && 'ex' in dC.top, 'ex 가 객체가 아니면 1단 비교로 ex 를 통째로 받는다');
  T(same(L.applyDiff(structuredClone(S1), dC), C), '그래도 만든 장부가 같다');
  const r3 = L.applyDiff(structuredClone(C), refDiff(S1, C, 10, 'u10'));
  T(r3 && same(r3, S1), '반대로(ex 가 다시 객체) 도 같다');

  /* 맞춰 보기가 틀리면 null → 통째 읽기 */
  T(L.applyDiff(structuredClone(S0), Object.assign({}, d1, { nk: d1.nk + 1 })) === null, '맨 위 키 개수가 다르면 null');
  T(L.applyDiff(structuredClone(S0), Object.assign({}, d1, { nkex: d1.nkex - 1 })) === null, 'ex 키 개수가 다르면 null');
  T(L.applyDiff(structuredClone(S0), Object.assign({}, d1, { nled: d1.nled + 1 })) === null, 'led 줄 수가 다르면 null');
  T(L.applyDiff(null, d1) === null && L.applyDiff(structuredClone(S0), null) === null, '이상한 입력이면 null');
  T(L.applyDiff(structuredClone(S0), Object.assign({}, d1, { ex: null })) === null, 'exobj 인데 ex 가 없으면 null');

  /* 질의 글: $1·$2 만 쓰고 세미콜론·쓰기가 없다(SELECT 하나) */
  T(/\$1/.test(L.DIFF_SQL) && /\$2::jsonb/.test(L.DIFF_SQL) && !/;/.test(L.DIFF_SQL), 'DIFF_SQL 은 $1·$2 를 쓰는 질의 하나');
  T(!/\b(insert|update|delete|drop|alter|create)\b/i.test(L.DIFF_SQL), 'DIFF_SQL 은 읽기만(쓰기 낱말 없음)');

  /* ---- db_pg.ts readLedger 를 가짜 sql 로 (전·중·후) ---- */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lux_ldiff_'));
  let src = fs.readFileSync(path.join(FN, 'db_pg.ts'), 'utf8');
  T(/from 'https:\/\/deno\.land\/x\/postgresjs@v3\.4\.5\/mod\.js'/.test(src), 'db_pg.ts 의 postgres import 줄을 찾았다');
  src = src.replace(/import postgres from '[^']+';/, 'const postgres: any = null;');
  fs.writeFileSync(path.join(tmp, 'db_pg.ts'), src);
  for (const f of ['ldiff.ts', 'zcol.ts']) fs.copyFileSync(path.join(FN, f), path.join(tmp, f));
  fs.writeFileSync(path.join(tmp, 'runner.ts'), 'export type Db = any; export type LedgerRow = any; export type Head = any; export type TxIn = any; export type CmdRow = any; export type CmdDone = any;\n');
  const P = await import(pathToFileURL(path.join(tmp, 'db_pg.ts')).href);

  /* 가짜 DB: 장부 한 줄. 질의 종류별로 센다 */
  const db = { s: structuredClone(S0), ver: 1, ua: 'a1' }, cnt = { head: 0, full: 0, diff: 0 }, bytes = { full: 0, diff: 0 };
  let diffMode = 'ok';                       /* ok | throw | lie */
  const sql = (strs) => {
    const q = strs.join('?');
    if (/select ver, updated_at::text as ua from lux\.ledger/.test(q)) { cnt.head++; return Promise.resolve([{ ver: db.ver, ua: db.ua }]) }
    if (/select s, ver, eng, updated_at::text as ua from lux\.ledger/.test(q)) { cnt.full++; bytes.full += JSON.stringify(db.s).length; return Promise.resolve([{ s: structuredClone(db.s), ver: db.ver, eng: 'e', ua: db.ua }]) }
    return Promise.reject(new Error('가짜 sql 이 모르는 질의: ' + q.slice(0, 80)));
  };
  sql.unsafe = (text, params) => {
    if (/information_schema\.columns/.test(text)) return Promise.resolve([{ n: 0 }]);   /* 압축 글 칸 없음(SQL 전) */
    cnt.diff++;
    if (text !== L.DIFF_SQL) return Promise.reject(new Error('다른 질의'));
    if (diffMode === 'throw') return Promise.reject(new Error('가짜 실패'));
    const d = refDiff(db.s, JSON.parse(params[1]), db.ver, db.ua);
    if (diffMode === 'lie') d.nk = d.nk + 5;
    bytes.diff += L.diffSize(d);
    return Promise.resolve([JSON.parse(JSON.stringify(d))]);
  };
  const D = P.makeDb(sql);
  const reset = () => { cnt.head = cnt.full = cnt.diff = 0 };

  /* 전(새 일꾼): 기억이 없으면 통째 */
  let r = await D.readLedger(2);
  T(cnt.full === 1 && cnt.diff === 0 && same(r.s, S0) && r.ver === 1, '새 일꾼: 통째로 한 번 읽는다(기억 없음)');
  /* 같은 판이면 아무것도 안 읽는다 */
  reset(); r = await D.readLedger(2);
  T(cnt.full === 0 && cnt.diff === 0 && cnt.head === 1 && same(r.s, S0), '같은 판: 머리만 보고 기억을 쓴다');

  /* 후: 남(다른 일꾼)이 장부를 바꿈 → 바뀐 칸만 */
  db.s = structuredClone(S1); db.ver = 2; db.ua = 'a2';
  reset(); r = await D.readLedger(2);
  T(cnt.full === 0 && cnt.diff === 1, '기억이 낡음: 통째가 아니라 바뀐 칸만 받는다');
  T(same(r.s, S1) && r.ver === 2, '만든 장부 = 통째로 읽은 장부(S1), ver 2');
  T(JSON.stringify(r.s) === P.jsonbText(S1), '키 순서도 jsonb 순서(통째 읽기와 같은 모양)');
  reset(); r = await D.readLedger(2);
  T(cnt.full === 0 && cnt.diff === 0 && same(r.s, S1), '바뀐 칸으로 만든 기억을 다음 판에 그대로 쓴다');
  /* 돌려준 장부를 고쳐도 기억은 안 바뀐다(늘 새 사본) */
  r.s.members = []; reset(); r = await D.readLedger(2);
  T(same(r.s, S1), '돌려준 사본을 고쳐도 기억은 그대로');

  /* 우리가 쓴 뒤에는 그 글을 기억(쓰기 경로는 원래대로). writeLedgerTx 는 가짜 sql.begin 이 필요해서 여기서는 기억만 확인 */
  /* 중 ①: 바뀐 칸 질의가 실패 → 통째 */
  db.s = structuredClone(S1); db.s.ex.cfg.feeBp = (db.s.ex.cfg.feeBp || 0) + 1; db.ver = 3; db.ua = 'a3';
  diffMode = 'throw'; reset(); r = await D.readLedger(2);
  T(cnt.diff === 1 && cnt.full === 1 && same(r.s, db.s), '질의 실패면 예전처럼 통째로 읽는다');
  T(P.DIFF.on === true && P.DIFF.err === 1, '한 번 실패로는 끄지 않는다');
  /* 중 ②: 맞춰 보기가 틀림 → 통째 */
  db.s.ex.cfg.feeBp++; db.ver = 4; db.ua = 'a4'; diffMode = 'lie'; reset(); r = await D.readLedger(2);
  T(cnt.diff === 1 && cnt.full === 1 && same(r.s, db.s), '키 개수가 안 맞으면 통째로 읽는다');
  T(P.DIFF.miss === 1, '어긋남을 센다');
  /* 중 ③: 세 번 실패 → 이 일꾼에서는 끔 */
  diffMode = 'throw';
  for (let i = 0; i < 2; i++) { db.s.ex.cfg.feeBp++; db.ver++; db.ua = 'b' + db.ver; await D.readLedger(2) }
  T(P.DIFF.on === false, '세 번 실패하면 이 일꾼에서는 바뀐 칸 읽기를 끈다');
  diffMode = 'ok'; db.s.ex.cfg.feeBp++; db.ver++; db.ua = 'c' + db.ver; reset(); r = await D.readLedger(2);
  T(cnt.diff === 0 && cnt.full === 1 && same(r.s, db.s), '꺼진 뒤에는 질의 없이 통째로');
  /* 장부가 지워짐 → null, 기억도 지움 */
  P.DIFF.on = true; const keep = db.ver; db.ver = null;
  const sql0 = sql; db.s = null;
  const Dn = P.makeDb((strs) => /select ver, updated_at/.test(strs.join('?')) ? Promise.resolve([]) : sql0(strs));
  T(await Dn.readLedger(2) === null, '장부가 없으면 null');
  db.s = structuredClone(S1); db.ver = keep + 1; db.ua = 'd'; reset(); r = await D.readLedger(2);
  T(cnt.full === 1 && cnt.diff === 0 && same(r.s, S1), '지워진 뒤 다시 생긴 장부는 기억 없이 통째로');

  /* 끔 환경값: Deno 가 없으면 켜짐이 기본 */
  T(/LUX_LDIFF/.test(src) && /'off'/.test(src), "환경값 LUX_LDIFF=off 로 끌 수 있다(재배포 없이 되돌리기)");

  /* 줄어드는 양: 진짜 크기의 장부로 어림 (봇·포지션만 바뀌는 한 판) */
  const big = structuredClone(S1);
  for (let i = 0; i < 200; i++) big.ex.led.push({ id: 1000 + i, at: '2026-12-23T00:00:00Z', day: '2026-12-23', acct: 'spot', who: id, asset: 'tUSDT', amt: 1, kind: 'fee' });
  big.ex.bots = [{ id: 1, who: id, st: 'on', lastTick: 1 }]; big.ex.pos = [{ id: 1, st: 'open', tickAt: 1 }];
  const big2 = structuredClone(big); big2.ex.bots[0].lastTick = 2; big2.ex.pos[0].tickAt = 2;
  const dd = refDiff(big2, big, 1, 'x');
  console.log(`어림: 통째 ${JSON.stringify(big2).length}자 → 바뀐 칸 ${L.diffSize(dd)}자`);
  T(L.diffSize(dd) * 5 < JSON.stringify(big2).length, '봇·포지션만 바뀐 판은 통째의 1/5 아래');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${n - bad}/${n} 통과`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('실패:', e && e.stack || e); process.exit(1) });
