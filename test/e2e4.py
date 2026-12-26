import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
# 3-2 화면 시험: 모의 자동매매 (bot.html). Bybit 시세는 정해 둔 가격으로 대신 답한다.
import re,json,time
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
PRICE={'v':'90000.5'};MODE={'v':'ok'}
def bybit(route):
    if MODE['v']=='fail': return route.abort()
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1)
    px=PRICE['v'] if sym=='BTCUSDT' else '1.5'
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':px,'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
Q='?tick=1000&hb=1000&stale=4000'
def login(P,c='L001'):
    P.goto(U+'login.html')
    if c.upper()=='L001':P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");P.goto(U+'main.html')   # 관리자는 코드 로그인 거부(12-23) → 들어간 상태로
    else:P.fill('#c',c);P.fill('#p','0000');P.click('#go');P.wait_for_url('**/main.html')
def fund(cx,P_admin,who=1,lux=2000000):
    """관리자 화면에서 LUX를 넣고, 회원 변환 화면에서 시험 USDT로 바꿔 놓는다"""
    P_admin.evaluate(f"app.run(s=>{{Lux.setCfg(s,{{dayMaxLux:0}});Lux.credit(s,{who},{lux},'시험');Lux.botSwitch(s,true)}},'')");P_admin.wait_for_timeout(500)
    M=cx.new_page();login(M,'L00%d'%who);M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    M.evaluate(f"(async()=>{{const t=Date.now();await app.run(s=>Lux.convert(s,{who},Lux.quote(s,{who},'LUX','tUSDT',{lux},{{btc:null,now:t}}),t+1),'')}})()");M.wait_for_timeout(600)
    return M
def setprice(v): PRICE['v']=str(v)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR');cx.route('https://api.bybit.com/**',bybit)
    errs=[]
    def pg():
        P=cx.new_page();P.on('pageerror',lambda e:errs.append(str(e)));P.on('console',lambda m:m.type=='error' and 'google' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text and errs.append(m.text));return P
    A=pg();admhelp.enter(A,U);A.wait_for_selector('#ml tr')
    # 스위치 꺼진 상태 먼저 확인
    M=pg();login(M);M.goto(U+'bot.html'+Q);M.wait_for_selector('#runst:not(:text("—"))')
    M.click('[data-tab=new]');ok('멈췄습니다' in txt(M,'#runst') and M.is_visible('#off-note') and not M.is_visible('#nbody'),'관리자 스위치가 꺼져 있으면 안내만 보이고 만들기 칸은 없음')
    # 자금 준비
    F=fund(cx,A);F.close()
    M.reload();M.wait_for_selector('#runst:not(:text("—"))');M.wait_for_function("document.querySelector('#nbody')&&!document.querySelector('#nbody').hidden")
    M.click('[data-tab=new]');ok(M.is_visible('#nf'),'스위치를 켜면 만들기 화면이 보임');M.click('[data-tab=list]');ok(M.is_visible('#pane-list'),'[내 봇] 탭에서 봇 목록 칸이 보임')
    ok('시험 체결은 현재가 기준' in txt(M,'#runbar') and '탭을 닫으면' in txt(M,'#runbar'),'상태 띠에 한계 안내 문구')
    M.wait_for_function("document.querySelector('#px').innerText.includes('90,000.50')",timeout=10000);ok('초 전' in txt(M,'#rpx'),'위 띠에 BTC 현재가 크게·받은 시각: '+txt(M,'#px')+' / '+txt(M,'#rpx'))
    # --- 분할매수 만들기: 입력 → 미리보기 → 확인 창 → 꺼진 상태로 생김
    sp0=int(M.evaluate("Lux.exBal(app.S,1,'spot','tUSDT')"))
    M.click('[data-tab=new]');M.select_option('#nb-type','dca');M.fill('#nb-name','적립 1');M.fill('#nb-budget','300');M.fill('#nb-iv','14');M.fill('#nb-per','100');M.fill('#nb-tp','5')
    ok(M.is_visible('#nb-prev') and '14분마다' in txt(M,'#nb-prev'),'입력하면 바로 미리보기 문장: '+txt(M,'#nb-prev')[:60])
    M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dn');M.wait_for_timeout(300);ok(M.evaluate("(app.S.ex.bots||[]).length")==0,'확인 창에서 취소하면 만들어지지 않음')
    M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("document.querySelector('#toast').innerText.length>0");ok(M.evaluate("(app.S.ex.bots||[]).length")==0 and '15' in txt(M,'#toast'),'간격 14분(최소 15분 미만)은 거부: '+txt(M,'#toast'))
    M.fill('#nb-iv','15');M.click('#nb-go');M.wait_for_selector('#dlg[open]');ok('꺼진 상태' in txt(M,'#dm') and '300' in txt(M,'#dm'),'확인 창: 꺼진 상태로 생기고 예산이 옮겨진다고 안내');M.click('#dy')
    M.wait_for_selector('#list .bot');card=txt(M,'#list .bot')
    ok('적립 1' in card and '꺼짐' in card and '300' in card,'목록에 꺼진 봇 카드: '+card.replace('\n',' ')[:80])
    ok(int(M.evaluate("Lux.exBal(app.S,1,'spot','tUSDT')"))==sp0-300_000_000 and int(M.evaluate("Lux.botBal(app.S,1,'tUSDT')"))==300_000_000,'예산 300이 현물 → 봇 계정으로 이동')
    ok(M.is_visible('#list [data-act=on]') and M.is_visible('#list [data-act=detail]') and M.is_visible('#list [data-act=close]'),'켜기·상세·종료·정산 단추')
    # --- 켜기 → 체결(켠 즉시) → 이 탭에서 실행 중
    M.click('[data-tab=list]');M.click('#list [data-act=on]');M.wait_for_function("document.querySelectorAll('#list .bot')[0].dataset.st==='on'");
    M.wait_for_function("document.querySelector('#runst').dataset.state==='mine'",timeout=15000);ok('이 탭에서 실행 중' in txt(M,'#runst'),'켜진 봇이 있으면 "이 탭에서 실행 중"')
    M.wait_for_function("app.S.ex.bt.length>=1",timeout=20000);ok(M.evaluate("app.S.ex.bt[0].side")=='buy' and M.evaluate("app.S.ex.bt[0].px")==90000500000,'켠 즉시 첫 매수, 체결가는 받은 현재가 90,000.50')
    M.wait_for_function("document.querySelector('#list .bot').innerText.includes('1건')",timeout=10000);ok(True,'카드에 체결 1건')
    # 총 자산에 봇 계정
    M.goto(U+'main.html'+Q);M.wait_for_selector('#bx');M.wait_for_function("document.querySelector('#bu').innerText.includes('봇 1개')",timeout=10000)
    ok('200' in txt(M,'#bu') and 'BTC' in txt(M,'#bu'),'메인 총 자산 "봇 계정": '+txt(M,'#bx').replace('\n',' '))
    ok('켜진 봇 1개' in txt(M,'#t-bot'),'메인 타일에 켜진 봇 수')
    M.click('#t-bot');M.wait_for_url('**/bot.html*');M.wait_for_selector('#list .bot')
    # --- 상세: 체결 내역, 확정/평가 손익
    M.click('[data-tab=list]');M.click('#list [data-act=detail]');M.wait_for_selector('#d-fills');ok('#b' in M.url,'상세로 들어감(주소 #b번호)')
    ok('정기 매수' in M.query_selector_all('#d-fills tbody tr')[0].inner_text() and len(M.query_selector_all('#d-fills tbody tr'))==1,'체결 내역 표에 매수 1건·사유')
    ok(txt(M,'#d-real').replace('+','').replace('−','').startswith('0.00') or txt(M,'#d-real')=='0.00','판 게 없으니 확정손익 0')
    ok('−' in txt(M,'#d-unr') or '+' in txt(M,'#d-unr') or txt(M,'#d-unr').startswith('0'),'평가손익 표시: '+txt(M,'#d-unr'))
    setprice(92700.5)
    try:
        M.wait_for_function("document.querySelector('#d-unr').innerText.startsWith('+')",timeout=15000);ok(True,'가격이 오르면 평가손익이 (+)로 갱신: '+txt(M,'#d-unr'))
    except Exception:
        ok(False,'평가손익 갱신 안 됨: unr=%s ret=%s rpx=%s'%(txt(M,'#d-unr'),txt(M,'#d-ret'),txt(M,'#rpx')))
    ok('%' in txt(M,'#d-ret') and txt(M,'#d-ret').startswith('+'),'총 수익률 표시: '+txt(M,'#d-ret'))
    # --- 끄기
    M.click('#detail [data-act=off]');M.wait_for_function("document.querySelector('#detail .badge').innerText.includes('꺼짐')");ok(True,'끄기: 보유는 그대로')
    held=int(M.evaluate("Lux.botBal(app.S,1,'tBTC')"));ok(held>0,'끈 뒤에도 보유 BTC 그대로')
    # --- 종료·정산: 확인 창
    M.click('#detail [data-act=close]');M.wait_for_selector('#dlg[open]');dm=txt(M,'#dm')
    ok('전량 매도' in dm and '돌려보냅니다' in dm and '되돌릴 수 없' in dm,'정산 확인 창: 무엇이 일어나는지 안내')
    M.click('#dn');M.wait_for_timeout(300);ok(M.evaluate("app.S.ex.bots[0].st")=='off','정산 취소하면 그대로')
    sp1=int(M.evaluate("Lux.exBal(app.S,1,'spot','tUSDT')"))
    M.click('#detail [data-act=close]');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("document.querySelector('#detail .badge').innerText.includes('정산 완료')",timeout=10000)
    ok(M.evaluate("Lux.botBal(app.S,1,'tBTC')")==0 and M.evaluate("Lux.botBal(app.S,1,'tUSDT')")==0 and int(M.evaluate("Lux.exBal(app.S,1,'spot','tUSDT')"))>sp1,'정산: 봇 계정이 비고 시험 USDT가 현물로 돌아옴(수익 포함)')
    ok('종료 정산' in txt(M,'#d-fills') and not M.query_selector('#detail [data-act=on]'),'정산 체결이 내역에 남고 다시 켤 수 없음')
    ok(txt(M,'#d-tot').startswith('+') ,'정산 뒤 총 손익 (+): '+txt(M,'#d-tot')[:30]);setprice(90000.5)
    ok(M.evaluate("Lux.check(app.S)"),'check 통과')
    # --- 예산 소진
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.click('[data-tab=new]');M.wait_for_selector('#nb-go');M.click('[data-tab=new]');M.select_option('#nb-type','dca');M.fill('#nb-budget','100');M.fill('#nb-iv','15');M.fill('#nb-per','100');M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy')
    M.wait_for_selector('#list .bot[data-st=off]');M.click('[data-tab=list]');M.click('#list .bot[data-st=off] [data-act=on]');M.wait_for_function("document.querySelector('#list .bot[data-st=fin]')",timeout=20000)
    c=txt(M,'#list .bot[data-st=fin]');ok('예산을 다 썼습니다' in c and '끝남' in c,'예산 소진 이유가 카드에 보임: '+c.replace('\n',' ')[:90]);ok(not M.query_selector('#list .bot[data-st=fin] [data-act=on]'),'끝난 봇에는 켜기 단추 없음')
    M.click('[data-tab=list]');M.click('#list .bot[data-st=fin] [data-act=close]');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("!document.querySelector('#list .bot[data-st=fin]')",timeout=10000);ok(True,'정산하면 정산 완료로 바뀜')
    # --- 그리드 만들기와 체결(가격 경로)
    setprice(92000);M.click('[data-tab=new]');M.select_option('#nb-type','grid');M.fill('#nb-budget','500');M.fill('#nb-low','80000');M.fill('#nb-high','100000');M.fill('#nb-cells','4');M.fill('#nb-cell','100');M.fill('#nb-stop','70000')
    ok('칸 폭' in txt(M,'#nb-prev') and '손절' in txt(M,'#nb-prev'),'그리드 미리보기 문장');M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_selector('#list .bot[data-st=off]')
    M.click('[data-tab=list]');M.click('#list .bot[data-st=off] [data-act=on]');M.wait_for_function("document.querySelector('#list .bot[data-st=on]')");M.wait_for_timeout(3500)
    n0=M.evaluate("app.S.ex.bt.length");setprice(89000);M.wait_for_function(f"app.S.ex.bt.length>{n0}",timeout=15000)
    f=M.evaluate("app.S.ex.bt.at(-1)");ok(f['side']=='buy' and f['cell']==2 and f['px']==89000*10**6 and f['slip']==-1000*10**6,'그리드: 90k 경계 아래에서 칸3 매수, 칸 가격 차이 −1,000 기록')
    M.click('[data-tab=list]');M.click('#list .bot[data-st=on] [data-act=detail]');M.wait_for_selector('#d-fills');M.click('#d-fills tbody tr td:first-child');M.wait_for_selector('#d-fills tbody tr.xo');ok('칸3' in txt(M,'#d-fills') and '−1,000' in txt(M,'#d-fills'),'상세 표에 칸 번호·칸 가격 차이')
    M.click('[data-tab=list]');M.wait_for_selector('#list .bot')
    # --- 가격 없음: 시세 끊김 60초 이상
    MODE['v']='fail';t0=time.time();M.wait_for_function("document.querySelector('#list .bot[data-st=noprice]')",timeout=90000);ok(time.time()-t0>45,'시세를 60초 넘게 못 받으면 "가격 없음"으로 멈춤 (%.0f초 뒤)'%(time.time()-t0))
    c=txt(M,'#list .bot[data-st=noprice]');ok('가격 없음' in c and '직접 다시 켜세요' in c,'가격 없음 이유가 카드에 보임');ok('BTC 가격 없음' in txt(M,'#rpx'),'상태 띠에도 가격 오류')
    M.click('[data-tab=list]');M.click('#list .bot[data-st=noprice] [data-act=close]');M.wait_for_function("document.querySelector('#toast').innerText.includes('시세를 받지 못해')");ok('시세를 받지 못해' in txt(M,'#toast') and M.evaluate("app.S.ex.bots.filter(b=>b.st==='noprice').length")==1,'시세 없이는 정산을 막고 안내')
    setprice(90000.5);MODE['v']='ok';M.wait_for_function("document.querySelector('#px').innerText.includes('90,000.50')",timeout=15000)
    M.click('[data-tab=list]');M.click('#list .bot[data-st=noprice] [data-act=on]');M.wait_for_function("document.querySelector('#list .bot[data-st=on]')");ok(True,'시세가 돌아오면 사용자가 직접 다시 켬')
    # --- 관리자가 스위치를 끄면
    A.evaluate("app.run(s=>Lux.botSwitch(s,false),'')");M.wait_for_function("document.querySelector('#runst').dataset.state==='switch-off'",timeout=15000);ok('멈췄습니다' in txt(M,'#runst') and '체결하지 않습니다' in txt(M,'#list .bot[data-st=on]'),'스위치가 꺼지면 상태 띠와 봇 카드에 안내')
    n1=M.evaluate("app.S.ex.bt.length");setprice(84000);M.wait_for_timeout(4000);ok(M.evaluate("app.S.ex.bt.length")==n1,'스위치가 꺼진 동안은 체결 없음');setprice(90000.5)
    A.evaluate("app.run(s=>Lux.botSwitch(s,true),'')");M.wait_for_function("document.querySelector('#runst').dataset.state==='mine'",timeout=15000)
    # --- 탭 여러 개: 한 탭만 실행
    T1=pg();login(T1);T1.goto(U+'bot.html'+Q);T2=pg();login(T2);T2.goto(U+'bot.html'+Q)
    for P in(T1,T2):P.wait_for_function("document.querySelector('#runst').dataset.state!==''",timeout=15000)
    M.close();T1.wait_for_timeout(9000)
    st=[T1.evaluate("document.querySelector('#runst').dataset.state"),T2.evaluate("document.querySelector('#runst').dataset.state")];
    ok(sorted(st)==['mine','other'],'탭 2개: 한쪽은 "이 탭에서 실행 중", 다른 쪽은 "다른 탭에서 실행 중" → '+str(st))
    r1,r2=T1.evaluate("BotRun.runs"),T2.evaluate("BotRun.runs");ok((r1>0)!=(r2>0),f'실제로 tick을 넣은 탭은 하나뿐 (T1={r1}, T2={r2})')
    hold,other=(T1,T2) if st[0]=='mine' else (T2,T1)
    ok(hold.evaluate("BotRun.holder")==True and other.evaluate("BotRun.holder")==False,'잠금을 쥔 탭은 하나')
    ok(txt(other,'#runst').startswith('다른 탭'),'다른 탭 화면 문구: '+txt(other,'#runst'))
    # 같은 가격 시각에 대한 중복 체결 없음: 모든 체결의 (봇, 가격시각, 칸, 방향)이 서로 다름
    dup=other.evaluate("(()=>{const m=new Set();let d=0;for(const f of app.S.ex.bt){const k=[f.bot,f.tickAt,f.cell,f.side].join('|');if(m.has(k))d++;m.add(k)}return d})()");ok(dup==0,'같은 가격에서 두 번 체결된 건 없음')
    # 실행 탭을 닫으면 다른 탭이 이어받음
    ro=other.evaluate("BotRun.runs");hold.close();other.wait_for_function("document.querySelector('#runst').dataset.state==='mine'",timeout=20000);setprice(90500.5);other.wait_for_function(f"BotRun.runs>{ro}",timeout=15000);ok(True,'실행 탭을 닫으면 남은 탭이 이어받아 실행')
    # 비정상 종료(잠금이 오래 방치됨)도 이어받음
    other.evaluate("localStorage.setItem('lux_bot_lock',JSON.stringify({id:'ghost',at:Date.now()}))");other.wait_for_timeout(1500);ok(other.evaluate("BotRun.holder")==False,'다른 탭이 방금 갱신한 잠금은 존중함')
    other.evaluate("localStorage.setItem('lux_bot_lock',JSON.stringify({id:'ghost',at:Date.now()-60000}))");other.wait_for_function("BotRun.holder===true",timeout=15000);ok(True,'30초 넘게 갱신 없는 잠금(탭이 비정상 종료)은 이어받음')
    keys=other.evaluate("Object.keys(localStorage)");ok(all(k.startswith('lux_') for k in keys) and 'lux_bot_lock' in keys,'저장 키는 모두 lux_ ('+', '.join(keys)+')')
    # --- 회사 BTC 부족: 새 브라우저(새 저장소)에서
    cx2=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR');cx2.route('https://api.bybit.com/**',bybit)
    A2=cx2.new_page();admhelp.enter(A2,U);A2.wait_for_selector('#ml tr');F2=fund(cx2,A2,who=2);F2.close()
    A2.evaluate("app.run(s=>{for(const e of s.ex.led)if(e.who===0&&e.kind==='seed'&&e.asset==='tBTC')e.amt=1},'')");A2.wait_for_timeout(600)
    M2=cx2.new_page();M2.on('pageerror',lambda e:errs.append(str(e)));login(M2,'L002');M2.goto(U+'bot.html'+Q);M2.wait_for_selector('#tabs');M2.click('[data-tab=new]');M2.wait_for_selector('#nb-go');M2.select_option('#nb-type','dca');M2.fill('#nb-budget','200');M2.fill('#nb-iv','15');M2.fill('#nb-per','100');M2.click('#nb-go');M2.wait_for_selector('#dlg[open]');M2.click('#dy')
    M2.wait_for_selector('#list .bot[data-st=off]');M2.click('[data-tab=list]');M2.click('#list [data-act=on]');M2.wait_for_function("document.querySelector('#list .bot .why.dn')&&document.querySelector('#list .bot').innerText.includes('회사')",timeout=25000)
    ok('회사 보유 시험 BTC가 모자라' in txt(M2,'#list .bot') and M2.evaluate("app.S.ex.bt.length")==0,'회사 BTC 부족: 체결 없이 이유가 카드에 보임')
    M2.screenshot(path='/tmp/shots/bot_short.png',full_page=True);cx2.close()
    ok(len(errs)==0,'콘솔 오류 %d건 %s'%(len(errs),'; '.join(errs[:3])))
    other.close();A.close()
    b.close()
print('실패',bad,'건' if bad else '→ 전체 통과')
luxskip.finish(bad,skip)
