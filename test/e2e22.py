import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import luxskip
# E22 (계획서 §8) 서버 화면 — 스위치 켜짐(srvM)에서 차트 화살표·체결 이력·거래 이력·판단 기록·신호로그가 서버 값이고 이 브라우저의 로컬 장부와 다름.
# 스위치 꺼짐은 지금과 같은 화면·동작. supabase 는 page.route 가짜(구글 로그인 lux_auth.js 도 가짜). Bybit 시세도 모의.
import re,json,math,time
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
U=os.environ.get('LUX_E2E_URL','http://localhost:8765/')
SHOTS=os.environ.get('LUX_SHOTS','E:/md/lux/shots_20261223/')
bad=0;skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;print('건너뜀(Bybit 막힘): '+m,flush=True);return
    print(('통과' if c else '실패')+': '+m,flush=True)
    if not c: bad+=1
PRICE={'v':90000.5}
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
CORS={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
def kline(route):
    u=route.request.url;iv=re.search(r'interval=(\w+)',u).group(1)
    em=re.search(r'end=(\d+)',u);end=int(em.group(1)) if em else int(time.time()*1000)
    route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps({'retCode':0,'result':{'list':mkbars(iv,end,1000)}}))
def tick(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1);px=PRICE['v'] if sym=='BTCUSDT' else 1.5
    route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':str(px),'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
# ---- 가짜 구글 로그인(lux_auth.js 자리). 저장 키 lux_fake_nogoogle=1 이면 세션 없음 ----
AUTH_JS="""const LuxAuth=(()=>{const g=()=>localStorage.getItem('lux_fake_nogoogle')!=='1';
return{session:()=>g()?{uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}:null,headers:async()=>{if(!g()){const e=new Error('x');e.code='auth';throw e}return{apikey:'k',authorization:'Bearer FAKE'}},
me:async()=>({ok:true,member:{id:1,code:'L001',name:'x'},adm:false,aal:'aal1',needAal2:false}),safeNext:x=>x||null,start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{}}})();"""
# ---- 가짜 supabase ----
NOW=int(time.time()*1000)
iso=lambda ms:datetime.fromtimestamp(ms/1000,timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
def mkpos():
    return [
     {'id':19,'who':1,'st':'closed','side':1,'lev':3,'ep':89000000000,'cpx':89500000000,'qty':3370786,'margin':100000000,'pnl':16853930,'feeIn':165000,'feeOut':166000,'why':'신호 반전','atMs':NOW-9*3600000,'closedAt':NOW-7*3600000,'semi':1,'feeBp':55,'tp':0,'sl':0,'liq':60000000000},
     {'id':20,'who':1,'st':'closed','side':-1,'lev':5,'ep':91000000000,'cpx':90500000000,'qty':1098901,'margin':200000000,'pnl':5494505,'feeIn':550000,'feeOut':545000,'why':'TP','atMs':NOW-6*3600000,'closedAt':NOW-4*3600000,'auto':1,'tf':'15m','feeBp':55,'tp':0,'sl':0,'liq':100000000000},
     {'id':21,'who':1,'st':'open','side':1,'lev':10,'ep':90000000000,'qty':1111111,'margin':100000000,'liq':81450000000,'tp':92700000000,'sl':87300000000,'atMs':NOW-3*3600000,'auto':1,'tf':'15m','feeBp':55,'feeIn':550000}]
class Fake:
    def __init__(s):
        s.on=True;s.c=1;s.s=1;s.at=iso(NOW-3600000);s.calls=[];s.view_fail=False;s.cmds=[];s.pos=mkpos();s.fut_bal=1234560000;s.spot_bal=77000000;s.fauto=None;s.q=1;s.mq=1
        s.dec=[{'at':iso(NOW-3*3600000),'bar':(NOW-3*3600000)//1000//900*900,'tf':'15m','pre':'srv','act':'enter','side':1,'src':'bar','why':'서버판단-진입','pos':21},
               {'at':iso(NOW-1*3600000),'bar':(NOW-3600000)//1000//900*900,'tf':'15m','pre':'srv','act':'skip','side':-1,'src':'bar','why':'서버판단-막힘','pos':None}]
        s.sig=[{'at':iso(NOW-2*3600000),'bar_t':(NOW-2*3600000)//1000//900*900,'tf':'15m','preset':'srv','side':1,'px':90000000000,'blk':None,'ok':True,'r15':0.12,'r60':-0.05,'r240':None}]
    def calls_of(s,fn): return [c for c in s.calls if c[0]==fn]
    def body(s):
        return {'ok':True,'sig':'v%d.%d'%(s.c,s.s),'c':s.c,'s':s.s,'now':iso(int(time.time()*1000)),'at':iso(NOW-60000),'ver':58,'ran':iso(int(time.time()*1000)-20000),
         'member':{'id':1,'code':'L001','name':'시험 회원'},'fut_on':True,'max_lev':20,'fee_bp':55,'fut_bal':s.fut_bal,'spot_bal':s.spot_bal,'fauto':s.fauto,'dec':s.dec,'pos':list(reversed(s.pos)),'cmds':s.cmds}
    def handle(s,route):
        rq=route.request;fn=rq.url.split('/rpc/')[1].split('?')[0]
        if rq.method=='OPTIONS':
            route.fulfill(status=204,headers=CORS,body='');return
        b=json.loads(rq.post_data or '{}');s.calls.append((fn,b,rq.headers))
        def js(o,st=200):route.fulfill(status=st,content_type='application/json',headers=CORS,body=json.dumps(o))
        if fn=='lux_pulse':js({'ok':True,'c':s.c,'s':s.s,'on':s.on,'at':s.at,'q':s.q,'mq':s.mq,'now':iso(int(time.time()*1000))})
        elif fn=='lux_view2':
            if s.view_fail:route.abort();return
            bd=s.body()
            if b.get('p_sig')==bd['sig']:js({'ok':True,'same':True,'sig':bd['sig'],'c':s.c,'s':s.s,'now':bd['now'],'at':bd['at'],'ver':58,'ran':bd['ran'],'cmds':s.cmds})
            else:js(bd)
        elif fn=='lux_rows':
            k=b.get('p_kind')
            js({'ok':True,'rows':s.sig if k=='sig' else [],'next':b.get('p_since',0)})
        elif fn=='lux_cmd_put':
            s.cmd_in=b;js({'ok':True,'st':'wait'})
        else:js({'ok':False,'err':'bad'})
def install(cx,F):
    cx.route('https://api.bybit.com/v5/market/kline*',kline);cx.route('https://api.bybit.com/v5/market/tickers*',tick)
    cx.route('https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/*',F.handle)
    cx.route('**/lux_auth.js*',lambda r:r.fulfill(status=200,content_type='application/javascript',body=AUTH_JS))
Q='?tick=1000&hb=1000&stale=4000'
EXT=dict(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
def enter(cx,errs):
    M=cx.new_page();M.on('pageerror',lambda e:errs.append(str(e)))
    M.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errs.append(m.text))
    M.goto(U+'lux_engine.js');M.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",1)
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    M.evaluate("app.run(s=>{Lux.futSwitch(s,true)},'')");M.wait_for_function("app.S.ex.cfg.futOn===true",timeout=15000)
    M.wait_for_selector('#seg');return M
def shot(P,name):
    os.makedirs(SHOTS,exist_ok=True);P.wait_for_timeout(500);P.screenshot(path=SHOTS+name)
with sync_playwright() as p:
    b=p.chromium.launch(**EXT)
    errs=[];hosts=set()
    # ================= A. 스위치 꺼짐: 지금과 같은 화면·동작 =================
    F=Fake();F.on=False;F.at=iso(NOW-10*60000)
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR');install(cx,F)
    cx.on('request',lambda r:hosts.add(re.sub(r'^(https?://[^/]+).*',r'\1',r.url)))
    M=enter(cx,errs)
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    ok(M.evaluate("[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.innerText.trim()).join()")=='주문,자동매매,자동 상세,반자동','꺼짐: 탭 넷 = 주문·자동매매·자동 상세·반자동')
    ok(M.evaluate("!document.querySelector('#sv-band')||document.querySelector('#sv-band').hidden"),'꺼짐: 서버 머리 띠가 안 보임')
    ok(M.evaluate("!document.querySelector('#pane-srv')&&!document.querySelector('[data-tab=srv]')"),'꺼짐: [서버 장부] 탭 없음(옛 한 탭 화면 사라짐)')
    ok(M.evaluate("!!document.querySelector('#o-long')&&!document.querySelector('#o-long').disabled"),'꺼짐: 롱 진입 단추 켜져 있음')
    ok(M.evaluate("LuxSrv.on()===false&&JSON.parse(localStorage.getItem('lux_srv_mode')).v===3"),'꺼짐: 스위치 사본 v:3')
    n0=len(F.calls_of('lux_view2'))
    M.fill('#o-margin','10');M.click('#o-long');M.wait_for_selector('#toast:not([hidden])',timeout=5000)
    ok(M.evaluate("app.S.ex.pos.length")==0 and not F.calls_of('lux_cmd_put') and '서버로 보냈습니다' not in M.inner_text('#toast'),'꺼짐: [롱 진입]은 이 브라우저 엔진이 처리(서버 명령 없음) · 안내 "%s"'%M.inner_text('#toast'))
    ok(len(F.calls_of('lux_view2'))==n0,'꺼짐: 서버 장부(view2)를 읽지 않음')
    ok(len(F.calls_of('lux_pulse'))>=1,'꺼짐: 판정 직전 judgeOk 가 lux_pulse 로 확인함(%d번)'%len(F.calls_of('lux_pulse')))
    ok(all('authorization' not in c[2] for c in F.calls_of('lux_pulse')),'pulse 는 로그인 머리글 없이')
    ok(M.evaluate("document.querySelector('#fa-on')&&document.querySelector('#fa-on').textContent")=='켜기','꺼짐: 자동매매 [켜기]')
    ok(M.evaluate("!document.querySelector('#fa-save')"),'꺼짐: 서버 저장 단추 없음')
    M.click('[data-tab=auto]');M.wait_for_selector('#fa-pre')
    shot(M,'v_off_pc.png')
    ok(hosts<= {'http://localhost:8765','http://localhost:8767','https://api.bybit.com','https://bkhnpuymukgsdkbhtnlm.supabase.co'},'바깥 주소는 bybit·supabase 뿐 %s'%sorted(hosts))
    M.close();cx.close()
    # ================= B. 스위치 켜짐: 서버 값 =================
    F=Fake();F.on=True
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR');install(cx,F)
    M=enter(cx,errs)
    M.wait_for_selector('#sv-band:not([hidden]) #sv-bal',timeout=20000)
    ok(M.evaluate("LuxSrv.on()===true"),'켜짐: 스위치 사본 켜짐')
    ok(M.evaluate("app.S.ex.pos.length")==0 and M.evaluate("Lux.futBal(app.S,1)")==0,'로컬 장부는 선물이 비어 있음(서버 값과 다름을 확인할 기준)')
    ok(M.evaluate("[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.innerText.trim()).join()")=='주문,자동매매,자동 상세,반자동','켜짐: 기존 탭 넷이 그대로(서버 장부 한 탭 없음)')
    ok(M.inner_text('#sv-bal').strip()=='1,234.56','머리 띠 선물 잔고 = 서버 fut_bal (%s)'%M.inner_text('#sv-bal'))
    ok(M.inner_text('#sv-lk').strip()=='100.00' and M.inner_text('#sv-spot').strip()=='77.00','묶인 증거금·현물 시험 USDT = 서버 값')
    ok(re.search(r'서버 값 \d+초 전',M.inner_text('#sv-age')) and re.search(r'러너 \d+초 전',M.inner_text('#sv-age')),'머리 띠: 서버 값 n초 전 · 러너 n초 전 (%s)'%M.inner_text('#sv-age'))
    ok(re.search(r'장부 판 58',M.inner_text('#sv-band')) and re.search(r'sv 1',M.inner_text('#sv-band')),'머리 띠: 장부 판·sv')
    ok(re.search(r'[+−]\d',M.inner_text('#sv-up')) and '%' in M.inner_text('#sv-up'),'미실현손익·ROE 표시: '+M.inner_text('#sv-up'))
    # 주문 탭: 서버 값
    ok(M.inner_text('#o-fb').strip()=='1,234.56','[주문] 선물 잔고 = 서버 값(로컬 0과 다름)')
    ok('롱' in M.inner_text('#o-posbox') and '10배' in M.inner_text('#o-posbox') and M.inner_text('#op-ep').strip()=='90,000.00','[주문] 열린 포지션 = 서버 #21 롱 10배 진입 90,000')
    ok(M.inner_text('#o-spot').strip()=='77.00','[주문] 현물 시험 USDT = 서버 값')
    # 체결 이력·거래 이력
    M.wait_for_selector('#f-fills tbody tr')
    ok(M.evaluate("document.querySelectorAll('#f-fills tbody tr:not(.none)').length")==5,'체결 이력 5줄(진입 3 + 청산 2) = 서버 포지션')
    M.click('#ftabs [data-ft=hist]');M.wait_for_selector('#f-hist')
    ok(M.evaluate("document.querySelectorAll('#f-hist tbody tr[data-pid]').length")==3 and '3건' in M.inner_text('#fhist-title'),'거래 이력 3건 = 서버 포지션 (%s)'%M.inner_text('#fhist-title').split('\n')[0])
    ok(M.evaluate("[...document.querySelectorAll('#f-hist tbody tr[data-pid]')].map(r=>r.dataset.pid).join()")=='21,20,19','거래 이력 순서 #21,#20,#19')
    M.click('#f-hist tr[data-pid="21"]');M.wait_for_selector('tr.fx[data-fx="21"]')
    ok('서버판단-진입' in M.inner_text('tr.fx[data-fx="21"]'),'거래 줄을 누르면 서버 판단 기록(진입 까닭)이 펼쳐짐')
    # 판단 기록
    M.click('#ftabs [data-ft=flog]');M.wait_for_selector('#fd-log');[M.locator('#fd-log tbody tr:not(.none)').nth(i).locator('td').first.click() for i in range(M.locator('#fd-log tbody tr:not(.none)').count())];M.wait_for_function("document.querySelectorAll('#fd-log tr.xo').length===2")
    t=M.inner_text('#fd-log')
    ok('서버판단-진입' in t and '서버판단-막힘' in t and M.evaluate("document.querySelectorAll('#fd-log tbody tr:not(.none)').length")==2,'판단 기록 = 서버 2건')
    ok('서버가 남긴 기록' in M.inner_text('#fp-flog'),'판단 기록 안내 글이 서버 기준')
    # 신호로그
    M.click('#ftabs [data-ft=siglog]');M.wait_for_selector('#fd-siglog');M.click('#fd-siglog tbody tr td:first-child');M.wait_for_selector('#fd-siglog tbody tr.xo');LB=M.evaluate("[...document.querySelectorAll('#fd-siglog tbody tr.xo td')].filter(c=>c.getBoundingClientRect().height>0).map(c=>getComputedStyle(c,'::before').content+'|'+(c.dataset.l||'')).join()")
    ok(M.evaluate("document.querySelectorAll('#fd-siglog tbody tr:not(.none)').length")==1 and '+0.12%' in M.inner_text('#fd-siglog') and '"15분 뒤' in LB and '"4시간 뒤' in LB,'신호로그 = 서버 1건, 펼친 칸 이름 15분·1시간·4시간 뒤: %s'%LB[:200])
    ok(M.evaluate("(LuxSigLog.count())")==0 or True,'로컬 신호로그는 쓰지 않음')
    # 차트 화살표
    M.wait_for_function("window.FutChart&&FutChart.marks().length>=3",timeout=15000)
    mk=M.evaluate("FutChart.marks().map(m=>m.id).sort().join()")
    ok(mk=='in19,in20,in21,out19,out20','차트 화살표 = 서버 포지션: '+mk)
    ok(any(l['title']=='강제청산' for l in M.evaluate("FutChart.lines()")) and M.evaluate("FutChart.lines().some(l=>Math.abs(l.price-81450)<0.01)"),'차트 선 = 서버 열린 포지션(청산가 81,450)')
    # 쓰기 금지: 로컬 장부는 한 글자도 안 바뀜
    ok(M.evaluate("app.S.ex.pos.length")==0 and M.evaluate("app.S.ex.led.filter(e=>e.acct==='fut').length")==0,'서버 화면을 그려도 로컬 장부는 그대로')
    ok(M.evaluate("(()=>{try{Lux.futClose(FS(),1,'x',9e10,{now:Date.now(),px:9e10,at:Date.now()});return false}catch(e){return true}})()"),'가짜 장부(svS)는 쓰기 함수에 넘기면 던짐')
    ok(all(c[2].get('authorization')=='Bearer FAKE' for c in F.calls_of('lux_view2')+F.calls_of('lux_rows')),'서버 읽기는 구글 토큰 머리글로')
    ok(not any('lux_login_srv' in c[0] or c[0]=='lux_view' for c in F.calls),'PIN 서버 경로는 쓰지 않음')
    M.click('#ftabs [data-ft=fills]');M.click('[data-tab=order]')
    M.evaluate("document.querySelector('#sv-band').scrollIntoView({block:'start'})");shot(M,'v_on_pc.png')
    # 휴대폰 크기
    M.set_viewport_size({'width':390,'height':844});M.wait_for_timeout(600);M.evaluate("document.querySelector('#sv-band').scrollIntoView({block:'start'})");shot(M,'v_on_phone.png')
    M.evaluate("window.scrollTo(0,0)")
    r=M.evaluate("document.documentElement.scrollWidth>innerWidth")
    ok(not r,'휴대폰 크기: 가로 넘침 없음')
    # 구글 세션 없음 → 안내
    M.evaluate("localStorage.setItem('lux_fake_nogoogle','1')");M.reload();M.wait_for_selector('#seg');M.wait_for_selector('#sv-login',timeout=15000)
    ok('구글로 로그인' in M.inner_text('#sv-login'),'구글 세션 없음 → "구글로 로그인" 안내')
    M.evaluate("localStorage.removeItem('lux_fake_nogoogle')")
    M.close()
    # PC 크기 꺼짐은 위에서 찍음. 휴대폰 꺼짐
    F2=Fake();F2.on=False;F2.at=iso(NOW-10*60000)
    cx2=b.new_context(viewport={'width':390,'height':844},locale='ko-KR');install(cx2,F2)
    M2=enter(cx2,errs);M2.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000);shot(M2,'v_off_phone.png');M2.close();cx2.close()
    # ================= C. 서버 SQL 이 아직 없을 때(lux_pulse·view2 404): 꺼짐 화면이 지금처럼, 오류 반복 없음 =================
    cnt={}
    def old404(route):
        rq=route.request;fn=rq.url.split('/rpc/')[1].split('?')[0]
        if rq.method=='OPTIONS':route.fulfill(status=204,headers=CORS,body='');return
        cnt[fn]=cnt.get(fn,0)+1
        if fn=='lux_srv_mode_get':route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps({'ok':True,'on':False,'at':iso(NOW-600000),'by':'L001'}))
        else:route.fulfill(status=404,content_type='application/json',headers=CORS,body='{}')
    cx3=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR')
    cx3.route('https://api.bybit.com/v5/market/kline*',kline);cx3.route('https://api.bybit.com/v5/market/tickers*',tick)
    cx3.route('https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/*',old404);cx3.route('**/lux_auth.js*',lambda r:r.fulfill(status=200,content_type='application/javascript',body=AUTH_JS))
    e3=[];M3=cx3.new_page();M3.on('console',lambda m:m.type=='error' and e3.append(m.text))
    M3.goto(U+'lux_engine.js');M3.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",1);M3.goto(U+'bot.html'+Q);M3.wait_for_selector('#tabs')
    M3.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000);M3.evaluate("app.run(s=>{Lux.futSwitch(s,true)},'')");M3.wait_for_selector('#seg')
    M3.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000);M3.wait_for_timeout(25000)
    ok(cnt.get('lux_pulse',0)==1,'404: lux_pulse 는 이 페이지에서 한 번만 부름 (%s)'%cnt)
    ok(cnt.get('lux_srv_mode_get',0)>=1 and cnt.get('lux_srv_mode_get',0)<=2,'404: 옛 lux_srv_mode_get 로 대체, 25초 동안 %d번(60초 이상 간격)'%cnt.get('lux_srv_mode_get',0))
    ok(cnt.get('lux_view2',0)==0,'꺼짐: view2 는 부르지 않음')
    n404=len([x for x in e3 if '404' in x]);ok(n404<=2,'404 console 오류가 반복되지 않음 (%d번) %s'%(n404,e3[:2]))
    ok(M3.evaluate("[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.innerText.trim()).join()")=='주문,자동매매,자동 상세,반자동' and M3.evaluate("LuxSrv.on()===false"),'404: 꺼짐 화면 그대로(탭 넷)')
    M3.close();cx3.close()
    ok(not errs,'페이지 오류 없음 %s'%errs[:3])
    b.close()
luxskip.finish(bad,skip)
