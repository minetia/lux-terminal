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
import re,json
from playwright.sync_api import sync_playwright
U='http://localhost:8765/'
res=[];bad=0
skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;res.append('건너뜀(Bybit 막힘): '+m);return
    res.append(('통과' if c else '실패')+': '+m)
    if not c: bad+=1
txt=lambda P,s:P.inner_text(s)
PRICE={'v':'90000.5'};MODE={'v':'ok'}
COIN={'ETHUSDT':'3123.45','SOLUSDT':'142.5','XRPUSDT':'2.3456','ONDOUSDT':'0.912345','SUIUSDT':'3.21'}
SEEN=set();ALL=set()
def bybit(route):
    if MODE['v']=='fail': return route.abort()
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1);SEEN.add(route.request.url)
    px=PRICE['v'] if sym=='BTCUSDT' else COIN.get(sym)
    lst=[{'symbol':sym,'lastPrice':px,'price24hPcnt':'0.0123' if sym!='SOLUSDT' else '-0.0456','highPrice24h':'91000.1','lowPrice24h':'88000.2'}] if px else []
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':lst}}))
def login(P,c='L001',pw='0000'):
    P.goto(U+'login.html')
    if c.upper()=='L001':P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");P.goto(U+'main.html')   # 관리자는 코드 로그인 거부(12-23) → 들어간 상태로
    else:P.fill('#c',c);P.fill('#p',pw);P.click('#go');P.wait_for_url('**/main.html');P.wait_for_selector('#tk:not(:text("—"))')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR')
    cx.route('https://api.bybit.com/**',bybit);cx.on('request',lambda r:ALL.add(r.url) if not r.url.startswith(('http://localhost:8765','data:','blob:')) else None)
    errs=[]
    def pg():
        P=cx.new_page();P.on('pageerror',lambda e:errs.append(str(e)));P.on('console',lambda m:m.type=='error' and 'google' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text and errs.append(m.text));return P
    A=pg();admhelp.enter(A,U);A.wait_for_selector('#ml tr')
    A.evaluate("app.reset&&0")
    A.select_option('#cm','1');A.fill('#cn','1000');A.click('#cf button');A.wait_for_function("document.querySelector('#ml tr td:nth-child(4)').innerText.replace(/\\D/g,'')=='11000'")
    A.select_option('#fs','tUSDT');A.fill('#fq','100000');A.click('#ff button');A.wait_for_timeout(500)
    A.select_option('#fs','tBTC');A.fill('#fq','1');A.click('#ff button');A.wait_for_timeout(500)
    # index -> login
    I=pg();I.goto(U+'index.html');I.wait_for_url('**/login.html');ok(True,'index.html을 열면 로그인 화면으로 감')
    I.close()
    M=pg();M.goto(U+'main.html');M.wait_for_url('**/login.html');ok(True,'로그인 없이 메인 → 로그인')
    ok('/login.html' in M.url,'로그인 화면 표시')
    login(M)
    ok(M.locator('.band:visible').count()==0,'메인 맨 위 시험용 띠 없음(주군 12-23)')
    ok('LUX' in txt(M,'#hd .logo') and 'Terminal' in txt(M,'#hd .logo'),'상단: 로고')
    ok('L001' in txt(M,'#who'),'상단: 회원 코드 '+txt(M,'#who').replace('\n',' '))
    ok(M.is_visible('#out'),'상단: 로그아웃 버튼')
    # 총 자산: LUX 11,000 x 30 = 330,000원
    ok('330,000' in txt(M,'#tk'),'LUX만 있을 때 총 자산 330,000원: '+txt(M,'#tk'))
    ok(M.is_visible('#sk') and M.is_visible('#fk'),'현물/선물 계정 구분 표시')
    ok(txt(M,'#a-lux')=='11,000','자산 목록 LUX 수량 11,000')
    ok('30원' in txt(M,'#assets'),'LUX 현재가 30원')
    # 변환: LUX -> tUSDT 1000, LUX -> tBTC 3000
    M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    M.select_option('#cf','LUX');M.select_option('#ct','tUSDT');M.fill('#ca','1000');M.click('#qb');M.wait_for_selector('#qbox:not([hidden])');M.click('#qgo');M.click('#cy');M.wait_for_function("document.querySelector('#c-usdt').innerText.startsWith('21.36')")
    M.select_option('#ct','tBTC');M.fill('#ca','3000');M.click('#qb');M.wait_for_selector('#qbox:not([hidden])');M.click('#qgo');M.click('#cy');M.wait_for_function("!document.querySelector('#c-btc').innerText.startsWith('0.00000000')")
    M.goto(U+'transfer.html');M.wait_for_selector('#f-spot:not(:empty)');M.fill('#xa','5');M.click('#xf button:not(.g)');M.wait_for_function("document.querySelector('#f-fut').innerText.startsWith('5.00')")
    M.fill('#xa','1');M.select_option('#xd','f2s');M.click('#xf button:not(.g)');M.wait_for_function("document.querySelector('#xhist').innerText.includes('선물 → 현물')");M.fill('#xa','1');M.select_option('#xd','s2f');M.click('#xf button:not(.g)');M.wait_for_function("document.querySelector('#f-fut').innerText.startsWith('5.00')")
    M.goto(U+'main.html');M.wait_for_selector('#a-btcpx');M.wait_for_function("document.querySelector('#a-btcpx').innerText.includes('90,000')",timeout=15000)
    # BTC 시세와 다른 코인 시세는 따로 도착한다(요청이 6개). BTC만 보고 바로 코인을 검사하면 가끔 코인이 아직 안 온 순간에 걸려 실패하던 것이 원인
    M.wait_for_function("['ETH','SOL','XRP','ONDO','SUI'].every(c=>/\\d/.test(document.querySelector('#pr-'+c).innerText))",timeout=15000)
    ok('원' in txt(M,'#tk') and 'USDT' in txt(M,'#tu'),'총 자산 원화·USDT 둘 다: '+txt(M,'#tk')+' / '+txt(M,'#tu'))
    ok(txt(M,'#fu').startswith('5.00'),'선물 계정 5.00 USDT 구분: '+txt(M,'#fu'))
    ok(M.is_visible('#assets .coin:nth-child(3)'),'자산 목록 3행(LUX·USDT·BTC)')
    ok('90,000.5' in txt(M,'#a-btcpx') or '90,000' in txt(M,'#a-btcpx'),'BTC 현재가는 Bybit 시세: '+txt(M,'#a-btcpx'))
    ok(M.is_hidden('#tnote'),'가격이 있으면 BTC 제외 안내 없음')
    M.screenshot(path='/tmp/shots/main_pc.png',full_page=True)
    ok(M.is_visible('#px-usd') and '90,000.50' in txt(M,'#px-usd'),'실시간 시세 카드 BTC/USDT: '+txt(M,'#px-usd'))
    ok('+1.23%' in txt(M,'#px-chg') and '91,000.10' in txt(M,'#px-hi') and '88,000.20' in txt(M,'#px-lo'),'24시간 등락·고가·저가: '+txt(M,'#px-chg'))
    ok('원' in txt(M,'#px-krw'),'시세 원화 환산: '+txt(M,'#px-krw'))
    ok('3,123.45' in txt(M,'#pr-ETH') and '+1.23%' in txt(M,'#pr-ETH'),'이더 ETH 가격·등락: '+txt(M,'#pr-ETH').replace('\n',' '))
    ok('142.5000' in txt(M,'#pr-SOL') and '-4.56%' in txt(M,'#pr-SOL'),'솔라나 SOL 가격·하락 표시')
    ok('2.3456' in txt(M,'#pr-XRP'),'XRP 가격')
    ok('0.912345' in txt(M,'#pr-ONDO') and '3.2100' in txt(M,'#pr-SUI'),'ONDO·SUI 가격(소수 자릿수 맞춤)')
    ok('시세 없음' in txt(M,'#pr-ZRX') and '가격' not in txt(M,'#pr-ZRX').replace('시세 없음',''),'ZRX: 시세가 없으면 없다고 표시(값을 지어내지 않음)')
    ok(len(M.query_selector_all('#coins .cp'))==6,'다른 코인 6줄')
    ok(all((re.match(r'^https://api\.bybit\.com/v5/market/(tickers|kline)\?',u) or u.startswith('https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/')) for u in SEEN|ALL),'외부 주소는 api.bybit.com 공개 시세(tickers·kline)와 허용된 supabase 주소(bkhnpuymukgsdkbhtnlm)뿐: %d종'%len({u for u in SEEN}))
    PRICE['v']='91234.5'
    M.wait_for_function("document.querySelector('#px-usd').innerText.includes('91,234.50')",timeout=12000);ok(True,'가격이 바뀌면 새로고침 없이 자동 갱신')
    PRICE['v']='90000.5'
    ok(M.is_visible('#mix') and M.evaluate("document.querySelectorAll('#mix i').length")==4 and '%' in txt(M,'#mixl'),'자산 비중 막대: '+txt(M,'#mixl').replace('\n',' '))
    pct=[float(x) for x in re.findall(r'([\d.]+)%',txt(M,'#mixl'))];ok(abs(sum(pct)-100)<0.2,'비중 합계 100%%: %s'%pct)
    ok(txt(M,'#td-n')=='2' and txt(M,'#td-u')!='0','오늘 변환 2건·변환량 표시: '+txt(M,'.g-today').replace('\n',' '))
    ok('LUX' in txt(M,'#td-r') and '996,000' in txt(M,'#td-r'),'남은 한도 표시: '+txt(M,'#td-r'))
    # 타일
    ok(M.is_visible('#t-wallet') and M.is_visible('#t-convert') and M.is_visible('#t-transfer') and M.is_visible('#t-bot'),'메뉴 타일 4개')
    ok('준비 중' not in txt(M,'#t-bot') and M.evaluate("document.querySelector('#t-bot').tagName")=='A' and M.get_attribute('#t-bot','href')=='bot.html','모의 자동매매 타일: 켜짐, bot.html 로 연결')
    ok(M.is_visible('#bx') and '봇 계정' in txt(M,'#bx'),'총 자산에 봇 계정 항목'); ok('봇 계정' in txt(M,'#a-bot'),'자산 목록에 봇 계정 행')
    # 최근 내역 5건
    ok(len(M.query_selector_all('#recent .rec'))==5,'최근 내역 5건: '+str(len(M.query_selector_all('#recent .rec'))))
    ok(M.is_visible('#all'),'전체 보기 링크')
    M.click('#all');M.wait_for_url('**/history.html');M.wait_for_selector('#hl .rec');n=len(M.query_selector_all('#hl .rec'));ok(n>5,f'전체 내역 {n}건(5건보다 많음)')
    M.select_option('#flt','conv');ok(all('⇄' in r.inner_text() or '→' in r.inner_text() for r in M.query_selector_all('#hl .rec')),'필터: 변환만')
    M.goto(U+'main.html');M.wait_for_selector('#t-wallet')
    M.click('#t-wallet');M.wait_for_url('**/wallet.html');M.wait_for_selector('#sf');M.wait_for_selector('#addr:not(:empty)');ok(M.is_visible('#sf') and M.is_visible('#addr'),'지갑 타일 → 지갑 페이지(주소·보내기)')
    M.go_back();M.wait_for_url('**/main.html');M.click('#t-convert');M.wait_for_url('**/convert.html');M.wait_for_selector('#qf');ok(M.is_visible('#qf'),'변환 타일 → 변환 페이지 (지갑과 별도)')
    ok(not M.query_selector('#sf'),'변환 페이지에 보내기 폼 없음')
    M.go_back();M.click('#t-transfer');M.wait_for_url('**/transfer.html');M.wait_for_selector('#xf');M.wait_for_selector('#who:not(:empty)');M.wait_for_selector('#out');ok(M.is_visible('#xf'),'이동 타일 → 이동 페이지')
    ok('L001' in txt(M,'#who') and M.is_visible('#out'),'하위 페이지에도 상단 바')
    # 가격 끊김
    MODE['v']='fail';M.goto(U+'main.html');M.wait_for_selector('#a-btcpx');M.wait_for_function("document.querySelector('#a-btcpx').innerText.includes('가격 없음')",timeout=15000)
    PX=txt(M,'#a-btcpx');ok('가격 없음' in PX,'Bybit 끊기면 BTC "가격 없음": '+PX)
    ok(M.is_visible('#tnote') and '빠져' in txt(M,'#tnote'),'총 자산에 BTC 제외 안내')
    M.screenshot(path='/tmp/shots/main_noprice.png',full_page=True)
    ok('가격 없음' in txt(M,'#px-usd') and '가격 없음' in txt(M,'#pr-ETH'),'시세 끊기면 BTC·다른 코인 모두 가격 없음')
    MODE['v']='ok'
    # 휴대폰
    PH=cx.new_page();PH.set_viewport_size({'width':390,'height':800});PH.on('pageerror',lambda e:errs.append(str(e)))
    login(PH);PH.wait_for_function("document.querySelector('#a-btcpx').innerText.includes('90,000')",timeout=15000)
    for f in ['main','wallet','convert','transfer','history']:
        PH.goto(U+f+'.html');PH.wait_for_function("document.readyState==='complete'&&(!document.getElementById('hd')||!!document.getElementById('who'))");ok(PH.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"),f'휴대폰 폭 {f}.html 가로 스크롤 없음')
    PH.goto(U+'main.html');PH.wait_for_function("document.querySelector('#a-btcpx').innerText.includes('90,000')",timeout=15000);PH.screenshot(path='/tmp/shots/main_phone.png',full_page=True)
    PH.goto(U+'convert.html');PH.wait_for_timeout(600);PH.screenshot(path='/tmp/shots/convert_phone.png',full_page=True)
    PH.goto(U+'wallet.html');PH.wait_for_timeout(600);PH.screenshot(path='/tmp/shots/wallet_phone.png',full_page=True)
    # 로그아웃
    M.goto(U+'main.html');M.wait_for_selector('#out');M.click('#out');M.wait_for_url('**/login.html');ok(True,'로그아웃 → 로그인')
    ok(all(k.startswith('lux_') for k in A.evaluate("Object.keys(localStorage)")),'localStorage 키 lux_만')
    ok(len(errs)==0,'콘솔 오류 %d건 %s'%(len(errs),'; '.join(errs[:3])))
    b.close()
print('\n'.join(res));print('실패',bad,'건' if bad else '→ 전체 통과')
luxskip.finish(bad,skip)
