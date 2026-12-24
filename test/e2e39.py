import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import luxskip
# E39 (12-24) 선물 직접 [청산] 단추(자동매매·주문 탭) · [끄기] 안내와 [끄기만]/[끄고 청산] · 서버 장부 읽기 실패 뒤 다시 시도·화면 다시 켤 때 바로 읽기.
# 가짜 서버(e2e23 과 같은 틀)만 쓴다. 진짜 포지션·진짜 서버는 건드리지 않는다.
import re,json,math,time
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
U=os.environ.get('LUX_E2E_URL','http://localhost:8765/')
SHOTS=os.environ.get('LUX_SHOTS','E:/md/lux/shots_20261224/')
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

def dlg_hook(M):
    M.DL=[];M.ACC=[True]
    def h(d):
        M.DL.append(d.message)
        (d.accept() if M.ACC[0] else d.dismiss())
    M.on('dialog',h)
def cmds(F,kind=None): return [c[1] for c in F.calls_of('lux_cmd_put') if kind is None or c[1]['p_kind']==kind]
with sync_playwright() as p:
    b=p.chromium.launch(**EXT);errs=[]
    # ================= A. 휴대폰 폭, 서버 장부, 열린 롱 + 자동매매 켜짐 =================
    F=Fake();F.pos=[mkpos()[2]];F.fauto={'preset':'srv','on':True,'mg':'100','lev':'10','tp':'3','sl':'3','at':iso(NOW-60000)}
    cx=b.new_context(viewport={'width':390,'height':844},locale='ko-KR');install(cx,F)
    M=enter(cx,errs);dlg_hook(M)
    M.wait_for_selector('#sv-band #sv-bal',timeout=20000)
    M.click('[data-tab=auto]');M.wait_for_selector('#fa-pos')
    M.wait_for_function("document.getElementById('fa-on').textContent==='끄기'",timeout=10000)
    ok(M.is_visible('#fa-close'),'A1 [자동매매] 지금 포지션 칸에 [청산] 단추가 보임(휴대폰 폭)')
    ok(M.evaluate("document.getElementById('fa-close').classList.contains('r')"),'A1 [청산]은 빨간 단추(class r)')
    r=M.evaluate("(()=>{const e=document.getElementById('fa-close').getBoundingClientRect();return [e.left,e.right,innerWidth]})()")
    ok(r[0]>=0 and r[1]<=r[2]+1,'A1 [청산] 단추가 화면 폭 안 %s'%r)
    ok(M.is_visible('#fa-offnote') and '새 진입만 멈춰요' in M.inner_text('#fa-offnote') and '열린 포지션은 남' in M.inner_text('#fa-offnote'),'A2 [끄기] 옆 안내: 새 진입만 멈춤·열린 포지션은 남음 (%s)'%(M.inner_text('#fa-offnote') if M.query_selector('#fa-offnote') else ''))
    M.evaluate("document.getElementById('fa-pos').scrollIntoView({block:'center'})");shot(M,'fut_close_auto_phone.png')
    # 취소 → 보내지 않음
    M.ACC[0]=False;M.click('#fa-close');M.wait_for_timeout(600)
    ok(len(M.DL)==1 and len(cmds(F))==0,'A3 확인 창에서 취소하면 명령을 보내지 않음')
    t=M.DL[0] if M.DL else ''
    ok('롱' in t and '진입가' in t and '지금 가격' in t and '예상 손익' in t,'A3 확인 창에 방향·진입가·지금 가격·예상 손익: %s'%t.replace('\n',' / '))
    ok('다음 신호' in t,'A3 자동매매가 켜져 있으면 "다음 신호에 다시 들어갈 수 있어요" 안내')
    # 확인 → close 한 번
    M.ACC[0]=True;M.DL.clear();M.click('#fa-close')
    M.wait_for_function("document.getElementById('fa-close')&&document.getElementById('fa-close').disabled",timeout=5000)
    ok(len(cmds(F,'close'))==1 and cmds(F,'close')[0]['p_arg']=={},'A4 확인하면 close 명령을 한 번만 보냄')
    M.evaluate("document.getElementById('fa-close').disabled=false;document.getElementById('fa-close').click()");M.wait_for_timeout(800)
    ok(len(cmds(F,'close'))==1,'A4 결과가 오기 전에 다시 눌러도 두 번 보내지 않음')
    req=cmds(F,'close')[0]['p_req']
    F.pos=[];F.cmds=[{'req':req,'kind':'close','st':'fail','res':{'msg':'열린 포지션이 없습니다.'},'at':iso(int(time.time()*1000))}];F.c+=1
    ok(toast_has(M,'열린 포지션이 없습니다',20000),'A5 실패하면 그 까닭을 화면에 보임')
    M.wait_for_function("!document.getElementById('fa-close')",timeout=15000);ok(M.is_visible('#fa-nopos'),'A6 포지션이 없으면 [청산] 단추가 없음')
    cx.close()
    # ================= B. [끄기] 누를 때 포지션이 있으면 [끄기만]/[끄고 청산] =================
    for pick in ('only','close'):
        F=Fake();F.pos=[mkpos()[2]];F.fauto={'preset':'srv','on':True,'mg':'100','lev':'10','tp':'3','sl':'3','at':iso(NOW-60000)}
        cx=b.new_context(viewport={'width':390,'height':844},locale='ko-KR');install(cx,F)
        M=enter(cx,errs);dlg_hook(M);M.wait_for_selector('#sv-band #sv-bal',timeout=20000)
        M.click('[data-tab=auto]');M.wait_for_function("document.getElementById('fa-on').textContent==='끄기'",timeout=10000)
        M.click('#fa-on');M.wait_for_timeout(400)
        ok(M.is_visible('#fa-offask') and M.is_visible('#fa-off1') and M.is_visible('#fa-off2') and len(cmds(F))==0,'B%s 포지션이 있으면 [끄기]가 바로 끄지 않고 [끄기만]·[끄고 청산]을 보임'%pick)
        if pick=='only':
            shot(M,'fut_off_ask_phone.png')
            M.click('#fa-off1');M.wait_for_timeout(1200)
            fa_=cmds(F,'fauto');ok(len(fa_)==1 and fa_[0]['p_arg']['on'] is False and len(cmds(F,'close'))==0,'B1 [끄기만] → 자동매매 끄기(fauto on:false)만, 청산 없음')
        else:
            M.click('#fa-off2');M.wait_for_timeout(600)
            t=M.DL[-1] if M.DL else ''
            ok('예상 손익' in t,'B2 [끄고 청산]도 청산 확인 창을 한 번 보임')
            M.wait_for_timeout(1500)
            ok(len(cmds(F,'fauto'))==1 and cmds(F,'fauto')[0]['p_arg']['on'] is False and len(cmds(F,'close'))==1,'B2 [끄고 청산] → 끄기 명령 1 + close 명령 1 (fauto %d / close %d)'%(len(cmds(F,'fauto')),len(cmds(F,'close'))))
        cx.close()
    # 포지션이 없으면 [끄기]는 바로 끔
    F=Fake();F.pos=[];F.fauto={'preset':'srv','on':True,'mg':'100','lev':'10','tp':'3','sl':'3','at':iso(NOW-60000)}
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR');install(cx,F)
    M=enter(cx,errs);dlg_hook(M);M.wait_for_selector('#sv-band #sv-bal',timeout=20000)
    M.click('[data-tab=auto]');M.wait_for_function("document.getElementById('fa-on').textContent==='끄기'",timeout=10000)
    M.click('#fa-on');M.wait_for_timeout(1200)
    ok(len(cmds(F,'fauto'))==1 and cmds(F,'fauto')[0]['p_arg']['on'] is False and not M.is_visible('#fa-offask'),'B3 포지션이 없으면 [끄기]는 묻지 않고 바로 끔')
    cx.close()
    # ================= C. [주문] 탭 [청산]도 확인 뒤 한 번 =================
    F=Fake();F.pos=[mkpos()[2]];F.fauto=None
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR');install(cx,F)
    M=enter(cx,errs);dlg_hook(M);M.wait_for_selector('#sv-band #sv-bal',timeout=20000)
    M.click('[data-tab=order]');M.wait_for_selector('#o-close',timeout=10000)
    M.ACC[0]=False;M.click('#o-close');M.wait_for_timeout(500)
    ok(len(M.DL)==1 and len(cmds(F))==0 and '예상 손익' in M.DL[0],'C1 [주문] 탭 [청산]도 확인 창, 취소하면 안 보냄')
    ok('다음 신호' not in M.DL[0],'C1 자동매매가 꺼져 있으면 "다음 신호" 안내는 없음')
    M.ACC[0]=True;M.click('#o-close');M.wait_for_timeout(1200)
    ok(len(cmds(F,'close'))==1,'C2 확인하면 close 한 번')
    M.evaluate("document.getElementById('o-close').scrollIntoView({block:'center'})");shot(M,'fut_close_order_pc.png')
    cx.close()
    # ================= D. 서버 장부 읽기 실패 뒤 다시 시도 (pulse 값은 그대로) =================
    F=Fake();F.pos=[mkpos()[2]]
    cx=b.new_context(viewport={'width':390,'height':844},locale='ko-KR');install(cx,F)
    M=enter(cx,errs);M.wait_for_selector('#sv-band #sv-bal',timeout=20000)
    # pulse 고리가 첫 값을 이미 기억한 뒤(10초 주기 한 바퀴)에 실패시켜야 휴대폰과 같은 상황
    M.wait_for_timeout(11500)
    F.view_fail=True;M.click('#sv-re');M.wait_for_selector('#sv-err',timeout=12000)
    ok('마지막 성공' in M.inner_text('#sv-err'),'D1 읽기 실패 → 오류 띠(마지막 성공 n초 전)')
    F.view_fail=False;n0=len(F.calls_of('lux_view2'))
    try:
        M.wait_for_function("!document.getElementById('sv-err')",timeout=25000);gone=True
    except Exception: gone=False
    ok(gone and len(F.calls_of('lux_view2'))>n0,'D2 서버 값(pulse)이 그대로여도 스스로 다시 읽어 오류 띠가 사라짐 (view2 %d→%d)'%(n0,len(F.calls_of('lux_view2'))))
    # 화면을 껐다 켜면 바로 다시 읽음
    M.wait_for_timeout(1500);n1=len(F.calls_of('lux_view2'))
    M.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
    M.wait_for_timeout(2500)
    M.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'))")
    M.wait_for_timeout(1500)
    ok(len(F.calls_of('lux_view2'))>n1,'D3 화면을 다시 켜면 서버 장부를 바로 다시 읽음 (view2 %d→%d)'%(n1,len(F.calls_of('lux_view2'))))
    cx.close()
    ok(not errs,'페이지 오류 없음 %s'%errs[:3])
    b.close()
luxskip.finish(bad,skip)
