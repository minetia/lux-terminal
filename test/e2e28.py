import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp
# e2e28: 관리자 화면 [서버·화면 대조]는 공개 키만이 아니라 구글 토큰(Bearer)으로 lux_cmp_data 를 부른다 (lux_25 준비)
#  1) 구글 세션 있음 → 머리글 authorization: Bearer FAKE, 결과 표시
#  2) 구글 세션 없음 → 서버를 부르지 않고 "구글" 안내
#  3) 서버가 {ok:false, err:'adm'} → 관리자 아님 안내(던지지 않고 글로)
import re,json,time
from playwright.sync_api import sync_playwright
U='http://localhost:8765/'
bad=0
def ok(c,m):
    global bad
    print(('통과' if c else '실패')+': '+m,flush=True)
    if not c: bad+=1
CORS={'access-control-allow-origin':'*','access-control-allow-headers':'*'}
AUTH_JS="""const LuxAuth=(()=>{const g=()=>localStorage.getItem('lux_fake_nogoogle')!=='1';
return{session:()=>g()?{uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}:null,headers:async()=>{if(!g()){const e=new Error('x');e.code='auth';throw e}return{apikey:'k',authorization:'Bearer FAKE'}},
me:async()=>g()?({ok:true,member:{id:1,code:'L001',name:'x'},adm:true,aal:'aal1',needAal2:false}):({ok:false,code:'auth'}),safeNext:x=>x||null,start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{}}})();"""
CALLS=[];MODE={'cmp':'ok'}
def rpc(route):
    rq=route.request;fn=rq.url.rsplit('/',1)[1].split('?')[0]
    if rq.method=='OPTIONS':return route.fulfill(status=200,headers=CORS,body='')
    CALLS.append((fn,dict(rq.headers)))
    if fn=='lux_cmp_data':
        body={'ok':False,'err':'adm'} if MODE['cmp']=='adm' else {'at':'2026-12-23T09:00:00Z','dec':[],'sig':[],'runner_last':'2026-12-23T09:00:00Z'}
        return route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps(body))
    route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps({'ok':True}))
def tick(route):
    route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps({'retCode':0,'result':{'list':[{'symbol':'BTCUSDT','lastPrice':'90000','price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
def kline(route):
    route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps({'retCode':0,'result':{'list':[]}}))
CMP="(()=>{const b=document.getElementById('cmp-go');const m=b&&b.closest('.msec');if(m&&m.hidden){const k=document.querySelector('#admenu button[data-sec=\"'+m.dataset.sec+'\"]');k&&k.click()}b.click()})()"
WAIT="document.getElementById('cmp-sum').textContent!=='대조 중…'&&document.getElementById('cmp-sum').textContent!==''"
with sync_playwright() as p:
    b=p.chromium.launch()
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR')
    cx.route('https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/*',rpc);cx._lux_sb=True   # 서버 흉내를 스스로 함 → admhelp 가 덮지 않음
    cx.route('**/lux_auth.js*',lambda r:r.fulfill(status=200,content_type='application/javascript',body=AUTH_JS))
    cx.route('https://api.bybit.com/v5/market/tickers*',tick);cx.route('https://api.bybit.com/v5/market/kline*',kline)
    errs=[];A=cx.new_page();A.on('pageerror',lambda e:errs.append(str(e)))
    admhelp.enter(A,U);A.wait_for_selector('#cmp-go',state='attached')
    # 1) 구글 세션 있음
    CALLS.clear();A.evaluate(CMP);A.wait_for_function(WAIT,timeout=15000)
    cs=[c for c in CALLS if c[0]=='lux_cmp_data']
    ok(len(cs)==1,'대조 단추가 lux_cmp_data 를 한 번 부름(%d)'%len(cs))
    ok(len(cs)==1 and cs[0][1].get('authorization')=='Bearer FAKE','구글 토큰(Bearer) 머리글로 부름: %s'%(cs[0][1].get('authorization') if cs else None))
    ok('대조하지 못했습니다' not in A.inner_text('#cmp-sum'),'결과가 그려짐: '+A.inner_text('#cmp-sum'))
    # 3) 서버가 관리자 아님
    MODE['cmp']='adm';CALLS.clear();A.evaluate(CMP);A.wait_for_function(WAIT,timeout=15000)
    t=A.inner_text('#cmp-sum')+' '+A.inner_text('#cmp-line')
    ok('대조하지 못했습니다' in t and '관리자' in t,'서버가 관리자 아님이라 하면 글로 안내: '+t)
    # 2) 구글 세션 없음
    MODE['cmp']='ok';A.evaluate("localStorage.setItem('lux_fake_nogoogle','1')");CALLS.clear();A.evaluate(CMP);A.wait_for_function(WAIT,timeout=15000)
    t=A.inner_text('#cmp-sum')+' '+A.inner_text('#cmp-line')
    ok(not [c for c in CALLS if c[0]=='lux_cmp_data'],'구글 세션이 없으면 서버를 부르지 않음')
    ok('구글' in t,'구글 로그인 안내: '+t)
    A.evaluate("localStorage.removeItem('lux_fake_nogoogle')")
    ok(errs==[],'화면 오류 없음: %s'%errs)
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '고칠 것 있음'))
sys.exit(1 if bad else 0)
