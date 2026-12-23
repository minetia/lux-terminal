# test/e2e32.py — 서버 진짜 장부 화면 (계획서 20261223_서버진짜장부_분석.md §7 고정 계약, 도우미 B)
# 서버 스위치 켜짐 + 서버가 장부 전체를 맡음(LuxSrv.full()) 이면 모든 화면이 서버 장부(lux_s_get)를 읽고, 쓰기는 서버 명령(lux_cmd_put kind 'act')이다.
# full() 이 거짓이면 지금과 똑같다. supabase 는 route 가짜(진짜 서버에 안 보냄). Bybit 시세도 모의. 구글 로그인(lux_auth.js)도 가짜.
# 실행: python test/e2e32.py   (시험 서버가 없으면 python http.server 8793 을 스스로 띄우고 끝에 그것만 끈다. 5005·8005·9005 금지)
import sys, os, json, re, time, subprocess, socket, urllib.request
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get('LUX_PORT', '8793'))
U = os.environ.get('LUX_U', 'http://localhost:%d/' % PORT)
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


def guard(name, fn):
    try:
        fn()
    except Exception as e:
        ck(False, '%s: 예외 %s %s' % (name, type(e).__name__, str(e).replace('\n', ' ')[:160]))


# ---- 시험 서버 ----
srv = None


def up():
    try:
        s = socket.create_connection(('127.0.0.1', PORT), timeout=0.5)
        s.close()
        return True
    except OSError:
        return False


if not up():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        if up():
            break
        time.sleep(0.15)

# ---- 서버 장부 모양 자료 만들기(엔진으로). 일반 회원 몫만 거른 모양(lux_s_get 과 같게) ----
GEN = r"""
const L=require(%s);const MID=2;
const filt=(S,mid)=>{const o=JSON.parse(JSON.stringify(S));const bots=(S.ex.bots||[]).filter(b=>b.who===mid),bid=bots.map(b=>b.id);
 o.pin={[mid]:true};o.members=S.members.filter(m=>m.id===mid);o.audit=[];o.lux.tx=S.lux.tx.filter(t=>t.from===mid||t.to===mid);
 o.ex.bots=bots;o.ex.bt=(S.ex.bt||[]).filter(t=>bid.includes(t.bot));o.ex.led=S.ex.led.filter(e=>e.who===mid);
 o.ex.pos=(S.ex.pos||[]).filter(p=>p.who===mid);o.ex.conv=(S.ex.conv||[]).filter(c=>c.who===mid);return o};
const S=L.seed(),now=Date.now(),cl=x=>JSON.parse(JSON.stringify(x));
const local=cl(S);local.saved=Date.now();
L.botSwitch(S,true);L.corpSend(S,L.addr(MID),40000,'서버지급');
const q=L.quote(S,MID,'LUX','tUSDT',20000,{btc:90000e6,now});L.convert(S,MID,q,now);
L.xfer(S,MID,'s2f',100e6);L.botCreate(S,MID,{type:'dca',budget:200e6,intervalMin:15,perUsdt:10e6,name:'서버봇'},now);
const out={A:filt(S,MID),local};
const B=cl(S);L.send(B,MID,L.addr(3),1000,'폰에서');out.B=filt(B,MID);
const C=cl(S);L.xfer(C,MID,'s2f',50e6);out.C=filt(C,MID);
const D=cl(S);L.convert(D,MID,L.quote(D,MID,'LUX','tUSDT',5000,{btc:90000e6,now}),now);out.D=filt(D,MID);
const k=s=>({lux:L.bal(s,MID),su:L.exBal(s,MID,'spot','tUSDT'),fu:L.exBal(s,MID,'fut','tUSDT')});
out.nums={A:k(S),B:k(B),C:k(C),D:k(D),to:L.addr(3),mine:L.addr(MID),localLux:L.bal(local,MID)};
console.log(JSON.stringify(out));
""" % json.dumps(ROOT.replace('\\', '/') + '/lux_engine.js')
G = json.loads(subprocess.run(['node', '-'], input=GEN, capture_output=True, text=True, encoding='utf-8', check=True).stdout)
NUM = G['nums']
LEDS = {k: G[k] for k in 'ABCD'}
LOCAL_RAW = json.dumps(G['local'])

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
AUTH_JS = """const LuxAuth=(()=>{const g=()=>localStorage.getItem('lux_fake_nogoogle')!=='1';
return{session:()=>g()?{uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}:null,headers:async()=>{if(!g()){const e=new Error('x');e.code='auth';throw e}return{apikey:'k',authorization:'Bearer FAKE'}},
me:async()=>g()?({ok:true,member:{id:2,code:'L002',name:'시험 회원 2'},adm:false,aal:'aal1',needAal2:false}):({ok:false,member:null,adm:false,code:'auth'}),safeNext:x=>x||'main.html',start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{}}})();"""

ST = {}
CALLS = []


def reset(full=True):
    ST.clear()
    ST.update({'led': 'A', 's': 1, 'full': full, 'down': False, 'cmds': {}, 'sg': 0})
    del CALLS[:]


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
    if '/rpc/' in u:
        CALLS.append((fn, body))
    if ST.get('down'):
        return route.abort()
    if fn == 'lux_pulse':
        return J({'ok': True, 'c': 1, 's': ST['s'], 'on': ST['full'], 'sp': ST['full'], 'at': now_iso(), 'q': 0, 'mq': 0, 'now': now_iso()})
    if fn == 'lux_s_get':
        if not ST['full']:
            return J({'ok': False, 'err': 'not_on'})
        sig = 'sig-%s-%d' % (ST['led'], ST['s'])
        if body.get('p_sig') == sig:
            return J({'ok': True, 'same': True, 'sig': sig, 'ver': 3, 'at': now_iso()})
        return J({'ok': True, 'same': False, 'sig': sig, 'ver': 3, 'at': now_iso(), 'member': 2, 'adm': False, 's': LEDS[ST['led']]})
    if fn == 'lux_cmd_put':
        req = body.get('p_req')
        c = ST['cmds'].get(req)
        if c is None:
            ST['cmds'][req] = {'arg': body.get('p_arg'), 'kind': body.get('p_kind'), 'n': 1}
            return J({'ok': True, 'req': req, 'st': 'wait'})
        c['n'] += 1
        a = (c['arg'] or {}).get('a') or []
        fnn = (c['arg'] or {}).get('fn')
        if fnn == 'send' and len(a) > 1 and a[1] > 100000000:
            return J({'ok': True, 'dup': True, 'req': req, 'st': 'fail', 'res': {'msg': '잔액이 부족합니다.', 'err': 'engine'}})
        ST['led'] = {'send': 'B', 'xfer': 'C', 'convert': 'D'}.get(fnn, ST['led'])
        ST['s'] += 1
        return J({'ok': True, 'dup': True, 'req': req, 'st': 'ok', 'res': {'msg': '처리했습니다.'}})
    if fn == 'lux_me':
        return J({'ok': True, 'member': {'id': 2, 'code': 'L002', 'name': '시험 회원 2'}, 'adm': False, 'aal': 'aal1'})
    return J({'message': 'fake'}, 404)


def cache_js(full):
    """lux_srv_mode 사본(v:3). full 이면 켜짐+sp. 이미 있으면 덮지 않는다(시험 중 pulse 가 바꾼 값을 지키려고)"""
    o = {'v': 3, 'on': full, 'sp': full, 'at': None, 'q': 0, 'mq': 0, 'c': 1, 's': 1, 'okAt': 0, 'chk': int(time.time() * 1000)}
    return "if(!localStorage.getItem('lux_srv_mode'))localStorage.setItem('lux_srv_mode',%s)" % json.dumps(json.dumps(o))


def mk(b, full=True, google=True, pin=False, local=True, w=390, h=844):
    cx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, locale='ko-KR', is_mobile=True, has_touch=True)
    js = []
    if full:
        js.append(cache_js(True))
    if not google:
        js.append("localStorage.setItem('lux_fake_nogoogle','1')")
    if local:
        js.append("if(!localStorage.getItem('lux_terminal_v1'))localStorage.setItem('lux_terminal_v1',%s)" % json.dumps(LOCAL_RAW))
    if pin:
        js.append("if(!sessionStorage.getItem('lux_login'))sessionStorage.setItem('lux_login',JSON.stringify({id:2,at:Date.now()}))")
    cx.add_init_script(';'.join(js))
    cx.route('**/*', handler)
    P = cx.new_page()
    P.errs = []
    P.on('pageerror', lambda e: P.errs.append(str(e)[:160]))
    return cx, P


def shot(P, name):
    P.screenshot(path=os.path.join(SHOTS, 'srvledger_' + name + '.png'))


def calls(fn):
    return [b for f, b in CALLS if f == fn]


def txt(P, sel):
    return P.inner_text(sel)


def wait_txt(P, sel, sub, t=8000):
    P.wait_for_function("([s,x])=>{const e=document.querySelector(s);return !!e&&e.textContent.includes(x)}", arg=[sel, sub], timeout=t)


def fmt(P, a, v):
    return P.evaluate("([a,v])=>Lux.fmt(a,v)", [a, v])


def n_ko(v):
    return '{:,}'.format(v)


def local_untouched(P):
    return P.evaluate("raw=>localStorage.getItem('lux_terminal_v1')===raw&&!Object.keys(localStorage).some(k=>k.startsWith('lux_terminal_v1_'))", LOCAL_RAW)


def idb_none(P):
    return P.evaluate("async()=>{try{const d=await indexedDB.databases();return !d.some(x=>x.name==='lux_terminal')}catch(e){return true}}")


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])

    # ───── 1. 휴대폰 + 구글 세션 + PIN 로그인 없음 → 서버 숫자 ─────
    def t_view():
        reset()
        cx, P = mk(b)
        P.goto(U + 'main.html')
        wait_txt(P, '#a-lux', n_ko(NUM['A']['lux']))
        ck('/main.html' in P.url, '휴대폰·PIN 없음·구글 세션 → 로그인 화면으로 안 튕김(%s)' % P.url)
        ck(txt(P, '#a-lux') == n_ko(NUM['A']['lux']), '메인 LUX = 서버 장부 %s (브라우저 장부 %s 아님)' % (n_ko(NUM['A']['lux']), n_ko(NUM['localLux'])))
        ck(txt(P, '#a-usdt') == fmt(P, 'tUSDT', NUM['A']['su'] + NUM['A']['fu']), '메인 시험 USDT 합계 = 서버 값')
        ck('L002' in txt(P, '#who'), '머리글 회원 = 구글 회원 L002')
        ck(P.inner_text('#t-bot-s').find('분할') >= 0 or '켜진 봇' in P.inner_text('#t-bot-s'), '봇 타일 표시')
        ck(len(calls('lux_s_get')) >= 1 and not calls('lux_cmd_put'), '서버 장부를 읽음(lux_s_get), 쓰기 명령은 없음')
        shot(P, 'main_phone')
        # 메인 BotRun 은 안 돈다
        P.goto(U + 'main.html?tick=1000')
        wait_txt(P, '#a-lux', n_ko(NUM['A']['lux']))
        P.wait_for_timeout(3500)
        ck(P.evaluate("localStorage.getItem('lux_bot_lock')") is None, '서버 장부 모드: BotRun 잠금 키(lux_bot_lock)를 쓰지 않음(봇 안 돎)')
        r = P.evaluate("async()=>{BotRun.start({S:{ex:{cfg:{botOn:true},bots:[{st:'on'}]}},run:async()=>{window.__ran=1}});await BotRun.step();return [!!window.__ran,localStorage.getItem('lux_bot_lock')]}")
        ck(r == [False, None], 'BotRun.step() 은 서버 모드에서 바로 끝남(app.run 안 부름, 잠금 없음) %s' % r)
        P.goto(U + 'wallet.html')
        wait_txt(P, '#bal', n_ko(NUM['A']['lux']))
        ck(txt(P, '#bal') == n_ko(NUM['A']['lux']) + ' LUX', '지갑 잔액 = 서버 값')
        shot(P, 'wallet_phone')
        P.goto(U + 'history.html')
        wait_txt(P, '#hl', '변환')
        ck('변환 LUX → 시험 USDT' in txt(P, '#hl'), '내역 = 서버 장부의 변환 기록')
        shot(P, 'history_phone')
        ck(local_untouched(P), '브라우저 장부(lux_terminal_v1)는 그대로, _before 같은 새 키도 없음')
        ck(idb_none(P), 'IndexedDB lux_terminal 은 만들지 않음')
        P.goto(U + 'wallet.html')
        wait_txt(P, '#bal', n_ko(NUM['A']['lux']))
        r = P.evaluate("async()=>{try{await app.run(()=>{});return 'no error'}catch(e){return e.message}}")
        ck(r == '서버 장부 모드에서는 화면이 장부를 직접 바꾸지 않습니다.', 'app.run 은 서버 모드에서 오류: %s' % r)
        ck(P.evaluate("app.srv===true&&Object.isFrozen(app.S)&&typeof app.act==='function'&&typeof app.onSrv==='function'"), 'app.srv·얼린 app.S·app.act·app.onSrv 있음')
        ck(not P.errs, '페이지 오류 없음 %s' % P.errs)
        cx.close()
    guard('서버 숫자 보기', t_view)

    # ───── 2. 보내기 → lux_cmd_put act ─────
    def t_send():
        reset()
        cx, P = mk(b)
        P.goto(U + 'wallet.html')
        wait_txt(P, '#bal', n_ko(NUM['A']['lux']))
        P.fill('#to', NUM['to'])
        P.fill('#amt', '1000')
        P.fill('#memo', '폰에서')
        P.click('#sf button.full')
        P.wait_for_selector('#dlg[open]')
        P.click('#dy')
        P.wait_for_function("document.getElementById('srvpend')&&document.getElementById('srvpend').textContent.includes('서버로 보냄 · 처리 기다리는 중')", timeout=4000)
        ck(P.evaluate("document.querySelector('#sf button.full').disabled"), '명령이 처리되는 동안 보내기 단추 잠김')
        shot(P, 'wallet_pending')
        wait_txt(P, '#bal', n_ko(NUM['B']['lux']), 12000)
        ck(txt(P, '#bal') == n_ko(NUM['B']['lux']) + ' LUX', '처리 뒤 잔액이 서버의 새 장부 값 %s' % n_ko(NUM['B']['lux']))
        cp = calls('lux_cmd_put')
        ck(len(cp) >= 2 and len(set(c['p_req'] for c in cp)) == 1, 'lux_cmd_put 을 같은 req 로 다시 물어 결과를 기다림(%d번)' % len(cp))
        c0 = cp[0]
        ck(c0['p_kind'] == 'act' and c0['p_arg'] == {'fn': 'send', 'a': [NUM['to'], 1000, '폰에서']}, "kind 'act', fn send, a=[주소,1000,메모]: %s" % json.dumps(c0['p_arg'], ensure_ascii=False))
        ck(set(c0['p_arg'].keys()) == {'fn', 'a'} and 'member' not in json.dumps(c0), '인자에 회원 번호 없음')
        ck(not P.is_disabled('#sf button.full'), '끝나면 단추 다시 열림')
        ck(local_untouched(P), '보낸 뒤에도 브라우저 장부 그대로')
        shot(P, 'wallet_done')
        # 실패: 큰 금액
        P.fill('#to', NUM['to'])
        P.fill('#amt', '999999999')
        P.click('#sf button.full')
        P.wait_for_selector('#dlg[open]')
        P.click('#dy')
        wait_txt(P, '#srvpend', '잔액이 부족합니다.', 12000)
        ck('잔액이 부족합니다.' in txt(P, '#srvpend'), '서버가 거절하면 엔진 오류 글 그대로 표시')
        ck(txt(P, '#bal') == n_ko(NUM['B']['lux']) + ' LUX', '실패하면 잔액 그대로')
        cx.close()
    guard('보내기', t_send)

    # ───── 3. 이체 ─────
    def t_xfer():
        reset()
        cx, P = mk(b)
        P.goto(U + 'transfer.html')
        wait_txt(P, '#f-fut', fmt(P, 'tUSDT', NUM['A']['fu']))
        ck(not P.is_disabled('#xf button.full'), '서버 장부 모드에서는 이체 칸이 잠기지 않음(act 로 보냄)')
        ck(not P.query_selector('#xlock'), '"이체는 멈춥니다" 글 없음')
        P.select_option('#xd', 's2f')
        P.fill('#xa', '50')
        P.click('#xf button.full')
        wait_txt(P, '#f-fut', fmt(P, 'tUSDT', NUM['C']['fu']), 12000)
        cp = calls('lux_cmd_put')
        ck(bool(cp) and cp[0]['p_kind'] == 'act' and cp[0]['p_arg'] == {'fn': 'xfer', 'a': ['s2f', 50000000]}, "act xfer a=['s2f',50000000]: %s" % (json.dumps(cp[0]['p_arg']) if cp else None))
        ck(txt(P, '#f-spot').startswith(fmt(P, 'tUSDT', NUM['C']['su'])), '현물 칸도 서버 새 값')
        ck(local_untouched(P), '이체 뒤에도 브라우저 장부 그대로')
        shot(P, 'transfer_phone')
        cx.close()
    guard('이체', t_xfer)

    # ───── 4. 변환 ─────
    def t_conv():
        reset()
        cx, P = mk(b)
        P.goto(U + 'convert.html')
        wait_txt(P, '#bal', n_ko(NUM['A']['lux']))
        P.select_option('#cf', 'LUX')
        P.select_option('#ct', 'tUSDT')
        P.fill('#ca', '5000')
        P.click('#qb')
        P.wait_for_selector('#qbox:not([hidden])')
        ck('서버' in txt(P, '#qbox') and '미리보기' in txt(P, '#qbox'), '견적 칸에 "서버가 자기 시세로 다시 계산" 안내')
        shot(P, 'convert_quote')
        P.click('#qgo')
        P.wait_for_selector('#cd[open]')
        P.click('#cy')
        wait_txt(P, '#bal', n_ko(NUM['D']['lux']), 12000)
        cp = calls('lux_cmd_put')
        ck(bool(cp) and cp[0]['p_kind'] == 'act' and cp[0]['p_arg'] == {'fn': 'convert', 'a': ['LUX', 'tUSDT', 5000]}, "act convert a=['LUX','tUSDT',5000]: %s" % (json.dumps(cp[0]['p_arg']) if cp else None))
        ck(local_untouched(P), '변환 뒤에도 브라우저 장부 그대로')
        cx.close()
    guard('변환', t_conv)

    # ───── 5. 새로 읽기: pulse s 가 바뀌면 읽고, 15초 안에는 다시 안 읽음 · 끊기면 흐리게 ─────
    def t_refresh():
        reset()
        cx, P = mk(b)
        P.goto(U + 'wallet.html?srvmin=300')
        wait_txt(P, '#bal', n_ko(NUM['A']['lux']))
        n0 = len(calls('lux_s_get'))
        ST['led'] = 'B'
        ST['s'] += 1
        P.wait_for_timeout(400)
        P.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        wait_txt(P, '#bal', n_ko(NUM['B']['lux']), 6000)
        ck(len(calls('lux_s_get')) > n0, 'pulse 의 s 가 바뀌면 lux_s_get 으로 새 장부를 읽음')
        # 끊김
        ST['down'] = True
        P.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        wait_txt(P, 'body', '서버 연결 끊김', 8000)
        ck(txt(P, '#bal') == n_ko(NUM['B']['lux']) + ' LUX', '끊겨도 옛 값은 그대로 보임')
        ck(P.evaluate("(()=>{const e=document.querySelector('main');return parseFloat(getComputedStyle(e).opacity)<1})()"), '끊기면 값을 흐리게')
        ck(local_untouched(P), '끊겨도 브라우저 장부로 되돌아가 쓰지 않음')
        shot(P, 'wallet_offline')
        ST['down'] = False
        P.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        P.wait_for_function("!document.body.textContent.includes('서버 연결 끊김')", timeout=8000)
        ck(True, '다시 이어지면 끊김 글이 사라짐')
        cx.close()
        # 기본 15초 간격
        reset()
        cx, P = mk(b)
        P.goto(U + 'wallet.html')
        wait_txt(P, '#bal', n_ko(NUM['A']['lux']))
        n0 = len(calls('lux_s_get'))
        ST['led'] = 'B'
        ST['s'] += 1
        P.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        P.wait_for_timeout(1500)
        ck(len(calls('lux_s_get')) == n0 and txt(P, '#bal') == n_ko(NUM['A']['lux']) + ' LUX', '15초 안에는 lux_s_get 을 다시 부르지 않음(읽기 %d번 그대로)' % n0)
        cx.close()
    guard('새로 읽기·끊김', t_refresh)

    # ───── 6. full() 거짓 → 지금과 똑같다 ─────
    def t_off(google):
        reset(full=False)
        cx, P = mk(b, full=False, google=google, pin=True)
        P.goto(U + 'wallet.html')
        wait_txt(P, '#bal', n_ko(NUM['localLux']))
        ck(txt(P, '#bal') == n_ko(NUM['localLux']) + ' LUX', '[구글 %s] full 거짓: 잔액 = 브라우저 장부 %s' % ('있음' if google else '없음', n_ko(NUM['localLux'])))
        ck(P.evaluate("app.srv===false"), 'app.srv 거짓')
        P.fill('#to', NUM['to'])
        P.fill('#amt', '100')
        P.click('#sf button.full')
        P.wait_for_selector('#dlg[open]')
        P.click('#dy')
        P.wait_for_function("(n)=>document.getElementById('bal').textContent.startsWith(n)", arg=n_ko(NUM['localLux'] - 100), timeout=6000)
        ck(True, '[구글 %s] 보내기는 브라우저 장부에 바로 반영(app.run)' % ('있음' if google else '없음'))
        ck(not calls('lux_cmd_put') and not calls('lux_s_get'), '서버 명령·서버 장부 읽기 없음')
        P.goto(U + 'transfer.html')
        P.wait_for_timeout(600)
        ck(not calls('lux_cmd_put'), '이체 화면도 서버 명령 없음')
        cx.close()
    guard('full 거짓(구글 없음)', lambda: t_off(False))
    guard('full 거짓(구글 있음, 서버 꺼짐)', lambda: t_off(True))

    def t_off_bot():
        reset(full=False)
        cx, P = mk(b, full=False, google=False, pin=True)
        P.goto(U + 'main.html?tick=500')
        wait_txt(P, '#a-lux', n_ko(NUM['localLux']))
        P.wait_for_timeout(2000)
        ck(P.evaluate("localStorage.getItem('lux_bot_lock')") is not None, 'full 거짓: 봇 실행기는 예전처럼 돎(lux_bot_lock 있음)')
        cx.close()
    guard('full 거짓 봇', t_off_bot)

    # ───── 7. 휴대폰 첫 방문: 스위치 사본 없음 + 구글 로그인 → 첫 화면부터 서버 장부(옛 브라우저 장부를 한 번도 안 보임) ─────
    def t_first():
        reset()                      # 서버는 켜짐(sp)
        cx, P = mk(b, full=False)    # 사본(lux_srv_mode) 없음, 구글 있음, PIN 없음, 브라우저 장부 있음
        cx.add_init_script("document.addEventListener('DOMContentLoaded',()=>{if(location.pathname.endsWith('/main.html')){try{sessionStorage.setItem('lux_t_first',String(LuxStore.srvWanted()))}catch(e){sessionStorage.setItem('lux_t_first','err')}}})")
        P.goto(U + 'login.html')
        P.wait_for_url('**/main.html*', timeout=8000)
        P.wait_for_load_state('domcontentloaded')
        ck(P.evaluate("sessionStorage.getItem('lux_t_first')") == 'true', '첫 방문: 첫 화면이 처음부터 서버 모드로 시작(사본을 로그인 화면에서 먼저 받음)')
        wait_txt(P, '#a-lux', n_ko(NUM['A']['lux']))
        ck(local_untouched(P), '첫 방문: 브라우저 장부 그대로')
        shot(P, 'first_phone')
        cx.close()
    guard('휴대폰 첫 방문', t_first)

    # ───── 8. 서버가 장부를 맡았는데 구글 없이 PIN 으로만 들어옴 → 브라우저 장부에 쓰지 못함(장부가 갈라지지 않게) ─────
    def t_pin_only():
        reset()
        cx, P = mk(b, full=True, google=False, pin=True)
        P.goto(U + 'wallet.html')
        P.wait_for_timeout(800)
        r = P.evaluate("async()=>{try{const v=await app.run(s=>Lux.send(s,2,%s,100,'x'));return v===false?'blocked':'ran'}catch(e){return 'err:'+e.message}}" % json.dumps(NUM['to']))
        ck(r == 'blocked', 'PIN 만: 쓰기 막힘 (%s)' % r[:60])
        ck('구글로 로그인' in P.inner_text('body'), 'PIN 만: 구글 로그인 안내가 보임')
        ck(local_untouched(P), 'PIN 만: 브라우저 장부 그대로')
        cx.close()
    guard('서버 켜짐 + PIN 만', t_pin_only)

    b.close()

if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
sys.exit(1 if bad else 0)
