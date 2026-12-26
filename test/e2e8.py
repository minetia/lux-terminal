import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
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
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.click('[data-tab=new]');M.wait_for_selector('#nb-go')
    # DCA 봇: 분할매수, 익절 5%, 첫 매수 즉시
    M.select_option('#nb-type','dca');M.fill('#nb-name','차트 분할');M.fill('#nb-budget','300');M.fill('#nb-iv','15');M.fill('#nb-per','100');M.fill('#nb-tp','5');M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("document.querySelectorAll('#list .bot').length>=1")
    # 그리드 봇
    M.click('[data-tab=new]');M.select_option('#nb-type','grid');M.fill('#nb-name','차트 그리드');M.fill('#nb-budget','500');M.fill('#nb-low','89000');M.fill('#nb-high','92000');M.fill('#nb-cells','6');M.fill('#nb-cell','50');M.fill('#nb-stop','88000');M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("document.querySelectorAll('#list .bot').length>=2")
    M.evaluate("document.querySelectorAll('#list .bot [data-act=on]').forEach(x=>x.click())");M.wait_for_timeout(300)
    M.evaluate("document.querySelectorAll('#list .bot[data-st=off] [data-act=on]').forEach(x=>x.click())")
    M.wait_for_function("app.S.ex.bt.length>=1",timeout=20000)
    # 그리드 체결: 가격을 칸 아래로 내려 매수, 다시 올려 매도
    PRICE['v']=89400.0;M.wait_for_function("app.S.ex.bt.filter(f=>f.reason&&f.cell!=null).length>=1",timeout=20000)
    PRICE['v']=90600.0;M.wait_for_function("app.S.ex.bt.filter(f=>f.side==='sell'&&f.cell!=null).length>=1",timeout=20000)
    ids=M.evaluate("app.S.ex.bots.map(b=>[b.id,b.type])")
    gid=[i for i,t in ids if t=='grid'][0];did=[i for i,t in ids if t=='dca'][0]
    # ---- 그리드 상세
    M.goto(U+'bot.html'+Q+'#b%d'%gid);M.wait_for_selector('#lxmain canvas',timeout=15000);M.wait_for_function("LuxChart.state==='ok'",timeout=15000)
    M.goto('about:blank')
    # ---- 체결 표 위치·스크롤, 세로 범위, 범위 밖 선 라벨
    for w,h in [(1600,1000),(1280,800),(1024,768),(390,844)]:
        M.set_viewport_size({'width':w,'height':h});M.goto(U+'bot.html'+Q+'#b%d'%gid);M.wait_for_selector('#lxmain canvas',timeout=15000);M.wait_for_function("LuxChart.state==='ok'&&LuxChart.candles.length>=2000",timeout=20000);M.wait_for_timeout(800)
        r=M.evaluate("(()=>{const f=document.querySelector('#fillbox'),t=document.querySelector('#d-fills'),c=document.querySelector('#chc').getBoundingClientRect(),fr=f.getBoundingClientRect();return {inDetail:!!document.querySelector('#detail #d-fills'),below:fr.top>=c.bottom-1,sameLeft:Math.abs(fr.left-c.left)<2,wid:Math.abs(fr.width-c.width)<2,hs:t.scrollWidth>f.clientWidth+1,rows:t.querySelectorAll('tbody tr').length,pageHs:document.documentElement.scrollWidth>innerWidth}})()")
        ok(not r['inDetail'] and r['below'] and r['sameLeft'] and r['wid'],f'{w}px: 체결 표는 패널이 아니라 차트 바로 아래 같은 폭')
        ok(not r['hs'] and not r['pageHs'] and r['rows']>=1,f'{w}px: 체결 표 가로 스크롤 없음 (행 {r["rows"]})')
    M.set_viewport_size({'width':1600,'height':1000});M.goto(U+'bot.html'+Q+'#b%d'%gid);M.wait_for_function("LuxChart.state==='ok'&&LuxChart.candles.length>=2000",timeout=20000)
    M.click('[data-tab=list]');M.click('#bot-%d'%did);M.wait_for_timeout(600)
    ok(M.evaluate("document.querySelector('#d-fills thead th').innerText")=='시각' and '분할' in M.inner_text('#fillbox h2'),'다른 봇을 고르면 체결 표도 그 봇 기준으로 바뀜: '+M.inner_text('#fillbox h2')[:30])
    M.click('#bot-%d'%gid);M.wait_for_timeout(600)
    for tf in ['1m','5m','15m','1h','4h','1d']:
        M.click('#ch-tfs [data-tf="%s"]'%tf);M.wait_for_function("LuxChart.iv=='%s'&&LuxChart.state=='ok'&&LuxChart.candles.length>100"%tf,timeout=20000);M.wait_for_timeout(900)
        fl=M.evaluate("LuxChart.fill");ok(fl is not None and fl>=0.5,f'{tf}: 보이는 캔들이 차트 높이의 {0 if fl is None else round(fl*100)}% 를 채움 (그리드 범위 89,000~92,000이 있어도 늘어나지 않음)')
        px=M.evaluate("LuxChart.hlines.filter(l=>l.title).map(l=>[l.title,l.price])")
        ed=M.evaluate("LuxChart.edges")
        pt=M.evaluate("(()=>{const el=document.querySelector('#lxmain');return null})()")
        out=[t for t,p in px if any(t in e for e in ed)]
        ok(len(out)==len(ed),f'{tf}: 범위 밖 선은 라벨로만 표시 {ed}')
    ok(M.evaluate("LuxChart.hlines.length")>=8,'그리드 선은 그대로 그려짐 (가격 선 8개 이상)')
    # ---- 시세 45,700 · 익절가 54,813 · 1분봉 움직임 0.5% 안팎 (배포 화면에서 납작해 보인 경우)
    # 52,203에서 매수해 평균단가 52,203·익절 +5%(54,813)인 봇을 만든 뒤, 시세가 45,700으로 내려온 상황
    FLAT['on']=True;FLAT['b']=52203.0;PRICE['v']=52203.0
    M.set_viewport_size({'width':1600,'height':1000});M.goto('about:blank');M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    M.click('[data-tab=new]');M.select_option('#nb-type','dca');M.fill('#nb-name','익절선 시험');M.fill('#nb-budget','300');M.fill('#nb-iv','15');M.fill('#nb-per','100');M.fill('#nb-tp','5');M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("app.S.ex.bots.some(b=>b.name==='익절선 시험')")
    nid=M.evaluate("app.S.ex.bots.find(b=>b.name==='익절선 시험').id")
    M.evaluate("document.querySelector('#bot-%d [data-act=on]').click()"%nid);M.wait_for_function("app.S.ex.bt.some(f=>f.bot==%d&&f.side==='buy')"%nid,timeout=20000)
    M.evaluate("document.querySelector('#bot-%d [data-act=off]').click()"%nid);M.wait_for_function("app.S.ex.bots.find(b=>b.id==%d).st==='off'"%nid,timeout=15000)
    FLAT['b']=45700.0;PRICE['v']=45700.0
    M.goto('about:blank');M.goto(U+'bot.html'+Q+'#b%d'%nid);M.wait_for_function("LuxChart.state==='ok'&&LuxChart.candles.length>=2000",timeout=20000)
    M.click('#ch-tfs [data-tf="1m"]');M.wait_for_function("LuxChart.iv=='1m'&&LuxChart.state=='ok'&&LuxChart.candles.length>100",timeout=20000);M.wait_for_timeout(1500)
    M.locator('#chc').screenshot(path='/tmp/shots/flat_1m.png')
    ln=M.evaluate("LuxChart.hlines.map(l=>[l.title,Math.round(l.price)])");ok(any(t=='익절가' and 54700<=p<=54950 for t,p in ln) and any(t=='평균단가' and 52100<=p<=52300 for t,p in ln),'평균단가 ≈52,203 · 익절가 ≈54,813 선이 만들어짐: %s'%ln)
    fl=M.evaluate("LuxChart.fill");ok(fl is not None and fl>=0.5,'시세 45,700·익절가 54,813·1분봉 0.5%%: 캔들이 차트 높이의 %s%% 를 채움'%(None if fl is None else round(fl*100)))
    rg=M.evaluate("(()=>{const e=document.querySelector('#lxmain');return [LuxChart.price(0),LuxChart.price(e.clientHeight)]})()")
    ok(rg[0]<47000 and rg[1]>44500,'세로 범위가 캔들 근처: %.0f ~ %.0f (선 때문에 42,000~58,000으로 늘어나지 않음)'%(rg[1],rg[0]))
    ed=M.evaluate("LuxChart.edges");ok(any('익절가' in e for e in ed),'익절가는 선이 아니라 범위 밖 라벨로 표시: %s'%ed)
    FLAT['on']=False;PRICE['v']=90000.5
    b.close()
import subprocess
r=subprocess.run(['python3','test/stamp.py','--check'],capture_output=True,text=True);ok(r.returncode==0,'bot.html 의 js·css 주소 버전 표시가 파일 내용과 맞음: '+r.stdout.splitlines()[0]);
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'))
luxskip.finish(bad,skip)
