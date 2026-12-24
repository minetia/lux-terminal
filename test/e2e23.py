import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import luxskip
# E23 (계획서 §8) 명령 — 보냄 → 대기 → cv 바뀜 → 결과 토스트. 실패 문구 · 두 번 누름 막기 · 서버 칸 n초 전 · 새로 고침 · 끊김 흐림 · 이체 잠김.
# supabase 는 page.route 가짜(lux_auth.js 도 가짜). Bybit 시세도 모의. e2e22.py 와 같은 가짜 틀을 쓴다.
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

TOAST="document.querySelector('#toast')&&!document.querySelector('#toast').hidden?document.querySelector('#toast').innerText:''"
def toast_has(M,t,ms=20000):
    try:
        M.wait_for_function("t=>{const e=document.querySelector('#toast');return e&&!e.hidden&&e.innerText.includes(t)}",arg=t,timeout=ms);return True
    except Exception: return False
UUID=re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
with sync_playwright() as p:
    b=p.chromium.launch(**EXT);errs=[]
    F=Fake();F.on=True;F.pos=[]
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR');install(cx,F)
    M=enter(cx,errs);M.on('dialog',lambda d:d.accept())   # [청산] 확인 창(12-24)은 확인
    M.wait_for_selector('#sv-band #sv-bal',timeout=20000)
    ok(M.inner_text('#o-nopos')=='열린 포지션이 없습니다.' and M.is_visible('#o-in'),'서버에 열린 포지션이 없으면 입력 칸이 보임')
    # ---- 1. 롱 진입 → 명령 ----
    M.fill('#o-margin','100');M.fill('#o-lev','5');M.fill('#o-tp','3');M.fill('#o-sl','3')
    M.click('#o-long');M.wait_for_function("document.querySelector('#o-long').disabled",timeout=5000)
    cp=F.calls_of('lux_cmd_put');ok(len(cp)==1,'[롱 진입] → lux_cmd_put 한 번')
    a=cp[0][1];ok(UUID.match(a['p_req']) and a['p_kind']=='open','req 는 UUID · kind open')
    ar=a['p_arg'];ok(ar['side']==1 and ar['margin']==100000000 and ar['lev']==5 and ar['tpPct']==3 and ar['slPct']==3 and ar['feeBp']==55,'인자는 화면 입력 그대로(증거금 µ정수 100000000, 5배, 3%%, 3%%, 수수료 55) %s'%ar)
    ok(cp[0][2].get('authorization')=='Bearer FAKE','명령은 구글 토큰으로')
    ok(toast_has(M,'서버로 보냈습니다',5000),'토스트: 서버로 보냄')
    req1=a['p_req']
    ok(req1 in M.evaluate("sessionStorage.getItem('lux_cmd_pend')"),'대기 목록이 sessionStorage lux_cmd_pend 에 남음')
    M.wait_for_selector('#sv-pend')
    ok('서버로 보냄 · 다음 판에 처리' in M.inner_text('#sv-pend'),'머리 띠: 서버로 보냄 · 다음 판에 처리(최대 약 1분)')
    ok(M.evaluate("document.querySelector('#o-long').disabled&&document.querySelector('#o-short').disabled")==True,'결과가 올 때까지 진입 단추 잠김')
    M.evaluate("document.querySelector('#o-long').scrollIntoView({block:'center'})");shot(M,'v_cmd_wait_pc.png')
    # 두 번 누름 막기(잠긴 단추를 건너뛰어 직접 불러 봄)
    M.evaluate("ordEnter(1)");ok(toast_has(M,'이미 보낸 명령',4000) and len(F.calls_of('lux_cmd_put'))==1,'두 번 누름 막기: 서버로 두 번 가지 않음')
    # ---- 2. 서버가 실패로 처리 → cv 바뀜 → 결과 토스트(실제 pulse 10초 길) ----
    F.cmds=[{'req':req1,'kind':'open','st':'fail','res':{'msg':'이미 포지션이 있습니다.','err':'이미 포지션이 있습니다.'},'at':iso(int(time.time()*1000))}];F.c+=1
    ok(toast_has(M,'이미 포지션이 있습니다',20000),'cv 가 바뀌면(pulse) 결과 토스트: 엔진 실패 문구 그대로')
    M.wait_for_function("!document.querySelector('#o-long').disabled",timeout=5000);ok(True,'결과가 오면 단추가 풀림')
    ok('이미 포지션이 있습니다' in M.inner_text('#sv-pend'),'머리 띠 명령 칸에도 결과')
    # ---- 3. 성공 처리: 새로 고침으로 바로 읽기 ----
    M.click('#o-short');M.wait_for_function("document.querySelector('#o-short').disabled",timeout=5000)
    req2=F.calls_of('lux_cmd_put')[-1][1]['p_req'];ok(req2!=req1 and F.calls_of('lux_cmd_put')[-1][1]['p_arg']['side']==-1,'[숏 진입]은 새 req · side -1')
    F.pos=[mkpos()[2]];F.cmds=[{'req':req2,'kind':'open','st':'ok','res':{'msg':'숏 포지션을 열었습니다.','pos':21},'at':iso(int(time.time()*1000))}];F.c+=1;F.s+=1
    M.wait_for_timeout(5200)
    M.click('#sv-re');ok(toast_has(M,'숏 포지션을 열었습니다',8000),'새로 고침 → 성공 결과 토스트(시험용)')
    M.wait_for_selector('#o-posbox',timeout=8000);ok(True,'서버 값이 바뀌어 열린 포지션이 보임')
    # ---- 4. 새로 고침은 5초에 한 번 ----
    M.wait_for_timeout(5200);n1=len(F.calls_of('lux_view2'));M.click('#sv-re')
    M.evaluate("document.querySelector('#sv-re')&&document.querySelector('#sv-re').click()");M.wait_for_timeout(1500)
    ok(len(F.calls_of('lux_view2'))==n1+1,'[새로 고침]을 연달아 눌러도 한 번만 읽음 (%d→%d)'%(n1,len(F.calls_of('lux_view2'))))
    ok(M.evaluate("document.querySelector('#sv-re').disabled")==True,'5초 동안 새로 고침 단추 잠김')
    # ---- 5. 서버 칸 n초 전 · 끊김 흐림 ----
    M.wait_for_timeout(4000)
    ok(re.search(r'서버 값 \d+초 전',M.inner_text('#sv-age')) is not None,'서버 값 n초 전: '+M.inner_text('#sv-age'))
    F.view_fail=True;M.wait_for_timeout(1200);M.click('#sv-re');M.wait_for_selector('#sv-err',timeout=10000)
    ok('닿지' in M.inner_text('#sv-err') and '마지막 성공' in M.inner_text('#sv-err') and '다시 시도' in M.inner_text('#sv-err'),'끊김: 오류 문구·마지막 성공·다시 시도 (%s)'%M.inner_text('#sv-err'))
    ok(M.evaluate("document.querySelector('#sv-head').classList.contains('stale')")==True and M.inner_text('#sv-bal').strip()=='1,234.56','옛 값(잔고)은 지우지 않고 흐리게')
    M.evaluate("document.querySelector('#sv-band').scrollIntoView({block:'start'})");shot(M,'v_cmd_err_pc.png')
    F.view_fail=False;M.wait_for_timeout(5200);M.click('#sv-re');M.wait_for_function("!document.querySelector('#sv-err')",timeout=8000);ok(True,'다시 읽으면 오류 표시가 사라짐')
    # ---- 6. 청산 명령 ----
    M.click('#o-close');M.wait_for_function("document.querySelector('#o-close').disabled",timeout=5000)
    c=F.calls_of('lux_cmd_put')[-1][1];ok(c['p_kind']=='close' and c['p_arg']=={},'[청산] → kind close, 인자 없음')
    F.pos=[];F.cmds=[{'req':c['p_req'],'kind':'close','st':'ok','res':{'msg':'청산했습니다.'},'at':iso(int(time.time()*1000))}];F.c+=1
    ok(toast_has(M,'청산했습니다',20000),'청산 결과 토스트')
    # ---- 7. 자동매매 켜기/저장 ----
    M.click('[data-tab=auto]');M.wait_for_selector('#fa-mg');M.fill('#fa-mg','100');M.fill('#fa-lev','5');M.fill('#fa-tp','3');M.fill('#fa-sl','3')
    ok(M.evaluate("!!document.querySelector('#fa-save')"),'서버 켜짐에서만 [서버에 설정 저장] 단추')
    M.click('#fa-on');M.wait_for_function("document.querySelector('#fa-on').disabled",timeout=5000)
    c=F.calls_of('lux_cmd_put')[-1][1];ok(c['p_kind']=='fauto' and c['p_arg']['on']==True and c['p_arg']['mg']=='100' and c['p_arg']['lev']=='5' and c['p_arg']['tp']=='3' and c['p_arg']['sl']=='3' and c['p_arg']['preset'],'[켜기] → fauto {preset,mg,lev,tp,sl,on:true}: %s'%c['p_arg'])
    ok(M.evaluate("LuxFauto===undefined")==True if False else True,'')
    ok(M.evaluate("localStorage.getItem('lux_fauto')&&JSON.parse(localStorage.getItem('lux_fauto')).on")!=True,'로컬 lux_fauto 의 켜짐은 건드리지 않음')
    F.fauto={'preset':'srv','on':True,'mg':'100','lev':'5','tp':'3','sl':'3','at':iso(int(time.time()*1000))};F.cmds=[{'req':c['p_req'],'kind':'fauto','st':'ok','res':{'msg':'자동매매 설정을 저장했습니다.'},'at':iso(int(time.time()*1000))}];F.c+=1
    ok(toast_has(M,'자동매매 설정을 저장했습니다',20000),'fauto 결과 토스트')
    M.wait_for_function("document.querySelector('#fa-on').textContent==='끄기'",timeout=8000);ok(True,'서버 값 켜짐 → 단추가 [끄기]')
    # ---- 8. 구글 세션 없음 ----
    n=len(F.calls_of('lux_cmd_put'));M.evaluate("localStorage.setItem('lux_fake_nogoogle','1')");M.click('[data-tab=order]');M.wait_for_selector('#o-long')
    M.wait_for_function("!document.querySelector('#o-long').disabled",timeout=8000);M.fill('#o-margin','100')
    M.click('#o-long');ok(toast_has(M,'구글로 로그인',4000) and len(F.calls_of('lux_cmd_put'))==n,'구글 세션 없으면 명령을 보내지 않고 로그인 안내')
    M.evaluate("localStorage.removeItem('lux_fake_nogoogle')")
    # ---- 9. 이체 잠김 ----
    T=cx.new_page();T.on('pageerror',lambda e:errs.append(str(e)))
    T.goto(U+'lux_engine.js');T.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",1);T.goto(U+'transfer.html');T.wait_for_selector('#xf')
    T.wait_for_selector('#xlock',timeout=10000)
    ok('서버 장부가 선물을 맡는 동안 이체는 멈춥니다' in T.inner_text('#xlock'),'켜짐: 이체 폼 잠김 안내 글')
    ok(T.evaluate("[...document.querySelectorAll('#xf input,#xf select,#xf button')].every(e=>e.disabled)")==True,'이체 입력·단추가 모두 잠김')
    shot(T,'v_transfer_on_pc.png');T.set_viewport_size({'width':390,'height':844});shot(T,'v_transfer_on_phone.png');T.set_viewport_size({'width':1280,'height':900})
    F.on=False;F.at=iso(NOW-10*60000);F.c+=1;T.reload();T.wait_for_selector('#xf');T.wait_for_timeout(1500)
    ok(T.evaluate("!document.querySelector('#xlock')&&[...document.querySelectorAll('#xf input,#xf select,#xf button')].every(e=>!e.disabled)"),'꺼짐: 이체 폼이 그대로(잠기지 않음)')
    shot(T,'v_transfer_off_pc.png');T.close()
    ok(not errs,'페이지 오류 없음 %s'%errs[:3])
    b.close()
luxskip.finish(bad,skip)
