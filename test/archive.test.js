/* node test/archive.test.js — 서버 용량 관리(현황 34) 보관 차례 시험. 가짜 DB·저장소만 쓴다(바깥 주소 없음).
   보는 것: 지울 날만 고름(최근은 남김) · 넣고 다시 읽어 같을 때만 지움 · 그 열쇠만 지움 · 확인 실패면 안 지움 ·
            끊겼다 다시 해도 줄이 없어지지 않음 · 지우면 안 되는 표 거절 · PC 받기(목록·주소·확인) · 확인 틀리면 저장소에서 안 지움 */
'use strict';
const path = require('path'), { pathToFileURL } = require('url'), zlib = require('zlib'), crypto = require('crypto');
let bad = 0, n = 0;const T = (c, m) => { n++; if (!c) { bad++; console.log('실패:', m) } };
const DAY = 86400, NOW = Date.parse('2026-12-22T15:00:00Z');

function fakes(opt = {}) {
  /* 표: klines(spot|15m, spot|4h), run_log, decision */
  const tb = { klines: [], run_log: [], decision: [], sig_log: [], exit_log: [], ledger_snap: [] };
  const d0 = Math.floor(NOW / 1000 / DAY) * DAY;
  for (let i = 0; i < 40 * 96; i++) tb.klines.push({ cat: 'spot', tf: '15m', t: d0 - 40 * DAY + i * 900, o: 1, h: 2, l: 0.5, c: 1.5, v: 3, to: null });
  for (let i = 0; i < 100; i++) tb.klines.push({ cat: 'spot', tf: '4h', t: d0 - 100 * DAY + i * 14400 * 6, o: 1, h: 1, l: 1, c: 1, v: 1, to: null });
  for (let i = 0; i < 10 * 24; i++) tb.run_log.push({ id: i + 1, at: new Date((d0 - 10 * DAY + i * 3600) * 1000).toISOString(), ms: 100 });
  for (let i = 0; i < 30; i++) tb.decision.push({ id: String(i + 1), at: String((d0 - 30 * DAY + i * DAY + 60) * 1000), act: 'skip', why: '혼조 "따옴표" \n줄바꿈' });
  const sec = (s, r) => s.unit === 's' ? Number(r[s.day]) : s.unit === 'ms' ? Math.floor(Number(r[s.day]) / 1000) : Math.floor(Date.parse(r[s.day]) / 1000);
  const gOf = (s, r) => s.grp ? s.grp.map(k => r[k]).join('|') : '';
  const files = new Map(), man = new Map(), calls = { put: 0, del: 0, sdel: 0 };
  const db = {
    async groups(s) { return [...new Set(tb[s.t].map(r => gOf(s, r)))] },
    async candidates(s, g, before, lim) { return [...new Set(tb[s.t].filter(r => gOf(s, r) === g && sec(s, r) < before).map(r => Math.floor(sec(s, r) / DAY) * DAY))].sort((a, b) => a - b).filter(x => x + DAY <= before).slice(0, lim) },
    async rows(s, g, day) { return tb[s.t].filter(r => gOf(s, r) === g && sec(s, r) >= day && sec(s, r) < day + DAY).map(r => ({ ...r })) },
    async del(s, g, day, keys) { calls.del++; if (opt.delFail) throw new Error('지우기 실패');
      const K = new Set(keys.map(k => k.map(String).join('|'))), b = tb[s.t].length;
      tb[s.t] = tb[s.t].filter(r => !(gOf(s, r) === g && sec(s, r) >= day && sec(s, r) < day + DAY && K.has(s.key.map(k => String(r[k])).join('|'))));
      return b - tb[s.t].length },
    async fileAdd(f) { man.set(f.path, { ...f, pulled: null }) },
    async pending(lim) { return [...man.values()].filter(f => !f.pulled).slice(0, lim).map(({ pulled, ...f }) => f) },
    async file(p) { const f = man.get(p); return f && !f.pulled ? (({ pulled, ...x }) => x)(f) : null },
    async markPulled(p) { man.get(p).pulled = NOW },
  };
  const store = {
    async put(p, b) { calls.put++; if (files.has(p)) return 'exists'; files.set(p, opt.corrupt && calls.put === 1 ? zlib.gzipSync('{"bad":1}\n') : Buffer.from(b)); return 'ok' },
    async get(p) { return files.has(p) ? new Uint8Array(files.get(p)) : null },
    async sign(p, s) { return 'https://signed.example/' + p + '?e=' + s },
    async del(p) { calls.sdel++; files.delete(p) },
  };
  const deps = { db, store, now: () => NOW, gzip: async b => new Uint8Array(zlib.gzipSync(b)), gunzip: async b => new Uint8Array(zlib.gunzipSync(b)),
    sha256: async b => crypto.createHash('sha256').update(b).digest('hex') };
  return { tb, files, man, calls, deps, d0 };
}

(async () => {
  const A = await import(pathToFileURL(path.join(__dirname, '..', 'server', 'functions', 'lux-archive', 'archive.ts')).href);

  // 1. 남기는 기간
  const nowS = NOW / 1000, kl = A.PLAN.find(s => s.t === 'klines');
  T(nowS - A.cutoff(kl, 'spot|15m', nowS) >= 7 * DAY, '15m 봉은 7일 이상 남김');
  T(nowS - A.cutoff(kl, 'spot|4h', nowS) >= 500 * 14400, '4h 봉은 500봉(약 83일) 이상 남김');
  T(A.NEVER.includes('ledger') && A.NEVER.includes('fauto') && A.NEVER.includes('srv_mode'), '안 지우는 표 목록');
  T(!A.PLAN.some(s => A.NEVER.includes(s.t)), '보관 계획에 안 지우는 표가 없음');

  // 2. 한 번 돌리기: 지난 날만 보관·삭제, 최근은 그대로, 줄 하나도 안 사라짐
  let F = fakes();const before = { k: F.tb.klines.length, r: F.tb.run_log.length, d: F.tb.decision.length };
  let r = await A.runArchive(F.deps, 40000, 500);
  T(r.ok, '오류 없음 ' + JSON.stringify(r.errs));
  const inFiles = t => { let c = 0; for (const [p, b] of F.files) if (p.startsWith(t + '/')) c += zlib.gunzipSync(b).toString().split('\n').filter(Boolean).length; return c };
  T(F.tb.klines.length + inFiles('klines') === before.k, `봉 하나도 안 사라짐 db ${F.tb.klines.length} + 파일 ${inFiles('klines')} = ${before.k}`);
  T(F.tb.run_log.length + inFiles('run_log') === before.r, 'run_log 안 사라짐');
  T(F.tb.decision.length + inFiles('decision') === before.d, 'decision 안 사라짐');
  T(F.tb.klines.filter(x => x.tf === '15m').every(x => x.t >= A.cutoff(kl, 'spot|15m', nowS)) && F.tb.klines.some(x => x.tf === '15m' && x.t >= nowS - 6 * DAY), '최근 15m 봉은 DB 에 남음');
  T(F.tb.klines.filter(x => x.tf === '4h').length === 100 - 0 || F.tb.klines.filter(x => x.tf === '4h').every(x => x.t >= A.cutoff(kl, 'spot|4h', nowS)), '4h 봉은 500봉 창 안은 남음');
  T(F.tb.run_log.every(x => Date.parse(x.at) / 1000 >= A.cutoff(A.PLAN.find(s => s.t === 'run_log'), '', nowS)), 'run_log 최근 3일 남음');
  T([...F.files.keys()].some(p => /^klines\/spot_15m\/\d{4}-\d\d-\d\d\.ndjson\.gz$/.test(p)), '파일 이름 klines/spot_15m/날짜.ndjson.gz');
  const dec = [...F.files].find(([p]) => p.startsWith('decision/'));
  T(dec && JSON.parse(zlib.gunzipSync(dec[1]).toString().split('\n')[0]).why.includes('\n줄바꿈'), '줄바꿈·따옴표 든 글도 한 줄로 안전');
  T(F.man.size === F.files.size, '목록 = 파일 수');
  T([...F.man.values()].every(f => f.sha256.length === 64 && f.rows > 0), '목록에 줄 수·sha256');

  // 3. 두 번째 돌리기: 할 일 없음
  r = await A.runArchive(F.deps, 40000, 500);T(r.files === 0 && r.ok, '두 번째는 할 일 없음');

  // 4. 다시 읽어 다르면 안 지움 (저장소가 첫 파일을 망가뜨려 줌) — 그 무리(15m)는 하나도 안 지움, 다른 무리는 따로 진행
  F = fakes({ corrupt: true });const b4 = F.tb.klines.filter(x => x.tf === '15m').length;
  r = await A.runArchive(F.deps, 40000, 1);
  T(!r.ok && F.tb.klines.filter(x => x.tf === '15m').length === b4 && r.errs.some(x => /다릅니다/.test(x)), '다시 읽은 파일이 다르면 그 무리는 안 지움 ' + JSON.stringify(r.errs));

  // 5. 끊김: 파일은 넣었는데 DB 지우기에서 실패 → DB 그대로 → 다음 번에 같은 파일을 확인해 쓰고 지움(.1 같은 새 이름 안 만듦)
  F = fakes({ delFail: true });const tot = Object.values(F.tb).reduce((a, x) => a + x.length, 0);
  r = await A.runArchive(F.deps, 40000, 1);
  T(!r.ok && Object.values(F.tb).reduce((a, x) => a + x.length, 0) === tot, '지우기 실패: DB 그대로');
  const names = [...F.files.keys()];
  { const G = fakes();for (const k in G.tb) G.tb[k] = F.tb[k];F.deps.db = G.deps.db;
    r = await A.runArchive(F.deps, 40000, 500);
    T(r.ok && names.every(p => !F.files.has(p.replace('.ndjson.gz', '.1.ndjson.gz'))) && G.tb.klines.length < tot, '다시 하면 같은 파일 확인 후 지움(새 이름 없음)');
    const all = Object.values(G.tb).reduce((a, x) => a + x.length, 0);let inF = 0;for (const [, b] of F.files) inF += zlib.gunzipSync(b).toString().split('\n').filter(Boolean).length;
    T(all + inF === tot, `끊겼다 다시 해도 줄 안 사라짐 ${all}+${inF}=${tot}`) }

  // 6. 안 지우는 표는 거절
  let e = null;try { await A.archiveOne({ t: 'ledger', key: ['id'], day: 'at', unit: 'ts', keepDays: 1 }, '', 0, fakes().deps) } catch (x) { e = x }
  T(e && /지우면 안 되는/.test(e.message), 'ledger 는 거절');

  // 7. PC 받기: 목록 → 주소 → 확인(맞으면 저장소에서 지움, 틀리면 안 지움)
  F = fakes();await A.runArchive(F.deps, 40000, 3);
  const L = (await A.listPending(F.deps)).files;T(L.length === 3, '대기 3개');
  const u = await A.signUrl(F.deps, L[0].path);T(u.ok && u.url.includes(L[0].path) && u.rows === L[0].rows, '받을 주소');
  T((await A.signUrl(F.deps, 'nope')).err === 'unknown', '모르는 파일');
  let k = await A.ack(F.deps, L[0].path, L[0].rows + 1, L[0].sha256);T(!k.ok && k.err === 'mismatch' && F.files.has(L[0].path), '줄 수 틀리면 저장소에서 안 지움');
  k = await A.ack(F.deps, L[0].path, L[0].rows, 'x'.repeat(64));T(!k.ok && F.files.has(L[0].path), 'sha 틀리면 안 지움');
  k = await A.ack(F.deps, L[0].path, L[0].rows, L[0].sha256);T(k.ok && !F.files.has(L[0].path) && (await A.listPending(F.deps)).files.length === 2, '맞으면 저장소에서 지우고 목록에서 빠짐');
  T((await A.ack(F.deps, L[0].path, L[0].rows, L[0].sha256)).err === 'unknown', '두 번 확인해도 안전');

  // 8. 시간 제한: 예산 0이면 아무것도 안 함
  F = fakes();r = await A.runArchive(Object.assign({}, F.deps, { now: (() => { let t = NOW; return () => (t += 100000) })() }), 1000, 500);
  T(r.files === 0 && F.calls.del === 0, '시간 넘으면 다음 번으로');

  console.log(bad ? `archive: ${bad}/${n} 실패` : `archive: ${n}개 모두 통과`);process.exit(bad ? 1 : 0);
})().catch(e => { console.log('시험 오류', e); process.exit(1) });
