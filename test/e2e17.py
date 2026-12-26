import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import onetab_off  # 두 탭을 함께 쓰는 시험(12-26 한 탭 규칙은 e2e53)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import luxskip
# 관리자 화면 막기 · 메뉴 [관리자] · 올리기/내리기 (Bybit은 모의). BEFORE=1이면 고치기 전 뚫린 상태만 확인한다.
import json,re,os,sys
from playwright.sync_api import sync_playwright
U=os.environ.get('U','http://localhost:8765/')
bad=0
skip=0
def ok(c,m):
    global bad,skip
    if not c and luxskip.blocked(m):
        skip+=1;print('건너뜀(Bybit 막힘): '+m,flush=True);return
    print(('통과' if c else '실패')+': '+m,flush=True)
    if not c: bad+=1
def tick(route):
    sym=re.search(r'symbol=(\w+)',route.request.url).group(1)
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':sym,'lastPrice':'90000.5','price24hPcnt':'0.01','highPrice24h':'1','lowPrice24h':'1'}]}}))
def kl(route):
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[]}}))
SPY="""(()=>{if(location.pathname.endsWith('admin.html')){const v=()=>{for(const e of document.querySelectorAll('.band,.wrap,#ml,#cf'))if(e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'){window.name='SEEN'}};new MutationObserver(v).observe(document,{childList:true,subtree:true,attributes:true});(function f(){v();requestAnimationFrame(f)})()}window.__drawn=0;new MutationObserver(ms=>{for(const m of ms){const t=m.target;if(m.addedNodes.length&&(t.id==='ml'||(t.closest&&t.closest('#ml'))))window.__drawn++}}).observe(document,{childList:true,subtree:true})})()"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    def newcx(w=1280):
        cx=b.new_context(viewport={'width':w,'height':900},locale='ko-KR');cx.route('https://api.bybit.com/**/tickers*',tick);cx.route('https://api.bybit.com/**/kline*',kl);cx.route('https://*.supabase.co/**',lambda r:r.abort());cx.add_init_script(SPY);return cx  # 진짜 서버 상태(서버가 장부를 맡음)에 따라 로컬 PIN 저장이 막히지 않게 서버 주소는 끊는다
    errs=[]
    def pg(cx):
        P=cx.new_page();P.on('pageerror',lambda e:errs.append(str(e)[:200]));P.on('console',lambda m:m.type=='error' and 'google' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text and errs.append(m.text[:200]));return P
    def as_(P,id):
        P.goto(U+'login.html');P.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",id)
    if os.environ.get('BEFORE'):
        cx=newcx();P=pg(cx);P.goto(U+'admin.html');P.wait_for_timeout(1500)
        n=P.evaluate("document.querySelectorAll('#ml tr').length");live=P.evaluate("[...document.querySelectorAll('button')].filter(b=>!b.disabled).length")
        ok('login.html' in P.url,'로그인 없이 admin.html을 열면 로그인 화면으로 돌아감 (지금 주소: %s)'%P.url.replace(U,''))
        ok(n==0,'로그인 없이 연 admin.html에 회원 목록이 그려지지 않음 (그려진 줄 %d개, 눌리는 단추 %d개)'%(n,live))
        print('실패 %d건'%bad);b.close();luxskip.finish(bad,skip)
    # 1 로그아웃
    cx=newcx();P=pg(cx);P.goto(U+'login.html');P.evaluate("window.name=''");P.goto(U+'admin.html');P.wait_for_url('**/login.html');P.wait_for_selector('#go')
    ok(P.evaluate('window.name')!='SEEN','로그아웃 상태로 주소를 쳤을 때 관리자 본문(회원 목록·단추)이 한 순간도 눈에 보이지 않음')
    N=b.new_context(java_script_enabled=False);Z=N.new_page();Z.goto(U+'admin.html');ok(not Z.is_visible('#shell') and not Z.is_visible('#ml') and not Z.is_visible('.band'),'자바스크립트가 꺼진 브라우저에서도 관리자 본문이 안 보임');N.close()
    ok(P.evaluate("window.__drawn")==0 and P.evaluate("document.querySelectorAll('#ml tr').length")==0,'로그아웃 상태로 주소를 쳐도 login.html로 가고 회원 목록이 한 번도 안 그려짐')
    ok(P.evaluate("document.querySelectorAll('a[href*=admin]').length")==0 and P.evaluate("document.querySelectorAll('#adm').length")==0,'login.html에 admin.html 링크·[관리자]가 없음')
    # 2 일반 회원
    as_(P,2);P.evaluate("window.name=''");P.goto(U+'admin.html');P.wait_for_url('**/main.html');P.wait_for_selector('#who:not(:empty)')
    ok(P.evaluate('window.name')!='SEEN','일반 회원(L002)이 주소를 쳤을 때도 관리자 본문이 한 순간도 눈에 보이지 않음')
    ok(P.evaluate("window.__drawn")==0 and 'L002' in P.inner_text('#who'),'일반 회원(L002)은 주소를 직접 쳐도 main.html로 감, 화면은 L002 메인')
    ok(P.evaluate("document.querySelectorAll('#adm').length")==0,'일반 회원 메인에 [관리자]가 없음(아예 안 그림)')
    # 3 관리자 + 0000
    as_(P,1);P.evaluate("window.name=''");P.goto(U+'admin.html');P.wait_for_selector('#pg:not([hidden])');P.wait_for_timeout(300)
    ok(P.evaluate('window.name')!='SEEN' and P.is_visible('#pgp') and not P.is_visible('#shell'),'비밀번호 0000인 관리자: 바꾸기 전에는 본문이 안 보이고 바꾸는 칸만 보임')
    ok(P.evaluate("window.__drawn")==0 and P.evaluate("document.querySelectorAll('#ml tr').length")==0 and not P.is_visible('#ml') and not P.is_visible('#cf'),'관리자(L001) 비밀번호가 0000이면 바꾸기 전엔 관리자 화면이 안 보이고 목록도 안 그려짐')
    P.fill('#pgp','0000');P.click('#pgf button');P.wait_for_function("document.getElementById('pge').innerText.includes('0000')")
    ok(P.evaluate("window.__drawn")==0 and not P.is_visible('#ml'),'새 번호가 또 0000이면 거절 · 그대로 막힘: '+P.inner_text('#pge'))
    P.fill('#pgp','12');P.click('#pgf button');P.wait_for_function("document.getElementById('pge').innerText.includes('4자리')")
    ok(True,'숫자 4자리가 아니면 거절')
    P.fill('#pgp','7777');P.click('#pgf button');P.wait_for_selector('#ml tr')
    ok(P.is_visible('#ml') and P.is_visible('#shell') and P.evaluate('window.name')=='SEEN' and P.is_hidden('#pg') and P.url.endswith('admin.html'),'0000이 아닌 번호로 바꾸면 관리자 화면이 열림')
    ok(P.evaluate("document.querySelectorAll('[data-isadm]').length")==1,'목록에 관리자 표시가 L001 한 명만 있음')
    P.reload();P.wait_for_selector('#ml tr');ok(P.is_hidden('#pg'),'다시 열어도 바로 들어감(비밀번호 바뀐 뒤)')
    P.wait_for_function("document.querySelector('#ml tr')&&document.querySelector('[data-adm]')")
    # 마지막 관리자 내리기
    P.click('[data-adm="1"]');P.wait_for_selector('#toast:not([hidden])')
    t=P.inner_text('#toast');ok('마지막 관리자' in t,'관리자가 한 명뿐일 때 내리기는 거절되고 엔진 메시지가 뜸: '+t)
    ok(P.evaluate("Lux.isAdm(app.S,1)"),'L001은 여전히 관리자')
    ok(float(P.evaluate("getComputedStyle(document.querySelector('[data-adm=\"1\"]')).opacity"))<1,'마지막 관리자의 내리기 단추는 흐림')
    # 4 올리기
    P.click('[data-adm="2"]');P.wait_for_function("Lux.isAdm(app.S,2)")
    P.wait_for_function("document.querySelectorAll('[data-isadm]').length==2")
    ok(True,'L002를 관리자로 올림 · 표시 2명')
    Q=pg(cx);as_(Q,2);Q.goto(U+'main.html');Q.wait_for_selector('#adm')
    ok(Q.is_visible('#adm') and Q.get_attribute('#adm','href')=='admin.html','올린 L002의 메뉴에 [관리자]가 보임')
    Q.click('#adm');Q.wait_for_url('**/admin.html');Q.wait_for_selector('#pg:not([hidden])')
    ok(Q.evaluate("window.__drawn")==0,'L002는 비밀번호가 0000이라 바꾸기 전엔 막힘')
    Q.fill('#pgp','4321');Q.click('#pgf button');Q.wait_for_selector('#ml tr');ok(Q.is_visible('#ml'),'L002도 비밀번호를 바꾼 뒤 관리자 화면에 들어감')
    # 내리기
    P.click('[data-adm="2"]');P.wait_for_function("!Lux.isAdm(app.S,2)")
    Q.wait_for_url('**/main.html',timeout=15000);Q.wait_for_selector('#who:not(:empty)');ok(Q.evaluate("document.querySelectorAll('#adm').length")==0,'열려 있던 L002 관리자 화면이 내려지자 main.html로 돌려보내지고 내린 L002의 메뉴에 [관리자]가 없음')
    Q.goto(U+'admin.html');Q.wait_for_url('**/main.html');Q.wait_for_selector('#who:not(:empty)');ok(Q.evaluate("window.__drawn")==0,'내린 L002는 주소를 쳐도 main.html로 돌려보내짐')
    # 뒤로 가기 캐시(pageshow persisted) 되살아남
    G=pg(cx);as_(G,1);G.goto(U+'admin.html');G.wait_for_selector('#ml tr',timeout=8000)
    G.goto(U+'main.html');G.wait_for_selector('#out');G.evaluate("window.name=''");G.click('#out');G.wait_for_url('**/login.html');G.wait_for_selector('#go')
    G.go_back();G.wait_for_timeout(1500)
    ok(G.evaluate('window.name')!='SEEN' and 'login.html' in G.url,'관리자 → 로그아웃 → 뒤로 가기: 회원 줄이 한 순간도 안 보이고 login.html로 감 (%s)'%G.url.replace(U,''))
    H=pg(cx);as_(H,1);H.goto(U+'admin.html');H.wait_for_selector('#ml tr',timeout=8000)
    H.evaluate("sessionStorage.removeItem('lux_login');window.name='';dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))");H.wait_for_url('**/login.html',timeout=8000);H.wait_for_selector('#go')
    ok(H.evaluate('window.name')!='SEEN','되살아남(persisted) 신호로 로그아웃 상태가 되면 본문이 한 순간도 안 보이고 login.html로 감')
    H2=pg(cx);as_(H2,1);H2.goto(U+'admin.html');H2.wait_for_selector('#ml tr',timeout=8000)
    H2.evaluate("sessionStorage.setItem('lux_login',JSON.stringify({id:3,at:Date.now()}));window.name='';dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))");H2.wait_for_url('**/main.html',timeout=8000);H2.wait_for_selector('#who:not(:empty)')
    ok(H2.evaluate('window.name')!='SEEN','되살아났을 때 일반 회원(L003)이면 본문이 안 보이고 main.html로 감')
    # 5 화면 6개 메뉴
    for pgn in ['bot','convert','history','main','transfer','wallet']:
        for who,exp in ((1,1),(3,0)):
            as_(Q,who);Q.goto(U+pgn+'.html');Q.wait_for_selector('#who:not(:empty)')
            n=Q.evaluate("document.querySelectorAll('#adm').length")
            ok(n==exp,'%s.html L00%d: [관리자] %s'%(pgn,who,'보임' if exp else '없음'))
    as_(Q,1);Q.goto(U+'wallet.html');Q.wait_for_selector('#adm');Q.click('#adm');Q.wait_for_url('**/admin.html');Q.wait_for_selector('#ml tr');ok(Q.is_visible('#ml'),'지갑에서 [관리자]를 누르면 관리자 화면(회원 목록)이 열림')
    # 6 옛 자료
    R=pg(newcx());R.goto(U+'login.html')
    R.evaluate("""async()=>{const raw=localStorage.getItem('lux_terminal_v1');let j=raw?JSON.parse(raw):Lux.seed();j.members.forEach(m=>delete m.adm);j.saved=Date.now()+5e6;localStorage.setItem('lux_terminal_v1',JSON.stringify(j));
      await new Promise(r=>{const q=indexedDB.open('lux_terminal');q.onsuccess=()=>{try{const tx=q.result.transaction('lux_s','readwrite');tx.objectStore('lux_s').put(JSON.stringify(j),'lux_terminal_v1');tx.oncomplete=r}catch{r()}};q.onerror=r;q.onupgradeneeded=()=>{q.result.createObjectStore('lux_s')}});sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))}""")
    R.goto(U+'main.html');R.wait_for_selector('#who:not(:empty)')
    ok(R.evaluate("document.querySelectorAll('#adm').length")==1,'adm 칸이 없는 옛 자료를 열어도 안 깨지고 L001이 관리자(메뉴에 보임)')
    R.goto(U+'admin.html');R.wait_for_selector('#ml tr,#pg:not([hidden])');ok(True,'옛 자료로 admin.html도 열림')
    # 7 저장 키 · 오류
    keys=R.evaluate("[...Object.keys(localStorage),...Object.keys(sessionStorage)]")
    ok(all(k.startswith('lux_') for k in keys),'저장 키가 모두 lux_로 시작: %s'%keys)
    ok(not errs,'화면 오류 없음 %s'%errs[:3])
    # 8 캡처
    for w,name in ((1280,'adm_pc'),(390,'adm_phone')):
        cx=newcx(w);S=pg(cx);S.goto(U+'login.html');S.evaluate("sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");S.goto(U+'main.html');S.wait_for_selector('#adm');S.wait_for_timeout(300)
        r=S.evaluate("(()=>{const a=document.getElementById('adm').getBoundingClientRect(),h=document.querySelector('#hd .hd').getBoundingClientRect(),o=document.getElementById('out').getBoundingClientRect();return{a:a.right,h:h.right,o:o.left,aw:a.width,sw:document.documentElement.scrollWidth,iw:innerWidth,ov:o.right>a.left+1}})()")
        ok(r['sw']<=r['iw'] and r['a']<=r['iw'] and not r['ov'],'%dpx: 메뉴 넘침 없음, 로그아웃과 겹치지 않음 %s'%(w,r))
        S.screenshot(path='/tmp/shots/%s.png'%name);cx.close()
    print('실패 %d건'%bad);b.close();luxskip.finish(bad,skip)
