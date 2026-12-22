import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import luxskip
"""로그인 e2e: L001 처음 상태(0000) / 저장된 비밀번호 / PIN 초기화·복구 보안"""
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

with sync_playwright() as p:
    b=launch(p)
    cx=b.new_context(viewport={'width':1000,'height':800},locale='ko-KR')
    P=cx.new_page()

    # 1. 처음 상태(pin 미설정) → L001 + 0000 로그인 성공
    P.goto(U+'login.html')
    P.fill('#c','L001');P.fill('#p','0000');P.click('#go')
    P.wait_for_function("location.pathname.endsWith('main.html')",timeout=6000)
    ok('main.html' in P.url,'처음 상태 L001 + 0000 → 로그인 성공')

    # 2. admin.html 에서 PIN 을 7777로 설정
    P.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",1)
    P.goto(U+'admin.html')
    P.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden",timeout=6000)
    ok(not P.is_hidden('#pg'),'처음 상태 admin → #pg 표시 (PIN 변경 강제)')
    P.fill('#pgp','7777');P.click('#pgf button');P.wait_for_selector('#ml tr',timeout=6000)
    ok(True,'PIN 7777로 변경 → admin 열림')
    # 복구 코드 해시가 localStorage에 저장됐는지 확인
    rc_hash=P.evaluate("localStorage.getItem('lux_rc_1')")
    ok(rc_hash is not None and len(rc_hash)==64,'PIN 변경 후 복구 코드 해시가 localStorage에 저장됨')

    # 3. 저장 PIN(7777) 로그인 성공
    P2=cx.new_page()
    P2.goto(U+'login.html')
    P2.wait_for_selector('#c',timeout=4000)
    P2.fill('#c','L001');P2.fill('#p','7777');P2.click('#go')
    P2.wait_for_function("location.pathname.endsWith('main.html')",timeout=6000)
    ok('main.html' in P2.url,'저장된 비밀번호 L001 + 7777 → 로그인 성공')

    # 4. 저장 PIN 있을 때 0000 → 거부
    P2.evaluate("LuxStore.login.clear()")
    P2.goto(U+'login.html')
    P2.wait_for_selector('#c',timeout=4000)
    P2.fill('#c','L001');P2.fill('#p','0000');P2.click('#go')
    P2.wait_for_function("document.querySelector('#err').innerText.length>0",timeout=4000)
    ok('맞지 않습니다' in P2.inner_text('#err'),'저장 PIN 있을 때 L001+0000 → 거부: '+P2.inner_text('#err'))
    ok('login.html' in P2.url,'0000 거부 후 login.html에 머묾')

    # 5. 로그아웃 상태에서 공개 초기화 칸 없음 (보안: rst 없음, rcv만 있음)
    ok(P2.query_selector('#rst') is None,'login.html에 공개 초기화 칸(#rst) 없음 — 보안 확인')
    ok(P2.query_selector('#rcv') is not None,'login.html에 복구 코드 UI(#rcv) 있음')

    # 6. 복구 코드 없이 복구 시도 → 오류 메시지 (복구 코드 삭제 후)
    P2.evaluate("localStorage.removeItem('lux_rc_1')")
    P2.evaluate("document.getElementById('rcv').open=true")
    P2.wait_for_selector('#rce',state='visible',timeout=2000)
    P2.fill('#rcc','L001');P2.fill('#rck','WRONGCODE');P2.click('#rce')
    P2.wait_for_function("document.querySelector('#rcmsg').innerText.length>0",timeout=4000)
    rcmsg=P2.inner_text('#rcmsg')
    ok('복구 코드가 없습니다' in rcmsg,'복구 코드 없을 때 오류 메시지: '+rcmsg)

    # 7. 관리자 화면에서 회원 PIN 초기화 (admin #prinitb)
    P.evaluate("()=>{document.querySelector('[data-sec=member]')&&document.querySelector('[data-sec=member]').click()}")
    P.wait_for_selector('#prinitb',timeout=4000)
    # pm select를 L001(id=1)로 선택
    P.select_option('#pm','1')
    P.once('dialog',lambda d:d.accept())
    P.click('#prinitb')
    P.wait_for_timeout(1500)
    ok(True,'admin #prinitb 클릭 → PIN 초기화 실행')

    # 8. 초기화 후 0000 로그인 성공
    P2.evaluate("LuxStore.login.clear()")
    P2.goto(U+'login.html')
    P2.wait_for_selector('#c',timeout=4000)
    P2.fill('#c','L001');P2.fill('#p','0000');P2.click('#go')
    P2.wait_for_function("location.pathname.endsWith('main.html')",timeout=6000)
    ok('main.html' in P2.url,'admin 초기화 후 L001 + 0000 → 로그인 성공')

    # 9. 복구 코드 복구: 틀린 코드 거부 → 맞는 코드 성공
    # 테스트용 복구 코드를 localStorage에 직접 등록
    P2.evaluate("LuxStore.login.clear()")
    P2.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",1)
    P2.goto(U+'admin.html')
    P2.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden",timeout=6000)
    if not P2.is_hidden('#pg'):
        P2.fill('#pgp','8888');P2.click('#pgf button');P2.wait_for_selector('#ml tr',timeout=6000)
    # sha256('LUXTEST1') 계산 후 localStorage에 저장
    test_hash=P2.evaluate("async()=>{const b=new TextEncoder().encode('LUXTEST1'),d=await crypto.subtle.digest('SHA-256',b);return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,'0')).join('')}()")
    P2.evaluate("h=>localStorage.setItem('lux_rc_1',h)",test_hash)
    P2.evaluate("LuxStore.login.clear()")
    P2.goto(U+'login.html')
    P2.wait_for_selector('#rcv',timeout=4000)
    P2.evaluate("document.getElementById('rcv').open=true")
    # 틀린 코드 먼저
    P2.fill('#rcc','L001');P2.fill('#rck','WRONGCODE');P2.click('#rce')
    P2.wait_for_function("document.querySelector('#rcmsg').innerText.length>0",timeout=4000)
    ok('맞지 않습니다' in P2.inner_text('#rcmsg'),'복구 코드 틀린 코드 → 거부: '+P2.inner_text('#rcmsg'))
    # 맞는 코드
    P2.fill('#rck','LUXTEST1');P2.click('#rce')
    P2.wait_for_function("document.querySelector('#rcmsg').innerText.includes('복구했습니다')",timeout=4000)
    ok('복구했습니다' in P2.inner_text('#rcmsg'),'복구 코드 맞는 코드 → 복구 성공: '+P2.inner_text('#rcmsg'))
    # 복구 후 0000 로그인 가능
    P2.fill('#p','0000');P2.click('#go')
    P2.wait_for_function("location.pathname.endsWith('main.html')",timeout=6000)
    ok('main.html' in P2.url,'복구 코드 복구 후 L001 + 0000 → 로그인 성공')
    # 복구 코드는 한 번만: 다시 쓰면 없다고 나와야 함
    P2.evaluate("LuxStore.login.clear()")
    P2.goto(U+'login.html')
    P2.wait_for_selector('#rcv',timeout=4000)
    P2.evaluate("document.getElementById('rcv').open=true")
    P2.fill('#rcc','L001');P2.fill('#rck','LUXTEST1');P2.click('#rce')
    P2.wait_for_function("document.querySelector('#rcmsg').innerText.length>0",timeout=4000)
    ok('없습니다' in P2.inner_text('#rcmsg'),'복구 코드 한 번 쓰면 무효화: '+P2.inner_text('#rcmsg'))

    b.close()

print('실패 %d건'%bad if bad else '→ 전체 통과');luxskip.finish(bad,skip)
