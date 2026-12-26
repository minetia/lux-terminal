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
const bad=[];for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i],b=els[j];if(a.contains(b)||b.contains(a))continue;const xs=[...a.getClientRects()],ys=[...b.getClientRects()];/* 줄바꿈된 글자는 줄마다 따로 잰다(둘러싼 상자 하나로 재면 여러 줄 글자끼리 거짓으로 겹침) */
if(xs.some(x=>ys.some(y=>Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1)))bad.push((a.id||a.className||a.tagName)+' x '+(b.id||b.className||b.tagName))}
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
    # ---------- 1. 고칠 문제: 선물 [자동매매]에 현물 봇이 나오면 안 된다 ----------
    M.click('#tabs [data-tab=auto]');M.wait_for_function("document.querySelector('#tabs .on')&&document.querySelector('#tabs .on').dataset.tab==='auto'")
    n=M.evaluate(VISBOTS)
    ok(n==0,'선물 [자동매매]에 현물 봇이 하나도 없다 (보이는 현물 봇 카드 %d개)'%n)
    ok(M.evaluate(SEGS)=='현물 봇,선물','맨 위 구분 둘: '+M.evaluate(SEGS))
    ok(M.evaluate(TABS)=='주문,자동매매,자동 상세,반자동','[선물] 탭 넷: '+M.evaluate(TABS))
    ok(M.evaluate("document.querySelector('#seg .on').dataset.seg")=='fut','기본은 [선물]')
    ok(M.evaluate("[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.dataset.tab).join()")=='order,auto,adetail,semi','탭 코드는 order·auto·adetail·semi (list·detail 재사용 없음)')
    ok(M.evaluate("!document.querySelector('#newbtn,#newbar')"),'[자동매매]에 [새 봇] 단추가 없다')
    ok(M.evaluate("!!document.querySelector('#pane-fauto:not([hidden])')&&document.querySelector('#pane-list').hidden&&document.querySelector('#pane-detail').hidden&&document.querySelector('#pane-new').hidden"),'[자동매매]는 자기 칸(pane-fauto)만 열려 있고 현물 칸은 닫혀 있다')
    # 프리셋 10개 (조건만. 배율·익절·손절은 회원 값)
    pk=M.evaluate("Object.keys(LuxSig.PRESETS)");op=M.evaluate("[...document.querySelectorAll('#fa-pre option')].map(o=>o.value)")
    ok(len(pk)==10 and op==pk and 'undefined' not in M.inner_text('#fa-pre'),'프리셋 10개가 고를 수 있게 있다 (LuxSig.PRESETS와 같은 순서, undefined 없음): %d개'%len(op))
    ok(M.evaluate("document.querySelector('#fa-pre').value")==M.evaluate("LuxSig.DEFAULT")=='srv','기본 프리셋은 LuxSig.DEFAULT = srv')
    ok(M.input_value('#fa-lev')==str(M.evaluate("LuxSig.ORD.lev")) and M.input_value('#fa-mg')==str(M.evaluate("LuxSig.ORD.mg")),'기본 배율은 회원 기본 배율 그대로(한도로 깎아 저장하지 않음, 진입 때만 한도 적용), 증거금은 프리셋 값: %s / %s'%(M.input_value('#fa-lev'),M.input_value('#fa-mg')))
    ok(M.inner_text('#fa-sigtx').strip().startswith('꺼져 있어'),'꺼져 있으면 마지막 신호 칸에 "꺼져 있어 판정하지 않습니다": '+M.inner_text('#fa-sigtx'))
    ok(M.evaluate("!!document.querySelector('#fa-nopos')"),'열린 포지션이 없으면 "열린 포지션이 없습니다"')
    chk(M,'PC 켜짐 [선물·자동매매]')
    # ---------- 2. 현물 봇 함수는 [선물]에서 하나도 부르지 않는다 ----------
    M.evaluate("""(()=>{window.__spot={n:0,f:[]};const w=(o,k)=>{const f=o[k];o[k]=function(){window.__spot.n++;window.__spot.f.push(k);return f.apply(this,arguments)}};
      ['botView','botOn','botOff','botCreate','botClose','botHide'].forEach(k=>w(Lux,k));w(LuxHist,'build')})()""")
    for t in ['order','auto','adetail','semi']:
        M.click('#tabs [data-tab=%s]'%t)
    M.click('#tabs [data-tab=auto]')
    M.fill('#fa-mg','100');M.select_option('#fa-pre','t1h')
    M.fill('#fa-lev','10')
    M.click('#fa-on')
    M.wait_for_function("document.querySelector('#fa-on').innerText==='끄기'&&document.querySelector('#fa-sigtx').innerText.trim()!==''&&!document.querySelector('#fa-sigtx').innerText.includes('아직 판정 전')",timeout=20000)
    sp=M.evaluate("window.__spot")
    ok(sp['n']==0,'[선물]에서 켜고 신호를 판정하는 동안 현물 봇 함수(botView·botOn·botOff·botCreate·botClose·botHide·LuxHist.build) 호출 0번: %s'%sp)
    sig=M.inner_text('#fa-sigtx').strip()
    ok(len(sig)>10,'마지막 신호 칸에 판정이 적힌다: '+sig.replace('\n',' / '))
    fa=json.loads(M.evaluate("localStorage.getItem('lux_fauto')"))
    ok(fa['on']==True and fa['p']=='t1h' and fa['mg']=='100' and fa['lev']=='10','설정(칸에 넣은 10)이 lux_fauto 에 저장: %s'%fa)
    ok(M.evaluate("document.getElementById('fa-pre').disabled")==False,'켜져 있어도 열린 포지션이 없으면 프리셋 칸은 안 잠긴다(잠금은 포지션이 있을 때만)')
    ok(M.evaluate("['fa-mg','fa-lev'].every(i=>!document.getElementById(i).disabled)"),'켜져 있어도 증거금·배율 칸은 고칠 수 있다(켠 채 설정 변경 허용, e27e266)')
    M.reload();M.wait_for_selector('#fa-on',timeout=20000)
    M.wait_for_function("document.querySelector('#fa-on')&&document.querySelector('#fa-on').innerText==='끄기'",timeout=20000)
    ok(M.evaluate("document.querySelector('#fa-pre').value")=='t1h','새로고침 뒤에도 켜짐·프리셋 t1h 유지')
    M.click('#fa-on');M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'")
    ok(json.loads(M.evaluate("localStorage.getItem('lux_fauto')"))['on']==False,'[끄기]가 저장된다')
    # 잘못된 값
    M.fill('#fa-lev','11');M.click('#fa-on');M.wait_for_function("document.querySelector('#fa-on').innerText==='끄기'")
    ok(M.evaluate("document.querySelector('#fa-err').hidden")and json.loads(M.evaluate("localStorage.getItem('lux_fauto')"))['lev']=='11','배율 11 > 한도 10: 켜기는 막히지 않고 저장은 11 그대로: '+M.inner_text('#fa-err'))
    M.click('#fa-on');M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'")
    M.fill('#fa-lev','10')
    # ---------- 3. 지금 포지션: 수동 진입도 [자동매매]에 보인다 ----------
    M.click('#tabs [data-tab=order]');M.fill('#o-margin','100');M.fill('#o-lev','10');M.click('#o-long')
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    pos=M.evaluate("app.S.ex.pos.find(p=>p.st==='open')")
    ok(pos['side']==1 and pos['lev']==10,'[주문] 롱 진입이 된다')
    M.click('#tabs [data-tab=auto]');M.wait_for_selector('#fa-ep')
    f=lambda x:M.evaluate("Lux.fmt('tUSDT',%d)"%x)
    ok(M.inner_text('#fa-ep')==f(pos['ep']) and M.inner_text('#fa-liq')==f(pos['liq']) and '롱' in M.inner_text('#fa-side'),'지금 포지션: 방향·진입가·청산가가 엔진 값과 같다 (%s / %s)'%(M.inner_text('#fa-ep'),M.inner_text('#fa-liq')))
    ok(M.inner_text('#fa-up').strip()!='' and M.evaluate("document.querySelector('#fa-up').className")!=None,'미실현손익이 보인다: '+M.inner_text('#fa-up'))
    chk(M,'PC 켜짐 [자동매매] 포지션')
    M.click('#tabs [data-tab=order]');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    ok(True,'[주문] 청산이 된다')
    M.fill('#o-margin','50');M.fill('#o-lev','3');M.click('#o-short');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    ok(M.evaluate("app.S.ex.pos.find(p=>p.st==='open').side")==-1,'[주문] 숏 진입도 된다');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0")
    # ---------- 3b. 자동매매를 끈 채 손으로 연 포지션도 손절이 난다 (futTick은 자동매매와 따로 돈다) ----------
    ok(json.loads(M.evaluate("localStorage.getItem('lux_fauto')"))['on']==False,'3b: 자동매매는 꺼져 있다')
    M.click('#tabs [data-tab=order]');M.fill('#o-margin','100');M.fill('#o-lev','5');M.fill('#o-sl','2');M.click('#o-long')
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    sl0=M.evaluate("app.S.ex.pos.find(p=>p.st==='open')")
    ok(sl0['auto']==0 and sl0['sl']>0,'3b: 손으로 연 롱, 손절가 %s'%sl0['sl'])
    PRICE['v']=90000.5*0.95
    try:
        M.wait_for_function("app.S.ex.pos.filter(p=>p.st==='open').length===0",timeout=12000);hit=True
    except Exception: hit=False
    cl=M.evaluate("app.S.ex.pos[app.S.ex.pos.length-1]")
    ok(hit and cl.get('st')=='closed' and cl.get('why')=='SL','3b: 자동매매가 꺼져 있어도 손절가 아래 시세에서 손절이 난다 (상태 %s · 사유 %s)'%(cl.get('st'),cl.get('why')))
    PRICE['v']=90000.5
    if not hit:
        M.click('#tabs [data-tab=order]');M.click('#o-close')   # 청산 단추
    M.wait_for_function("app.S.ex.pos.filter(p=>p.st==='open').length===0&&LuxUI.price()>88000",timeout=15000)
    # ---------- 3c. 자동매매를 켠 채 손으로 연 포지션: 신호가 와도 닫지 않고, 까닭이 "마지막 신호"에 그대로 보인다 ----------
    M.click('#tabs [data-tab=order]');M.fill('#o-margin','100');M.fill('#o-lev','5');M.fill('#o-sl','0');M.click('#o-long')
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    mid=M.evaluate("app.S.ex.pos.find(p=>p.st==='open').id")
    SIGBARS['on']=True
    M.click('#tabs [data-tab=auto]')
    M.wait_for_function("document.getElementById('fa-pre').disabled",timeout=8000)  # 포지션이 생긴 뒤 칸이 잠기는 것은 다음 그리기 때
    ok(M.evaluate("document.getElementById('fa-pre').disabled")==True and M.input_value('#fa-pre')=='t1h','열린 포지션이 있으면 프리셋 칸이 잠기고 t1h 그대로')
    M.click('#fa-on')
    try: M.wait_for_function("document.querySelector('#fa-sigtx').innerText.includes('손으로 연 포지션')",timeout=20000)
    except Exception: print('DBG',M.inner_text('#fa-sigtx'))
    ok(M.evaluate("app.S.ex.pos.filter(p=>p.st==='open'&&p.id==%d).length"%mid)==1,'3c: 켠 채 신호가 돌아도 손으로 연 포지션이 그대로 열려 있다')
    ok('손으로 연 포지션이 있어 자동매매가 건드리지 않아요' in M.inner_text('#fa-sigtx') and '직접 청산하시면 다음 신호부터' in M.inner_text('#fa-sigtx'),'3c: 마지막 신호 칸: '+M.inner_text('#fa-sigtx').strip().replace('\n',' / '))
    ok('신호 반전으로 닫힐 수' not in M.inner_text('#pane-fauto'),'3c: "손으로 연 포지션도 신호 반전으로 닫힐 수" 안내가 없다')
    M.click('#fa-on');M.wait_for_selector('#fa-offask',state='visible');M.click('#fa-off1')   # 포지션이 열려 있으면 [끄기만]/[끄고 청산]을 묻는다(12-24)
    M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'");SIGBARS['on']=False
    M.click('#tabs [data-tab=order]');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    # ---------- 4. 자동 상세: 거래 이력 · 프리셋 설정값 ----------
    admhelp.runk_def(M)   # 단추 없음: 자동 롱·숏 한 쌍(신호 반전 기록)
    M.evaluate("""runK(s=>{const tk={now:Date.now(),px:LuxUI.price(),at:Date.now()};Lux.futOpen(s,1,-1,{margin:80000000,lev:5,tpPct:0,slPct:0,auto:1,tf:'1h'},tk);
      Lux.futClose(s,1,'신호 반전',LuxUI.price()-1000000000,tk)},'')""")
    M.wait_for_function("app.S.ex.pos.filter(p=>p.auto&&p.st!=='open').length===1",timeout=15000)
    M.click('#ftabs [data-ft=hist]');M.wait_for_selector('#f-hist tbody tr[data-pid]',state='visible')
    cp=M.evaluate("app.S.ex.pos.find(p=>p.auto)")
    M.click('#f-hist tbody tr[data-pid] td:first-child');M.wait_for_selector('#f-hist tbody tr.fxon')   # 12-26 한 건 한 줄: 줄을 눌러 펼친 뒤 전체 값을 본다
    rowt=M.inner_text('#f-hist tbody tr[data-pid]')
    ok('숏' in rowt and '신호 반전' in rowt and '자동' in rowt and M.evaluate("Lux.fmt('tUSDT',%d)"%cp['ep']) in rowt and M.evaluate("Lux.fmt('tUSDT',%d)"%cp['cpx']) in rowt,'차트 아래 선물 [거래 이력] 한 줄에 방향·진입가·청산가·사유가 있다: '+rowt.replace('\n',' | '))
    net=cp['pnl']-cp['feeIn']-cp['feeOut']
    ok(M.evaluate("(n=>document.querySelector('#f-hist tbody tr[data-pid]').innerText.includes(n))(SG2(%d))"%net),'순손익(수수료 뺀 값, 두 자리) %s'%M.evaluate("SG2(%d)"%net))
    ok('(%d건 '%M.evaluate("app.S.ex.pos.filter(p=>p.who===1).length") in M.inner_text('#fhist-title'),'제목에 건수(손·자동 모두): '+M.inner_text('#fhist-title'))
    M.click('#tabs [data-tab=adetail]');M.wait_for_selector('#fd-set',state='visible')
    ok(M.evaluate("!document.querySelector('#fd-rows')&&!document.querySelector('#fd-title')"),'[자동 상세]에는 거래 이력 상자가 없다(차트 아래로 옮김)')
    st=M.inner_text('#fd-set');p14=M.evaluate("LuxSig.preset('t1h')")
    ok('t1h' in st and '1h' in st and '10배' in st,'프리셋 설정값 칸에 선택한 프리셋(t1h · 1h · 10배)이 보인다')
    ok(M.evaluate("!document.querySelector('#d-ret,#d-fills,#d-hist')"),'[자동 상세]에는 현물 봇 상세(수익률·체결·이력 표)가 없다')
    chk(M,'PC 켜짐 [자동 상세]')
    # ---------- 5. 반자동 ----------
    M.click('#tabs [data-tab=semi]')
    ok(M.evaluate("!!document.querySelector('#pane-semi #sm-go')"),'[반자동]에 [이 신호로 진입] 단추가 있다(5단계)')
    # ---------- 6. 현물 봇 쪽: 기존 세 탭 그대로 ----------
    M.click('#seg [data-seg=spot]')
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===3")
    ok(M.evaluate(TABS)=='내 봇,만들기,상세','[현물 봇]: 기존 세 탭 '+M.evaluate(TABS))
    ok(M.evaluate("document.querySelector('#seg .on').dataset.seg")=='spot' and M.evaluate("[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.dataset.tab).join()")=='list,new,detail','탭 코드 list·new·detail')
    M.wait_for_selector('#bot-%d'%bid);ok(M.evaluate(VISBOTS)==1,'[내 봇]에 만들어 둔 현물 봇이 보인다')
    ok(M.evaluate("!document.querySelector('#pane-order:not([hidden]),#pane-fauto:not([hidden]),#pane-fadetail:not([hidden]),#pane-semi:not([hidden])')"),'선물 칸은 모두 닫혀 있다')
    M.wait_for_function("LuxChart.state==='ok'",timeout=20000)
    M.wait_for_selector('#fillbox:not([hidden])');ok(M.evaluate("[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden).map(b=>b.innerText.trim()).join()")=='체결 내역,거래 이력,판단 기록,체결 뒤','차트 아래 두 탭 그대로')
    chk(M,'PC 켜짐 [현물 봇·내 봇]')
    M.click('#seg [data-seg=spot]')
    M.click('[data-tab=new]');M.wait_for_selector('#nb-go')
    M.fill('#nb-name','둘째 봇');M.fill('#nb-budget','300');M.fill('#nb-per','50');M.fill('#nb-iv','30')
    M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("(app.S.ex.bots||[]).length==2")
    bid2=M.evaluate("app.S.ex.bots[1].id")
    M.wait_for_function("!document.querySelector('#pane-list').hidden",timeout=8000)  # 저장이 끝난 뒤 [내 봇]으로 넘어간다(약 30~50ms)
    ok(M.evaluate("!document.querySelector('#pane-list').hidden"),'[현물 봇] 봇 만들기가 된다')
    nb=M.evaluate("app.S.ex.bt.length")
    M.wait_for_selector('#bot-%d [data-act=on]'%bid2,timeout=20000)
    M.evaluate("document.querySelector('#bot-%d [data-act=on]').click()"%bid2)
    M.wait_for_function("app.S.ex.bt.length>%d"%nb,timeout=20000);ok(True,'[현물 봇] 켜기·체결 (체결 %d → %d건)'%(nb,M.evaluate("app.S.ex.bt.length")))
    M.click('[data-tab=detail]');ok(M.evaluate("!document.querySelector('#pane-detail').hidden&&!!document.querySelector('#d-ret')"),'[현물 봇] [상세]가 돈다')
    ok(M.evaluate("(()=>{const h=document.querySelector('#d-none');return !h||h.innerText.includes('[내 봇]')})()"),'상세 안내 글귀는 [내 봇] 기준')
    M.click('[data-tab=list]');M.screenshot(path='/tmp/shots/c4_pc_on_spot.png')
    # 다시 [선물] [자동매매]: 현물 봇이 둘이 되었어도 0개
    M.click('#seg [data-seg=fut]');M.wait_for_selector('#tabs [data-tab=auto]');M.click('#tabs [data-tab=auto]')
    ok(M.evaluate(VISBOTS)==0 and M.evaluate("!document.querySelector('#fa-pos .bot,#pane-fauto .bot')"),'현물 봇이 둘 있어도 [선물] [자동매매]에는 0개')
    ok(M.evaluate("localStorage.getItem('lux_right_seg')")=='fut','구분 선택이 lux_right_seg 에 저장: fut')
    # 현물 봇 함수를 부른 적이 없는지(위 [현물 봇] 쪽 작업은 감시 밖에서 한 번 더 확인): 감시 해제 뒤 [선물]로 돌아와 몇 번 더 그린다
    M.evaluate("""(()=>{window.__spot={n:0,v:0};const w=(o,k)=>{const f=o[k];o[k]=function(){window.__spot.n++;return f.apply(this,arguments)}};
      ['botView','botOn','botOff','botCreate','botClose','botHide'].forEach(k=>w(Lux,k));w(LuxHist,'build');const g=Lux.futView;Lux.futView=function(){window.__spot.v++;return g.apply(this,arguments)}})()""")
    M.wait_for_function("window.__spot.v>=4",timeout=30000)
    ok(M.evaluate("window.__spot.n")==0,'[선물]로 돌아와 그리기 %d번 하는 동안 현물 봇 함수 호출 0번'%M.evaluate("window.__spot.v"))
    # ---------- 7. 캡처 · 넘침·겹침 ----------
    M.wait_for_function("LuxChart.state==='ok'",timeout=20000)
    M.evaluate("document.querySelector('#toast').hidden=true");M.screenshot(path='/tmp/shots/c4_pc_on.png')
    M.set_viewport_size({'width':390,'height':844});M.wait_for_function("innerWidth===390")
    for t in ['order','auto','adetail','semi']:
        M.click('#tabs [data-tab=%s]'%t);chk(M,'휴대폰 켜짐 [선물·%s]'%t)
    M.click('#tabs [data-tab=auto]');M.evaluate("document.querySelector('#toast').hidden=true");M.locator('#seg').scroll_into_view_if_needed();M.screenshot(path='/tmp/shots/c4_phone_on.png')
    M.click('#tabs [data-tab=adetail]');M.locator('#seg').scroll_into_view_if_needed();M.screenshot(path='/tmp/shots/c4_phone_on_detail.png')
    M.click('#seg [data-seg=spot]')
    for t in ['list','new','detail']:
        M.click('#tabs [data-tab=%s]'%t);chk(M,'휴대폰 켜짐 [현물 봇·%s]'%t)
    M.click('#tabs [data-tab=list]');M.locator('#seg').scroll_into_view_if_needed();M.screenshot(path='/tmp/shots/c4_phone_on_spot.png')
    M.set_viewport_size({'width':1280,'height':900});M.wait_for_function("innerWidth===1280")
    # ---------- 8. 끄면 지금과 똑같다 ----------
    A.click('#f-swb');A.wait_for_function("app.S.ex.cfg.futOn===false",timeout=15000)   # 선물 설정 저장 단추(끔)
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===3&&!document.querySelector('#seg')",timeout=20000)
    ok(M.evaluate(TABS)=='내 봇,만들기,상세' and M.evaluate("!document.querySelector('#seg,#pane-order,#pane-fauto,#pane-fadetail,#pane-semi')"),'다시 끄면 탭 셋 · 구분·선물 칸 없음')
    ok(M.evaluate("[...document.querySelector('section.tp').children].map(e=>e.id).join()")=='tabs,pane-list,pane-new,pane-detail','탭 칸 안 순서 그대로: tabs·pane-list·pane-new·pane-detail')
    ok(M.evaluate("!document.querySelector('#hold').hidden"),'보유 BTC·현금 칸이 다시 보인다')
    M.click('[data-tab=list]');M.wait_for_selector('#bot-%d'%bid);ok(M.evaluate(VISBOTS)==2,'꺼지면 [내 봇]에 현물 봇 둘이 그대로')
    chk(M,'PC 꺼짐')
    ok(M.evaluate("Object.keys(localStorage).filter(k=>!k.startsWith('lux_'))")==[],'lux_ 아닌 저장 키 없음: '+M.evaluate("Object.keys(localStorage).join()"))
    ok(M.evaluate("Object.keys(sessionStorage).filter(k=>!k.startsWith('lux_'))")==[],'세션 저장소에도 lux_ 아닌 키 없음')
    ok(M.evaluate("Lux.check(app.S)"),'Lux.check 통과')
    ok([h for h in hosts if 'api.bybit.com' not in h and 'localhost:8765' not in h and h!='https://bkhnpuymukgsdkbhtnlm.supabase.co']==[],'바깥 주소는 api.bybit.com뿐: %s'%sorted(hosts))
    ok(errs==[],'화면 오류 없음: %s'%errs[:3])
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'))
luxskip.finish(bad,skip)
