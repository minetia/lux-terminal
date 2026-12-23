// 배포된 실제 사이트 확인(읽기만). 쓰는 법: node test/live_check.js [주소] [사진 폴더]
// 9쪽 × PC·휴대폰: 페이지 오류 0, 서버 판 번호(lux_pulse) 404 뒤 다시 안 부름, 가로 넘침 0, lux_ 밖 저장 키 0,
// 관리자 PIN으로 열리고 서버 카드 잠김, 스위치 꺼짐이면 봇 서버 띠 안 보임, 나가는 주소는 정해진 셋뿐.
// 장부는 이 브라우저 안 시험 장부(Lux.seed)만 쓴다. 서버에는 아무것도 쓰지 않는다(서버 호출은 세기만 한다).
const { chromium, devices } = require('playwright');
const B = process.argv[2] || 'https://minetia.github.io/lux-terminal/';
const OUT = (process.argv[3] || 'shots_live').replace(/\/?$/, '/');
const SELF = new URL(B).host;
const OK_HOSTS = new Set([SELF, 'api.bybit.com', 'bkhnpuymukgsdkbhtnlm.supabase.co']);
const PAGES = ['main', 'bot', 'convert', 'history', 'wallet', 'transfer', 'shadow', 'admin', 'login'];
let fail = 0; const T = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++ };
async function run(ctxOpt, tag) {
  const b = await chromium.launch(), ctx = await b.newContext(ctxOpt);
  const calls = {}, hosts = new Set();
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url()); hosts.add(u.host);
    if (/supabase\.co$/.test(u.host)) { const fn = u.pathname.split('/').pop(); calls[fn] = (calls[fn] || 0) + 1 }
    return r.continue();
  });
  const p = await ctx.newPage(); const perr = [], cerr = [];
  p.on('pageerror', e => perr.push(e.message)); p.on('console', m => { if (m.type() === 'error') cerr.push(m.text()) });
  await p.goto(B + 'login.html'); await p.waitForFunction(() => typeof Lux !== 'undefined');
  await p.evaluate(() => { const S = Lux.seed(), id = S.members[0].id; S.ex.cfg.futOn = true; S.saved = Date.now();
    localStorage.setItem('lux_terminal_v1', JSON.stringify(S)); sessionStorage.setItem('lux_login', JSON.stringify({ id, at: Date.now() })) });
  for (const pg of PAGES) {
    const e0 = perr.length, c0 = cerr.length; for (const k in calls) delete calls[k];
    await p.goto(B + pg + '.html'); await p.waitForTimeout(pg === 'bot' ? 6000 : 3500);
    if (pg === 'admin' && await p.isVisible('#pg')) { await p.fill('#pgp', '7777'); await p.click('#pgf button'); await p.waitForSelector('#ml tr'); await p.waitForTimeout(2500) }
    if (pg === 'bot') { const f = await p.$('#seg button[data-seg="fut"]'); if (f) { await f.click(); await p.waitForTimeout(12000) } }
    const url = p.url().split('/').pop();
    const ov = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const keys = await p.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(k => !k.startsWith('lux_')));
    const pe = perr.slice(e0), ce = cerr.slice(c0).filter(x => !/404/.test(x));
    T(pe.length === 0 && ce.length === 0, `${tag}/${pg}: 페이지 오류 ${pe.length}, 기타 console 오류 ${ce.length} ${[...pe, ...ce].join(' | ').slice(0, 200)} (이동 ${url})`);
    T((calls.lux_pulse || 0) <= 1, `${tag}/${pg}: lux_pulse 호출 ${calls.lux_pulse || 0}번(404면 한 번만) · 서버 호출 ${JSON.stringify(calls)}`);
    T(!ov, `${tag}/${pg}: 가로 넘침 없음`);
    T(keys.length === 0, `${tag}/${pg}: lux_ 밖 저장 키 없음 ${keys}`);
    if (pg === 'admin') { const lk = await p.evaluate(() => { const e = document.getElementById('srv-start'); return e ? e.disabled : null }); T(lk === true, `${tag}/admin: PIN 관리자로 열리고 서버 카드 잠김(srv-start disabled=${lk})`) }
    if (pg === 'main') { const a = await p.$('#adm'); T(!!a, `${tag}/main: 구글 세션 없어도 PIN 관리자에게 [관리자] 링크 보임`) }
    if (pg === 'bot') { const band = await p.evaluate(() => { const e = document.getElementById('sv-band'); return e ? !e.hidden && e.offsetParent !== null : false }); T(!band, `${tag}/bot: 스위치 꺼짐이면 서버 머리 띠 안 보임`) }
    await p.screenshot({ path: OUT + `live_${pg}_${tag}.png` });
  }
  const bad = [...hosts].filter(h => !OK_HOSTS.has(h));
  T(bad.length === 0, `${tag}: 나간 주소 ${[...hosts].join(',')}${bad.length ? ' — 허용 밖: ' + bad.join(',') : ''}`);
  await b.close();
}
(async () => { await run({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, 'pc'); await run({ ...devices['iPhone 13'] }, 'phone');
  console.log(fail ? `실패 ${fail}` : '전체 통과'); process.exit(fail ? 1 : 0) })();
