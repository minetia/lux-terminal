# test/e2e24.py — 관리자 구글 확인 · 스위치 카드(올리기 뒤에만 켜기) · 합치기 · TOTP 등록 · 회원 연결 · shadow 구글 경로 (§8 E24)
# 실행: python test/e2e24.py   (시험 서버 http://localhost:8768/ 를 먼저 띄운다. 5005·8005·9005 금지)
# 계약 모양(§10)의 가짜 LuxAuth·LuxSrv·LuxMerge를 route 로 lux_auth.js·lux_srv.js·lux_merge.js 자리에 끼워 넣는다.
# 가짜 supabase 응답도 route 로 처리한다. 진짜 서버·진짜 파일의 동작은 이 시험이 보지 않는다.
import sys,os,json,re
from playwright.sync_api import sync_playwright

U=os.environ.get('LUX_U','http://localhost:8768/')
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS=os.environ.get('LUX_SHOTS','E:/md/lux/shots_20261223')
bad=0;n=0
def ck(c,msg):
    global bad,n
    n+=1
    if not c:
        bad+=1;print('  [실패]',msg)
    else:
        print('  [통과]',msg)

FAKE_AUTH="""const LuxAuth=(()=>{const F=()=>window.__F;
return{SB:'https://bkhnpuymukgsdkbhtnlm.supabase.co',KEY:'lux_auth_v1',
 session(){return F().sess?{uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}:null},
 async me(a,o){F().calls.push(['me',!!(o&&o.force)]);return JSON.parse(JSON.stringify(F().me))},
 async factors(){return F().factors},
 async mfaVerify(id,c){F().calls.push(['mfa',id]);if(c==='123456'){F().me.needAal2=false;F().me.adm=F().admAfter!==false;F().me.ok=true;F().me.aal='aal2';return{ok:true}}return{ok:false,code:'bad'}},
 async enroll(){F().calls.push(['enroll']);return{id:'fx1',qr:'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="#000"/></svg>',secret:'SECRETXYZ'}},
 async enrollVerify(id,c){F().calls.push(['enrollVerify',id]);return{ok:c==='123456'}},
 async headers(){return{apikey:'pk_fake',authorization:'Bearer tok_fake'}},
 async signOut(){}}})();"""

FAKE_SRV="""const LuxSrv=(()=>{const F=()=>window.__F,M=()=>F().mode;
return{KEY:'lux_srv_mode',POLL_MS:120000,OFF_WAIT_MS:90000,
 mode(){const m=M();return{on:m.on,at:m.at,by:null,chk:Date.now(),q:m.q,mq:m.mq,okAt:m.okAt,seen:true}},
 on(){return M().on},
 async pulse(){F().calls.push(['pulse']);const m=M();return{ok:true,c:1,s:1,on:m.on,at:m.at,q:m.q,mq:m.mq,now:new Date().toISOString()}},
 sync(){return this.pulse()},pulseLoop(f,o){const r=()=>o&&o.read?o.read():this.pulse(),h=setInterval(r,10000);return{stop(){clearInterval(h)},kick:r}},
 async admMode(on){F().calls.push(['admMode',on]);const r=F().modeRes[on?'on':'off'];if(r.ok){const m=M();m.on=on;m.at=Date.now();if(!on){m.q+=1;m.okAt=Date.now()+90000}}return JSON.parse(JSON.stringify(r))},
 async admGet(full){F().calls.push(['admGet',!!full]);if(full&&F().pushedS)return{ok:true,ver:3,s:F().pushedS};return JSON.parse(JSON.stringify(F().getRes))},
 async admPush(S,force,ver){F().calls.push(['admPush',!!force,ver==null?null:ver,S&&S.members?S.members.length:-1]);F().pushedS=JSON.parse(JSON.stringify(S));return JSON.parse(JSON.stringify(F().pushRes))},
 async mergeGet(){F().calls.push(['mergeGet']);return JSON.parse(JSON.stringify(F().mergeGetRes))},
 arcUndoAll(s,h){F().calls.push(['arcUndoAll',h.length]);return Object.assign(JSON.parse(JSON.stringify(s)),{undone:h.length})},
 async mergeDone(seq,ver){F().calls.push(['mergeDone',seq,ver]);const r=F().doneRes;if(r.ok){M().mq=M().q}return JSON.parse(JSON.stringify(r))},
 async view(prev){F().calls.push(['view']);return JSON.parse(JSON.stringify(F().viewRes))},
 async rows(kind,since){F().calls.push(['rows',kind]);return{rows:[],next:0}},
 err(c){return '서버 장부를 불러오지 못했습니다.('+c+')'}}})();"""

FAKE_MERGE="""const LuxMerge=(()=>{const F=()=>window.__F;
return{merge(b,l,s,o){F().calls.push(['merge',typeof(o&&o.Lux)]);F().calls.push(['mergeSrv',JSON.stringify(s)]);const r=F().mergeRes;if(!r.ok)return JSON.parse(JSON.stringify(r));const S=JSON.parse(JSON.stringify(l));S.members[0].name=S.members[0].name+'*합침';return{ok:true,S,rep:{srvPos:2,srvLed:3,renum:[[1,5]],audit:1,whole:r.whole===true}}},
 diff(b,x){return{posNew:1,posClosed:2,ledNew:3,ledFut:2,ledSpot:1}}}})();"""

def base_state():
    return {
     'sess':True,'factors':[],
     'me':{'ok':True,'member':{'id':1,'code':'L001','name':'관리자'},'adm':True,'aal':'aal2','needAal2':False},
     'mode':{'on':False,'at':1000,'q':1,'mq':1,'okAt':0},
     'modeRes':{'on':{'ok':True},'off':{'ok':True}},
     'getRes':{'ok':True,'none':True},'pushRes':{'ok':True,'ver':3,'bytes':4096},
     'mergeGetRes':{'ok':True,'seq':2,'base':{'b':1},'server':{'s':1},'srv_ver':9},
     'mergeRes':{'ok':True},'doneRes':{'ok':True},
     'viewRes':{'ok':True,'at':'2026-12-23T01:00:00Z','now':'2026-12-23T01:01:00Z','ver':5,'member':{'code':'L001','name':'서버회원'},'fut_on':True,'max_lev':20,'fut_bal':12345,'fauto':None,'pos':[]},
     'calls':[]}

HOSTS=[]
def route_all(cx,jsfiles=True,extra=None):
    def h(route):
        u=route.request.url
        m=re.match(r'https?://([^/]+)',u);host=m.group(1) if m else ''
        if host.startswith('localhost:'):
            p=u.split(host,1)[1].split('?')[0]
            if jsfiles and p=='/lux_auth.js':return route.fulfill(status=200,content_type='application/javascript',body=FAKE_AUTH)
            if jsfiles and p=='/lux_srv.js':return route.fulfill(status=200,content_type='application/javascript',body=FAKE_SRV)
            if jsfiles and p=='/lux_merge.js':return route.fulfill(status=200,content_type='application/javascript',body=FAKE_MERGE)
            return route.continue_()
        HOSTS.append(host)
        if extra:
            r=extra(route,u)
            if r:return
        if host.endswith('.supabase.co'):
            return route.fulfill(status=404,content_type='application/json',body='{"message":"fake"}')
        return route.abort()
    cx.route('**/*',h)

def mk(pw,state=None,viewport=None,extra=None):
    br=pw.chromium.launch()
    cx=br.new_context(viewport=viewport or {'width':1280,'height':900},accept_downloads=True)
    st=base_state()
    if state:
        for k,v in state.items():
            if isinstance(v,dict) and isinstance(st.get(k),dict):st[k].update(v)
            else:st[k]=v
    cx.add_init_script('window.__F='+json.dumps(st)+';')
    route_all(cx,extra=extra)
    P=cx.new_page()
    errs=[];P.errs=errs
    P.on('pageerror',lambda e:errs.append(str(e)))
    dlg=[];P.dlg=dlg
    def on_dialog(d):
        dlg.append((d.type,d.message));d.accept()
    P.on('dialog',on_dialog)
    return br,cx,P

def login_flag(P,who=1):
    P.goto(U+'lux_ui.css')
    P.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",who)

def to_admin(P,pin=True):
    login_flag(P)
    P.goto(U+'admin.html')
    if not pin:return
    P.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden",timeout=10000)
    if P.is_visible('#pg'):
        P.fill('#pgp','7777');P.click('#pgf button');P.wait_for_selector('#ml tr')

def F(P,expr):
    return P.evaluate('()=>'+expr)

def calls(P):
    return P.evaluate('()=>window.__F.calls')

def shot(P,name):
    os.makedirs(SHOTS,exist_ok=True)
    P.screenshot(path=os.path.join(SHOTS,name),full_page=False)

def toast_after(P):
    P.wait_for_function("document.getElementById('toast')&&!document.getElementById('toast').hidden&&document.getElementById('toast').textContent")
    return P.inner_text('#toast')

def run():
    with sync_playwright() as pw:
        LOCKED=['#sw-b','#r1-b','#mg-b','#ga-enroll','#srv-fa','#srv-start','#lk-f button']
        def locked_check(P,label):
            P.evaluate("()=>document.querySelector('#admenu button[data-sec=\"server\"]').click()")
            P.wait_for_selector('#swc')
            ck(P.evaluate("document.querySelectorAll('#ml tr').length")>0,label+': 화면은 열림(로컬 PIN 관리자)')
            ck(all(P.is_disabled(x) for x in LOCKED),label+': 서버 카드 단추가 모두 잠김')
            ck('구글 관리자 로그인이 필요합니다' in P.inner_text('#swc .gbn') and P.is_visible('#swc .gl'),label+': 스위치 카드에 로그인 안내')
            ck(P.get_attribute('#swc .gl','href')=='login.html',label+': login.html 링크')
            ck(P.is_visible('#gac2 .gbn') and P.is_visible('.card:has(#srv-fa) .gbn'),label+': 회원 연결·서버 카드에도 안내')
            P.evaluate("window.__F.calls=[]")
            for sel in ['#sw-b','#r1-b','#mg-b','#ga-enroll','#srv-fa','#srv-start']:
                P.evaluate("s=>document.querySelector(s).click()",sel)
            P.evaluate("document.getElementById('lk-f').requestSubmit()")
            cs=[c[0] for c in calls(P) if c[0] in('admMode','admPush','admGet','mergeGet','enroll')]
            ck(cs==[],label+': 눌러도 서버 호출 없음')
            ck(P.is_hidden('#gaf'),label+': 6자리 칸 없음')
        # ---------- 1. 구글 세션 없음 → 화면은 열리고 서버 카드만 잠김 ----------
        print('1. 구글 세션 없음')
        br,cx,P=mk(pw,{'sess':False})
        to_admin(P)
        locked_check(P,'세션 없음')
        shot(P,'d_admin_nosession_pc.png')
        br.close()
        # ---------- 2. adm 아님 / lux_me 404 ----------
        print('2. adm 아님 · lux_me 404')
        br,cx,P=mk(pw,{'me':{'adm':False,'aal':'aal1','needAal2':False}})
        to_admin(P);locked_check(P,'adm 아님');br.close()
        br,cx,P=mk(pw,{'me':{'ok':False,'adm':False,'code':'404','needAal2':False}})
        to_admin(P);locked_check(P,'lux_me 404');br.close()

        # ---------- 3. TOTP 등록됨 + aal1 → 6자리 요구 ----------
        print('3. needAal2 → 6자리')
        br,cx,P=mk(pw,{'me':{'adm':False,'aal':'aal1','needAal2':True},'factors':[{'id':'f9','type':'totp','status':'verified'}]})
        to_admin(P)
        P.evaluate("()=>document.querySelector('#admenu button[data-sec=\"server\"]').click()")
        P.wait_for_selector('#gaf:not([hidden])',timeout=8000)
        ck('6자리' in P.inner_text('#swc .gbn'),'6자리 요구 문구')
        ck(all(P.is_disabled(x) for x in LOCKED),'6자리 전에는 서버 단추 잠김')
        ck(P.evaluate("document.querySelectorAll('#ml tr').length")>0,'화면 자체는 열려 있음')
        shot(P,'d_admin_aal2_pc.png')
        P.fill('#gac','12ab');P.click('#gaf button')
        ck('6자리 숫자' in P.inner_text('#gae'),'숫자 6자리가 아니면 거절')
        P.fill('#gac','000000');P.click('#gaf button')
        P.wait_for_function("document.getElementById('gae').textContent.includes('맞지 않')")
        ck(P.input_value('#gac')=='','틀린 번호는 칸을 비움')
        ck(not any(c[0]=='mfa' and c[1]!='f9' for c in calls(P)),'mfaVerify에 확인된 factor id를 넘김')
        P.fill('#gac','123456');P.click('#gaf button')
        P.wait_for_function("document.querySelector('#swc .gbn').hidden",timeout=8000)
        ck(P.is_enabled('#r1-b') and P.is_enabled('#ga-enroll') and P.is_enabled('#srv-fa'),'맞는 번호 뒤 서버 카드가 풀림')
        br.close()

        # ---------- 4. 스위치 카드: 올리기 → 켜기 → 끄기 → 합치기 ----------
        print('4. 스위치 카드')
        br,cx,P=mk(pw)
        to_admin(P)
        P.evaluate("()=>document.querySelector('#admenu button[data-sec=\"server\"]').click()")
        P.wait_for_selector('#swc')
        P.wait_for_function("document.getElementById('sw-st').textContent.length>3")
        ck(P.is_disabled('#sw-b'),'올리기 전에는 [켜기]가 닫혀 있음')
        ck(P.is_enabled('#r1-b'),'[올리기]는 열려 있음')
        ck(P.is_disabled('#mg-b'),'합칠 것이 없으면 [합치기]가 닫혀 있음')
        ck(len(P.dlg)==0 and not any(d[0]=='prompt' for d in P.dlg),'prompt 없음')
        # 올리기 거절
        F(P,"window.__F.getRes={ok:true,none:true}")
        P.evaluate("window.__F.pushRes={ok:false,code:'no_real'}")
        P.click('#r1-b');t=toast_after(P)
        ck('id 1' in t and '없습니다' in t,'올리기 거절 문구(no_real): '+t)
        ck(P.is_disabled('#sw-b'),'올리기가 거절되면 [켜기]는 계속 닫혀 있음')
        # 올리기 성공
        P.evaluate("window.__F.pushRes={ok:true,ver:3,bytes:4096};window.__F.calls=[]")
        P.click('#r1-b')
        P.wait_for_function("!document.getElementById('sw-b').disabled",timeout=5000)
        cs=calls(P)
        ck(any(c[0]=='admGet' for c in cs) and any(c[0]=='admPush' and c[1] is False and c[3]>0 for c in cs),'admGet → admPush(S,false,null) 차례')
        ck(any(d[0]=='confirm' for d in P.dlg),'올리기 전 확인 창')
        ck(P.evaluate("Number(localStorage.getItem('lux_adm_push_at'))")>0,'올린 때가 lux_ 키에만 남음')
        ck('올림' in P.inner_text('#r1-line'),'r1-line에 올린 결과')
        # 켜기 거절 코드마다 문구
        seen={}
        for code in ['not_ready','no_real','no_push','merge','aal2','auth']:
            P.evaluate("c=>{window.__F.modeRes.on={ok:false,code:c}}",code)
            P.click('#sw-b');P.wait_for_selector('#swd[open]')
            ck(P.query_selector('#sw-g') is None,'(비밀값 칸 없음)') if code=='not_ready' else None
            P.click('#swy')
            P.wait_for_function("t=>document.getElementById('toast').textContent.length>0&&document.getElementById('swd').open===false",arg=None)
            t=P.inner_text('#toast');seen[code]=t
            P.evaluate("document.getElementById('toast').textContent=''")
        ck(len(set(seen.values()))==len(seen),'거절 code마다 다른 문구: '+' | '.join(f'{k}→{v[:14]}' for k,v in seen.items()))
        ck('합치기' in seen['merge'] and '올리' in seen['no_push'] and '올리' in seen['no_real'],'문구가 원인을 말함')
        ck(P.evaluate("window.__F.mode.on")==False,'거절되면 켜지지 않음')
        shot(P,'d_admin_switch_ready_pc.png')
        # 켜기 성공
        P.evaluate("window.__F.modeRes.on={ok:true}")
        P.click('#sw-b');P.wait_for_selector('#swd[open]');P.click('#swy')
        P.wait_for_function("document.getElementById('sw-st').textContent.includes('켜짐')",timeout=5000)
        ck(any(c==['admMode',True] for c in calls(P)),'LuxSrv.admMode(true) 호출')
        ck(P.is_disabled('#r1-b') and P.is_disabled('#mg-b'),'켜지면 올리기·합치기 닫힘')
        ck('끄기' in P.inner_text('#sw-b') and P.is_enabled('#sw-b'),'단추가 [끄기]로 바뀜')
        # 끄기 → 90초 대기
        P.click('#sw-b');P.wait_for_selector('#swd[open]');P.click('#swy')
        P.wait_for_function("document.getElementById('sw-wait').textContent.includes('초 남음')",timeout=5000)
        w=P.inner_text('#sw-wait')
        m=re.search(r'(\d+)초 남음',w)
        ck(m and 80<=int(m.group(1))<=90,'끈 뒤 90초 대기 표시: '+w[:40])
        ck(P.is_disabled('#mg-b'),'대기 중에는 [합치기]가 닫혀 있음')
        ck(P.is_disabled('#sw-b'),'끈 뒤 다시 올리기 전에는 [켜기]가 닫혀 있음')
        shot(P,'d_admin_switch_wait_pc.png')
        # 대기 끝 → 합치기 열림
        P.evaluate("offUntil=0;__F.mode.okAt=0;drawSw()")
        ck(P.is_enabled('#mg-b'),'90초 뒤 [합치기]가 열림(mq<q)')
        # 합치기 실패 코드
        names0=P.evaluate("app.S.members[0].name");snap0=P.evaluate("JSON.stringify(app.S)")
        outs={}
        for code in ['fut_local','srv_spot','shape','base','pos_conflict','check']:
            P.evaluate("c=>{window.__F.mergeRes={ok:false,code:c,why:'t'}}",code)
            P.click('#mg-b');P.wait_for_function("mgErr.length>0&&!mgBusy")
            outs[code]=P.inner_text('#mg-line')
        ck(len(set(outs.values()))==len(outs),'합치기 실패 code마다 다른 문구')
        ck(all(('그대로' in outs[c]) for c in ['fut_local','srv_spot','shape','pos_conflict','check']),'실패 문구에 "그대로"')
        ck(P.evaluate("JSON.stringify(app.S)")==snap0,'실패하면 로컬 장부 그대로')
        ck(P.evaluate("localStorage.getItem('lux_merge_bak')")is None,'실패하면 백업도 만들지 않음')
        ck(P.is_hidden('#mg-pv'),'실패하면 미리보기 없음')
        # mergeGet 거절
        P.evaluate("window.__F.mergeGetRes={ok:false,code:'wait'}")
        P.click('#mg-b');P.wait_for_function("mgErr.includes('90초')")
        ck(True,'mergeGet 거절(wait) 문구')
        P.evaluate("window.__F.mergeGetRes={ok:true,seq:2,base:{b:1},server:{s:1},srv_ver:9};window.__F.mergeRes={ok:true}")
        # 미리보기 → 취소
        P.click('#mg-b');P.wait_for_selector('#mg-pv:not([hidden])')
        ck('열린 포지션 새로 1개' in P.inner_text('#mg-pt') and '선물 2' in P.inner_text('#mg-pt'),'diff 미리보기 숫자')
        shot(P,'d_admin_merge_preview_pc.png')
        P.click('#mg-no')
        ck(P.is_hidden('#mg-pv') and P.evaluate("JSON.stringify(app.S)")==snap0,'취소하면 그대로')
        ck(P.evaluate("localStorage.getItem('lux_merge_bak')") is None,'취소하면 백업도 없음')
        ck(not any(c[0]=='arcUndoAll' for c in calls(P)) and ['mergeSrv','{"s":1}'] in calls(P),'이력 줄(hist)이 없으면 서버 장부를 그대로 합침')
        # 서버가 장부 전체를 맡던 때: 통째로 받음(rep.whole)을 미리보기에 알림
        ck('통째로' not in P.inner_text('#mg-pt'),'보통 합치기 미리보기에는 "통째로" 없음')
        P.evaluate("window.__F.mergeRes={ok:true,whole:true}")
        P.click('#mg-b');P.wait_for_selector('#mg-pv:not([hidden])')
        ck('서버 장부를 통째로 받습니다' in P.inner_text('#mg-pt'),'rep.whole 이면 미리보기에 "서버 장부를 통째로 받습니다"')
        shot(P,'d_admin_merge_whole_pc.png')
        P.click('#mg-no')
        P.evaluate("window.__F.mergeRes={ok:true}")
        # lux_30: 러너가 이력 표로 옮긴 줄(hist)이 있으면 되붙인 서버 장부로 합친다
        P.evaluate("window.__F.calls=[];window.__F.mergeGetRes={ok:true,seq:2,base:{b:1},server:{s:1},srv_ver:9,hist:[{arc:1,part:'plan',item:{}},{arc:1,part:'led',item:{id:3}}]}")
        P.click('#mg-b');P.wait_for_selector('#mg-pv:not([hidden])')
        cs=calls(P)
        ck(['arcUndoAll',2] in cs and ['mergeSrv','{"s":1,"undone":2}'] in cs,'이력 줄이 있으면 arcUndoAll(server,hist) 로 되붙인 장부를 합침 '+json.dumps([c for c in cs if c[0] in('arcUndoAll','mergeSrv')]))
        P.click('#mg-no')
        P.evaluate("window.__F.mergeGetRes={ok:true,seq:2,base:{b:1},server:{s:1},srv_ver:9}")
        # 미리보기 → 확인(백업 + 파일 + 적용 + mergeDone)
        P.click('#mg-b');P.wait_for_selector('#mg-pv:not([hidden])')
        P.evaluate("window.__F.calls=[]")
        with P.expect_download(timeout=8000) as dl:
            P.click('#mg-ok')
        d=dl.value
        ck(d.suggested_filename.startswith('lux_merge_')and d.suggested_filename.endswith('.json'),'원본 파일 내려받기: '+d.suggested_filename)
        P.wait_for_function("window.__F.calls.some(c=>c[0]==='mergeDone')",timeout=8000)
        cs=calls(P)
        ck(['mergeDone',2,9] in cs,'mergeDone(seq,ver) 호출')
        bak=P.evaluate("JSON.parse(localStorage.getItem('lux_merge_bak')||'null')")
        ck(bak and bak['s']['members'][0]['name']==names0 and bak['seq']==2,'lux_merge_bak에 원본 한 벌')
        try:
            body=open(d.path(),encoding='utf-8').read()
            ck(json.loads(body)['members'][0]['name']==names0,'내려받은 파일도 원본')
        except Exception as e:
            ck(False,'내려받은 파일 읽기 '+str(e))
        ck(P.evaluate("app.S.members[0].name")==names0+'*합침','app.run으로 합친 S가 들어감')
        ck(P.evaluate("app.S.members.length")==len(bak['s']['members']),'회원은 지워지지 않음')
        # 순서: 백업(set) → run → mergeDone 은 호출 기록 순서로 확인
        ck(P.evaluate("__F.mode.mq")==P.evaluate("__F.mode.q"),'합친 뒤 합치기 차례가 끝남')
        # mergeDone 거절 → 되돌림
        P.evaluate("__F.mode.mq=__F.mode.q-1;__F.doneRes={ok:false,code:'ver'};drawSw()")
        nm=P.evaluate("app.S.members[0].name")
        P.click('#mg-b');P.wait_for_selector('#mg-pv:not([hidden])')
        with P.expect_download(timeout=8000):
            P.click('#mg-ok')
        P.wait_for_function("document.getElementById('toast').textContent.includes('되돌렸')",timeout=8000)
        ck(P.evaluate("app.S.members[0].name")==nm,'mergeDone이 거절되면 이 브라우저 장부를 원본으로 되돌림')
        # 저장 키·금지어
        keys=P.evaluate("Object.keys(localStorage).concat(Object.keys(sessionStorage))")
        ck(all(k.startswith('lux_') for k in keys),'저장 키가 모두 lux_: '+','.join(keys))
        allv=P.evaluate("JSON.stringify([localStorage,sessionStorage])")
        ck('tok_fake' not in allv and 'SECRETXYZ' not in allv and 'x-lux-gate' not in allv,'토큰·비밀이 저장소에 없음')
        ck(len(P.errs)==0,'페이지 오류 없음 '+str(P.errs[:2]))
        # 휴대폰 화면
        P.set_viewport_size({'width':390,'height':844})
        P.evaluate("window.scrollTo(0,document.getElementById('swc').offsetTop-60)")
        shot(P,'d_admin_switch_phone.png')
        br.close()

        # ---------- 5. TOTP 등록 ----------
        print('5. TOTP 등록')
        br,cx,P=mk(pw)
        to_admin(P)
        P.evaluate("()=>document.querySelector('#admenu button[data-sec=\"server\"]').click()")
        P.wait_for_selector('#ga-enroll')
        ck(P.is_hidden('#ga-en'),'처음에는 QR 칸이 숨음')
        P.click('#ga-enroll');P.wait_for_selector('#ga-en:not([hidden])')
        src=P.get_attribute('#ga-qr','src')
        ck(src.startswith('data:image/svg+xml'),'QR은 data: svg')
        ck('SECRETXYZ' not in P.inner_text('body') and 'SECRETXYZ' not in P.evaluate("document.documentElement.outerHTML"),'비밀 문자열을 화면에 내지 않음')
        shot(P,'d_admin_totp_pc.png')
        P.fill('#ga-code','000000');P.click('#ga-ev')
        t=toast_after(P);ck('맞지 않' in t,'틀린 번호 문구')
        ck(P.is_visible('#ga-en'),'틀리면 QR 칸 유지')
        P.fill('#ga-code','123456');P.click('#ga-ev')
        P.wait_for_selector('#ga-en',state='hidden',timeout=5000)
        ck(P.get_attribute('#ga-qr','src') is None,'성공하면 QR을 지움')
        allv=P.evaluate("JSON.stringify([localStorage,sessionStorage])")
        ck('SECRETXYZ' not in allv and 'tok_fake' not in allv,'저장소에 비밀·토큰 없음')
        br.close()

        # ---------- 6. 회원 연결 · 자동매매 설정 · 섀도 시작(gate 없이 Bearer) ----------
        print('6. 회원 연결 · rpc Bearer')
        reqs=[]
        def extra(route,u):
            for fn in ['lux_adm_link','lux_adm_fauto','lux_adm_shadow']:
                if u.endswith('/rest/v1/rpc/'+fn):
                    rq=route.request
                    reqs.append((fn,rq.headers.get('authorization'),rq.headers.get('x-lux-gate'),rq.post_data))
                    route.fulfill(status=200,content_type='application/json',body='{"ok":true}');return True
            return False
        br,cx,P=mk(pw,extra=extra)
        to_admin(P)
        P.evaluate("()=>document.querySelector('#admenu button[data-sec=\"server\"]').click()")
        P.wait_for_selector('#lk-f')
        ck(P.evaluate("document.getElementById('lk-m').options.length")>=1,'회원 고르기 칸에 회원이 있음')
        P.fill('#lk-e','tester@example.com');P.select_option('#lk-m','2');P.click('#lk-f button')
        P.wait_for_function("document.getElementById('lk-msg').textContent.includes('연결했습니다')",timeout=5000)
        r=[x for x in reqs if x[0]=='lux_adm_link']
        ck(len(r)==1 and r[0][1]=='Bearer tok_fake','lux_adm_link가 Bearer로 불림')
        b=json.loads(r[0][3]);ck(b=={'p_email':'tester@example.com','p_member':2},'본문 p_email·p_member')
        ck(r[0][2] is None,'gate 머리글 없음')
        P.evaluate("localStorage.setItem('lux_fauto',JSON.stringify({who:1,p:'기본',on:true}))")
        P.click('#srv-fa');P.wait_for_function("document.getElementById('toast').textContent.includes('서버에 적었습니다')",timeout=5000)
        P.click('#srv-start');P.wait_for_function("document.getElementById('toast').textContent.includes('섀도')",timeout=5000)
        ck([x[0] for x in reqs]==['lux_adm_link','lux_adm_fauto','lux_adm_shadow'],'fauto·shadow도 rpc')
        ck(all(x[1]=='Bearer tok_fake' and x[2] is None for x in reqs),'모두 Bearer, gate 없음')
        ck(not any(d[0]=='prompt' for d in P.dlg),'prompt 창이 한 번도 안 뜸')
        br.close()

        # ---------- 7. gofoint 칸 그대로 ----------
        print('7. gofoint 칸')
        br,cx,P=mk(pw)
        to_admin(P)
        ck(all(P.query_selector(s) for s in ['#gfc','#gfl','#gfn','#gfr']),'#gfc·gfl·gfn·gfr 있음')
        ck(P.evaluate("typeof LuxBridge")=='object','LuxBridge 있음')
        ck(P.inner_text('#gfr')=='새로 온 LUX 넣기','gfr 단추 글')
        bk='E:/md/lux/backup_20261223/admin.html.5c5c841'
        a=open(bk,encoding='utf-8').read().split('\n');b=open(os.path.join(ROOT,'admin.html'),encoding='utf-8').read().split('\n')
        keys=['id="gfc"','function drawGf','$(\'gfr\').onclick','LuxBridge.GF_KEY','lux_bridge.js']
        same=True
        for k in keys:
            la=[x for x in a if k in x];lb=[x for x in b if k in x]
            if k=='lux_bridge.js':
                # 같은 줄의 다른 파일 ?v= 표시(stamp)는 바뀔 수 있다 — lux_bridge.js 태그 자체만 비교
                la=[m for x in la for m in re.findall(r'<script src="lux_bridge\.js[^"]*"></script>',x)]
                lb=[m for x in lb for m in re.findall(r'<script src="lux_bridge\.js[^"]*"></script>',x)]
            if la!=lb:same=False;print('   달라짐:',k)
        ck(same,'gofoint·LuxBridge 줄이 백업(5c5c841)과 글자까지 같음')
        br.close()

        # ---------- 8. shadow.html (2026-12-23 서버 진짜 장부 전환 뒤 안내만 — 자세한 검사는 e2e34) ----------
        print('8. shadow.html')
        br,cx,P=mk(pw)
        P.goto(U+'shadow.html')
        ck(P.is_visible('text=서버 사본 화면은 없어졌습니다'),'shadow.html 은 없어졌다는 안내만 보임')
        ck(not any(c[0]=='view' for c in calls(P)),'shadow.html 은 서버를 부르지 않음')
        br.close()

        # ---------- 9. 바깥 주소 · 금지어 ----------
        print('9. 바깥 주소·금지어')
        outs=sorted(set(h for h in HOSTS))
        ck(all(h.endswith('.supabase.co') or h=='api.bybit.com' for h in outs),'바깥 주소는 supabase·bybit뿐: '+','.join(outs))
        for fn in ['admin.html','shadow.html']:
            t=open(os.path.join(ROOT,fn),encoding='utf-8').read()
            ck('실거래' not in t,fn+': 실거래 낱말 없음')
            ck('x-lux-gate' not in t and 'prompt(' not in t,fn+': x-lux-gate·prompt 없음')
            ck(not re.search(r'localStorage\.clear|sessionStorage\.clear',t),fn+': clear 없음')
            ck('lux_runner_gate' not in t,fn+': 비밀값 이름 없음')

run()
print('\n전체 %d건 중 실패 %d → %s'%(n,bad,'전체 통과' if not bad else '있음'))
sys.exit(1 if bad else 0)
