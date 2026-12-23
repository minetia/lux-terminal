import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
# 변환 화면: 보내는 자산 3가지 × 받는 자산 2가지 = 6가지 조합을 화면으로 실제 변환하고, 메인의 "오늘 변환"이 맞게 올라가는지
import re,json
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
def tick(r):
    sym=re.search(r'symbol=(\w+)',r.request.url).group(1);px='90000.5' if sym=='BTCUSDT' else '1.5'
    r.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':px,'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
N=lambda s:int(re.sub(r'\D','',s) or 0)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);cx=b.new_context(viewport={'width':1280,'height':900});cx.route('https://api.bybit.com/**',tick)
    errs=[];P=cx.new_page();P.on('pageerror',lambda e:errs.append(str(e)[:200]))
    P.goto(U+'login.html');P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");P.goto(U+'main.html')
    P.wait_for_function("document.querySelector('#td-n').innerText==='0'&&document.querySelector('#td-u').innerText==='0'",timeout=8000);ok(P.inner_text('#td-n')=='0' and P.inner_text('#td-u')=='0','변환 전 오늘 변환은 0건 · 0 LUX')
    admhelp.enter(P,U);P.wait_for_selector('#ml tr');P.evaluate("app.run(s=>{Lux.setCfg(s,{dayMaxLux:0});Lux.fund(s,'tBTC',Lux.parse('tBTC','5'));Lux.fund(s,'tUSDT',Lux.parse('tUSDT','900000'))},'')");P.wait_for_timeout(300)
    P.goto(U+'convert.html');P.wait_for_selector('#cf option',state='attached')
    ok(P.eval_on_selector_all('#cf option','e=>e.map(x=>x.value)')==['LUX','tUSDT','tBTC'],'보내는 자산 목록에 LUX·시험 USDT·시험 BTC 세 가지')
    exp={'LUX':['tUSDT','tBTC'],'tUSDT':['LUX','tBTC'],'tBTC':['LUX','tUSDT']}
    for f,ts in exp.items():
        P.select_option('#cf',f);ok(P.eval_on_selector_all('#ct option','e=>e.map(x=>x.value)')==ts,f'{f}를 보내면 받는 자산은 {ts}')
    def conv(f,t,a):
        n0=P.evaluate("app.S.ex.conv.length");P.select_option('#cf',f);P.select_option('#ct',t);P.fill('#ca',a);P.click('#qb');P.wait_for_selector('#qbox:not([hidden])',timeout=8000);P.click('#qgo');P.wait_for_selector('#cd[open]');P.click('#cy');P.wait_for_function(f"app.S.ex.conv.length=={n0+1}",timeout=8000)
        c=P.evaluate("app.S.ex.conv.at(-1)");ok(c['from']==f and c['to']==t,f'{f} → {t} 변환 완료');return c
    tot=0;k=0
    for f,t,a in [('LUX','tUSDT','1000'),('LUX','tBTC','1000'),('tUSDT','LUX','5'),('tUSDT','tBTC','5'),('tBTC','LUX','0.00005'),('tBTC','tUSDT','0.00005')]:
        c=conv(f,t,a);k+=1;tot+=c['eqLux']
        P.goto(U+'main.html');P.wait_for_function(f"document.querySelector('#td-n').innerText==='{k}'",timeout=8000)
        ok(N(P.inner_text('#td-u'))==tot and tot>0,f'  메인 오늘 변환 {k}건 · {tot:,} LUX 상당 (화면: {P.inner_text("#td-n")}건 {P.inner_text("#td-u")})')
        P.goto(U+'convert.html');P.wait_for_selector('#cf option',state='attached')
    # 한도를 켜면 남은 한도도 맞게
    admhelp.enter(P,U);P.wait_for_selector('#ml tr');P.evaluate("app.run(s=>Lux.setCfg(s,{dayMaxLux:100000}),'')");P.wait_for_timeout(300)
    P.goto(U+'main.html');P.wait_for_function("document.querySelector('#td-r').innerText.includes('LUX')",timeout=8000)
    ok(N(P.inner_text('#td-r'))==100000-tot,f'남은 한도 = 100,000 − {tot:,} → {P.inner_text("#td-r")}')
    # 시세가 끊겨도(가격 없음) 오늘 변환 칸은 그대로
    cx.unroute('https://api.bybit.com/**');cx.route('https://api.bybit.com/**',lambda r:r.abort());P.goto(U+'main.html');P.wait_for_timeout(2500)
    ok(P.inner_text('#td-n')=='6' and N(P.inner_text('#td-u'))==tot,'시세가 없어도 오늘 변환 6건 유지')
    ok(len(errs)==0,'페이지 오류 %d건 %s'%(len(errs),errs[:2]))
    b.close()
print('실패',bad,'건' if bad else '→ 전체 통과')
luxskip.finish(bad,skip)
