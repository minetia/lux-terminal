import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp
# 주군 12-23 11:07Z: 화면 위쪽 시험용 띠(시험용 · 실제 자산이 아닙니다 / 관리자 시험 화면 …) 전부 없앰.
# 입구(로그인 화면)의 안내 카드는 그대로 둔다.
from playwright.sync_api import sync_playwright
U=os.environ.get('LUX_U','http://localhost:8765/')
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
bad=0
def ok(c,m):
    global bad
    print(('  [통과] ' if c else '  [실패] ')+m)
    if not c: bad+=1
rd=lambda f:open(os.path.join(ROOT,f),encoding='utf-8').read()
ok('class="band"' not in rd('lux_ui.js'),'lux_ui.js: 회원 화면 위 띠를 넣지 않음')
ok('class="band"' not in rd('admin.html'),'admin.html: 관리자 화면 위 띠 없음')
ok('시험용 로그인: 보안이 없습니다' in rd('login.html'),'login.html: 입구 안내 카드는 그대로')
ok('class="band"' not in rd('login.html'),'login.html: 맨 위 띠 없음(주군 11:17Z "상단 띠도 삭제")')
with sync_playwright() as p:
    b=p.chromium.launch()
    for nm,opt in (('pc',{'viewport':{'width':1280,'height':900}}),('phone',dict(p.devices['iPhone 13']))):
        cx=b.new_context(locale='ko-KR',**opt);cx.route('https://api.bybit.com/**',lambda r:r.abort())
        errs=[];P=cx.new_page();P.on('pageerror',lambda e:errs.append(str(e)))
        P.goto(U+'login.html');P.fill('#c','L002');P.fill('#p','0000');P.click('#go');P.wait_for_url('**/main.html');P.wait_for_timeout(500)
        ok(P.locator('.band:visible').count()==0,nm+': 메인 위 띠 없음')
        ok(P.is_visible('#hd .logo'),nm+': 메인 상단 로고는 그대로')
        P.screenshot(path=os.path.join(ROOT,'shots_20261223','noband_main_'+nm+'.png'))
        A=cx.new_page();A.on('pageerror',lambda e:errs.append(str(e)));admhelp.enter(A,U);A.wait_for_timeout(500)
        ok(A.locator('.band:visible').count()==0,nm+': 관리자 위 띠 없음')
        A.screenshot(path=os.path.join(ROOT,'shots_20261223','noband_admin_'+nm+'.png'))
        ok(not errs,nm+': 페이지 오류 없음 '+';'.join(errs)[:200])
        cx.close()
    b.close()
print(f'\n실패 {bad}');sys.exit(1 if bad else 0)
