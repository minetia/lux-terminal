import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
# 관리자 화면 칸은 위쪽 메뉴(.msec) 뒤에 나뉘어 있다: 칸을 건드리기 전에 그 칸이 든 메뉴를 먼저 눌러 연다.
from playwright.sync_api import Page as _Pg
def _secwrap(n):
    o=getattr(_Pg,n)
    def f(self,sel,*a,**k):
        if isinstance(sel,str):
            try: self.evaluate("s=>{const e=document.querySelector(s);const m=e&&e.closest('.msec');if(m&&m.hidden){const b=document.querySelector('#admenu button[data-sec=\"'+m.dataset.sec+'\"]');b&&b.click()}}",sel)
            except Exception: pass
        return o(self,sel,*a,**k)
    setattr(_Pg,n,f)
for _n in ('fill','click','select_option','check','uncheck','dblclick','press','type','focus','hover','wait_for_selector','set_input_files','input_value','inner_text','is_disabled','is_enabled','is_checked','eval_on_selector'): _secwrap(_n)
# 3-3 화면 시험: 관리자 자동매매 칸, 저장 중 클릭 보존, 탭 복제 표지
import re,json
from playwright.sync_api import sync_playwright
U='http://localhost:8765/'
res=[];bad=0
skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;res.append('건너뜀(Bybit 막힘): '+m);print(res[-1],flush=True);return
    res.append(('통과' if c else '실패')+': '+m);print(res[-1],flush=True)
    if not c: bad+=1
txt=lambda P,s:P.inner_text(s)
PRICE={'v':'90000.5'}
def bybit(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1);px=PRICE['v'] if sym=='BTCUSDT' else '1.5'
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':px,'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
Q='?tick=1000&hb=1000&stale=4000'
def login(P,c='L001'):
    P.goto(U+'login.html')
    if c.upper()=='L001':P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");P.goto(U+'main.html')   # 관리자는 코드 로그인 거부(12-23) → 들어간 상태로
    else:P.fill('#c',c);P.fill('#p','0000');P.click('#go');P.wait_for_url('**/main.html')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR');cx.route('https://api.bybit.com/**',bybit)
    errs=[]
    def pg():
        P=cx.new_page();P.on('pageerror',lambda e:errs.append(str(e)));P.on('console',lambda m:m.type=='error' and 'google' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text and errs.append(m.text));return P
    A=pg();admhelp.enter(A,U);A.wait_for_selector('#ml tr')
    A.evaluate("()=>document.querySelector('#admenu button[data-sec=\"bot\"]').click()")
    # --- 관리자 카드
    ok(A.is_visible('#botc') and '자동매매' in txt(A,'#botc h2'),'관리자 화면에 자동매매 카드')
    ok(txt(A,'#b-sw')=='꺼짐' and A.is_enabled('#b-onb') and A.is_disabled('#b-swb'),'전체 스위치 기본값 꺼짐(켜기 단추만 눌림)')
    ok('0.10%' in txt(A,'#b-line') and '최대 5개' in txt(A,'#b-line') and '최소 15분' in txt(A,'#b-line'),'현재 설정 표시(수수료 0.10%·5개·15분): '+txt(A,'#b-line'))
    ok(A.input_value('#bfee')=='0.10' and A.input_value('#bmax')=='5' and A.input_value('#bmin')=='15','설정 칸에 현재 값')
    A.evaluate("()=>document.querySelector('#admenu button[data-sec=\"member\"]').click()");ok(A.is_visible('#gfc') and A.is_visible('#gfr'),'gofoint 다리 상자 그대로 있음');A.evaluate("()=>document.querySelector('#admenu button[data-sec=\"bot\"]').click()")
    A.click('#b-onb');A.wait_for_function("document.querySelector('#b-sw').innerText==='켜짐'");ok(A.evaluate("app.S.ex.cfg.botOn")==True,'스위치 켜기')
    # 설정 저장·거부
    A.fill('#bfee','0.3');A.fill('#bmax','3');A.fill('#bmin','20');A.click('#bcf button');A.wait_for_function("app.S.ex.cfg.botFeeBp===30")
    ok(A.evaluate("[app.S.ex.cfg.botFeeBp,app.S.ex.cfg.botMax,app.S.ex.cfg.botMinMin]")==[30,3,20] and '0.30%' in txt(A,'#b-line'),'수수료 0.3%·최대 3개·최소 20분 저장')
    j=A.evaluate("JSON.stringify(app.S.ex.cfg)")
    for f,v,m in [('#bfee','abc','숫자'),('#bfee','1.234','둘째'),('#bmax','0','범위'),('#bmax','51','범위'),('#bmin','0','범위')]:
        A.fill('#bfee','0.3');A.fill('#bmax','3');A.fill('#bmin','20');A.fill(f,v);A.click('#bcf button');A.wait_for_timeout(300)
        ok(A.evaluate("JSON.stringify(app.S.ex.cfg)")==j,f'잘못된 값 거부({f}={v}): 설정이 안 바뀜')
    A.fill('#bfee','0.10');A.fill('#bmax','5');A.fill('#bmin','15');A.click('#bcf button');A.wait_for_function("app.S.ex.cfg.botFeeBp===10&&app.S.ex.cfg.botMax===5")
    # --- 회원 봇 만들고 켜기
    A.evaluate("app.run(s=>{Lux.setCfg(s,{dayMaxLux:0});Lux.credit(s,1,2000000,'시험')},'')");A.wait_for_timeout(400)
    M=pg();login(M);M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    M.evaluate("(async()=>{const t=Date.now();await app.run(s=>Lux.convert(s,1,Lux.quote(s,1,'LUX','tUSDT',2000000,{btc:null,now:t}),t+1),'')})()");M.wait_for_timeout(600)
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.click('[data-tab=new]');M.wait_for_selector('#nb-go')
    for nm,bd in [('봇 가','200'),('봇 나','300')]:
        M.click('[data-tab=new]');M.select_option('#nb-type','dca');M.fill('#nb-name',nm);M.fill('#nb-budget',bd);M.fill('#nb-iv','15');M.fill('#nb-per','100');M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function(f"document.querySelectorAll('#list .bot').length>={1 if bd=='200' else 2}")
    M.click('[data-tab=list]');M.click('#list .bot[data-st=off] [data-act=on]');M.wait_for_function("document.querySelector('#list .bot[data-st=on]')");M.wait_for_function("app.S.ex.bt.length>=1",timeout=20000)
    A.wait_for_function("document.querySelectorAll('#bl tr').length===2",timeout=10000);rows=txt(A,'#bl')
    ok('봇 가' in rows and '봇 나' in rows and 'L001' in rows and '분할매수' in rows,'전체 봇 목록에 회원·이름·전략: '+rows.replace('\n',' ')[:90])
    ok(A.is_visible('#bl tr[data-st=on] [data-boff]') and not A.query_selector('#bl tr[data-st=off] [data-boff]'),'켜진 봇에만 강제 끄기 단추')
    ok('켜짐' in txt(A,'#bl tr[data-st=on]') and txt(A,'#bl tr[data-st=on]').count('1')>=1,'켜진 봇 행: 상태·체결 수 읽기 전용')
    bid=int(A.get_attribute('#bl [data-boff]','data-boff'));A.click('#bl [data-boff]');A.wait_for_function(f"app.S.ex.bots.find(b=>b.id=={bid}).st==='off'",timeout=10000)
    ok(A.evaluate(f"app.S.ex.bots.find(b=>b.id=={bid}).why")=='관리자가 껐습니다' and not A.query_selector(f'#bl [data-boff="{bid}"]'),'강제 끄기: 그 봇이 꺼지고 이유가 "관리자가 껐습니다", 단추 사라짐')
    M.wait_for_function("document.querySelector('#list').innerText.includes('관리자가 껐습니다')",timeout=15000);ok(True,'회원 화면 카드에도 이유가 보임')
    M.click('[data-tab=list]');M.click('#list .bot[data-st=off] [data-act=on]');M.wait_for_function("app.S.ex.bots.filter(b=>b.st==='on').length>=1");ok(M.evaluate("app.S.ex.bots.filter(b=>b.st==='on').length")>=1,'회원이 직접 다시 켤 수 있음')
    # 스위치 끄기: 확인 창
    A.click('#b-swb');A.wait_for_selector('#bsd[open]');ok('모든 봇이 새 체결을 멈춥니다' in txt(A,'#bsd'),'스위치 끄기 확인 창');A.click('#bsn');ok(A.evaluate("app.S.ex.cfg.botOn")==True,'취소하면 그대로')
    A.click('#b-swb');A.wait_for_selector('#bsd[open]');A.click('#bsy');A.wait_for_function("document.querySelector('#b-sw').innerText==='꺼짐'")
    M.wait_for_function("document.querySelector('#runst').dataset.state==='switch-off'",timeout=15000);ok(True,'스위치를 끄면 회원 화면 상태 띠가 바뀜')
    A.click('#b-onb');A.wait_for_function("document.querySelector('#b-sw').innerText==='켜짐'")
    ok(A.evaluate("Lux.check(app.S)"),'check 통과')
    A.screenshot(path='/tmp/shots/admin_bot.png',full_page=True)
    # --- 저장 중 클릭 보존: 실행기가 저장 중일 때도 사용자의 클릭이 사라지지 않는다
    r=M.evaluate("""(async()=>{const me=1;const before=app.S.ex.bots.length;
      const slow=app.run(s=>{const t=Date.now();let x=0;for(let i=0;i<3e6;i++)x+=i;Lux.setCfg(s,{botMax:5})},'');
      const clicked=app.run(s=>{Lux.setCfg(s,{botMax:4})},'');const [a,b]=await Promise.all([slow,clicked]);return [a,b,app.S.ex.cfg.botMax]})()""")
    ok(r==[True,True,4],f'저장 중에 들어온 요청도 이어서 처리됨 → {r}')
    # 화면에서: 켜기 단추를 누르는 순간 저장이 겹쳐도 반영됨
    M.reload();M.wait_for_selector('#list .bot');M.evaluate("window.__slow=app.run(s=>{let x=0;for(let i=0;i<2e6;i++)x+=i;Lux.setCfg(s,{botMax:5})},'')")
    nm=M.evaluate("app.S.ex.bots.filter(b=>b.st==='off').length")
    if nm:
        M.click('[data-tab=list]');M.click('#list .bot[data-st=off] [data-act=on]');M.wait_for_function(f"app.S.ex.bots.filter(b=>b.st==='off').length<{nm}",timeout=8000);ok(True,'저장과 겹쳐 눌러도 켜기가 반영됨(말없이 사라지지 않음)')
    # --- 탭 복제: 같은 window.name 으로 시작한 두 페이지는 서로 다른 표지를 갖는다
    ctx2=b.new_context(viewport={'width':1000,'height':800},locale='ko-KR');ctx2.route('https://api.bybit.com/**',bybit)
    a1=ctx2.new_page();a1.add_init_script("window.name='luxbot-DUP'");a1.goto(U+'login.html');a1.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");a1.goto(U+'main.html')
    a1.evaluate("1");a1.goto(U+'bot.html'+Q);a1.wait_for_timeout(1000)
    a2=ctx2.new_page();a2.add_init_script("window.name='luxbot-DUP'");a2.goto(U+'login.html');a2.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");a2.goto(U+'main.html');a2.goto(U+'bot.html'+Q);a2.wait_for_function("typeof BotRun!=='undefined'");a2.wait_for_timeout(1500)
    m1,m2=a1.evaluate("BotRun.me"),a2.evaluate("BotRun.me")
    ok(m1!=m2 and m1=='luxbot-DUP',f'탭을 복제(같은 window.name)해도 새 표지가 만들어짐: {m1} / {m2}')
    a1.wait_for_timeout(1500);h=[a1.evaluate("BotRun.holder"),a2.evaluate("BotRun.holder")];ok(h.count(True)<=1,f'잠금을 쥔 탭은 많아야 하나: {h}')
    # 같은 탭에서 페이지를 옮기면 표지가 그대로 유지됨
    a1.goto(U+'main.html'+Q);a1.wait_for_timeout(800);ok(a1.evaluate("BotRun.me")=='luxbot-DUP','같은 탭에서 페이지를 옮기면 표지 유지')
    ok(len(errs)==0,'콘솔 오류 %d건 %s'%(len(errs),'; '.join(errs[:3])))
    b.close()
print('실패',bad,'건' if bad else '→ 전체 통과')
luxskip.finish(bad,skip)
