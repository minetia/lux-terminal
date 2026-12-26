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
"""2단계 화면 시험: python3 test/e2e2.py (로컬 서버 http://localhost:8765/ 필요, Bybit 시세는 가짜로 대신 답함)"""
import re,json,time
from fractions import Fraction
from playwright.sync_api import sync_playwright
U='http://localhost:8765/';res=[];bad=0;errs=[]
skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;res.append('건너뜀(Bybit 막힘): '+m);return
    res.append(('통과' if c else '실패')+': '+m)
    if not c: bad+=1
txt=lambda P,s:P.inner_text(s)
PRICE={'v':'90000.5'};MODE={'v':'ok'}
def bybit(route):
    if MODE['v']=='fail': return route.abort()
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':'BTCUSDT','lastPrice':PRICE['v']}]}}))
def calc(N,D,bp=30):
    return int(Fraction(N,D)),int(Fraction(N*(10000-bp),D*10000))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1000,'height':1000},locale='ko-KR');cx.route('https://api.bybit.com/**',bybit)
    def pg():
        P=cx.new_page();P.on('pageerror',lambda e:errs.append(str(e)));P.on('console',lambda m:m.type=='error' and 'ERR_FAILED' not in m.text and 'Failed to load resource' not in m.text and 'bybit' not in m.text.lower() and errs.append(m.text));return P
    A=pg();admhelp.enter(A,U);A.wait_for_selector('#ml tr')
    ok(txt(A,'#e-usdt').startswith('1,000,000.00')and txt(A,'#e-btc').startswith('20.00000000'),'회사 시험 자산 처음: '+txt(A,'#e-usdt')+' / '+txt(A,'#e-btc'))
    A.fill('#kr','1400');A.click('#kf button');A.wait_for_function("document.querySelector('#kline').innerText.includes('21,428')||document.querySelector('#kline').innerText.includes('0.021428')")
    ok('0.021428' in txt(A,'#kline'),'환율 1,400원 → 1 LUX = 0.021428 시험 USDT')
    A.select_option('#fs','tUSDT');A.fill('#fq','10');A.click('#ff button');A.wait_for_function("document.querySelector('#e-usdt').innerText.startsWith('1,000,010.00')");ok(True,'시험 USDT 10 채우기 → 1,000,010.00')
    A.select_option('#fs','tBTC');A.fill('#fq','0.5');A.click('#ff button');A.wait_for_function("document.querySelector('#e-btc').innerText.startsWith('20.50000000')");ok(True,'시험 BTC 0.5 채우기')
    A.fill('#fq','1.123456789');A.click('#ff button');A.wait_for_function("document.querySelector('#toast').innerText.includes('소수')");ok('소수 8자리' in txt(A,'#toast') or '소수' in txt(A,'#toast'),'소수 자리 초과 거부: '+txt(A,'#toast'))
    A.select_option('#cm','1');A.fill('#cn','1000');A.click('#cf button');A.wait_for_function("document.querySelector('#ml tr td:nth-child(4)').innerText.replace(/\\D/g,'')=='11000'")
    cb0=int(re.sub(r'\D','',txt(A,'#cb').split(' ')[0]))
    B=pg();B.goto(U+'login.html');B.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");B.goto(U+'main.html');B.goto(U+'convert.html');B.wait_for_selector('#bal:not(:empty)')
    ok(txt(B,'#c-usdt').startswith('0.00')and txt(B,'#c-btc').startswith('0.00000000'),'시험 USDT·BTC 카드 0으로 시작: '+txt(B,'#c-usdt'))
    ok(B.locator('.band:visible').count()==0,'시험용 띠 없음(대표 12-23)')
    ok(B.is_visible('#qf') and B.is_hidden('#sf') if B.query_selector('#sf') else B.is_visible('#qf'),'변환 페이지에는 보내기 폼이 없음')
    # LUX -> tUSDT 1000
    B.select_option('#cf','LUX');B.select_option('#ct','tUSDT');B.fill('#ca','1000');B.click('#qb');B.wait_for_selector('#qbox:not([hidden])')
    ok('21.364285' in txt(B,'#qout'),'견적 받을 양: '+txt(B,'#qout'));qt=txt(B,'#qrows');ok('0.064286' in qt,'견적 수수료 0.064286');ok('30,000원' in qt,'견적 원화 30,000원');ok('0.021428' in qt,'견적 적용 가격')
    sec=int(re.search(r'(\d+)초 남음',txt(B,'#qsec')).group(1));ok(1<=sec<=15,f'남은 {sec}초')
    B.click('#qgo');B.wait_for_selector('#cd[open]');ok('21.364285' in txt(B,'#cm'),'확인 창');B.click('#cy')
    B.wait_for_function("document.querySelector('#bal').innerText.replace(/\\D/g,'')=='10000'");ok(True,'회원 LUX 11,000 → 10,000')
    ok(txt(B,'#c-usdt').startswith('21.364285'),'시험 USDT 카드 21.364285: '+txt(B,'#c-usdt'));ok(B.is_hidden('#qbox'),'확정 뒤 견적 칸 닫힘')
    ok('LUX → 시험 USDT' in txt(B,'#chist'),'내 변환 내역에 1건')
    A.wait_for_function(f"document.querySelector('#cb').innerText.replace(/\\D/g,'')=='{cb0+1000}'",timeout=9000);ok(True,'관리자: 회사 LUX +1,000')
    A.wait_for_function("document.querySelector('#e-usdt').innerText.startsWith('999,988.635715')",timeout=9000);ok(True,'관리자: 회사 시험 USDT 999,988.635715 (회원 수령분만큼 줄고 수수료는 회사에 남음)')
    ok('시험 회원 1' in txt(A,'#e-hist') and 'LUX → 시험 USDT' in txt(A,'#e-hist'),'관리자 변환 내역 1건')
    # 한도 설정 (관리자)
    ok('1,000,000 LUX 상당' in txt(A,'#e-line') and A.input_value('#lmin')=='100' and A.input_value('#lmax')=='1000000','한도 칸에 현재 기본값: 최소 100, 하루 1,000,000')
    A.fill('#lmax','0');A.click('#lf button');A.wait_for_function("document.querySelector('#e-line').innerText.includes('한도 없음')");ok(True,'0 → 하루 한도 없음으로 표시')
    A.evaluate("document.getElementById('toast').hidden=true;document.getElementById('toast').textContent=''")
    A.fill('#lmin','-5');A.click('#lf button');A.wait_for_function("document.querySelector('#toast').innerText.includes('사이의 정수')");ok(A.evaluate("app.S.ex.cfg.minLux")==100 and A.evaluate("app.S.ex.cfg.dayMaxLux")==0,'잘못된 최소(-5) 거부, 설정은 그대로: '+txt(A,'#toast'))
    A.fill('#lmin','100');A.fill('#lmax','1000000');A.click('#lf button');A.wait_for_function("document.querySelector('#e-line').innerText.includes('1,000,000 LUX 상당')");ok(True,'기본값으로 되돌림')
    # 환율 1300
    A.fill('#kr','1300');A.click('#kf button');A.wait_for_function("document.querySelector('#kline').innerText.includes('0.023076')")
    B.fill('#ca','100');B.click('#qb');B.wait_for_selector('#qbox:not([hidden])');ok('0.023076' in txt(B,'#qrows'),'환율 1,300원 → 새 견적 1 LUX = 0.023076')
    ok('2.30' in txt(B,'#qout')or '2.3' in txt(B,'#qout'),'새 견적 받을 양: '+txt(B,'#qout'))
    ok('0.021428' in txt(B,'#chist'),'지난 변환 기록은 그때 가격(0.021428) 그대로')
    # 견적 만료
    B.wait_for_function("document.querySelector('#qsec').innerText.includes('만료')",timeout=20000);ok(B.is_disabled('#qgo'),'15초 지나면 변환하기 막힘');B.click('#qre');B.wait_for_function("document.querySelector('#qsec').innerText.includes('초 남음')");ok(B.is_enabled('#qgo'),'다시 견적하면 풀림')
    A.fill('#kr','1400');A.click('#kf button');A.wait_for_function("document.querySelector('#kline').innerText.includes('0.021428')")
    # 한도 미만
    B.fill('#ca','99');B.click('#qb');B.wait_for_function("document.querySelector('#toast').innerText.includes('최소')");ok(True,'최소 미만 거부: '+txt(B,'#toast'))
    # tUSDT -> tBTC (Bybit 시세)
    B.select_option('#cf','tUSDT');B.select_option('#ct','tBTC');B.fill('#ca','10');B.click('#qb');B.wait_for_selector('#qbox:not([hidden])')
    g,o=calc(10_000_000*10**8,90_000_500_000);ok(f'0.{o:08d}' in txt(B,'#qout'),f'tUSDT→tBTC 받을 양 0.{o:08d}: '+txt(B,'#qout'));ok('Bybit 공개 시세' in txt(B,'#qrows')and '90,000.50' in txt(B,'#qrows'),'BTC 시세 출처 표시')
    B.click('#qgo');B.click('#cy');B.wait_for_function(f"document.querySelector('#c-btc').innerText.startsWith('0.{o:08d}')");ok(True,'시험 BTC 카드에 반영')
    # tBTC -> tUSDT
    B.select_option('#cf','tBTC');B.select_option('#ct','tUSDT');B.click('#cmax');B.click('#qb');B.wait_for_selector('#qbox:not([hidden])');B.click('#qgo');B.click('#cy');B.wait_for_function("document.querySelector('#c-btc').innerText.startsWith('0.00000000')");ok(True,'tBTC → tUSDT (전부)')
    u=txt(B,'#c-usdt');ok(u.startswith('21.3')or u.startswith('21.2'),'tUSDT 되돌림 뒤 '+u)
    # tUSDT -> LUX
    B.select_option('#cf','tUSDT');B.select_option('#ct','LUX');B.fill('#ca','5');B.click('#qb');B.wait_for_selector('#qbox:not([hidden])');lx=int(re.sub(r'\D','',txt(B,'#qout').split(' ')[0]));ok(230<=lx<=234,f'tUSDT 5 → {lx} LUX');B.click('#qgo');B.click('#cy')
    B.wait_for_function(f"document.querySelector('#bal').innerText.replace(/\\D/g,'')=='{10000+lx}'");ok(True,'회원 LUX가 늘어남')
    # Bybit 실패 → BTC 쌍 막힘, 수동가로 풀림
    MODE['v']='fail';B.select_option('#cf','tUSDT');B.select_option('#ct','tBTC');B.fill('#ca','5');B.click('#qb');B.wait_for_function("document.querySelector('#toast').innerText.includes('BTC 시세를 받지 못했습니다')",timeout=10000);ok(True,'Bybit 막힘 + 수동가 없음 → BTC 쌍 막힘')
    B.select_option('#ct','LUX');B.click('#qb');B.wait_for_selector('#qbox:not([hidden])');ok(True,'BTC 없는 쌍(tUSDT→LUX)은 계속 됨');B.click('#qre')
    A.select_option('#bs','bybit');A.fill('#bm','90000');A.click('#bf button');A.wait_for_function("document.querySelector('#toast').innerText.includes('BTC 시세 설정')")
    B.select_option('#ct','tBTC');B.click('#qb');B.wait_for_selector('#qbox:not([hidden])');ok('관리자 수동가' in txt(B,'#qrows')and '90,000.00' in txt(B,'#qrows'),'수동가로 풀림: '+txt(B,'#qrows')[-60:]);MODE['v']='ok'
    # 원자성: 견적 뒤 관리자가 정지 → 확정 거부, 아무것도 안 바뀜
    before=B.evaluate("JSON.stringify(app.S)");A.click('[data-off="1"]');A.wait_for_function("document.querySelector('[data-off=\"1\"]').innerText.includes('재개')");B.wait_for_timeout(5500)
    B.click('#qgo');B.click('#cy');B.wait_for_timeout(800);after=B.evaluate("JSON.stringify(app.S)");ok(('정지' in txt(B,'#toast'))or('다른 창' in txt(B,'#toast')),'정지된 뒤 확정 거부: '+txt(B,'#toast'))
    sj=json.loads(after);bj=json.loads(before);ok(sj['ex']['conv']==bj['ex']['conv'] and sj['ex']['led']==bj['ex']['led'] and sj['lux']['tx']==bj['lux']['tx'],'거부된 변환은 장부를 안 바꿈')
    A.click('[data-off="1"]');A.wait_for_function("document.querySelector('[data-off=\"1\"]').innerText.includes('정지')");B.wait_for_timeout(5500)
    # 선물 이체
    B.goto(U+'transfer.html');B.wait_for_selector('#f-spot:not(:empty)');ok('아직 꺼져 있습니다' in txt(B,'main'),'선물 매매는 꺼짐 안내');s0=txt(B,'#f-spot');B.select_option('#xd','s2f');B.fill('#xa','5');B.click('#xf button:not(.g)');B.wait_for_function("document.querySelector('#f-fut').innerText.startsWith('5.00')");ok(True,'현물 → 선물 5')
    B.fill('#xa','999');B.click('#xf button:not(.g)');B.wait_for_function("document.querySelector('#toast').innerText.includes('부족')");ok(True,'선물 잔액 초과 이체 거부: '+txt(B,'#toast'))
    B.select_option('#xd','f2s');B.click('#xmax');B.click('#xf button:not(.g)');B.wait_for_function("document.querySelector('#f-fut').innerText.startsWith('0.00')");ok(txt(B,'#f-spot')==s0,'선물 → 현물 왕복 뒤 현물 잔고 같음: '+txt(B,'#f-spot'));ok('현물 → 선물' in txt(B,'#xhist')and '선물 → 현물' in txt(B,'#xhist'),'이체 내역 2건')
    # 단순 입금은 변환이 아님
    B.goto(U+'convert.html');B.wait_for_selector('#c-usdt:not(:empty)');cu=txt(B,'#c-usdt');B.goto(U+'wallet.html');B.wait_for_selector('#bal:not(:empty)');B.fill('#to',txt(A,'#ca'));B.fill('#amt','50');B.click('#sf button:not(.g)');B.click('#dy');B.wait_for_function("document.querySelector('#toast').innerText.includes('보냈습니다')");ok(B.evaluate("document.querySelector('#sf').innerText.includes('시험 USDT')")==False,'보내기 화면에는 시험 USDT·BTC를 보낼 칸이 없음');B.goto(U+'convert.html');B.wait_for_selector('#c-usdt:not(:empty)');ok(txt(B,'#c-usdt')==cu,'회사 지갑으로 LUX를 그냥 보내면 시험 USDT는 안 생김')
    # 저장 키
    keys=A.evaluate("Object.keys(localStorage)");ok(all(k.startswith('lux_') for k in keys),'localStorage 키: '+', '.join(keys))
    # 합계: LUX 총량, 시험 자산 총량
    ok(A.evaluate("Lux.check(app.S)"),'화면 장부 check 통과');tt=A.evaluate("(()=>{const S=app.S;return[S.ex.led.filter(e=>e.asset==='tUSDT').reduce((a,e)=>a+e.amt,0),S.ex.led.filter(e=>e.kind==='seed'&&e.asset==='tUSDT').reduce((a,e)=>a+e.amt,0)]})()");ok(tt[0]==tt[1],'시험 USDT 총량 = seed 합')
    # 초기화
    A.click('#rs');A.wait_for_selector('#rd[open]')
    with A.expect_download() as dl: A.click('#rb')
    A.fill('#rt','초기화');A.click('#ry');A.wait_for_url('**/login.html');admhelp.enter(A,U);A.wait_for_function("document.querySelector('#e-usdt').innerText.startsWith('1,000,000.00')",timeout=9000);ok(A.evaluate("app.S.ex.conv.length")==0,'초기화: 변환 기록 0건, 회사 시험 자산 처음으로')
    B.wait_for_function("document.querySelector('#c-usdt').innerText.startsWith('0.00')",timeout=9000);ok(True,'열려 있던 회원 화면도 0으로')
    ok(len(errs)==0,'콘솔 오류 %d건 %s'%(len(errs),'; '.join(errs[:3])))
    b.close()
print('\n'.join(res));print('실패',bad,'건' if bad else '→ 전체 통과')
luxskip.finish(bad,skip)
