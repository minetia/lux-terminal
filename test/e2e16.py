import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
# 관리자 화면 칸은 위쪽 메뉴(.msec) 뒤에 나뉘어 있다: 칸을 건드리기 전에 그 칸이 든 메뉴를 먼저 눌러 연다.
from playwright.sync_api import Page as _Pg
def _secwrap(n):
    o=getattr(_Pg,n)
    def f(self,sel,*a,**k):
        if isinstance(sel,str):
            if n=='wait_for_selector' and not k.get('state') and len(a)==0:
                try: o(self,sel,state='attached')
                except Exception: pass
            try: self.evaluate("s=>{const e=document.querySelector(s);const m=e&&e.closest('.msec');if(m&&m.hidden){const b=document.querySelector('#admenu button[data-sec=\"'+m.dataset.sec+'\"]');b&&b.click()}}",sel)
            except Exception: pass
        return o(self,sel,*a,**k)
    setattr(_Pg,n,f)
for _n in ('fill','click','select_option','check','uncheck','dblclick','press','type','focus','hover','wait_for_selector','set_input_files'): _secwrap(_n)
# 4단계 바로잡기: 자동매매는 선물 전용. 현물 봇은 [현물 봇] 쪽에만 있다. (Bybit은 모의)
# 켜짐: 맨 위 [현물 봇]·[선물] 구분 · [선물]은 [주문][자동매매][자동 상세][반자동] · [자동매매]에 현물 봇 0개
import re,json,math,time,os,sys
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
PRICE={'v':90000.5};KL=[];SIGBARS={'on':False}
from datetime import datetime,timezone,timedelta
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
    iv=re.search(r'interval=(\w+)',u).group(1)
    if iv=='60' and 'limit=400' in u and SIGBARS['on']:
        # 자동매매용 1시간 봉 400개: 마지막 확정 봉(끝에서 둘째)에서 롱 신호가 나오게 만든 모양 (주기 9봉)
        t0=int(time.time())//3600*3600;rows=[]
        for k in range(400):
            c=90000+2680*math.sin((399-k+7)*2*math.pi/9);rows.append([str((t0-k*3600)*1000),'%.2f'%(c-10),'%.2f'%(c+40),'%.2f'%(c-40),'%.2f'%c,'10','1'])
        route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':rows}}));return
    em=re.search(r'end=(\d+)',u);end=int(em.group(1)) if em else int(time.time()*1000)
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':mkbars(iv,end,1000)}}))
def tick(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1);px=PRICE['v'] if sym=='BTCUSDT' else 1.5
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':str(px),'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
Q='?tick=1000&hb=1000&stale=4000'
os.makedirs('/tmp/shots',exist_ok=True)
VIS="e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0}"
OVL="""(()=>{const els=[...document.querySelectorAll('.tright :is(label,input,select,button,small,b,.mut,.bot,.fh,.ord-ph,#fa-sigtx)')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0});
const bad=[];for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i],b=els[j];if(a.contains(b)||b.contains(a))continue;const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1)bad.push((a.id||a.className||a.tagName)+' x '+(b.id||b.className||b.tagName))}
const out=els.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left<-1}).map(e=>e.id||e.className||e.tagName);
return{n:els.length,bad:bad.slice(0,5),out:out.slice(0,5),hs:document.documentElement.scrollWidth>innerWidth}})()"""
def chk(pg,name):
    r=pg.evaluate(OVL);ok(r['n']>3 and not r['hs'] and not r['bad'] and not r['out'],'%s: 가로 넘침 없음 · 겹침 없음 (검사한 칸 %d개) %s'%(name,r['n'],r if (r['bad'] or r['out'] or r['hs']) else ''))
TABS="[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.innerText.trim()).join()"
SEGS="[...document.querySelectorAll('#seg [data-seg]')].map(b=>b.innerText.trim()).join()"
VISBOTS="[...document.querySelectorAll('.tright .bot[data-bid]')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0}).length"
def run(pg,sel):
    pg.click(sel)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR')
    cx.route('https://api.bybit.com/v5/market/kline*',kline);cx.route('https://api.bybit.com/v5/market/tickers*',tick)
    def _botall(route):   # 시험용: 화면은 btc-pon 통과 프리셋만 고르게 보여 주는데 지금 통과가 하나도 없다. 그 거름만 끄고(전부 통과로 본다) 나머지는 그대로 본다.
        r=route.fetch();b=r.text().replace("const presetPass=k=>{const pi=PRESET_INFO[k];return pi&&/통과/.test(pi.test)};","const presetPass=k=>!!PRESET_INFO[k];")
        route.fulfill(response=r,body=b)
    cx.route('**/bot.html*',_botall)
    errs=[];hosts=set()
    cx.on('request',lambda r:hosts.add(re.sub(r'^(https?://[^/]+).*',r'\1',r.url)))
    A=cx.new_page();A.on('pageerror',lambda e:errs.append('admin:'+str(e)))
    admhelp.enter(A,U);A.wait_for_selector('#ml tr');A.wait_for_function("document.querySelector('#fmax').value!==''")
    A.fill('#lmax','0');A.click('#lf button');A.wait_for_function("app.S.ex.cfg.dayMaxLux===0",timeout=15000)   # 변환 한도 저장 단추
    if not A.evaluate("app.S.ex.cfg.botOn"): A.click('#b-onb')   # 자동매매 전체 스위치 단추
    A.wait_for_function("app.S.ex.cfg.botOn===true",timeout=15000)
    admhelp.runk_def(A);A.evaluate("runK(s=>Lux.credit(s,1,2000000,'시험'),'')")   # 단추 없음: 회원에게 LUX 넣기
    A.wait_for_function("Lux.bal(app.S,1)>=2000000",timeout=15000)
    M=cx.new_page();M.on('pageerror',lambda e:errs.append('member:'+str(e)));M.on('dialog',lambda d:d.accept())   # [청산] 확인 창(12-24)은 확인
    M.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errs.append(m.text))
    M.goto(U+'login.html');M.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");M.goto(U+'main.html')
    M.wait_for_function("app.S&&app.S.ex")
    M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    M.select_option('#cf','LUX');M.select_option('#ct','tUSDT');M.fill('#ca','2000000');M.click('#qb')
    M.wait_for_selector('#qbox:not([hidden])');M.click('#qgo');M.wait_for_selector('#cd[open]');M.click('#cy')   # 변환 화면 단추
    M.wait_for_function("Lux.exBal(app.S,1,'spot','tUSDT')>1000000000")
    # 꺼진 채로 현물 봇 하나를 만들어 둔다(선물이 켜지면 [현물 봇] 쪽에서 보여야 하고 [자동매매]에는 없어야 한다)
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    ok(M.evaluate("app.S.ex.cfg.futOn")==False,'꺼짐 상태로 시작')
    ok(M.evaluate(TABS)=='내 봇,만들기,상세' and M.evaluate("!document.querySelector('#seg')"),'꺼짐: 탭 셋 · [현물 봇]/[선물] 구분 없음')
    M.click('[data-tab=new]');M.wait_for_selector('#nb-go')
    M.fill('#nb-name','첫 봇');M.fill('#nb-budget','600');M.fill('#nb-per','100');M.fill('#nb-iv','30')
    M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("(app.S.ex.bots||[]).length==1")
    bid=M.evaluate("app.S.ex.bots[0].id")
    M.wait_for_selector('#bot-%d [data-act=on]'%bid,timeout=20000)
    M.evaluate("document.querySelector('#bot-%d [data-act=on]').click()"%bid)
    M.wait_for_function("app.S.ex.bt.length>=1",timeout=20000)
    # 선물 켜기 + 자금
    A.click('#f-onb')   # 선물 켜기 단추(배율·수수료 칸은 그대로)
    A.wait_for_function("app.S.ex.cfg.futOn===true",timeout=15000)
    A.fill('#fmax','10');A.fill('#ffee','0.080');A.click('#fcf button')
    A.wait_for_function("app.S.ex.cfg.maxLev===10&&app.S.ex.cfg.futFeeBp===80",timeout=15000)
    admhelp.xfer_s2f(cx,M,U,500)   # 이체 화면 단추(새 탭)
    M.wait_for_function("Lux.futBal(app.S,1)>=500000000",timeout=30000)
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    # ---------- 선물 거래를 차트에 표시 ----------
    BEFORE=os.environ.get('BEFORE')=='1'
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    M.wait_for_function("LuxChart.state==='ok'&&LuxChart.candles.length>100",timeout=20000)
    ok(M.evaluate("document.querySelector('#seg .on').dataset.seg")=='fut','[선물] 선택')
    PX=M.evaluate("LuxUI.priceInfo().px")
    # 자동 롱(15m, 익절·손절 없음) 1건을 3시간 전에 열고 1시간 전에 닫은 뒤, 수동 숏을 지금 연다. 시세는 열린 포지션 선이 보이도록 같은 값
    admhelp.runk_def(M)   # 단추 없음: 옛 시각의 자동 롱 한 건 + 수동 숏
    M.evaluate("""(async()=>{const p=LuxUI.priceInfo(),h=3600e3,T=k=>({px:p.px,at:Date.now()-k*h,now:Date.now()-k*h});
     await runK(s=>{Lux.futOpen(s,1,1,{margin:100000000,lev:5,auto:1,tf:'15m'},T(3))},'');
     await runK(s=>{const t={px:Math.round(p.px*1.01),at:Date.now()-h,now:Date.now()-h};Lux.futClose(s,1,'신호 반전',t.px,t)},'');
     await runK(s=>{Lux.futOpen(s,1,-1,{margin:100000000,lev:10,auto:0,tpPct:2,slPct:1},{px:p.px,at:Date.now()-600e3,now:Date.now()-600e3})},'');})()""")
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.who===1).length===2",timeout=15000)
    if BEFORE:
        M.wait_for_timeout(2500)
        n=M.evaluate("(window.FutChart?window.FutChart.marks().length:0)")
        leg=M.evaluate("(()=>{const l=document.querySelector('#chc .chleg');return [...l.querySelectorAll('span')].filter(e=>e.getBoundingClientRect().width>0).map(e=>e.innerText.trim()).join(' / ')})()")
        ok(n>=2,'[선물]인데 차트에 선물 진입·청산 표시가 있다 (지금 표시 %d개)'%n)
        ok(M.evaluate("(window.FutChart?window.FutChart.lines().length:0)")>=2,'[선물]인데 열린 포지션 선(진입가·청산가 등)이 있다 (지금 %d개)'%M.evaluate("(window.FutChart?window.FutChart.lines().length:0)"))
        ok('매수' not in leg,'[선물]인데 차트 위에 현물 "▲매수 ▼매도 (이 봇의 체결)" 줄이 없다 (지금: %s)'%leg)
        print('실패 %d (고치기 전 상태 확인용)'%bad);b.close();sys.exit(0)
    try: M.wait_for_function("window.FutChart&&window.FutChart.marks().length>=3&&window.FutChart.lines().length>=2",timeout=15000)
    except Exception:
        print('진단',M.evaluate("({fc:!!window.FutChart,m:window.FutChart&&FutChart.marks().length,l:window.FutChart&&FutChart.lines().length,st:LuxChart.state,n:LuxChart.candles.length,hasch:typeof FC!=='undefined'&&!!FC.ch&&!!FC.cs,on:FC.on,sig:FC.sig.slice(0,80)})"));raise
    # 소리 없이 사라지지 않게: 차트 모듈이 선물 표시용 공개 길을 내놓아야 하고, 라이브러리에 실제로 올라간 표시가 0개면 실패
    ok(M.evaluate("typeof LuxChart.futPane==='function'&&typeof LuxChart.futMarks==='function'"),'lux_chart.js 가 선물 표시용 공개 함수 futPane·futMarks 를 내놓는다')
    ok(M.evaluate("(()=>{const p=LuxChart.futPane();return !!p&&!!p.chart&&!!p.series&&typeof p.series.setMarkers==='function'})()"),'futPane() 이 차트와 캔들 줄을 내준다')
    NSH=lambda:M.evaluate("(()=>{const p=LuxChart.futPane();return p?p.series.markers().length:-1})()")
    ok(NSH()>0 and NSH()==M.evaluate("FutChart.marks().length"),'[선물]: 라이브러리에 실제로 올라간 표시 %d개 (0이면 실패) = 선물 표시 %d개'%(NSH(),M.evaluate("FutChart.marks().length")))
    pos=M.evaluate("app.S.ex.pos.filter(p=>p.who===1).sort((a,c)=>a.id-c.id).map(p=>({id:p.id,side:p.side,lev:p.lev,auto:p.auto,st:p.st,why:p.why,atMs:p.atMs,cl:p.closedAt,ep:p.ep,cpx:p.cpx,liq:p.liq,tp:p.tp,sl:p.sl,net:p.st==='closed'?p.pnl-(p.feeIn||0)-(p.feeOut||0):null}))")
    A1,S1=pos[0],pos[1]
    ok(A1['auto']==1 and A1['side']==1 and A1['st']=='closed' and S1['auto']==0 and S1['side']==-1 and S1['st']=='open','엔진: 자동 롱(청산됨) + 수동 숏(열림) 만듦')
    def m2(v):
        a=abs(int(v));r=(a+5000)//10000;t='{:,}.{:02d}'.format(r//100,r%100);return ('−' if v<0 and r>0 else '')+t
    def sgn(v): return ('+' if v>0 and m2(v)!='0.00' else '')+m2(v)
    def barof(ms,tf):
        # 지금 차트의 봉 시작 시각(초): 화면 캔들 중 ms 이하의 가장 늦은 것
        return M.evaluate("(ms=>{const c=LuxChart.candles;let r=null;for(const d of c){if(d.time<=ms/1000)r=d.time;else break}return r})(%d)"%ms)
    def check_marks(tag):
        mk=M.evaluate("window.FutChart.marks()")   # 라이브러리에 실제로 넘긴 표시
        def f(kind,pid): 
            q=[m for m in mk if m['meta'].get('pid')==pid and m['meta'].get('kind')==kind];return q[0] if q else None
        e1,x1,e2=f('in',A1['id']),f('out',A1['id']),f('in',S1['id'])
        ok(e1 is not None and e1['time']==barof(A1['atMs'],0),'%s 자동 롱 진입 표시가 진입 시각이 속한 봉(%s)에 붙음'%(tag,e1 and e1['time']))
        ok(e1 and e1['shape']=='square' and e1['position']=='belowBar' and e1['color']=='#20e3a0' and str(e1.get('text') or '').startswith('롱 '),'%s 자동 롱: 봉 아래 ■ 초록 + "롱 진입가" 글씨(12-25 2412): %s'%(tag,e1 and e1.get('text')))
        ok(e2 is not None and e2['time']==barof(S1['atMs'],0),'%s 수동 숏 진입 표시가 진입 봉(%s)에 붙음'%(tag,e2 and e2['time']))
        ok(e2 and e2['shape']=='square' and e2['position']=='aboveBar' and e2['color']=='#ff5a5f' and str(e2.get('text') or '').startswith('수 숏 '),'%s 수동 숏: 봉 위 ■ 빨강 + "수 숏 진입가" 글씨(12-25 2412): %s'%(tag,e2 and e2.get('text')))
        ok(x1 is not None and x1['time']==barof(A1['cl'],0) and '×' in (x1.get('text') or ''),'%s 청산 × 가 청산 시각이 속한 봉(%s)에 붙음'%(tag,x1 and x1['time']))
        return e1,x1,e2
    e1,x1,e2=check_marks('15m')
    # 마우스 올림 설명
    def tip_at(t):
        xy=M.evaluate("(t=>{const x=FutChart.x(t);const r=document.querySelector('#lxmain').getBoundingClientRect();return x==null?null:{x:r.left+x,y:r.top+60}})(%d)"%t)
        M.mouse.move(xy['x'],xy['y']);M.mouse.move(xy['x']+1,xy['y']+2)
        M.wait_for_function("(()=>{const e=document.querySelector('#ftip');return e&&!e.hidden&&e.innerText.trim()!==''})()",timeout=5000)
        return M.inner_text('#ftip')
    kst=lambda ms:(datetime.fromtimestamp(ms/1000,timezone.utc)+timedelta(hours=9)).strftime('%m-%d %H:%M')
    t1=tip_at(e1['time'])
    EPF=lambda v:M.evaluate("Lux.fmt('tUSDT',%d)"%v)
    ok(all(s in t1 for s in [kst(A1['atMs']),'KST','롱','5x',EPF(A1['ep']),'자동']),'자동 롱 진입 위에 올린 설명에 시각·방향·레버·진입가·자동: '+t1.replace('\n',' / '))
    tx=tip_at(x1['time'])
    ok(all(s in tx for s in [EPF(A1['cpx']),'신호 반전',sgn(A1['net'])]),'청산 × 위에 올린 설명에 청산가·사유·순손익(두 자리 %s): %s'%(sgn(A1['net']),tx.replace('\n',' / ')))
    t2=tip_at(e2['time'])
    ok(all(s in t2 for s in [kst(S1['atMs']),'숏','10x',EPF(S1['ep']),'수동']),'수동 숏 진입 설명에 시각·방향·레버·진입가·수동: '+t2.replace('\n',' / '))
    M.mouse.move(5,5)
    # 선: 열린 포지션(수동 숏)만
    def lines():
        return M.evaluate("window.FutChart.lines()")
    def check_lines(tag,expect):
        L=lines();by={l['key']:l for l in L}
        ok(sorted(by)==sorted(expect),'%s 선 종류 %s (기대 %s)'%(tag,sorted(by),sorted(expect)))
        if 'entry' in by:
            l=by['entry'];ok(abs(l['price']*1e6-S1['ep'])<1 and l['color']=='#ff5a5f' and l['lineStyle'] in (1,2) and l['axisLabelVisible'],'%s 숏 진입가 선: 값=%s(엔진 %s)·빨강·점선·오른쪽 꼬리표'%(tag,l['price'],S1['ep']/1e6))
        if 'liq' in by:
            l=by['liq'];ok(abs(l['price']*1e6-S1['liq'])<1 and l['color']=='#ff9f1a' and l['lineStyle'] in (1,2) and l['axisLabelVisible'],'%s 강제청산가 선: 값=%s(엔진 %s)·주황·점선'%(tag,l['price'],S1['liq']/1e6))
        if 'tp' in by: ok(abs(by['tp']['price']*1e6-S1['tp'])<1,'%s 익절가 선 값=%s(엔진 %s)'%(tag,by['tp']['price'],S1['tp']/1e6))
        if 'sl' in by: ok(abs(by['sl']['price']*1e6-S1['sl'])<1,'%s 손절가 선 값=%s(엔진 %s)'%(tag,by['sl']['price'],S1['sl']/1e6))
    check_lines('15m',['entry','liq','tp','sl'])
    # 화면 밖에 있는 선은 가격축 끝 라벨로 보인다
    out=M.evaluate("(()=>{const H=document.querySelector('#lxmain').clientHeight,pt=LuxChart.price(0),pb=LuxChart.price(H);return FutChart.lines().filter(l=>l.price>pt||l.price<pb).map(l=>l.title)})()")
    M.wait_for_function("FutChart.edges().length===%d"%len(out),timeout=5000)
    ed=M.evaluate("FutChart.edges()")
    ok(len(out)>=1 and all(any(t in e for e in ed) for t in out),'화면 밖 선 %s 은 축 끝 라벨로 보임: %s'%(out,ed))
    ok(M.evaluate("[...document.querySelectorAll('#chc .chleg span')].filter(e=>e.getBoundingClientRect().width>0).every(e=>!/매수|매도|이 봇의 체결/.test(e.innerText))"),'[선물]: 차트 위 현물 "▲매수 ▼매도 (이 봇의 체결)" 줄이 보이지 않는다')
    ok(M.evaluate("(()=>{const r=document.querySelector('#chc .chleg .fleg');return !!r&&r.getBoundingClientRect().width>0})()"),'[선물]: 선물 범례가 보인다: '+M.evaluate("document.querySelector('#chc .fleg').innerText"))
    # 봉 바꾸기 15m -> 1h -> 15m
    M.click('#ch-tfs [data-tf="1h"]');M.wait_for_function("LuxChart.iv==='1h'&&LuxChart.state==='ok'&&LuxChart.candles.length>100&&(LuxChart.candles.length>1&&Math.abs(LuxChart.candles[1].time-LuxChart.candles[0].time))===3600",timeout=20000)
    M.wait_for_function("window.FutChart.tf()==='1h'&&window.FutChart.marks().length>=3",timeout=10000)
    e1h,x1h,e2h=check_marks('1h')
    ok(e1h['time']%3600==0 and e2h['time']%3600==0,'1h: 표시 시각이 정시 봉')
    check_lines('1h',['entry','liq','tp','sl'])
    M.click('#ch-tfs [data-tf="15m"]');M.wait_for_function("LuxChart.iv==='15m'&&LuxChart.state==='ok'&&(LuxChart.candles.length>1&&Math.abs(LuxChart.candles[1].time-LuxChart.candles[0].time))===900",timeout=20000)
    M.wait_for_function("window.FutChart.tf()==='15m'&&window.FutChart.marks().length>=3",timeout=10000)
    check_marks('15m 다시')
    # 1d, 1M 봉에서도 오류 없이 따라간다
    for tfv,sec in (('1d',86400),('1M',None)):
        M.click('#ch-tfs [data-tf="%s"]'%tfv);M.wait_for_function("LuxChart.iv==='%s'&&LuxChart.state==='ok'&&LuxChart.candles.length>20"%tfv,timeout=20000)
        M.wait_for_function("window.FutChart.tf()==='%s'&&window.FutChart.marks().length>=3"%tfv,timeout=10000)
        mk=M.evaluate("window.FutChart.marks()");ts=[m['time'] for m in mk]
        okk=all(barof(m['meta']['ms'],0)==m['time'] for m in mk)
        ok(okk,'%s 봉: 표시 %d개가 모두 자기 시각이 속한 봉에 붙음'%(tfv,len(mk)))
    M.click('#ch-tfs [data-tf="15m"]');M.wait_for_function("LuxChart.iv==='15m'&&(LuxChart.candles.length>1&&Math.abs(LuxChart.candles[1].time-LuxChart.candles[0].time))===900&&window.FutChart.tf()==='15m'&&window.FutChart.marks().length>=3",timeout=20000)
    # 캡처: 차트가 보이게
    M.evaluate("document.querySelector('#chc').scrollIntoView()");M.wait_for_timeout(300);M.screenshot(path='/tmp/shots/ch2_pc.png')
    M.set_viewport_size({'width':390,'height':844});M.wait_for_function("innerWidth===390");M.wait_for_function("window.FutChart.marks().length>=3")
    M.evaluate("document.querySelector('#chc').scrollIntoView()");M.wait_for_timeout(500)
    ok(not M.evaluate("document.documentElement.scrollWidth>innerWidth"),'휴대폰 문서 가로 넘침 없음')
    M.screenshot(path='/tmp/shots/ch2_phone.png')
    M.set_viewport_size({'width':1280,'height':900});M.wait_for_function("innerWidth===1280")
    # 숏 청산하면 선이 사라진다 (표시 × 는 생긴다)
    M.click('#tabs [data-tab=order]');M.click('#o-close')   # 청산 단추
    M.wait_for_function("app.S.ex.pos.filter(p=>p.who===1&&p.st==='open').length===0",timeout=15000)
    M.wait_for_function("window.FutChart.lines().length===0",timeout=10000)
    ok(lines()==[],'포지션을 닫으면 선(진입가·청산가·익절·손절)이 모두 사라진다')
    ok(M.evaluate("window.FutChart.marks().filter(m=>m.meta.kind==='out').length")==2,'닫으면 수동 숏 청산 × 가 생겨 × 가 2개')
    sx=[m for m in M.evaluate("window.FutChart.marks()") if m['meta']['kind']=='out' and m['meta']['pid']==S1['id']][0]
    S1n=M.evaluate("(p=>({cpx:p.cpx,net:p.pnl-(p.feeIn||0)-(p.feeOut||0)}))(app.S.ex.pos.find(p=>p.id===%d))"%S1['id'])
    tx2=tip_at(sx['time']);ok(all(s in tx2 for s in [EPF(S1n['cpx']),'수동',sgn(S1n['net'])]),'수동 청산 × 설명: '+tx2.replace('\n',' / '));M.mouse.move(5,5)
    # 새 열린 포지션을 만들어 선이 다시 생기는지 / [현물 봇]으로 바꾸면 선물 표시 사라지고 현물이 돌아오는지
    admhelp.runk_def(M)   # 단추 없음: 자동(auto:1) 롱
    M.evaluate("""runK(s=>{const p=LuxUI.priceInfo();Lux.futOpen(s,1,1,{margin:100000000,lev:5,auto:1,tf:'15m'},{px:p.px,at:Date.now(),now:Date.now()})},'')""")
    M.wait_for_function("window.FutChart.lines().length>=2",timeout=10000)
    ok(sorted(l['key'] for l in lines())==['entry','liq'] and abs(lines()[0]['price']*1e6-M.evaluate("app.S.ex.pos.find(p=>p.st==='open').ep"))<1,'새 자동 롱: 진입가·청산가 선만 (익절·손절 없음)')
    ok([l for l in lines() if l['key']=='entry'][0]['color']=='#20e3a0','롱 진입가 선은 초록')
    M.click('#seg [data-seg=spot]');M.wait_for_function("document.querySelector('#seg .on').dataset.seg==='spot'")
    M.wait_for_function("LuxChart.marks.length>0&&window.FutChart.marks().length>=3&&window.FutChart.lines().length>=2",timeout=10000)   # 12-25 2412: 현물 봇 화면에서도 선물 표시·선은 남는다
    ok(M.evaluate("(()=>{const p=LuxChart.futPane(),m=p.series.markers();return m.length===LuxChart.marks.length+FutChart.marks().length&&m.some(x=>x.shape==='arrowUp'||x.shape==='arrowDown')&&m.some(x=>x.shape==='square')&&m.every((x,i)=>i===0||m[i-1].time<=x.time)})()"),'[현물 봇]: 라이브러리에 올라간 표시 = 현물 ▲▼ + 선물 ■·× 가 시각순으로 (%d개, 12-25 2412)'%NSH())
    ok(M.evaluate("window.FutChart.lines().length>=2"),'[현물 봇]: 열린 포지션 선(진입가·청산가)이 그대로 있음(12-25 2412)')
    ok(M.evaluate("[...document.querySelectorAll('#chc .chleg span')].filter(e=>e.getBoundingClientRect().width>0).some(e=>/매수/.test(e.innerText))&&[...document.querySelectorAll('#chc .chleg span')].filter(e=>e.getBoundingClientRect().width>0).some(e=>/이 봇의 체결/.test(e.innerText))"),'[현물 봇]: "▲ 매수 ▼ 매도 (이 봇의 체결)" 줄이 돌아옴')
    ok(M.evaluate("(()=>{const r=document.querySelector('#chc .fleg');return !!r&&r.getBoundingClientRect().width>0})()"),'[현물 봇]: 선물 범례도 같이 보임(12-25 2412)')
    M.wait_for_function("LuxChart.marks.length>0",timeout=15000)
    ok(M.evaluate("LuxChart.marks.length")>=1,'[현물 봇]: 현물 체결 ▲▼ 표시가 돌아옴 (%d개)'%M.evaluate("LuxChart.marks.length"))
    ok(M.evaluate("LuxChart.marks.every(m=>m.shape==='arrowUp'||m.shape==='arrowDown')&&window.FutChart.marks().length>=3"),'[현물 봇]: 현물 체결 ▲▼(화살표)와 선물 표시(■·×)가 같이 있음(12-25 2412)')
    M.click('#seg [data-seg=fut]');M.wait_for_function("document.querySelector('#seg .on').dataset.seg==='fut'")
    M.wait_for_function("window.FutChart.marks().length>=3&&window.FutChart.lines().length>=2",timeout=10000)
    ok(NSH()==M.evaluate("FutChart.marks().length") and NSH()>=3,'[선물]로 되돌리면 라이브러리에 선물 표시 %d개가 다시 올라감'%NSH())
    ok(M.evaluate("LuxChart.marks.length===0"),'[선물]로 되돌리면 선물 표시가 돌아오고 현물 체결은 사라짐')
    # 선물 패널 금액 두 자리 / 가격·수량은 그대로
    F=M.evaluate("(()=>{const t=id=>document.getElementById(id)?document.getElementById(id).innerText.trim():null;return {fb:t('o-fb'),lk:t('o-lk'),up:t('o-up'),spot:t('o-spot'),ep:t('op-ep'),liq:t('op-liq'),qty:t('op-qty'),tp:t('op-tp'),sl:t('op-sl'),bal:document.querySelector('#o-bal').innerText}})()")
    two=lambda s:re.fullmatch(r'[+−]?[\d,]+\.\d\d',s or '') is not None
    ok(two(F['fb']) and two(F['lk']) and two(F['up']) and two(F['spot']),'선물 패널 금액 두 자리: 잔고 %s · 증거금 %s · 미실현손익 %s · 현물 시험 USDT %s'%(F['fb'],F['lk'],F['up'],F['spot']))
    ok(re.search(r'평가자산\s*[\d,]+\.\d\d(?!\d)',F['bal']) is not None,'평가자산 두 자리: '+re.sub(r'\s+',' ',F['bal']))
    fb=M.evaluate("Lux.futView(app.S,1,LuxUI.price())");ok(F['fb']==m2(fb['bal']) and F['lk']==m2(fb['margin']),'값이 엔진과 같음 (잔고 %s=%s, 증거금 %s=%s)'%(F['fb'],m2(fb['bal']),F['lk'],m2(fb['margin'])))
    cp=M.evaluate("app.S.ex.pos.find(p=>p.st==='open')")
    ok(F['ep']==EPF(cp['ep']) and F['liq']==EPF(cp['liq']) and F['qty']==M.evaluate("Lux.fmt('tBTC',%d)"%cp['qty']),'가격·수량 자릿수 그대로: 진입가 %s 청산가 %s 수량 %s BTC'%(F['ep'],F['liq'],F['qty']))
    M.click('#tabs [data-tab=auto]');M.wait_for_selector('#fa-pos',state='visible')
    fu=M.evaluate("(document.getElementById('fa-up')||{innerText:''}).innerText.trim()");ok(two(fu),'[자동매매] 미실현손익 두 자리: '+fu)
    ok(M.evaluate("Object.keys(localStorage).filter(k=>!k.startsWith('lux_'))")==[],'lux_ 아닌 저장 키 없음')
    ok(errs==[],'페이지 오류 없음 '+str(errs[:3]))
    ok(all(h in ('http://localhost:8765','https://api.bybit.com','https://bkhnpuymukgsdkbhtnlm.supabase.co') for h in hosts),'외부 주소는 api.bybit.com 뿐: '+str(sorted(hosts)))
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'));luxskip.finish(bad,skip)
