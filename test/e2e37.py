# test/e2e37.py — 구글 로그인 승인 대기 화면 + 새 회원 번호(L01) 표시 (계획서 plan-google-approve §5-1·§5-3·§7-2·§7-6)
# 실행: python test/e2e37.py   (시험 서버 8799 를 스스로 띄우고 끝에 그것만 끈다. 5005·8005·9005·8765·8768·8792·8794·8797 은 쓰지 않는다)
# 가짜: LuxAuth(route), supabase rpc(route), Bybit 시세(route). 가짜 메일은 이 파일 안에만 있고 화면·출력에는 가린 꼴만 나온다.
import sys, os, json, re, time, subprocess, socket
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get('LUX_PORT', '8799'))
U = 'http://localhost:%d/' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('LUX_SHOTS', 'C:/Users/loves/AppData/Local/Temp/claude/3c515764271446d6/2d58b346-e417-57fc-80c5-e37f1989f94f/scratchpad')
os.makedirs(SHOTS, exist_ok=True)
bad = 0
n = 0
FAILS = []


def ck(c, m):
    global bad, n
    n += 1
    if not c:
        bad += 1
        FAILS.append(m)
    print(('통과: ' if c else '실패: ') + m, flush=True)


def up():
    try:
        s = socket.create_connection(('127.0.0.1', PORT), timeout=0.5)
        s.close()
        return True
    except OSError:
        return False


srv = None
if not up():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        if up():
            break
        time.sleep(0.15)

# ---- 자료: 엔진 + lux_srv.memberRow 로 장부를 만든다 ----
GEN = r"""
const R = %(root)s;
const L = require(R + '/lux_engine.js'), V = require(R + '/lux_srv.js');
const cp = x => JSON.parse(JSON.stringify(x));
const S = L.seed();
const mr = V.memberRow || ((n, name) => ({ id: 1000 + n, code: 'L' + (1000 + n), gno: 'L' + String(n).padStart(2, '0'), name, off: false, adm: false, joined: '2026-12-23' }));
S.members.push(mr(1, '새 회원'));
L.credit(S, 1001, 1000, '시험'); L.send(S, 1001, L.addr(1), 10, '관리자에게'); L.send(S, 1001, L.addr(2), 20, '둘째에게');
L.credit(S, 1, 50, '시험'); L.send(S, 1, L.addr(1001), 5, '새 회원에게');
if (!L.check(S)) throw new Error('시험 장부 check 실패');
S.saved = Date.now();
const filt = (S0, mid) => { const o = cp(S0); o.pin = { [mid]: true }; o.members = S0.members.filter(m => m.id === mid);
  o.audit = []; o.lux.tx = S0.lux.tx.filter(x => x.from === mid || x.to === mid);
  o.ex.bots = (S0.ex.bots || []).filter(b => b.who === mid); o.ex.bt = []; o.ex.led = S0.ex.led.filter(e => e.who === mid);
  o.ex.pos = (S0.ex.pos || []).filter(p => p.who === mid); o.ex.conv = (S0.ex.conv || []).filter(x => x.who === mid); return o };
const E = filt(S, 1001); const NOM = cp(E); NOM.members = [];
// 12-24: 승인 SQL 이 하는 그대로(회원 한 줄 + 회사→회원 10,000 LUX 시험용 지급) 만든 서버 장부
const S2 = L.seed(); S2.members.push(mr(1, '새 회원')); L.credit(S2, 1001, 10000, '시험용 지급');
if (!L.check(S2)) throw new Error('지급 장부 check 실패');
const B0 = L.seed().members.map(m => L.bal(L.seed(), m.id)), B2 = S2.members.filter(m => m.id < 1000).map(m => L.bal(S2, m.id));
if (JSON.stringify(B0) !== JSON.stringify(B2)) throw new Error('기존 회원 잔액이 바뀜');
console.log(JSON.stringify({ FULL: S, SRV: E, SRVNO: NOM, GRANT: filt(S2, 1001), seedLed: cp(L.seed().ex.led) }));
""" % {'root': json.dumps(ROOT.replace('\\', '/'))}
G = json.loads(subprocess.run(['node', '-'], input=GEN, capture_output=True, text=True, encoding='utf-8', check=True).stdout)

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
# 가짜 LuxAuth: localStorage lux_fake_me = none | m1001 | m2, lux_fake_nogoogle=1 이면 구글 세션 없음. signOut 은 세션만 지운다(lux_fake_nogoogle)
AUTH_JS = """const LuxAuth=(()=>{const g=()=>localStorage.getItem('lux_fake_nogoogle')!=='1',w=()=>localStorage.getItem('lux_fake_me')||'none';
const MB={m1001:{id:1001,code:'L1001',no:'L01',name:'새 회원'},m2:{id:2,code:'L002',no:'L002',name:'시험 회원 2'}};
return{session:()=>g()?{uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}:null,headers:async()=>{if(!g()){const e=new Error('x');e.code='auth';throw e}return{apikey:'k',authorization:'Bearer FAKE'}},
me:async()=>g()?({ok:true,member:MB[w()]||null,adm:false,aal:'aal1',needAal2:false}):({ok:false,member:null,adm:false,code:'auth'}),
safeNext:x=>typeof x==='string'&&/^[a-z0-9_]+\\.html$/i.test(x)?x:'main.html',start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{localStorage.setItem('lux_fake_nogoogle','1')}}})();"""
ST = {'join': 'wait'}
CALLS = []
HOSTS = set()
FAKE_MAIL = 'zz-secret-person@example.test'   # 화면·출력에는 절대 안 나와야 한다(서버가 가린 꼴만 준다)
HINT = 'zz…@example.test'


def now_iso():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


def handler(route):
    rq = route.request
    u = rq.url
    m = re.match(r'https?://([^/]+)', u)
    host = m.group(1) if m else ''
    HOSTS.add(host)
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
    CALLS.append((fn, body, dict(rq.headers)))
    if fn == 'lux_pulse':
        if ST.get('srv'):
            return J({'ok': True, 'c': 1, 's': 1, 'on': True, 'sp': True, 'at': now_iso(), 'q': 1, 'mq': 0, 'now': now_iso()})
        return J({'ok': True, 'c': 1, 's': 1, 'on': False, 'sp': False, 'at': '2026-12-01T00:00:00Z', 'q': 1, 'mq': 1, 'now': now_iso()})
    if fn == 'lux_join':
        j = ST['join']
        if j == '404':
            return J({'message': 'fake'}, 404)
        if j == 'no':
            return J({'ok': True, 'st': 'no', 'at': now_iso(), 'hint': HINT})
        if j == 'off':
            return J({'ok': True, 'st': 'off'})
        if j == 'linked':
            return J({'ok': True, 'st': 'linked'})
        if j == 'full':
            return J({'ok': False, 'err': 'full'})
        return J({'ok': True, 'st': 'wait', 'at': now_iso(), 'hint': HINT, 'new': True})
    if fn == 'lux_s_get':
        sig = 'sig-' + ST.get('srv', 'x')
        if body.get('p_sig') == sig:
            return J({'ok': True, 'same': True, 'sig': sig, 'ver': 3, 'at': now_iso()})
        return J({'ok': True, 'same': False, 'sig': sig, 'ver': 3, 'at': now_iso(), 'member': 1001, 'adm': False, 's': G['SRV'] if ST['srv'] == 'full' else G['GRANT'] if ST['srv'] == 'grant' else G['SRVNO']})
    return J({'message': 'fake'}, 404)


def ctx(b, w=1280, h=900, me='none', nog=False, ledger=False, srvmode=False):
    cx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, locale='ko-KR')
    js = "if(localStorage.getItem('lux_fake_me')===null)localStorage.setItem('lux_fake_me',%s);" % json.dumps(me)
    if nog:
        js += "localStorage.setItem('lux_fake_nogoogle','1');"
    if ledger:
        js += "if(!localStorage.getItem('lux_terminal_v1'))localStorage.setItem('lux_terminal_v1',%s);" % json.dumps(json.dumps(G['FULL']))
    if srvmode:
        js += "localStorage.setItem('lux_srv_mode',%s);" % json.dumps(json.dumps({'v': 3, 'on': True, 'sp': True, 'at': None, 'q': 1, 'mq': 0, 'c': 1, 's': 1, 'okAt': 0, 'chk': int(time.time() * 1000)}))
    cx.add_init_script(js)
    cx.route('**/*', handler)
    P = cx.new_page()
    P.errs = []
    P.logs = []
    P.on('pageerror', lambda e: P.errs.append(str(e)[:160]))
    P.on('console', lambda m: P.logs.append(m.text))
    return cx, P


def calls_of(fn):
    return [c for c in CALLS if c[0] == fn]


def wait_wait(P):
    P.wait_for_function("()=>{const e=document.getElementById('gwait');return !!e&&!e.hidden}", timeout=8000)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    ALLERR = []
    ALLLOG = []

    # ---------- L1·L2: 연결 없는 구글 사용자 → 대기 줄 ----------
    try:
        ST['join'] = 'wait'
        del CALLS[:]
        cx, P = ctx(b)
        P.goto(U + 'login.html')
        P.wait_for_timeout(1800)
        js = calls_of('lux_join')
        ck(len(js) == 1, 'L1 연결 없는 구글 사용자 → lux_join 을 한 번 부름 (%d번)' % len(js))
        ck(len(js) == 1 and js[0][2].get('authorization') == 'Bearer FAKE' and js[0][1] == {}, 'L1 Bearer FAKE 머리글 · 빈 몸통')
        gw = P.evaluate("()=>{const e=document.getElementById('gwait');return e?{hidden:e.hidden,t:e.innerText}:null}")
        body = P.inner_text('body')
        ck(gw is not None and not gw['hidden'] and '관리자 승인을 기다리는 중' in gw['t'], 'L2 대기 칸 보임 — "관리자 승인을 기다리는 중입니다"')
        line = P.inner_text('#gw-line') if gw else ''
        ck('신청' in line and HINT in line and re.search(r'\d\d', line) is not None, 'L2 신청 시각 + 가린 메일: %s' % line)
        ck('아직 회원과 연결되지 않았습니다' not in body, 'L2 "아직 회원과 연결되지 않았습니다" 없음')
        ck(FAKE_MAIL not in body and '실거래' not in body, 'L2 메일 전체·"실거래" 낱말이 화면에 없음')
        ck(P.is_visible('#gw-re'), 'L2 [다시 확인] 단추 보임')
        P.screenshot(path=os.path.join(SHOTS, 'join_pc_wait.png'), full_page=True)
        ALLERR += P.errs
        ALLLOG += P.logs
        cx.close()
        # 휴대폰
        cx, P = ctx(b, 390, 844)
        P.goto(U + 'login.html')
        wait_wait(P)
        ck(P.evaluate("()=>document.documentElement.scrollWidth<=innerWidth+1"), 'L2 휴대폰 폭(390): 가로로 넘치지 않음')
        r = P.evaluate("()=>{const e=document.getElementById('gwait').getBoundingClientRect();return[e.left,e.right,innerWidth]}")
        ck(r[0] >= 0 and r[1] <= r[2] + 1, 'L2 휴대폰: 대기 칸이 화면 안 %s' % r)
        P.screenshot(path=os.path.join(SHOTS, 'join_phone_wait.png'), full_page=True)
        ALLERR += P.errs
        ALLLOG += P.logs
        cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- L1·L2: 연결 없는 구글 사용자 → 대기 줄 ----------' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    # ---------- L3: 서버 함수가 아직 없음(404) → 지금 문구 ----------
    try:
        ST['join'] = '404'
        del CALLS[:]
        cx, P = ctx(b)
        P.goto(U + 'login.html')
        P.wait_for_function("()=>document.getElementById('gmsg').textContent.includes('아직 회원과 연결되지 않았습니다')", timeout=8000)
        ck(P.evaluate("()=>document.getElementById('gwait').hidden"), 'L3 lux_join 404 → 지금 문구 그대로, 대기 칸 숨김')
        ck(not P.errs, 'L3 화면 오류 없음 %s' % P.errs)
        ALLERR += P.errs
        ALLLOG += P.logs
        cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- L3: 서버 함수가 아직 없음(404) → 지금 문구 ----------' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    # ---------- L4: 거절됨 ----------
    try:
        ST['join'] = 'no'
        cx, P = ctx(b)
        P.goto(U + 'login.html')
        P.wait_for_function("()=>document.getElementById('gmsg').textContent.includes('받지 않았습니다')", timeout=8000)
        ck(P.evaluate("()=>document.getElementById('gwait').hidden"), 'L4 st:no → "받지 않았습니다" 안내, 대기 칸 숨김')
        ALLERR += P.errs
        ALLLOG += P.logs
        cx.close()
        # 정지·가득
        for st, word in (('off', '정지'), ('full', '많아')):
            ST['join'] = st
            cx, P = ctx(b)
            P.goto(U + 'login.html')
            P.wait_for_function("()=>document.getElementById('gmsg').textContent.includes('%s')" % word, timeout=8000)
            ck(P.evaluate("()=>document.getElementById('gwait').hidden"), 'L4 st:%s → 안내 글(%s), 대기 칸 숨김' % (st, word))
            cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- L4: 거절됨 ----------' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    # ---------- L5·L6: 대기 → 승인됨 → [다시 확인] → main.html, 그 기기 장부에 L01 한 줄 ----------
    try:
        ST['join'] = 'wait'
        del CALLS[:]
        cx, P = ctx(b)
        P.goto(U + 'login.html')
        wait_wait(P)
        P.wait_for_function("()=>!!localStorage.getItem('lux_terminal_v1')", timeout=5000)
        BEFORE = json.loads(P.evaluate("()=>localStorage.getItem('lux_terminal_v1')"))
        P.evaluate("()=>localStorage.setItem('lux_fake_me','m1001')")   # 관리자가 승인함(가짜 me 가 id 1001 로 바뀜)
        P.click('#gw-re')
        P.wait_for_function("()=>location.pathname.endsWith('main.html')", timeout=15000)
        ck(P.evaluate("()=>JSON.parse(sessionStorage.getItem('lux_login')).id") == 1001, 'L5 [다시 확인] → lux_login.id == 1001, main.html 로 감')
        P.wait_for_function("()=>{const w=document.getElementById('who');return !!w&&w.textContent.trim().length>0}", timeout=10000)
        P.wait_for_timeout(800)
        ck(P.evaluate("()=>location.pathname.endsWith('main.html')"), 'L6 main.html: 이 기기 장부에 1001번이 없어도 login.html 로 튕기지 않음')
        AFTER = json.loads(P.evaluate("()=>localStorage.getItem('lux_terminal_v1')"))
        row = [m for m in AFTER['members'] if m['id'] == 1001]
        ck(len(row) == 1 and row[0].get('code') == 'L1001' and row[0].get('gno') == 'L01' and row[0].get('off') is False and row[0].get('adm') is False,
           'L6 장부에 {id:1001, code:L1001, gno:L01} 한 줄 생김 %s' % (row and {k: row[0].get(k) for k in ('id', 'code', 'gno', 'name')}))
        ck(P.evaluate("()=>Lux.check(JSON.parse(localStorage.getItem('lux_terminal_v1')))") is True, 'L6 진짜 Lux.check 통과')
        who = P.inner_text('#who')
        ck(who.startswith('L01') and 'L1001' not in who and not re.match(r'L001', who), 'L6 머리글 칩은 L01 (L1001·L001 아님): %r' % who)
        same = lambda a, k: json.dumps(AFTER[a] if k is None else AFTER[a][k], sort_keys=True) == json.dumps(BEFORE[a] if k is None else BEFORE[a][k], sort_keys=True)
        ck(AFTER['members'][:len(BEFORE['members'])] == BEFORE['members'] and len(AFTER['members']) == len(BEFORE['members']) + 1, 'L6 L001~L005 회원 줄 그대로 · 한 줄만 늘어남')
        ck(same('ex', 'led') and same('lux', 'tx') and same('pin', None) and same('ex', 'cfg') and same('ex', 'conv') and same('ex', 'pos'), 'L6 ex.led·lux.tx·pin·cfg·conv·pos 그대로(깊은 비교)')
        bal = P.evaluate("()=>Lux.bal(app.S,1001)+'|'+Lux.exBal(app.S,1001,'spot','tUSDT')")
        ck(bal == '0|0', 'L6 새 회원 잔액 0 %s' % bal)
        ALLERR += P.errs
        ALLLOG += P.logs
        ck(not P.errs, 'L6 화면 오류 없음 %s' % P.errs)
        # 같은 장부로 다시 열어도 한 줄만(중복 없음)
        P.reload()
        P.wait_for_function("()=>{const w=document.getElementById('who');return !!w&&w.textContent.trim().length>0}", timeout=10000)
        P.wait_for_timeout(500)
        ck(P.evaluate("()=>app.S.members.filter(m=>m.id===1001).length") == 1, 'L6 다시 열어도 1001 은 한 줄')
        cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- L5·L6: 대기 → 승인됨 → [다시 확인] → main.html, 그 기기 장부에' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    # ---------- L7: 구글 세션 없음 + 장부에 없는 번호 → 지금처럼 login.html ----------
    try:
        cx, P = ctx(b, nog=True)
        P.goto(U + 'login.html')
        P.wait_for_function("()=>!!localStorage.getItem('lux_terminal_v1')", timeout=5000)
        P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1001,at:Date.now()}))")
        P.goto(U + 'main.html')
        P.wait_for_function("()=>location.pathname.endsWith('login.html')", timeout=8000)
        ck(P.evaluate("()=>sessionStorage.getItem('lux_login')") is None, 'L7 구글 세션 없음 + 장부에 없는 1001 → login.html 로 나가고 로그인 표시 지움')
        ck(P.evaluate("()=>!JSON.parse(localStorage.getItem('lux_terminal_v1')).members.some(m=>m.id===1001)"), 'L7 장부에 1001 을 넣지 않음')
        cx.close()
        # 구글 세션은 있는데 서버가 다른 번호라고 하면 넣지 않음
        cx, P = ctx(b, me='m2')
        P.goto(U + 'login.html')
        P.wait_for_function("()=>!!localStorage.getItem('lux_terminal_v1')", timeout=5000)
        P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1001,at:Date.now()}))")
        P.goto(U + 'main.html')
        P.wait_for_function("()=>location.pathname.endsWith('login.html')", timeout=8000)
        ck(P.evaluate("()=>!JSON.parse(localStorage.getItem('lux_terminal_v1')).members.some(m=>m.id===1001)"), 'L7 서버가 확인한 번호(2)와 다르면 1001 을 넣지 않고 login.html 로')
        cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- L7: 구글 세션 없음 + 장부에 없는 번호 → 지금처럼 login.html ----' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    # ---------- §7-6: L001 과 L01(1001) 이 한 장부에 같이 있을 때 표시가 섞이지 않음 ----------
    try:
        cx, P = ctx(b, nog=True, ledger=True)
        P.goto(U + 'login.html')
        P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1001,at:Date.now()}))")
        P.goto(U + 'history.html')
        P.wait_for_function("()=>document.getElementById('hl').textContent.trim().length>0", timeout=10000)
        hl = P.inner_text('#hl')
        ck(P.inner_text('#who').startswith('L01') and 'L1001' not in P.inner_text('#who'), '번호 규칙: 1001 회원 머리글 = L01')
        ck('보냄 · L001 ' in hl.replace('\n', ' ') and '보냄 · L002 ' in hl.replace('\n', ' ') and 'L1001' not in hl, '번호 규칙: 1001 회원 내역의 상대는 L001·L002 로 따로 보임 (L1001 없음)')
        ck('받음 · L001' in hl.replace('\n', ' '), '번호 규칙: 받은 줄의 상대 L001 (관리자)')
        P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))")
        P.goto(U + 'history.html')
        P.wait_for_function("()=>document.getElementById('hl').textContent.trim().length>0", timeout=10000)
        hl1 = P.inner_text('#hl').replace('\n', ' ')
        ck('받음 · L01 ' in hl1 and 'L1001' not in hl1 and 'L001 새' not in hl1, '번호 규칙: 관리자 L001 의 내역에서 상대는 L01 새 회원 (L1001·L001 로 안 보임)')
        ALLERR += P.errs
        ALLLOG += P.logs
        cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- §7-6: L001 과 L01(1001) 이 한 장부에 같이 있을 때 표시가 섞이지 ' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    # ---------- §7-6: 코드 로그인 거부 ----------
    try:
        def code_try(P, c, pw='0000'):
            if P.url.startswith(U):
                P.evaluate("()=>sessionStorage.removeItem('lux_login')")
            P.goto(U + 'login.html')
            P.wait_for_selector('#c', timeout=4000)
            P.fill('#c', c)
            P.fill('#p', pw)
            P.click('#go')
            P.wait_for_function("()=>location.pathname.endsWith('main.html')||document.querySelector('#err').innerText.length>0", timeout=8000)
            return 'main.html' in P.url, P.inner_text('#err') if 'login.html' in P.url else ''

        for tag, led in (('1001 이 장부에 있는 기기', True), ('1001 이 장부에 없는 기기', False)):
            cx, P = ctx(b, nog=True, ledger=led)
            for c in ('L01', 'l01', 'L1001', 'L99'):
                went, err = code_try(P, c)
                ck(not went and 'Google' in err and P.evaluate("()=>sessionStorage.getItem('lux_login')") is None, '코드 로그인 거부 (%s) %s + 0000 → %s' % (tag, c, err))
            went, err = code_try(P, 'L001', '0000')
            ck(not went and 'Google' in err, '코드 로그인: L001(관리자) 은 그대로 거부 (%s)' % tag)
            went, err = code_try(P, 'L002', '1111')
            ck(not went and '맞지 않습니다' in err, '코드 로그인: L002 틀린 비밀번호는 그대로 거부 (%s): %s' % (tag, err))
            went, err = code_try(P, 'L002', '0000')
            ck(went, '코드 로그인: L002 + 0000 은 그대로 들어감 (%s)' % tag)
            # 꺼진 회원(off:true)은 코드로 못 들어감 (12-24 주군: L002~L005 끄기)
            P.evaluate("()=>{const S=JSON.parse(localStorage.getItem('lux_terminal_v1'));S.members.find(m=>m.id===3).off=true;localStorage.setItem('lux_terminal_v1',JSON.stringify(S))}")
            went, err = code_try(P, 'L003', '0000')
            ck(not went and '정지' in err and P.evaluate("()=>sessionStorage.getItem('lux_login')") is None, '코드 로그인: 꺼진 L003 은 거부 (%s): %s' % (tag, err))
            went, err = code_try(P, 'L003', '1111')
            ck(not went and '정지' in err, '코드 로그인: 꺼진 L003 은 틀린 비밀번호여도 같은 "정지" 안내 (%s): %s' % (tag, err))
            went, err = code_try(P, 'L002', '0000')
            ck(went, '코드 로그인: 꺼지지 않은 L002 는 그대로 들어감 (%s)' % tag)
            # 0000 초기화
            P.evaluate("()=>sessionStorage.removeItem('lux_login')")
            P.goto(U + 'login.html')
            P.wait_for_selector('#c', timeout=4000)
            dlg = []
            P.on('dialog', lambda d: (dlg.append(d.message), d.dismiss()))
            P.evaluate("()=>{document.getElementById('rst').open=true}")
            P.fill('#rc', 'L01')
            P.click('#rb')
            P.wait_for_function("()=>document.querySelector('#rmsg').innerText.length>0", timeout=4000)
            ck('Google' in P.inner_text('#rmsg') and not dlg, '0000 초기화: L01 거부, 확인 창 없음 (%s): %s' % (tag, P.inner_text('#rmsg')))
            P.fill('#rc', 'L1001')
            P.click('#rb')
            P.wait_for_timeout(300)
            ck('Google' in P.inner_text('#rmsg') and not dlg, '0000 초기화: L1001 도 거부 (%s)' % tag)
            ALLERR += P.errs
            cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- §7-6: 코드 로그인 거부 ----------' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    # ---------- 서버 장부 모드(srvApp): 서버가 준 장부로 번호 표시 ----------
    try:
        ST['srv'] = 'full'
        cx, P = ctx(b, me='m1001', srvmode=True)
        P.goto(U + 'main.html')
        P.wait_for_function("()=>{const w=document.getElementById('who');return !!w&&w.textContent.trim().length>0}", timeout=10000)
        w = P.inner_text('#who')
        ck(w.startswith('L01') and 'L1001' not in w, '서버 장부 모드: 장부에 gno L01 이 있으면 머리글 L01 (%r)' % w)
        ck(P.evaluate("()=>location.pathname.endsWith('main.html')"), '서버 장부 모드: main.html 에 머물러 있음')
        ALLERR += P.errs
        cx.close()
        ST['srv'] = 'nomember'
        cx, P = ctx(b, me='m1001', srvmode=True)
        P.goto(U + 'main.html')
        P.wait_for_timeout(3500)
        w = P.inner_text('#who') if P.query_selector('#who') else ''
        print('  (조사) 서버 장부 모드 + 서버 장부에 자기 번호가 없을 때: 주소=%s · 머리글=%r · 화면 오류=%s' % (P.url.rsplit('/', 1)[-1], w, P.errs[:1]), flush=True)
        ck(P.evaluate("()=>location.pathname.endsWith('main.html')") and w.startswith('L1001'), '서버 장부 모드: 장부에 자기 번호가 없으면 지금 동작 그대로(내부 번호 L1001 로 보이고 나가지 않음)')
        cx.close()
        # 승인 직후 새 회원(L01) 화면: 서버 장부의 기본 코인 10,000 LUX 가 보임
        ST['srv'] = 'grant'
        cx, P = ctx(b, me='m1001', srvmode=True)
        P.goto(U + 'wallet.html')
        P.wait_for_function("()=>{const w=document.getElementById('who');return !!w&&w.textContent.trim().length>0}", timeout=10000)
        P.wait_for_timeout(800)
        bal = P.evaluate("()=>Lux.bal(app.S,1001)")
        body = P.inner_text('body')
        ck(bal == 10000 and '10,000' in body and P.inner_text('#who').startswith('L01'), '지급 뒤 새 회원 L01 지갑 화면: 10,000 LUX 보임 (bal=%s)' % bal)
        ck(P.evaluate("()=>localStorage.getItem('lux_terminal_v1')") is None, '지급 뒤 화면: 브라우저 장부에 쓰지 않음(서버 장부 모드)')
        ck(not P.errs, '지급 뒤 화면 오류 없음 %s' % P.errs)
        P.screenshot(path=os.path.join(SHOTS, 'join_grant_wallet_pc.png'), full_page=True)
        cx.close()
        cx, P = ctx(b, 390, 844, me='m1001', srvmode=True)
        P.goto(U + 'wallet.html')
        P.wait_for_function("()=>{const w=document.getElementById('who');return !!w&&w.textContent.trim().length>0}", timeout=10000)
        P.wait_for_timeout(800)
        ck('10,000' in P.inner_text('body') and P.evaluate("()=>document.documentElement.scrollWidth<=innerWidth+1"), '지급 뒤 휴대폰 지갑: 10,000 LUX 보임, 가로 넘침 없음')
        P.screenshot(path=os.path.join(SHOTS, 'join_grant_wallet_phone.png'), full_page=True)
        ALLERR += P.errs
        ST.pop('srv', None)
        cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- 서버 장부 모드(srvApp): 서버가 준 장부로 번호 표시 ----------' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    # ---------- L8: 지킴 ----------
    try:
        ck(all(h.startswith('localhost:') or h == 'bkhnpuymukgsdkbhtnlm.supabase.co' or h == 'api.bybit.com' for h in HOSTS), 'L8 요청 주소는 localhost·supabase·api.bybit.com 뿐: %s' % sorted(HOSTS))
        cx, P = ctx(b)
        P.goto(U + 'login.html')
        wait_wait(P)
        ks = P.evaluate("()=>Object.keys(localStorage).concat(Object.keys(sessionStorage))")
        ck(all(k.startswith('lux_') for k in ks), 'L8 저장 키는 모두 lux_ 로 시작: %s' % sorted(ks))
        dump = P.evaluate("()=>JSON.stringify(localStorage)+JSON.stringify(sessionStorage)")
        ck(FAKE_MAIL not in dump and 'Bearer' not in dump and 'FAKE' not in dump.replace('lux_fake', ''), 'L8 저장소에 메일 전체·Bearer 없음')
        ALLLOG += P.logs
        ck(not any(('Bearer' in t) or FAKE_MAIL in t or re.search(r'[A-Za-z0-9._-]{3,}@[A-Za-z0-9.-]+\.[a-z]+', t) for t in ALLLOG), 'L8 console 에 메일·토큰 없음 (로그 %d줄)' % len(ALLLOG))
        ck(not ALLERR, '페이지 오류 없음 %s' % ALLERR[:3])
        cx.close()
    except Exception as e:
        ck(False, '구간 예외: ' + '# ---------- L8: 지킴 ----------' + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:120])

    b.close()

if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
for i, f in enumerate(FAILS, 1):
    print('%2d. %s' % (i, f[:170]))
sys.exit(1 if bad else 0)
