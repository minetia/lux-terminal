import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import admhelp;import luxskip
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
# 4단계 바로잡기: 자동매매는 선물 전용. 현물 봇은 [현물 봇] 쪽에만 있다. (Bybit은 모의)
# 켜짐: 맨 위 [현물 봇]·[선물] 구분 · [선물]은 [주문][자동매매][자동 상세][반자동] · [자동매매]에 현물 봇 0개
import re,json,math,time,os,sys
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
    M=cx.new_page();M.on('pageerror',lambda e:errs.append('member:'+str(e)))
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
    # ---------- 선물 이력 (차트 아래) ----------
    BEFORE=os.environ.get('BEFORE')=='1'
    M.wait_for_function("document.querySelectorAll('#tabs [data-tab]').length===4",timeout=20000)
    M.wait_for_function("LuxChart.state==='ok'",timeout=20000)
    # 자동 2건 + 손 2건을 엔진에 직접 만든다 (시각은 몇 시간 전으로)
    admhelp.runk_def(M)   # 단추 없음: 옛 시각의 자동·수동 포지션과 틱
    M.evaluate("""(async()=>{const p=LuxUI.priceInfo(),T=h=>({px:p.px,at:Date.now()-h*3600e3,now:Date.now()-h*3600e3}),X=(h,f)=>({px:Math.round(p.px*f),at:Date.now()-h*3600e3,now:Date.now()-h*3600e3});
     const o=(h,side,auto,tf)=>runK(s=>{Lux.futOpen(s,1,side,{margin:100000000,lev:5,auto:auto,tf:tf},T(h))},'');
     const c=(h,why,f)=>runK(s=>{const t=X(h,f);Lux.futClose(s,1,why,t.px,t)},'');
     await o(6,1,1,'15m');await c(5.5,'신호 반전',1.01);
     await o(5,-1,0,null);await c(4.5,'수동 청산',1.02);
     await o(4,-1,1,'1h');await c(3.5,'추적청산',0.99);
     await o(3,1,0,null);await c(2.5,'강제청산',0.8);
     const ot=(h,side,tp,sl)=>runK(s=>{Lux.futOpen(s,1,side,{margin:100000000,lev:5,auto:1,tf:'15m',tpPct:tp,slPct:sl},T(h))},'');
     const tk=(h,f)=>runK(s=>{Lux.futTick(s,X(h,f),null)},'');
     await ot(2.4,1,1,0);await tk(2.2,1.02);
     await ot(2.1,1,0,1);await tk(2.0,0.98);
     await o(1.5,1,1,'15m');})()""")
    M.wait_for_function("(app.S.ex.pos||[]).length===7",timeout=15000)
    M.wait_for_function("document.querySelector('#tabs [data-tab=order]')")
    ok(M.evaluate("document.querySelector('#seg .on').dataset.seg")=='fut','[선물] 선택')
    ok(M.is_visible('#fillbox'),'차트 아래 이력 상자가 보인다')
    ok(M.evaluate("[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden).map(b=>b.innerText.trim()).join()")=='체결 이력,거래 이력,판단 기록,신호로그','[선물] 차트 아래 탭 이름: 체결 이력,거래 이력,판단 기록,신호로그 (지금: '+M.evaluate("[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden).map(b=>b.innerText.trim()).join()")+')')
    ok(M.evaluate("!!document.querySelector('#f-hist')&&!!document.querySelector('#f-fills')"),'선물 표(#f-fills·#f-hist)가 있다')
    if BEFORE:
        print('실패 %d (고치기 전 상태 확인용)'%bad);b.close();sys.exit(0)
    ok(M.evaluate("!document.querySelector('#d-fills')||document.querySelector('#fp-fills').hidden"),'[선물]에서 현물 표는 안 보인다')
    M.click('#ftabs [data-ft=hist]');M.wait_for_selector('#f-hist',state='visible')
    HL=M.evaluate("[...document.querySelectorAll('#f-hist thead th')].map(x=>x.innerText.trim()).join('|')")
    ok(HL=='진입 → 청산|방향|레버|봉|진입가|청산가|수수료|순손익|진입|청산 사유','거래 이력 칸 차례: '+HL)
    pos=M.evaluate("app.S.ex.pos.filter(p=>p.who===1).sort((a,b)=>b.id-a.id).map(p=>({id:p.id,side:p.side,lev:p.lev,tf:p.tf,auto:p.auto,st:p.st,why:p.why,at:p.atMs,cl:p.closedAt,ep:Lux.fmt('tUSDT',p.ep),cpx:p.cpx?Lux.fmt('tUSDT',p.cpx):null,fee:Lux.fmt('tUSDT',(p.feeIn||0)+(p.feeOut||0)),feeN:(p.feeIn||0)+(p.feeOut||0),net:p.st==='closed'?p.pnl-(p.feeIn||0)-(p.feeOut||0):null,qty:Lux.fmt('tBTC',p.qty),fin_n:p.feeIn||0,fout_n:p.feeOut||0}))")
    from datetime import timedelta
    kst=lambda ms:(datetime.fromtimestamp(ms/1000,timezone.utc)+timedelta(hours=9)).strftime('%m-%d %H:%M')
    rows=M.evaluate("[...document.querySelectorAll('#f-hist tbody tr[data-pid]')].map(r=>({id:+r.dataset.pid,c:[...r.children].map(x=>(k=>{k=x.cloneNode(true);k.querySelectorAll('.tl,.tp2,.p2').forEach(e=>e.remove());return k.textContent.replace(/\\s+/g,' ').trim()})())}))")
    ok([r['id'] for r in rows]==[p['id'] for p in pos],'최신이 위: 줄 순서 %s = 장부 id 내림차순 %s'%([r['id'] for r in rows],[p['id'] for p in pos]))
    WHY={'신호 반전':'신호 반전','수동 청산':'수동','추적청산':'추적','강제청산':'강제청산','TP':'익절','SL':'손절'}
    def m2(v):
        a=abs(int(v));r=(a+5000)//10000;t='{:,}.{:02d}'.format(r//100,r%100);return ('−' if v<0 and r>0 else '')+t
    sgn=lambda v:('+' if v>0 and m2(v)!='0.00' else '')+m2(v)
    tot=0
    for r,p in zip(rows,pos):
        c=r['c'];o=p['st']=='open'
        want_t=kst(p['at'])+' → '+('보유 중' if o else kst(p['cl']))
        okk=c[0].replace('▸','',1).strip()==want_t and c[1]==('롱' if p['side']>0 else '숏') and c[2]=='5x' and c[3]==(p['tf'] or '-') and c[4]==p['ep'] and c[5]==('-' if o else p['cpx']) and c[6]==m2(p['feeN']) and c[8]==('자동' if p['auto'] else '수동')
        if o: okk=okk and c[7].startswith('평가') and re.fullmatch(r'평가 [+−]?[\d,]+\.\d\d',c[7]) and c[9]=='보유 중'
        else:
            okk=okk and c[7]==sgn(p['net']) and c[9]==WHY[p['why']];tot+=p['net']
        ok(okk,'F#%d 줄이 엔진 값과 같다: %s'%(p['id'],' | '.join(c)))
        if not o: ok(M.evaluate("(r=>r.children[7].querySelector('.%s'))(document.querySelector('#f-hist tr[data-pid=\"%d\"]'))"%('up' if p['net']>0 else 'dn',p['id'])) is not None,'F#%d 순손익 색(%s)'%(p['id'],'초록' if p['net']>0 else '빨강'))
    ti=M.inner_text('#fhist-title').strip()
    want='거래 이력 (%d건 · 합계 %s USDT)'%(len(pos),sgn(tot))
    ok(re.search(r'합계 [+−]?[\d,]+\.\d\d USDT',ti) is not None,'제목 합계가 소수 둘째 자리: '+ti)
    ok(ti.startswith(want),'제목 "%s" (엔진 청산 순손익 합 %s, 보유 중 제외): %s'%(want,sgn(tot),ti))
    ok(M.evaluate("document.querySelector('#f-hist tr.op td:nth-child(8)').className.includes('mut')||!!document.querySelector('#f-hist tr.op td:nth-child(8) .mut')"),'보유 중 평가손익은 흐리게')
    byid={p['id']:p for p in pos}
    for w,lab in (('TP','익절'),('SL','손절')):
        q=[p for p in pos if p['why']==w]
        ok(len(q)==1,'엔진이 남긴 사유 글자 "%s" 거래 1건'%w)
        if q:
            p=q[0];row=[r for r in rows if r['id']==p['id']][0]['c']
            ok(row[9]==lab and row[7]==sgn(p['net']) and row[6]==m2(p['feeN']),'%s 줄: 사유=%s 수수료=%s 순손익=%s (엔진 net %d, 수수료 %d)'%(w,row[9],row[6],row[7],p['net'],p['feeN']))
    ok(all(re.fullmatch(r'\d+\.\d\d',r['c'][6]) for r in rows),'수수료 칸이 모두 소수 둘째 자리: '+','.join(r['c'][6] for r in rows))
    # 체결 이력
    M.click('#ftabs [data-ft=fills]');M.wait_for_selector('#f-fills',state='visible')
    FL=M.evaluate("[...document.querySelectorAll('#f-fills thead th')].map(x=>x.innerText.trim()).join('|')")
    ok(FL=='시각|방향|구분|가격|수량 BTC|레버|수수료|진입','체결 이력 칸 차례: '+FL)
    fr=M.evaluate("[...document.querySelectorAll('#f-fills tbody tr')].map(r=>[...r.children].map(x=>(k=>{k=x.cloneNode(true);k.querySelectorAll('.tl,.tp2,.p2').forEach(e=>e.remove());return k.textContent.replace(/\\s+/g,' ').trim()})()))")
    ok(len(fr)==13,'체결 한 번이 한 줄: 포지션 7개(청산 6) = 13줄 (지금 %d줄)'%len(fr))
    ev=[]
    for p in pos:
        ev.append((p['at'],p['id'],0,[kst(p['at']),'롱' if p['side']>0 else '숏','진입',p['ep'],p['qty'],'5x',m2(p['fin_n']),'자동' if p['auto'] else '수동']))
        if p['st']=='closed':ev.append((p['cl'],p['id'],1,[kst(p['cl']),'롱' if p['side']>0 else '숏','청산',p['cpx'],p['qty'],'5x',m2(p['fout_n']),'자동' if p['auto'] else '수동']))
    ev.sort(key=lambda e:(-e[0],-e[2]))
    ok([e[3] for e in ev]==fr,'체결 줄이 엔진 값과 같고 최신이 위'+('' if [e[3] for e in ev]==fr else ' 엔진 %s / 화면 %s'%([e[3] for e in ev][:2],fr[:2])))
    # 자동 상세: 거래 이력 상자 없음
    M.click('#tabs [data-tab=adetail]');M.wait_for_selector('#fd-set',state='visible')
    ok(M.evaluate("!document.querySelector('#fd-title')&&!document.querySelector('#fd-rows')&&!document.querySelector('#fd-none')")and '자동매매 거래 이력' not in M.inner_text('#pane-fadetail'),'[자동 상세]에 거래 이력 상자가 없다')
    ok(M.evaluate("document.querySelectorAll('#fd-set > div').length")>=15,'프리셋 설정값은 남아 있다 (%d칸)'%M.evaluate("document.querySelectorAll('#fd-set > div').length"))
    # 캡처 PC
    M.click('#ftabs [data-ft=hist]');M.wait_for_selector('#f-hist',state='visible');M.locator('#fillbox').scroll_into_view_if_needed();M.screenshot(path='/tmp/shots/e4_pc_hist.png');M.screenshot(path='/tmp/shots/e5_pc_hist.png')
    ok(not M.evaluate("document.documentElement.scrollWidth>innerWidth"),'PC 문서 가로 넘침 없음')
    M.click('#ftabs [data-ft=fills]');M.wait_for_selector('#f-fills',state='visible');M.locator('#fillbox').scroll_into_view_if_needed();M.screenshot(path='/tmp/shots/e4_pc_fills.png')
    # 휴대폰
    M.set_viewport_size({'width':390,'height':844});M.wait_for_function("innerWidth===390")
    for nm,ft,sel in [('hist','hist','#f-hist'),('fills','fills','#f-fills')]:
        M.click('#ftabs [data-ft=%s]'%ft);M.wait_for_selector(sel,state='visible');M.locator('#fillbox').scroll_into_view_if_needed();M.wait_for_timeout(200)
        ok(not M.evaluate("document.documentElement.scrollWidth>innerWidth"),'휴대폰 [%s] 문서 가로 넘침 없음'%nm)
        ok(M.evaluate("(w=>w.scrollWidth<=w.clientWidth+1)(document.querySelector('%s').parentNode)"%sel),'휴대폰 [%s] 표가 칸 폭 안에 들어감 (12-24부터 두 줄 목록이라 가로 스크롤 없음)'%nm)
        ok(M.evaluate("getComputedStyle(document.querySelector('%s tbody tr')).display"%sel)=='flex' and M.evaluate("document.querySelector('%s').classList.contains('mob')"%sel),'휴대폰 [%s] 표가 두 줄 목록 모양 (12-24: 한 건 두 줄, 누르면 펼침)'%nm)
        M.screenshot(path='/tmp/shots/e4_phone_%s.png'%nm)
    M.set_viewport_size({'width':1280,'height':900});M.wait_for_function("innerWidth===1280")
    # [현물 봇]으로 바꾸면 현물 이력만
    M.click('#seg [data-seg=spot]');M.wait_for_function("document.querySelector('#seg .on').dataset.seg==='spot'")
    M.wait_for_function("!!document.querySelector('#d-fills')&&document.querySelector('#f-hist').getBoundingClientRect().width===0",timeout=10000)
    ok(M.evaluate("[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden).map(b=>b.innerText.trim()).join()")=='체결 내역,거래 이력,판단 기록,체결 뒤','[현물 봇]: 탭 이름 체결 내역,거래 이력')
    ok(M.evaluate("['#f-hist','#f-fills'].every(q=>document.querySelector(q).getBoundingClientRect().width===0)"),'[현물 봇]: 선물 표는 안 보인다')
    M.click('#ftabs [data-ft=hist]');M.wait_for_selector('#d-hist',state='visible')
    ok(M.evaluate("document.querySelectorAll('#d-hist tbody tr:not(.none)').length")>=1 and 'F#' not in M.inner_text('#fp-hist'),'[현물 봇] 거래 이력: 현물 봇 거래만 (%d줄), 선물 거래 없음'%M.evaluate("document.querySelectorAll('#d-hist tbody tr:not(.none)').length"))
    sp=M.inner_text('#fp-hist')
    ok('롱' not in sp and '숏' not in sp and '강제청산' not in sp and '신호 반전' not in sp,'[현물 봇] 표에 선물 방향·사유가 섞이지 않음')
    # 끄고 현물 상태와 같은지: 선물 끄기
    M.click('#seg [data-seg=fut]');M.wait_for_function("document.querySelector('#seg .on').dataset.seg==='fut'")
    A.click('#f-swb');A.wait_for_function("app.S.ex.cfg.futOn===false",timeout=15000)   # 선물 설정 저장 단추(끔)
    M.reload();M.wait_for_selector('#ftabs',timeout=20000);M.wait_for_function("!document.querySelector('#seg')",timeout=20000)
    M.wait_for_function("!!document.querySelector('#d-fills')",timeout=20000)
    ok(M.evaluate("[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden).map(b=>b.innerText.trim()).join()")=='체결 내역,거래 이력,판단 기록,체결 뒤' and M.evaluate("!document.querySelector('#f-hist')&&!document.querySelector('#f-fills')"),'선물 꺼짐: 지금과 똑같음 (탭 이름 그대로, 선물 표 없음)')
    M.click('#ftabs [data-ft=hist]');M.wait_for_selector('#d-hist',state='visible')
    ok(M.evaluate("[...document.querySelectorAll('#d-hist thead th')].map(x=>x.innerText).join('|')")=='진입 → 청산 시각|진입가|청산가|수수료 (USDT 환산)|순손익|진입 사유|청산 사유','선물 꺼짐: 현물 거래 이력 칸 7개 그대로')
    ok(M.evaluate("Object.keys(localStorage).filter(k=>!k.startsWith('lux_'))")==[],'lux_ 아닌 저장 키 없음')
    ok(M.evaluate("Lux.check(app.S)"),'Lux.check 통과')
    ok([h for h in hosts if 'api.bybit.com' not in h and 'localhost:8765' not in h and h!='https://bkhnpuymukgsdkbhtnlm.supabase.co']==[],'바깥 주소는 api.bybit.com뿐')
    ok(errs==[],'화면 오류 없음: %s'%errs[:3])
    b.close()
print('실패 %d → %s'%(bad,'전체 통과' if bad==0 else '있음'))
luxskip.finish(bad,skip)
