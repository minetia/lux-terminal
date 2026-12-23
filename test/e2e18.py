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
# 학습기 화면 (4단계): 관리자 화면에서만 돌고, 기록만 하며, 설정에는 아무것도 적용하지 않는다. Bybit은 모의.
# BEFORE=1 이면 고치기 전 상태(이력이 안 쌓임)만 확인한다.
import json,re,os,sys,math,subprocess,time
from datetime import datetime,timezone,timedelta
from playwright.sync_api import sync_playwright
U=os.environ.get('U','http://localhost:8765/')
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bad=0
skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;print('건너뜀(Bybit 막힘): '+m,flush=True);return
    print(('통과' if c else '실패')+': '+m,flush=True)
    if not c: bad+=1
MODE={'fail':False};REQ={'n':0}
def bars(end_ms,limit):
    st=(end_ms//900000)*900000;rows=[]
    for k in range(limit):
        t=st-k*900000;i=t//900000
        c=90000+1500*math.sin(i/37)+900*math.sin(i/311)+((i*7919)%13)*25;o=c-40*math.cos(i/3)
        rows.append([str(t),f'{o:.2f}',f'{max(o,c)+60:.2f}',f'{min(o,c)-60:.2f}',f'{c:.2f}',f'{10+i%7:.2f}','1'])
    return rows
def kl(route):
    u=route.request.url;REQ['n']+=1
    H={'access-control-allow-origin':'*'}
    if MODE['fail']:
        route.fulfill(status=200,content_type='application/json',headers=H,body=json.dumps({'retCode':10001,'result':{}}));return
    e=re.search(r'end=(\d+)',u);lim=int(re.search(r'limit=(\d+)',u).group(1)) if 'limit=' in u else 200
    end=int(e.group(1)) if e else int(time.time()*1000)
    route.fulfill(status=200,content_type='application/json',headers=H,body=json.dumps({'retCode':0,'result':{'list':bars(end,min(lim,1000))}}))
def tick(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1)
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':'90000.5','price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
SPY="""(()=>{window.__prog=[];const w=()=>{const e=document.getElementById('tn-prog');if(e){const t=e.textContent;if(t&&window.__prog[window.__prog.length-1]!==t)window.__prog.push(t)}};new MutationObserver(w).observe(document,{childList:true,subtree:true,characterData:true,attributes:true})})()"""
# 브라우저 시계 넘기기: window.name 에 'TOFF=<ms>' 가 있으면 Date 가 그만큼 앞서 간다 (이동·새로고침해도 이어짐)
CLK="""(()=>{const m=/^TOFF=(-?\\d+)/.exec(window.name);if(!m)return;const off=+m[1],RD=Date;
class D extends RD{constructor(...a){if(a.length)super(...a);else super(RD.now()+off)}static now(){return RD.now()+off}}window.Date=D})()"""
KST=timezone(timedelta(hours=9))
def kstday(ms):return datetime.fromtimestamp(ms/1000,KST).strftime('%Y-%m-%d')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    errs=[]
    def newcx(w=1280):
        cx=b.new_context(viewport={'width':w,'height':900},locale='ko-KR');cx.route('https://api.bybit.com/**/tickers*',tick);cx.route('https://api.bybit.com/**/kline*',kl);cx.add_init_script(SPY);cx.add_init_script(CLK);return cx
    def pg(cx):
        P=cx.new_page();P.on('pageerror',lambda e:errs.append(str(e)[:200]));P.on('console',lambda m:m.type=='error' and 'google' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text and errs.append(m.text[:200]));return P
    def settle(P,t=120000):
        P.evaluate("(()=>{const b=document.querySelector('#admenu button[data-sec=tuner]');b&&b.click()})()")   # 학습기는 [학습기] 메뉴 뒤에 있다
        P.wait_for_function("(()=>{const e=document.getElementById('tn');return !!e&&['idle','bad','err'].includes(e.dataset.st)})()",timeout=t)
    def hist(P):
        v=P.evaluate("localStorage.getItem('lux_tuner')")
        return json.loads(v)['hist'] if v else []
    def clock_off(hh,mm,add_day=0):
        now=time.time();k=datetime.fromtimestamp(now,KST)
        t=k.replace(hour=hh,minute=mm,second=0,microsecond=0)+timedelta(days=add_day)
        return int((t.timestamp()-now)*1000)
    def midnight(label):
        cm=newcx();M=pg(cm)
        o1=clock_off(23,59)
        M.goto(U+'login.html');M.evaluate("o=>{window.name='TOFF='+o}",o1)
        d1=kstday(time.time()*1000+o1)
        M.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",1)
        M.goto(U+'admin.html')
        M.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden")
        if M.is_visible('#pg'):
            M.fill('#pgp','7777');M.click('#pgf button');M.wait_for_selector('#ml tr')
        if os.environ.get('BEFORE'):M.wait_for_timeout(3000)
        else:settle(M)
        h1=hist(M)
        ok(M.evaluate("new Date(Date.now()).toISOString()").startswith(datetime.fromtimestamp(time.time()+o1/1000,timezone.utc).strftime('%Y-%m-%dT')) ,'(%s) 브라우저 시계가 KST %s 23:59로 넘어가 있음'%(label,d1))
        ok(len(h1)==1 and h1[0]['day']==d1,'(%s) KST 23:59에 열면 그날(%s) 줄이 한 줄 생김'%(label,d1))
        o2=clock_off(0,1,1);d2=kstday(time.time()*1000+o2)
        M.evaluate("o=>{window.name='TOFF='+o}",o2)
        M.reload()
        M.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden")
        if M.is_visible('#pg'):
            M.fill('#pgp','7777');M.click('#pgf button');M.wait_for_selector('#ml tr')
        if os.environ.get('BEFORE'):M.wait_for_timeout(3000)
        else:settle(M)
        h2=hist(M)
        ok(len(h2)==2 and sorted(r['day'] for r in h2)==[d1,d2],'(%s) 시계를 다음 날 00:01(%s)로 넘기고 처음 열면 새 줄이 생겨 두 줄(%s, %s)'%(label,d2,d1,d2))
        if not os.environ.get('BEFORE'):
            by={r['day']:r for r in h2}
            ok(by[d1]['fp']==h1[0]['fp'] and by[d1]['at']==h1[0]['at'] and by[d1]['cutoff']==h1[0]['cutoff'],'(%s) 앞 날 줄이 지워지지도 덮이지도 않고 그대로'%label)
            c2=M.evaluate("LuxTuner.cutoffOf('%s')"%d2)
            ok(by[d2]['cutoff']==c2 and by[d2]['cutoff']-by[d1]['cutoff']==86400,'(%s) 새 줄의 날짜(KST)와 마감(0시 KST)이 넘긴 시계의 날짜와 맞음: 마감 %s'%(label,c2))
            ok(M.evaluate("LuxTuner.kstDay(Date.now())")==d2,'(%s) 화면이 쓰는 오늘이 넘긴 시계를 따라감'%label)
            print('   새 줄 출처:',by[d2]['src'],'/ 앞 줄 출처:',by[d1]['src'])
        n=REQ['n']
        M.reload()
        M.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden")
        if M.is_visible('#pg'):
            M.fill('#pgp','7777');M.click('#pgf button');M.wait_for_selector('#ml tr')
        if os.environ.get('BEFORE'):M.wait_for_timeout(2000)
        else:settle(M)
        h3=hist(M)
        ok(len(h3)==2,'(%s) 00:01 이후 같은 날 다시 열어도 줄이 안 늘어남(그대로 두 줄)'%label)
        if not os.environ.get('BEFORE'):ok(REQ['n']==n,'(%s) 다시 열 때 캔들 요청도 안 늘어남'%label)
        cm.close()
    def preset_case(label,fauto):
        cxp=newcx();R=pg(cxp);R.goto(U+'login.html')
        if fauto is not None:R.evaluate("v=>localStorage.setItem('lux_fauto',v)",fauto)
        admhelp.enter(R,U)
        if os.environ.get('BEFORE_PRE'):R.wait_for_timeout(3000)
        else:settle(R)
        h=hist(R);row=h[0] if h else {}
        txt=R.inner_text('#tn-pre') if R.evaluate("!!document.getElementById('tn-pre')") else ''
        cell=R.evaluate("(document.querySelector('#tn-hist tr[data-day] [data-c=pre]')||{}).textContent||''")
        return cxp,R,row,txt,cell
    def presets():
        FA=lambda **k:json.dumps(dict({'who':1,'p':'t1h','on':False,'mg':'250','lev':'7'},**k))
        c1,R,ra,txt,cell=preset_case('t1h',FA())
        pa=ra.get('pre')
        ok(pa=={'name':'t1h','mg':250,'lev':7,'dflt':False},'L001이 t1h(증거금 250·7배)를 고르면 이력 줄의 pre가 그대로: %s'%pa)
        ok('t1h' in txt and '250.00' in txt and '7배' in txt and '기본값' not in txt,'화면 "지금 값"에 t1h · 증거금 250.00 · 7배, "기본값 사용" 없음: '+txt)
        ok('t1h' in cell and '250.00' in cell,'이력표 프리셋 칸에도 t1h · 250.00: '+cell)
        cur=R.evaluate("TNLAST?TNLAST.res.cur:null") if R.evaluate("typeof TNLAST!=='undefined'") else None
        ok(cur and cur['tf']=='1h' and cur['lev']==7 and cur['mg']==250 and ra.get('cur',{}).get('tf')=='1h','학습기가 쓴 지금 값이 t1h 프리셋(tf=1h)+증거금·배율: tf=%s lev=%s'%(cur and cur.get('tf'),cur and cur.get('lev')))
        ok(ra.get('margin')==250,'돌릴 때 증거금이 250(줄의 margin)')
        # 바꾸지 않았는지
        ok(R.evaluate("localStorage.getItem('lux_fauto')")==FA(),'학습기가 lux_fauto를 안 바꿈')
        fpa=ra.get('fp');c1.close()
        c2,R,rb,txt,cell=preset_case('없음',None)
        pb=rb.get('pre')
        ok(pb and pb['name']=='srv' and pb['dflt'] is True,'lux_fauto가 없으면 srv로 놓고 pre.dflt=true: %s'%pb)
        ok('기본값 사용' in txt and 'srv' in txt and '기본값 사용' in cell,'화면에 srv와 "기본값 사용"이 보임(지금 값 줄·이력표): '+txt)
        fpb=rb.get('fp');c2.close()
        c3,R,rc,txt,cell=preset_case('망가짐','쓰레기{{글자')
        pc=rc.get('pre');e0=len(errs)
        ok(pc and pc['name']=='srv' and pc['dflt'] is True and '기본값 사용' in txt and R.is_visible('#tn') and rc.get('fp')==fpb,'망가진 lux_fauto(쓰레기 글자)여도 안 깨지고 srv + 기본값 사용, 없을 때와 같은 입력(지문 같음)')
        c3.close()
        c3b,R,rc2,txt,cell=preset_case('모양 다름',FA(who=2))
        ok(rc2.get('pre') and rc2['pre']['dflt'] is True,'다른 회원(L002)의 lux_fauto는 쓰지 않고 srv + 기본값 사용')
        c3b.close()
        c4,R,rd,txt,cell=preset_case('t1h 증거금 300',FA(mg='300'))
        ok(rd.get('fp') and rd['fp']!=fpa,'프리셋이 같아도 증거금이 바뀌면 지문이 달라 다른 입력으로 읽힘')
        c4.close()
        c5,R,re_,txt,cell=preset_case('srv 직접',FA(p='srv',mg='1000',lev='20'))
        ok(re_.get('fp') and re_['fp']==fpb and re_['pre']['dflt'] is False,'srv를 직접 골랐으면 dflt=false지만 기본값일 때와 지문은 같음(dflt는 지문에 안 들어감)')
        c5.close()
        c6a,R,rh,txt,cell=preset_case('t1h 3·3',FA(p='t1h',tp='3',sl='3'));c6a.close()
        c6,R,rf,txt,cell=preset_case('t1h',FA(p='t1h20'))
        ok(rf.get('fp') and rf['fp']==rh['fp'] and rf['fp']!=fpa and rf['pre']['name']=='t1h','옛 이름 t1h20은 t1h로 읽히고 옮겨 담은 3·3이라 t1h 3·3과 지문이 같다(t1h 0·0과는 다름: 익절·손절이 지문에 들어감): %s'%rf.get('pre'))
        c6.close()
        c7,R,rg,txt,cell=preset_case('옛 ma1h',FA(p='ma1h'))
        ok(rg.get('fp') and rg['pre']['name']=='t1h','옛 이름 ma1h도 t1h로 적힘(익절 0·손절 8로 옮겨 담음, 지문은 %s)'%('t1h 3·3과 다름' if rg['fp']!=fpa else '같음'))
        c7.close()
    if os.environ.get('BEFORE_PRE') or os.environ.get('ONLYPRE'):
        presets();print('실패 %d건'%bad);b.close();luxskip.finish(bad,skip)
    if os.environ.get('BEFORE'):
        cx=newcx();P=pg(cx);admhelp.enter(P,U)
        P.wait_for_timeout(3000)
        k=P.evaluate("localStorage.getItem('lux_tuner')")
        ok(P.evaluate("!!document.getElementById('tn')"),'관리자 화면에 학습기 칸(#tn)이 있음')
        ok(k is not None and len(json.loads(k).get('hist',[]))>=1,'관리자 화면을 열면 lux_tuner 이력에 오늘 줄이 쌓임 (지금 값: %s)'%(k if k is None else k[:60]))
        midnight('캔들 받음')
        print('실패 %d건'%bad);b.close();luxskip.finish(bad,skip)
    # ---- 일반 화면에서는 안 돈다 ----
    cx=newcx();P=pg(cx)
    P.goto(U+'login.html');P.evaluate("sessionStorage.setItem('lux_login',JSON.stringify({id:2,at:Date.now()}))")
    for pgname in ['bot.html','main.html']:
        P.goto(U+pgname);P.wait_for_load_state('networkidle');P.wait_for_timeout(800)
        ok(P.evaluate("typeof LuxTuner")=='undefined' and P.evaluate("localStorage.getItem('lux_tuner')") is None and P.evaluate("typeof LuxTunerCalc")=='undefined','일반 화면(%s)에서는 LuxTuner가 없고 lux_tuner 키도 안 생김'%pgname)
    # ---- 관리자: 하루치 저장 ----
    P.goto(U+'login.html');P.evaluate("localStorage.setItem('lux_sig_preset','SENTINEL')")
    admhelp.enter(P,U)
    cfg0=P.evaluate("JSON.stringify(app.S.ex.cfg)")
    settle(P)
    DAY=P.evaluate("LuxTuner.kstDay(Date.now())")
    st=json.loads(P.evaluate("localStorage.getItem('lux_tuner')"))
    ok(len(st['hist'])==1 and st['hist'][0]['day']==DAY and st['hist'][0]['src']=='A','관리자 화면을 열면 오늘(%s) 줄이 한 줄 쌓임 (출처 A)'%DAY)
    row=st['hist'][0]
    ok(row['n']['bars']>200 and row['fp'] and row['cutoff']==P.evaluate("LuxTuner.cutoffOf('%s')"%DAY),'줄에 표본 수·지문·마감(그날 0시 KST)이 있음: 봉 %s개'%row['n']['bars'])
    prog=P.evaluate("window.__prog")
    ok(len(prog)>=3 and any(re.search(r'\d+/\d+',x) for x in prog),'진행 줄이 계산 중 여러 번 바뀜: %s … %s'%(prog[0] if prog else '',prog[-1] if prog else ''))
    scr=P.evaluate("[...document.querySelectorAll('#tn-gates tr[data-key]')].map(r=>({key:r.dataset.key,gate:r.dataset.gate,from:r.querySelector('[data-c=from]').textContent,to:r.querySelector('[data-c=to]').textContent,why:r.querySelector('[data-c=why]').textContent}))")
    eng=P.evaluate("TNLAST.res.rows.filter(r=>r.gate!==null).map(r=>({key:r.key,gate:r.gate,why:r.why}))")
    g=row['gates']
    ok(len(g)>0 and len(scr)==len(g)==len(eng),'관문 표 줄 수(%d) = 이력 gates(%d) = 엔진 rows(%d)'%(len(scr),len(g),len(eng)))
    ok(all(a['key']==x['key'] and a['gate']==x['gate'] and a['why']==x['why']==y['why'] and a['key']==y['key'] and a['gate']==y['gate'] for a,x,y in zip(scr,g,eng)),'화면에 그린 버린 값·관문·이유가 이력과 엔진 값 그대로')
    fmt=lambda v:(str(int(v)) if float(v).is_integer() else '%.2f'%v) if isinstance(v,(int,float)) and not isinstance(v,bool) else str(v)
    ok(all(a['from']==fmt(x['from']) and a['to']==fmt(x['to']) for a,x in zip(scr,g) if x['from'] is not None and x['to'] is not None),'버린 값(지금→후보)이 화면에 그대로(소수는 두 자리)')
    nn=P.evaluate("[...document.querySelectorAll('#tn [data-n2]')].map(e=>e.textContent.trim())")
    ok(len(nn)>0 and all(re.fullmatch(r'-?\d+\.\d{2}|-',x) for x in nn),'금액·비율 칸은 모두 소수 두 자리 (%d칸)'%len(nn))
    sm=P.inner_text('#tn-sum')
    sh=P.evaluate("LuxTuner.shadow(LuxTuner.load(),LuxTuner.kstDay(Date.now()))")
    ok('섀도' in sm and ('%d일째'%sh['days']) in sm and 'trOn' in sm and '1등' in sm,'섀도 며칠째·trOn 1등 날 수가 보임: '+sm.replace('\n',' / '))
    n0=REQ['n'];at0=row['at'];admhelp.reload(P,U);settle(P)
    st2=json.loads(P.evaluate("localStorage.getItem('lux_tuner')"))
    ok(len(st2['hist'])==1 and st2['hist'][0]['at']==at0 and REQ['n']==n0,'같은 날 다시 열어도 한 줄 · 다시 안 돌림 (캔들 요청 늘지 않음)')
    ok('이미' in P.inner_text('#tn-msg'),'다시 열면 "이미 있음" 안내: '+P.inner_text('#tn-msg'))
    node=subprocess.run(['node','-e',"process.stdout.write(require('./lux_tuner.js').demo('2026-12-19'))"],cwd=ROOT,capture_output=True,text=True).stdout
    br=P.evaluate("LuxTuner.demo('2026-12-19')")
    ok(len(node)>1000 and br==node,'같은 마감·같은 설정이면 브라우저와 node 결과가 글자까지 같음 (%d자)'%len(node))
    def paste(txt):
        P.fill('#tn-paste',txt);P.click('#tn-paste-go');P.wait_for_function("document.getElementById('tn-bres').dataset.k")
        return P.evaluate("[document.getElementById('tn-bres').dataset.k,document.getElementById('tn-bres').innerText]")
    P.evaluate("window.R0=LuxTuner.load().hist[0]")
    same=P.evaluate("LuxTuner.exportJson(R0)")
    k,t=paste(same);ok('이미 있음' in t and len(hist(P))==1,'B: 같은 줄을 붙이면 "이미 있음", 한 줄 그대로: '+t.replace('\n',' '))
    diffj=P.evaluate("(()=>{const r=JSON.parse(JSON.stringify(R0));r.cur.mb=r.cur.mb+2;r.fp=LuxTuner.fpOf(LuxTuner.fpIn(r));r.src='B';return LuxTuner.exportJson(r)})()")
    before=P.evaluate("localStorage.getItem('lux_tuner')")
    k,t=paste(diffj)
    ok(P.evaluate("localStorage.getItem('lux_tuner')")==before and '덮지 않' in t and 'mb' in t,'B: 지문이 다르면 덮지 않고 무엇이 다른지 보임: '+t.replace('\n',' '))
    bad1=P.evaluate("(()=>{const r=JSON.parse(JSON.stringify(R0));r.cur.mb=r.cur.mb+2;return LuxTuner.exportJson(r)})()")
    k,t=paste(bad1);ok(P.evaluate("localStorage.getItem('lux_tuner')")==before and '지문' in t,'B: 적힌 지문이 내용과 안 맞으면 받지 않음: '+t.replace('\n',' '))
    k,t=paste(json.dumps(dict(json.loads(same),v=2),ensure_ascii=False));ok(P.evaluate("localStorage.getItem('lux_tuner')")==before and '버전' in t,'B: 버전이 다르면 받지 않음: '+t.replace('\n',' '))
    k,t=paste('{망가진');ok(P.evaluate("localStorage.getItem('lux_tuner')")==before and 'JSON' in t,'B: 망가진 글자는 받지 않음')
    old5=P.evaluate("(()=>{const d=LuxTuner.kstDay(Date.now()-5*86400000),r=JSON.parse(JSON.stringify(R0));r.day=d;r.cutoff=LuxTuner.cutoffOf(d);r.fp=LuxTuner.fpOf(LuxTuner.fpIn(r));r.src='B';return LuxTuner.exportJson(r)})()")
    k,t=paste(old5);h=hist(P)
    ok('새 줄' in t and len(h)==2 and any(r['src']=='B' for r in h),'B: 다른 날의 맞는 줄은 받음(새 줄, 출처 B)')
    ok(P.evaluate("document.querySelectorAll('#tn-hist tr[data-day]').length")==2,'받은 뒤 이력 표가 두 줄로 바뀜')
    bt=P.evaluate("[...document.querySelectorAll('#tn button')].map(b=>b.textContent.trim())")
    ok(not any(re.search(r'쓰기|적용|반영|바꾸|넣기',x) for x in bt) and P.evaluate("!document.querySelector('#tn input[type=checkbox],#tn select')"),'학습기 칸에 적용 단추·자동 적용 스위치가 없음: %s'%bt)
    ok(P.evaluate("localStorage.getItem('lux_sig_preset')")=='SENTINEL' and P.evaluate("JSON.stringify(app.S.ex.cfg)")==cfg0,'돌린 뒤에도 lux_sig_preset과 엔진 설정이 그대로')
    ks=P.evaluate("Object.keys(localStorage).concat(Object.keys(sessionStorage))")
    ok(all(k.startswith('lux_') for k in ks),'저장 키는 모두 lux_로 시작: %s'%sorted(ks))
    ok('실거래' not in P.inner_text('body'),'"실거래"라는 낱말이 없음')
    P.evaluate("document.getElementById('tn').scrollIntoView()");P.wait_for_timeout(200)
    P.locator('#tn').screenshot(path='/tmp/shots/tun_pc.png')
    ok(P.evaluate("document.documentElement.scrollWidth<=innerWidth"),'1280px 가로 넘침 없음')
    ok(not P.is_visible('#tn-clear') and not P.is_visible('#tn-pw'),'정상일 때는 [저장 자료 지우고…] 단추와 진행 줄이 안 보임')
    for name,val in [('키 없음',None),('망가진 글자','{망가진'),('v 다름','{"v":99,"hist":[{"day":"2026-01-01"}]}'),('모양 다름','[1,2]')]:
        P.evaluate("v=>{if(v===null)localStorage.removeItem('lux_tuner');else localStorage.setItem('lux_tuner',v)}",val)
        e0=len(errs);admhelp.reload(P,U);settle(P)
        stt=P.evaluate("document.getElementById('tn').dataset.st");vis=P.is_visible('#tn')
        if val is None:
            ok(vis and stt=='idle' and len(hist(P))==1 and len(errs)==e0,'불러오기(%s): 화면 정상, 오늘 줄이 새로 쌓임'%name)
        else:
            ok(vis and stt=='bad' and P.evaluate("localStorage.getItem('lux_tuner')")==val and len(errs)==e0 and P.evaluate("document.querySelectorAll('#ml tr').length")>0,'불러오기(%s): 화면이 안 깨지고 옛 자료도 그대로 두고 안내함: %s'%(name,P.inner_text('#tn-msg')[:60]))
    P.click('#tn-clear');settle(P)
    ok(P.evaluate("document.getElementById('tn').dataset.st")=='idle' and len(hist(P))==1,'[저장 자료 지우고 새로 시작] 뒤 새로 쌓임')
    cx2=newcx();Q=pg(cx2);MODE['fail']=True
    admhelp.enter(Q,U);settle(Q)
    h=hist(Q)
    ok(len(h)==1 and h[0]['src']=='skip' and h[0]['fp'] is None,'캔들을 못 받으면 오늘은 "안 돌림"으로 남음: '+h[0]['reason'])
    ok(Q.evaluate("document.querySelectorAll('#tn-hist tr[data-day] [data-fill]').length")==1 and '안 돌림' in Q.inner_text('#tn-hist'),'화면에 "안 돌림" 날과 [채우기]가 보임')
    MODE['fail']=False;Q.click('#tn-hist [data-fill]');settle(Q)
    h=hist(Q)
    ok(len(h)==1 and h[0]['src']=='A' and h[0]['fp'] and h[0]['n']['bars']>200,'나중에 [채우기]로 그 날짜 마감으로 채움 (한 줄, 출처 A)')
    Q.evaluate("(()=>{const d3=LuxTuner.kstDay(Date.now()-3*86400000);const st=LuxTuner.empty();st.hist=[LuxTuner.skipRow(d3,'시험용 옛 줄',1)];LuxTuner.save(st)})()")
    admhelp.reload(Q,U);settle(Q)
    h=hist(Q)
    sk=[r['day'] for r in h if r['src']=='skip']
    ok(len(h)==4 and len(sk)==3 and h[0]['src']=='A','쉰 날(어제·그제)은 "안 돌림" 줄로 남고 오늘만 계산함: '+str([(r['day'],r['src']) for r in h]))
    yd=sk[0]
    Q.evaluate("window.R0=LuxTuner.load().hist[0]")
    byj=Q.evaluate("d=>{const r=JSON.parse(JSON.stringify(R0));r.day=d;r.cutoff=LuxTuner.cutoffOf(d);r.fp=LuxTuner.fpOf(LuxTuner.fpIn(r));r.src='B';return LuxTuner.exportJson(r)}",yd)
    Q.fill('#tn-paste',byj);Q.click('#tn-paste-go');Q.wait_for_function("document.getElementById('tn-bres').dataset.k")
    h=hist(Q)
    ok('채움' in Q.inner_text('#tn-bres') and [r['src'] for r in h if r['day']==yd]==['B'],'B 붙여넣기로 "안 돌림" 날을 채움(출처 B)')
    ok(errs==[],'화면 오류 없음: %s'%errs[:3])
    cx2.close()
    # ---- 자정 넘김: 캔들 받음 / 못 받음 ----
    midnight('캔들 받음')
    MODE['fail']=True;midnight('캔들 못 받음→안 돌림');MODE['fail']=False
    presets()
    # ---- 390px ----
    cx3=newcx(390);Z=pg(cx3);admhelp.enter(Z,U);settle(Z)
    Z.evaluate("document.getElementById('tn').scrollIntoView()");Z.wait_for_timeout(200)
    Z.locator('#tn').screenshot(path='/tmp/shots/tun_phone.png')
    ok(Z.evaluate("document.documentElement.scrollWidth<=innerWidth"),'390px 가로 넘침 없음 (scrollWidth %d / %d)'%(Z.evaluate("document.documentElement.scrollWidth"),Z.evaluate("innerWidth")))
    ok(Z.evaluate("(()=>{const r=document.getElementById('tn').getBoundingClientRect();return r.right<=innerWidth+1&&r.left>=-1})()"),'390px 학습기 칸이 화면 폭 안에 있음')
    ok(errs==[],'(390px 포함) 화면 오류 없음: %s'%errs[:3])
    print('실패 %d건'%bad);b.close();luxskip.finish(bad,skip)
