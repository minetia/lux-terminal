import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp, luxskip
# 관리자 화면 칸은 위쪽 메뉴(.msec) 뒤에 나뉘어 있다: 칸을 건드리기 전에 그 칸이 든 메뉴를 먼저 눌러 연다.
from playwright.sync_api import Page as _Pg
def _secwrap(n):
    o=getattr(_Pg,n)
    def f(self,sel,*a,**k):
        if isinstance(sel,str):
            if n=='wait_for_selector' and not k.get('state') and len(a)==0:
                try: o(self,sel,state='attached')
                except Exception: pass
            try: self.evaluate("s=>{const e=document.querySelector(s);const m=e&&e.closest('.msec');if(m&&m.hidden){const b=document.querySelector('#admenu button[data-sec=\"'+m.dataset.sec+'\"]');b&&b.click()}}",sel)
            except Exception: pass
        return o(self,sel,*a,**k)
    setattr(_Pg,n,f)
for _n in ('fill','click','select_option','check','uncheck','dblclick','press','type','focus','hover','wait_for_selector','set_input_files'): _secwrap(_n)
# ③ 화면: 프리셋은 조건만(10개) · 회원 익절·손절 칸 · 옮겨 담기 · 판단 기록 · 탭 잠금 · 탭이 돌아오면 바로 판정 (Bybit은 모의)
import re,json,math,time,os,sys
from playwright.sync_api import sync_playwright
U='http://localhost:8765/'
bad=0;skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;print('건너뜀(Bybit 막힘): '+m,flush=True);return
    print(('통과' if c else '실패')+': '+m,flush=True)
    if not c: bad+=1
PRICE={'v':90000.5};KL=[];SIGBARS={'on':False}
from datetime import datetime,timezone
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
def kline(route):
    u=route.request.url;KL.append(u)
    iv=re.search(r'interval=(\w+)',u).group(1)
    if iv=='60' and 'limit=400' in u and SIGBARS['on']:
        # 자동매매용 1시간 봉 400개: 마지막 확정 봉(끝에서 둘째)에서 롱 신호가 나오게 만든 모양 (주기 9봉)
        t0=int(time.time())//3600*3600;rows=[]
        for k in range(400):
            c=90000+2680*math.sin((399-k+7)*2*math.pi/9);rows.append([str((t0-k*3600)*1000),'%.2f'%(c-10),'%.2f'%(c+40),'%.2f'%(c-40),'%.2f'%c,'10','1'])
        route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':rows}}));return
    em=re.search(r'end=(\d+)',u);end=int(em.group(1)) if em else int(time.time()*1000)
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':mkbars(iv,end,1000)}}))
def tick(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1);px=PRICE['v'] if sym=='BTCUSDT' else 1.5
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':str(px),'price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
Q='?tick=1000&hb=1000&stale=4000'
os.makedirs('/tmp/shots',exist_ok=True)
VIS="e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0}"
OVL="""(()=>{const els=[...document.querySelectorAll('.tright :is(label,input,select,button,small,b,.mut,.bot,.fh,.ord-ph,#fa-sigtx)')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0});
const bad=[];for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i],b=els[j];if(a.contains(b)||b.contains(a))continue;const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1)bad.push((a.id||a.className||a.tagName)+' x '+(b.id||b.className||b.tagName))}
const out=els.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left<-1}).map(e=>e.id||e.className||e.tagName);
return{n:els.length,bad:bad.slice(0,5),out:out.slice(0,5),hs:document.documentElement.scrollWidth>innerWidth}})()"""
def chk(pg,name):
    r=pg.evaluate(OVL);ok(r['n']>3 and not r['hs'] and not r['bad'] and not r['out'],'%s: 가로 넘침 없음 · 겹침 없음 (검사한 칸 %d개) %s'%(name,r['n'],r if (r['bad'] or r['out'] or r['hs']) else ''))
TABS="[...document.querySelectorAll('#tabs [data-tab]')].map(b=>b.innerText.trim()).join()"
SEGS="[...document.querySelectorAll('#seg [data-seg]')].map(b=>b.innerText.trim()).join()"
VISBOTS="[...document.querySelectorAll('.tright .bot[data-bid]')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0}).length"
def run(pg,sel):
    pg.click(sel)
def fa_off(M):   # [끄기]: 포지션이 열려 있으면 [끄기만]/[끄고 청산]을 묻는다(12-24) → [끄기만]
    M.click('#fa-on');M.wait_for_timeout(300)
    if M.is_visible('#fa-offask'):M.click('#fa-off1')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':1280,'height':900},locale='ko-KR')
    cx.route('https://api.bybit.com/v5/market/kline*',kline);cx.route('https://api.bybit.com/v5/market/tickers*',tick)
    def _botall(route):   # 시험용: 화면은 btc-pon 통과 프리셋만 고르게 보여 주는데 지금 통과가 하나도 없다. 그 거름만 끄고(전부 통과로 본다) 나머지는 그대로 본다.
        r=route.fetch();b=r.text().replace("const presetPass=k=>{const pi=PRESET_INFO[k];return pi&&/통과/.test(pi.test)};","const presetPass=k=>!!PRESET_INFO[k];")
        route.fulfill(response=r,body=b)
    cx.route('**/bot.html*',_botall)
    errs=[];hosts=set()
    cx.on('request',lambda r:hosts.add(re.sub(r'^(https?://[^/]+).*',r'\1',r.url)))
    A=cx.new_page();A.on('pageerror',lambda e:errs.append('admin:'+str(e)))
    admhelp.enter(A,U);A.wait_for_selector('#ml tr');A.wait_for_function("document.querySelector('#fmax').value!==''")
    A.fill('#lmax','0');A.click('#lf button');A.wait_for_function("app.S.ex.cfg.dayMaxLux===0",timeout=15000)   # 변환 한도 저장 단추
    if not A.evaluate("app.S.ex.cfg.botOn"): A.click('#b-onb')   # 자동매매 전체 스위치 단추
    A.wait_for_function("app.S.ex.cfg.botOn===true",timeout=15000)
    admhelp.runk_def(A);A.evaluate("runK(s=>Lux.credit(s,1,2000000,'시험'),'')")   # 단추 없음: 회원에게 LUX 넣기
    A.wait_for_function("Lux.bal(app.S,1)>=2000000",timeout=15000)
    M=cx.new_page();M.on('pageerror',lambda e:errs.append('member:'+str(e)));M.on('dialog',lambda d:d.accept())   # [청산] 확인 창(12-24)은 확인
    M.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errs.append(m.text))
    M.goto(U+'login.html');M.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");M.goto(U+'main.html')
    M.wait_for_function("app.S&&app.S.ex")
    M.goto(U+'convert.html');M.wait_for_selector('#bal:not(:empty)')
    M.select_option('#cf','LUX');M.select_option('#ct','tUSDT');M.fill('#ca','2000000');M.click('#qb')
    M.wait_for_selector('#qbox:not([hidden])');M.click('#qgo');M.wait_for_selector('#cd[open]');M.click('#cy')   # 변환 화면 단추
    M.wait_for_function("Lux.exBal(app.S,1,'spot','tUSDT')>1000000000")
    # 꺼진 채로 현물 봇 하나를 만들어 둔다(선물이 켜지면 [현물 봇] 쪽에서 보여야 하고 [자동매매]에는 없어야 한다)
    M.goto(U+'bot.html'+Q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
    ok(M.evaluate("app.S.ex.cfg.futOn")==False,'꺼짐 상태로 시작')
    ok(M.evaluate(TABS)=='내 봇,만들기,상세' and M.evaluate("!document.querySelector('#seg')"),'꺼짐: 탭 셋 · [현물 봇]/[선물] 구분 없음')
    M.click('[data-tab=new]');M.wait_for_selector('#nb-go')
    M.fill('#nb-name','첫 봇');M.fill('#nb-budget','600');M.fill('#nb-per','100');M.fill('#nb-iv','30')
    M.click('#nb-go');M.wait_for_selector('#dlg[open]');M.click('#dy');M.wait_for_function("(app.S.ex.bots||[]).length==1")
    bid=M.evaluate("app.S.ex.bots[0].id")
    M.wait_for_selector('#bot-%d [data-act=on]'%bid,timeout=20000)
    M.evaluate("document.querySelector('#bot-%d [data-act=on]').click()"%bid)
    M.wait_for_function("app.S.ex.bt.length>=1",timeout=20000)
    # 선물 켜기 + 자금
    A.click('#f-onb')   # 선물 켜기 단추(배율·수수료 칸은 그대로)
    A.wait_for_function("app.S.ex.cfg.futOn===true",timeout=15000)
    A.fill('#fmax','10');A.fill('#ffee','0.080');A.click('#fcf button')
    A.wait_for_function("app.S.ex.cfg.maxLev===10&&app.S.ex.cfg.futFeeBp===80",timeout=15000)
    admhelp.xfer_s2f(cx,M,U,500)   # 이체 화면 단추(새 탭)
    M.wait_for_function("Lux.futBal(app.S,1)>=500000000",timeout=30000)
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)

    LS=lambda k:json.loads(M.evaluate("localStorage.getItem(%r)"%k))
    def gotofut(q=Q):
        M.goto(U+'bot.html'+q);M.wait_for_selector('#tabs');M.wait_for_function("LuxUI.price&&LuxUI.price()>0",timeout=15000)
        M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    def setfa(o):
        M.evaluate("o=>localStorage.setItem('lux_fauto',JSON.stringify(o))",o)
    gotofut();M.click('#tabs [data-tab=auto]');M.wait_for_selector('#fa-tp')
    # ---------- 1. 프리셋 칸 ----------
    opt=M.evaluate("[...document.querySelectorAll('#fa-pre option')].map(o=>o.textContent)")
    ok(len(opt)==10 and not any('undefined' in o or '배' in o for o in opt),'프리셋 고르는 칸 10개, undefined·배 없음: %s'%opt[:3])
    try: M.wait_for_function("document.querySelector('#fa-lev').value==='10'",timeout=8000)   # 첫 그리기가 끝나길 기다림
    except Exception: pass
    ok(M.input_value('#fa-tp')=='3' and M.input_value('#fa-sl')=='3' and M.input_value('#fa-lev')=='10','새 회원 기본: 익절 3 · 손절 3 · 배율 10(한도): %s %s %s'%(M.input_value('#fa-tp'),M.input_value('#fa-sl'),M.input_value('#fa-lev')))
    # ---------- 2. 옛 이름 회원: 안 깨지고 t1h로 읽고 tp·sl 옮겨 담기 ----------
    setfa({'who':1,'p':'t1h20','on':False,'mg':'100','lev':'10'});M.reload();M.wait_for_selector('#fa-tp')
    ok(M.input_value('#fa-pre')=='t1h' and M.input_value('#fa-tp')=='3' and M.input_value('#fa-sl')=='3','옛 이름 t1h20 → t1h, 익절·손절 3·3으로 옮겨 담김: %s %s %s'%(M.input_value('#fa-pre'),M.input_value('#fa-tp'),M.input_value('#fa-sl')))
    f=LS('lux_fauto');ok(f['p']=='t1h' and f['tp']=='3' and f['sl']=='3' and f['mg']=='100' and f['lev']=='10','옮겨 담은 값이 바로 저장됨: %s'%f)
    setfa({'who':1,'p':'ma1h','on':False,'mg':'100','lev':'5'});M.reload();M.wait_for_selector('#fa-tp')
    ok(M.input_value('#fa-pre')=='t1h' and M.input_value('#fa-tp')=='0' and M.input_value('#fa-sl')=='8','옛 이름 ma1h는 같은 조건 t1h로 읽힘, 익절·손절 0·8: %s %s'%(M.input_value('#fa-tp'),M.input_value('#fa-sl')))
    setfa({'who':1,'p':'ma15m','on':False,'mg':'100','lev':'5'});M.reload();M.wait_for_selector('#fa-tp')
    ok(M.input_value('#fa-pre') in M.evaluate("Object.keys(LuxSig.PRESETS)"),'옛 이름 ma15m도 열린다: '+M.input_value('#fa-pre'))
    # 두 번 옮겨 담지 않기: 회원이 비우고 다시 열어도 안 덮임
    setfa({'who':1,'p':'t1h20','on':False,'mg':'100','lev':'10'});M.reload();M.wait_for_selector('#fa-tp')
    M.fill('#fa-tp','');M.fill('#fa-sl','');M.reload();M.wait_for_selector('#fa-tp')
    f=LS('lux_fauto');ok(M.input_value('#fa-tp')=='' and M.input_value('#fa-sl')=='' and f['tp']=='' and f['sl']=='','회원이 비운 뒤 다시 열어도 3·3으로 안 덮인다: %r %r'%(f['tp'],f['sl']))
    # ---------- 3. 10배+ 손절 없음 경고, 켜기는 눌림 ----------
    ok(M.is_visible('#fa-slwarn'),'배율 10 · 손절 비움 → 경고 한 줄: '+M.inner_text('#fa-slwarn'))
    M.fill('#fa-sl','3');ok(not M.is_visible('#fa-slwarn'),'손절 3을 넣으면 경고가 사라진다')
    M.fill('#fa-sl','');M.fill('#fa-lev','9');ok(not M.is_visible('#fa-slwarn'),'배율 9면 경고 없음');M.fill('#fa-lev','10')
    M.click('#fa-on');M.wait_for_function("document.querySelector('#fa-on').innerText==='끄기'")
    ok(LS('lux_fauto')['on']==True and M.is_visible('#fa-slwarn'),'경고가 떠 있어도 켜기는 눌려 켜진다')
    fa_off(M);M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'")
    # ---------- 4. 프리셋을 바꿔도 회원 값은 그대로 ----------
    M.fill('#fa-lev','7');M.fill('#fa-tp','5');M.fill('#fa-sl','2');M.fill('#fa-mg','123')
    for pr in ['srv_stk','t1h_tr','t1h']:
        M.select_option('#fa-pre',pr)
        v=(M.input_value('#fa-lev'),M.input_value('#fa-tp'),M.input_value('#fa-sl'),M.input_value('#fa-mg'));f=LS('lux_fauto')
        ok(v==('7','5','2','123') and (f['lev'],f['tp'],f['sl'],f['mg'])==('7','5','2','123') and f['p']==pr,'프리셋 %s로 바꿔도 배율·익절·손절·증거금 그대로(화면·저장): %s'%(pr,v))
    M.fill('#fa-lev','10');M.fill('#fa-tp','3');M.fill('#fa-sl','3');M.fill('#fa-mg','100');M.select_option('#fa-pre','t1h')
    M.fill('#fa-tp','abc');M.click('#fa-on');ok(M.evaluate("!document.querySelector('#fa-err').hidden")and M.input_value('#fa-pre')!=None,'익절 칸에 글자를 넣으면 켜지지 않고 까닭이 보인다: '+M.inner_text('#fa-err'));M.fill('#fa-tp','3')
    # ---------- 5. 판단 기록: 건너뜀 한 줄, 같은 신호 되풀이 안 쌓임, 새로고침 뒤에도 남음 ----------
    M.evaluate("LuxFLog.clear()");SIGBARS['on']=True
    M.click('#tabs [data-tab=order]');M.fill('#o-margin','100');M.fill('#o-lev','5');M.fill('#o-sl','0');M.click('#o-long')
    M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===1",timeout=15000)
    M.click('#tabs [data-tab=auto]');M.click('#fa-on')
    M.wait_for_function("LuxFLog.count()>=1",timeout=25000)
    time.sleep(4.5)
    rs=M.evaluate("LuxFLog.rows(50)")
    ok(len(rs)==1 and rs[0]['act']=='skip' and rs[0]['pre']=='t1h','손으로 연 포지션이 있어 건너뜀 한 줄만 쌓임(되풀이 확인 4초 뒤에도 1줄): %s'%[(r['act'],r['why'][:20]) for r in rs])
    M.click('#ftabs [data-ft=flog]');M.wait_for_selector('#fd-log')
    ok(M.evaluate("document.querySelectorAll('#fd-log tbody tr:not(.none)').length")==1 and '진입하지 않음' in M.inner_text('#fd-log'),'[자동 상세] 판단 기록 표에 건너뜀 한 줄: '+M.inner_text('#fd-log tbody').replace('\n',' | ')[:120])
    M.reload();M.wait_for_selector('#ftabs [data-ft=flog]');M.click('#ftabs [data-ft=flog]');M.wait_for_selector('#fd-log')
    ok(M.evaluate("LuxFLog.count()")==1 and M.evaluate("document.querySelectorAll('#fd-log tbody tr:not(.none)').length")==1,'새로고침 뒤에도 판단 기록이 남는다 (저장 키 lux_fsig)')
    M.click('#tabs [data-tab=auto]');ok(rs[0]['why'][:6] in M.inner_text('#fa-sigtx') and '진입하지 않음' in M.inner_text('#fa-sigtx'),'마지막 신호 칸이 그 신호의 첫 판단(건너뜀)을 보여 준다: '+M.inner_text('#fa-sigtx').replace(chr(10),' / '))
    fa_off(M);M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'")
    M.click('#tabs [data-tab=order]');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    # ---------- 6. 진입 한 줄 ----------
    M.evaluate("LuxFLog.clear()");M.reload();M.wait_for_selector('#tabs');M.click('#tabs [data-tab=auto]');M.wait_for_selector('#fa-on')
    M.click('#fa-on');M.wait_for_function("app.S.ex.pos.some(p=>p.st==='open'&&p.auto)",timeout=25000)
    M.wait_for_function("LuxFLog.count()>=1");time.sleep(3.5)
    rs=M.evaluate("LuxFLog.rows(50)")
    ok(len(rs)==1 and rs[0]['act']=='enter' and rs[0]['side']==1,'자동 진입 한 줄(롱), 되풀이 확인은 안 쌓임: %s'%[(r['act'],r['side']) for r in rs])
    M.click('#ftabs [data-ft=flog]');M.wait_for_selector('#fd-log')
    ok('진입' in M.inner_text('#fd-log tbody') and 'KST' in M.inner_text('#fd-log thead'),'판단 기록 표에 진입이 보인다: '+M.inner_text('#fd-log tbody').replace('\n',' | ')[:100])
    ok(M.evaluate("(()=>{const c=[...document.querySelectorAll('#fd-set b')].map(b=>b.innerText).join('|');return !c.includes('undefined')&&!c.includes('NaN')})()"),'[자동 상세] 설정값에 undefined·NaN 없음')
    M.reload();M.wait_for_selector('#ftabs [data-ft=flog]');M.click('#ftabs [data-ft=flog]');M.wait_for_selector('#fd-log');ok(M.evaluate("LuxFLog.count()")==1,'새로고침 뒤 진입 기록도 남는다')
    M.click('#tabs [data-tab=auto]');ok('이 탭이 열려 있어야 돌아요' in M.inner_text('#fa-sigbox'),'켜짐 옆에 "이 탭이 열려 있어야 돌아요" 한 줄')
    # ---------- 7. 탭 둘: 한 탭만 돈다 ----------
    M2=cx.new_page();M2.on('pageerror',lambda e:errs.append('m2:'+str(e)))
    M2.goto(U+'login.html');M2.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");M2.goto(U+'main.html')
    M2.goto(U+'bot.html'+Q);M2.wait_for_selector('#fa-on',state='attached',timeout=20000);M2.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    M2.click('#tabs [data-tab=auto]');M2.wait_for_selector('#fa-on')
    ok(M2.inner_text('#fa-on')=='끄기' and M.inner_text('#fa-on')=='끄기','두 탭 모두 자동매매 켜짐')
    CNT="()=>{if(!window.__cnt){window.__cnt=0;const o=Lux.futSig;Lux.futSig=function(){window.__cnt++;return o.apply(this,arguments)}}return window.__cnt}"
    M.evaluate(CNT);M2.evaluate(CNT);M2.bring_to_front()
    # 고정 대기 대신 한쪽이라도 실제로 판정할 때까지 기다린다.
    # faStep은 시세·캔들이 아직 없으면 futSig까지 못 가므로 9초로는 둘 다 0이 나올 수 있었다.
    c1=c2=0
    for _ in range(40):
        time.sleep(1)
        c1=M.evaluate("window.__cnt");c2=M2.evaluate("window.__cnt")
        if c1+c2>0: break
    time.sleep(6)   # 한쪽이 돈 뒤, 다른 쪽도 돌 틈을 준다(잠금이 샜다면 여기서 드러난다)
    c1=M.evaluate("window.__cnt");c2=M2.evaluate("window.__cnt")
    ok(c1+c2>0,'두 탭 중 한쪽이라도 판정했다(잠금이 아예 멈추지 않았다): 탭1=%d 탭2=%d'%(c1,c2))
    ok((c1>0)!=(c2>0),'판정(futSig)은 한 탭에서만: 탭1=%d 탭2=%d'%(c1,c2))
    ok(M2.evaluate("document.querySelector('#fa-tabnote')&&document.querySelector('#fa-tabnote').innerText").find('다른 탭')>=0 or M.evaluate("document.querySelector('#fa-tabnote').innerText").find('다른 탭')>=0,'안 도는 탭에는 "다른 탭이 돌리고 있어요" 표시')
    # ---------- 7b. 보이게 된 탭이 잠금을 가져온다 ----------
    SETV="s=>{Object.defineProperty(document,'visibilityState',{get:()=>s,configurable:true});Object.defineProperty(document,'hidden',{get:()=>s==='hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'))}"
    def show(pg):
        pg.bring_to_front();pg.evaluate(SETV,'visible')   # 진짜로도 앞으로 가져온다(뒤에 있는 탭은 크롬이 타이머를 늦춘다)
    def cnt(pg): return pg.evaluate("window.__cnt")
    def nap(sec):
        # 시험 브라우저는 CDP로 건드리지 않는 탭의 타이머를 멈춰 세우므로, 기다리는 동안 두 탭을 다 가볍게 건드려 둘 다 살아 있게 한다
        t=time.time()
        while time.time()-t<sec:
            for x in PG: x.evaluate("1")
            time.sleep(.3)
    def waitgrow(pg,c0,t=40):
        end=time.time()+t
        while time.time()<end:
            for x in PG: x.evaluate("1")
            if pg.evaluate("window.__cnt")>c0: return True
            time.sleep(.3)
        return False
    def waitfor(pg,expr,t=40):
        end=time.time()+t
        while time.time()<end:
            for x in PG: x.evaluate("1")
            if pg.evaluate(expr): return True
            time.sleep(.3)
        raise Exception('시간 초과: '+expr)
    def lockmine(pg): return pg.evaluate("BotRun.lockInfo().mine")
    PG=[M,M2]
    hold=0 if lockmine(M) else 1   # 탭을 앞으로 가져올 때(bring_to_front) 잠금이 옮겨 갔을 수 있어 잠금 쥔 탭을 직접 본다
    TA=PG[hold];TB=PG[1-hold]   # TA: 돌고 있던 탭
    ok(lockmine(TA) and not lockmine(TB),'(준비) 지금 잠금은 탭A가 쥐고 돈다: A=%d B=%d'%(cnt(TA),cnt(TB)))
    # (가) 탭A가 돌던 중 탭B가 보이게 됨 → 그 뒤로는 탭B만
    TA.evaluate(SETV,'hidden');show(TB)
    b0=cnt(TB);got=waitgrow(TB,b0,40)
    ok(got and lockmine(TB) and not lockmine(TA),'탭B가 보이게 되자 잠금이 탭B로 넘어가고 탭B가 판정한다 (B %d→%d)'%(b0,cnt(TB)))
    a0=cnt(TA);b1=cnt(TB);nap(6.5);a1=cnt(TA);gb=waitgrow(TB,b1,40)
    ok(a1==a0 and gb,'넘어간 뒤 6.5초: 탭A 판단 수 그대로(%d→%d), 탭B는 계속(%d→%d)'%(a0,a1,b1,cnt(TB)))
    ok('다른 탭' in TA.inner_text('#fa-tabnote'),'잠금을 잃은 탭A에 "다른 탭이 돌리고 있어요" 표시: '+TA.inner_text('#fa-tabnote'))
    # (나) 탭A로 다시 돌아옴 → 탭A만 (HOLD 4초가 지난 뒤여야 넘어간다: 맞붙어 깜빡이지 않게)
    TB.evaluate(SETV,'hidden');show(TA)
    a0=cnt(TA);got=waitgrow(TA,a0,40)
    ok(got and lockmine(TA) and not lockmine(TB),'탭A로 돌아오자 잠금이 탭A로 돌아와 탭A가 판정한다 (A %d→%d)'%(a0,cnt(TA)))
    b0=cnt(TB);a1=cnt(TA);nap(6.5);b2=cnt(TB);ga=waitgrow(TA,a1,40)
    ok(b2==b0 and ga,'돌아온 뒤 6.5초: 탭B 판단 수 그대로(%d→%d), 탭A는 계속(%d→%d)'%(b0,b2,a1,cnt(TA)))
    # 둘 다 보여도(나란히) 깜빡이지 않는다: 둘 다 visible → 새로 요청이 없으니 잠금은 그대로
    show(TB);time.sleep(.5);show(TA)
    for _ in range(40):
        if lockmine(TA) or lockmine(TB): break
        time.sleep(.25)
    L=[TA.evaluate("BotRun.lockInfo().id"),TB.evaluate("BotRun.lockInfo().id")];nap(2.5)
    sw=0
    for _ in range(12):
        time.sleep(.5);x=TA.evaluate("BotRun.lockInfo().id")
        if x!=L[0]: sw+=1;L[0]=x
    ok(sw<=1,'둘 다 보이는 동안 잠금이 서로 뺏고 뺏기지 않는다(12번 보는 동안 바뀐 횟수 %d)'%sw)
    # 보이는 탭이 하나도 없어도 마지막 임자가 계속 돈다
    TA.evaluate(SETV,'hidden');TB.evaluate(SETV,'hidden')
    same=0;last=None
    for _ in range(120):   # 잠금이 한 탭에 자리 잡을 때까지(앞선 요청이 처리되는 중이면 기다린다): 요청 없음 + 임자 3번 연속 같음
        cur_=(lockmine(TA),lockmine(TB),TA.evaluate("localStorage.getItem('lux_bot_claim')"))
        same=same+1 if cur_==last and cur_[0]!=cur_[1] and cur_[2] is None else 0;last=cur_
        if same>=3: break
        time.sleep(.5)
    HA=TA if lockmine(TA) else TB;HB=TB if HA is TA else TA
    h0=cnt(HA);g0=cnt(HB);nap(6.5);g1=cnt(HB);got=waitgrow(HA,h0,30)
    ok(got and g1==g0 and (lockmine(HA)),'보이는 탭이 없을 때: 마지막 임자 탭만 계속 돈다 (임자 %d→%d, 다른 탭 %d→%d)'%(h0,cnt(HA),g0,cnt(HB)))
    # 이후 시험은 임자를 TA/TB로 다시 잡는다
    TA,TB=HA,HB
    # (다) 걸음 도중에는 넘기지 않는다: 임자 탭의 판정을 3초 붙들어 두고 그 사이 상대가 보이게 된다
    show(TA)
    TA.evaluate("(()=>{if(!window.__slowrun){const o=app.run;window.__slowrun=1;window.__inflight=0;app.run=async function(f,m){if(window.__slow&&String(f).includes('futSig')){window.__slow=false;window.__inflight=1;await new Promise(r=>setTimeout(r,3500));try{return await o.call(app,f,m)}finally{window.__inflight=0}}return o.call(app,f,m)}}window.__slow=true})()")
    waitfor(TA,"window.__inflight===1",40)
    TA.evaluate(SETV,'hidden');show(TB);b0=cnt(TB);nap(1.2)
    mid=TA.evaluate("window.__inflight")==1 and lockmine(TA) and cnt(TB)==b0
    ok(mid,'걸음 진행 중(A)에는 탭B가 보이게 돼도 잠금이 안 넘어가고 B는 판정하지 않는다')
    waitfor(TA,"window.__inflight===0",15)
    a_after=cnt(TA);got=waitgrow(TB,b0,30)
    ok(got and lockmine(TB) and not lockmine(TA),'걸음이 끝나자 잠금이 탭B로 넘어가고 B가 판정한다 (A %d, B %d→%d)'%(cnt(TA),b0,cnt(TB)))
    ok(cnt(TA)==a_after,'끝난 뒤 탭A는 더 판정하지 않는다')
    TA,TB=TB,TA   # 이제 TA = 새 임자
    # (라) 캔들을 기다리는 사이 잠금이 넘어가면 그 걸음은 건너뛴다(판단 직전 재확인)
    show(TA)
    TA.evaluate("(()=>{if(!window.__slowbars){const o=window.faBars;window.__slowbars=1;window.__inbars=0;window.faBars=async function(tf){if(window.__slowb){window.__slowb=false;window.__inbars=1;await new Promise(r=>setTimeout(r,8000));window.__inbars=0}return o.call(this,tf)}}window.__slowb=true;fc.at=0})()")
    waitfor(TA,"window.__inbars===1",40)
    a0=cnt(TA);TA.evaluate(SETV,'hidden');show(TB);b0=cnt(TB)
    waitfor(TA,"window.__inbars===0",15);nap(1.5)
    ok(cnt(TA)==a0,'캔들을 기다리는 사이 잠금을 넘겼으면 그 걸음은 판정하지 않는다 (A %d→%d)'%(a0,cnt(TA)))
    ok(waitgrow(TB,b0,30),'그리고 탭B가 이어서 판정한다')
    M2.close()
    M.wait_for_function("(()=>{const l=BotRun.lockInfo();return l.mine||l.stale||l.id==null})()",timeout=15000)   # 닫힌 탭의 잠금이 풀리거나 오래될 때까지(다음 구역은 확인 주기가 60초라 한 번 놓치면 오래 걸린다)
    # ---------- 8. 숨김 → 보임: 바로 판정 + "늦게 봄" ----------
    fa_off(M);M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'")
    M.click('#tabs [data-tab=order]');M.click('#o-close')   # 청산 단추
    M.wait_for_function("app.S.ex.pos.filter(p=>p.st==='open').length===0",timeout=15000)
    M.evaluate("LuxFLog.clear()");SIGBARS['on']=False
    gotofut('?tick=60000&hb=1000&stale=4000');M.click('#tabs [data-tab=auto]');M.wait_for_selector('#fa-on');M.evaluate(CNT)
    # faStep은 시세가 아직 없으면 futSig까지 못 간다. 켜기 전에 시세가 들어온 것을 보고 누른다.
    M.wait_for_function("(()=>{const p=LuxUI.priceInfo();return !!(p&&p.px&&p.at)})()",timeout=25000)
    # 켜기를 누른 순간 앞 화면의 탭 잠금이 안 풀렸으면 그 걸음을 건너뛰고 다음은 60초 뒤다 → 잠금을 얻은 뒤 누른다(12-26)
    for _ in range(60):
        if M.evaluate("BotRun.own()"):break
        time.sleep(.5)
    M.click('#fa-on')
    M.wait_for_function("window.__cnt>=1",timeout=30000);time.sleep(1);c0=M.evaluate("window.__cnt");time.sleep(1)
    ok(M.evaluate("window.__cnt")==c0,'확인 주기를 60초로 늘린 탭: 1초 사이엔 판정이 더 없다 (%d→%d)'%(c0,M.evaluate("window.__cnt")))
    SIGBARS['on']=True
    VIS="s=>{Object.defineProperty(document,'visibilityState',{get:()=>s,configurable:true});Object.defineProperty(document,'hidden',{get:()=>s==='hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'))}"
    M.evaluate(VIS,'hidden');time.sleep(2.5);t0=time.time();M.evaluate(VIS,'visible')
    try: M.wait_for_function("window.__cnt>%d"%c0,timeout=6000);hit=True
    except Exception: hit=False
    ok(hit and time.time()-t0<6,'숨겼다 보이게 하면 다음 주기(60초)를 기다리지 않고 바로 판정한다 (%.1f초)'%(time.time()-t0))
    M.wait_for_function("LuxFLog.count()>=1",timeout=15000)
    r0=M.evaluate("LuxFLog.rows(1)[0]")
    ok('탭이 뒤에 있어 늦게 봄' in (r0.get('note') or ''),'뒤에 있는 동안 나온 신호는 판단 기록에 "탭이 뒤에 있어 늦게 봄": %s'%r0)
    M.click('#ftabs [data-ft=flog]');M.wait_for_selector('#fd-log');M.click('#fd-log tbody tr td:first-child');M.wait_for_selector('#fd-log tbody tr.xo');ok('늦게 봄' in M.inner_text('#fd-log tbody'),'표에도 "늦게 봄"이 보인다')
    M.evaluate(VIS,'visible')
    chk(M,'PC [자동 상세]');M.screenshot(path='/tmp/shots/pre_pc.png',full_page=True)
    M.set_viewport_size({'width':390,'height':844});time.sleep(.6)
    chk(M,'폰 [자동 상세]');M.screenshot(path='/tmp/shots/pre_phone.png',full_page=True)
    M.click('#tabs [data-tab=auto]');time.sleep(.4);chk(M,'폰 [자동매매]')
    ok(M.evaluate("document.documentElement.scrollWidth<=innerWidth"),'폰 폭: 가로 넘침 없음')
    M.set_viewport_size({'width':1280,'height':900})
    fa_off(M);M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'")
    # ---------- 8b. ftStep(강제청산·익절·손절 감시)도 잠금 임자 탭만 돈다 ----------
    gotofut();M.click('#tabs [data-tab=order]');M.wait_for_selector('#o-pos',state='attached')
    M3=cx.new_page();M3.on('pageerror',lambda e:errs.append('m3:'+str(e)))
    M3.goto(U+'login.html');M3.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");M3.goto(U+'main.html')
    M3.goto(U+'bot.html'+Q);M3.wait_for_selector('#tabs');M3.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    M3.click('#tabs [data-tab=order]');M3.wait_for_selector('#o-pos',state='attached')
    FT="()=>{if(!window.__ft){window.__ft=0;const o=Lux.futTick;Lux.futTick=function(){window.__ft++;return o.apply(this,arguments)}}return window.__ft}"
    def ft(pg): return pg.evaluate("window.__ft")
    M.evaluate(FT);M3.evaluate(FT);PG=[M,M3]
    def settle():
        # 잠금이 한 탭에 자리 잡을 때까지(요청이 없고 임자가 둘 중 하나)
        same=0;last=None
        for _ in range(120):
            c_=(lockmine(M),lockmine(M3),M.evaluate("localStorage.getItem('lux_bot_claim')"))
            same=same+1 if c_==last and c_[0]!=c_[1] and c_[2] is None else 0;last=c_
            if same>=3: break
            time.sleep(.4)
        return (M,M3) if lockmine(M) else (M3,M)
    def openpos(lev,sl):
        # 이미 열린 포지션이 있으면 주문 칸이 숨겨지고 엔진도 두 번째 진입을 거절한다. 옛 시험은 이때 거절당한 채 열린 포지션을 그대로 썼다
        if not M.evaluate("app.S.ex.pos.some(p=>p.st==='open')"):
            M.click('#tabs [data-tab=order]');M.fill('#o-margin','100');M.fill('#o-lev',str(lev));M.fill('#o-sl',str(sl));M.fill('#o-tp','0');M.click('#o-long')   # 주문 화면 단추
        for x in (M,M3): waitfor(x,"app.S.ex.pos.some(p=>p.st==='open')",30)
    def lastpos(pg): return pg.evaluate("(()=>{const l=app.S.ex.pos;const p=l[l.length-1];return p?{id:p.id,st:p.st,why:p.why}:null})()")
    def ledcount(pg,pid): return pg.evaluate("(id)=>({pnl:app.S.ex.led.filter(e=>e.acct==='fut'&&e.fut===id&&e.kind==='pnl').length,back:app.S.ex.led.filter(e=>e.acct==='fut'&&e.fut===id&&e.kind==='margin'&&e.amt>0).length,all:app.S.ex.pos.filter(p=>p.id===id).length,open:app.S.ex.pos.filter(p=>p.st==='open').length})",pid)
    def wprice(v):
        PRICE['v']=v;waitfor(M,"Math.abs(LuxUI.price()/1e6-%s)<1"%v,30);waitfor(M3,"Math.abs(LuxUI.price()/1e6-%s)<1"%v,30)
    wprice(90000.5)
    HOLD_,OTH_=settle()
    ok(lockmine(HOLD_) and not lockmine(OTH_),'(준비) 잠금 임자 하나: 임자=%s'%('M' if HOLD_ is M else 'M3'))
    # (1) 손절가에 닿으면 청산은 한 번, 장부 한 줄
    f0,g0=ft(HOLD_),ft(OTH_)
    openpos(10,3);pid=lastpos(M)['id']
    # 잠금을 잃은 탭의 보여 주기: 시세가 움직이면 미실현손익 글자가 따라 바뀐다(판정은 안 돌아도)
    u0=OTH_.inner_text('#op-up') if OTH_.query_selector('#op-up') else ''
    wprice(89000);waitfor(OTH_,"document.querySelector('#op-up')&&document.querySelector('#op-up').innerText!==%s"%json.dumps(u0),30)
    ok(OTH_.inner_text('#op-up')!=u0 and ft(OTH_)==g0,'잠금 없는 탭도 열린 포지션 미실현손익이 시세를 따라 바뀐다(보여 주기), 판정은 0번: %s → %s, futTick %d→%d'%(u0,OTH_.inner_text('#op-up'),g0,ft(OTH_)))
    wprice(86000)
    for x in PG: waitfor(x,"app.S.ex.pos.every(p=>p.st!=='open')",40)
    nap(3)
    lc=[ledcount(x,pid) for x in PG]
    ok(all(c['pnl']==1 and c['back']==1 and c['all']==1 and c['open']==0 for c in lc) and lastpos(M)['why']=='SL' and lastpos(M3)['why']=='SL','손절: 두 탭 모두 청산 1번 · 장부(손익 1줄·증거금 반환 1줄) · 사유 SL: %s'%lc)
    ok(ft(HOLD_)>f0 and ft(OTH_)==g0,'손절 감시(futTick)는 잠금 임자 탭만: 임자 %d→%d, 다른 탭 %d→%d'%(f0,ft(HOLD_),g0,ft(OTH_)))
    # (2) 강제청산도 한 번
    wprice(90000.5);f0,g0=ft(HOLD_),ft(OTH_)
    openpos(10,0);pid=lastpos(M)["id"];wprice(70000)
    for x in PG: waitfor(x,"app.S.ex.pos.every(p=>p.st!=='open')",40)
    nap(3);lc=[ledcount(x,pid) for x in PG]
    ok(all(c['pnl']==1 and c['back']==1 and c['all']==1 for c in lc) and lastpos(M)['why']=='강제청산','강제청산: 청산 1번 · 장부 한 줄 · 사유 강제청산: %s %s'%(lc,lastpos(M)))
    ok(ft(OTH_)==g0 and ft(HOLD_)>f0,'강제청산 감시도 임자 탭만: 임자 %d→%d, 다른 탭 %d→%d'%(f0,ft(HOLD_),g0,ft(OTH_)))
    # (3) 보이는 탭이 하나도 없어도 마지막 임자가 손절을 돌린다
    wprice(90000.5)
    for x in PG: x.evaluate(SETV,'hidden')
    HOLD_,OTH_=settle();f0,g0=ft(HOLD_),ft(OTH_)
    openpos(10,3);pid=lastpos(M)['id'];wprice(86000)
    for x in PG: waitfor(x,"app.S.ex.pos.every(p=>p.st!=='open')",40)
    nap(3);lc=[ledcount(x,pid) for x in PG]
    ok(all(c['pnl']==1 and c['back']==1 and c['all']==1 for c in lc) and lastpos(M)['why']=='SL','보이는 탭이 없어도 손절이 돈다: 청산 1번 · 장부 한 줄 · SL: %s'%lc)
    ok(ft(HOLD_)>f0 and ft(OTH_)==g0,'그때도 마지막 임자만 감시한다: 임자 %d→%d, 다른 탭 %d→%d'%(f0,ft(HOLD_),g0,ft(OTH_)))
    for x in PG: x.evaluate(SETV,'visible')
    wprice(90000.5);M3.close();PG=[M];M.bring_to_front()
    gotofut()
    # ---------- 9. 관리자 학습기: 지금 값은 lux_fauto(옮겨 담은 값 포함)에서만 읽는다 ----------
    WAITPRE="document.querySelector('#tn-pre').innerText.includes('증거금')"
    def adm(o,clear=False):
        if clear: A.evaluate("LuxTuner.clear()")
        if o is not None: setfa(o)
        admhelp.reload(A,U);A.wait_for_function(WAITPRE,timeout=20000)
    def pre():
        return A.evaluate("(()=>{const p=tnPre();return{name:p.name,mg:p.mg,lev:p.lev,tp:p.tp,sl:p.sl,dflt:p.dflt,c:[p.cfg.lev,p.cfg.tp,p.cfg.sl,p.cfg.mg]}})()"),A.inner_text('#tn-pre')
    adm({'who':1,'p':'t1h20','on':False,'mg':'100','lev':'10'});P,tx=pre()
    ok(P['name']=='t1h' and P['mg']==100 and P['lev']==10 and P['tp']==3 and P['sl']==3 and P['c']==[P['lev'],3,3,100] and 'NaN' not in tx,'옛 이름 t1h20 회원 → t1h 조건 · 증거금 100 · %d배 · 익절 3 · 손절 3 (cfg도 같은 값): %s %s'%(P['lev'],P['c'],tx))
    ok('t1h' in tx and '10배' in tx and '증거금 100' in tx and '익절 3%' in tx and '손절 3%' in tx and '기본값 사용' not in tx,'화면 줄이 lux_fauto와 같다: '+tx)
    adm({'who':1,'p':'ma1h','on':False,'mg':'250','lev':'5'});P,tx=pre()
    ok(P['name']=='t1h' and P['lev']==5 and P['tp']==0 and P['sl']==8 and P['c']==[5,0,8,250] and '익절 없음' in tx and '손절 8%' in tx,'옛 이름 ma1h 회원 → 5배 · 익절 0(없음) · 손절 8: %s %s'%(P['c'],tx))
    adm({'who':1,'p':'t1h','on':False,'mg':'100','lev':'10','tp':'3','sl':''});P,tx=pre()
    ok(P['sl']==0 and P['tp']==3 and P['c']==[10,3,0,100] and '손절 없음' in tx,'회원이 손절을 비우면 학습기 지금 값 손절도 0(없음): %s %s'%(P['c'],tx))
    adm({'who':1,'p':'t1h','on':False,'mg':'100','lev':'10','tp':'3','sl':'3'})
    fa=json.loads(A.evaluate("localStorage.getItem('lux_fauto')"));P,tx=pre()
    ok(P['c']==[int(fa['lev']),float(fa['tp']),float(fa['sl']),float(fa['mg'])],'화면 지금 값 = lux_fauto 그대로: %s / %s'%(P['c'],fa))
    adm({'who':1,'p':'zzz','on':False,'mg':'1','lev':'1'});P,tx=pre()
    ok('NaN' not in tx and P['name']=='srv' and P['dflt'] and '기본값 사용' in tx and P['c']==[10,3,3,1000],'망가진 값이면 srv + 기본값 사용(증거금 1000·한도 10배·3·3): %s %s'%(P['c'],tx))
    # ---- 학습기 줄 지문: 옛 이름 줄 ↔ 새 이름 줄 ----
    adm({'who':1,'p':'t1h','on':False,'mg':'100','lev':'10','tp':'3','sl':'3'},clear=True)
    A.wait_for_function("document.getElementById('tn').dataset.st==='idle'&&LuxTuner.load().hist.length>=1",timeout=90000)
    h=A.evaluate("LuxTuner.load().hist");ok(len(h)==1 and h[0]['pre']['name']=='t1h','오늘 줄이 새 이름 t1h로 적혔다: %s'%h[0].get('pre'))
    old=A.evaluate("""(()=>{const st=LuxTuner.load(),r=JSON.parse(JSON.stringify(st.hist[0]));const nf=r.fp;r.pre.name='t1h20';r.fp=LuxTuner.fpOf(LuxTuner.fpIn(r),true);st.hist[0]=r;LuxTuner.save(st);return{nf,of:r.fp}})()""")
    ok(old['nf']!=old['of'],'옛 이름 줄은 옛 글자로 셈한 지문이 새 이름 지문과 글자가 다르다(시험이 의미 있다)')
    admhelp.reload(A,U);A.wait_for_function("document.getElementById('tn').dataset.st==='idle'&&document.querySelector('#tn-msg').innerText!==''",timeout=30000)
    h=A.evaluate("LuxTuner.load().hist");msg=A.inner_text('#tn-msg')
    ok('이미' in msg and '지문 다름' not in A.inner_text('#tn') and len(h)==1 and h[0]['fp']==old['of'] and h[0]['pre']['name']=='t1h20','옛 이름 오늘 줄이 있는 채로 다시 열면 "이미 있음", 지문 다름 없음, 줄 1개·안 덮임: %s'%msg)
    fl=A.evaluate("""(()=>{const st=LuxTuner.load(),r=JSON.parse(JSON.stringify(st.hist[0]));r.pre.name='t1h';r.fp=LuxTuner.fpOf(LuxTuner.fpIn(r));const x=LuxTuner.fill(st,r);return{ok:x.ok,status:x.status,n:x.state.hist.length,name:x.state.hist[0].pre.name,fp:x.state.hist[0].fp}})()""")
    ok(fl['ok'] and fl['status']=='이미 있음' and fl['n']==1 and fl['name']=='t1h20' and fl['fp']==old['of'],'새 이름으로 적히는 줄을 넣어도 "이미 있음"(지문 다름 아님), 안 덮임: %s'%fl)
    pj=A.evaluate("""(()=>{const st=LuxTuner.load(),r=JSON.parse(JSON.stringify(st.hist[0]));const d=LuxTuner.kstDay(Date.now()-86400000);r.day=d;r.cutoff=LuxTuner.cutoffOf(d);r.fp=LuxTuner.fpOf(LuxTuner.fpIn(r),true);return LuxTuner.exportJson(r)})()""")
    A.fill('#tn-paste',pj);A.click('#tn-paste-go');A.wait_for_function("document.querySelector('#tn-bres').innerText.trim()!==''",timeout=15000)
    t1=A.inner_text('#tn-bres');n1=A.evaluate("LuxTuner.load().hist.length")
    ok('안 맞' not in t1 and n1==2,'옛 이름 줄을 붙여넣으면 받는다(줄 2개): %s'%t1.replace(chr(10),' ')[:100])
    # ---------- 10. 배율 한도: 저장은 회원 값 그대로, 들어갈 때만 min(배율, 한도) ----------
    def setmax(n):   # 한 번만 넣는다(다시 넣는 고리 없음). 값이 들어갈 때까지 기다린다
        A.fill('#fmax',str(n));A.click('#fcf button')
        try: A.wait_for_function("app.S.ex.cfg.maxLev===%d"%n,timeout=4000)
        except Exception:   # 회원 탭이 먼저 저장해 한 번 거절되면(장부가 새로 불러와짐) 칸 값 그대로 한 번 더 누른다
            A.fill('#fmax',str(n));A.click('#fcf button');A.wait_for_function("app.S.ex.cfg.maxLev===%d"%n,timeout=8000)
    def openauto():
        M.reload();M.wait_for_selector('#tabs');M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000);M.click('#tabs [data-tab=auto]');M.wait_for_selector('#fa-lev');time.sleep(1.6)
    M.evaluate("LuxFLog.clear()");SIGBARS['on']=True
    setfa({'who':1,'p':'t1h','on':False,'mg':'100','lev':'20','tp':'3','sl':'3'});openauto()
    ok(LS('lux_fauto')['lev']=='20' and M.input_value('#fa-lev')=='20','한도 10 · 저장 20: 화면을 몇 번 그려도 저장값 20 그대로(깎지 않음): %s'%LS('lux_fauto')['lev'])
    ok(M.is_visible('#fa-levnote') and M.inner_text('#fa-levnote').strip()=='내 설정 20배 · 지금 한도 10배라 10배로 들어가요','한도에 걸리면 한 줄: '+M.inner_text('#fa-levnote'))
    M.fill('#fa-lev','10');time.sleep(.3);ok(not M.is_visible('#fa-levnote'),'한도에 안 걸리면(10배) 그 줄이 안 보인다')
    M.fill('#fa-lev','25');time.sleep(1.6);M.press('#fa-lev','Tab');time.sleep(1.6)
    ok(LS('lux_fauto')['lev']=='25' and M.input_value('#fa-lev')=='25' and '25배' in M.inner_text('#fa-levnote'),'칸에 손으로 넣은 25: 저장 25 그대로, 한 줄은 25배: %s'%LS('lux_fauto')['lev'])
    M.reload();M.wait_for_selector('#fa-lev',state='attached');time.sleep(1.6);ok(LS('lux_fauto')['lev']=='25','새로고침 뒤에도 저장 25')
    # 진입: 저장 25 · 한도 10 → 10배. 켜기는 막히지 않는다
    M.click('#tabs [data-tab=auto]');M.click('#fa-on');M.wait_for_function("app.S.ex.pos.some(p=>p.st==='open'&&p.auto)",timeout=25000)
    ok(M.evaluate("app.S.ex.pos.filter(p=>p.st==='open'&&p.auto)[0].lev")==10 and LS('lux_fauto')['lev']=='25' and LS('lux_fauto')['on']==True,'한도를 넘는 값이어도 켜기가 눌리고, 자동 진입 배율은 10배, 저장은 25 그대로')
    ok('10배' in M.inner_text('#fa-side'),'지금 포지션 칸에 10배: '+M.inner_text('#fa-side'))
    fa_off(M);M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'")
    M.click('#tabs [data-tab=order]');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    # 반자동: [주문] 탭 배율 20 · 한도 10 → 확인 문구 10x, 열린 포지션 10배
    M.fill('#o-margin','100');M.fill('#o-lev','20');M.fill('#o-sl','0')
    M.click('#tabs [data-tab=semi]');M.wait_for_selector('#sm-go')
    try:
        M.wait_for_function("document.querySelector('#sm-go')&&!document.querySelector('#sm-go').disabled",timeout=20000);M.click('#sm-go');M.wait_for_selector('#dlg[open]')
        tx=M.inner_text('#dlg');ok('10x' in tx and '20x' not in tx,'반자동 확인 문구의 배율은 실효 10x: '+tx.replace(chr(10),' ')[:80])
        M.click('#dy');M.wait_for_function("app.S.ex.pos.some(p=>p.st==='open'&&p.semi)",timeout=15000)
        ok(M.evaluate("app.S.ex.pos.filter(p=>p.st==='open'&&p.semi)[0].lev")==10,'반자동으로 연 포지션도 10배')
        M.click('#tabs [data-tab=order]');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    except Exception as e:
        ok(False,'반자동 시험 실행 못 함: %s / %s'%(str(e)[:80],M.inner_text('#sm-why')))
    # 학습기 지금 값: 저장 25 · 한도 10 → 10배
    adm(None);P,tx=pre()
    ok(P['lev']==10 and P['c'][0]==10 and '10배' in tx and '25배' not in tx and '기본값 사용' not in tx,'학습기 지금 값 배율은 실효 10배(한도 10 · 저장 25): %s %s'%(P['c'],tx))
    # 경고: 저장 20 · 한도 5 · 손절 없음 → 실효 5라 경고 아님. 한도 10이면 경고
    setmax(5);setfa({'who':1,'p':'t1h','on':False,'mg':'100','lev':'20','tp':'3','sl':''});openauto()
    ok(not M.is_visible('#fa-slwarn') and M.is_visible('#fa-levnote') and '5배로' in M.inner_text('#fa-levnote') and LS('lux_fauto')['lev']=='20','저장 20 · 한도 5 · 손절 없음: 실효 5배라 10배+손절 없음 경고 없음, 한 줄은 5배')
    setmax(10);openauto();ok(M.is_visible('#fa-slwarn'),'한도 10 · 저장 20 · 손절 없음 → 실효 10배라 경고 뜸')
    # 한도 10 → 20 올리면 저장 20이 살아 있다 (예전엔 10으로 덮여 안 돌아왔다)
    setfa({'who':1,'p':'t1h','on':False,'mg':'100','lev':'20','tp':'3','sl':'3'});openauto();ok(LS('lux_fauto')['lev']=='20','(한도 10에서 화면을 그린 뒤) 저장 20')
    setmax(20);openauto()
    ok(LS('lux_fauto')['lev']=='20' and M.input_value('#fa-lev')=='20' and not M.is_visible('#fa-levnote'),'한도를 20으로 올리니 저장 20 그대로 살아 있고 한 줄은 사라짐: 저장 %s 칸 %s'%(LS('lux_fauto')['lev'],M.input_value('#fa-lev')))
    M.click('#fa-on');M.wait_for_function("app.S.ex.pos.some(p=>p.st==='open'&&p.auto)",timeout=25000)
    ok(M.evaluate("app.S.ex.pos.filter(p=>p.st==='open'&&p.auto)[0].lev")==20,'한도 20이 되자 자동 진입은 20배')
    fa_off(M);M.wait_for_function("document.querySelector('#fa-on').innerText==='켜기'")
    M.click('#tabs [data-tab=order]');M.click('#o-close');M.wait_for_function("(app.S.ex.pos||[]).filter(p=>p.st==='open').length===0",timeout=15000)
    # 캡처: 한도에 걸린 상태
    setmax(10);openauto();ok(M.is_visible('#fa-levnote'),'캡처용: 한도 10 · 저장 20 → 한 줄 보임')
    M.evaluate("document.querySelector('#fa-levnote').scrollIntoView({block:'center'})");M.screenshot(path='/tmp/shots/lev_pc.png',full_page=True)
    M.set_viewport_size({'width':390,'height':844});time.sleep(.6);chk(M,'폰 [자동매매] 한도 걸림');M.evaluate("document.querySelector('#fa-levnote').scrollIntoView({block:'center'})");M.screenshot(path='/tmp/shots/lev_phone.png',full_page=True)
    M.set_viewport_size({'width':1280,'height':900})
    # ---------- 11. 학습기: 시각이 하나도 못 쓸 모양인 응답이면 end=Infinity로 더 부르지 않는다 ----------
    BADU=[]
    def badk(route):
        u=route.request.url
        if 'interval=15' in u and 'limit=1000' in u:
            BADU.append(u);route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[['x','1','1','1','1','1'],['0','1','1','1','1','1']]}}));return
        kline(route)
    cx.unroute('https://api.bybit.com/v5/market/kline*');cx.route('https://api.bybit.com/v5/market/kline*',badk)
    A.evaluate("LuxTuner.clear()");admhelp.reload(A,U);time.sleep(8)
    ok(len(BADU)>=1 and len(BADU)<=1 and not any('Infinity' in u for u in BADU),'학습기: 쓸 만한 시각이 없는 응답이면 더 부르지 않고 멈춘다 (캔들 요청 %d번, Infinity 없음)'%len(BADU))
    # ---------- 12. 관리자 설정 칸: 다른 창(봇 탭)이 먼저 저장해 장부가 더 새로워도, 누른 저장이 사라지지 않는다 ----------
    NEWER="(()=>{const k='lux_terminal_v1',o=JSON.parse(localStorage.getItem(k));o.saved=Math.max(o.saved,Date.now())+5000;localStorage.setItem(k,JSON.stringify(o))})()"
    def newer(): A.evaluate(NEWER)
    def stale_save(name,fills,btn,cond):
        newer()
        for sel,v in fills: (A.focus(sel),A.select_option(sel,v))[1] if sel in('#fon','#bs') else A.fill(sel,v)
        A.click(btn)
        try: A.wait_for_function(cond,timeout=8000);ok(True,'장부가 더 새로워진 틈에 누른 [%s] 저장이 들어간다: %s'%(name,cond))
        except Exception: ok(False,'장부가 더 새로워진 틈에 누른 [%s] 저장이 사라졌다: %s / 알림 %r / 지금 %s'%(name,cond,A.inner_text('#toast'),A.evaluate('JSON.stringify([app.S.ex.cfg.maxLev,app.S.ex.cfg.futOn,$("fmax").value])')))
    stale_save('선물 최대 배율',[('#fmax','7')],'#fcf button',"app.S.ex.cfg.maxLev===7")
    stale_save('선물 끄기(단추)',[],'#f-swb',"app.S.ex.cfg.futOn===false")
    stale_save('선물 켜기(단추)',[],'#f-onb',"app.S.ex.cfg.futOn===true")
    stale_save('선물 수수료',[('#ffee','0.070')],'#fcf button',"app.S.ex.cfg.futFeeBp===70")
    stale_save('변환 환율',[('#kr','1450')],'#kf button',"app.S.ex.cfg.krwPerUsdt===1450")
    stale_save('변환 최소 한도',[('#lmin','222')],'#lf button',"app.S.ex.cfg.minLux===222")
    stale_save('BTC 시세 출처',[('#bs','manual')],'#bf button',"app.S.ex.cfg.btcSrc==='manual'")
    stale_save('봇 최대 수',[('#bmax','7')],'#bcf button',"app.S.ex.cfg.botMax===7")
    stale_save('봇 수수료',[('#bfee','0.20')],'#bcf button',"app.S.ex.cfg.botFeeBp===20")
    newer();A.click('#b-swb');A.wait_for_selector('#bsd[open]');A.click('#bsy')
    try: A.wait_for_function("app.S.ex.cfg.botOn===false",timeout=8000);ok(True,'장부가 더 새로워진 틈에 누른 [봇 전체 끄기]가 들어간다')
    except Exception: ok(False,'장부가 더 새로워진 틈에 누른 [봇 전체 끄기]가 사라졌다')
    newer();A.click('#b-onb')
    try: A.wait_for_function("app.S.ex.cfg.botOn===true",timeout=8000);ok(True,'장부가 더 새로워진 틈에 누른 [봇 전체 켜기]가 들어간다')
    except Exception: ok(False,'장부가 더 새로워진 틈에 누른 [봇 전체 켜기]가 사라졌다')
    # 고쳤지만 아직 저장 안 한 칸은, 저장 단추로 포커스가 옮겨 간 사이에 그리기가 돌아도 되돌려지지 않는다
    def dirty_keep(name,sel,v,bad):
        A.fill(sel,v) if sel not in('#fon','#bs') else (A.focus(sel),A.select_option(sel,v))
        A.focus('#fcf button' if sel in('#fmax','#fon','#ffee') else {'#kr':'#kf button','#lmin':'#lf button','#bs':'#bf button','#bmax':'#bcf button'}[sel]);A.evaluate("draw()")
        got=A.input_value(sel);ok(got==v and A.evaluate("String(%s)"%bad)!=v,'[%s] 고쳐 놓고 저장 안 한 칸은 그리기가 되돌리지 않는다: 칸 %r'%(name,got))
    dirty_keep('선물 최대 배율','#fmax','9',"app.S.ex.cfg.maxLev")
    dirty_keep('변환 환율','#kr','1480',"app.S.ex.cfg.krwPerUsdt")
    dirty_keep('변환 최소 한도','#lmin','333',"app.S.ex.cfg.minLux")
    dirty_keep('BTC 시세 출처','#bs','bybit',"app.S.ex.cfg.btcSrc")
    dirty_keep('봇 최대 수','#bmax','9',"app.S.ex.cfg.botMax")
    A.click('#fcf button');A.wait_for_function("app.S.ex.cfg.maxLev===9&&app.S.ex.cfg.futOn===true",timeout=8000)
    ok(A.input_value('#fmax')=='9' and A.evaluate("app.S.ex.cfg.futOn")==True,'저장하고 나면 저장된 값을 그린다(선물)')
    ok(M.evaluate("Object.keys(localStorage).filter(k=>!k.startsWith('lux_'))")==[],'lux_ 아닌 저장 키 없음')
    ok(M.evaluate("Lux.check(app.S)"),'Lux.check 통과')
    ok([h for h in hosts if 'api.bybit.com' not in h and 'localhost:8765' not in h and h!='https://bkhnpuymukgsdkbhtnlm.supabase.co']==[],'바깥 주소는 api.bybit.com뿐: %s'%sorted(hosts))
    ok(errs==[],'화면 오류 없음: %s'%errs[:3])
    b.close()
luxskip.finish(bad,skip)
