# test/e2e44.py — 서버 나눠 받기 2단계 화면(lux_32 slim): main·wallet·history·transfer·convert.
# 가짜 서버(supabase rpc 를 route 로 흉내)로 같은 장부를 두 길로 띄워 견준다.
#   A: 지금 길(lux_s_get)                                     — 기준
#   S: ?srvslim=1 + lux_s_head·lux_s_rows                      — 새 길
#   C: ?srvslim=1 인데 lux_s_head 404 / D: 스위치 꺼짐(주소에 srvslim 없음) / E: head 는 있고 rows 404 — A 와 글자까지 같아야 함
#   F: rows 가 실패 → 받기 실패 표시와 [다시 시도]
#   X: 요약(sum)을 받은 줄 수와 다르게 → 건수는 요약값
# 실행: python test/e2e44.py   (시험 서버 8843 을 스스로 띄우고 그것만 끈다. 5005·8005·9005 금지)
import sys, os, json, re, time, subprocess, socket
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get('LUX_PORT', '8843'))
U = 'http://localhost:%d/' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('LUX_SHOTS', 'E:/md/lux/shots_20261224')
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
    import urllib.request
    try:
        with urllib.request.urlopen(U + 'history.html', timeout=2) as r:
            return r.status == 200 and 'id="hl"' in r.read().decode('utf-8', 'replace')
    except Exception:
        return False


srv = None
if up() and not ours():
    PORT = 8844
    U = 'http://localhost:%d/' % PORT
    print('알림: 포트가 다른 서버에 잡혀 있어 %d 번을 씁니다' % PORT, flush=True)
if not up():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        if up():
            break
        time.sleep(0.15)

# ---- 자료: 엔진으로 장부(회원 2) — 이체·변환·LUX 이동을 시각순으로 섞고, 가운데에 이체만 몰린 구간을 둔다 ----
GEN = r"""
const L = require(%(eng)s);
const U = 1e6, MID = 2;
const S = L.seed(); L.setCfg(S, { dayMaxLux: 0 });
for (const id of [2, 3]) L.credit(S, id, 2e6, '시험');
let t = Date.now(), op = 0;
const pad = x => String(x).padStart(2, '0');
const at = i => { const d = new Date(Date.UTC(2026, 11, 1, 0, 0) + i * 60000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) };
let ln = [S.lux.tx.length, S.ex.conv.length, S.ex.led.length];
const mark = () => { const a = at(op++); S.lux.tx.slice(ln[0]).forEach(x => x.at = a); S.ex.conv.slice(ln[1]).forEach(x => { x.at = a }); S.ex.led.slice(ln[2]).forEach(x => x.at = a); ln = [S.lux.tx.length, S.ex.conv.length, S.ex.led.length] };
S.lux.tx.forEach(x => x.at = '2026-11-30 23:00'); S.ex.led.forEach(x => x.at = '2026-11-30 23:00'); ln = [S.lux.tx.length, S.ex.conv.length, S.ex.led.length];
const conv = (a, b, amt) => { t += 5; const q = L.quote(S, MID, a, b, amt, { btc: null, now: t }); L.convert(S, MID, q, t + 1); mark() };
const xf = i => { L.xfer(S, MID, i %% 2 ? 'f2s' : 's2f', (i %% 2 ? 1 : 3) * U); mark() };
const send = i => { if (i %% 2) L.send(S, MID, L.addr(3), 10 + i, 'm' + i); else L.send(S, 3, L.addr(MID), 5 + i, 'r' + i); mark() };
conv('LUX', 'tUSDT', 100000); conv('LUX', 'tUSDT', 50000);
for (let k = 0; k < 30; k++) { const r = k %% 6; if (r < 2) xf(k); else if (r < 4) conv(k %% 2 ? 'tUSDT' : 'LUX', k %% 2 ? 'LUX' : 'tUSDT', k %% 2 ? 100 * U : 500 + k); else send(k) }
for (let k = 0; k < 26; k++) xf(k);
for (let k = 0; k < 36; k++) { const r = k %% 5; if (r < 2) xf(k); else if (r < 4) conv(k %% 2 ? 'tUSDT' : 'LUX', k %% 2 ? 'LUX' : 'tUSDT', k %% 2 ? 100 * U : 700 + k); else send(k) }
const days = new Set(S.ex.conv.map(c => c.id).sort((a, b) => b - a).slice(0, 4));
S.ex.conv.forEach(c => { if (!days.has(c.id)) c.day = '2026-11-01' });
if (!L.check(S)) throw new Error('시험 장부 check 실패');
const cp = x => JSON.parse(JSON.stringify(x));
const o = cp(S), bid = [];
o.pin = { [MID]: true }; o.members = S.members.filter(m => m.id === MID); o.audit = []; o.lux.tx = S.lux.tx.filter(x => x.from === MID || x.to === MID);
o.ex.bots = []; o.ex.bt = []; o.ex.led = S.ex.led.filter(e => e.who === MID); o.ex.pos = []; o.ex.conv = S.ex.conv.filter(x => x.who === MID);
// 줄인 장부(head): led 는 (계정·자산)으로 더한 줄(id 음수, at ''), conv 는 최근 것만, tx 는 내 것 전부
const sum = {}; for (const e of o.ex.led) { const k = e.acct + '|' + e.asset; sum[k] = sum[k] || { id: 0, who: MID, acct: e.acct, asset: e.asset, amt: 0, kind: 'srv', at: '', day: '' }; sum[k].amt += e.amt }
const sl = cp(o); sl.ex.led = Object.values(sum).filter(x => x.amt !== 0).map((x, i) => Object.assign(x, { id: -(i + 1) })); sl.ex.conv = o.ex.conv.filter(c => c.day !== '2026-11-01');
console.log(JSON.stringify({ FULL: o, SLIM: sl, xfers: o.ex.led.filter(e => e.kind === 'xfer' && e.amt < 0), convs: o.ex.conv, txs: o.lux.tx, swaps: o.lux.tx.filter(x => x.kind === 'swap').length, ops: op }));
""" % {'eng': json.dumps(ROOT.replace('\\', '/') + '/lux_engine.js')}
GEN = GEN.replace('%%', '%')
G = json.loads(subprocess.run(['node', '-e', GEN], capture_output=True, text=True, encoding='utf-8', check=True).stdout)
NX, NC, NT = len(G['xfers']), len(G['convs']), len(G['txs'])
ck(NX >= 50 and NC >= 25 and NT >= 40 and G['swaps'] >= 10, '(자료) 이체 %d · 변환 %d · LUX 이동 %d(딸린 swap %d) 줄' % (NX, NC, NT, G['swaps']))

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
AUTH_JS = """const LuxAuth=(()=>({session:()=>({uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}),headers:async()=>({apikey:'k',authorization:'Bearer FAKE'}),
me:async()=>({ok:true,member:{id:2,code:'L002',name:'시험 회원 2'},adm:false,aal:'aal1',needAal2:false}),safeNext:x=>x||'main.html',start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{}}))();"""
ST = {'rev': 1, 'head404': False, 'rows404': False, 'rowsFail': False, 'delay': 0, 'sumX': 0, 'extra': {'xfers': [], 'convs': [], 'txs': []}}
CALLS = []


def now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def kindrows(k):
    ex = ST['extra']
    if k == 'xfer':
        return sorted(G['xfers'] + ex['xfers'], key=lambda x: -x['id'])
    if k == 'conv':
        return sorted(G['convs'] + ex['convs'], key=lambda x: -x['id'])
    return sorted(G['txs'] + ex['txs'], key=lambda x: -x['id'])


def full_s():
    f = json.loads(json.dumps(G['FULL']))
    f['ex']['led'] += ST['extra']['xfers']
    f['ex']['conv'] += ST['extra']['convs']
    f['lux']['tx'] += ST['extra']['txs']
    return f


def slim_s():
    f = json.loads(json.dumps(G['SLIM']))
    f['ex']['conv'] += ST['extra']['convs']
    f['lux']['tx'] += ST['extra']['txs']
    return f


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
    rev = ST['rev']
    if fn == 'lux_pulse':
        return J({'ok': True, 'c': rev, 's': rev, 'on': True, 'sp': True, 'at': now_iso(), 'q': 1, 'mq': 0, 'now': now_iso()})
    if fn == 'lux_s_get':
        sig = 'g%d' % rev
        if body.get('p_sig') == sig:
            return J({'ok': True, 'same': True, 'sig': sig, 'ver': 3, 'at': now_iso()})
        return J({'ok': True, 'same': False, 'sig': sig, 'ver': 3, 'at': now_iso(), 'member': 2, 'adm': False, 's': full_s()})
    if fn == 'lux_hist_get':
        return J({'ok': True, 'seq': 1, 'full': True, 'rows': []})
    if fn == 'lux_s_head':
        if ST['head404']:
            return J({'message': 'fake'}, 404)
        sig = 'h%d' % rev
        if body.get('p_sig') == sig:
            return J({'ok': True, 'same': True, 'sig': sig, 'ver': 3, 'at': now_iso()})
        sx = ST['sumX']
        sm = {'bots': {}, 'fut': {'closed': 0, 'open': 0, 'total': 0}, 'xfer': len(kindrows('xfer')) + sx, 'conv': len(kindrows('conv')) + sx, 'tx': len(kindrows('tx')) + sx, 'txv': len([r for r in kindrows('tx') if r.get('kind') != 'swap']) + sx, 'exact': True}
        return J({'ok': True, 'same': False, 'slim': True, 'seq': 1, 'sig': sig, 'ver': 3, 'at': now_iso(), 'member': 2, 'adm': False, 's': slim_s(), 'sum': sm})
    if fn == 'lux_s_rows':
        if ST['rows404']:
            return J({'message': 'fake'}, 404)
        if ST['rowsFail']:
            return J({'message': 'boom'}, 500)
        if ST['delay']:
            time.sleep(ST['delay'])
        k = body['p_kind']
        al = kindrows(k)
        src = [x for x in al if (body.get('p_before') is None or x['id'] < body['p_before']) and (body.get('p_after') is None or x['id'] > body['p_after'])]
        lim = min(max(body.get('p_limit') or 10, 1), 50)
        pg = src[:lim]
        mn = pg[-1]['id'] if pg else None
        out = {'ok': True, 'seq': 1, 'kind': k, 'rows': pg, 'more': body.get('p_after') is None and mn is not None and any(x['id'] < mn for x in al), 'top': al[0]['id'] if al else None}
        if mn is not None:
            out['next'] = mn
        return J(out)
    if fn == 'lux_me':
        return J({'ok': True, 'member': {'id': 2, 'code': 'L002', 'name': '시험 회원 2'}, 'adm': False, 'aal': 'aal1'})
    return J({'message': 'fake'}, 404)


MODE = json.dumps(json.dumps({'v': 3, 'on': True, 'sp': True, 'at': None, 'q': 1, 'mq': 0, 'c': 1, 's': 1, 'okAt': 0, 'chk': int(time.time() * 1000)}))


def page(b, w, h):
    cx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, locale='ko-KR')
    cx.add_init_script("localStorage.setItem('lux_srv_mode',%s)" % MODE)
    cx.route('**/*', handler)
    P = cx.new_page()
    P.errs = []
    P.on('pageerror', lambda e: P.errs.append(str(e)[:160]))
    return cx, P


def reset(**kw):
    ST.update({'rev': 1, 'head404': False, 'rows404': False, 'rowsFail': False, 'delay': 0, 'sumX': 0, 'extra': {'xfers': [], 'convs': [], 'txs': []}})
    ST.update(kw)
    del CALLS[:]


def recs(P, sel):
    return P.evaluate("s=>[...document.querySelectorAll(s+' .rec')].map(e=>e.innerText.replace(/\\s+/g,' ').trim())", sel)


def wait_recs(P, sel, k=1, t=10000):
    P.wait_for_function("([s,k])=>document.querySelectorAll(s+' .rec').length>=k", arg=[sel, k], timeout=t)


MORE = 'button[data-pg=more]'


def load_all(P, sel, more_sel='button[data-pg=more]', slim=True, rounds=40):
    """[더 보기] 를 끝까지 누르고 줄 글을 돌려준다. 단계마다 줄 수를 모은다"""
    steps = [len(recs(P, sel))]
    for _ in range(rounds):
        mb = P.query_selector(more_sel)
        if not mb or not mb.is_visible():
            break
        mb.click()
        P.wait_for_timeout(250)
        steps.append(len(recs(P, sel)))
    return steps


def kinds(calls, fn):
    return [b for f, b in calls if f == fn]


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])

    # ============ A: 지금 길(기준) ============
    reset()
    A = {}
    cx, P = page(b, 1366, 900)
    P.goto(U + 'main.html?srvfull=1'); wait_recs(P, '#recent', 5)   # 12-25 스위치 기본 켬 → 지금 길은 ?srvfull=1
    A['main'] = recs(P, '#recent'); A['tk'] = P.inner_text('#tk'); A['td'] = P.inner_text('.g-today .tl')
    P.goto(U + 'wallet.html?srvfull=1'); wait_recs(P, '#hist', 5)
    load_all(P, '#hist'); A['wallet'] = recs(P, '#hist'); A['bal'] = P.inner_text('#bal')
    P.goto(U + 'history.html?srvfull=1'); wait_recs(P, '#hl', 5); steps = load_all(P, '#hl')
    A['hist'] = recs(P, '#hl'); A['cnt'] = P.inner_text('#cnt')
    P.select_option('#flt', 'xfer'); P.wait_for_timeout(200); load_all(P, '#hl'); A['hist_x'] = recs(P, '#hl')
    P.select_option('#flt', 'conv'); P.wait_for_timeout(200); load_all(P, '#hl'); A['hist_c'] = recs(P, '#hl')
    P.select_option('#flt', 'lux'); P.wait_for_timeout(200); load_all(P, '#hl'); A['hist_l'] = recs(P, '#hl')
    P.goto(U + 'transfer.html?srvfull=1'); wait_recs(P, '#xhist', 5)
    load_all(P, '#xhist'); A['xfer'] = recs(P, '#xhist'); A['fs'] = P.inner_text('#f-spot') + '|' + P.inner_text('#f-fut')
    P.goto(U + 'convert.html?srvfull=1'); wait_recs(P, '#chist', 5)
    load_all(P, '#chist'); A['conv'] = recs(P, '#chist'); A['cu'] = P.inner_text('#c-usdt') + '|' + P.inner_text('#c-btc') + '|' + P.inner_text('#bal')
    A['errs'] = P.errs[:]
    A['calls'] = [f for f, _ in CALLS]
    cx.close()
    ck('lux_s_head' not in A['calls'] and 'lux_s_rows' not in A['calls'] and 'lux_s_get' in A['calls'], '(기준 A) 지금 길: lux_s_get 만 부름(head·rows 안 부름)')
    ck(len(A['hist']) == NX + NC + (NT - G['swaps']) and len(A['xfer']) == NX and len(A['conv']) == NC, '(기준 A) 장부 전체가 화면에: 내역 %d · 이체 %d · 변환 %d' % (len(A['hist']), len(A['xfer']), len(A['conv'])))

    # ============ D: 스위치 꺼짐(주소에 srvslim 없음) — 글자까지 같음 ============
    def grab(suffix, w=1366, h=900, shot=None, allsteps=False):
        o = {}
        cx, P = page(b, w, h)
        steps = {}
        P.goto(U + 'main.html' + suffix); wait_recs(P, '#recent', 5)
        o['main'] = recs(P, '#recent'); o['tk'] = P.inner_text('#tk'); o['td'] = P.inner_text('.g-today .tl')
        if shot:
            P.screenshot(path=os.path.join(SHOTS, 'slim2_main_%s.png' % shot), full_page=True)
        P.goto(U + 'wallet.html' + suffix); wait_recs(P, '#hist', 5)
        steps['wallet0'] = len(recs(P, '#hist'))
        if shot:
            P.screenshot(path=os.path.join(SHOTS, 'slim2_wallet_%s.png' % shot), full_page=True)
        steps['wallet'] = load_all(P, '#hist'); o['wallet'] = recs(P, '#hist'); o['bal'] = P.inner_text('#bal')
        P.goto(U + 'history.html' + suffix); wait_recs(P, '#hl', 5)
        steps['hist0'] = len(recs(P, '#hl'))
        if shot:
            P.screenshot(path=os.path.join(SHOTS, 'slim2_history_%s.png' % shot), full_page=True)
        sp = load_all(P, '#hl', MORE); steps['hist'] = sp
        o['hist'] = recs(P, '#hl'); o['cnt'] = P.inner_text('#cnt'); o['st'] = P.inner_text('#pg-hl') if P.query_selector('#pg-hl') else ''
        if shot:
            P.evaluate("window.scrollTo(0,document.body.scrollHeight)")
            P.screenshot(path=os.path.join(SHOTS, 'slim2_history_end_%s.png' % shot), full_page=False)
        for f, kk in (('xfer', 'hist_x'), ('conv', 'hist_c'), ('lux', 'hist_l')):
            P.select_option('#flt', f); P.wait_for_timeout(500); load_all(P, '#hl', MORE); o[kk] = recs(P, '#hl')
        P.goto(U + 'transfer.html' + suffix); wait_recs(P, '#xhist', 5)
        steps['xfer0'] = len(recs(P, '#xhist'))
        if shot:
            P.screenshot(path=os.path.join(SHOTS, 'slim2_transfer_%s.png' % shot), full_page=True)
        steps['xfer'] = load_all(P, '#xhist'); o['xfer'] = recs(P, '#xhist'); o['fs'] = P.inner_text('#f-spot') + '|' + P.inner_text('#f-fut')
        P.goto(U + 'convert.html' + suffix); wait_recs(P, '#chist', 5)
        steps['conv0'] = len(recs(P, '#chist'))
        if shot:
            P.screenshot(path=os.path.join(SHOTS, 'slim2_convert_%s.png' % shot), full_page=True)
        steps['conv'] = load_all(P, '#chist'); o['conv'] = recs(P, '#chist'); o['cu'] = P.inner_text('#c-usdt') + '|' + P.inner_text('#c-btc') + '|' + P.inner_text('#bal')
        o['errs'] = P.errs[:]; o['calls'] = [f for f, _ in CALLS]; o['steps'] = steps
        cx.close()
        return o

    def same(o, name):
        for k in ('main', 'tk', 'td', 'wallet', 'bal', 'hist', 'hist_x', 'hist_c', 'hist_l', 'xfer', 'fs', 'conv', 'cu'):
            ck(o[k] == A[k], '%s: %s 가 지금 길과 글자까지 같음' % (name, k))

    def ten(o, name):
        """네 화면 모두 처음 10건, [더 보기] 마다 10건, 끝은 전부(12-26 주군)"""
        for k, key in (('hist', 'hist'), ('wallet', 'wallet'), ('xfer', 'xfer'), ('conv', 'conv')):
            hs, tot = o['steps'][k], len(A[key])
            exp = [min(10 * (i + 1), tot) for i in range(max(1, -(-tot // 10)))]
            ck(tot > 10 and hs == exp, '%s: %s 처음 10건 · [더 보기] 10건씩 · 끝 %d건 %s' % (name, k, tot, hs[:6]))

    reset()
    D = grab('?srvfull=1')   # 12-25 스위치 기본 켬: 끄는 길은 ?srvfull=1
    same(D, 'D 스위치 꺼짐')
    ten(D, 'D 스위치 꺼짐')
    ck('lux_s_head' not in D['calls'] and 'lux_s_rows' not in D['calls'], 'D 스위치 꺼짐(?srvfull=1): head·rows 안 부름')
    ck(not D['errs'], 'D: 화면 오류 0 %s' % D['errs'])

    # ============ C: srvslim 켰는데 lux_s_head 404 ============
    reset(head404=True)
    C = grab('?srvslim=1')
    same(C, 'C head 404')
    ten(C, 'C head 404')
    ck('lux_s_get' in C['calls'] and 'lux_s_rows' not in C['calls'] and not C['errs'], 'C: 지금 길로 돌아감(lux_s_get 부름), rows 안 부름, 화면 오류 0')

    # ============ E: head 는 있고 rows 404 ============
    reset(rows404=True)
    E = grab('?srvslim=1')
    same(E, 'E rows 404')
    ten(E, 'E rows 404')
    ck('lux_s_get' in E['calls'] and not E['errs'], 'E: rows 404 → 지금 길로 바꿔 다시 읽음(lux_s_get), 화면 오류 0')

    # ============ S: 새 길 ============
    reset()
    S = grab('?srvslim=1', shot='pc')
    ck('lux_s_get' not in S['calls'] and 'lux_hist_get' not in S['calls'] and 'lux_s_head' in S['calls'] and 'lux_s_rows' in S['calls'], 'S: lux_s_get·lux_hist_get 안 부름, head·rows 부름 (lux_s_rows %d번)' % S['calls'].count('lux_s_rows'))
    same(S, 'S 새 길')
    st = S['steps']
    ck(st['wallet0'] == min(10, len(A['wallet'])) and st['hist0'] == 10 and st['xfer0'] == 10 and st['conv0'] == 10, 'S: 처음에는 10건씩(주군 12-26) — 지갑 %d · 내역 %d · 이체 %d · 변환 %d' % (st['wallet0'], st['hist0'], st['xfer0'], st['conv0']))
    hs = st['hist']
    ten(S, 'S 새 길')
    ck(len(S['hist']) == len(set(S['hist'])) + (len(S['hist']) - len(set(S['hist']))) and len(S['hist']) == len(A['hist']), 'S: 끝까지 받은 줄 수 = 지금 길 %d (빠짐 0)' % len(A['hist']))
    ck(S['hist'] == A['hist'] and S['xfer'] == A['xfer'] and S['conv'] == A['conv'], 'S: 겹침 0 — 내역·이체·변환 목록이 지금 길과 한 줄도 다르지 않음')
    ck('더 이상 내역이 없습니다' in S['st'], 'S: 끝에 "더 이상 내역이 없습니다" 표시')
    ck(S['cnt'].startswith('전체 %d건' % (NX + NC + NT - G['swaps'])) and '포함' not in S['cnt'] and NX + NC + NT - G['swaps'] == len(A['hist']), 'S: 건수는 서버 요약(xfer+conv+txv=%d, swap 뺀 LUX) = 목록 줄 수, 안내 문구 없음  "%s"' % (NX + NC + NT - G['swaps'], S['cnt']))
    ck(not S['errs'], 'S: 화면 오류 0 %s' % S['errs'])

    # 단계마다 앞 부분이 지금 길의 같은 앞 부분과 같은지(빠짐·겹침 단계별 확인)
    cx, P = page(b, 1366, 900)
    P.goto(U + 'history.html?srvslim=1'); wait_recs(P, '#hl', 10)
    okp = True
    for i in range(30):
        cur = recs(P, '#hl')
        if cur != A['hist'][:len(cur)]:
            okp = False
        mb = P.query_selector('button[data-pg=more]')
        if not mb:
            break
        mb.click(); P.wait_for_timeout(250)
    ck(okp, '단계마다 보이는 목록 = 지금 길 목록의 앞 부분 (빠진 줄·겹친 줄 0)')
    ck(P.query_selector('button[data-pg=more]') is None, '끝에서 [더 보기] 단추가 없어짐')

    # ---- 새 체결 뒤 새 줄만 ----
    P.goto(U + 'history.html?srvslim=1&srvmin=300'); wait_recs(P, '#hl', 10)
    before_rows = [b2 for f, b2 in CALLS if f == 'lux_s_rows']
    nb = len(CALLS)
    last_x = G['xfers'][-1]['id']
    ST['extra']['xfers'].append(dict(G['xfers'][-1], id=last_x + 1000, at='2026-12-30 10:00', amt=-7000000))
    ST['extra']['convs'].append(dict(G['convs'][-1], id=G['convs'][-1]['id'] + 1000, at='2026-12-30 10:01'))
    ST['rev'] += 1
    P.wait_for_function("()=>document.querySelector('#hl .rec')&&document.querySelector('#hl .rec').innerText.includes('변환')", timeout=40000)
    P.wait_for_timeout(300)
    newc = CALLS[nb:]
    rr = [bd for f, bd in newc if f == 'lux_s_rows']
    top = recs(P, '#hl')
    ck(len(top) == 10 and '변환' in top[0] and '이체' in top[1], '새 체결 뒤: 새 줄(변환·이체) 2개가 맨 위에 들어오고 보이는 줄 수는 그대로 10건')
    ck(rr and all(r.get('p_after') is not None and r.get('p_before') is None for r in rr) and not any(f == 'lux_s_get' for f, _ in newc), '새 체결 뒤: lux_s_rows 는 새 줄만(p_after) %d번, 처음부터 다시 받지 않음, lux_s_get 안 부름' % len(rr))
    cx.close()
    reset()

    # ---- 받는 중 / 받기 실패 / 다시 시도 ----
    reset(delay=0.8)
    cx, P = page(b, 1366, 900)
    P.goto(U + 'history.html?srvslim=1')
    P.wait_for_function("()=>{const e=document.getElementById('pg-hl');return e&&e.innerText.includes('받는 중')}", timeout=10000)
    ck(True, '받는 중 표시: "내역을 받는 중…"')
    wait_recs(P, '#hl', 10, 20000)
    cx.close()
    reset()
    cx, P = page(b, 1366, 900)
    ST['rowsFail'] = True
    P.goto(U + 'history.html?srvslim=1')
    P.wait_for_function("()=>{const e=document.getElementById('pg-hl');return e&&e.innerText.includes('받지 못했습니다')}", timeout=15000)
    ck(P.query_selector('#pg-hl button[data-pg=retry]') is not None and len(recs(P, '#hl')) == 0, '받기 실패: 안내 + [다시 시도] 단추, 목록은 비어 있음')
    P.screenshot(path=os.path.join(SHOTS, 'slim2_history_fail_pc.png'), full_page=True)
    ST['rowsFail'] = False
    P.click('#pg-hl button[data-pg=retry]')
    wait_recs(P, '#hl', 10)
    ck(len(recs(P, '#hl')) == 10 and P.query_selector('#pg-hl button[data-pg=retry]') is None, '[다시 시도] 뒤 10건이 보이고 실패 표시가 사라짐')
    ck(not P.errs, '실패·재시도 동안 화면 오류 0 %s' % P.errs)
    cx.close()

    # ---- 합계는 서버 요약값 (받은 줄과 다르게) ----
    reset(sumX=137)
    cx, P = page(b, 1366, 900)
    P.goto(U + 'history.html?srvslim=1'); wait_recs(P, '#hl', 10)
    P.wait_for_function("()=>document.getElementById('cnt').textContent.includes('전체')", timeout=5000)
    c1 = P.inner_text('#cnt')
    load_all(P, '#hl', 'button[data-pg=more]')
    c2 = P.inner_text('#cnt')
    want = NX + NC + NT - G['swaps'] + 3 * 137
    ck(c1.startswith('전체 %d건' % want) and c2.startswith('전체 %d건' % want) and len(recs(P, '#hl')) == len(A['hist']), '요약값 사용: 받은 줄 %d 인데 건수는 서버 요약 %d (%s)' % (len(recs(P, '#hl')), want, c2))
    P.select_option('#flt', 'xfer'); P.wait_for_timeout(600)
    ck(P.inner_text('#cnt').startswith('전체 %d건' % (NX + 137)), '이체만 보기: 건수 = sum.xfer(%d)' % (NX + 137))
    cx.close()
    reset()

    # ---- 휴대폰 390 ----
    Sp = grab('?srvslim=1', w=390, h=844, shot='phone')
    same(Sp, 'S 휴대폰(390)')
    ck(Sp['steps']['hist0'] == 10 and Sp['steps']['xfer0'] == 10 and not Sp['errs'], '휴대폰(390): 처음 10건, 화면 오류 0')
    cx, P = page(b, 390, 844)
    P.goto(U + 'history.html?srvslim=1'); wait_recs(P, '#hl', 10)
    ov = P.evaluate("()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1")
    ck(not ov, '휴대폰(390): 가로 넘침 없음')
    cx.close()
    b.close()

if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
sys.exit(1 if bad else 0)
