# test/e2e53.py — 한 브라우저에서는 lux 탭 하나만 쓴다(대표 12-26 "하나로만 안전하게") + 두 탭 동시 저장에서 사라지는 저장 0건
#   ① 둘째 탭에 안내, 첫 탭은 그대로 ② 안내가 뜬 탭은 저장·주문·자동매매 판정을 하지 않는다 ③ [여기서 쓰기] → 주인이 바뀌고 먼저 탭에 같은 안내
#   ④ 주인 탭이 화면을 옮겨도 주인 그대로 ⑤ 주인 탭을 닫으면 남은 탭이 저절로 이어받음 ⑥ navigator.locks 가 없는 브라우저는 지금처럼
# 실행: python test/e2e53.py  (빈 포트를 골라 서버를 스스로 띄우고 스스로 끈다). supabase·bybit 는 모두 가짜.
import os, sys, time, json, socket, subprocess
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.environ.get('LUX_DIR') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('LUX_TAB_SHOTS', '')
_s = socket.socket(); _s.bind(('127.0.0.1', 0)); PORT = _s.getsockname()[1]; _s.close()
U = 'http://localhost:%d/' % PORT
n = bad = 0
def ck(c, m):
    global n, bad
    n += 1; bad += 0 if c else 1; print(('통과: ' if c else '실패: ') + m, flush=True)
MSG = '다른 탭에서 lux가 열려 있습니다. 한 탭만 쓰세요.'
SHOWN = "()=>{const d=document.getElementById('lxtab');return !!d&&d.open===true&&d.getBoundingClientRect().height>0}"
RUN = "async k=>{const b=app.S.zz&&app.S.zz[k];const r=await app.run(s=>{s.zz=s.zz||{};s.zz[k]=1},'');const j=JSON.parse(localStorage.getItem('lux_terminal_v1'));return [r,!!(j.zz&&j.zz[k])]}"
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
puts = []; errs = []
def route(r):
    u = r.request.url
    if u.startswith(U): return r.continue_()
    H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
    if 'api.bybit.com' in u and 'tickers' in u:
        return r.fulfill(status=200, headers=H, content_type='application/json', body=json.dumps({'retCode': 0, 'result': {'list': [{'symbol': 'BTCUSDT', 'lastPrice': '90000', 'price24hPcnt': '0.01', 'highPrice24h': '1', 'lowPrice24h': '1'}]}}))
    if '/rpc/' in u:
        fn = u.split('/rpc/')[1].split('?')[0]
        if fn in ('lux_cmd_put', 'lux_adm_push', 'lux_adm_mode', 'lux_merge_done', 'lux_adm_join_ok', 'lux_adm_join_no') and r.request.method == 'POST': puts.append(fn)
        return r.fulfill(status=200, headers=H, content_type='application/json', body='{"ok":true,"on":false,"c":0,"s":0,"q":0,"mq":0,"at":null,"log":[],"st":"ok"}')
    return r.abort()
def ctx(b, w, h, init=None):
    cx = b.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', has_touch=w < 500); cx.route('**/*', route)
    if init: cx.add_init_script(init)
    return cx
def tab(cx, page):
    P = cx.new_page(); P.on('pageerror', lambda e: errs.append(str(e)))
    P.goto(U + 'login.html?next=x'); P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:2,at:Date.now()}))")
    P.goto(U + page); P.wait_for_function("()=>typeof app!=='undefined'&&app&&app.S", timeout=15000); return P
def wait(P, on, t=4000):
    try: P.wait_for_function(('' if on else '()=>!(') + SHOWN + ('' if on else ')()'), timeout=t); return True
    except Exception: return False
try:
    for _ in range(50):
        try: socket.create_connection(('127.0.0.1', PORT), timeout=.5).close(); break
        except OSError: time.sleep(.1)
    with sync_playwright() as p:
        b = p.chromium.launch()
        for w, h, tag in ((1280, 800, 'PC'), (390, 844, '휴대폰'), (320, 568, '작은 휴대폰')):
            T = '[%s] ' % tag; cx = ctx(b, w, h); A = tab(cx, 'bot.html?tick=1000&hb=1000&stale=4000')
            A.wait_for_timeout(1200); ck(not A.evaluate(SHOWN), T + '탭 하나면 안내 없음')
            ck(A.evaluate(RUN, 'a1') == [True, True], T + '첫 탭 저장됨')
            B = tab(cx, 'bot.html?tick=1000&hb=1000&stale=4000')
            ck(wait(B, True), T + '둘째 탭에 안내가 뜸'); ck(not A.evaluate(SHOWN), T + '첫 탭에는 안내 없음')
            g = B.evaluate("()=>{const d=document.getElementById('lxtab');if(!d)return null;const b=d.querySelector('button'),m=d.querySelector('p'),R=e=>{const r=e.getBoundingClientRect();return[r.left,r.top,r.right,r.bottom]};const c=R(b);return{tx:m.innerText.replace(/\\s+/g,' ').trim(),bt:b.innerText.trim(),fs:parseFloat(getComputedStyle(m).fontSize),b:R(b),m:R(m),w:innerWidth,h:innerHeight,top:document.elementFromPoint((c[0]+c[2])/2,(c[1]+c[3])/2)===b,ov:document.documentElement.scrollWidth<=innerWidth}}")
            ck(bool(g) and g['tx'] == MSG and g['bt'] == '여기서 쓰기', T + '안내 글과 단추 (%s)' % str(g and (g['tx'], g['bt'])))
            ck(bool(g) and g['fs'] >= 16 and g['b'][3] - g['b'][1] >= 44 and min(g['b'][0], g['m'][0], g['m'][1]) >= 0 and max(g['b'][2], g['m'][2]) <= g['w'] and g['b'][3] <= g['h'] and g['top'], T + '안내가 화면 안에 다 보이고 단추가 눌림 (글씨 %s · 단추 높이 %s)' % (g and g['fs'], g and round(g['b'][3] - g['b'][1])))
            if SHOTS: B.screenshot(path=os.path.join(SHOTS, 'tab_%d.png' % w))
            B.keyboard.press('Escape'); B.keyboard.press('Escape'); B.wait_for_timeout(300); ck(B.evaluate(SHOWN), T + 'Esc 로 닫히지 않음')
            ck(B.evaluate(RUN, 'b1') == [False, False], T + '안내가 뜬 탭은 저장하지 않음')
            ck(B.evaluate('()=>BotRun.own()') is False and A.evaluate('()=>BotRun.own()') is True, T + '자동매매 차례는 첫 탭만')
            del puts[:]
            r = B.evaluate("async()=>{const a=await LuxSrv.cmd('open',{});let e='';const c=await LuxSrv.act('x',[]).catch(x=>({st:'err',err:x.message}));for(const f of [()=>LuxSrv.admMode(true),()=>LuxSrv.admPush({},false,1),()=>LuxSrv.mergeDone(1,1),()=>LuxSrv.admJoinOk('u',1,true,'x'),()=>LuxSrv.admJoinNo('u')]){try{await f();e+='O'}catch(x){e+=x.code==='tab'?'X':'?'}}return [a.ok,a.res&&a.res.err,c.st,e]}")
            ck(r == [False, 'tab', 'err', 'XXXXX'] and not puts, T + '주문·관리 명령을 서버로 보내지 않음 (%s · 보낸 것 %s)' % (r, puts))
            if g: B.click('#lxtab button')
            ck(wait(B, False, 3000) and wait(A, True, 3000), T + '[여기서 쓰기] → 이 탭 안내 사라지고 먼저 탭에 안내')
            ck(B.evaluate(RUN, 'b2') == [True, True] and A.evaluate(RUN, 'a2') == [False, False], T + '이제 둘째 탭만 저장됨')
            ck(B.evaluate("()=>app.S.zz.a1===1"), T + '첫 탭이 저장한 것도 남아 있음')
            t0 = time.time(); own = False
            while time.time() - t0 < 6 and not own: own = B.evaluate('()=>BotRun.own()'); B.wait_for_timeout(200)
            ck(own and A.evaluate('()=>BotRun.own()') is False, T + '자동매매 차례도 넘어옴 (%.1f초)' % (time.time() - t0))
            for pg in ('main.html', 'wallet.html', 'transfer.html', 'convert.html', 'history.html', 'bot.html'):
                B.goto(U + pg); B.wait_for_function("()=>typeof app!=='undefined'&&app&&app.S")
            B.wait_for_timeout(1500); ck(not B.evaluate(SHOWN) and A.evaluate(SHOWN), T + '주인 탭이 화면을 여섯 번 옮겨도 주인 그대로')
            A.reload(); A.wait_for_function("()=>typeof app!=='undefined'&&app&&app.S"); ck(wait(A, True), T + '안내 뜬 탭을 새로고침해도 안내 그대로')
            B.close(); ck(wait(A, False, 15000), T + '주인 탭을 닫으면 남은 탭 안내가 저절로 사라짐'); ck(A.evaluate(RUN, 'a3') == [True, True], T + '그 탭에서 다시 저장됨')
            C = ctx(b, w, h); D = tab(C, 'main.html'); D.wait_for_timeout(1200); ck(not D.evaluate(SHOWN), T + '다른 브라우저(따로 된 저장소)는 상관없음'); C.close(); cx.close()
        # 모든 화면에 안내가 뜨는지
        cx = ctx(b, 390, 844); A = tab(cx, 'main.html')
        for pg in ('login.html?next=x', 'main.html', 'bot.html', 'wallet.html', 'transfer.html', 'convert.html', 'history.html', 'admin.html'):
            P = cx.new_page(); P.on('pageerror', lambda e: errs.append(str(e))); P.goto(U + pg); ck(wait(P, True), '안내가 뜨는 화면: ' + pg.split('?')[0]); P.close()
        cx.close()
        # 잠금 기능이 없는 브라우저
        cx = ctx(b, 1280, 800, "Object.defineProperty(navigator,'locks',{value:undefined})"); A = tab(cx, 'main.html'); B = tab(cx, 'main.html'); B.wait_for_timeout(1500)
        ck(not A.evaluate(SHOWN) and not B.evaluate(SHOWN), '[잠금 없는 브라우저] 안내 없음'); ck(A.evaluate(RUN, 'x1') == [True, True], '[잠금 없는 브라우저] 저장됨'); B.wait_for_timeout(500)
        ck(B.evaluate(RUN, 'x2') == [True, True], '[잠금 없는 브라우저] 둘째 탭도 지금처럼 저장됨'); cx.close()
        ck(not errs, '화면 오류 없음 %s' % errs[:3]); b.close()
finally: srv.terminate()
print('결과: %d건 중 실패 %d' % (n, bad)); sys.exit(1 if bad else 0)
