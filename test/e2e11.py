import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
# 차트 아래 표 [체결 내역]/[거래 이력] 탭 시험 (Bybit은 모의)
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
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR',timezone_id='America/New_York')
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
    import re
    M.set_viewport_size({'width':1600,'height':1000})
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000);PRICE['v']=90000.5
    # 분할매수: 3회 매수 → 1회 매도(익절) / 그리드: 2칸 왕복 + 1칸은 진행 중
    M.evaluate("""(async()=>{await app.run(s=>{const T0=Date.now()-6*3600e3,MIN=60000,P=1e6;
      const d=Lux.botCreate(s,1,{type:'dca',name:'분할 3매수',budget:1000*P,intervalMin:15,perUsdt:100*P,tpBp:300,firstNow:true},T0);Lux.botOn(s,1,d,T0+1000);
      [90000,89000,88000].forEach((p,i)=>Lux.botTick(s,{now:T0+3000+i*16*MIN,px:p*P,at:T0+3000+i*16*MIN}));
      const bd=s.ex.bots.find(b=>b.id===d),avg=bd.state.costU*1e8/bd.state.heldSat;Lux.botTick(s,{now:T0+3000+50*MIN,px:Math.ceil(avg*1.0301),at:T0+3000+50*MIN});
      const g=Lux.botCreate(s,1,{type:'grid',name:'격자 왕복',budget:1000*P,low:88000*P,high:92000*P,cells:4,perCell:100*P,stopPx:0},T0+60*MIN),lv=Lux.gridLv(s.ex.bots.find(b=>b.id===g).cfg);
      Lux.botOn(s,1,g,T0+61*MIN);let t=T0+62*MIN;const tk=p=>{t+=20000;Lux.botTick(s,{now:t,px:p,at:t})};
      tk(91500*P);tk(lv[3]-P);tk(lv[2]-P);tk(lv[3]+P);tk(lv[4]+P);tk(lv[3]-P);Lux.botOff(s,1,g,t+1000)},'')})()""")
    M.wait_for_timeout(1500)
    ids=M.evaluate("app.S.ex.bots.map(b=>[b.id,b.name,b.st])");gid=[i for i,n,s_ in ids if n=='격자 왕복'][0];did=[i for i,n,s_ in ids if n=='분할 3매수'][0]
    M.goto('about:blank');M.goto(U+'bot.html'+Q+'#b%d'%gid);M.wait_for_function("LuxChart.state==='ok'&&LuxChart.candles.length>=2000",timeout=20000);M.wait_for_timeout(1200)
    ok(M.is_visible('#fp-fills') and not M.is_visible('#fp-hist') and 'on' in M.get_attribute('#ftabs [data-ft=fills]','class'),'기본은 [체결 내역] 탭')
    ok(M.is_visible('#ftabs [data-ft=hist]') and '거래 이력' in M.inner_text('#ftabs') and not M.is_visible('#tzbox'),'탭 두 개 [체결 내역] [거래 이력], 시간대 선택은 거래 이력에서만')
    M.locator('#fillbox').screenshot(path='/tmp/shots/tab_fills_pc.png')
    nrows=M.evaluate("document.querySelectorAll('#d-fills tbody tr:not(.none)').length");ok(nrows==5,'체결 내역은 지금 표 그대로 체결 한 건씩 (5건): %d'%nrows)
    M.click('#ftabs [data-ft=hist]');M.wait_for_selector('#fp-hist',state='visible');M.wait_for_selector('#tzbox',state='visible')
    ok(M.is_visible('#fp-hist') and not M.is_visible('#fp-fills') and M.is_visible('#tzbox'),'[거래 이력] 탭으로 바뀌고 시간대 선택이 나타남')
    def num(t):return float(t.replace('−','-').replace(',','').replace('+',''))
    def title():
        t=M.inner_text('#hist-title');m=re.match(r'거래 이력 \((\d+)건 · 합계 ([+−\-]?[\d,.]+) USDT\)',t);return t,m
    t,m=title();ok(m is not None,'제목 형식 "거래 이력 (N건 · 합계 ±X USDT)": '+t)
    real=M.evaluate("Lux.botView(app.S,%d,null).realized"%gid)/1e6
    ok(m and int(m.group(1))==3 and abs(num(m.group(2))-real)<1e-6,'그리드: 3건(청산 2 + 진행 중 1), 합계 %s = 장부 확정손익 %.6f'%(m.group(2) if m else None,real))
    rows=M.evaluate("[...document.querySelectorAll('#d-hist tbody tr')].map(r=>[r.className,r.innerText.replace(/\\s+/g,' ')])")
    ok(sum(1 for c,_ in rows if c=='cl')==2 and sum(1 for c,_ in rows if c=='op')==1,'청산 2줄·진행 중 1줄: '+str([c for c,_ in rows]))
    op=[x for c,x in rows if c=='op'][0];ok('진행 중' in op and '평가' in op,'안 판 칸은 "진행 중"과 평가손익: '+op[:80])
    ok(M.evaluate("[...document.querySelectorAll('#d-hist thead th')].map(x=>x.innerText).join('|')")=='진입 → 청산 시각|진입가|청산가|수수료 (USDT 환산)|순손익|진입 사유|청산 사유','칸 구성 7개')
    M.locator('#fillbox').screenshot(path='/tmp/shots/tab_hist_pc.png')
    # 시간대
    def first_time():return M.evaluate("document.querySelector('#d-hist tbody tr.cl td:first-child .tl').textContent").split('→')[0].strip()
    k=first_time();M.select_option('#tzsel','UTC');M.wait_for_timeout(300);u=first_time();M.select_option('#tzsel','local');M.wait_for_timeout(300);l=first_time()
    from datetime import datetime
    f=lambda x:datetime.strptime(x,'%Y-%m-%d %H:%M')
    ok((f(k)-f(u)).total_seconds()==9*3600,'KST는 UTC보다 9시간 앞: KST %s / UTC %s'%(k,u))
    ok((f(l)-f(u)).total_seconds() in (-5*3600,-4*3600),'현지 시간(시험 브라우저 뉴욕)은 UTC와 -5(-4)시간: 현지 %s'%l)
    # 저장
    M.reload();M.wait_for_function("LuxChart.state==='ok'");M.wait_for_timeout(800)
    ok(M.is_visible('#fp-hist') and M.input_value('#tzsel')=='local','새로고침해도 선택한 탭·시간대가 저장됨')
    ks=M.evaluate("Object.keys(localStorage).filter(k=>/fills_tab|hist_tz/.test(k))");ok(set(ks)=={'lux_fills_tab','lux_hist_tz'},'저장 키는 lux_ 로 시작: %s'%ks)
    M.select_option('#tzsel','Asia/Seoul')
    # 선택한 봇 기준: 분할매수(종료된 봇)
    M.click('[data-tab=list]');M.click('#closedbox summary');M.evaluate("document.querySelector('#closed-list #bot-%d [data-act=detail]').click()"%did);M.wait_for_timeout(1200)
    t,m=title();real=M.evaluate("Lux.botView(app.S,%d,null).realized"%did)/1e6
    ok(m and int(m.group(1))==1 and abs(num(m.group(2))-real)<1e-6 and real>0,'분할매수 3회 매수·1회 매도: 1건, 합계 %s = 장부 확정손익 %.6f'%(m.group(2) if m else None,real))
    M.click('#d-hist tbody tr td:first-child');M.wait_for_selector('#d-hist tbody tr.xo')   # 12-26 한 건 한 줄: 나머지 칸은 줄을 눌러 펼친 뒤에 보인다
    r=M.inner_text('#d-hist tbody tr');ok('매수 3회' in r and '익절' in r and '평균단가' in r and 'ㅡ' not in r,'분할매수는 한 줄(진입가=평균단가, 매수 3회, 청산 사유 익절): '+r.replace('\n',' ')[:110])
    ok('분할 3매수' in t,'제목이 선택한 봇 기준')
    # 휴대폰: 두 열 카드
    M.set_viewport_size({'width':390,'height':844});M.wait_for_timeout(500)
    ok(not M.is_visible('#d-hist thead') and M.evaluate("getComputedStyle(document.querySelector('#d-hist tbody tr')).display")=='flex' and M.evaluate("document.querySelector('#d-hist').classList.contains('mob')") and not M.evaluate("document.documentElement.scrollWidth>innerWidth"),'휴대폰: 표 머리줄 없이 카드, 가로 넘침 없음')
    M.locator('#fillbox').screenshot(path='/tmp/shots/tab_hist_phone.png')
    M.click('#ftabs [data-ft=fills]');M.wait_for_selector('#fp-fills',state='visible');ok(M.is_visible('#fp-fills'),'휴대폰에서도 탭 전환');M.locator('#fillbox').screenshot(path='/tmp/shots/tab_fills_phone.png')
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'))
luxskip.finish(bad,skip)
