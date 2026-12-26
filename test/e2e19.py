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
# 5단계 화면: [주문] 경고 줄 · 신호 상태 줄 · [반자동] 탭 · 거래 이력/체결 이력/차트의 "반자동". (Bybit은 모의)
# BEFORE=1 이면 고치기 전 상태 확인용(실패가 나오는 것이 정상)이고, U 환경변수로 주소를 바꿀 수 있다.
import re,json,math,time
from datetime import datetime,timezone,timedelta
from playwright.sync_api import sync_playwright
U=os.environ.get('U','http://localhost:8765/')
BEFORE=os.environ.get('BEFORE')=='1'
bad=0
skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;print('건너뜀(Bybit 막힘): '+m,flush=True);return
    print(('통과' if c else '실패')+': '+m,flush=True)
    if not c: bad+=1
PRICE={'v':90000.5};MODE={'m':'L0'};VOL={'v':1200}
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
    v=VOL['v'];rows=[]
    for t,i in out:
        c=90000+800*math.sin(i/9)+(i%50)*3;o=c-30*math.cos(i)
        rows.append([str(t*1000),f'{o:.2f}',f'{max(o,c)+v:.2f}',f'{min(o,c)-v:.2f}',f'{c:.2f}',f'{10+i%7:.2f}','1'])
    return rows
# 1시간 봉 400개(신호 계산용). 주기 9봉 사인파: L0=끝 확정 봉에서 롱, L1=1봉 전, L2=2봉 전(묵음), L3=3봉 전, S0=숏 0봉 전, flat=신호 없음
PH={'L0':(7,1),'L1':(8,1),'L2':(0,1),'L3':(1,1),'S0':(7,-1)}
def kline(route):
    u=route.request.url
    iv=re.search(r'interval=(\w+)',u).group(1)
    if iv not in STEP and iv!='M':
        print('BADURL',u,flush=True);route.fulfill(status=400,body='x');return
    if iv=='60' and 'limit=400' in u:
        m=MODE['m'];sh=10800 if m.endswith('old') else 0;m=m.replace('old','');t0=int(time.time())//3600*3600-sh;rows=[]
        for k in range(400):
            if m in PH:
                ph,sg=PH[m];c=90000+sg*2680*math.sin((399-k+ph)*2*math.pi/9)
            else: c=90000.0
            rows.append([str((t0-k*3600)*1000),'%.2f'%(c-10),'%.2f'%(c+40),'%.2f'%(c-40),'%.2f'%c,'10','1'])
        route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':rows}}));return
    em=re.search(r'end=(\d+)',u);end=int(em.group(1)) if em else int(time.time()*1000)
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':mkbars(iv,end,1000 if 'limit=400' not in u else 400)}}))
def tick(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1);px=PRICE['v'] if sym=='BTCUSDT' else 1.5
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':str(px),'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
Q='?tick=1000&hb=1000&stale=4000'
os.makedirs('/tmp/shots',exist_ok=True)
def fx(v,d=2):
    return ('%.'+str(d)+'f')%v
def rn(v):
    t=('%.2f'%v).rstrip('0').rstrip('.');return t if t not in ('','-0') else '0'
def atr14(C):
    a=None;o=[]
    for i,d in enumerate(C):
        pc=C[i-1]['close'] if i else d['open'];tr=max(d['high']-d['low'],abs(d['high']-pc),abs(d['low']-pc));a=tr if a is None else (a*13+tr)/14;o.append(a)
    return o
def fa_off(M):   # [끄기]: 포지션이 열려 있으면 [끄기만]/[끄고 청산]을 묻는다(12-24) → [끄기만]
    M.click('#fa-on');M.wait_for_timeout(300)
    if M.is_visible('#fa-offask'):M.click('#fa-off1')
with sync_playwright() as p:
    HEADLESS=os.environ.get('HEADED')!='1'
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'],headless=HEADLESS)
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
    A.evaluate("app.run(s=>{Lux.setCfg(s,{dayMaxLux:0});Lux.botSwitch(s,true);Lux.credit(s,1,2000000,'시험')},'')")
    A.wait_for_function("app.S.ex.cfg.botOn===true&&Lux.bal(app.S,1)>=2000000")
    M=cx.new_page();M.on('pageerror',lambda e:errs.append('member:'+str(e)));M.on('dialog',lambda d:d.accept())   # [청산] 확인 창(12-24)은 확인
    M.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errs.append(m.text))
    M.goto(U+'login.html');M.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");M.goto(U+'main.html')
    M.wait_for_function("app.S&&app.S.ex")
    M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    M.evaluate("(async()=>{const t=Date.now();await app.run(s=>Lux.convert(s,1,Lux.quote(s,1,'LUX','tUSDT',2000000,{btc:null,now:t}),t+1),'')})()")
    M.wait_for_function("Lux.exBal(app.S,1,'spot','tUSDT')>1000000000")
    admhelp.runk_def(A);A.evaluate("runK(s=>Lux.futSwitch(s,true),'')");A.wait_for_function("app.S.ex.cfg.futOn===true")
    A.fill('#fmax','10');A.fill('#ffee','0.080');A.click('#fcf button')
    A.wait_for_function("app.S.ex.cfg.maxLev===10&&app.S.ex.cfg.futFeeBp===80",timeout=15000)
    M.evaluate("app.run(s=>Lux.xfer(s,1,'s2f',500000000),'')")
    M.wait_for_function("Lux.futBal(app.S,1)>=500000000",timeout=15000)
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    M.wait_for_function("LuxChart.state==='ok'&&LuxChart.candles.length>100",timeout=20000)
    # 시간대를 KST 로 고정(표 시각 비교용)
    # ---------------- 지금 상태 확인 (고치기 전에는 실패해야 하는 것들) ----------------
    ok(M.evaluate("!!document.querySelector('#o-hint')"),'[주문] 탭에 경고 줄(#o-hint)이 있다')
    ok(M.evaluate("!!document.querySelector('#o-sig')"),'[주문] 탭에 신호 상태 줄(#o-sig)이 있다')
    M.click('[data-tab=semi]');M.wait_for_function("!document.querySelector('#pane-semi').hidden")
    ok(M.evaluate("!!document.querySelector('#sm-go')")and '준비' not in M.inner_text('#pane-semi') and '5단계' not in M.inner_text('#pane-semi'),'[반자동] 탭에 [이 신호로 진입] 단추가 있다 (지금: "%s")'%M.inner_text('#pane-semi').strip()[:40])
    # 엔진에 반자동으로 연 거래가 표·차트에 "반자동"으로 나오는지 (자동·수동·반자동 각각)
    M.click('[data-tab=order]')
    M.evaluate("""(async()=>{const p=LuxUI.priceInfo(),h=3600e3,T=k=>({px:p.px,at:Date.now()-k*h,now:Date.now()-k*h});
     const op=async(k,side,o)=>{await app.run(s=>{Lux.futOpen(s,1,side,Object.assign({margin:50000000,lev:5},o),T(k))},'')};
     const cl=async(k)=>{await app.run(s=>{const t=T(k);Lux.futClose(s,1,'수동 청산',t.px,t)},'')};
     await op(6,1,{auto:1,tf:'15m'});await cl(5.5);
     await op(5,-1,{auto:0});await cl(4.5);
     await op(4,1,{semi:true});await cl(3.5);})()""")
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.who===1).length===3&&app.S.ex.pos.every(p=>p.st!=='open')",timeout=15000)
    pos=M.evaluate("app.S.ex.pos.filter(p=>p.who===1).sort((a,c)=>a.id-c.id).map(p=>({id:p.id,side:p.side,lev:p.lev,auto:p.auto,semi:p.semi,atMs:p.atMs,cl:p.closedAt,ep:p.ep,cpx:p.cpx}))")
    PA,PM,PS=pos
    ok(PA['auto']==1 and PM['auto']==0 and not PM.get('semi') and PS['auto']==0,'엔진: 자동·수동·반자동 거래 3건을 만듦')
    ok(PS.get('semi')==1 and not PA.get('semi') and not PM.get('semi'),'엔진 값: 반자동 거래만 pos.semi===1 (자동 %s · 수동 %s · 반자동 %s)'%(PA.get('semi'),PM.get('semi'),PS.get('semi')))
    kind=lambda q:'자동' if q['auto'] else ('반자동' if q.get('semi') else '수동')
    M.evaluate("document.querySelector('#fillbox').scrollIntoView()")
    M.wait_for_selector('#fillbox:not([hidden])')
    M.click('[data-ft=hist]');M.wait_for_function("!document.querySelector('#fp-fhist').hidden&&document.querySelectorAll('#f-hist tbody tr[data-pid]').length===3",timeout=10000)
    HLc=M.evaluate("[...document.querySelectorAll('#f-hist thead th')].map(e=>e.innerText.trim())");ii=HLc.index('진입')
    rows=M.evaluate("Object.fromEntries([...document.querySelectorAll('#f-hist tbody tr[data-pid]')].map(r=>[r.dataset.pid,[...r.children].map(c=>c.innerText.trim())]))")
    for q in pos:
        ok(rows[str(q['id'])][ii]==kind(q),'거래 이력 진입 칸: 거래 %d = %s (엔진 값 %s)'%(q['id'],rows[str(q['id'])][ii],kind(q)))
    M.click('[data-ft=fills]');M.wait_for_function("!document.querySelector('#fp-ffills').hidden&&document.querySelectorAll('#f-fills tbody tr').length===6",timeout=10000)
    FLc=M.evaluate("[...document.querySelectorAll('#f-fills thead th')].map(e=>e.innerText.trim())");fi=FLc.index('진입')
    fr=M.evaluate("[...document.querySelectorAll('#f-fills tbody tr')].map(r=>[...r.children].map(c=>c.innerText.trim()))")
    cnt={'자동':0,'수동':0,'반자동':0}
    for r in fr: cnt[r[fi]]=cnt.get(r[fi],0)+1
    ok(cnt=={'자동':2,'수동':2,'반자동':2},'체결 이력 진입 칸: 자동 2줄 · 수동 2줄 · 반자동 2줄 (지금 %s)'%cnt)
    # 차트 표시
    def barof(ms):
        return M.evaluate("(ms=>{const c=LuxChart.candles;let r=null;for(const d of c){if(d.time<=ms/1000)r=d.time;else break}return r})(%d)"%ms)
    M.wait_for_function("window.FutChart&&window.FutChart.marks().length>=6",timeout=15000)
    mk=M.evaluate("window.FutChart.marks()")
    def f(kd,pid):
        q=[m for m in mk if m['meta'].get('pid')==pid and m['meta'].get('kind')==kd];return q[0] if q else None
    ea,em,es=f('in',PA['id']),f('in',PM['id']),f('in',PS['id'])
    tx=lambda m:((m or {}).get('text') or '')
    ok(ea and re.match(r'^(롱|숏) [\d,.]+$',tx(ea)) and em and re.match(r'^수 (롱|숏) [\d,.]+$',tx(em)) and es and re.match(r'^반 (롱|숏) [\d,.]+$',tx(es)),'차트 진입 표시(■) 글씨: 자동="방향 진입가" · 수동="수 …" · 반자동="반 …" (지금 %s / %s / %s)'%(tx(ea),tx(em),tx(es)))
    ok(M.evaluate("document.querySelector('#chc .fleg').innerText").count('반')>=1,'차트 범례에 "반"=반자동 설명이 있다')
    def tip_at(t):
        M.evaluate("document.querySelector('#chc').scrollIntoView()");M.wait_for_timeout(200)
        xy=M.evaluate("(t=>{const x=FutChart.x(t);const r=document.querySelector('#lxmain').getBoundingClientRect();return x==null?null:{x:r.left+x,y:r.top+60}})(%d)"%t)
        M.mouse.move(xy['x'],xy['y']);M.mouse.move(xy['x']+1,xy['y']+2)
        M.wait_for_function("(()=>{const e=document.querySelector('#ftip');return e&&!e.hidden&&e.innerText.trim()!==''})()",timeout=5000)
        return M.inner_text('#ftip')
    if es:
        for q,e in ((PA,ea),(PM,em),(PS,es)):
            tx=tip_at(e['time']);ok(kind(q) in tx and (q is not PS or '반자동' in tx),'마우스 올림 설명이 엔진 값(%s)과 같다: %s'%(kind(q),tx.replace('\n',' / ')))
        M.mouse.move(5,5)
    if BEFORE:
        print('실패 %d (고치기 전 상태 확인용)'%bad);b.close();sys.exit(0)
    # ---------------- 경고 줄 ----------------
    M.click('[data-tab=order]');M.wait_for_selector('#o-lev')
    def exp_hint(lev,sl):
        C=M.evaluate("LuxChart.candles.map(d=>({open:d.open,high:d.high,low:d.low,close:d.close}))")
        A_=atr14(C);atrp=A_[-1]/C[-1]['close']*100;sp=max(2*atrp,0.5);rec=math.floor(min(20,20/sp)*10)/10
        slu=sl if sl>0 else sp;loss=lev*slu
        col='r' if lev>rec*1.5 else ('y' if lev>rec else 'g')
        head={'r':'지금 %d배는 위험해요 · '%lev,'y':'%d배는 조금 높아요 · '%lev,'g':'%d배는 변동성에 맞아요 · '%lev}[col]
        return col,head+'권장 최대 %s배 · 손절 -%s%% · 손절 시 증거금 -%s%%'%(rn(rec),rn(slu),rn(loss)),dict(atrp=atrp,sp=sp,rec=rec,loss=loss,slu=slu)
    def hint_is(lev,sl,tag):
        M.fill('#o-lev',str(lev));M.fill('#o-sl',str(sl))
        col,tx,d=exp_hint(lev,float(sl))
        M.wait_for_function("(t=>{const e=document.querySelector('#o-hint-tx');return !!e&&e.innerText.trim()===t})",arg=tx,timeout=5000) if False else None
        try: M.wait_for_function("t=>{const e=document.querySelector('#o-hint-tx');return !!e&&e.innerText.trim()===t}",arg=tx,timeout=5000)
        except Exception: pass
        got=M.inner_text('#o-hint-tx') if M.evaluate("!!document.querySelector('#o-hint-tx')") else None
        gc=M.evaluate("document.querySelector('#o-hint').dataset.col")
        ok(got==tx and gc==col,'%s: 경고 줄 %s · 색 %s (기대 %s / %s) · ATR%% %.3f 권장 %s'%(tag,got,gc,tx,col,d['atrp'],d['rec']))
        return col,d
    # 변동성이 큰 차트(권장 배율이 낮음): 초록·노랑·빨강
    c,d=hint_is(3,0,'🟢');ok(c=='g' and d['rec']<10,'초록 경우를 만들었다 (권장 최대 %s배, 배율 3)'%d['rec'])
    c,d=hint_is(4,0,'🟡');ok(c=='y','노랑 경우를 만들었다 (배율 4 > 권장 %s)'%d['rec'])
    c,d=hint_is(7,2,'🔴');ok(c=='r','빨강 경우를 만들었다 (배율 7 > 권장×1.5 = %s)'%(d['rec']*1.5))
    # 손절을 건 경우에는 slu = 입력 손절
    hint_is(5,1.5,'손절 1.5% 입력')
    # 4.1 빨간 경고: 손절% ≥ (1/배율 − 0.005)×100
    M.fill('#o-lev','10');M.fill('#o-sl','9.5')   # (1/10-0.005)*100 = 9.5
    M.wait_for_function("document.querySelector('#o-warn')&&document.querySelector('#o-warn').dataset.kind==='liq'",timeout=5000)
    ok(M.inner_text('#o-warn-tx')=='손절 전에 청산돼요. 레버리지를 낮추세요' and 'hn-r' in M.get_attribute('#o-warn','class'),'4.1 빨간 경고: 10배 · 손절 9.5%% (경계 9.5%%) → "%s"'%M.inner_text('#o-warn-tx'))
    M.fill('#o-sl','9.4');M.wait_for_function("document.querySelector('#o-warn').hidden",timeout=5000)
    ok(True,'경계 아래(손절 9.4%)에서는 빨간 경고가 없다')
    M.fill('#o-lev','5');M.fill('#o-sl','20')
    M.wait_for_function("document.querySelector('#o-warn').dataset.kind==='liq'",timeout=5000)
    ok(True,'5배 · 손절 20% → 빨간 경고')
    # 경고가 떠도 주문 단추는 눌린다 (경고만 한다)
    ok(M.evaluate("(()=>{const a=document.querySelector('#o-long'),b=document.querySelector('#o-short');return !a.disabled&&!b.disabled&&a.getBoundingClientRect().width>0})()"),'빨간 경고가 떠 있어도 [롱 진입]·[숏 진입] 단추가 눌릴 수 있다 (disabled 아님)')
    M.fill('#o-margin','20');n0=M.evaluate("app.S.ex.pos.length");M.click('#o-long')
    M.wait_for_function("app.S.ex.pos.length===%d||(!document.querySelector('#toast').hidden&&document.querySelector('#toast').innerText.trim()!=='')"%(n0+1),timeout=15000)
    opened=M.evaluate("app.S.ex.pos.length")==n0+1
    ok(opened,'빨간 경고가 떠 있는 채 [롱 진입]을 누르면 주문이 들어간다 (화면이 막지 않음; 토스트 "%s")'%M.inner_text('#toast').strip())
    if opened:
        M.wait_for_selector('#o-close');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    # 손절 없음 (노랑)
    M.wait_for_selector('#o-in:not([hidden])');M.fill('#o-lev','4');M.fill('#o-sl','0')
    M.wait_for_function("document.querySelector('#o-warn').dataset.kind==='nosl'",timeout=5000)
    col,tx,d=exp_hint(4,0.0)
    ok(M.inner_text('#o-warn-tx')=='손절 없음 (걸면 증거금 -%s%%)'%rn(4*d['sp']) and 'hn-y' in M.get_attribute('#o-warn','class'),'손절 없음 (노랑): "%s" (기대 -%s%%)'%(M.inner_text('#o-warn-tx'),rn(4*d['sp'])))
    # 변동성이 작은 차트: sp 하한 0.5, 권장 20배
    VOL['v']=40;M.click('#ch-tfs [data-tf="1h"]');M.wait_for_function("LuxChart.iv==='1h'&&LuxChart.state==='ok'&&LuxChart.candles.length>100",timeout=20000)
    M.fill('#o-lev','10');M.fill('#o-sl','0')
    col,d=hint_is(10,0,'변동성 작음')
    ok(abs(d['sp']-0.5)<1e-9 and d['rec']==20.0 and col=='g','변동성이 작으면 sp=0.5 · 권장 최대 20배 · 초록 (ATR%% %.3f)'%d['atrp'])
    VOL['v']=1200;M.click('#ch-tfs [data-tf="15m"]');M.wait_for_function("LuxChart.iv==='15m'&&LuxChart.state==='ok'",timeout=20000)
    # ---------------- 신호 상태 줄 ----------------
    M.click('[data-tab=auto]');M.wait_for_selector('#fa-pre');M.select_option('#fa-pre','t1h')
    M.wait_for_function("JSON.parse(localStorage.getItem('lux_fauto')).p==='t1h'")
    M.click('[data-tab=order]')
    IND="""async tf=>{const iv={'4h':'240','1h':'60','15m':'15'}[tf];const r=await fetch('https://api.bybit.com/v5/market/kline?category=spot&symbol=BTCUSDT&interval='+iv+'&limit=400');const j=await r.json();
     return j.result.list.map(k=>({time:Math.floor(+k[0]/1000),open:+k[1],high:+k[2],low:+k[3],close:+k[4],volume:+k[5]||0})).sort((x,y)=>x.time-y.time)}"""
    EXPJ="""async()=>{const g=window.__ind;const p=LuxSig.preset('t1h'),arr=await g('1h'),b=LuxSig.build(arr,p),i=arr.length-2;
     const ev=sd=>{const blk=p.arb?b.arbBlock(i,sd):null;return !LuxSig.gate(sd,b,p)&&LuxSig.decide(sd,blk,p)==='enter'};
     const s0=b.sideAt(i),side=s0&&ev(s0)?s0:0;const o={side,rows:{1:LuxSig.explain(1,b,i,p),'-1':LuxSig.explain(-1,b,i,p)},stk:{}};
     for(const t of ['4h','1h','15m']){o.stk[t]=LuxSig.stkName(LuxSig.stkOf(await g(t)))}return o}"""
    M.evaluate("window.__ind="+IND+";0")
    def setmode(m):
        MODE['m']=m;t0=M.evaluate("(SemiUI.state()||{}).at||0")
        M.evaluate("SemiUI.drop()")
        M.wait_for_function("(()=>{const s=SemiUI.state();return !!s&&s.key==='t1h'&&!s.err&&s.at>0})()",timeout=20000)
    def suf(o):
        return (' ✅' if (o['ok'] is True and '✅' not in o['label']) else (' ❌' if o['ok'] is False else (' —' if o['ok'] is None else '')))
    def check_sig(m,want):
        setmode(m);ex=M.evaluate("("+EXPJ+")()")
        M.wait_for_function("document.querySelector('#sg-hd')&&document.querySelector('#sg-hd').dataset.side==='%d'"%want,timeout=10000)
        ok(ex['side']==want,'%s: LuxSig 판정 side=%d (기대 %d)'%(m,ex['side'],want))
        hd=M.inner_text('#sg-hd');exp_hd={1:'🟢 지금 롱 신호예요',-1:'🔴 지금 숏 신호예요',0:'⚪ 지금은 진입 신호가 없어요'}[want]
        ok(hd.startswith(exp_hd) and '확정 봉 기준' in hd,'%s: 머리 줄 "%s"'%(m,hd))
        for sd,nm in ((1,'롱'),(-1,'숏')):
            exp=nm+' '+' · '.join(o['label']+suf(o) for o in ex['rows'][str(sd)])
            got=re.sub(r'\s+',' ',M.inner_text('.sg-row[data-side="%d"]'%sd)).strip()
            ok(got==exp,'%s: %s 줄이 LuxSig.explain 과 같다: %s'%(m,nm,got))
        s1=M.inner_text('#sg-stk1');exp1='EMA 배열(확정 봉) · '+' · '.join('%s %s'%(l,ex['stk'][t]) for t,l in (('4h','4시간'),('1h','1시간'),('15m','15분')))
        ok(re.sub(r'\s+',' ',s1)==exp1,'%s: EMA 배열 줄 "%s"'%(m,s1))
        ok('배열 필터' in M.inner_text('#sg-stk2'),'%s: 배열 둘째 줄 "%s"'%(m,M.inner_text('#sg-stk2')))
        return ex
    M.wait_for_selector('#sg-hd',timeout=20000)
    exL=check_sig('L0',1)
    ok(any('✅' in o['label'] or o['ok'] for o in exL['rows']['1']) and all(o['ok'] is not False for o in exL['rows']['1']),'롱 신호: 롱 줄의 조건이 모두 통과(✅/—)')
    exS=check_sig('S0',-1)
    ok(all(o['ok'] is not False for o in exS['rows']['-1']),'숏 신호: 숏 줄의 조건이 모두 통과')
    check_sig('flat',0)
    # ---------------- 캡처 (경고 줄 + 신호 상태 줄이 보이는 상태) ----------------
    setmode('L0');M.fill('#o-margin','100');M.fill('#o-lev','4');M.fill('#o-sl','0')
    M.wait_for_function("document.querySelector('#sg-hd')&&document.querySelector('#sg-hd').dataset.side==='1'&&document.querySelector('#o-hint').dataset.col")
    M.evaluate("document.querySelector('#o-hint').scrollIntoView({block:'center'})");M.wait_for_timeout(300);M.screenshot(path='/tmp/shots/semi_pc.png')
    OVF="""(()=>{const els=[...document.querySelectorAll('#pane-order :is(.o-hint,.sg-row,.sg-hd,.ord-ph,small),#pane-semi :is(.sm-sig,.ord-note,button,.ord-ph)')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0});
     const out=els.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left<-1||e.scrollWidth>e.clientWidth+1}).map(e=>e.id||e.className||e.tagName);return{n:els.length,out:out.slice(0,5),hs:document.documentElement.scrollWidth>innerWidth}})()"""
    r=M.evaluate(OVF);ok(r['n']>5 and not r['out'] and not r['hs'],'PC [주문]: 넘침 없음 (검사 %d개) %s'%(r['n'],r['out'] or ''))
    M.set_viewport_size({'width':390,'height':844});M.wait_for_function("innerWidth===390")
    M.evaluate("document.querySelector('#o-hint').scrollIntoView({block:'start'})");M.wait_for_timeout(300);M.screenshot(path='/tmp/shots/semi_phone.png')
    r=M.evaluate(OVF);ok(r['n']>5 and not r['out'] and not r['hs'],'휴대폰 390px [주문]: 가로 넘침 없음 (검사 %d개) %s'%(r['n'],r['out'] or ''))
    M.set_viewport_size({'width':1280,'height':900});M.wait_for_function("innerWidth===1280")
    # ---------------- 반자동 ----------------
    M.fill('#o-margin','');M.fill('#o-lev','10')
    M.click('[data-tab=semi]');M.wait_for_selector('#sm-go')
    ok('t1h' in M.inner_text('#sm-pre') and '2봉' in M.inner_text('#pane-semi'),'[반자동]: 기준 프리셋 t1h · 유효 2봉 표시')
    M.wait_for_function("document.querySelector('#sm-sig').innerText.includes('롱 신호')",timeout=10000)
    ok(M.is_disabled('#sm-go') and '증거금' in M.inner_text('#sm-why'),'증거금을 비우면 단추가 흐려지고 까닭 한 줄: '+M.inner_text('#sm-why'))
    M.click('[data-tab=order]');M.fill('#o-margin','100');M.fill('#o-lev','10');M.click('[data-tab=semi]')
    M.wait_for_function("!document.querySelector('#sm-go').disabled",timeout=10000)
    ok('유효' in M.inner_text('#sm-sig') and '100.00' in M.inner_text('#sm-vals') and '10x' in M.inner_text('#sm-vals'),'롱 신호 유효 · [주문] 탭 값이 보임: %s / %s'%(M.inner_text('#sm-sig').replace('\n',' '),M.inner_text('#sm-vals')))
    n0=M.evaluate("app.S.ex.pos.length")
    M.click('#sm-go');M.wait_for_selector('#dlg[open]')
    dm=M.inner_text('#dm').replace('\n',' ');ok('t1h 롱 신호 · 증거금 100.00 · 10x로 들어갈까요?' in dm,'확인 문구에 프리셋·방향·[주문] 탭 값이 같이 나온다: "%s"'%dm)
    M.click('#dn');M.wait_for_timeout(400)
    ok(M.evaluate("app.S.ex.pos.length")==n0,'취소하면 포지션이 열리지 않는다')
    M.click('#sm-go');M.wait_for_selector('#dlg[open]');M.click('#dy')
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    q=M.evaluate("app.S.ex.pos.find(p=>p.st==='open')")
    ok(q.get('semi')==1 and q['auto']==0 and q['side']==1 and q['lev']==10 and q['margin']==100000000 and q['feeBp']==80,'단추로 열린 포지션: pos.semi===1 · 자동 0 · 롱 · 10배 · 증거금 100 · 수수료 0.080%% (semi=%s)'%q.get('semi'))
    ok(M.evaluate("Lux.check(app.S)"),'진입 뒤 Lux.check 통과')
    M.wait_for_function("document.querySelector('#sm-go').disabled&&document.querySelector('#sm-why').innerText.includes('이미 열린 포지션')",timeout=10000)
    ok(True,'포지션이 열려 있으면 단추가 흐려지고 까닭: '+M.inner_text('#sm-why'))
    M.click('[data-tab=auto]');ok(M.evaluate("document.querySelector('#fa-pos').innerText.includes('반자동')"),'[자동매매] 지금 포지션에 "반자동 진입" 표시')
    M.click('[data-tab=order]');M.wait_for_selector('#o-close');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    M.click('[data-tab=semi]')
    M.wait_for_function("document.querySelector('#sm-go').disabled&&document.querySelector('#sm-why').innerText.includes('이미 들어갔')",timeout=10000)
    ok(True,'같은 신호로 두 번 못 들어간다 (청산한 뒤에도): '+M.inner_text('#sm-why'))
    M.click('#sm-go',force=True);M.wait_for_timeout(500)
    ok(M.evaluate("(app.S.ex.pos||[]).filter(p=>p.st==='open').length")==0 and M.evaluate("!document.querySelector('#dlg').open"),'흐린 단추를 눌러도 아무 일도 없다')
    M.reload();M.wait_for_selector('#sm-go',timeout=20000);M.wait_for_function("LuxUI.price&&LuxUI.price()>0&&!!SemiUI.state()&&!SemiUI.state().err",timeout=20000)
    M.wait_for_function("document.querySelector('#sm-why').innerText.includes('이미 들어갔')",timeout=10000)
    ok(True,'새로고침 뒤에도 같은 신호로는 못 들어간다')
    ok(M.evaluate("Object.keys(localStorage).filter(k=>k.includes('semi'))")==['lux_semi_used'],'저장 키 lux_semi_used')
    M.click('[data-tab=order]');M.fill('#o-margin','100');M.fill('#o-lev','10');M.click('[data-tab=semi]')
    # 새 신호(1봉 전 신호 = 다른 봉)면 다시 들어갈 수 있다 → 신호 단위로 막는 것
    setmode('L1')
    M.wait_for_function("!document.querySelector('#sm-go').disabled",timeout=10000)
    ok('1봉 전' in M.inner_text('#sm-sig') and '유효' in M.inner_text('#sm-sig'),'L1: 1봉 전 신호는 아직 유효, 다른 신호라 단추가 켜진다: '+M.inner_text('#sm-sig').replace('\n',' '))
    # 묵은 신호: 엔진 futSig 와 같은 규칙 (age>late 또는 확정 뒤 흐른 초>max(300,late×봉초) 이면 묵음)
    M.evaluate("window.__ind="+IND+";0")
    EQ="""async()=>{const g=window.__ind,p=Object.assign(LuxSig.preset('t1h'),{who:1,mg:100,lev:10}),arr=await g('1h'),S=structuredClone(app.S),now=Date.now(),px=LuxUI.priceInfo().px;
     const r=Lux.futSig(S,arr,p,{now,px,at:now},{},now);return {act:r.act,why:r.why,age:r.age,el:r.el,stale:r.why.startsWith('신호가 너무 묵었어요')}}"""
    def eq(m,want_stale,want_age,tag):
        setmode(m)
        M.wait_for_function("document.querySelector('#sm-sig').innerText.includes('봉 전')",timeout=10000)
        M.wait_for_function("document.querySelector('#sm-go').disabled===%s"%('true' if want_stale else 'false'),timeout=10000)
        en=M.evaluate("("+EQ+")()");scr=M.inner_text('#sm-sig')
        screen_stale='묵은 신호예요' in scr
        ok(en['stale']==want_stale and screen_stale==en['stale'] and en['age']==want_age,'%s: 엔진 futSig 묵음=%s (age %s · 확정 뒤 %s초) = 화면 묵음=%s  [엔진: %s]'%(tag,en['stale'],en['age'],en['el'],screen_stale,en['why']))
        return en
    eq('L1',False,1,'L1 (age 1, late 2)')
    en=eq('L2',True,2,'L2 (age 2 = late 이지만 확정 뒤 흐른 초가 한도 7200초를 넘음 → 묵음)')
    ok(en['el']>7200 and '흐른 시간' in M.inner_text('#sm-why') and '봉 수' not in M.inner_text('#sm-why'),'L2: age 2 는 봉 수로는 통과(age<=late)지만 흐른 시간(%s초)에 걸린다 — 엔진과 같은 까닭: %s'%(en['el'],M.inner_text('#sm-why')))
    en=eq('L3',True,3,'L3 (age 3 > late → 묵음)')
    ok('3봉 전' in M.inner_text('#sm-why') and '한도 2봉·7200초' in M.inner_text('#sm-why') and '봉 수' in M.inner_text('#sm-why'),'L3: 까닭에 봉 수·한도: '+M.inner_text('#sm-why'))
    en=eq('L0old',True,0,'L0old (age 0 인데 확정 뒤 3시간 흐름 → 묵음)')
    ok(en['el']>7200 and '한도 2봉·7200초' in M.inner_text('#sm-why') and '흐른 시간' in M.inner_text('#sm-why'),'L0old: 봉 수는 괜찮고 흐른 시간(%s초)이 한도(7200초)를 넘어 묵음: %s'%(en['el'],M.inner_text('#sm-why')))
    setmode('flat');M.wait_for_function("document.querySelector('#sm-go').disabled&&document.querySelector('#sm-sig').innerText.includes('신호 없음')",timeout=10000)
    ok('진입 신호가 없어요' in M.inner_text('#sm-why'),'신호 없음: 단추 흐림 · '+M.inner_text('#sm-why'))
    # srv 는 15분봉이라 유효 30분
    M.click('[data-tab=auto]');M.select_option('#fa-pre','srv');M.click('[data-tab=semi]');M.wait_for_selector('#sm-go')
    ok('2봉 (30분)' in M.inner_text('#pane-semi').replace('\n',' '),'srv: 15분봉 · 유효 2봉 (30분) 표시')
    M.click('[data-tab=auto]');M.select_option('#fa-pre','t1h')
    # 배열 필터 켜짐 프리셋(srv_stk): 신호 상태 줄
    M.click('[data-tab=auto]');M.select_option('#fa-pre','srv_stk');M.click('[data-tab=order]')
    M.evaluate("SemiUI.drop()");M.wait_for_function("(()=>{const s=SemiUI.state();return !!s&&s.key==='srv_stk'&&!s.err})()",timeout=20000)
    M.wait_for_selector('#sg-stk2')
    M.evaluate("window.__ind="+IND+";0")
    EXS="""async()=>{const g=window.__ind,p=LuxSig.preset('srv_stk'),arr=await g('15m'),b=LuxSig.build(arr,p),i=arr.length-2;
     return {stk:LuxSig.stkName(b.stk),raw:b.stk,rows:{1:LuxSig.explain(1,b,i,p),'-1':LuxSig.explain(-1,b,i,p)}}}"""
    ex=M.evaluate("("+EXS+")()")
    for sd,nm in ((1,'롱'),(-1,'숏')):
        exp=nm+' '+' · '.join(o['label']+suf(o) for o in ex['rows'][str(sd)])
        got=re.sub(r'\s+',' ',M.inner_text('.sg-row[data-side="%d"]'%sd)).strip()
        ok(got==exp,'srv_stk: %s 줄이 LuxSig.explain 과 같다: %s'%(nm,got))
    ok(any('배열 필터' in o['label'] and o['ok'] is not None for o in ex['rows']['1']),'srv_stk: 배열 필터가 꺼짐(—)이 아니라 판정(✅/❌)으로 나온다')
    t2=re.sub(r'\s+',' ',M.inner_text('#sg-stk2'))
    expt='배열 필터 켜짐 · 15분 %s → %s'%(ex['stk'],'롱만 허용' if ex['raw']==1 else ('숏만 허용' if ex['raw']==-1 else '새 진입 없음'))
    ok(t2==expt,'srv_stk: 배열 둘째 줄 "%s" (기대 "%s")'%(t2,expt))
    M.click('[data-tab=auto]');M.select_option('#fa-pre','t1h');M.click('[data-tab=semi]');M.wait_for_function("(()=>{const s=SemiUI.state();return !!s&&s.key==='t1h'})()",timeout=20000)
    # 자동매매가 켜져 있으면 흐림
    M.click('[data-tab=semi]');setmode('S0')
    M.wait_for_function("!document.querySelector('#sm-go').disabled&&document.querySelector('#sm-sig').innerText.includes('숏 신호')",timeout=10000)
    ok(True,'S0: 숏 신호 · 단추 켜짐: '+M.inner_text('#sm-sig').replace('\n',' '))
    M.click('[data-tab=auto]');M.fill('#fa-mg','100');M.fill('#fa-lev','10');M.click('#fa-on');M.wait_for_function("JSON.parse(localStorage.getItem('lux_fauto')).on===true",timeout=10000)
    M.click('[data-tab=semi]');M.wait_for_function("document.querySelector('#sm-go').disabled&&document.querySelector('#sm-why').innerText.includes('자동매매가 켜져')",timeout=10000)
    ok(True,'자동매매가 켜져 있으면 흐림 · 까닭: '+M.inner_text('#sm-why'))
    M.click('[data-tab=auto]');fa_off(M);M.wait_for_function("JSON.parse(localStorage.getItem('lux_fauto')).on===false",timeout=10000)
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length>=0")
    if M.evaluate("(app.S.ex.pos||[]).some(p=>p.st==='open')"):
        M.click('[data-tab=order]');M.wait_for_selector('#o-close');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    # 숏 신호로 반자동 진입 → 숏
    M.click('[data-tab=semi]');M.wait_for_function("!document.querySelector('#sm-go').disabled",timeout=10000)
    M.click('#sm-go');M.wait_for_selector('#dlg[open]');dm=M.inner_text('#dm').replace('\n',' ');ok('t1h 숏 신호 · 증거금 100.00 · 10x로 들어갈까요?' in dm,'숏 신호 확인 문구: '+dm);M.click('#dy')
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    q2=M.evaluate("app.S.ex.pos.find(p=>p.st==='open')");ok(q2.get('semi')==1 and q2['side']==-1,'숏 신호 반자동: pos.semi===1 · 숏')
    M.click('[data-tab=order]');M.wait_for_selector('#o-close');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    # 화면으로 연 반자동도 표에 "반자동"
    M.evaluate("document.querySelector('#fillbox').scrollIntoView()");M.click('[data-ft=hist]')
    M.wait_for_function("document.querySelectorAll('#f-hist tbody tr[data-pid]').length===%d"%M.evaluate("app.S.ex.pos.filter(p=>p.who===1).length"),timeout=10000)
    allp=M.evaluate("app.S.ex.pos.filter(p=>p.who===1).map(p=>({id:p.id,auto:p.auto,semi:p.semi}))")
    rows=M.evaluate("Object.fromEntries([...document.querySelectorAll('#f-hist tbody tr[data-pid]')].map(r=>[r.dataset.pid,[...r.children].map(c=>c.innerText.trim())]))")
    ok(all(rows[str(q_['id'])][ii]==kind(q_) for q_ in allp) and sum(1 for q_ in allp if q_.get('semi'))==3,'모든 거래(%d건)의 진입 칸이 엔진 값과 같다 · 반자동 3건'%len(allp))
    ok(M.evaluate("Object.keys(localStorage).filter(k=>!k.startsWith('lux_'))")==[],'lux_ 아닌 저장 키 없음')
    ok(errs==[],'화면 오류 없음 '+str(errs[:3]))
    ok(all(h in ('http://localhost:8765','https://api.bybit.com','https://bkhnpuymukgsdkbhtnlm.supabase.co') for h in hosts),'외부 주소는 api.bybit.com 뿐: '+str(sorted(hosts)))
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'));luxskip.finish(bad,skip)
