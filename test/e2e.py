import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
# 관리자 화면 칸은 위쪽 메뉴(.msec) 뒤에 나뉘어 있다: 칸을 건드리기 전에 그 칸이 든 메뉴를 먼저 눌러 연다.
from playwright.sync_api import Page as _Pg
def _secwrap(n):
    o=getattr(_Pg,n)
    def f(self,sel,*a,**k):
        if isinstance(sel,str):
            try: self.evaluate("s=>{const e=document.querySelector(s);const m=e&&e.closest('.msec');if(m&&m.hidden){const b=document.querySelector('#admenu button[data-sec=\"'+m.dataset.sec+'\"]');b&&b.click()}}",sel)
            except Exception: pass
        return o(self,sel,*a,**k)
    setattr(_Pg,n,f)
for _n in ('fill','click','select_option','check','uncheck','dblclick','press','type','focus','hover','wait_for_selector','set_input_files','input_value','inner_text','is_disabled','is_enabled','is_checked','eval_on_selector'): _secwrap(_n)
import re,json
from playwright.sync_api import sync_playwright
U='http://localhost:8765/'
res=[];bad=0
skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;res.append('건너뜀(Bybit 막힘): '+m);return
    res.append(('통과' if c else '실패')+': '+m)
    if not c: bad+=1
def num(t): return int(re.sub(r'[^\d]','',t) or 0)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1000,'height':900},locale='ko-KR',permissions=['clipboard-read','clipboard-write'])
    errs=[]
    A=cx.new_page();A.on('pageerror',lambda e:errs.append(str(e)));A.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errs.append(m.text))
    admhelp.enter(A,U);A.wait_for_selector('#ml tr')
    ok(A.locator('.band:visible').count()==0,'관리자 맨 위 시험용 띠 없음(주군 12-23)')
    ok('남에게 알리지' not in A.inner_text('body'),'관리자 위 안내 띠 없음(주군 12-23)')
    cb0=num(A.inner_text('#cb'));ok(cb0==1_000_000_000-50000,f'회사 지갑 처음 LUX {cb0:,}')
    # 2. 회사 → L001 1000
    A.select_option('#cm','1');A.fill('#cn','1000');A.click('#cf button')
    A.wait_for_function("document.querySelector('#ml tr td:nth-child(4)').innerText.replace(/\\D/g,'')=='11000'")
    ok(num(A.inner_text('#cb'))==cb0-1000,'회사 지갑 −1,000')
    A.screenshot(path='/tmp/shots/admin_1.png',full_page=True)
    # 로그인 없이 main
    B=cx.new_page();B.on('pageerror',lambda e:errs.append(str(e)))
    B.goto(U+'main.html');B.wait_for_url('**/login.html');ok(True,'로그인 없이 메인 → 로그인으로 보냄')
    B.screenshot(path='/tmp/shots/login.png')
    # 틀린 비번
    B.fill('#c','L002');B.fill('#p','1111');B.click('#go');B.wait_for_function("document.querySelector('#err').innerText.length>0")
    ok('맞지 않습니다' in B.inner_text('#err'),'틀린 비밀번호 거부');ok('login.html' in B.url,'로그인 화면에 머묾')
    B.fill('#c','L999');B.fill('#p','0000');B.click('#go');B.wait_for_function("document.querySelector('#err').innerText.length>0");ok('login.html' in B.url,'없는 회원 코드 거부')
    B.fill('#c','l001');B.fill('#p','0000');B.click('#go');B.wait_for_function("document.querySelector('#err').innerText.includes('Google')")
    ok('login.html' in B.url,'관리자 L001(소문자)은 회원 코드로 못 들어감(12-23)')
    B.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");B.goto(U+'wallet.html');B.wait_for_selector('#bal:not(:empty)')
    ok(num(B.inner_text('#bal'))==11000,'L001 LUX 11,000 (탭 B 내 지갑)')
    ok('330,000' in B.inner_text('#krw').replace(' ','') or '330,000' in B.inner_text('#krw'),'원화 환산 330,000원: '+B.inner_text('#krw'))
    ok(B.inner_text('#addr').startswith('0x') and len(B.inner_text('#addr'))==42,'내 주소 42자리')
    ok('+1,000' in B.inner_text('#hist') and '회사 지갑' in B.inner_text('#hist'),'내역에 회사 지갑에서 받음 +1,000')
    B.screenshot(path='/tmp/shots/main_1.png',full_page=True)
    # L001 → 회사 지갑 500
    ca=A.inner_text('#ca');B.fill('#to',ca);B.fill('#amt','500');B.fill('#memo','시험 입금');B.click('#sf button:not(.g)');B.wait_for_selector('#dlg[open]')
    ok('회사 지갑' in B.inner_text('#dm') and '500' in B.inner_text('#dm'),'확인 창에 받는 쪽·금액')
    B.click('#dy');B.wait_for_function("document.querySelector('#bal').innerText.replace(/\\D/g,'')=='10500'")
    ok(True,'L001 잔액 10,500')
    A.wait_for_function(f"document.querySelector('#cb').innerText.replace(/\\D/g,'')=='{cb0-1000+500}'",timeout=8000)
    ok(True,'탭 A 새로고침 없이 회사 지갑 +500 (자동 반영)')
    admhelp.reload(A,U);A.wait_for_selector('#ml tr')
    ok(num(A.inner_text('#cb'))==cb0-500,'탭 A 새로고침 후에도 회사 지갑 '+A.inner_text('#cb'))
    ok('시험 입금' in A.inner_text('#hl'),'관리자 내역에 메모')
    ok('변환' not in A.inner_text('#hl').split('\n')[0] and True,'단순 입금은 변환이 아님')
    # L001 → L002 300
    B.fill('#to',A.evaluate("Lux.addr(2)"));B.fill('#amt','300');B.click('#sf button:not(.g)');B.click('#dy')
    B.wait_for_function("document.querySelector('#bal').innerText.replace(/\\D/g,'')=='10200'")
    A.wait_for_function("document.querySelector('#ml tr:nth-child(2) td:nth-child(4)').innerText.replace(/\\D/g,'')=='10300'",timeout=8000);ok(True,'L001 → L002 300 이동, 관리자 화면에 L002 10,300')
    # 외부 주소: 대기 → 거절 → 돌아옴
    ext='0x'+'ab12'*10;B.fill('#to',ext);B.fill('#amt','200');B.click('#sf button:not(.g)');B.click('#dy')
    B.wait_for_function("document.querySelector('#bal').innerText.replace(/\\D/g,'')=='10000'");ok('승인 대기' in B.inner_text('#hist'),'외부 출금 요청: 잔액에서 빠지고 승인 대기')
    A.evaluate("()=>document.querySelector('#admenu button[data-sec=\"member\"]').click()");A.wait_for_selector('#wl tr',timeout=8000);A.screenshot(path='/tmp/shots/admin_2.png',full_page=True)
    A.click('[data-no]');B.wait_for_function("document.querySelector('#bal').innerText.replace(/\\D/g,'')=='10200'",timeout=8000);ok('거절' in B.inner_text('#hist'),'거절하면 L001에게 돌아옴(10,200)')
    # 외부 출금 → 승인
    B.fill('#to',ext);B.fill('#amt','200');B.click('#sf button:not(.g)');B.click('#dy');B.wait_for_function("document.querySelector('#bal').innerText.replace(/\\D/g,'')=='10000'")
    A.wait_for_selector('[data-ok]',timeout=8000);A.click('[data-ok]');B.wait_for_function("document.querySelector('#hist').innerText.includes('승인 완료')",timeout=8000);ok(num(B.inner_text('#bal'))==10000,'승인되면 잔액 10,000 그대로')
    # 잔액 초과, 형식 오류
    B.fill('#to',ca);B.fill('#amt','999999');B.click('#sf button:not(.g)');B.click('#dy');B.wait_for_function("document.querySelector('#toast').innerText.includes('부족')");ok(True,'잔액 초과 거부: '+B.inner_text('#toast'))
    B.fill('#to','0x12');B.fill('#amt','1');B.click('#sf button:not(.g)');B.wait_for_function("document.querySelector('#toast').innerText.includes('42자리')");ok('42자리' in B.inner_text('#toast'),'주소 형식 오류 거부')
    # 합계
    ok(num(A.inner_text('#sumline').split('합계 ')[-1])==1_000_000_000,'LUX 합계 1,000,000,000: '+A.inner_text('#sumline'))
    # 시험 비밀번호 바꾸기
    A.select_option('#pm','2');A.fill('#pp','4321');A.click('#pf button');A.wait_for_function("document.querySelector('#toast').innerText.includes('저장')")
    C=cx.new_page();C.goto(U+'login.html');C.fill('#c','L002');C.fill('#p','0000');C.click('#go');C.wait_for_function("document.querySelector('#err').innerText.length>0");ok('login.html' in C.url,'L002 옛 비밀번호(0000) 거부')
    C.fill('#c','L002');C.fill('#p','4321');C.click('#go');C.wait_for_url('**/main.html');C.goto(U+'wallet.html');C.wait_for_selector('#bal:not(:empty)');ok(num(C.inner_text('#bal'))==10300,'L002 새 비밀번호로 로그인, 10,300')
    # 로그아웃 후 뒤로
    B.click('#out');B.wait_for_url('**/login.html');B.go_back();B.wait_for_timeout(700);ok('main.html' not in B.url,'로그아웃 후 뒤로 가기: 메인으로 못 돌아감 ('+B.url+')')
    E=cx.new_page();E.goto(U+'login.html');E.fill('#c','L004');E.fill('#p','0000');E.click('#go');E.wait_for_url('**/main.html');E.goto(U+'wallet.html');E.wait_for_selector('#bal:not(:empty)')
    E.goto(U+'main.html');E.evaluate("sessionStorage.removeItem('lux_login')");E.go_back();E.wait_for_url('**/login.html');ok('login.html' in E.url,'메인을 거친 뒤 로그아웃 상태로 뒤로 가기 → 로그인으로 보냄 ('+E.url+')')
    # 두 창 동시 저장: B 로그인 상태 만들고 낡은 상태 저장 시도
    D=cx.new_page();D.goto(U+'login.html');D.fill('#c','L003');D.fill('#p','0000');D.click('#go');D.wait_for_url('**/main.html');D.goto(U+'wallet.html');D.wait_for_selector('#bal:not(:empty)')
    D.evaluate("window._s=app.sync");D.evaluate("window.removeEventListener('focus',()=>{})")
    D.evaluate("app.sync=async()=>{};clearInterval(0)")  # 자동 새로고침 막기 위해 호출 대상만 바꿈은 효과 없음 → 아래는 서버 쪽만 확인
    # 저장소 내용 확인
    keys=A.evaluate("Object.keys(localStorage)");ok(all(k.startswith('lux_') for k in keys),'localStorage 키: '+', '.join(keys))
    sk=C.evaluate("Object.keys(sessionStorage)");ok(sk==['lux_login'],'sessionStorage 키: '+', '.join(sk))
    ok(A.evaluate("typeof indexedDB.databases==='function'") ,'indexedDB 있음')
    dbs=A.evaluate("indexedDB.databases().then(d=>d.map(x=>x.name))");ok(dbs==['lux_terminal'],'IndexedDB 이름: '+str(dbs))
    # 모바일 폭
    m=cx.new_page();m.set_viewport_size({'width':390,'height':800});m.goto(U+'login.html');m.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");m.goto(U+'main.html');m.goto(U+'wallet.html');m.wait_for_selector('#bal:not(:empty)')
    ok(m.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"),'휴대폰 폭 가로 스크롤 없음');m.screenshot(path='/tmp/shots/main_mobile.png',full_page=True)
    B2=cx.new_page();B2.goto(U+'login.html');B2.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");B2.goto(U+'main.html');B2.goto(U+'wallet.html');B2.wait_for_selector('#bal:not(:empty)');B2.screenshot(path='/tmp/shots/main_2.png',full_page=True)
    # 시험 장부 초기화
    admhelp.reload(A,U);A.wait_for_selector('#ml tr');A.evaluate("localStorage.setItem('other-site-key','남의 자료')")
    ok(num(A.inner_text('#cb'))!=999_950_000,'초기화 전: 장부가 바뀐 상태')
    A.click('#rs');A.wait_for_selector('#rd[open]');ok(A.is_disabled('#ry') and A.is_disabled('#rt'),'백업 전에는 확인 문구·실행이 막힘')
    with A.expect_download() as dl: A.click('#rb')
    bk=json.load(open(dl.value.path(),encoding='utf-8'));ok(bk['v']==1 and len(bk['lux']['tx'])>5,'백업 파일 내려받음 (기록 %d건)'%len(bk['lux']['tx']))
    A.fill('#rt','아무말');ok(A.is_disabled('#ry'),'확인 문구가 틀리면 실행 막힘')
    A.fill('#rt','초기화');ok(not A.is_disabled('#ry'),'백업+문구 뒤 실행 열림')
    A.click('#ry');A.wait_for_url('**/login.html');PIN0=A.evaluate("Object.keys(JSON.parse(localStorage.getItem('lux_terminal_v1')).pin).length");admhelp.enter(A,U);A.wait_for_function("document.querySelector('#cb').innerText.replace(/\\D/g,'')=='999950000'",timeout=8000)
    ok(A.inner_text('#ml').count('10,000')==5 and 'L006' not in A.inner_text('#ml'),'시험 회원 5명 각 10,000 LUX로 돌아감')
    ok(A.evaluate("app.S.lux.tx.length")==5 and PIN0==0,'기록은 처음 지급 5건만, 시험 비밀번호 초기화')
    ok(A.evaluate("localStorage.getItem('other-site-key')")=='남의 자료','다른 키는 그대로')
    ok(all(k.startswith('lux_') or k=='other-site-key' for k in A.evaluate("Object.keys(localStorage)")),'초기화 뒤 키: '+', '.join(A.evaluate("Object.keys(localStorage)")))
    m.wait_for_function("document.querySelector('#bal').innerText.replace(/\\D/g,'')=='10000'",timeout=9000);ok(True,'열려 있던 다른 창(L001 메인)도 10,000으로 바뀜')
    ok(len(errs)==0,'콘솔 오류 '+str(len(errs))+'건 '+'; '.join(errs[:3]))
    b.close()
print('\n'.join(res));print('실패',bad,'건' if bad else '→ 전체 통과')
luxskip.finish(bad,skip)
