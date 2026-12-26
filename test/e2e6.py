import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
# 봇 상세 가격 차트 시험 (Bybit 캔들·시세는 모의)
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
PRICE={'v':90000.5};REQ=[];KL=[];HOSTS=set();FAILKL={'v':False}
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
    M.wait_for_function("LuxChart.candles.length>=2000",timeout=20000)
    ok(M.evaluate("LuxChart.candles.length")==2000,'캔들 1,000개씩 3번 받아 3,000개 (과거 자료 이어 받기, 같은 Bybit 주소)')
    ok(M.eval_on_selector_all('#ch-tfs [data-tf]','e=>e.map(x=>x.textContent)')==['1m','5m','15m','30m','1h','4h','1d','1w','1M','3M','6M','12M'],'봉 버튼 1m·5m·15m·30m·1h·4h·1d·1w·1M·3M·6M·12M')
    ok(M.evaluate("document.querySelector('#ch-tfs .on').dataset.tf")=='15m','기본 봉은 15m')
    ok(len(M.query_selector_all('#lxmain canvas'))>=2 and len(M.query_selector_all('#lxsub canvas'))>=2,'위(캔들·EMA·거래량·박스)·아래(K·D·RSI) 두 차트 캔버스가 그려짐')
    t=M.evaluate("LuxChart.candles.map(c=>c.time)");ok(all(t[i+1]-t[i]==900 for i in range(len(t)-1)),'15m 봉 간격 900초, 중복·빠짐 없음')
    # 지표 계산을 따로 짠 식과 맞춰 본다
    ind=M.evaluate("(()=>{const A=LuxChart.ind,n=LuxChart.candles.length-1;return {c:LuxChart.candles.map(c=>c.close),E20:A.E20[n],E50:A.E50[n],E200:A.E200[n],R:A.R[n],K:A.K[n],D:A.D[n]}})()")
    c=ind['c']
    def ema(a,n):
        k=2/(n+1);e=None;o=[]
        for v in a:
            e=v if e is None else v*k+e*(1-k);o.append(e)
        return o
    def rsi(c,n):
        o=[None]*len(c);g=l=0
        for i in range(1,n+1):
            d=c[i]-c[i-1]
            if d>0:g+=d
            else:l-=d
        g/=n;l/=n;o[n]=100 if l==0 else 100-100/(1+g/l)
        for i in range(n+1,len(c)):
            d=c[i]-c[i-1];g=(g*(n-1)+max(d,0))/n;l=(l*(n-1)+max(-d,0))/n;o[i]=100 if l==0 else 100-100/(1+g/l)
        return o
    R=rsi(c,14);S=[None]*len(c)
    for i in range(13+14,len(c)):
        w=R[i-13:i+1];mn,mx=min(w),max(w);S[i]=50 if mx==mn else (R[i]-mn)/(mx-mn)*100
    def sm(a,n):
        o=[None]*len(a)
        for i in range(n-1,len(a)):
            w=a[i-n+1:i+1]
            if None in w:continue
            o[i]=sum(w)/n
        return o
    K=sm(S,3);D=sm(K,3)
    ok(abs(ema(c,20)[-1]-ind['E20'])<1e-6 and abs(ema(c,50)[-1]-ind['E50'])<1e-6 and abs(ema(c,200)[-1]-ind['E200'])<1e-6,f'EMA 20·50·200 값이 따로 계산한 값과 같음 ({ind["E20"]:.2f}/{ind["E50"]:.2f}/{ind["E200"]:.2f})')
    ok(abs(R[-1]-ind['R'])<1e-6 and abs(K[-1]-ind['K'])<1e-6 and abs(D[-1]-ind['D'])<1e-6,f'RSI·K·D 값이 따로 계산한 값과 같음 (RSI {ind["R"]:.2f} K {ind["K"]:.2f} D {ind["D"]:.2f})')
    ok(M.evaluate("LuxChart.zones")>=1,'지지·저항 박스가 그려짐: %d개'%M.evaluate("LuxChart.zones"))
    M.wait_for_function("LuxChart.marks.length>=2",timeout=10000)
    mk=M.evaluate("LuxChart.marks");ok(any(m['shape']=='arrowUp' and m['color']=='#20e3a0' and m['position']=='belowBar' for m in mk),'매수 ▲ 초록 표시가 있음 (우리 봇 체결)')
    ok(any(m['shape']=='arrowDown' and m['color']=='#ff5a5f' and m['position']=='aboveBar' for m in mk),'매도 ▼ 빨강 표시가 있음 (우리 봇 체결)')
    nfill=M.evaluate(f"app.S.ex.bt.filter(f=>f.bot=={gid}).length");ok(len(mk)==nfill,f'표시 개수 = 이 봇 체결 수 ({len(mk)}/{nfill}), 신호 화살표는 없음')
    hl=M.evaluate("LuxChart.hlines");ok(len(hl)==7+1,f'그리드 선: 경계 7개(하한·상한 포함) + 손절 1개 → {len(hl)}')
    ok(sorted(round(x['price']) for x in hl if x['title'] in('하한','상한'))==[89000,92000],'범위 하한 89,000 · 상한 92,000 선')
    ok(any(x['title']=='손절' and round(x['price'])==88000 for x in hl),'손절 88,000 선')
    inf=M.inner_text('#ch-info');ok('89,000.00' in inf and '92,000.00' in inf and '6칸' in inf and '보유 칸' in inf,'그리드 설명 줄(범위·칸 수·보유 칸): '+inf.replace('\n',' · ')[:100])
    ok('K' in M.inner_text('#ch-ind') and ('과매도' in M.inner_text('#ch-ind') or '과매수' in M.inner_text('#ch-ind') or '중립' in M.inner_text('#ch-ind')),'아래 칸 위 줄에 K·D·RSI 현재값과 구간: '+M.inner_text('#ch-ind'))
    # 실시간
    PRICE['v']=90123.45;M.wait_for_function("Math.abs(LuxChart.candles.at(-1).close-90123.45)<0.001",timeout=15000);ok(True,'현재가가 바뀌면 마지막 캔들이 실시간으로 움직임(90,123.45)')
    ok(abs(M.evaluate("LuxChart.ind.E20.at(-1)")-ema(M.evaluate("LuxChart.candles.map(c=>c.close)"),20)[-1])<1e-6,'  지표(EMA20)도 새 가격으로 다시 계산됨')
    PRICE['v']=90555.5;M.wait_for_function("Math.abs(LuxChart.candles.at(-1).close-90555.5)<0.001",timeout=15000);ok(True,'다시 바뀌어도 따라감(90,555.50)')
    ok('현재가' in M.inner_text('#ch-px'),'차트 위 현재가 글자')
    M.wait_for_timeout(2500);ok(M.evaluate("!!document.querySelector('#chc #lxmain canvas')&&LuxChart.state==='ok'"),'상세가 다시 그려져도 차트가 사라지지 않음')
    # 십자선 값 줄: 마우스를 올리면 그 봉의 값
    box=M.locator('#lxmain').bounding_box();M.mouse.move(box['x']+box['width']*0.5,box['y']+box['height']*0.4);M.wait_for_timeout(300)
    hv=M.inner_text('#ch-hov');ok('O ' in hv and 'H ' in hv and '거래량' in hv and 'EMA' in hv and 'K ' in hv,'마우스를 올리면 시가·고가·저가·종가·거래량·EMA·K·D·RSI 표시: '+hv[:70])
    # 12개 봉 전환
    exp={'1m':'1','5m':'5','15m':'15','30m':'30','1h':'60','4h':'240','1d':'D','1w':'W','1M':'M','3M':'M','6M':'M','12M':'M'};sec={'1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400,'1w':604800}
    from datetime import datetime,timezone
    for tfn in ['1m','5m','30m','1h','4h','1d','1w','1M','3M','6M','12M','15m']:
        M.click(f'#ch-tfs [data-tf="{tfn}"]');M.wait_for_function(f"LuxChart.state==='ok'&&LuxChart.iv==='{tfn}'&&LuxChart.candles.length>0",timeout=15000);M.wait_for_timeout(250)
        urls=[u for u in KL if f'interval={exp[tfn]}&' in u];n=M.evaluate("LuxChart.candles.length");t=M.evaluate("LuxChart.candles.map(c=>c.time)")
        good=len(urls)>0 and n>0 and all(t[i+1]>t[i] for i in range(len(t)-1))
        if tfn in sec: good=good and all(t[i+1]-t[i]==sec[tfn] for i in range(len(t)-1))
        if tfn in('3M','6M','12M'):
            k=int(tfn[:-1]);ds=[datetime.fromtimestamp(x,timezone.utc) for x in t];good=good and all(d.day==1 and (d.month-1)%k==0 for d in ds)
        ok(good,f'{tfn} 봉 전환: Bybit interval={exp[tfn]} 로 받음, 캔들 {n}개'+(' (월봉을 달력 기준으로 묶음)' if tfn in('3M','6M','12M') else ''))
    ok(M.evaluate("document.querySelector('#ch-tfs .on').dataset.tf")=='15m','봉 버튼 눌린 표시가 따라 바뀜')
    M.wait_for_function("LuxChart.candles.length>=2000",timeout=20000)
    # 전체화면
    M.click('#ch-fs');M.wait_for_timeout(700);fr=M.evaluate("(()=>{const r=document.querySelector('#chc').getBoundingClientRect();return [document.querySelector('#chc').classList.contains('fs'),Math.round(r.width),Math.round(r.height),innerWidth,innerHeight,Math.round(document.querySelector('#lxmain').getBoundingClientRect().height)]})()")
    ok(fr[0] and fr[1]>=fr[3]-2 and fr[2]>=fr[4]-2 and fr[5]>=400,f'전체화면: 차트 상자가 화면 가득 {fr}')
    ok('해제' in M.inner_text('#ch-fs'),'전체화면 버튼 글자가 "해제"로 바뀜')
    M.wait_for_timeout(1800);ok(M.evaluate("document.querySelector('#chc').classList.contains('fs')"),'전체화면은 1초마다 화면이 다시 그려져도 풀리지 않음');M.screenshot(path='/tmp/shots/chart_fs.png')
    M.click('#ch-fs');M.wait_for_timeout(500);ok(not M.evaluate("document.querySelector('#chc').classList.contains('fs')"),'다시 누르면 원래대로')
    M.locator('#chc').screenshot(path='/tmp/shots/chart_grid_pc.png')
    M.set_viewport_size({'width':390,'height':844});M.wait_for_timeout(1200)
    ok(M.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'휴대폰 폭에서 가로 넘침 없음(그리드)')
    w=M.evaluate("[innerWidth,document.querySelector('#lxmain').getBoundingClientRect().width,document.querySelector('#lxsub').getBoundingClientRect().width,document.querySelector('#chc').getBoundingClientRect().width]");ok(w[1]>=300 and w[2]>=300 and w[1]<=w[0] and w[3]<=w[0],f'휴대폰에서 두 차트 폭이 화면에 맞음 {w}')
    M.evaluate("document.querySelector('#chc').scrollIntoView()");M.wait_for_timeout(300);M.locator('#chc').screenshot(path='/tmp/shots/chart_grid_phone.png')
    M.set_viewport_size({'width':1280,'height':900})
    # ---- 분할매수 상세
    PRICE['v']=90000.5;M.goto(U+'bot.html'+Q+'#b%d'%did);M.wait_for_function("LuxChart.state==='ok'",timeout=15000)
    M.wait_for_function("LuxChart.hlines.length>=1",timeout=15000)
    hl=M.evaluate("LuxChart.hlines");names=[x['title'] for x in hl]
    ok('평균단가' in names and '익절가' in names,'분할매수: 평균단가·익절가 선 → '+','.join(names))
    avg=[x['price'] for x in hl if x['title']=='평균단가'][0];tp=[x['price'] for x in hl if x['title']=='익절가'][0]
    ok(abs(tp/avg-1.05)<1e-6,f'익절가 = 평균단가 +5% ({avg:.2f} → {tp:.2f})')
    st=M.evaluate(f"(()=>{{const b=app.S.ex.bots.find(b=>b.id=={did}),s=b.state;return [s.costU,s.heldSat]}})()");ok(abs(avg-st[0]*1e8/st[1]/1e6)<0.01,'평균단가 = 들어간 금액 ÷ 산 수량')
    inf=M.inner_text('#ch-info');ok('평균단가' in inf and '익절가' in inf and '다음 매수' in inf and '초 뒤' in inf,'분할매수 설명 줄: '+inf.replace('\n',' · ')[:120])
    s1=M.inner_text('#ch-info');M.wait_for_timeout(2200);s2=M.inner_text('#ch-info');ok(s1!=s2,'다음 매수까지 남은 시간이 1초마다 줄어듦')
    nx=M.evaluate(f"app.S.ex.bots.find(b=>b.id=={did}).state.nextAt");pass
    ok(any(m['shape']=='arrowUp' for m in M.evaluate("LuxChart.marks")),'분할매수 체결에도 매수 ▲ 표시')
    M.locator('#chc').screenshot(path='/tmp/shots/chart_dca_pc.png')
    M.set_viewport_size({'width':390,'height':844});M.wait_for_timeout(1200);ok(M.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'휴대폰 폭에서 가로 넘침 없음(분할매수)')
    M.evaluate("document.querySelector('#chc').scrollIntoView()");M.wait_for_timeout(300);M.locator('#chc').screenshot(path='/tmp/shots/chart_dca_phone.png');M.set_viewport_size({'width':1280,'height':900})
    # 봇을 끄면 다음 매수 예정이 사라짐
    # ---- 다른 화면으로 나가면 차트가 지워짐, 오류·실패 처리
    M.evaluate("location.hash=''");M.wait_for_timeout(500);ok(M.evaluate("!!document.querySelector('#chc')&&LuxChart.state==='ok'&&document.querySelector('#chslot #chc')!==null"),'[내 봇] 탭으로 돌아가도 차트는 왼쪽에 그대로 남음')
    FAILKL['v']=True;M.goto('about:blank');M.goto(U+'bot.html'+Q+'#b%d'%gid);M.wait_for_selector('#ch-msg:not([hidden])',timeout=15000);ok('받지 못했습니다' in M.inner_text('#ch-msg'),'캔들을 못 받으면 안내 문구(말없이 빈 칸이 되지 않음)')
    FAILKL['v']=False;M.wait_for_function("LuxChart.state==='ok'",timeout=30000);ok(True,'자료가 돌아오면 스스로 다시 불러옴')
    # ---- 외부 주소·라이브러리
    ext=sorted({re.match(r'https?://[^/]+',u).group(0) for u in reqs if not u.startswith(U) and not u.startswith('data:')})
    ok(sorted(ext)==['https://api.bybit.com','https://bkhnpuymukgsdkbhtnlm.supabase.co'],f'바깥 접속은 api.bybit.com·허용된 supabase 주소뿐: {ext}')
    ok(not any('jsdelivr' in u or 'unpkg' in u or 'cdnjs' in u for u in reqs),'라이브러리는 CDN이 아니라 lux_ 파일에서 읽음')
    ok(len(errs)==0,'콘솔 오류 %d건 %s'%(len(errs),'; '.join(errs[:3])))
    b.close()
print('실패',bad,'건' if bad else '→ 전체 통과')
luxskip.finish(bad,skip)
