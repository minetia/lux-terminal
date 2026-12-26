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
# 체결 표 위치·세로 범위·범위 밖 선 라벨 시험 (Bybit은 모의)
import re,json,math,time
from playwright.sync_api import sync_playwright
U='http://localhost:8765/'
bad=0
skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;print('건너뜀(Bybit 막힘): '+m,flush=True);return
    print(('통과' if c else '실패')+': '+m,flush=True)
    if not c: bad+=1
PRICE={'v':90000.5};FLAT={'on':False,'b':45700.0};REQ=[];KL=[];HOSTS=set();FAILKL={'v':False}
from datetime import datetime,timezone
STEP={'1':60,'5':300,'15':900,'30':1800,'60':3600,'240':14400,'D':86400,'W':604800}
def mkbars(iv,end_ms,limit):
    out=[];end=end_ms//1000
    if iv=='M':
        d=datetime.fromtimestamp(end,timezone.utc);y,m=d.year,d.month
        for _ in range(limit):
            t=int(datetime(y,m,1,tzinfo=timezone.utc).timestamp());i=y*12+m;out.append((t,i));m-=1
            if m==0:y,m=y-1,12
    else:
        st=STEP[iv];t=end-end%st if iv!='W' else ((end-345600)//604800)*604800+345600
        for k in range(limit): out.append((t-k*st,(t-k*st)//st))
    rows=[]
    for t,i in out:
        if FLAT['on']:
            B=FLAT['b'];c=B*(1+0.0012*math.sin(i/37)+0.0002*((i%7)-3)/3);o=c*(1+0.0003*math.cos(i));rows.append([str(t*1000),f'{o:.2f}',f'{max(o,c)+B*0.0002:.2f}',f'{min(o,c)-B*0.0002:.2f}',f'{c:.2f}',f'{10+i%7:.2f}','1']);continue
        c=90000+800*math.sin(i/9)+(i%50)*3;o=c-30*math.cos(i);rows.append([str(t*1000),f'{o:.2f}',f'{max(o,c)+40:.2f}',f'{min(o,c)-40:.2f}',f'{c:.2f}',f'{10+i%7:.2f}','1'])
    return rows
def kline(route):
    u=route.request.url;KL.append(u)
    if FAILKL['v']: return route.fulfill(status=500,body='x')
    iv=re.search(r'interval=(\w+)',u).group(1);em=re.search(r'end=(\d+)',u);end=int(em.group(1)) if em else int(time.time()*1000)
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':mkbars(iv,end,1000)}}))
def tick(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1);px=PRICE['v'] if sym=='BTCUSDT' else 1.5
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':str(px),'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
Q='?tick=1000&hb=1000&stale=4000'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR')
    cx.route('https://api.bybit.com/v5/market/kline*',kline);cx.route('https://api.bybit.com/v5/market/tickers*',tick)
    errs=[];reqs=[]
    cx.on('request',lambda r:reqs.append(r.url))
    A=cx.new_page();admhelp.enter(A,U);A.wait_for_selector('#ml tr')
    A.evaluate("app.run(s=>{Lux.setCfg(s,{dayMaxLux:0});Lux.botSwitch(s,true);Lux.credit(s,1,2000000,'시험')},'')");A.wait_for_timeout(300)
    M=cx.new_page();M.on('pageerror',lambda e:errs.append(str(e)));M.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errs.append(m.text))
    M.goto(U+'login.html');M.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");M.goto(U+'main.html')
    M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    M.evaluate("(async()=>{const t=Date.now();await app.run(s=>Lux.convert(s,1,Lux.quote(s,1,'LUX','tUSDT',2000000,{btc:null,now:t}),t+1),'')})()");M.wait_for_timeout(500)
    M.wait_for_timeout(500)
    M.set_viewport_size({'width':1600,'height':1000})
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.click('[data-tab=new]');M.wait_for_selector('#nb-go');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    ok(M.is_visible('#w-iv') and not M.is_visible('#w-drop'),'기본은 시간 간격(예전 방식): 간격 칸만 보임')
    M.select_option('#nb-trig','drop');ok(not M.is_visible('#w-iv') and M.is_visible('#w-drop') and '0.50%' in M.inner_text('#nb-dropmin'),'하락률을 고르면 하락률·배수 칸이 보이고 관리자 최소값 0.50% 안내: '+M.inner_text('#nb-dropmin'))
    ok(M.evaluate("[...document.querySelectorAll('#nb-mult option')].map(o=>o.value).join()")=='1,2,3','배수는 1·2·3배만 고를 수 있음(기본 1배)')
    M.fill('#nb-name','하락 봇');M.fill('#nb-budget','600');M.fill('#nb-per','100');M.fill('#nb-drop','0.3');M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("document.querySelector('#toast').innerText.length>0")
    ok(M.evaluate("(app.S.ex.bots||[]).length")==0 and '0.50' in M.inner_text('#toast'),'최소(0.50%)보다 작은 하락률은 거부, 이유 표시: '+M.inner_text('#toast'))
    M.fill('#nb-drop','1');M.select_option('#nb-mult','2');pv=M.inner_text('#nb-prev');ok('1.00%' in pv and '2배' in pv and '사지 않고 이유' in pv,'미리보기에 하락률·배수·예산 부족 시 동작 설명: '+pv[:70])
    M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("(app.S.ex.bots||[]).length==1")
    c=M.evaluate("app.S.ex.bots[0].cfg");ok(c['trig']=='drop' and c['dropBp']==100 and c['dropMult']==2,'하락 봇이 만들어짐: %s'%c);bid=M.evaluate("app.S.ex.bots[0].id")
    PRICE['v']=90000.5;M.evaluate("document.querySelector('#bot-%d [data-act=on]').click()"%bid);M.wait_for_function("app.S.ex.bt.length>=1",timeout=20000)
    PRICE['v']=89000.0;M.wait_for_function("app.S.ex.bt.length>=2",timeout=20000);F=M.evaluate("app.S.ex.bt.map(f=>[f.reason,f.usdt])");ok(F[1][1]==200000000 and '하락 매수' in F[1][0],'1%% 하락에서 2배(200) 매수: %s'%F)
    M.wait_for_function("LuxChart.state==='ok'");M.wait_for_timeout(1200);ln=M.evaluate("LuxChart.hlines.map(l=>l.title)");ok('다음 하락 매수' in ln,'차트에 다음 하락 매수 가격 선: %s'%ln)
    M.click('[data-tab=list]');ok('하락' in M.inner_text('#bot-%d'%bid),'봇 카드에 하락 조건 표시: '+M.inner_text('#bot-%d .bh'%bid)[:60].replace('\n',' '))
    # 그리드 칸 방식: 한 칸 폭 미리보기
    M.click('[data-tab=new]');M.select_option('#nb-type','grid');M.fill('#nb-low','80000');M.fill('#nb-high','100000');M.fill('#nb-cells','4')
    w=M.inner_text('#nb-width');ok('5,000' in w and '같은 금액' in w,'같은 금액 간격: 한 칸 폭 금액·% 미리보기: '+w)
    M.select_option('#nb-mode','pct');w=M.inner_text('#nb-width');ok('5.74%' in w and '같은 %' in w,'같은 % 간격: 한 칸 폭 % 미리보기: '+w)
    M.locator('#tabs').scroll_into_view_if_needed();M.screenshot(path='/tmp/shots/create_grid_pct.png')
    M.select_option('#nb-type','dca');M.select_option('#nb-trig','either');M.fill('#nb-drop','1');M.fill('#nb-iv','30');M.fill('#nb-per','50');M.screenshot(path='/tmp/shots/create_dca_either.png')
    # 관리자 설정
    admhelp.reload(A,U);A.evaluate("()=>document.querySelector('#admenu button[data-sec=\"bot\"]').click()");A.wait_for_selector('#bdrop');A.wait_for_function("document.querySelector('#bdrop').value!==''");ok(A.input_value('#bdrop')=='0.50','관리자 화면: 최소 하락률 기본 0.50')
    A.fill('#bdrop','1.00');A.click('#bcf button');A.wait_for_function('app.S.ex.cfg.botMinDropBp===100',timeout=15000);ok(A.evaluate('app.S.ex.cfg.botMinDropBp')==100,'관리자 화면에서 최소 하락률 1.00% 저장')
    A.fill('#bdrop','abc');A.click('#bcf button');A.wait_for_function("document.querySelector('#toast').textContent.includes('최소 하락률은 숫자로')&&!document.querySelector('#toast').hidden",timeout=15000);ok(A.evaluate("app.S.ex.cfg.botMinDropBp")==100,'잘못된 값은 저장되지 않음')
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'))
luxskip.finish(bad,skip)
