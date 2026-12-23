# test/e2e25.py — 서버가 현물 봇을 맡는다고 알리면(lux_pulse 의 sp:true) 브라우저 현물 봇이 멈추고 문구가 바뀐다.
# 실행: python test/e2e25.py   (시험 서버 http://localhost:8765/ 를 먼저 띄운다. 5005·8005·9005 금지)
# 진짜 lux_srv.js·lux_bot_run.js 를 쓴다. supabase(lux_pulse)·bybit 시세는 route 로 흉내 낸다. 서버에는 아무것도 보내지 않는다.
import sys,os,json,re
from playwright.sync_api import sync_playwright

U=os.environ.get('LUX_U','http://localhost:8765/')
SHOTS=os.environ.get('LUX_SHOTS','E:/md/lux/shots_20261223')
bad=0;n=0
def ck(c,msg):
    global bad,n
    n+=1
    if not c:bad+=1;print('  [실패]',msg)
    else:print('  [통과]',msg)

RUN_TAB='이 화면(또는 메인)이 열려 있는 탭에서만 돌고, 탭을 닫으면 멈춥니다.'
RUN_SRV='현물 봇은 서버에서 돕니다. 탭을 닫아도 계속 돕니다.'
SEED="""()=>{const S=Lux.seed();Lux.setCfg(S,{dayMaxLux:0});Lux.botSwitch(S,true);
 Lux.credit(S,1,2e6,'시험');const t=Date.now(),q=Lux.quote(S,1,'LUX','tUSDT',2e6,{btc:null,now:t});Lux.convert(S,1,q,t+1);
 const b=Lux.botCreate(S,1,{type:'dca',name:'적립',budget:1000e6,intervalMin:15,perUsdt:100e6,tpBp:0,firstNow:true},t);Lux.botOn(S,1,b,t);
 S.saved=Date.now();localStorage.setItem('lux_terminal_v1',JSON.stringify(S));
 sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}));return Lux.check(S)}"""

def case(pw,label,pulse,shot=None,mobile=False):
    br=pw.chromium.launch()
    cx=br.new_context(**(pw.devices['iPhone 13'] if mobile else {'viewport':{'width':1280,'height':900}}))
    hosts=[];npulse=[0]
    def h(route):
        u=route.request.url;m=re.match(r'https?://([^/]+)',u);host=m.group(1) if m else ''
        if host.startswith('localhost:'):return route.continue_()
        hosts.append(host)
        if host=='api.bybit.com':
            if 'tickers' in u:
                return route.fulfill(status=200,content_type='application/json',body=json.dumps({'retCode':0,'result':{'list':[{'symbol':'BTCUSDT','lastPrice':'90000.00','price24hPcnt':'0.01','highPrice24h':'91000','lowPrice24h':'89000','volume24h':'1','turnover24h':'1'}]}}))
            return route.fulfill(status=200,content_type='application/json',body=json.dumps({'retCode':0,'result':{'list':[]}}))
        if host.endswith('.supabase.co'):
            if u.endswith('/rpc/lux_pulse'):
                npulse[0]+=1
                return route.fulfill(status=200,content_type='application/json',body=json.dumps(pulse))
            return route.fulfill(status=404,content_type='application/json',body='{"message":"fake"}')
        return route.abort()
    cx.route('**/*',h)
    P=cx.new_page();errs=[];P.on('pageerror',lambda e:errs.append(str(e)))
    P.goto(U+'login.html');P.wait_for_function('typeof Lux!=="undefined"')
    ck(P.evaluate(SEED),f'{label}: 시험 장부 만듦(검사 통과)')
    P.goto(U+'bot.html?tick=1000&hb=1000&stale=3000');P.wait_for_timeout(7000)
    nbt=P.evaluate("()=>{const S=JSON.parse(localStorage.getItem('lux_terminal_v1'));return (S.ex.bt||[]).length}")
    txt=P.inner_text('#runwhere')
    sp=P.evaluate("()=>LuxSrv.spotOn()")
    rs=P.inner_text('#runst')
    ck((rs=='서버에서 실행 중')==(sp is True),f'{label}: 상태 줄 "{rs}"')
    if shot:
        os.makedirs(SHOTS,exist_ok=True);P.screenshot(path=os.path.join(SHOTS,shot))
    ck(not errs,f'{label}: 페이지 오류 없음 {errs[:2]}')
    ck(npulse[0]>=1,f'{label}: lux_pulse 를 읽음({npulse[0]}번)')
    ck(all(x in ('api.bybit.com','bkhnpuymukgsdkbhtnlm.supabase.co') for x in hosts),f'{label}: 나간 주소 {sorted(set(hosts))}')
    br.close()
    return nbt,txt,sp

def run():
    with sync_playwright() as pw:
        now='2026-12-23T03:00:00Z'
        # A. 스위치 켜짐 + 서버가 현물을 맡음 → 브라우저 현물 틱 0번, 새 문구
        nbt,txt,sp=case(pw,'A 켜짐+sp',{'on':True,'at':now,'c':1,'s':1,'q':0,'mq':0,'now':now,'sp':True},shot='e25_srvspot_pc.png')
        ck(sp is True,'A: LuxSrv.spotOn() 참')
        ck(nbt==0,f'A: 브라우저가 현물 봇을 돌리지 않음(체결 {nbt})')
        ck(txt==RUN_SRV,f'A: 문구 "{txt}"')
        nbt,txt,sp=case(pw,'A 휴대폰',{'on':True,'at':now,'c':1,'s':1,'q':0,'mq':0,'now':now,'sp':True},shot='e25_srvspot_phone.png',mobile=True)
        ck(nbt==0 and txt==RUN_SRV,f'A 휴대폰: 체결 {nbt}, 문구 같음')
        # B. 스위치 켜짐이지만 sp 없음(지금 서버) → 지금처럼 브라우저가 돈다
        nbt,txt,sp=case(pw,'B 켜짐(sp 없음)',{'on':True,'at':now,'c':1,'s':1,'q':0,'mq':0,'now':now},shot='e25_nosp_pc.png')
        ck(sp is False and nbt>=1,f'B: 브라우저 현물 봇이 그대로 돎(체결 {nbt})')
        ck(txt.startswith(RUN_TAB),f'B: 옛 문구 그대로 "{txt[:30]}…"')
        # C. 스위치 꺼짐(sp 가 와도) → 브라우저가 돈다
        nbt,txt,sp=case(pw,'C 꺼짐+sp',{'on':False,'at':now,'c':1,'s':1,'q':0,'mq':0,'now':now,'sp':True})
        ck(sp is False and nbt>=1 and txt.startswith(RUN_TAB),f'C: 꺼짐이면 sp 와 상관없이 브라우저가 돎(체결 {nbt})')
    print(f'e25: {n-bad}/{n}',('실패 '+str(bad)) if bad else '전체 통과')
    sys.exit(1 if bad else 0)

run()
