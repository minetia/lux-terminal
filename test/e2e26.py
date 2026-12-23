# test/e2e26.py — 관리자 [작업 현황] 카드판(서버 준비 전 길): 지금 하는 작업 칸·카드마다 마지막 움직임 n분 전·
# 작업 AI 차례인데 30분 넘게 안 움직이면 빨간 "멈춤 의심"(주군 차례는 아님)·카드 상세 기록. 휴대폰·PC 스크린샷.
# 실행: python test/e2e26.py (시험 서버 http://localhost:8765/). work_status_list 는 route 로 흉내(진짜 서버에 안 보냄).
import sys,os,json,re
from datetime import datetime,timezone,timedelta
from playwright.sync_api import sync_playwright
U=os.environ.get('LUX_U','http://localhost:8765/')
SHOTS=os.environ.get('LUX_SHOTS','E:/md/lux/shots_20261223')
bad=0;n=0
def ck(c,m):
    global bad,n
    n+=1
    if not c:bad+=1;print('  [실패]',m)
    else:print('  [통과]',m)
now=datetime.now(timezone.utc)
iso=lambda m:(now-timedelta(minutes=m)).isoformat()
ROWS={'lux':[
  {'id':70,'status':'doing','title':'2단계 서버 이력','note':'첫 줄\n둘째 줄\n[AI] 최근 소식','sort':110,'updated_at':iso(5),'started_at':None},
  {'id':52,'status':'now','title':'12시 묶음','note':'적용 중','sort':90,'updated_at':iso(2),'started_at':iso(20)},
  {'id':60,'status':'review','title':'확인 대기 일','note':'','sort':100,'updated_at':iso(300),'started_at':None},
  {'id':61,'status':'done','title':'끝난 일','note':'','sort':101,'updated_at':iso(2000),'started_at':None}],
 'btc':[
  {'id':68,'status':'doing','title':'청산 바꾸기 측정','note':'옛 소식','sort':108,'updated_at':iso(75),'started_at':None},
  {'id':69,'status':'doing','title':'새 측정','note':'[btc 12:05] 시작','sort':109,'updated_at':iso(3),'started_at':None}]}
def run():
    with sync_playwright() as pw:
        for tag,opt in [('pc',{'viewport':{'width':1280,'height':900},'device_scale_factor':2}),('phone',dict(pw.devices['iPhone 13']))]:
            br=pw.chromium.launch();cx=br.new_context(**opt);hosts=[]
            def h(route):
                u=route.request.url;m=re.match(r'https?://([^/]+)',u);host=m.group(1) if m else ''
                if host.startswith('localhost:'):return route.continue_()
                hosts.append(host)
                if u.endswith('/rpc/work_status_list'):
                    p=json.loads(route.request.post_data or '{}').get('p_project','lux')
                    return route.fulfill(status=200,content_type='application/json',body=json.dumps(ROWS.get(p,[])))
                if host.endswith('.supabase.co'):return route.fulfill(status=404,content_type='application/json',body='{"message":"fake"}')
                if host=='api.bybit.com':return route.fulfill(status=200,content_type='application/json',body='{"retCode":0,"result":{"list":[]}}')
                return route.abort()
            cx.route('**/*',h)
            P=cx.new_page();errs=[];P.on('pageerror',lambda e:errs.append(str(e)))
            P.goto(U+'login.html');P.wait_for_function('typeof Lux!=="undefined"')
            P.evaluate("()=>{const S=Lux.seed();S.saved=Date.now();localStorage.setItem('lux_terminal_v1',JSON.stringify(S));sessionStorage.setItem('lux_login',JSON.stringify({id:S.members[0].id,at:Date.now()}))}")
            P.goto(U+'admin.html');P.wait_for_timeout(1500)
            if P.is_visible('#pg'):P.fill('#pgp','7777');P.click('#pgf button');P.wait_for_timeout(1500)
            P.evaluate("()=>document.querySelector('#admenu button[data-sec=\"work\"]').click()");P.wait_for_function("document.querySelectorAll('#wgrid .wcard').length>0",timeout=10000)
            # 이 시험의 서버 흉내에는 work_board_list 가 없다(404) → 카드판이 옛 work_status_list 로 그리는 "서버 준비 전" 길을 쓴다
            P.click('#wpf [data-pf="lux"]');P.wait_for_timeout(200)
            cards=P.inner_text('#wgrid');top=P.inner_text('#wtop')
            ck('2단계 서버 이력' in cards and '12시 묶음' in cards,f'{tag}/lux: 카드에 now·doing(시작 시각 없음) 둘 다 보임')
            tl=[x for x in P.eval_on_selector_all('#wtop .wtopc','e=>e.map(x=>x.innerText.replace(/\\s+/g," "))') if 'LUX' in x]
            ck(len(tl)==1 and '12시 묶음' in tl[0] and '마지막 움직임: 2분 전' in tl[0],f'{tag}/lux: 지금 하는 작업 칸은 now 줄 + 마지막 움직임 2분 전 {tl}')
            ck('마지막 움직임 5분 전' in cards and '마지막 움직임 2분 전' in cards,f'{tag}/lux: 카드마다 마지막 움직임 n분 전')
            ck('멈춤 의심' not in cards and 'wstk' not in P.inner_html('#wtop'),f'{tag}/lux: 30분 안이면 멈춤 의심 없음')
            c60=P.inner_text('#wgrid .wcard[data-id="60"]');k60=P.get_attribute('#wgrid .wcard[data-id="60"]','class')
            ck('멈춤 의심' not in c60 and 'stuck' not in k60 and '마지막 움직임 5시간 0분 전' in c60 and '주군' in c60,f'{tag}/lux: 확인 대기 줄은 오래돼도 멈춤 의심 아님(주군 차례) {c60!r}')
            P.click('#wgrid .wcard[data-id="70"]');P.wait_for_function("document.getElementById('wdet')&&!document.getElementById('wdet').hidden&&document.getElementById('wdet').innerText.includes('최근 소식')",timeout=8000)
            ck('첫 줄' in P.inner_text('#wdet') and '[AI] 최근 소식' in P.inner_text('#wdet'),f'{tag}/lux: 카드를 누르면 상세에 지시·보고 기록 줄')
            P.click('#wdet [data-close]');P.wait_for_timeout(200)   # 상세는 떠 있는 칸(PC 오른쪽·휴대폰 전체) — 닫기 단추로 닫음
            if tag=='phone':P.screenshot(path=os.path.join(SHOTS,'board_lux_phone.png'),full_page=False)
            P.click('#wpf [data-pf="btc"]');P.wait_for_function("document.getElementById('wgrid').innerText.includes('청산 바꾸기')",timeout=10000)
            stuck=P.eval_on_selector_all('#wgrid .wcard.stuck','e=>e.map(x=>x.innerText)')
            ck(len(stuck)==1 and '청산 바꾸기 측정' in stuck[0] and '멈춤 의심' in stuck[0],f'{tag}/btc: 75분 갱신 없는 작업 중 카드에 멈춤 의심 {stuck}')
            ck('새 측정' in P.inner_text('#wgrid') and P.inner_text('#wgrid').count('멈춤 의심')==1,f'{tag}/btc: 3분 전 줄은 멈춤 의심 아님')
            bg=P.eval_on_selector('#wgrid .wcard.stuck','e=>getComputedStyle(e).backgroundColor')
            ck(bg=='rgb(255, 241, 242)',f'{tag}/btc: 멈춤 의심 카드는 빨간 바탕 {bg}')
            ck('멈춤 의심 1' in P.inner_text('#wchips [data-chip="stuck"]').replace('\n',' '),f'{tag}/btc: 멈춤 의심 칸 숫자 1')
            ov=P.evaluate('()=>document.documentElement.scrollWidth>innerWidth+1');ck(not ov,f'{tag}: 가로 넘침 없음')
            P.eval_on_selector('#wgrid','e=>e.scrollIntoView()')
            P.screenshot(path=os.path.join(SHOTS,f'board_btc_{tag}.png'),full_page=False)
            ck(not errs,f'{tag}: 페이지 오류 없음 {errs[:2]}')
            ck(all(x in('api.bybit.com','bkhnpuymukgsdkbhtnlm.supabase.co') for x in hosts),f'{tag}: 나간 주소 {sorted(set(hosts))}')
            br.close()
    print(f'e26: {n-bad}/{n}',('실패 '+str(bad)) if bad else '전체 통과');sys.exit(1 if bad else 0)
run()
