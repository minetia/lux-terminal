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
# 3단계: 관리자 선물 칸 시험 (Bybit은 모의)
# 1) futOn이 꺼져 있으면 지금 화면·동작이 하나도 바뀌지 않는다
# 2) 관리자에서 저장한 값(futOn·maxLev·futFeeBp)이 엔진에 그대로 들어간다
import re,json,math,time,os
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
PRICE={'v':90000.5};KL=[]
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
        c=90000+800*math.sin(i/9)+(i%50)*3;o=c-30*math.cos(i)
        rows.append([str(t*1000),f'{o:.2f}',f'{max(o,c)+40:.2f}',f'{min(o,c)-40:.2f}',f'{c:.2f}',f'{10+i%7:.2f}','1'])
    return rows
def kline(route):
    u=route.request.url;KL.append(u)
    iv=re.search(r'interval=(\w+)',u).group(1);em=re.search(r'end=(\d+)',u);end=int(em.group(1)) if em else int(time.time()*1000)
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':mkbars(iv,end,1000)}}))
def tick(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1);px=PRICE['v'] if sym=='BTCUSDT' else 1.5
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':str(px),'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
Q='?tick=1000&hb=1000&stale=4000'
ADMIN_ONLY=['선물(모의) 켜기','선물 최대 배율','선물 설정 저장']
os.makedirs('/tmp/shots',exist_ok=True)
def areload(A,who=1):
    # admhelp.reload 와 같되, 주소 끝의 메뉴 표시(#fut) 때문에 회원 표가 가려져 있어도 기다림이 끝나게 '붙어 있음'만 본다
    A.reload()
    A.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden||location.pathname.endsWith('login.html')")
    if A.is_visible('#pg'):
        # PIN 문 통과도 다른 탭의 저장과 겹치면 한 번 거절될 수 있다 → 회원 표가 붙을 때까지 최대 3번
        for _ in range(3):
            if not A.is_visible('#pg'): break
            A.fill('#pgp','7777');A.click('#pgf button')
            try: A.wait_for_selector('#ml tr',state='attached',timeout=10000);break
            except Exception: pass
        admhelp.runk_def(A);A.evaluate("async id=>{const h=await Lux.hashPin(id,'0000');await runK(s=>Lux.setPin(s,id,h),'')}",who)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR')
    cx.route('https://api.bybit.com/v5/market/kline*',kline);cx.route('https://api.bybit.com/v5/market/tickers*',tick)
    errs=[]
    hosts=set()
    cx.on('request',lambda r:hosts.add(re.sub(r'^(https?://[^/]+).*',r'\1',r.url)))
    A=cx.new_page();A.on('pageerror',lambda e:errs.append('admin:'+str(e)))
    admhelp.enter(A,U);A.wait_for_selector('#ml tr');A.evaluate("()=>document.querySelector('#admenu button[data-sec=\"fut\"]').click()");
    # ---------- 1. 기본값은 꺼짐 ----------
    A.wait_for_function("document.querySelector('#fmax').value!==''")
    ok(A.evaluate('app.S.ex.cfg.futOn')==False,'기본값: app.S.ex.cfg.futOn === false')
    ok(A.inner_text('#f-sw')=='꺼짐' and A.is_enabled('#f-onb') and A.is_disabled('#f-swb'),'관리자 화면에 꺼짐으로 보임: '+A.inner_text('#f-sw'))
    ok(A.input_value('#fmax')=='20' and A.input_value('#ffee')=='0.055','기본 최대 배율 20 · 수수료 0.055%% (%s / %s)'%(A.input_value('#fmax'),A.input_value('#ffee')))
    ok('최대 20배' in A.inner_text('#f-line') and '0.055%' in A.inner_text('#f-line'),'요약 줄: '+A.inner_text('#f-line'))
    ok(A.evaluate("!!document.querySelector('#gfc')&&!!document.querySelector('#gfr')&&!!document.querySelector('#gfl')"),'gofoint 칸(#gfc·#gfl·#gfr)은 그대로 있다')
    A.evaluate("app.run(s=>{Lux.setCfg(s,{dayMaxLux:0});Lux.botSwitch(s,true);Lux.credit(s,1,2000000,'시험')},'')")
    A.wait_for_function("app.S.ex.cfg.botOn===true&&Lux.bal(app.S,1)>=2000000")
    # ---------- 2. 꺼진 채로 회원 화면이 그대로인지 ----------
    M=cx.new_page();M.on('pageerror',lambda e:errs.append('member:'+str(e)))
    M.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errs.append(m.text))
    M.goto(U+'login.html');M.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");M.goto(U+'main.html')
    M.wait_for_function("app.S&&app.S.ex")
    ok(M.evaluate("!document.querySelector('#futc,#fcf,#fon,#fmax,#ffee,#f-sw,#f-line')"),'메인 화면에 관리자 선물 칸이 끼어들지 않음')
    tx=M.inner_text('body');ok(all(s not in tx for s in ADMIN_ONLY),'메인 화면에 관리자 선물 글귀 없음')
    M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    ok(M.evaluate("!document.querySelector('#futc,#fcf,#fon,#fmax,#ffee')"),'변환 화면에 관리자 선물 칸이 끼어들지 않음')
    M.evaluate("(async()=>{const t=Date.now();await app.run(s=>Lux.convert(s,1,Lux.quote(s,1,'LUX','tUSDT',2000000,{btc:null,now:t}),t+1),'')})()")
    M.wait_for_function("Lux.exBal(app.S,1,'spot','tUSDT')>1000000000")
    ok(True,'변환이 평소대로 됨: 현물 시험 USDT %.2f'%(M.evaluate("Lux.exBal(app.S,1,'spot','tUSDT')")/1e6))
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs')
    M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    ok(M.evaluate("[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.innerText.trim()).join()")=='내 봇,만들기,상세','봇 화면 오른쪽 탭 세 개 그대로: 내 봇·만들기·상세')
    ok(M.evaluate("!document.querySelector('#futc,#fcf,#fon,#fmax,#ffee')"),'봇 화면에 관리자 선물 칸이 끼어들지 않음')
    tx=M.inner_text('body');ok(all(s not in tx for s in ADMIN_ONLY),'봇 화면에 관리자 선물 글귀 없음')
    M.click('[data-tab=new]');M.wait_for_selector('#nb-go')
    M.fill('#nb-name','꺼짐 확인 봇');M.fill('#nb-budget','600');M.fill('#nb-per','100');M.fill('#nb-iv','30')
    M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("(app.S.ex.bots||[]).length==1")
    bid=M.evaluate("app.S.ex.bots[0].id");ok(True,'선물이 꺼진 상태에서 봇 만들기 됨 (B#%d)'%bid)
    M.wait_for_selector('#bot-%d [data-act=on]'%bid,timeout=20000)
    M.evaluate("document.querySelector('#bot-%d [data-act=on]').click()"%bid)
    M.wait_for_function("app.S.ex.bt.length>=1",timeout=20000)
    ok(M.evaluate("app.S.ex.bt.length")>=1,'선물이 꺼진 상태에서 봇 켜기·체결 됨 (체결 %d건)'%M.evaluate("app.S.ex.bt.length"))
    M.wait_for_function("LuxChart.state==='ok'",timeout=20000);ok(True,'차트가 평소대로 그려짐 (LuxChart.state=ok)')
    M.wait_for_selector('#fillbox:not([hidden])')
    ok(M.evaluate("[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden).map(b=>b.innerText.trim()).join()")=='체결 내역,거래 이력,판단 기록,체결 뒤','차트 아래 탭 넷(12-24 현물 판단 기록·체결 뒤 더함): 체결 내역·거래 이력')
    M.click('[data-ft=hist]');M.wait_for_function("!document.querySelector('#fp-hist').hidden")
    ok(M.evaluate("document.querySelector('#fp-fills').hidden&&!document.querySelector('#fp-hist').hidden"),'[거래 이력] 탭 전환이 그대로 됨')
    M.click('[data-ft=fills]');M.wait_for_function("!document.querySelector('#fp-fills').hidden")
    # futOpen은 꺼짐 상태에서 거절
    admhelp.runk_def(M);M.evaluate("runK(s=>Lux.futOpen(s,1,1,{margin:1000000,lev:5,tpPct:0,slPct:0},{now:Date.now(),px:LuxUI.price(),at:Date.now()}),'열림')")
    M.wait_for_function("document.querySelector('#toast')&&document.querySelector('#toast').innerText.includes('꺼 두었습니다')",timeout=15000)
    ok(M.evaluate("(app.S.ex.pos||[]).length")==0,'꺼짐 상태에서 futOpen 거절, 포지션 0건: '+M.inner_text('#toast'))
    # ---------- 3. 저장한 값이 엔진에 들어가는지 ----------
    A.fill('#fmax','10');A.fill('#ffee','0.080');A.click('#fcf button');A.wait_for_function('app.S.ex.cfg.maxLev===10&&app.S.ex.cfg.futFeeBp===80',timeout=15000)
    # 회원 탭(M)의 봇이 같은 장부를 쓰는 순간 관리자 app.run 이 한 번 거절될 수 있다(탭 사이 경쟁, e2e19 와 같음) → 켜질 때까지 다시 누름(최대 5번)
    for _ in range(5):
        A.click('#f-onb')
        try: A.wait_for_function("app.S.ex.cfg.futOn===true",timeout=4000);break
        except Exception: pass
    A.wait_for_function("app.S.ex.cfg.futOn===true&&app.S.ex.cfg.maxLev===10&&app.S.ex.cfg.futFeeBp===80",timeout=15000)
    ok(True,'저장한 값이 엔진에: futOn=true · maxLev=10 · futFeeBp=80 (0.080%)')
    ok(A.inner_text('#f-sw')=='켜짐' and '최대 10배' in A.inner_text('#f-line'),'화면에도 켜짐으로 보임: '+A.inner_text('#f-line'))
    areload(A);A.evaluate("()=>document.querySelector('#admenu button[data-sec=\"fut\"]').click()");A.wait_for_function("app.S&&app.S.ex.cfg.futOn===true&&document.querySelector('#fmax').value!==''")
    ok(A.evaluate('app.S.ex.cfg.maxLev')==10 and A.evaluate('app.S.ex.cfg.futFeeBp')==80 and A.input_value('#fmax')=='10' and A.input_value('#ffee')=='0.080','새로고침해도 저장소에 남아 있음')
    # 범위 밖 값은 저장되지 않는다
    clr=lambda pg:pg.evaluate("{const t=document.querySelector('#toast');t.textContent='';t.hidden=true}")
    clr(A);A.fill('#fmax','101');A.click('#fcf button')
    A.wait_for_function("document.querySelector('#toast').innerText.includes('1~100')&&!document.querySelector('#toast').hidden",timeout=15000)
    ok(A.evaluate('app.S.ex.cfg.maxLev')==10,'최대 배율 101은 저장 안 됨(그대로 10): '+A.inner_text('#toast'))
    clr(A);A.fill('#fmax','0');A.click('#fcf button')
    A.wait_for_function("document.querySelector('#toast').innerText.includes('1~100')&&!document.querySelector('#toast').hidden",timeout=15000)
    ok(A.evaluate('app.S.ex.cfg.maxLev')==10,'최대 배율 0은 저장 안 됨(그대로 10)')
    clr(A);A.fill('#fmax','10');A.fill('#ffee','1.5');A.click('#fcf button')
    A.wait_for_function("document.querySelector('#toast').innerText.includes('0~1%')&&!document.querySelector('#toast').hidden",timeout=15000)
    ok(A.evaluate('app.S.ex.cfg.futFeeBp')==80 and A.evaluate('app.S.ex.cfg.maxLev')==10,'수수료 1.5%%는 저장 안 됨(그대로 80): '+A.inner_text('#toast'))
    clr(A);A.fill('#ffee','abc');A.click('#fcf button')
    A.wait_for_function("document.querySelector('#toast').innerText.includes('소수 셋째')&&!document.querySelector('#toast').hidden",timeout=15000)
    ok(A.evaluate('app.S.ex.cfg.futFeeBp')==80,'숫자가 아니면 저장 안 됨: '+A.inner_text('#toast'))
    # 켠 뒤 회원 화면에서 futOpen이 되고, 저장한 수수료·배율 한도를 따른다
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs')
    M.wait_for_function("app.S&&app.S.ex.cfg.futOn===true&&LuxUI.price&&LuxUI.price()>0",timeout=20000)
    admhelp.runk_def(M);M.evaluate("runK(s=>Lux.xfer(s,1,'s2f',500000000),'')")
    M.wait_for_function("Lux.futBal(app.S,1)>=500000000",timeout=15000)
    admhelp.runk_def(M);M.evaluate("runK(s=>Lux.futOpen(s,1,1,{margin:100000000,lev:11,tpPct:0,slPct:0},{now:Date.now(),px:LuxUI.price(),at:Date.now()}),'열림')")
    M.wait_for_function("document.querySelector('#toast').innerText.includes('1~10배')",timeout=15000)
    ok(M.evaluate("(app.S.ex.pos||[]).filter(p=>p.st==='open').length")==0,'저장한 최대 배율(10배)을 넘으면 거절: '+M.inner_text('#toast'))
    admhelp.runk_def(M);M.evaluate("runK(s=>Lux.futOpen(s,1,1,{margin:100000000,lev:10,tpPct:0,slPct:0},{now:Date.now(),px:LuxUI.price(),at:Date.now()}),'열림')")
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    pos=M.evaluate("app.S.ex.pos.find(p=>p.st==='open')")
    ok(pos['lev']==10 and pos['feeBp']==80,'열린 포지션이 저장한 값을 따름: 배율 %s · 수수료 %s(0.080%%)'%(pos['lev'],pos['feeBp']))
    exp=M.evaluate("(p=>Number(BigInt(p.qty)*BigInt(p.ep)*80n/(100000000n*100000n)))(app.S.ex.pos.find(p=>p.st==='open'))")
    ok(pos['feeIn']==exp and abs(pos['feeIn']/1e6-0.8)<0.001 and int(pos['qty'])>1000000,'진입 수수료 0.8±0.001·수량 100만 사토시 이상: 수수료 %.6f 수량 %s / '%(pos['feeIn']/1e6,pos['qty'])+'진입 수수료가 0.080%%로 계산됨: %.6f 시험 USDT'%(pos['feeIn']/1e6))
    ok(M.evaluate("Lux.check(app.S)"),'회원 화면 자료 검사(Lux.check) 통과')
    # 다시 끄면 새 진입이 막힌다
    admhelp.runk_def(A);A.evaluate("runK(s=>Lux.futSwitch(s,false),'')");A.wait_for_function("app.S.ex.cfg.futOn===false")
    M.reload();M.wait_for_selector('#tabs');M.wait_for_function("app.S&&app.S.ex.cfg.futOn===false")
    ok(M.evaluate("(app.S.ex.pos||[]).filter(p=>p.st==='open').length")==1,'다시 꺼도 이미 열린 포지션은 남아 있다')
    # 캡처: PC · 휴대폰
    areload(A);A.evaluate("()=>document.querySelector('#admenu button[data-sec=\"fut\"]').click()");A.wait_for_function("document.querySelector('#fmax').value!==''")
    A.locator('#futc').scroll_into_view_if_needed();A.screenshot(path='/tmp/shots/admin_fut_pc.png')
    A.set_viewport_size({'width':390,'height':844});A.wait_for_timeout(300)
    ovf=A.evaluate("(()=>{const e=document.querySelector('#futc');return [e.scrollWidth>e.clientWidth+1,document.documentElement.scrollWidth>390]})()")
    ok(ovf==[False,False],'휴대폰 폭(390px)에서 선물 칸 가로 넘침 없음: %s'%ovf)
    A.locator('#futc').scroll_into_view_if_needed();A.screenshot(path='/tmp/shots/admin_fut_phone.png')
    ok([h for h in hosts if 'api.bybit.com' not in h and 'localhost:8765' not in h and h!='https://bkhnpuymukgsdkbhtnlm.supabase.co']==[],'바깥 주소는 api.bybit.com·허용된 supabase 주소뿐: %s'%sorted(hosts))
    ok(errs==[],'화면 오류 없음: %s'%errs[:3])
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'))
luxskip.finish(bad,skip)
