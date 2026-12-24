# test/e2e38.py — 관리자 화면: 구글 로그인 승인 대기 칸(#jqc) + 새 회원 번호(L01) 표시 (계획서 plan-google-approve §5-2·§4-5·§7-3·§7-6)
# 실행: python test/e2e38.py   (시험 서버 8801 을 스스로 띄우고 끝에 그것만 끈다. 5005·8005·9005·8765·8768·8792·8794·8797·8799 는 쓰지 않는다)
# 가짜: LuxAuth(route, 구글 관리자), supabase rpc(route, 서버 답 모양은 SQL lux_27 기준), Bybit 시세(route).
# 가짜 메일은 이 파일 안에만 있다(관리자 화면에는 보이지만 console·저장소에는 없어야 한다).
import sys, os, json, re, time, subprocess, socket
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get('LUX_PORT', '8801'))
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

# ---- 자료: 엔진 + lux_srv.memberRow 로 장부를 만든다 (관리자 PIN 은 7777 — 0000 이면 비밀번호 바꾸기 화면이 뜬다) ----
GEN = r"""
const R = %(root)s;
const L = require(R + '/lux_engine.js'), V = require(R + '/lux_srv.js');
const cp = x => JSON.parse(JSON.stringify(x));
(async () => {
  const B = L.seed();
  B.pin[1] = await L.hashPin(1, '7777');
  B.saved = Date.now();
  const W = cp(B);
  const mr = V.memberRow || ((n, name) => ({ id: 1000 + n, code: 'L' + (1000 + n), gno: 'L' + String(n).padStart(2, '0'), name, off: false, adm: false, joined: '2026-12-23' }));
  W.members.push(mr(1, '새 회원'));
  L.credit(W, 1001, 1000, '시험'); L.send(W, 1001, L.addr(1), 10, '관리자에게'); L.credit(W, 1, 50, '시험'); L.send(W, 1, L.addr(1001), 5, '새 회원에게');
  if (!L.check(W)) throw new Error('시험 장부 check 실패');
  W.saved = Date.now();
  console.log(JSON.stringify({ BASE: B, W1001: W }));
})();
""" % {'root': json.dumps(ROOT.replace('\\', '/'))}
G = json.loads(subprocess.run(['node', '-'], input=GEN, capture_output=True, text=True, encoding='utf-8', check=True).stdout)

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
# 가짜 LuxAuth: 구글 관리자. localStorage lux_fake_nogoogle=1 이면 구글 세션 없음.
AUTH_JS = """const LuxAuth=(()=>{const g=()=>localStorage.getItem('lux_fake_nogoogle')!=='1';
return{SB:'https://bkhnpuymukgsdkbhtnlm.supabase.co',KEY:'lux_auth_v1',session:()=>g()?{uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}:null,
headers:async()=>{if(!g()){const e=new Error('x');e.code='auth';throw e}return{apikey:'k',authorization:'Bearer FAKE'}},
me:async()=>g()?({ok:true,member:{id:1,code:'L001',name:'관리자'},adm:true,aal:'aal1',needAal2:false}):({ok:false,member:null,adm:false,code:'auth'}),
factors:async()=>[],mfaVerify:async()=>({ok:false}),enroll:async()=>({}),enrollVerify:async()=>({ok:false}),
safeNext:x=>typeof x==='string'&&/^[a-z0-9_]+\\.html$/i.test(x)?x:'main.html',start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{}}})();"""

JS = {}          # 서버 승인 상태
CALLS = []
HOSTS = set()
M_ALPHA = 'zz-alpha@example.test'
M_BEE = 'zz-bee@example.test'
M_CEE = 'zz-cee@example.test'
M_LINK = 'zz-linked@example.test'
M_ADMIN = 'zz-admin@example.test'


def iso(off=0):
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - off))


def fresh(next_gno=1, linked_extra=None, mode='ok', err=None):
    JS.clear()
    JS['rows'] = [
        {'uid': 'uid-aaa', 'st': 'wait', 'email': M_ALPHA, 'name': 'Alpha Kim', 'at': iso(600), 'seen': iso(60), 'tries': 1, 'member': None, 'how': None, 'done_at': None, 'done_by': None},
        {'uid': 'uid-bbb', 'st': 'wait', 'email': M_BEE, 'name': 'Bee <img id="xss" src=x>', 'at': iso(300), 'seen': iso(30), 'tries': 2, 'member': None, 'how': None, 'done_at': None, 'done_by': None},
        {'uid': 'uid-ccc', 'st': 'no', 'email': M_CEE, 'name': 'Cee', 'at': iso(9000), 'seen': iso(8000), 'tries': 1, 'member': None, 'how': None, 'done_at': iso(8000), 'done_by': 'adm L001'},
    ]
    JS['linked'] = [{'id': 1, 'adm': True, 'off': False, 'email': M_ADMIN, 'name': '관리자', 'gno': None, 'no': 'L001'}] + (linked_extra or [])
    JS['next'] = next_gno
    JS['log'] = []
    JS['mode'] = mode
    JS['err'] = err


def srv_rpc(fn, body):
    """서버 승인 함수 흉내 (SQL lux_27 의 답 모양)"""
    if JS.get('mode') == '404' and fn.startswith('lux_adm_join'):
        return 404, {'message': 'fake'}
    if fn == 'lux_adm_join_list':
        rows = [r for r in JS['rows'] if r['st'] == 'wait' or body.get('p_all')]
        return 200, {'ok': True, 'now': iso(), 'rows': rows, 'linked': JS['linked'], 'next_gno': JS['next'], 'log': JS['log'] if body.get('p_all') else []}
    if fn in ('lux_adm_join_ok', 'lux_adm_join_no'):
        if JS.get('err'):
            return 200, {'ok': False, 'err': JS['err']}
        r = next((x for x in JS['rows'] if x['uid'] == body.get('p_user')), None)
        if not r:
            return 200, {'ok': False, 'err': 'no_req'}
        if fn == 'lux_adm_join_no':
            r['st'] = 'no'
            r['done_at'] = iso()
            JS['log'].insert(0, {'at': iso(), 'act': 'no', 'member': None, 'hint': 'zz…@example.test', 'by': 'adm L001'})
            return 200, {'ok': True}
        if body.get('p_new'):
            nn = body['p_member']
            mid = 1000 + nn
            gno = 'L%02d' % nn
            nm = (body.get('p_name') or gno)[:20]
            JS['linked'].append({'id': mid, 'adm': False, 'off': False, 'email': r['email'], 'name': nm, 'gno': gno, 'no': gno})
            JS['next'] = max(JS['next'], nn + 1)
            r.update(st='ok', member=mid, how='new', done_at=iso(), done_by='adm L001')
            paid = any(g['act'] == 'ok_new' and g.get('uid') == r['uid'] for g in JS['log'])
            JS['log'].insert(0, {'at': iso(), 'act': 'ok_new', 'member': mid, 'hint': 'zz…@example.test', 'by': 'adm L001', 'uid': r['uid']})
            return 200, {'ok': True, 'member': mid, 'no': gno, 'name': nm, 'how': 'new', 'lux': 0 if paid else 10000}
        mid = body['p_member']
        JS['linked'].append({'id': mid, 'adm': False, 'off': False, 'email': r['email'], 'name': '시험 회원 %d' % mid, 'gno': None, 'no': 'L%03d' % mid})
        r.update(st='ok', member=mid, how='link', done_at=iso(), done_by='adm L001')
        JS['log'].insert(0, {'at': iso(), 'act': 'ok_link', 'member': mid, 'hint': 'zz…@example.test', 'by': 'adm L001'})
        return 200, {'ok': True, 'member': mid, 'no': 'L%03d' % mid, 'name': '시험 회원 %d' % mid, 'how': 'link'}
    return None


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
        if SRVMODE[0]:
            return J({'ok': True, 'c': 1, 's': 1, 'on': True, 'sp': True, 'at': iso(), 'q': 1, 'mq': 0, 'now': iso()})
        return J({'ok': True, 'c': 1, 's': 1, 'on': False, 'sp': False, 'at': '2026-12-01T00:00:00Z', 'q': 1, 'mq': 1, 'now': iso()})
    if fn == 'lux_s_get':
        sig = 'sig-srv'
        if body.get('p_sig') == sig:
            return J({'ok': True, 'same': True, 'sig': sig, 'ver': 3, 'at': iso()})
        return J({'ok': True, 'same': False, 'sig': sig, 'ver': 3, 'at': iso(), 'member': 1, 'adm': True, 's': G['W1001']})
    if fn == 'lux_adm_get':
        return J({'ok': True, 'none': True})
    if fn == 'lux_adm_fauto':
        return J({'ok': True})
    r = srv_rpc(fn, body)
    if r:
        return J(r[1], r[0])
    return J({'message': 'fake'}, 404)


SRVMODE = [False]


def ctx(b, w=1280, h=900, ledger='base', nog=False, srvmode=False):
    SRVMODE[0] = srvmode
    cx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, locale='ko-KR')
    js = "if(!sessionStorage.getItem('lux_login'))sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}));"
    if nog:
        js += "localStorage.setItem('lux_fake_nogoogle','1');"
    if ledger and not srvmode:
        js += "if(!localStorage.getItem('lux_terminal_v1'))localStorage.setItem('lux_terminal_v1',%s);" % json.dumps(json.dumps(G['W1001' if ledger == 'w1001' else 'BASE']))
    if srvmode:
        js += "localStorage.setItem('lux_srv_mode',%s);" % json.dumps(json.dumps({'v': 3, 'on': True, 'sp': True, 'at': None, 'q': 1, 'mq': 0, 'c': 1, 's': 1, 'okAt': 0, 'chk': int(time.time() * 1000)}))
    cx.add_init_script(js)
    cx.route('**/*', handler)
    P = cx.new_page()
    P.set_default_timeout(7000)
    P.errs = []
    P.logs = []
    P.dlg = []
    P.acc = [True]
    P.on('pageerror', lambda e: P.errs.append(str(e)[:160]))
    P.on('console', lambda m: P.logs.append(m.text))

    def on_dialog(d):
        P.dlg.append(d.message)
        d.accept() if P.acc[0] else d.dismiss()
    P.on('dialog', on_dialog)
    return cx, P


def enter(P, wait_rows=True):
    P.goto(U + 'admin.html')
    P.wait_for_selector('#ml tr', state='attached')
    P.evaluate("()=>{const d=document.getElementById('jq-logd');if(d)d.open=true}")
    if wait_rows:
        P.wait_for_function("()=>document.querySelectorAll('#jq-tb tr').length>0")


def calls_of(fn):
    return [c for c in CALLS if c[0] == fn]


def members(P):
    return P.evaluate("()=>app.S.members.map(m=>({id:m.id,code:m.code,gno:m.gno,name:m.name}))")


def other_state(P):
    return P.evaluate("()=>JSON.stringify([app.S.ex,app.S.lux.tx,app.S.pin])")


def other_state_notx(P):
    return P.evaluate("()=>JSON.stringify([app.S.ex,app.S.pin])")


def wait_toast(P, word):
    P.wait_for_function("w=>{const t=document.getElementById('toast');return !t.hidden&&t.textContent.includes(w)}", arg=word)


ALLERR = []
ALLLOG = []


def run(name, fn, b):
    if os.environ.get('LUX_ONLY') and os.environ['LUX_ONLY'] != name:
        return
    try:
        fn(b)
    except Exception as e:
        ck(False, '구간 예외: ' + name + ' — ' + type(e).__name__ + ' ' + str(e).replace(chr(10), ' ')[:140])


def keep(P):
    ALLERR.extend(P.errs)
    ALLLOG.extend(P.logs)


# ---------------------------------------------------------------- A1
def t_a1(b):
    fresh()
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    first = P.evaluate("()=>{const c=document.querySelector('.msec[data-sec=\"member\"]>.card');return c&&c.id}")
    ck(first == 'jqc', 'A1 #jqc 카드가 [회원·지갑] 맨 위 카드 (%s)' % first)
    js = calls_of('lux_adm_join_list')
    ck(len(js) >= 1 and js[0][2].get('authorization') == 'Bearer FAKE' and js[0][1] == {'p_all': True}, 'A1 lux_adm_join_list 를 Bearer 로 부름, p_all:true (%d번)' % len(js))
    t = P.inner_text('#jq-tb')
    ck(M_ALPHA in t and M_BEE in t and 'Alpha Kim' in t, 'A1 대기 줄에 메일·이름이 보임')
    ck(P.locator('#jq-tb tr').count() == 2, 'A1 대기 줄 2개 (%d)' % P.locator('#jq-tb tr').count())
    ck(re.search(r'\d\d', t) is not None, 'A1 신청 시각이 보임')
    ck(P.evaluate("()=>!document.getElementById('xss')") and 'img' in P.inner_text('#jq-tb'), 'A1 이름의 태그는 글자로만 보이고 요소가 되지 않음(E 이스케이프)')
    badge = P.evaluate("()=>{const e=document.getElementById('jq-badge');return e?{h:e.hidden,t:e.textContent}:null}")
    ck(badge is not None and not badge['h'] and badge['t'].strip() == '2', '메뉴 배지 = 대기 수 2 (%s)' % badge)
    ck(M_CEE in P.inner_text('#jq-done'), 'A1 처리됨 목록에 거절 줄이 보임')
    ck(P.locator('#jq-done button[data-jnew]').count() == 1 and P.locator('#jq-done button[data-jlink]').count() == 1, 'A1 거절 줄에 (가)(나) 단추가 다시 보임')
    ck(P.locator('#jq-tb [data-jnew]').count() == 2 and P.locator('#jq-tb [data-jlink]').count() == 2 and P.locator('#jq-tb [data-jno]').count() == 2, 'A1 줄마다 (가)(나)(다) 단추')
    # (가) 제안 번호: 서버 next_gno=1, 장부에 구글 번호 없음 → L01
    ck('L01' in P.inner_text('#jq-tb [data-jnew]'), 'A1 (가) 단추 글에 새 번호 L01 (%s)' % P.inner_text('#jq-tb [data-jnew]'))
    # (나) 선택칸: 관리자·연결된 회원 빼고
    opts = P.evaluate("()=>[...document.querySelector('#jq-tb [data-jsel]').options].map(o=>o.textContent.trim())")
    ck(any(o.startswith('L003') for o in opts) and not any(o.startswith('L001') for o in opts), 'A1 (나) 선택칸: L003 있고 관리자 L001 없음 %s' % opts)
    P.screenshot(path=os.path.join(SHOTS, 'adm_join_pc.png'), full_page=True)
    keep(P)
    cx.close()
    cx, P = ctx(b, 390, 844)
    enter(P)
    ck(P.evaluate("()=>document.documentElement.scrollWidth<=innerWidth+1"), 'A1 휴대폰 폭(390): 페이지가 가로로 넘치지 않음')
    r = P.evaluate("()=>{const e=document.getElementById('jqc').getBoundingClientRect();return[e.left,e.right,innerWidth]}")
    ck(r[0] >= 0 and r[1] <= r[2] + 1, 'A1 휴대폰: #jqc 카드가 화면 안 %s' % r)
    P.screenshot(path=os.path.join(SHOTS, 'adm_join_phone.png'), full_page=True)
    keep(P)
    cx.close()


# ---------------------------------------------------------------- A2·A3
def t_a2(b):
    fresh()
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    before = other_state_notx(P)
    tx0 = P.evaluate("()=>JSON.stringify(app.S.lux.tx)")
    bal0 = P.evaluate("()=>JSON.stringify(app.S.members.map(m=>Lux.bal(app.S,m.id)))")
    mem0 = members(P)
    P.fill('#jq-tb [data-jname="uid-aaa"]', '새 이름')
    P.dlg.clear()
    P.click('#jq-tb [data-jnew="uid-aaa"]')
    P.wait_for_function("()=>app.S.members.some(m=>m.id===1001)")
    ok = calls_of('lux_adm_join_ok')
    ck(len(P.dlg) == 1 and M_ALPHA in P.dlg[0] and 'L01' in P.dlg[0], 'A2 (가) 확인 창 정확히 1번, 메일·L01 이 들어 있음 (%d번)' % len(P.dlg))
    ck(len(ok) == 1 and ok[0][1] == {'p_user': 'uid-aaa', 'p_member': 1, 'p_new': True, 'p_name': '새 이름'}, 'A2 lux_adm_join_ok 몸통 %s' % (ok[0][1] if ok else None))
    ck(ok and ok[0][2].get('authorization') == 'Bearer FAKE', 'A2 Bearer 로 보냄')
    mm = members(P)
    r = [m for m in mm if m['id'] == 1001]
    ck(len(r) == 1 and r[0]['gno'] == 'L01' and r[0]['name'] == '새 이름' and r[0]['code'] == 'L1001', 'A2 이 브라우저 장부에 id 1001 / gno L01 / 이름 같음 %s' % r)
    ck([m for m in mm if m['id'] != 1001] == mem0, 'A2 L001~L005 줄은 그대로')
    ck(other_state_notx(P) == before, 'A2 ex·pin 그대로')
    ck('10,000 LUX' in P.dlg[0], 'A2 확인 창에 기본 코인 10,000 LUX 지급 안내')
    P.wait_for_function("()=>app.S.lux.tx.some(t=>t.to===1001)")
    g = P.evaluate("()=>{const t=app.S.lux.tx.filter(t=>t.to===1001);return {n:t.length,amt:t[0].amt,from:t[0].from,st:t[0].st,memo:t[0].memo,addr:t[0].addr===Lux.addr(1001),bal:Lux.bal(app.S,1001),chk:Lux.check(app.S)}}")
    ck(g['n'] == 1 and g['amt'] == 10000 and g['from'] == 0 and g['st'] == 'done' and g['memo'] == '시험용 지급' and g['addr'] and g['bal'] == 10000 and g['chk'] is True, 'A2 이 브라우저 장부에도 10,000 LUX 한 줄(회사→1001), 잔액 10,000, check 통과 %s' % g)
    ck(P.evaluate("t=>JSON.stringify(app.S.lux.tx.slice(0,JSON.parse(t).length))", tx0) == tx0, 'A2 예전 lux.tx 줄은 그대로')
    ck(P.evaluate("()=>JSON.stringify(app.S.members.filter(m=>m.id!==1001).map(m=>Lux.bal(app.S,m.id)))") == bal0, 'A2 기존 회원 잔액 그대로')
    ck('10,000 LUX' in P.inner_text('#toast'), 'A2 안내 글에 10,000 LUX: ' + P.inner_text('#toast'))
    ml = P.inner_text('#ml')
    ck('L01' in ml and 'L1001' not in ml and 'L001' in ml, 'A2 #ml 에 L01 이 보이고 L1001 은 안 보임, L001 그대로')
    ck(M_ALPHA in P.evaluate("()=>[...document.querySelectorAll('#ml tr')].find(t=>t.textContent.includes('새 이름')).textContent"), 'A2 #ml 의 새 회원 줄에 구글 메일')
    # 다음 제안은 L02
    P.wait_for_function("()=>document.querySelectorAll('#jq-tb tr').length===1")
    ck('L02' in P.inner_text('#jq-tb [data-jnew]'), 'A2 다음 (가) 제안은 L02 (%s)' % P.inner_text('#jq-tb [data-jnew]'))
    ck(P.locator('#jq-done').inner_text().count(M_ALPHA) == 1, 'A2 처리됨 목록에 승인 줄')
    ck(P.inner_text('#jq-badge').strip() == '1', 'A2 배지 1')
    keep(P)
    cx.close()


def t_a3(b):
    fresh()
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    mem0 = members(P)
    P.acc[0] = False
    P.dlg.clear()
    P.click('#jq-tb [data-jnew="uid-aaa"]')
    P.wait_for_timeout(500)
    ck(len(P.dlg) == 1, 'A3 (가) 확인 창 1번 (%d)' % len(P.dlg))
    ck(len(calls_of('lux_adm_join_ok')) == 0, 'A3 취소 → 서버 호출 0')
    ck(members(P) == mem0, 'A3 장부 그대로')
    P.dlg.clear()
    P.click('#jq-tb [data-jlink="uid-aaa"]')
    P.click('#jq-tb [data-jno="uid-aaa"]')
    P.wait_for_timeout(400)
    ck(len(P.dlg) == 2 and len(calls_of('lux_adm_join_ok')) == 0 and len(calls_of('lux_adm_join_no')) == 0, 'A3 (나)(다)도 취소하면 서버 호출 0, 확인 창은 단추마다 1번씩')
    keep(P)
    cx.close()


# ---------------------------------------------------------------- A4
def t_a4(b):
    fresh()
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    mem0 = members(P)
    before = other_state(P)
    P.select_option('#jq-tb [data-jsel="uid-aaa"]', value='3')
    P.dlg.clear()
    P.click('#jq-tb [data-jlink="uid-aaa"]')
    P.wait_for_function("()=>document.querySelectorAll('#jq-tb tr').length===1")
    ok = calls_of('lux_adm_join_ok')
    ck(len(P.dlg) == 1 and 'L003' in P.dlg[0] and M_ALPHA in P.dlg[0], 'A4 (나) 확인 창 1번, L003·메일 (%s)' % (P.dlg[0][:60].replace('\n', ' ') if P.dlg else ''))
    ck(len(ok) == 1 and ok[0][1] == {'p_user': 'uid-aaa', 'p_member': 3, 'p_new': False, 'p_name': None}, 'A4 몸통 p_new:false p_member:3 p_name:null %s' % (ok[0][1] if ok else None))
    ck(members(P) == mem0 and other_state(P) == before, 'A4 장부 그대로')
    ck(M_ALPHA in P.evaluate("()=>[...document.querySelectorAll('#ml tr')].find(t=>t.textContent.includes('L003')).textContent"), 'A4 #ml L003 줄에 구글 메일')
    opts = P.evaluate("()=>[...document.querySelector('#jq-tb [data-jsel]').options].map(o=>o.textContent.trim())")
    ck(not any(o.startswith('L003') for o in opts), 'A4 연결된 L003 은 선택칸에서 빠짐')
    keep(P)
    cx.close()


# ---------------------------------------------------------------- A5
def t_a5(b):
    fresh()
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    P.dlg.clear()
    P.click('#jq-tb [data-jno="uid-aaa"]')
    P.wait_for_function("()=>document.querySelectorAll('#jq-tb tr').length===1")
    no = calls_of('lux_adm_join_no')
    ck(len(P.dlg) == 1 and M_ALPHA in P.dlg[0], 'A5 (다) 확인 창 1번')
    ck(len(no) == 1 and no[0][1] == {'p_user': 'uid-aaa'}, 'A5 lux_adm_join_no 몸통 %s' % (no[0][1] if no else None))
    ck(M_ALPHA not in P.inner_text('#jq-tb') and M_ALPHA in P.inner_text('#jq-done'), 'A5 다시 읽으니 대기 줄 사라지고 처리됨 목록에 거절로 보임')
    ck(P.locator('#jq-done [data-jnew="uid-aaa"]').count() == 1, 'A5 거절된 줄에서 다시 (가) 승인 가능')
    # 다시 승인(나): 거절 줄 → L004
    P.select_option('#jq-done [data-jsel="uid-aaa"]', value='4')
    P.click('#jq-done [data-jlink="uid-aaa"]')
    P.wait_for_function("()=>[...document.querySelectorAll('#jq-done tr')].some(t=>t.textContent.includes('zz-alpha')&&!t.querySelector('button'))")
    ok = calls_of('lux_adm_join_ok')
    ck(len(ok) == 1 and ok[0][1]['p_user'] == 'uid-aaa' and ok[0][1]['p_member'] == 4 and ok[0][1]['p_new'] is False, 'A5 거절 뒤 다시 승인(나) 호출 %s' % (ok[0][1] if ok else None))
    ck(P.locator('#jq-log tr').count() >= 1 and '거절' in P.inner_text('#jq-log'), 'A5 처리 기록(최근)에 거절이 보임')
    keep(P)
    cx.close()


# ---------------------------------------------------------------- A6·A7·번호
def t_a6(b):
    fresh(err='id_used')
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    mem0 = members(P)
    P.click('#jq-tb [data-jnew="uid-aaa"]')
    wait_toast(P, '이미 있습니다')
    ck(len(calls_of('lux_adm_join_ok')) == 1, 'A6 서버가 id_used → 글로 안내(toast): ' + P.inner_text('#toast'))
    ck(members(P) == mem0, 'A6 장부 그대로(서버가 거절하면 넣지 않음)')
    ck(not P.errs, 'A6 화면 오류 없음 %s' % P.errs)
    keep(P)
    cx.close()


def t_a7(b):
    # 서버 next_gno=5 → L05
    fresh(next_gno=5)
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    ck('L05' in P.inner_text('#jq-tb [data-jnew]'), 'A7 서버 next_gno 5 → (가) 제안 L05 (%s)' % P.inner_text('#jq-tb [data-jnew]'))
    P.click('#jq-tb [data-jnew="uid-bbb"]')
    P.wait_for_function("()=>app.S.members.some(m=>m.id===1005)")
    ok = calls_of('lux_adm_join_ok')
    ck(len(ok) == 1 and ok[0][1]['p_member'] == 5 and ok[0][1]['p_new'] is True, 'A7 p_member 5')
    ck(any(m['gno'] == 'L05' and m['id'] == 1005 for m in members(P)), 'A7 장부에 id 1005 / L05')
    keep(P)
    cx.close()
    # 이 브라우저 장부에 L01(1001)이 이미 있고 서버 next 가 1(서버 장부엔 아직 없음) → L02
    fresh(next_gno=1)
    cx, P = ctx(b, ledger='w1001')
    enter(P)
    ck('L02' in P.inner_text('#jq-tb [data-jnew]'), 'A7 이 브라우저 장부에 L01 이 있으면 제안은 L02 (%s)' % P.inner_text('#jq-tb [data-jnew]'))
    keep(P)
    cx.close()
    # 99 를 다 씀: next_gno 100
    fresh(next_gno=100)
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    dis = P.evaluate("()=>[...document.querySelectorAll('#jq-tb [data-jnew]')].map(x=>x.disabled)")
    ck(dis and all(dis), 'A7 새 번호를 다 쓰면 (가) 단추 꺼짐 %s' % dis)
    ck('다 썼습니다' in P.inner_text('#jqc'), 'A7 다 썼다는 안내 글')
    P.dlg.clear()
    P.evaluate("()=>document.querySelector('#jq-tb [data-jnew]').click()")
    P.wait_for_timeout(300)
    ck(len(calls_of('lux_adm_join_ok')) == 0 and not P.dlg, 'A7 꺼진 단추 → 서버 호출 0·확인 창 0')
    keep(P)
    cx.close()


# ---------------------------------------------------------------- A8·A9
LINK1001 = {'id': 1001, 'adm': False, 'off': False, 'email': M_LINK, 'name': '새 회원', 'gno': 'L01', 'no': 'L01'}


def t_a8(b):
    fresh(next_gno=2, linked_extra=[dict(LINK1001)])
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    P.wait_for_function("()=>!document.getElementById('jq-miss').hidden")
    t = P.inner_text('#jq-miss')
    ck('L01' in t and '새 회원' in t and M_LINK in t and 'L1001' not in t, 'A8 #jq-miss 에 L01 · 이름 · 메일 (%s)' % t.replace('\n', ' ')[:90])
    P.dlg.clear()
    P.click('#jq-miss [data-jmiss="1001"]')
    P.wait_for_function("()=>app.S.members.some(m=>m.id===1001)")
    ck(len(P.dlg) == 1, 'A8 [넣기] 확인 창 1번')
    r = [m for m in members(P) if m['id'] == 1001]
    ck(len(r) == 1 and r[0]['gno'] == 'L01' and r[0]['code'] == 'L1001' and r[0]['name'] == '새 회원', 'A8 장부에 L01(1001) 생김 %s' % r)
    P.wait_for_function("()=>document.getElementById('jq-miss').hidden")
    ck(True, 'A8 넣은 뒤 #jq-miss 숨김')
    keep(P)
    cx.close()


def t_a9(b):
    fresh(next_gno=2, linked_extra=[dict(LINK1001)])
    del CALLS[:]
    cx, P = ctx(b)
    enter(P)
    P.wait_for_function("()=>!document.getElementById('r1-b').disabled")
    del CALLS[:]
    P.dlg.clear()
    P.evaluate("()=>document.getElementById('r1-b').click()")
    try:
        wait_toast(P, '[넣기]를 먼저')
    except Exception:
        print('  [진단] toast=%r calls=%s dlg=%s' % (P.inner_text('#toast'), [c[0] for c in CALLS][-6:], P.dlg))
        raise
    ck(len(calls_of('lux_adm_push')) == 0 and len(P.dlg) == 0, 'A9 G7 장부에 없는 연결 회원이 있으면 올리기 막음(lux_adm_push 0, 확인 창 0)')
    ck('L01' in P.inner_text('#toast') and 'L1001' not in P.inner_text('#toast'), 'A9 안내 글에 L01: ' + P.inner_text('#toast'))
    keep(P)
    cx.close()
    # 장부에 다 있으면 막지 않고 진행(확인 창에서 번호는 L01, L1001 아님)
    fresh(next_gno=2, linked_extra=[dict(LINK1001)])
    del CALLS[:]
    cx, P = ctx(b, ledger='w1001')
    enter(P)
    P.wait_for_function("()=>!document.getElementById('r1-b').disabled")
    P.acc[0] = False
    P.dlg.clear()
    P.evaluate("()=>document.getElementById('r1-b').click()")
    P.wait_for_function("()=>true")
    for _ in range(30):
        if P.dlg:
            break
        P.wait_for_timeout(100)
    ck(len(calls_of('lux_adm_get')) >= 1 and len(P.dlg) == 1, 'A9 장부에 다 있으면 막지 않고 진행(확인 창 1번)')
    ck(P.dlg and 'L01' in P.dlg[0] and 'L1001' not in P.dlg[0], '건수 확인 글에 L01(L1001 아님)')
    ck(len(calls_of('lux_adm_push')) == 0, 'A9 취소 → lux_adm_push 0')
    keep(P)
    cx.close()


# ---------------------------------------------------------------- A10
def t_a10(b):
    fresh()
    del CALLS[:]
    cx, P = ctx(b, nog=True)
    enter(P, wait_rows=False)
    P.wait_for_timeout(800)
    ck(len(calls_of('lux_adm_join_list')) == 0, 'A10 구글 세션 없음 → 목록 호출 0')
    ck('구글 관리자 로그인' in P.inner_text('#jq-msg'), 'A10 "구글 관리자 로그인" 안내: ' + P.inner_text('#jq-msg'))
    ck(P.locator('#jq-tb tr').count() == 0 and P.locator('#jqc button[data-jnew]').count() == 0, 'A10 승인 단추 없음')
    ck(not P.errs, 'A10 화면 오류 없음 %s' % P.errs)
    # #ml 구글 칸: 구글 관리자가 아니면 빈 칸
    ck(P.locator('#ml tr').count() > 0 and P.locator('#ml [data-jg]').count() == 0, 'A10 구글 관리자 아니면 #ml 에 구글 줄 없음')
    ck(P.evaluate("()=>[...document.querySelectorAll('#ml tr')].every(t=>t.children.length===7)"), 'A10 #ml 칸 수 7 그대로(코드·이름·주소·LUX·USDT·BTC·단추)')
    keep(P)
    cx.close()
    # 서버에 함수가 없음(404)
    fresh(mode='404')
    cx, P = ctx(b)
    enter(P, wait_rows=False)
    P.wait_for_function("()=>document.getElementById('jq-msg').textContent.includes('아직 없습니다')")
    ck('서버에 승인 기능이 아직 없습니다' in P.inner_text('#jq-msg'), 'A10 404 → "서버에 승인 기능이 아직 없습니다" 안내만')
    ck(not P.errs and P.locator('#jq-tb tr').count() == 0, 'A10 404: 화면 오류 없음, 줄 없음')
    ck(P.evaluate("()=>document.getElementById('jq-badge').hidden"), 'A10 404: 배지 없음')
    keep(P)
    cx.close()


# ---------------------------------------------------------------- 번호 표시 + 구글 칸
def t_no(b):
    fresh(next_gno=2, linked_extra=[dict(LINK1001)])
    cx, P = ctx(b, ledger='w1001')
    enter(P)
    ml = P.inner_text('#ml')
    ck('L01' in ml and 'L1001' not in ml and 'L001' in ml, '번호 #ml 코드 칸: L01 (L1001 아님)')
    cells = P.evaluate("()=>Object.fromEntries([...document.querySelectorAll('#ml tr')].map(t=>[t.children[0].textContent.trim(),(t.querySelector('[data-jg]')||{textContent:''}).textContent.trim()]))")
    ck(cells.get('L01') == M_LINK, '번호 #ml 구글 칸: 연결 회원(L01)은 메일 %s' % cells.get('L01'))
    ck(cells.get('L002') == '—' and cells.get('L001') == M_ADMIN, '번호 #ml 구글 칸: 연결 없으면 —, 관리자 연결은 메일 (%s / %s)' % (cells.get('L002'), cells.get('L001')))
    th = P.inner_text('#ml').split('\n')[0]
    heads = P.evaluate("()=>[...document.querySelectorAll('#ml')[0].closest('table').tHead.rows[0].cells].map(c=>c.textContent.trim())")
    ck('구글' not in heads and len(heads) == 7 and heads[3] == 'LUX', '번호 #ml 머리글 칸 수 그대로(구글은 이름 칸 안 작은 줄) %s' % heads)
    ck(P.evaluate("()=>[...document.querySelectorAll('#ml tr')].every(t=>t.children.length===7)"), '번호 #ml 줄마다 칸 7')
    for sid in ('cm', 'pm', 'lk-m'):
        o = P.evaluate("id=>[...document.getElementById(id).options].map(o=>o.textContent.trim())", sid)
        ck(any(x.startswith('L01 ') for x in o) and not any('L1001' in x for x in o), '번호 #%s 회원 고르기 옵션: L01 새 회원 %s' % (sid, o[-2:]))
    hl = P.inner_text('#hl')
    ck('L01' in hl and 'L1001' not in hl, '번호 거래 내역(party): L01 (L1001 아님)')
    P.select_option('#pm', value='1001')
    P.acc[0] = False
    P.dlg.clear()
    P.click('#prinitb')
    P.wait_for_timeout(300)
    ck(len(P.dlg) == 1 and 'L01' in P.dlg[0] and 'L1001' not in P.dlg[0], '번호 PIN 초기화 확인 창: L01 (%s)' % (P.dlg[0][:40].replace('\n', ' ') if P.dlg else ''))
    # 자동매매 설정 보내기 안내 · 회원 연결 안내의 번호
    P.evaluate("()=>localStorage.setItem('lux_fauto',JSON.stringify({who:1001,p:'BTCUSDT',on:true}))")
    P.wait_for_function("()=>!document.getElementById('srv-fa').disabled")
    P.evaluate("()=>document.getElementById('srv-fa').click()")
    wait_toast(P, '자동매매 설정을 서버에')
    ck('L01' in P.inner_text('#toast') and 'L1001' not in P.inner_text('#toast'), '번호 자동매매 설정 안내: ' + P.inner_text('#toast'))
    # 구글 메일은 console·저장소에 없음
    dump = P.evaluate("()=>JSON.stringify(localStorage)+JSON.stringify(sessionStorage)")
    ck('example.test' not in dump, '저장소에 가짜 메일 없음')
    keep(P)
    cx.close()
    # 12-24: 꺼진 회원(L002~L005 끔)은 (나) 연결 목록에 나오지 않음
    fresh(next_gno=2)
    cx, P = ctx(b)
    enter(P)
    P.evaluate("()=>app.run(s=>{Lux.setOff(s,3,true)})")
    P.wait_for_function("()=>JSON.parse(localStorage.getItem('lux_terminal_v1')).members.find(m=>m.id===3).off===true")
    enter(P)
    o = P.evaluate("()=>[...document.querySelector('#jq-tb [data-jsel]').options].map(x=>x.value)")
    ck('3' not in o and '2' in o, '꺼진 L003 은 (나) 연결 목록에 없음, 켜진 L002 는 있음 %s' % o)
    keep(P)
    cx.close()


# ---------------------------------------------------------------- 서버 장부 모드(SRV 참)
def t_srv(b):
    fresh(next_gno=2, linked_extra=[dict(LINK1001, id=1007, gno='L07', no='L07', name='먼 회원')])
    del CALLS[:]
    cx, P = ctx(b, srvmode=True)
    P.goto(U + 'admin.html')
    P.wait_for_selector('#ml tr', state='attached')
    P.wait_for_function("()=>document.querySelectorAll('#jq-tb tr').length>0")
    ck(P.evaluate("()=>SRV()") is True, 'SRV 서버 장부 모드(SRV()==true)로 열림')
    ck(P.evaluate("()=>document.getElementById('jq-miss').hidden"), 'SRV #jq-miss 숨김(서버 장부가 이미 맡음)')
    ck('L02' in P.inner_text('#jq-tb [data-jnew]'), 'SRV (가) 제안은 서버 next_gno 로 L02 (%s)' % P.inner_text('#jq-tb [data-jnew]'))
    mem0 = P.evaluate("()=>JSON.stringify(app.S.members)")
    P.dlg.clear()
    P.click('#jq-tb [data-jnew="uid-aaa"]')
    P.wait_for_function("()=>document.getElementById('toast').textContent.includes('승인')")
    ok = calls_of('lux_adm_join_ok')
    ck(len(ok) == 1 and ok[0][1]['p_member'] == 2 and ok[0][1]['p_new'] is True, 'SRV (가) 승인 → lux_adm_join_ok p_member 2')
    ck(len(P.dlg) == 1 and '서버 장부' in P.dlg[0], 'SRV 확인 창 1번, 서버 장부에 넣는다는 글')
    ck(P.evaluate("()=>localStorage.getItem('lux_terminal_v1')") is None, 'SRV 이 브라우저 장부(lux_terminal_v1)에는 쓰지 않음')
    ck(P.evaluate("()=>JSON.stringify(app.S.members)") == mem0 and not P.errs, 'SRV 브라우저가 장부 회원 줄을 더하지 않음, 화면 오류 없음 %s' % P.errs)
    ck('서버' in P.inner_text('#toast') and '10,000 LUX' in P.inner_text('#toast'), 'SRV 안내 글(10,000 LUX 지급 포함): ' + P.inner_text('#toast'))
    ck('10,000 LUX' in P.dlg[0], 'SRV 확인 창에 10,000 LUX 지급 안내')
    keep(P)
    cx.close()


# ---------------------------------------------------------------- 지킴
def t_guard(b):
    ck(all(h.startswith('localhost:') or h == 'bkhnpuymukgsdkbhtnlm.supabase.co' or h == 'api.bybit.com' for h in HOSTS), '지킴 요청 주소는 localhost·supabase·api.bybit.com 뿐: %s' % sorted(HOSTS))
    ck(not any(('Bearer' in t) or ('example.test' in t) or re.search(r'[A-Za-z0-9._-]{3,}@[A-Za-z0-9.-]+\.[a-z]+', t) for t in ALLLOG), '지킴 console 에 메일·토큰 없음 (로그 %d줄)' % len(ALLLOG))
    ck(not ALLERR, '지킴 페이지 오류 없음 %s' % ALLERR[:3])
    src = open(os.path.join(ROOT, 'admin.html'), encoding='utf-8').read()
    ck('실거래' not in src and 'localStorage.clear' not in src, '지킴 "실거래"·localStorage.clear 없음')


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    run('A1', t_a1, b)
    run('A2', t_a2, b)
    run('A3', t_a3, b)
    run('A4', t_a4, b)
    run('A5', t_a5, b)
    run('A6', t_a6, b)
    run('A7', t_a7, b)
    run('A8', t_a8, b)
    run('A9', t_a9, b)
    run('A10', t_a10, b)
    run('번호', t_no, b)
    run('SRV', t_srv, b)
    run('지킴', t_guard, b)
    b.close()

if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
for i, f in enumerate(FAILS, 1):
    print('%2d. %s' % (i, f[:170]))
sys.exit(1 if bad else 0)
