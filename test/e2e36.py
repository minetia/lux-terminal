# test/e2e36.py — 진짜 장부 이력 표(lux_30 · 러너 v26 LUX_ARC=1): 거래 이력 화면이 이력 표로 옮긴 지난 기록까지 이어 보여 주는지.
# 같은 회원 화면을 세 가지로 띄워 비교한다(supabase 는 route 가짜, 시세 모의, 구글 로그인 가짜).
#   A: 옮기기 전 장부(이력 없음)                 — 기준
#   B: 옮긴 뒤 장부 + lux_hist_get 이력 줄        — A 와 글자까지 같아야 한다(고친 뒤)
#   C: 옮긴 뒤 장부 + lux_hist_get 없음(404)      — 지난 기록이 빠져 A 와 달라야 한다(고치기 전 모습 = 실패 재현)
# 화면: 자산 내역(history.html #hl), 선물 거래 이력(bot.html #f-hist), 현물 봇 거래 이력(bot.html#b<id> #d-hist).
# 실행: python test/e2e36.py   (시험 서버 8797 을 스스로 띄우고 끝에 그것만 끈다. 5005·8005·9005 금지)
import sys, os, json, re, time, subprocess, socket
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get('LUX_PORT', '8797'))
U = 'http://localhost:%d/' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('LUX_SHOTS', 'C:/Users/loves/AppData/Local/Temp/claude/3c515764271446d6/2d58b346-e417-57fc-80c5-e37f1989f94f/scratchpad')
os.makedirs(SHOTS, exist_ok=True)
bad = 0
n = 0


def ck(c, m):
    global bad, n
    n += 1
    if not c:
        bad += 1
    print(('통과: ' if c else '실패: ') + m, flush=True)


def up():
    try:
        s = socket.create_connection(('127.0.0.1', PORT), timeout=0.5)
        s.close()
        return True
    except OSError:
        return False


def ours():
    """열린 포트가 이 저장소(history.html)를 주는 서버인지 — 남이 같은 포트에 다른 폴더를 띄워 두었으면 아니다"""
    import urllib.request
    try:
        with urllib.request.urlopen(U + 'history.html', timeout=2) as r:
            return r.status == 200 and 'id="hl"' in r.read().decode('utf-8', 'replace')
    except Exception:
        return False


srv = None
if up() and not ours():
    # 남의 서버가 이 포트를 잡고 있다: 그 서버는 건드리지 않고 빈 포트를 골라 쓴다
    _s = socket.socket(); _s.bind(('127.0.0.1', 0)); PORT = _s.getsockname()[1]; _s.close()
    U = 'http://localhost:%d/' % PORT
    print('알림: 포트가 다른 서버에 잡혀 있어 %d 번을 씁니다' % PORT, flush=True)
if not up():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        if up():
            break
        time.sleep(0.15)

# ---- 자료: 엔진으로 장부를 만들고 서버 arcPlan(arc.ts)으로 옮긴다. 회원 2 몫만(lux_s_get·lux_hist_get 과 같은 거르기) ----
GEN = r"""
import { createRequire } from 'module'; import { pathToFileURL } from 'url';
const R = createRequire(%(eng)s); const L = R(%(eng)s);
const { arcPlan, balPrint } = await import(pathToFileURL(%(arc)s).href);
const U = 1e6, MID = 2, tk = (now, px, at = now) => ({ now, px, at });
const S = L.seed(); L.setCfg(S, { dayMaxLux: 0 }); L.botSwitch(S, true);
for (const id of [1, 2, 3]) { L.credit(S, id, 2e6, '시험'); const t = Date.now(), q = L.quote(S, id, 'LUX', 'tUSDT', 2e6, { btc: null, now: t }); L.convert(S, id, q, t + 1) }
let t = 4e12;
L.xfer(S, 2, 's2f', 3000 * U); L.xfer(S, 2, 'f2s', 500 * U); L.xfer(S, 2, 's2f', 100 * U);
try { L.setCfg(S, { futOn: true }) } catch { S.ex.cfg.futOn = true }
const op = px => { t += 60000; L.futOpen(S, 2, 1, { margin: 200 * U, lev: 5, tpPct: 0, slPct: 0 }, tk(t, px)) };
const cl = px => { t += 60000; L.futClose(S, 2, '시험', px, tk(t, px)) };
op(90000 * U); cl(91000 * U); op(91000 * U); cl(89000 * U); op(90000 * U); cl(90500 * U); op(90000 * U);
const c = L.botCreate(S, 2, { type: 'grid', name: '지난그리드', budget: 500 * U, low: 80000 * U, high: 100000 * U, cells: 4, perCell: 100 * U, stopPx: 0 }, t);
L.botOn(S, 2, c, t); for (const p of [99000, 93000, 88000, 96000, 99500, 93000, 96000]) { t += 5000; L.botTick(S, tk(t, p * U)) }
t += 5000; L.botClose(S, 2, c, tk(t, 96000 * U));
const g = L.botCreate(S, 2, { type: 'grid', name: '켜진그리드', budget: 500 * U, low: 80000 * U, high: 100000 * U, cells: 4, perCell: 100 * U, stopPx: 0 }, t);
L.botOn(S, 2, g, t); for (const p of [99000, 93000, 96000, 99500, 93000]) { t += 5000; L.botTick(S, tk(t, p * U)) }
for (const e of S.ex.led) e.at = '2026-12-01 00:00';
if (!L.check(S)) throw new Error('시험 장부 check 실패');
const r = arcPlan(L, S, { cut: '2026-12-10 00:00', arc: 1 });
if (!r.ok) throw new Error('arcPlan: ' + r.why);
const rows = [...['led', 'bt', 'pos', 'conv'].flatMap(k => r.out[k].map(i => ({ arc: 1, part: k, item: i }))), { arc: 1, part: 'plan', item: r.plan }];
const cp = x => JSON.parse(JSON.stringify(x));
const filt = (S0, mid) => { const o = cp(S0), bots = (S0.ex.bots || []).filter(b => b.who === mid), bid = bots.map(b => b.id);
  o.pin = { [mid]: true }; o.members = S0.members.filter(m => m.id === mid); o.audit = []; o.lux.tx = S0.lux.tx.filter(x => x.from === mid || x.to === mid);
  o.ex.bots = bots; o.ex.bt = (S0.ex.bt || []).filter(x => bid.includes(x.bot)); o.ex.led = S0.ex.led.filter(e => e.who === mid);
  o.ex.pos = (S0.ex.pos || []).filter(p => p.who === mid); o.ex.conv = (S0.ex.conv || []).filter(x => x.who === mid); return o };
const bid = new Set(S.ex.bots.filter(b => b.who === MID).map(b => b.id));
const mrows = rows.filter(x => x.part === 'plan' || (x.part === 'bt' ? bid.has(x.item.bot) : x.item.who === MID)).map(x => x.part !== 'plan' ? x : { arc: x.arc, part: 'plan', item: {
  arc: x.item.arc, cut: x.item.cut, carry: x.item.carry.filter(e => e.who === MID), folded: x.item.folded.filter(e => e.who === MID),
  botArc: Object.fromEntries(Object.entries(x.item.botArc).filter(([k]) => bid.has(Number(k)))) } });
console.log(JSON.stringify({ FULL: filt(S, MID), ARC: filt(r.S2, MID), rows: mrows, closedBot: c, onBot: g,
  moved: { led: r.out.led.filter(e => e.who === MID).length, pos: r.out.pos.filter(p => p.who === MID).length, bt: r.out.bt.filter(f => bid.has(f.bot)).length },
  bal: balPrint(L, S) === balPrint(L, r.S2), bytes: [JSON.stringify(S).length, JSON.stringify(r.S2).length] }));
""" % {'eng': json.dumps(ROOT.replace('\\', '/') + '/lux_engine.js'), 'arc': json.dumps(ROOT.replace('\\', '/') + '/server/functions/_shared/arc.ts')}
G = json.loads(subprocess.run(['node', '--input-type=module', '-'], input=GEN, capture_output=True, text=True, encoding='utf-8', check=True).stdout)
ck(G['bal'] and G['moved']['pos'] >= 2 and G['moved']['bt'] >= 2 and G['moved']['led'] >= 10,
   '(자료) 옮긴 뒤 잔고 같음 · 회원 2 의 닫힌 포지션 %d · 봇 체결 %d · 장부 줄 %d 이 이력 표로 감 · 장부 %d → %d 바이트' % (G['moved']['pos'], G['moved']['bt'], G['moved']['led'], G['bytes'][0], G['bytes'][1]))

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
AUTH_JS = """const LuxAuth=(()=>({session:()=>({uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}),headers:async()=>({apikey:'k',authorization:'Bearer FAKE'}),
me:async()=>({ok:true,member:{id:2,code:'L002',name:'시험 회원 2'},adm:false,aal:'aal1',needAal2:false}),safeNext:x=>x||'main.html',start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{}}))();"""
ST = {'case': 'A'}
CALLS = []


def now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def handler(route):
    rq = route.request
    u = rq.url
    m = re.match(r'https?://([^/]+)', u)
    host = m.group(1) if m else ''
    if host.startswith('localhost:'):
        if u.split('?')[0].endswith('/lux_auth.js'):
            return route.fulfill(status=200, content_type='application/javascript', body=AUTH_JS)
        return route.continue_()
    if rq.method == 'OPTIONS':
        return route.fulfill(status=200, headers=CORS, body='')
    J = lambda o, s=200: route.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o))
    if host == 'api.bybit.com':
        if 'tickers' in u:
            return J({'retCode': 0, 'result': {'list': [{'symbol': 'BTCUSDT', 'lastPrice': '90000', 'price24hPcnt': '0.01', 'highPrice24h': '91000', 'lowPrice24h': '89000'}]}})
        return J({'retCode': 0, 'result': {'list': []}})
    if not host.endswith('.supabase.co'):
        return route.abort()
    fn = u.split('?')[0].rsplit('/', 1)[-1]
    try:
        body = json.loads(rq.post_data or '{}')
    except ValueError:
        body = {}
    CALLS.append((fn, body))
    cs = ST['case']
    if fn == 'lux_pulse':
        return J({'ok': True, 'c': 1, 's': 1, 'on': True, 'sp': True, 'at': now_iso(), 'q': 1, 'mq': 0, 'now': now_iso()})
    if fn == 'lux_s_get':
        sig = 'sig-' + cs
        if body.get('p_sig') == sig:
            return J({'ok': True, 'same': True, 'sig': sig, 'ver': 3, 'at': now_iso()})
        return J({'ok': True, 'same': False, 'sig': sig, 'ver': 3, 'at': now_iso(), 'member': 2, 'adm': False, 's': G['FULL'] if cs == 'A' else G['ARC']})
    if fn == 'lux_hist_get':
        if cs != 'B':
            return J({'message': 'fake'}, 404)
        full = body.get('p_seq') != 1
        aft = 0 if full else int(body.get('p_after') or 0)
        return J({'ok': True, 'seq': 1, 'full': full, 'rows': [r for r in G['rows'] if r['arc'] > aft]})
    if fn == 'lux_me':
        return J({'ok': True, 'member': {'id': 2, 'code': 'L002', 'name': '시험 회원 2'}, 'adm': False, 'aal': 'aal1'})
    return J({'message': 'fake'}, 404)


MODE = json.dumps(json.dumps({'v': 3, 'on': True, 'sp': True, 'at': None, 'q': 1, 'mq': 0, 'c': 1, 's': 1, 'okAt': 0, 'chk': int(time.time() * 1000)}))


def page(b, case, w, h):
    ST['case'] = case
    cx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, locale='ko-KR')
    cx.add_init_script("localStorage.setItem('lux_srv_mode',%s);localStorage.setItem('lux_fills_tab','hist')" % MODE)
    cx.route('**/*', handler)
    P = cx.new_page()
    P.errs = []
    P.on('pageerror', lambda e: P.errs.append(str(e)[:160]))
    return cx, P


def grab(b, case, w=1280, h=900, shot=None):
    """세 화면의 글을 모은다"""
    out = {}
    cx, P = page(b, case, w, h)
    P.goto(U + 'history.html')
    P.wait_for_function("()=>{const e=document.getElementById('hl');return e&&e.textContent.trim().length>0}", timeout=10000)
    for _ in range(60):
        mb = P.query_selector('#pg-hl button[data-pg=more]')
        if not mb or not mb.is_visible():
            break
        mb.click()
        P.wait_for_timeout(150)
    out['hl'] = P.inner_text('#hl')
    out['S'] = P.evaluate("JSON.stringify({led:app.S.ex.led,pos:app.S.ex.pos,bt:app.S.ex.bt,conv:app.S.ex.conv,bots:app.S.ex.bots})")
    if shot:
        P.screenshot(path=os.path.join(SHOTS, 'arcview_%s_history.png' % shot), full_page=True)
    P.goto(U + 'bot.html')
    P.wait_for_selector('#f-hist', timeout=10000)
    out['fh'] = P.inner_text('#fhist-title') + '\n' + P.inner_text('#f-hist')
    if shot:
        P.locator('#fillbox').screenshot(path=os.path.join(SHOTS, 'arcview_%s_fut.png' % shot))
    for k, bot in (('dh_closed', G['closedBot']), ('dh_on', G['onBot'])):
        P.goto(U + 'bot.html#b%d' % bot)
        P.reload()
        P.wait_for_selector('#d-hist', timeout=10000)
        out[k] = P.inner_text('#hist-title') + '\n' + P.inner_text('#d-hist')
        if shot and k == 'dh_closed':
            P.locator('#fillbox').screenshot(path=os.path.join(SHOTS, 'arcview_%s_bot.png' % shot))
    out['errs'] = P.errs
    out['calls'] = [f for f, _ in CALLS]
    cx.close()
    return out


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    del CALLS[:]
    A = grab(b, 'A', shot='A')
    del CALLS[:]
    B = grab(b, 'B', shot='B')
    del CALLS[:]
    C = grab(b, 'C', shot='C')
    FULL = G['FULL']['ex']
    ck(all(json.dumps(json.loads(A['S'])[k], sort_keys=True) == json.dumps(FULL[k], sort_keys=True) for k in ('led', 'pos', 'bt', 'conv')), '(기준 A) 화면 장부 = 옮기기 전 회원 장부')
    # 고치기 전 모습(C): 지난 기록이 빠진다 — 이 시험이 헛것이 아님을 보인다
    ck(C['hl'] != A['hl'], 'C(이력 없음): 자산 내역에서 지난 줄이 빠짐 (%d자 → %d자)' % (len(A['hl']), len(C['hl'])))
    ck(C['fh'] != A['fh'], 'C(이력 없음): 선물 거래 이력에서 닫힌 포지션이 빠짐 — ' + C['fh'].split('\n')[0])
    ck(C['dh_closed'] != A['dh_closed'], 'C(이력 없음): 정산한 봇 거래 이력이 빠짐 — ' + C['dh_closed'].split('\n')[0])
    # 고친 뒤(B): A 와 같다
    SB = json.loads(B['S'])
    for k in ('led', 'pos', 'bt', 'conv', 'bots'):
        ck(json.dumps(SB[k], sort_keys=True) == json.dumps(FULL[k], sort_keys=True), 'B: 되붙인 화면 장부 %s = 옮기기 전 (%d개)' % (k, len(FULL[k])))
    ck(B['hl'] == A['hl'], 'B: 자산 내역 글이 옮기기 전과 똑같음 (%d자)' % len(A['hl']))
    ck(B['fh'] == A['fh'], 'B: 선물 거래 이력이 옮기기 전과 똑같음 — ' + B['fh'].split('\n')[0])
    ck(B['dh_closed'] == A['dh_closed'], 'B: 정산한 봇 거래 이력이 옮기기 전과 똑같음 — ' + B['dh_closed'].split('\n')[0])
    ck(B['dh_on'] == A['dh_on'], 'B: 켜진 봇 거래 이력이 옮기기 전과 똑같음 — ' + B['dh_on'].split('\n')[0])
    ck('lux_hist_get' in B['calls'], 'B: 화면이 lux_hist_get 으로 이력 줄을 받음')
    ck(not A['errs'] and not B['errs'] and not C['errs'], '페이지 오류 없음 %s' % (A['errs'] + B['errs'] + C['errs']))
    # 휴대폰 폭에서도
    del CALLS[:]
    Ap = grab(b, 'A', w=390, h=844)
    del CALLS[:]
    Bp = grab(b, 'B', w=390, h=844, shot='B_phone')
    ck(Bp['fh'] == Ap['fh'] and Bp['dh_closed'] == Ap['dh_closed'] and Bp['hl'] == Ap['hl'], '휴대폰 폭(390): 되붙인 자산 내역·거래 이력이 옮기기 전(같은 폭)과 같음')
    b.close()

if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
sys.exit(1 if bad else 0)
