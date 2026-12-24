import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import luxskip;import admhelp
"""로그인 e2e (12-23): 관리자 회원(L001)은 회원 코드로 절대 못 들어감(비밀번호가 맞아도, 소문자도) · 0000 초기화 칸도 관리자는 거부
   · 일반 회원(L002~)은 그대로 코드 로그인·초기화 · 관리자 복구 코드 칸·발급 없음 · 옛 복구 코드 흔적 지움"""
from playwright.sync_api import sync_playwright
U='http://localhost:8765/';bad=0;skip=0
def ok(c,m):
    global bad
    print(('통과' if c else '실패')+': '+m,flush=True)
    if not c:bad+=1
_PATHS=['/usr/bin/google-chrome',
        '/c/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files/Google/Chrome/Application/chrome.exe']
_CHROME=next((p for p in _PATHS if os.path.exists(p)),None)
def launch(p):
    if _CHROME:return p.chromium.launch(executable_path=_CHROME,args=['--no-sandbox'])
    return p.chromium.launch(args=['--no-sandbox'])
ADM_IN="()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))"   # 시험에서 관리자로 들어간 상태(구글 로그인 대신)
def code_login(P,c,p):
    if not P.url.startswith(U):P.goto(U+'login.html')
    P.evaluate("()=>sessionStorage.removeItem('lux_login')");P.goto(U+'login.html');P.wait_for_selector('#c',timeout=4000)
    P.fill('#c',c);P.fill('#p',p);P.click('#go')
    P.wait_for_function("location.pathname.endsWith('main.html')||document.querySelector('#err').innerText.length>0",timeout=6000)
    return 'main.html' in P.url, (P.inner_text('#err') if 'login.html' in P.url else '')
pin=lambda P,i:P.evaluate("i=>{const S=JSON.parse(localStorage.getItem('lux_terminal_v1')||'{}');return (S.pin||{})[i]||null}",i)

with sync_playwright() as p:
    b=launch(p)
    cx=b.new_context(viewport={'width':1000,'height':800},locale='ko-KR')
    admhelp.no_server(cx)   # 진짜 Supabase 대신 '스위치 꺼짐' 가짜 답(실제 서버 상태에 따라 시험이 갈리지 않게)
    P=cx.new_page()

    # 1. 관리자 L001: 처음 상태(0000)라도 코드로 못 들어감, 소문자도
    went,err=code_login(P,'L001','0000')
    ok(not went and 'Google' in err and P.evaluate("sessionStorage.getItem('lux_login')") is None,'L001 + 0000 → 거부(로그인 안 됨): '+err)
    if went:P.goto(U+'login.html')
    went,err=code_login(P,'l001','0000')
    ok(not went and 'Google' in err,'소문자 l001 도 거부')

    # 2. 관리자로 들어간 상태(구글 대신) → admin 에서 PIN 7777, 복구 코드는 만들지 않음
    P.evaluate(ADM_IN);P.goto(U+'admin.html')
    P.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden",timeout=6000)
    ok(not P.is_hidden('#pg'),'처음 상태 admin → #pg 표시 (PIN 변경 강제)')
    P.fill('#pgp','7777');P.click('#pgf button');P.wait_for_selector('#ml tr',timeout=6000)
    ok(True,'PIN 7777로 변경 → admin 열림')
    P.evaluate("()=>{const b=document.querySelector('[data-sec=member]');if(b)b.click()}")
    P.wait_for_selector('#pf',timeout=4000);P.select_option('#pm','1');P.fill('#pp','7777');P.evaluate("document.getElementById('pf').requestSubmit()")
    P.wait_for_timeout(1200)
    ok(P.evaluate("localStorage.getItem('lux_rc_1')") is None,'PIN 변경 후 복구 코드를 만들지 않음(lux_rc_ 없음)')
    ok(not P.evaluate("document.body.innerText.includes('복구 코드')"),'관리자 화면에 "복구 코드" 창·글 없음')
    P.evaluate("()=>{for(const d of document.querySelectorAll('body>div'))if(d.style.position==='fixed'&&d.innerText.includes('복구 코드'))d.remove()}")   # (고치기 전) 창이 다음 클릭을 막지 않게

    # 3. 비밀번호가 맞아도(7777) 관리자는 코드로 못 들어감 / 틀려도 맞고 틀림을 알려 주지 않음(같은 문구)
    P2=cx.new_page()
    went,err=code_login(P2,'L001','7777')
    ok(not went and 'Google' in err,'L001 + 맞는 비밀번호 7777 → 그래도 거부')
    went,err2=code_login(P2,'L001','1234')
    ok(not went and err2==err,'L001 + 틀린 비밀번호 → 같은 문구(맞고 틀림 안 알려 줌)')

    # 4. 로그인 첫 화면: 관리자 복구 코드 칸 없음, 0000 초기화 칸은 관리자를 거부
    P2.evaluate("()=>sessionStorage.removeItem('lux_login')");P2.goto(U+'login.html');P2.wait_for_selector('#c',timeout=4000)
    ok(P2.query_selector('#rcv') is None and P2.query_selector('#rck') is None and P2.query_selector('#rce') is None,'login.html에 관리자 복구 코드 칸(#rcv) 없음')
    ok('복구 코드' not in P2.inner_text('body'),'login.html 글에 "복구 코드" 없음')
    P2.evaluate("document.getElementById('rst').open=true");P2.fill('#rc','L001')
    dlg=[];P2.on('dialog',lambda d:(dlg.append(d.message),d.accept()))
    P2.click('#rb');P2.wait_for_function("document.querySelector('#rmsg').innerText.length>0",timeout=4000)
    ok('Google' in P2.inner_text('#rmsg') and not dlg and pin(P2,1) is not None,'0000 초기화 칸: 관리자 L001 거부, 비밀번호 그대로: '+P2.inner_text('#rmsg'))

    # 5. 일반 회원 L002: 코드 로그인 그대로
    went,err=code_login(P2,'L002','1111')
    ok(not went and '맞지 않습니다' in err,'L002 틀린 비밀번호 → 거부: '+err)
    went,err=code_login(P2,'L002','0000')
    ok(went,'일반 회원 L002 + 0000 → 로그인 됨')

    # 6. 예전에 만든 복구 코드 흔적(lux_rc_·lux_rc_ok_)은 로그인 화면을 열면 지움(다른 lux_ 키는 그대로)
    P2.evaluate("()=>{localStorage.setItem('lux_rc_1','ab'.repeat(32));localStorage.setItem('lux_rc_ok_1','1');localStorage.setItem('lux_keep_x','1')}")
    P2.evaluate("()=>sessionStorage.removeItem('lux_login')");P2.goto(U+'login.html');P2.wait_for_selector('#c',timeout=4000);P2.wait_for_timeout(300)
    ks=P2.evaluate("Object.keys(localStorage)")
    ok(not any(k.startswith('lux_rc_') for k in ks) and 'lux_keep_x' in ks and 'lux_terminal_v1' in ks,'옛 복구 코드 흔적만 지움(장부·다른 키 그대로)')
    P2.evaluate("localStorage.removeItem('lux_keep_x')")

    # 7. 관리자 화면에서 L002 PIN 을 바꾼 뒤 0000 초기화 칸으로 L002 는 초기화됨
    P.goto(U+'admin.html');P.wait_for_selector('#ml tr',timeout=6000)
    P.evaluate("()=>{const b=document.querySelector('[data-sec=member]');if(b)b.click()}");P.wait_for_selector('#pf',timeout=4000)
    P.select_option('#pm','2');P.fill('#pp','4321');P.evaluate("document.getElementById('pf').requestSubmit()");P.wait_for_timeout(1000)
    went,err=code_login(P2,'L002','0000');ok(not went,'L002 비밀번호 4321 로 바꾼 뒤 0000 거부')
    P2.evaluate("document.getElementById('rst').open=true");P2.fill('#rc','L002');P2.click('#rb')
    P2.wait_for_function("document.querySelector('#rmsg').innerText.includes('초기화했습니다')",timeout=4000)
    went,err=code_login(P2,'L002','0000');ok(went,'0000 초기화 칸으로 일반 회원 L002 초기화 → 0000 로그인 됨')

    # 8. 관리자 화면의 회원 PIN 초기화(#prinitb)로 L001 을 0000 으로 돌려도 코드 로그인은 여전히 거부
    P.select_option('#pm','1');P.once('dialog',lambda d:d.accept());P.click('#prinitb');P.wait_for_timeout(1200)
    went,err=code_login(P2,'L001','0000')
    ok(not went and 'Google' in err,'관리자 L001 은 PIN 초기화 뒤에도 코드로 못 들어감')

    b.close()

print('실패 %d건'%bad if bad else '→ 전체 통과');luxskip.finish(bad,skip)
