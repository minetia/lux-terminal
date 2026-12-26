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
# 4단계: bot.html 오른쪽 패널 시험 (Bybit은 모의)
# 1) futOn 꺼짐: [내 봇]·[만들기]·[상세] 셋 그대로, [주문]·[반자동]·입력칸 없음
# 2) 켜짐: [현물 봇]·[선물] 구분 · 선물 탭 넷 · 주문 · 청산 · 넘침·겹침 · 캡처 (자동매매 쪽 자세한 검사는 e2e14.py)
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

OVL="""(()=>{scrollTo(0,0);/* 붙는 탭줄(sticky)은 아래로 내리면 내용 위에 얹히는 게 설계라, 맨 위에서 잰다 */const sel='#tabs button,#hold .split>div,#hold h2,#newbar button,#pane-order:not([hidden]) label,#pane-order:not([hidden]) input,#pane-order:not([hidden]) button,#pane-order:not([hidden]) .split>div,#pane-order:not([hidden]) .ord-pg>div,#pane-order:not([hidden]) .ord-note,#pane-order:not([hidden]) .ord-xf,#pane-order:not([hidden]) .ord-lim,#pane-order:not([hidden]) #o-nopos,#pane-list:not([hidden]) .bot,#pane-list:not([hidden]) .none,#pane-semi:not([hidden]) #semi-note';
const els=[...document.querySelectorAll('.tright '+sel.split(',').join(',.tright ').replace(/^/,''))].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0});
const bad=[];for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i],b=els[j];if(a.contains(b)||b.contains(a))continue;const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1)bad.push((a.id||a.className||a.tagName)+' x '+(b.id||b.className||b.tagName))}
const out=els.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left<-1}).map(e=>e.id||e.className||e.tagName);
return{n:els.length,bad:bad.slice(0,5),out:out.slice(0,5),hs:document.documentElement.scrollWidth>innerWidth}})()"""
def chk(pg,name):
    r=pg.evaluate(OVL);ok(r['n']>3 and not r['hs'] and not r['bad'] and not r['out'],'%s: 가로 넘침 없음 · 겹침 없음 (검사한 칸 %d개) %s'%(name,r['n'],r if (r['bad'] or r['out'] or r['hs']) else ''))
TABS="[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.innerText.trim()).join()"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR')
    cx.route('https://api.bybit.com/v5/market/kline*',kline);cx.route('https://api.bybit.com/v5/market/tickers*',tick)
    errs=[];hosts=set()
    cx.on('request',lambda r:hosts.add(re.sub(r'^(https?://[^/]+).*',r'\1',r.url)))
    A=cx.new_page();A.on('pageerror',lambda e:errs.append('admin:'+str(e)))
    admhelp.enter(A,U);A.wait_for_selector('#ml tr');A.wait_for_function("document.querySelector('#fmax').value!==''")
    ok(A.evaluate('app.S.ex.cfg.futOn')==False,'기본값: futOn === false')
    A.evaluate("app.run(s=>{Lux.setCfg(s,{dayMaxLux:0});Lux.botSwitch(s,true);Lux.credit(s,1,2000000,'시험')},'')")
    A.wait_for_function("app.S.ex.cfg.botOn===true&&Lux.bal(app.S,1)>=2000000")
    M=cx.new_page();M.on('pageerror',lambda e:errs.append('member:'+str(e)));M.on('dialog',lambda d:d.accept())   # [청산] 확인 창(12-24)은 확인
    M.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errs.append(m.text))
    M.goto(U+'login.html');M.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");M.goto(U+'main.html')
    M.wait_for_function("app.S&&app.S.ex")
    M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    M.evaluate("(async()=>{const t=Date.now();await app.run(s=>Lux.convert(s,1,Lux.quote(s,1,'LUX','tUSDT',2000000,{btc:null,now:t}),t+1),'')})()")
    M.wait_for_function("Lux.exBal(app.S,1,'spot','tUSDT')>1000000000")
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    # ---------- 1. 꺼짐: 아무것도 안 바뀐다 ----------
    ok(M.evaluate("app.S.ex.cfg.futOn")==False,'꺼짐 상태로 시작')
    ok(M.evaluate(TABS)=='내 봇,만들기,상세','오른쪽 탭이 정확히 셋: 내 봇·만들기·상세')
    tx=M.inner_text('body');ok('주문' not in tx and '반자동' not in tx and '롱 진입' not in tx and '숏 진입' not in tx,'[주문]·[반자동]·진입 단추 글자가 화면에 없다')
    ok(M.evaluate("!document.querySelector('#pane-order,#pane-semi,#newbar,#o-margin,#o-lev,#o-tp,#o-sl,#o-fee,#o-long,#o-short')"),'주문 입력칸·반자동·새 봇 단추 요소가 문서에 없다')
    ok(M.evaluate("[...document.querySelectorAll('.tright > *')].map(e=>e.id+'|'+e.className).join(';')")=='hold|card hold;|card tp','오른쪽 패널 구성 그대로: 보유 칸 · 탭 칸')
    ok(M.evaluate("[...document.querySelector('section.tp').children].map(e=>e.id).join()")=='tabs,pane-list,pane-new,pane-detail','탭 칸 안 순서 그대로: tabs·pane-list·pane-new·pane-detail')
    M.click('[data-tab=new]');M.wait_for_selector('#nb-go')
    ok(M.evaluate("!document.querySelector('#pane-new').hidden&&document.querySelector('#pane-list').hidden&&document.querySelector('#pane-detail').hidden"),'[만들기]를 누르면 만들기 칸만 열린다')
    M.fill('#nb-name','꺼짐 봇');M.fill('#nb-budget','600');M.fill('#nb-per','100');M.fill('#nb-iv','30')
    M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("(app.S.ex.bots||[]).length==1")
    bid=M.evaluate("app.S.ex.bots[0].id")
    ok(M.evaluate("!document.querySelector('#pane-list').hidden&&document.querySelector('#pane-new').hidden"),'만든 뒤 [내 봇] 목록으로 돌아온다')
    M.wait_for_selector('#bot-%d [data-act=on]'%bid,timeout=20000)
    M.evaluate("document.querySelector('#bot-%d [data-act=on]').click()"%bid)
    M.wait_for_function("app.S.ex.bt.length>=1",timeout=20000);ok(True,'봇 만들기·켜기·체결 %d건'%M.evaluate("app.S.ex.bt.length"))
    M.click('[data-tab=detail]');ok(M.evaluate("!document.querySelector('#pane-detail').hidden&&!!document.querySelector('#d-ret')"),'[상세]가 그대로 돈다')
    M.click('[data-tab=list]')
    M.wait_for_function("LuxChart.state==='ok'",timeout=20000);ok(True,'차트 LuxChart.state=ok')
    M.wait_for_selector('#fillbox:not([hidden])')
    ok(M.evaluate("[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden).map(b=>b.innerText.trim()).join()")=='체결 내역,거래 이력,판단 기록,체결 뒤','차트 아래 탭 넷(12-24 현물 판단 기록·체결 뒤 더함)')
    M.click('[data-ft=hist]');M.wait_for_function("!document.querySelector('#fp-hist').hidden");M.click('[data-ft=fills]');M.wait_for_function("!document.querySelector('#fp-fills').hidden");ok(True,'체결 내역·거래 이력 전환이 된다')
    ok(M.evaluate("localStorage.getItem('lux_right_tab')")is None,'꺼짐에서는 lux_right_tab 을 만들지 않는다')
    ok(M.evaluate("Object.keys(localStorage).filter(k=>!k.startsWith('lux_'))")==[],'lux_ 아닌 저장 키 없음')
    ok(M.evaluate("Object.keys(sessionStorage).filter(k=>!k.startsWith('lux_'))")==[],'세션 저장소에도 lux_ 아닌 키 없음')
    chk(M,'PC 꺼짐')
    M.screenshot(path='/tmp/shots/fut_pc_off.png')
    M.set_viewport_size({'width':390,'height':844});M.wait_for_function("innerWidth===390")
    chk(M,'휴대폰 꺼짐');M.screenshot(path='/tmp/shots/fut_phone_off.png')
    M.mouse.move(2,2)   # 마우스가 차트 위에 걸려 있으면 차트 시각줄이 깜박이며 쪽 높이가 17px씩 흔들려 단추가 '안정'하지 않다고 나온다
    for t in ['new','detail','list']:
        M.click('[data-tab=%s]'%t);chk(M,'휴대폰 꺼짐 [%s] 탭'%t)
    M.set_viewport_size({'width':1280,'height':900});M.wait_for_function("innerWidth===1280")
    # ---------- 2. 켜기: 열어 둔 화면에도 다음 그리기에 반영 ----------
    # 다른 탭이 1초마다 저장하므로 직접 부른 app.run 은 '옛 사본' 으로 한 번 거절될 수 있다(관리자 단추 runK 처럼 다시 시도)
    A.evaluate("async()=>{for(let i=0;i<5;i++){if(await app.run(s=>Lux.futSwitch(s,true),''))return true;await new Promise(r=>setTimeout(r,300))}return false}");A.wait_for_function("app.S.ex.cfg.futOn===true")
    A.fill('#fmax','10');A.fill('#ffee','0.080');A.click('#fcf button')
    A.wait_for_function("app.S.ex.cfg.maxLev===10&&app.S.ex.cfg.futFeeBp===80",timeout=15000)
    M.evaluate("app.run(s=>Lux.xfer(s,1,'s2f',500000000),'')")
    M.wait_for_function("Lux.futBal(app.S,1)>=500000000",timeout=15000)
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    ok(True,'화면을 연 채 관리자가 켜면 다음 그리기에서 탭이 넷이 된다')
    ok(M.evaluate(TABS)=='주문,자동매매,자동 상세,반자동' and M.evaluate("[...document.querySelectorAll('#seg [data-seg]')].map(b=>b.innerText.trim()).join()")=='현물 봇,선물','탭 넷 + 맨 위 [현물 봇]·[선물] 구분: '+M.evaluate(TABS))
    ok(M.evaluate("document.querySelector('#tabs .on').dataset.tab")=='order' and M.evaluate("!document.querySelector('#pane-order').hidden"),'기본 탭은 [주문]')
    ok(M.evaluate("localStorage.getItem('lux_right_tab')")=='order','lux_right_tab = order')
    M.reload();M.wait_for_selector('#pane-order:not([hidden])',timeout=20000);M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    ok(M.evaluate("document.querySelector('#tabs .on').dataset.tab")=='order','새로고침 뒤에도 [주문]')
    for sid in ['o-margin','o-lev','o-tp','o-sl','o-fee']:
        ok(M.evaluate("!!document.getElementById('%s')"%sid),'입력칸 #%s 있음'%sid)
    ok(M.input_value('#o-fee')=='0.080' and M.input_value('#o-fee')==A.input_value('#ffee'),'수수료 기본이 관리자 값과 같다: '+M.input_value('#o-fee'))
    ok('가격 변동 기준' in M.inner_text('#pane-order'),'익절·손절 "가격 변동 기준" 안내가 있다')
    ok('서버가 없어 화면이 열려 있는 동안에만 판정합니다. 닫혀 있던 동안의 움직임은 다시 열 때 마지막 가격으로 한 번에 판정합니다.' in M.inner_text('#o-lim'),'한계 한 줄이 늘 보인다')
    fv=M.evaluate("(()=>{const v=Lux.futView(app.S,1,LuxUI.price());return [v.bal,v.margin,v.up,v.equity]})()")
    ok(M.inner_text('#o-fb')==M.evaluate("Lux.fmt('tUSDT',%d)"%fv[0]) and M.inner_text('#o-eq')==M.evaluate("Lux.fmt('tUSDT',%d)"%fv[3]),'선물 잔고·평가자산이 futView 값과 같다: %s / %s'%(M.inner_text('#o-fb'),M.inner_text('#o-eq')))
    ok(M.evaluate("!!document.querySelector('#o-xf')&&document.querySelector('#o-xf').getAttribute('href')")=='transfer.html','이체 줄이 transfer.html 로 간다')
    chk(M,'PC 켜짐 [주문]')
    # 한도 초과
    M.fill('#o-margin','100');M.fill('#o-lev','11');M.evaluate("document.querySelector('#toast').hidden=true;document.querySelector('#toast').textContent=''")
    M.click('#o-long');M.wait_for_function("!document.querySelector('#toast').hidden&&document.querySelector('#toast').innerText.includes('1~10배')",timeout=15000)
    ok(M.evaluate("(app.S.ex.pos||[]).length")==0,'배율 11 > 최대 10: 엔진 까닭이 토스트로 뜨고 포지션 없음: '+M.inner_text('#toast'))
    M.fill('#o-lev','10');M.fill('#o-tp','3');M.fill('#o-sl','2')
    M.click('#o-long');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    pos=M.evaluate("app.S.ex.pos.find(p=>p.st==='open')")
    ok(pos['side']==1 and pos['lev']==10 and pos['margin']==100000000 and pos['feeBp']==80,'[롱 진입]으로 열림: 배율 %s · 증거금 %s · 수수료 %s'%(pos['lev'],pos['margin'],pos['feeBp']))
    M.wait_for_selector('#op-liq');
    ok(M.inner_text('#op-liq')==M.evaluate("Lux.fmt('tUSDT',Lux.futLiq(%d,1,10))"%pos['ep']) and pos['liq']==M.evaluate("Lux.futLiq(%d,1,10)"%pos['ep']),'청산가: 화면 %s = 엔진 %s'%(M.inner_text('#op-liq'),M.evaluate("Lux.fmt('tUSDT',%d)"%pos['liq'])))
    ok(M.inner_text('#op-ep')==M.evaluate("Lux.fmt('tUSDT',%d)"%pos['ep']) and M.inner_text('#op-tp')==M.evaluate("Lux.fmt('tUSDT',%d)"%pos['tp']) and M.inner_text('#op-sl')==M.evaluate("Lux.fmt('tUSDT',%d)"%pos['sl']) and pos['tp']>pos['ep']>pos['sl'],'진입가·익절가·손절가가 엔진 값과 같다')
    ok(M.evaluate("document.querySelector('#o-in').hidden&&!document.querySelector('#o-long').offsetParent")and M.evaluate("!!document.querySelector('#o-close')"),'포지션이 있으면 [청산]만 보인다')
    ok(M.evaluate("Lux.check(app.S)"),'진입 뒤 Lux.check 통과')
    M.screenshot(path='/tmp/shots/fut_pc_on_pos.png');chk(M,'PC 켜짐 [주문] 포지션')
    M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0&&app.S.ex.pos.length===1",timeout=15000)
    ok(M.evaluate("app.S.ex.pos[0].st")!='open' and M.evaluate("Lux.check(app.S)"),'[청산]으로 닫히고 Lux.check 통과 (상태 %s)'%M.evaluate("app.S.ex.pos[0].st"))
    M.wait_for_function("!document.querySelector('#o-in').hidden");ok(True,'청산 뒤 입력칸과 진입 단추가 다시 보인다')
    M.fill('#o-margin','50');M.fill('#o-lev','3');M.fill('#o-tp','0');M.fill('#o-sl','0')
    M.click('#o-short');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    ok(M.evaluate("app.S.ex.pos.find(p=>p.st==='open').side")==-1,'[숏 진입]도 열린다');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0")
    M.fill('#o-margin','100000');M.evaluate("document.querySelector('#toast').hidden=true;document.querySelector('#toast').textContent=''");M.click('#o-long')
    M.wait_for_function("!document.querySelector('#toast').hidden&&document.querySelector('#toast').innerText.includes('부족')",timeout=15000)
    ok(True,'잔고보다 큰 증거금: 엔진 까닭 토스트: '+M.inner_text('#toast'))
    M.fill('#o-margin','')
    # 자동매매 · 자동 상세 · 반자동 (현물 봇은 [현물 봇] 쪽에만 있다 — 자세한 검사는 e2e14.py)
    M.click('[data-tab=auto]');M.wait_for_function("!document.querySelector('#pane-fauto').hidden")
    ok(M.evaluate("document.querySelectorAll('.tright .bot[data-bid]').length")==0 and M.evaluate("document.querySelector('#pane-order').hidden&&document.querySelector('#pane-list').hidden"),'[자동매매]에 현물 봇 카드가 없다')
    ok(M.evaluate("localStorage.getItem('lux_right_tab')")=='auto','탭 선택이 lux_right_tab 에 저장: auto')
    M.click('[data-tab=adetail]');ok(M.evaluate("!document.querySelector('#pane-fadetail').hidden&&!!document.querySelector('#fd-set')"),'[자동 상세]가 돈다')
    M.click('[data-tab=semi]');M.wait_for_function("!document.querySelector('#pane-semi').hidden")
    ok(M.evaluate("!!document.querySelector('#pane-semi #sm-go')"),'[반자동]에 [이 신호로 진입] 단추가 있다(5단계)')
    M.reload();M.wait_for_selector('#pane-semi:not([hidden])',timeout=20000);ok(True,'새로고침 뒤에도 마지막 탭([반자동]) 유지')
    M.click('[data-tab=order]');M.wait_for_selector('#pane-order:not([hidden])')
    # 캡처 · 넘침·겹침 (켜짐)
    M.wait_for_function("LuxChart.state==='ok'",timeout=20000);M.wait_for_timeout(300);M.screenshot(path='/tmp/shots/fut_pc_on.png')
    chk(M,'PC 켜짐 [주문]')
    M.set_viewport_size({'width':390,'height':844});M.wait_for_function("innerWidth===390")
    chk(M,'휴대폰 켜짐 [주문]');M.locator('#tabs').scroll_into_view_if_needed();M.screenshot(path='/tmp/shots/fut_phone_on.png')
    for t in ['auto','adetail','semi']:
        M.click('[data-tab=%s]'%t);chk(M,'휴대폰 켜짐 [%s]'%t)
    M.click('[data-tab=order]');M.fill('#o-margin','100');M.fill('#o-lev','10');M.click('#o-long');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    M.wait_for_selector('#op-liq');chk(M,'휴대폰 켜짐 [주문] 포지션');M.locator('#tabs').scroll_into_view_if_needed();M.screenshot(path='/tmp/shots/fut_phone_on_pos.png')
    M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0")
    M.set_viewport_size({'width':1280,'height':900});M.wait_for_function("innerWidth===1280")
    ok(M.evaluate("Object.keys(localStorage).filter(k=>!k.startsWith('lux_'))")==[],'켠 뒤에도 lux_ 아닌 저장 키 없음')
    ok(M.evaluate("Lux.check(app.S)"),'마지막 Lux.check 통과')
    ok([h for h in hosts if 'api.bybit.com' not in h and 'localhost:8765' not in h and h!='https://bkhnpuymukgsdkbhtnlm.supabase.co']==[],'바깥 주소는 api.bybit.com뿐: %s'%sorted(hosts))
    ok(errs==[],'화면 오류 없음: %s'%errs[:3])
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'))
luxskip.finish(bad,skip)
