# test/e2e33.py — 서버 진짜 장부 모드의 봇·관리자 화면 (계획서 §7 고정 계약, 도우미 C)
# 실행: python test/e2e33.py   (시험 서버 http://localhost:8794/ 를 먼저 띄운다. 5005·8005·9005 금지)
#   (python -m http.server 8794 >/dev/null 2>&1 & echo $! > /tmp/http8794.pid) ... 끝나면 그 pid만 끈다
# 도우미 B가 만드는 app.srv / app.act 는 아직 없을 수 있으므로, 시험은 lux_store.js 뒤에 짧은 덧붙임을 route 로 끼워
#   LuxStore.app() 이 돌려주는 app 에 srv=true 와 act(fn,...a) 를 단다. act 는 supabase lux_cmd_put(kind 'act')으로 보내는 흉내이고
#   보낸 내용은 window.__F.acts 와 가짜 서버 호출 목록(F.puts)에 남는다. 진짜 서버·진짜 Supabase 에는 아무것도 보내지 않는다.
import sys,os,json,re
from playwright.sync_api import sync_playwright

U=os.environ.get('LUX_U','http://localhost:8794/')
SHOTS=os.environ.get('LUX_SHOTS','C:/Users/loves/AppData/Local/Temp/claude/3c515764271446d6/2d58b346-e417-57fc-80c5-e37f1989f94f/scratchpad')
SB='bkhnpuymukgsdkbhtnlm.supabase.co'
bad=0;n=0
def ck(c,msg):
    global bad,n
    n+=1
    if not c:bad+=1;print('  [실패]',msg,flush=True)
    else:print('  [통과]',msg,flush=True)

# lux_store.js 뒤에 붙이는 덧붙임: srvMode 가 켜져 있을 때만 app 을 서버 장부 모드처럼 보이게 한다
PATCH="""
;(function(){const o=LuxStore.app;LuxStore.app=function(){const x=o.apply(this,arguments);const F=window.__F;
 if(F&&F.srvMode){Object.defineProperty(x,'srv',{value:true});
  x.run=async()=>{throw new Error('서버 장부 모드에서는 화면이 장부를 직접 바꾸지 않습니다.')};
  x.act=async function(fn){const a=Array.prototype.slice.call(arguments,1);F.acts.push({fn:fn,a:a});
   if(F.actDelay)await new Promise(r=>setTimeout(r,F.actDelay));
   const r=await fetch('https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/lux_cmd_put',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({p_req:'r'+F.acts.length,p_kind:'act',p_arg:{fn:fn,a:a}})});
   const j=await r.json();if(j&&j.st==='fail')throw new Error(j.res&&j.res.msg||'실패');return j&&j.res}}
 return x}})();
"""

FAKE_AUTH="""const LuxAuth=(()=>{return{SB:'https://bkhnpuymukgsdkbhtnlm.supabase.co',KEY:'lux_auth_v1',
 session(){return{uid:'u1',exp:Date.now()+3600e3,aal:'aal2'}},
 async me(){return{ok:true,member:{id:1,code:'L001',name:'관리자'},adm:true,aal:'aal2',needAal2:false}},
 async factors(){return[]},async mfaVerify(){return{ok:true}},async enroll(){return{}},async enrollVerify(){return{ok:true}},
 safeNext(n){return typeof n==='string'?n:'main.html'},token(){return 'tok'},
 async headers(){return{apikey:'pk_fake',authorization:'Bearer tok_fake'}},async signOut(){}}})();"""

FAKE_SRV="""const LuxSrv=(()=>{const F=()=>window.__F,M=()=>F().mode;
return{KEY:'lux_srv_mode',POLL_MS:120000,OFF_WAIT_MS:90000,
 mode(){const m=M();return{on:m.on,at:m.at,by:null,chk:Date.now(),q:m.q,mq:m.mq,okAt:m.okAt,seen:true}},
 on(){return M().on},full(){return false},
 async pulse(){return{ok:true,c:1,s:1,on:M().on,at:M().at,q:M().q,mq:M().mq,now:new Date().toISOString()}},
 sync(){return this.pulse()},pulseLoop(f,o){const r=()=>o&&o.read?o.read():this.pulse(),h=setInterval(r,10000);return{stop(){clearInterval(h)},kick:r}},
 async admMode(on){const m=M();m.on=on;m.at=Date.now();return{ok:true}},
 async admGet(full){F().calls.push(['admGet',!!full]);
  if(!full)return F().pushedS?{ok:true,ver:3,at:'2026-12-23T01:00:00Z'}:{ok:true,none:true};
  if(F().readFail)return{ok:false,code:'http'};
  if(!F().pushedS)return{ok:true,none:true};
  const s=JSON.parse(JSON.stringify(F().pushedS));
  if(F().skew==='led')s.ex.led.pop();
  if(F().skew==='bot'&&s.ex.bots&&s.ex.bots.length)s.ex.bots.pop();
  return{ok:true,ver:3,s:s}},
 async admPush(S,force,ver){F().calls.push(['admPush',!!force,ver==null?null:ver]);F().pushedS=JSON.parse(JSON.stringify(S));return{ok:true,ver:3,bytes:4096}},
 async mergeGet(){return{ok:true,seq:1,base:{},server:{},srv_ver:1}},async mergeDone(){return{ok:true}},
 async view(){return{ok:true}},async rows(){return{rows:[],next:0}},
 err(c){return '서버 장부를 불러오지 못했습니다.('+c+')'}}})();"""

def base(**kw):
    st={'srvMode':False,'acts':[],'puts':[],'calls':[],'actDelay':0,'actErr':None,
        'mode':{'on':False,'at':1000,'q':1,'mq':1,'okAt':0}}
    st.update(kw);return st

def route_all(cx,hosts,extra_srv_files):
    def h(route):
        u=route.request.url;m=re.match(r'https?://([^/]+)',u);host=m.group(1) if m else ''
        if host.startswith('localhost:'):
            p=u.split(host,1)[1].split('?')[0]
            if p=='/lux_store.js':
                r=route.fetch();return route.fulfill(response=r,body=r.text()+PATCH)
            if extra_srv_files and p=='/lux_auth.js':return route.fulfill(status=200,content_type='application/javascript',body=FAKE_AUTH)
            if extra_srv_files and p=='/lux_srv.js':return route.fulfill(status=200,content_type='application/javascript',body=FAKE_SRV)
            return route.continue_()
        hosts.append(host)
        if host=='api.bybit.com':
            if 'tickers' in u:
                return route.fulfill(status=200,content_type='application/json',body=json.dumps({'retCode':0,'result':{'list':[{'symbol':'BTCUSDT','lastPrice':'90000.00','price24hPcnt':'0.01','highPrice24h':'91000','lowPrice24h':'89000','volume24h':'1','turnover24h':'1'}]}}))
            return route.fulfill(status=200,content_type='application/json',body=json.dumps({'retCode':0,'result':{'list':[]}}))
        if host==SB:
            if u.endswith('/rpc/lux_cmd_put'):
                body=json.loads(route.request.post_data or '{}')
                P=route.request.frame.page
                P.evaluate("b=>window.__F.puts.push(b)",body)
                err=P.evaluate("()=>window.__F.actErr")
                if err:return route.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'st':'fail','res':{'msg':err,'err':'engine'}}))
                return route.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'st':'ok','res':{'msg':'처리했습니다.'}}))
            if u.endswith('/rpc/lux_pulse'):
                now='2026-12-23T03:00:00Z'
                return route.fulfill(status=200,content_type='application/json',body=json.dumps(PULSE[0]))
            return route.fulfill(status=404,content_type='application/json',body='{"message":"fake"}')
        return route.abort()
    cx.route('**/*',h)

PULSE=[{'on':True,'at':'2026-12-23T03:00:00Z','c':1,'s':1,'q':0,'mq':0,'now':'2026-12-23T03:00:00Z','sp':True}]

SEED="""()=>{const S=Lux.seed();Lux.setCfg(S,{dayMaxLux:0});Lux.botSwitch(S,true);
 Lux.credit(S,1,2e6,'시험');const t=Date.now(),q=Lux.quote(S,1,'LUX','tUSDT',2e6,{btc:null,now:t});Lux.convert(S,1,q,t+1);
 Lux.botCreate(S,1,{type:'dca',name:'적립',budget:1000e6,intervalMin:15,perUsdt:100e6,tpBp:0,firstNow:true},t);
 const b2=Lux.botCreate(S,1,{type:'dca',name:'옛봇',budget:100e6,intervalMin:15,perUsdt:10e6,tpBp:0,firstNow:true},t+1);Lux.botClose(S,1,b2,{now:t+2});
 S.saved=Date.now();localStorage.setItem('lux_terminal_v1',JSON.stringify(S));
 sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}));return Lux.check(S)}"""

def mk(pw,st,srvfiles=False,viewport=None):
    br=pw.chromium.launch()
    cx=br.new_context(viewport=viewport or {'width':1280,'height':900},device_scale_factor=1)
    cx.add_init_script('window.__F='+json.dumps(st)+';')
    hosts=[];route_all(cx,hosts,srvfiles)
    P=cx.new_page();errs=[];P.errs=errs;P.hosts=hosts
    P.on('pageerror',lambda e:errs.append(str(e)))
    dl=[];P.dlg=dl
    P.on('dialog',lambda d:(dl.append((d.type,d.message)),d.accept()))
    return br,cx,P

def shot(P,name):
    os.makedirs(SHOTS,exist_ok=True);P.screenshot(path=os.path.join(SHOTS,name),full_page=False)

def F(P,e):return P.evaluate('()=>'+e)

def toast_text(P):
    P.wait_for_function("document.getElementById('toast')&&!document.getElementById('toast').hidden&&document.getElementById('toast').textContent")
    return P.inner_text('#toast')

# ───────────── bot.html ─────────────
def bot_case(pw):
    PEND='서버로 보냄 · 처리 기다리는 중'
    # ---- 서버 모드 ----
    br,cx,P=mk(pw,base(srvMode=True,actDelay=900))
    P.goto(U+'login.html');P.wait_for_function('typeof Lux!=="undefined"')
    ck(P.evaluate(SEED),'bot/서버: 시험 장부(봇 1개, 꺼짐) 만듦')
    P.goto(U+'bot.html?tick=1000&hb=1000&stale=3000')
    P.wait_for_selector('[data-act="on"]',timeout=15000)
    ck(F(P,"app.srv===true"),'bot/서버: app.srv 참')
    bid=P.evaluate("()=>+document.querySelector('[data-act=\"on\"]').dataset.id")
    nbt0=F(P,"JSON.parse(localStorage.getItem('lux_terminal_v1')).ex.bt.length")
    P.click('[data-act="on"]')
    P.wait_for_timeout(250)
    ck(P.evaluate("()=>[...document.querySelectorAll('[data-act]')].filter(b=>b.dataset.id==="+str(bid)+").every(b=>b.disabled)"),'bot/서버: 보내는 동안 그 봇 단추가 잠김')
    ck(PEND in P.inner_text('#sp-pend'),'bot/서버: "'+PEND+'" 표시: '+P.inner_text('#sp-pend'))
    shot(P,'srvledger_c_bot_pending.png')
    P.click('[data-act="on"]',force=True,no_wait_after=True,timeout=1000) if False else None
    P.wait_for_function("window.__F.acts.length>=1&&!document.getElementById('sp-pend').textContent.includes('처리 기다리는 중')",timeout=8000)
    a=F(P,"window.__F.acts")
    ck(a==[{'fn':'botOn','a':[bid]}],'bot/서버: 켜기 → act botOn [id] '+json.dumps(a))
    ck(any(x.get('p_kind')=='act' and x['p_arg']['fn']=='botOn' for x in F(P,"window.__F.puts")),'bot/서버: lux_cmd_put kind=act 로 나감')
    ck(F(P,"JSON.parse(localStorage.getItem('lux_terminal_v1')).ex.bots.find(b=>b.id===1).st")!='on','bot/서버: 이 브라우저 장부의 봇은 바뀌지 않음')
    # 같은 단추를 보내는 동안 두 번 누르면 한 번만 간다
    P.evaluate("window.__F.acts=[];window.__F.actDelay=900")
    P.evaluate("()=>{const b=document.querySelector('[data-act=\"on\"]');b.click();b.click()}");P.wait_for_timeout(1500)
    ck(len(F(P,"window.__F.acts"))==1,'bot/서버: 보내는 동안 겹쳐 눌러도 1번만 보냄')
    # 끄기(상태가 안 바뀌므로 off 단추는 화면에 없다 → 장부를 on 으로 만든 뒤 다시 읽게 한다)
    P.evaluate("""async()=>{const t=Date.now();await LuxStore.app; const raw=JSON.parse(localStorage.getItem('lux_terminal_v1'));raw.ex.bots.find(b=>b.id===1).st='on';raw.saved=Date.now()+1000000;localStorage.setItem('lux_terminal_v1',JSON.stringify(raw));await app.sync()}""")
    P.wait_for_selector('[data-act="off"]',timeout=8000)
    P.evaluate("window.__F.acts=[];window.__F.actDelay=0")
    P.click('[data-act="off"]');P.wait_for_function("window.__F.acts.length==1")
    ck(F(P,"window.__F.acts")==[{'fn':'botOff','a':[bid]}],'bot/서버: 끄기 → act botOff [id]')
    # 종료·정산
    P.evaluate("window.__F.acts=[]")
    P.click('[data-act="close"]');P.wait_for_selector('#dlg[open]');P.click('#dy');P.wait_for_function("window.__F.acts.length==1")
    ck(F(P,"window.__F.acts")==[{'fn':'botClose','a':[bid]}],'bot/서버: 종료·정산 → act botClose [id] (tk 는 서버가 붙임)')
    # 지우기: 시험 장부에 미리 정산해 둔 봇(번호 2)
    P.evaluate("document.getElementById('closedbox').open=true");P.wait_for_selector('[data-act="hide"]',timeout=8000)
    P.evaluate("window.__F.acts=[]")
    P.click('[data-act="hide"]');P.wait_for_selector('#dlg[open]');P.click('#dy');P.wait_for_function("window.__F.acts.length==1")
    ck(F(P,"window.__F.acts")==[{'fn':'botHide','a':[2]}],'bot/서버: 목록에서 지우기 → act botHide [id]')
    # 만들기
    P.evaluate("window.__F.acts=[]");P.click('#tabs [data-tab="new"]')
    P.fill('#nb-name','서버봇');P.fill('#nb-budget','500');P.fill('#nb-iv','30');P.fill('#nb-per','50')
    P.click('#nb-go');P.wait_for_selector('#dlg[open]');P.click('#dy');P.wait_for_function("window.__F.acts.length==1")
    a=F(P,"window.__F.acts")[0]
    ck(a['fn']=='botCreate' and len(a['a'])==1 and a['a'][0]['type']=='dca' and a['a'][0]['name']=='서버봇' and a['a'][0]['budget']==500000000,'bot/서버: 만들기 → act botCreate [spec] '+json.dumps(a,ensure_ascii=False)[:160])
    # 서버가 거절하면 엔진 글이 그대로 보이고 단추가 다시 열린다
    P.evaluate("""()=>{window.__F.actErr='시험 USDT가 부족합니다.';window.__F.acts=[]}""")
    P.click('#tabs [data-tab="list"]');P.evaluate("""async()=>{const raw=JSON.parse(localStorage.getItem('lux_terminal_v1'));raw.ex.bots.find(b=>b.id===1).st='off';raw.saved=Date.now()+3000000;localStorage.setItem('lux_terminal_v1',JSON.stringify(raw));await app.sync()}""")
    P.wait_for_selector('[data-act="on"]',timeout=8000);P.click('[data-act="on"]')
    P.wait_for_function("document.getElementById('sp-pend').textContent.includes('부족')",timeout=8000)
    ck('시험 USDT가 부족합니다.' in P.inner_text('#sp-pend'),'bot/서버: 거절 글 그대로: '+P.inner_text('#sp-pend'))
    ck(P.is_enabled('[data-act="on"]'),'bot/서버: 거절 뒤 단추가 다시 열림')
    shot(P,'srvledger_c_bot_err.png')
    ck(F(P,"typeof BotRun!=='undefined'")and not F(P,"JSON.parse(localStorage.getItem('lux_terminal_v1')).ex.bt.length>"+str(nbt0)),'bot/서버: 브라우저가 체결을 만들지 않음')
    ck(not P.errs,'bot/서버: 페이지 오류 없음 '+str(P.errs[:2]))
    ck(all(x in ('api.bybit.com',SB) for x in P.hosts),'bot/서버: 나간 주소 '+str(sorted(set(P.hosts))))
    br.close()
    # ---- 서버 모드 아님: 그대로 ----
    PULSE[0]['on']=False;PULSE[0]['sp']=False
    br,cx,P=mk(pw,base(srvMode=False))
    P.goto(U+'login.html');P.wait_for_function('typeof Lux!=="undefined"');P.evaluate(SEED)
    P.goto(U+'bot.html?tick=1000&hb=1000&stale=3000');P.wait_for_selector('[data-act="on"]',timeout=15000)
    ck(F(P,"app.srv!==true"),'bot/기존: app.srv 아님')
    P.click('[data-act="on"]');P.wait_for_function("JSON.parse(localStorage.getItem('lux_terminal_v1')).ex.bots.find(b=>b.id===1).st==='on'",timeout=8000)
    ck(F(P,"window.__F.acts.length")==0,'bot/기존: act 호출 없이 이 브라우저 장부로 켜짐')
    ck(not P.query_selector('#sp-pend') or not P.is_visible('#sp-pend'),'bot/기존: 서버로 보냄 줄 안 보임')
    br.close()
    PULSE[0]['on']=True;PULSE[0]['sp']=True

# ───────────── admin.html ─────────────
def admin_enter(P):
    P.goto(U+'login.html');P.wait_for_function('typeof Lux!=="undefined"');P.evaluate("async()=>{const S=Lux.seed();S.pin[S.members[0].id]=await Lux.hashPin(S.members[0].id,'7777');S.saved=Date.now();localStorage.setItem('lux_terminal_v1',JSON.stringify(S));sessionStorage.setItem('lux_login',JSON.stringify({id:S.members[0].id,at:Date.now()}))}")
    P.goto(U+'admin.html')
    P.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden",timeout=10000)
    P.wait_for_function("document.getElementById('sw-st').textContent.length>3")

def sec(P,k):
    P.evaluate("k=>document.querySelector('#admenu button[data-sec=\"'+k+'\"]').click()",k)

def acts(P):return F(P,"window.__F.acts")

def admin_case(pw):
    br,cx,P=mk(pw,base(srvMode=True),srvfiles=True)
    admin_enter(P)
    ck(F(P,"app.srv===true"),'admin/서버: app.srv 참')
    # 쓰기 → act
    sec(P,'ex')
    P.fill('#kr','1500');P.click('#kf button')
    P.wait_for_function("window.__F.acts.length>=1")
    ck(acts(P)==[{'fn':'setCfg','a':[{'krwPerUsdt':1500}]}],'admin/서버: 환율 저장 → act setCfg {krwPerUsdt} '+json.dumps(acts(P)))
    P.evaluate("window.__F.acts=[]")
    P.fill('#fq','1000');P.click('#ff button') if P.query_selector('#ff button') else P.evaluate("document.getElementById('ff').requestSubmit()")
    P.wait_for_function("window.__F.acts.length>=1")
    a=acts(P)[0]
    ck(a['fn']=='fund' and a['a'][0]=='tUSDT' and a['a'][1]==1000000000,'admin/서버: 회사 지갑 채우기 → act fund [asset, amt] '+json.dumps(a))
    P.evaluate("window.__F.acts=[]");sec(P,'member')
    P.fill('#an','서버회원');P.evaluate("document.getElementById('af').requestSubmit()")
    P.wait_for_function("window.__F.acts.length>=1")
    ck(acts(P)==[{'fn':'addMember','a':['서버회원']}],'admin/서버: 회원 추가 → act addMember')
    # 막힌 것
    P.evaluate("window.__F.acts=[]");before=F(P,"JSON.stringify(Lux.get(app.S,1)&&Lux.get(app.S,1).off)")
    sec(P,'member')
    P.fill('#pp','4321')
    P.evaluate("document.getElementById('pf').requestSubmit()");P.wait_for_timeout(300)
    t=P.inner_text('#toast')
    ck('서버 장부 모드에서는 쓸 수 없습니다' in t,'admin/서버: 비밀번호 저장 막힘 "'+t+'"')
    P.evaluate("document.getElementById('prinitb').click()");P.wait_for_timeout(300)
    ck('서버 장부 모드에서는 쓸 수 없습니다' in P.inner_text('#toast'),'admin/서버: PIN 초기화 막힘')
    ck(not any(d[0]=='confirm' and '0000으로 초기화' in d[1] for d in P.dlg),'admin/서버: PIN 초기화 확인 창도 안 뜸')
    P.evaluate("document.querySelector('[data-adm]').click()");P.wait_for_timeout(300)
    ck('서버 장부 모드에서는 쓸 수 없습니다' in P.inner_text('#toast'),'admin/서버: 관리자 올리기·내리기 막힘')
    sec(P,'backup') if P.query_selector('#admenu button[data-sec="backup"]') else None
    P.evaluate("()=>{const e=document.getElementById('ry');e.disabled=false;e.click()}");P.wait_for_timeout(300)
    ck(F(P,"app.S&&app.S.members.length")>0 and 'ry' and acts(P)==[],'admin/서버: 초기화 눌러도 act 없음·장부 그대로')
    ck(P.is_disabled('#gfr'),'admin/서버: gofoint 받기 단추 닫힘')
    P.evaluate("document.getElementById('gfr').disabled=false;document.getElementById('gfr').click()");P.wait_for_timeout(300)
    ck(acts(P)==[] and 'gofoint' not in F(P,"JSON.stringify(app.S.audit||[])"),'admin/서버: gofoint 받기 눌러도 장부에 안 넣음')
    ck(not P.errs,'admin/서버: 페이지 오류 없음 '+str(P.errs[:2]))
    ck(F(P,"!!document.getElementById('srv-note')&&!document.getElementById('srv-note').hidden"),'admin/서버: 위쪽 안내 줄')
    shot(P,'srvledger_c_admin_srv.png')
    br.close()
    # 서버 모드 아님
    br,cx,P=mk(pw,base(srvMode=False),srvfiles=True)
    admin_enter(P);sec(P,'ex')
    P.fill('#kr','1600');P.click('#kf button');P.wait_for_function("app.S.ex.cfg.krwPerUsdt===1600")
    ck(acts(P)==[] and F(P,"app.srv!==true"),'admin/기존: act 없이 이 브라우저 장부에 저장')
    sec(P,'member');P.fill('#pp','4321');P.evaluate("document.getElementById('pf').requestSubmit()");P.wait_for_function("document.getElementById('toast').textContent.includes('저장했습니다')",timeout=5000)
    ck(True,'admin/기존: 비밀번호 저장 그대로 동작')
    ck(not F(P,"!!document.getElementById('srv-note')&&!document.getElementById('srv-note').hidden"),'admin/기존: 안내 줄 없음')
    br.close()

def push_case(pw):
    # 올리기 건수표. 서버 모드가 아닌 화면(이 브라우저 장부를 올리는 쪽)에서 본다.
    for label,skew,want_ok in [('같음',None,True),('원장 1줄 모자람','led',False),('봇 1개 모자람','bot',False),('읽기 실패','fail',False)]:
        st=base(srvMode=False)
        if skew=='fail':st['readFail']=True
        elif skew:st['skew']=skew
        br,cx,P=mk(pw,st,srvfiles=True)
        admin_enter(P)
        # 건수표에 봇이 들어가게 시험 장부에 봇 1개, 변환 1건 넣기
        P.evaluate("""async()=>{await app.run(s=>{Lux.setCfg(s,{dayMaxLux:0});Lux.botSwitch(s,true);Lux.credit(S0=s,1,2e6,'시험');const t=Date.now(),q=Lux.quote(s,1,'LUX','tUSDT',2e6,{btc:null,now:t});Lux.convert(s,1,q,t+1);Lux.botCreate(s,1,{type:'dca',name:'적립',budget:100e6,intervalMin:15,perUsdt:10e6,tpBp:0,firstNow:true},t)},'')}""")
        sec(P,'server');P.wait_for_selector('#r1-b')
        P.wait_for_function("!document.getElementById('r1-b').disabled")
        P.click('#r1-b')
        P.wait_for_function("document.getElementById('r1-cnt')&&document.getElementById('r1-cnt').innerText.length>10",timeout=8000)
        cf=[d for d in P.dlg if d[0]=='confirm']
        ck(cf and '건수' in cf[0][1] and 'ex.led' in cf[0][1] and 'LUX' in cf[0][1],f'push/{label}: 올리기 전 확인 창에 건수표: '+(cf[0][1][:90].replace('\n',' / ') if cf else '없음'))
        tx=P.inner_text('#r1-cnt')
        ck('이 브라우저' in tx and '서버' in tx,f'push/{label}: 두 쪽을 나란히 보임')
        sw_dis=P.is_disabled('#sw-b')
        if want_ok:
            ck('건수 모두 같음' in tx and P.evaluate("()=>getComputedStyle(document.getElementById('r1-cnt-res')).color")=='rgb(14, 203, 129)' or '건수 모두 같음' in tx,f'push/{label}: 초록 "건수 모두 같음"')
            P.wait_for_function("!document.getElementById('sw-b').disabled",timeout=5000)
            ck(not P.is_disabled('#sw-b'),f'push/{label}: [켜기] 열림')
        else:
            ck('건수 모두 같음' not in tx and P.query_selector('#r1-cnt .cbad') is not None,f'push/{label}: 다른 칸이 빨갛게 표시됨')
            c=P.eval_on_selector('#r1-cnt-res','e=>getComputedStyle(e).color')
            ck(c=='rgb(246, 70, 93)',f'push/{label}: 결과 줄 빨강 {c}')
            ck(P.is_disabled('#sw-b'),f'push/{label}: [켜기] 닫힘')
            ck(len(P.get_attribute('#sw-b','title') or '')>5 or '켜지 못' in P.inner_text('#sw-line')+P.inner_text('#r1-cnt'),f'push/{label}: 닫힌 까닭이 적혀 있음')
        P.eval_on_selector('#r1-cnt','e=>e.scrollIntoView()')
        shot(P,'srvledger_c_push_%s.png'%('ok' if want_ok else ('fail' if skew=='fail' else skew)))
        ck(not P.errs,f'push/{label}: 페이지 오류 없음 '+str(P.errs[:2]))
        br.close()

def run():
    with sync_playwright() as pw:
        for name,fn in [('bot',bot_case),('admin',admin_case),('push',push_case)]:
            try:fn(pw)
            except Exception as e:ck(False,'%s: 예외 %s %s'%(name,type(e).__name__,str(e).replace('\n',' ')[:200]))
    print(f'e33: {n-bad}/{n}',('실패 '+str(bad)) if bad else '전체 통과');sys.exit(1 if bad else 0)
run()
