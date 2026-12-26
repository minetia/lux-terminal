import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
# 봇 목록 정리 시험: 종료된 봇 접힌 칸·이름 중복·종료 봇 차트·지우기·처음 선택 (Bybit은 모의)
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
    P=90000*10**6
    def mk(name,typ,close,on=True):
        sp=({'type':'dca','name':name,'budget':300*10**6,'intervalMin':15,'perUsdt':100*10**6,'tpBp':0,'firstNow':True} if typ=='dca' else {'type':'grid','name':name,'budget':500*10**6,'low':89000*10**6,'high':92000*10**6,'cells':6,'perCell':50*10**6,'stopPx':0})
        import json
        M.evaluate("(async()=>{const t=Date.now();await app.run(s=>{const id=Lux.botCreate(s,1,%s,t);%s},'')})()"%(json.dumps(sp),("Lux.botOn(s,1,id,t);Lux.botTick(s,{now:t+3000,px:%d,at:t+3000});Lux.botClose(s,1,id,{px:%d,at:t+9000,now:t+9000})"%(P,P)) if close else ("Lux.botOn(s,1,id,t)" if on else "")))
        M.wait_for_timeout(2500)
    M.set_viewport_size({'width':1600,'height':1000})
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000);PRICE['v']=90000.5
    # 봇이 하나도 없을 때: 아무것도 선택하지 않음
    ok(M.evaluate("sel")is None,'봇이 없으면 아무것도 선택하지 않은 상태')
    mk('적립 봇','dca',True);mk('그리드 봇','grid',True)
    M.goto('about:blank');M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_timeout(1500)
    ok(M.evaluate("sel")is None and M.evaluate("document.querySelectorAll('#list .bot').length")==0,'운영 중인 봇이 없고 종료된 봇만 있으면 새로 열 때 아무것도 선택하지 않음')
    ok(M.is_visible('#closedbox') and '종료된 봇 (2)' in M.inner_text('#closed-sum') and not M.is_visible('#closed-list .bot'),'종료된 봇은 접힌 칸 "종료된 봇 (2)"에 들어가 있음')
    mk('적립 봇','dca',False,True);mk('그리드 봇2','grid',False,False)
    M.goto('about:blank');M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_timeout(1500)
    ids=M.evaluate("app.S.ex.bots.map(b=>[b.id,b.name,b.st])");on=[i for i,n,s in ids if s=='on'][0]
    ok(M.evaluate("sel")==on,'새로 열면 운영 중(켜진) 봇이 먼저 선택됨: %s'%ids)
    ok(M.evaluate("document.querySelectorAll('#list .bot').length")==2 and M.evaluate("document.querySelectorAll('#list .bot[data-st=closed]').length")==0,'[내 봇] 목록에는 운영 중인 봇만 (2개)')
    M.click('[data-tab=list]');M.click('#closedbox summary');M.wait_for_timeout(300)
    ok(M.is_visible('#closed-list .bot') and M.evaluate("document.querySelectorAll('#closed-list .bot').length")==2,'펼치면 종료된 봇 카드 2개')
    tx=M.inner_text('#closed-list .bot');ok('만든 날' in tx and '종료 날' in tx and '2026-' in tx,'종료된 카드에 만든 날짜·종료 날짜: '+tx.split('만든 날')[1][:45].replace('\n',' '))
    ok(M.is_visible('#closed-list [data-act=hide]') and not M.is_visible('#closed-list [data-act=close]') and not M.is_visible('#closed-list [data-act=on]'),'종료된 카드: [목록에서 지우기]만 있고 켜기·종료 단추 없음')
    # 이름 중복
    M.click('[data-tab=new]');M.fill('#nb-name','적립 봇');M.wait_for_timeout(200)
    ok(M.is_visible('#nb-nameerr') and '같은 이름의 운영 중인 봇' in M.inner_text('#nb-nameerr') and M.is_disabled('#nb-go'),'운영 중인 봇과 같은 이름이면 만들기 화면에 이유를 보이고 만들기 단추가 막힘: '+M.inner_text('#nb-nameerr')[:40])
    M.fill('#nb-name','그리드 봇');M.wait_for_timeout(200);ok(not M.is_visible('#nb-nameerr') and not M.is_disabled('#nb-go'),'종료된 봇과만 같은 이름이면 허용(안내 없음)')
    # 종료된 봇을 선택하면 선 없음, 체결 ▲▼·표는 그대로
    M.click('[data-tab=list]');cid=M.evaluate("app.S.ex.bots.find(b=>b.st==='closed'&&b.type==='dca').id");M.evaluate("document.querySelector('#closed-list #bot-%d [data-act=detail]').click()"%cid);M.wait_for_function("LuxChart.state==='ok'&&LuxChart.candles.length>=2000",timeout=20000);M.wait_for_timeout(1500)
    nm=M.evaluate("LuxChart.hlines.length");ok(nm==0,'종료된 봇을 고르면 상한·하한·그리드·평균단가·익절가 선이 없음 (선 %d개)'%nm)
    ok(M.evaluate("LuxChart.marks.length")>=1 and M.evaluate("document.querySelectorAll('#d-fills tbody tr:not(.none)').length")>=1,'체결 표시 ▲▼ %d개와 체결 내역 표는 그대로'%M.evaluate("LuxChart.marks.length"))
    ok('종료된 봇' in M.inner_text('#ch-info'),'차트 아래 줄에 종료된 봇 안내')
    # 목록에서 지우기: 확인 창 → 취소 / 확인
    bt0=M.evaluate("app.S.ex.bt.length");led0=M.evaluate("app.S.ex.led.length")
    M.click('[data-tab=list]');M.evaluate("document.querySelector('#closed-list #bot-%d [data-act=hide]').click()"%cid);M.wait_for_selector('#dlg[open]');ok('지우지 않고' in M.inner_text('#dm'),'지우기 전에 확인 창: '+M.inner_text('#dm')[:50].replace('\n',' '));M.click('#dn');M.wait_for_timeout(300)
    ok(M.evaluate("app.S.ex.bots.find(b=>b.id==%d).hidden")%cid if False else M.evaluate("!app.S.ex.bots.find(b=>b.id==%d).hidden"%cid),'취소하면 그대로')
    M.evaluate("document.querySelector('#closed-list #bot-%d [data-act=hide]').click()"%cid);M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("app.S.ex.bots.find(b=>b.id==%d).hidden===true"%cid,timeout=8000)
    M.wait_for_function("document.querySelector('#closed-sum').innerText.includes('종료된 봇 (1)')&&document.querySelectorAll('#closed-list .bot').length===1");ok('종료된 봇 (1)' in M.inner_text('#closed-sum') and M.evaluate("document.querySelectorAll('#closed-list .bot').length")==1,'지우면 종료된 봇 (1)로 줄어듦')
    ok(M.evaluate("app.S.ex.bt.length")==bt0 and M.evaluate("app.S.ex.led.length")==led0 and M.evaluate("app.S.ex.bots.some(b=>b.id==%d)"%cid),'자료는 지워지지 않음(봇·체결·장부 그대로, 표시만 숨김)')
    ok(M.evaluate("sel")==on,'선택하고 있던 종료 봇을 지우면 운영 중인 봇이 다시 선택됨')
    # 옛 자료: closedAt·hidden 없는 종료 봇
    M.evaluate("(async()=>{await app.run(s=>{const b=s.ex.bots.find(b=>b.st==='closed'&&!b.hidden);delete b.closedAt;delete b.hidden},'')})()");M.wait_for_timeout(1200)
    tx=M.inner_text('#closed-list .bot');ok('종료 날' in tx and '(마지막 체결)' in tx or '미확인' in tx,'옛 종료 봇(종료 시각 없음)도 그대로 보임: '+tx.split('종료 날')[1][:40].replace('\n',' '))
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'))
luxskip.finish(bad,skip)
