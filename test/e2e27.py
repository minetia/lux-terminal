# test/e2e27.py — 관리자 [작업 현황] 맨 위 "작업 창"(Orca 방식): 숫자 칸·줄별 상태·지속 시간·30분 멈춤 의심·펼치기·PC 꺼짐 의심·서버 준비 전.
# 실행: python test/e2e27.py (시험 서버 http://localhost:8765/). lux_sess_list·work_status_list 는 route 로 흉내(진짜 서버에 안 보냄).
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
ms=lambda m:int((now-timedelta(minutes=m)).timestamp()*1000)
iso=lambda m:(now-timedelta(minutes=m)).isoformat()
SESS={'ok':True,'now':now.isoformat(),'beat':iso(1),'bad':0,'rows':[
  {'project':'btc','name':'btc-pon-a9','st':'work','st_at':ms(75),'act_at':ms(45)},
  {'project':'btc','name':'btc-pon-1c','st':'idle','st_at':ms(600),'act_at':ms(600)},
  {'project':'lux','name':'claude-33','st':'work','st_at':ms(20),'act_at':ms(2)},
  {'project':'lux','name':'claude-40','st':'ask','st_at':ms(3),'act_at':ms(3)},
  {'project':'lux','name':'claude-21','st':'gone','st_at':ms(900),'act_at':ms(900)}]}
WROWS={'lux':[{'id':70,'status':'doing','title':'2단계 서버 이력','note':'첫 줄\n[lux] 최근 소식','sort':1,'updated_at':iso(5),'started_at':None}],
       'btc':[{'id':71,'status':'doing','title':'탐색지도 만들기','note':'[btc] 시작','sort':1,'updated_at':iso(46),'started_at':None},
              {'id':60,'status':'done','title':'끝난 일','note':'','sort':2,'updated_at':iso(900),'started_at':None}]}
MODE={'sess':'ok'}
def run():
    with sync_playwright() as pw:
        for tag,opt in [('phone',dict(pw.devices['iPhone 13'])),('pc',{'viewport':{'width':1280,'height':900},'device_scale_factor':2})]:
            br=pw.chromium.launch();cx=br.new_context(**opt);hosts=[];calls={'sess':0}
            def h(route):
                u=route.request.url;m=re.match(r'https?://([^/]+)',u);host=m.group(1) if m else ''
                if host.startswith('localhost:'):return route.continue_()
                hosts.append(host)
                if u.endswith('/rpc/lux_sess_list'):
                    calls['sess']+=1
                    if MODE['sess']=='404':return route.fulfill(status=404,content_type='application/json',body='{"message":"not found"}')
                    s=dict(SESS)
                    if MODE['sess']=='old':s['beat']=iso(8)
                    if MODE['sess']=='tg_on':s['tg']={'on':True,'last':iso(3),'wait':0,'fail':0}
                    if MODE['sess']=='tg_off':s['tg']={'on':False,'last':None,'wait':4,'fail':0}
                    if MODE['sess']=='tg_fail':s['tg']={'on':True,'last':iso(70),'wait':1,'fail':2}
                    return route.fulfill(status=200,content_type='application/json',body=json.dumps(s))
                if u.endswith('/rpc/work_status_list'):
                    p=json.loads(route.request.post_data or '{}').get('p_project','lux')
                    return route.fulfill(status=200,content_type='application/json',body=json.dumps(WROWS.get(p,[])))
                if host.endswith('.supabase.co'):return route.fulfill(status=404,content_type='application/json',body='{"message":"fake"}')
                if host=='api.bybit.com':return route.fulfill(status=200,content_type='application/json',body='{"retCode":0,"result":{"list":[]}}')
                return route.abort()
            cx.route('**/*',h)
            P=cx.new_page();errs=[];P.on('pageerror',lambda e:errs.append(str(e)))
            P.goto(U+'login.html');P.wait_for_function('typeof Lux!=="undefined"')
            P.evaluate("()=>{const S=Lux.seed();S.saved=Date.now();localStorage.setItem('lux_terminal_v1',JSON.stringify(S));sessionStorage.setItem('lux_login',JSON.stringify({id:S.members[0].id,at:Date.now()}))}")
            MODE['sess']='ok'
            P.goto(U+'admin.html');P.wait_for_timeout(1500)
            if P.is_visible('#pg'):P.fill('#pgp','7777');P.click('#pgf button');P.wait_for_timeout(3500)
            P.evaluate("()=>document.querySelector('#admenu button[data-sec=\"work\"]').click()");P.wait_for_timeout(300);P.wait_for_function("document.getElementById('wsess').innerText.includes('PC')",timeout=10000)
            # 주군 14:04Z: 작업 창 카드·숫자 칸 없앰. 상태는 한 줄 글자(PC 켜짐 · 마지막 움직임 LUX n분 전 · BTC n분 전)
            sx=P.evaluate("()=>({srow:document.querySelectorAll('#wsess .srow').length,sbox:document.querySelectorAll('#wsess .sbox,#wsess .sboxes').length,t:document.getElementById('wsess').innerText.replace(/\\s+/g,' ').trim()})")
            ck(sx['srow']==0 and sx['sbox']==0,f'{tag}: 작업 창 카드·숫자 칸 없음 {sx}')
            ck(sx['t'].startswith('PC 켜짐') and '마지막 움직임 LUX 2분 전 · BTC 45분 전' in sx['t'],f'{tag}: 한 줄 글자 {sx["t"]!r}')
            ck(P.evaluate("()=>document.getElementById('wsess').getBoundingClientRect().height")<=60,f'{tag}: 한 줄 높이')
            ck(not P.query_selector('#wsess .spcoff'),f'{tag}: 신호 1분 전이면 PC 꺼짐 표시 없음')
            ov=P.evaluate('()=>document.documentElement.scrollWidth>innerWidth+1');ck(not ov,f'{tag}: 가로 넘침 없음')
            P.eval_on_selector('#wsess','e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-170)');P.wait_for_timeout(300)
            P.screenshot(path=os.path.join(SHOTS,f'sess_{tag}.png'))
            # 텔레그램 알림 줄(lux_24 뒤에만): 없으면 안 보임 / 켜짐 / 꺼짐 / 실패
            ck(not P.query_selector('#stg'),f'{tag}: lux_24 전(tg 칸 없음)이면 알림 줄 없음')
            def tgline(mode):
                MODE['sess']=mode;P.evaluate('()=>{SS.j=null;ssLoad()}');P.wait_for_selector('#stg',timeout=8000);return P.inner_text('#stg')
            t=tgline('tg_on');ck(t=='텔레그램 알림: 켜짐 · 마지막 보냄 3분 전',f'{tag}: 알림 켜짐 줄 "{t}"')
            if tag=='phone':P.eval_on_selector('#wsess','e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-170)');P.wait_for_timeout(200);P.screenshot(path=os.path.join(SHOTS,'sess_tg_phone.png'))
            t=tgline('tg_off');ck('꺼짐(토큰을 넣으면 켜집니다)' in t and '보낼 것 4' in t and '마지막' not in t,f'{tag}: 알림 꺼짐 줄 "{t}"')
            t=tgline('tg_fail');c=P.eval_on_selector('#stg .stgf','e=>getComputedStyle(e).color')
            ck('보내기 실패 2' in t and '1시간 10분 전' in t and c=='rgb(246, 70, 93)',f'{tag}: 보내기 실패는 빨갛게 "{t}"')
            # PC 꺼짐 의심: 신호 8분 전
            MODE['sess']='old';P.evaluate('()=>{SS.j=null;ssLoad()}');P.wait_for_selector('#wsess .spcoff',timeout=8000)
            t=P.inner_text('#wsess .spcoff')
            ck('PC 꺼짐 의심' in t and '8분 전' in t and P.query_selector('#wsess .sline.soff') is not None,f'{tag}: 신호 5분 넘게 끊기면 빨간 PC 꺼짐 의심 글자 {t}')
            if tag=='phone':P.eval_on_selector('#wsess','e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-170)');P.screenshot(path=os.path.join(SHOTS,'sess_pcoff_phone.png'))
            # 서버 준비 전(404)
            MODE['sess']='404';P.evaluate('()=>{SS.j=null;ssLoad()}');P.wait_for_function("document.getElementById('wsess').innerText.includes('서버 준비 전')",timeout=8000)
            ck(True,f'{tag}: lux_23 전(404)이면 "서버 준비 전" 한 줄')
            ck(not errs,f'{tag}: 페이지 오류 없음 {errs[:2]}')
            ck(all(x in('api.bybit.com','bkhnpuymukgsdkbhtnlm.supabase.co') for x in hosts),f'{tag}: 나간 주소 {sorted(set(hosts))}')
            ck(not P.evaluate("()=>Object.keys(localStorage).concat(Object.keys(sessionStorage)).some(k=>!k.startsWith('lux_'))"),f'{tag}: lux_ 아닌 저장 키 없음')
            br.close()
    print(f'e27: {n-bad}/{n}',('실패 '+str(bad)) if bad else '전체 통과');sys.exit(1 if bad else 0)
run()
