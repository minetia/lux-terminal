/* lux-terminal 저장. localStorage와 IndexedDB 두 곳에 쓰고, 읽을 때는 더 새로운 쪽을 쓴다.
   저장 이름은 모두 lux_ 로 시작한다. 다른 사이트 자료(남의 키)는 읽지도 지우지도 않는다.
   방식은 gofoint 화면의 run/store/stale/newest를 복사해 고침: 복사본에 적용 → 성공할 때만 교체,
   다른 창이 더 새로 저장했으면 덮어쓰지 않고 불러온다. */
/* ---- 한 브라우저에서는 lux 탭 하나만 쓴다 (주군 12-26 "하나로만 안전하게") ----
   navigator.locks 의 'lux_tab' 을 쥔 탭이 주인이다. 탭을 닫거나 멈추면 브라우저가 저절로 풀어 주므로 묵은 기록이 남지 않는다.
   · 쥐지 못한 탭: 안내를 띄우고 저장·주문·자동매매 판정을 하지 않는다(blocked()===true).
   · [여기서 쓰기]: 잠금을 가져온다(steal). 뺏긴 탭은 곧바로 같은 안내로 바뀐다.
   · 주인 탭이 화면을 옮기는 동안(잠깐 비는 틈)에는 가져가지 않는다. FREE 넘게 비어 있으면(탭을 닫음) 남은 탭이 이어받는다.
   · navigator.locks 가 없는 브라우저와 node 에서는 아무 일도 하지 않는다(예전과 같다). */
const LuxTab=(()=>{
const NAME='lux_tab',MSG='다른 탭에서 lux가 열려 있습니다. 한 탭만 쓰세요.',FREE=5000,EVERY=1500,FIRST=900;
const L=typeof document!=='undefined'&&typeof navigator!=='undefined'&&navigator.locks&&typeof navigator.locks.request==='function'?navigator.locks:null;
let st=L?'wait':'own',free=null,dlg=null,timer=null,seq=0,okR;const ready=new Promise(r=>{okR=r}),sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(!L)okR();
const say=()=>{try{dispatchEvent(new Event('luxtab'))}catch(e){}};
/* 안내는 <dialog> 의 맨 위 층(showModal)에 띄운다: 이미 열린 확인 창보다 위에 오고, 뒤 화면은 눌리지 않는다 */
function show(){if(st!=='blocked')return;if(!document.body){document.addEventListener('DOMContentLoaded',show,{once:true});return}
 if(!dlg){dlg=document.createElement('dialog');dlg.id='lxtab';dlg.setAttribute('aria-labelledby','lxtab-m');
  dlg.style.cssText='box-sizing:border-box;width:min(420px,calc(100vw - 32px));max-width:none;margin:auto;padding:22px 18px;border:2px solid #f0b90b;border-radius:14px;background:#15181e;color:#fff;text-align:center;font-family:inherit';
  const c=document.createElement('style');c.textContent='#lxtab::backdrop{background:rgba(0,0,0,.82)}';
  const m=document.createElement('p');m.id='lxtab-m';m.textContent=MSG;m.style.cssText='margin:0 0 18px;font-size:18px;line-height:1.5;font-weight:700;word-break:keep-all;color:#fff';
  const b=document.createElement('button');b.type='button';b.textContent='여기서 쓰기';b.style.cssText='width:100%;min-height:48px;font-size:17px;font-weight:700;border:0;border-radius:10px;background:#f0b90b;color:#111;cursor:pointer';
  b.onclick=()=>take({steal:true});dlg.append(c,m,b);
  dlg.addEventListener('cancel',e=>e.preventDefault());dlg.addEventListener('close',()=>{if(st==='blocked')show()});document.body.appendChild(dlg)}
 if(!dlg.open)try{dlg.showModal()}catch(e){}}
function own(){st='own';if(timer){clearInterval(timer);timer=null}if(dlg&&dlg.open)dlg.close();okR();say()}
function block(){st='blocked';okR();show();say();if(!timer)timer=setInterval(watch,EVERY)}
/* 잠금을 한 번 청한다. 쥐면 페이지가 사라질 때까지(또는 뺏길 때까지) 쥐고 있는다. 돌려주는 값: 쥐었나 */
function take(o){const me=++seq;return new Promise(res=>{
 L.request(NAME,o,k=>{if(!k){res(false);return}
  if(me!==seq){res(false);return}
  own();res(true);return new Promise(r=>{free=r})})
 .catch(()=>{res(false);if(me===seq){free=null;block()}})})}  /* 뺏김(AbortError) */
/* 주인이 사라졌는지 본다: FREE 동안 내내 비어 있을 때만 이어받는다 */
let since=0;async function watch(){if(st!=='blocked')return;let held=true;try{held=(await L.query()).held.some(x=>x.name===NAME)}catch(e){}
 if(st!=='blocked')return;if(held){since=0;return}if(!since){since=Date.now();return}if(Date.now()-since>=FREE){since=0;await take({ifAvailable:true})}}
/* 처음: 같은 탭에서 화면을 옮긴 때에는 앞 화면의 잠금이 아주 잠깐 남을 수 있어 FIRST 동안 다시 청한 뒤에 안내를 띄운다 */
async function begin(){const end=Date.now()+FIRST;for(;;){if(await take({ifAvailable:true}))return;if(st!=='wait')return;if(Date.now()>=end)return block();await sleep(100)}}
if(L){begin();
 addEventListener('pagehide',()=>{seq++;if(free){free();free=null}});
 addEventListener('pageshow',e=>{if(e.persisted){st='wait';begin()}})}
return{MSG,ready,blocked:()=>st!=='own',can:async()=>{await ready;return st==='own'},get state(){return st}}})();
const LuxStore=(()=>{
const KEY='lux_terminal_v1',DB='lux_terminal',OS='lux_s',LOGIN='lux_login';
const db=f=>new Promise((ok,no)=>{const q=indexedDB.open(DB,1);q.onupgradeneeded=()=>q.result.createObjectStore(OS);q.onerror=()=>no(q.error);q.onsuccess=()=>{const d=q.result,t=d.transaction(OS,'readwrite'),v=f(t.objectStore(OS));t.oncomplete=()=>{d.close();ok(v.result)};t.onerror=t.onabort=()=>{d.close();no(t.error)}}});
const soon=p=>Promise.race([p,new Promise(ok=>setTimeout(ok,1500))]).catch(()=>{});
/* 불러온 자료는 한 번 메꾼다: 옛 자료에 없는 members의 adm 칸을 채운다(L001만 관리자) */
const parse=raw=>{try{const j=JSON.parse(raw);return j&&Lux.check(j)?(Lux.admFix?Lux.admFix(j):j):null}catch{return null}},age=j=>j?.saved||0;
async function newest(){let raw=null;try{raw=localStorage.getItem(KEY)}catch{}const alt=await soon(db(o=>o.get(KEY))),a=parse(raw),b=parse(alt);return{best:age(b)>age(a)?b:a||b,raw:raw||alt}}
/* ---- 서버 장부 모드 (계획서 20261223_서버진짜장부_분석.md §7) ----
   스위치 켜짐 + 서버가 장부 전체를 맡음(LuxSrv.full()) + 구글 세션이 있으면 서버 모드다. 판정은 lux_srv_mode 사본으로 동기(바로)한다.
   서버 모드에서는 이 브라우저 장부(lux_terminal_v1·IndexedDB)를 읽지도 쓰지도 지우지도 않는다(되돌리기용으로 그대로 둔다). */
const srvWanted=()=>{try{return typeof LuxSrv!=='undefined'&&typeof LuxSrv.full==='function'&&LuxSrv.full()===true&&typeof LuxAuth!=='undefined'&&!!LuxAuth.session()}catch{return false}};
const deep=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);for(const k of Object.keys(o))deep(o[k])}return o};
/* 서버가 장부를 맡았는데 구글 세션 없이(PIN 만) 들어온 경우: 브라우저 장부에 쓰면 서버 장부와 갈라지므로 막는다 */
const pinLock=()=>{try{return typeof LuxSrv!=='undefined'&&typeof LuxSrv.full==='function'&&LuxSrv.full()===true&&!(typeof LuxAuth!=='undefined'&&LuxAuth.session())}catch{return false}};
const SRV_PIN='서버가 장부를 맡고 있습니다. 구글로 로그인해야 바꿀 수 있습니다.';
const SRV_RUN='서버 장부 모드에서는 화면이 장부를 직접 바꾸지 않습니다.';
/* 나눠 받기(lux_32, 게시판 2389): o.slim===true 일 때만 lux_s_head 로 열고 이력은 rows() 로 필요할 때 이어 받는다.
   기본(o 없음)은 지금과 똑같이 sGet(장부 전체 + 이력 되붙이기). head·rows 가 404 면 그 페이지는 지금 길로 바꾼다(toFull).
   ?srvfull=1 이면 새 함수가 있어도 지금 길(되돌림 확인용, 저장 키 없음). 받은 줄은 페이지 메모리에만 둔다 */
function srvApp(draw,toast,o){o=o||{};let S=null,sig=null,me=0,adm=false,err=null,gotAt=0,lastTry=0,busy=false,lastS=null,pending=null,loaded=false;const cbs=[];
 const q=(typeof location!=='undefined'&&location.search)?new URLSearchParams(location.search):null,mv=q?+q.get('srvmin'):0,MIN=mv>=200?mv:15000; /* 읽기 간격(시험 확인용 ?srvmin=300) */
 let slim=o.slim===true&&!(q&&q.get('srvfull')==='1')&&typeof LuxSrv.sHead==='function'&&typeof LuxSrv.slimOn==='function'&&LuxSrv.slimOn()===true,sum=null,seq=null;const RC=new Map();
 const note=()=>{try{draw()}catch(e){}for(const f of cbs.slice()){try{f(api)}catch(e){}}};
 /* slim 이면 head, 404 면 이 페이지는 지금 길(sig 없이 처음부터) */
 async function read(){if(slim){try{const j=await LuxSrv.sHead(sig);if(j&&j.same!==true){sum=deep(j.sum||null);if(seq!==j.seq)RC.clear();seq=j.seq??null}return j}
   catch(e){if(!(e&&e.code==='404'))throw e;slim=false;sig=null;sum=null;seq=null;RC.clear()}}
  return LuxSrv.sGet(sig)}
 async function refresh(force){if(busy)return false;if(!force){if(typeof document!=='undefined'&&document.hidden)return false;if(Date.now()-lastTry<MIN)return false}
  busy=true;lastTry=Date.now();let changed=false;
  try{const j=await read();err=null;gotAt=Date.now();
   if(j&&j.same!==true&&j.s&&typeof j.s==='object'){S=deep(j.s);sig=j.sig||null;changed=true;loaded=true}
   if(j&&j.member!=null){const m=typeof j.member==='object'?j.member.id:j.member;if(Number(m)>0)me=Number(m)}
   if(j&&typeof j.adm==='boolean')adm=j.adm;if(j&&j.same===true&&S)loaded=true}
  catch(e){err={code:e&&e.code||'net',msg:e&&e.message||'서버에 닿지 못했습니다.'}}
  finally{busy=false}note();return changed}
 function pulseChanged(p){if(!p)return;
  if(!p.ok){err=err||{code:p.code||'net',msg:LuxSrv.err(p.code||'net')};note();return}
  if(!(p.on===true&&p.sp===true)){gone=true;note();return}
  const k=p.c+'|'+p.s;if(k!==lastS){lastS=k;refresh(false)}else if(err)refresh(false);else note()}
 let gone=false;
 const api={get srv(){return true},get S(){return S},get sig(){return sig},get me(){return me},get adm(){return adm},get loaded(){return loaded},
  get stale(){return !!err||(gotAt>0&&Date.now()-gotAt>180000)},get err(){return err},get gotAt(){return gotAt},get gone(){return gone},get pending(){return pending},
  get slim(){return slim},get sum(){return sum},get seq(){return seq},
  /* 그 페이지를 지금 길(sGet)로 바꾼다 — rows 가 404 일 때 */
  async toFull(){if(!slim)return false;slim=false;sig=null;sum=null;seq=null;RC.clear();return refresh(true)},
  /* 이력 나눠 받기(slim 일 때만, 아니면 null — 화면은 지금 코드로). ro={bot,more,since,limit}
     처음 20건(주군 12-25) → more:true 마다 20건. head 지문이 바뀐 뒤 부르면 새 줄만(p_after=top) 받아 앞에 붙인다.
     trade 는 새 줄과 같은 칸(pk)의 열린 줄을 빼고 끼운다. seq 가 바뀌면 받아 둔 것을 버리고 처음부터. since(차트용)는 받아 두지 않는다 */
  async rows(kind,ro){ro=ro||{};if(!slim)return null;
   const kOf=r=>kind==='trade'?Number(r.lastId):Number(r.id),bot=ro.bot==null?null:ro.bot;
   const call=async a=>{try{return await LuxSrv.sRows(kind,Object.assign({bot},a))}catch(e){if(e&&e.code==='404'){await api.toFull();return null}throw e}};
   if(ro.since!=null){const r=await call({since:ro.since,limit:ro.limit});return r&&{rows:r.rows,more:r.more,top:r.top,sum:r.sum}}
   const key=kind+'|'+(bot??'');let c=RC.get(key);
   const first=async()=>{const r=await call({limit:ro.limit||20});if(!r)return null;c={rows:r.rows.slice(),next:r.next,more:r.more,top:r.top,sum:r.sum,seq:r.seq??seq,sig};RC.set(key,c);return c};
   if(!c||c.seq!==seq){if(!(await first()))return null}
   else if(c.sig!==sig){const r=await call({after:c.top,limit:50});if(!r)return null;
    if(r.seq!=null&&r.seq!==c.seq){if(!(await first()))return null}
    else if(r.rows.length>=50){if(!(await first()))return null}  /* 새 줄이 한 쪽보다 많으면 처음부터 */
    else{const nk=new Set(r.rows.map(kOf)),pks=new Set(kind==='trade'?r.rows.map(x=>x.pk):[]);
     c.rows=r.rows.concat(c.rows.filter(x=>!nk.has(kOf(x))&&!(kind==='trade'&&x.closed===false&&pks.has(x.pk)))).sort((a,b)=>kOf(b)-kOf(a));
     if(r.top!=null)c.top=r.top;c.sig=sig;
     if(kind==='trade'){const s1=await call({limit:1});if(!s1)return null;c.sum=s1.sum}}}  /* 거래 이력 건수·합계는 첫 쪽 답에만 있다 */
   if(ro.more&&c.more){const r=await call({before:c.next,limit:ro.limit||20});if(!r)return null;const have=new Set(c.rows.map(kOf));
    c.rows=c.rows.concat(r.rows.filter(x=>!have.has(kOf(x))));c.next=r.next;c.more=r.more}
   return{rows:c.rows.slice(),more:c.more,top:c.top,sum:c.sum}},
  onSrv(f){if(typeof f==='function')cbs.push(f)},
  async boot(){await refresh(true);try{LuxSrv.pulseLoop(pulseChanged).kick()}catch{}return S},
  async sync(){if(err)await refresh(false)},refresh,
  async run(){throw new Error(SRV_RUN)},async reset(){throw new Error(SRV_RUN)},
  /* 서버 명령 한 건: 결과 뒤 장부를 다시 읽고, 처리했으면 res 를, 아니면 엔진 글의 Error 를 던진다 */
  async act(fn,...a){if(!(await LuxTab.can()))throw new Error(LuxTab.MSG);if(pending)throw new Error('앞선 명령을 처리하는 중입니다. 잠시 기다려 주세요.');pending={fn,at:Date.now()};note();let r;
   try{r=await LuxSrv.act(fn,a)}finally{pending=null}
   await refresh(true);
   if(r.st==='ok')return r.res;
   const e=new Error(r.err||'처리하지 못했습니다.');e.st=r.st;e.res=r.res;throw e}};
 if(typeof addEventListener!=='undefined'){addEventListener('luxtab',()=>{if(!LuxTab.blocked()&&loaded)refresh(true)});addEventListener('focus',()=>refresh(false));if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(false)});addEventListener('online',()=>refresh(false))}
 return api}
/* 만들어 쓰기: draw(다시 그리기), toast(알림) 를 넘긴다. 서버 모드면 서버 장부 앱을 돌려준다(app.srv===true). */
function app(draw,toast,o){if(srvWanted())return srvApp(draw,toast,o);
 let S=null,last=0,busy=false;
 /* 저장은 탭 사이에서도 한 번에 하나씩: 읽기(newest)부터 쓰기가 끝날 때까지 'lux_store' 잠금을 쥔다. 잠금이 없으면 예전과 같다 */
 const LK=f=>typeof navigator!=='undefined'&&navigator.locks&&typeof navigator.locks.request==='function'?navigator.locks.request('lux_store',f):f();
 async function store(){S.saved=Math.max(Date.now(),last+1);last=S.saved;const t=JSON.stringify(S);let ok=false;
  try{const o=localStorage.getItem(KEY);if(o)localStorage.setItem(KEY+'_before_v'+(S.v||1),o)}catch{}
  try{localStorage.setItem(KEY,t);ok=true}catch{}try{await db(o=>o.put(t,KEY));ok=true}catch{}return ok}
 async function boot(){const{best,raw}=await newest();S=best||Lux.seed();last=age(best);
  if(raw&&!best){try{localStorage.setItem(KEY+'_unreadable',raw)}catch{}toast('저장된 내용을 읽지 못해 처음 상태로 열었습니다. 원본은 브라우저에 따로 보관했습니다.')}
  if(!best&&(await LuxTab.can()))await LK(async()=>{const n=(await newest()).best;if(n){S=n;last=age(n)}else await store()});draw();return S}
 async function stale(T=toast){const{best}=await newest();if(age(best)<=last)return false;S=best;last=age(best);draw();T('다른 창에서 바뀐 더 새로운 내용을 불러왔습니다. 확인한 뒤 다시 해 주세요.');return true}
 /* 복사본에서 실행하고 성공했을 때만 반영한다 */
 /* 다른 저장이 끝나기를 잠깐 기다린다(자동매매 실행기가 저장 중일 때 누른 클릭이 말없이 사라지지 않게). 끝내 못 기다리면 알린다 */
 /* 쓰기 바로 앞에 저장소를 한 번 더 본다(동기): 읽은 뒤에 다른 창(관리자 창 등)이 저장했으면 옛 복사본으로 덮어쓰지 않고 물러난다 */
 const disk=()=>{try{const r=localStorage.getItem(KEY);return r?(JSON.parse(r).saved||0):0}catch{return 0}};
 async function idle(){for(let i=0;i<80&&busy;i++)await new Promise(r=>setTimeout(r,50));return !busy}
 async function run(f,ok='저장했습니다.',o){const T=o&&o.quiet?()=>{}:toast;if(!(await LuxTab.can())){T(LuxTab.MSG);return false}if(pinLock()){T(SRV_PIN);return false}if(busy&&!(await idle())){T('저장 중이라 반영하지 못했습니다. 다시 눌러 주세요.');return false}busy=true;try{if(await stale(T))return false;return await LK(async()=>{if(LuxTab.blocked())return false;/* 차례를 기다리는 사이 다른 창이 저장했으면 거절하지 않고, 아래 규칙대로 그 내용을 불러와 그 위에 적용한다 */const w=(await newest()).best;if(age(w)>last){S=w;last=age(w);draw()}let c;for(let i=0;;i++){c=structuredClone(S);try{f(c)}catch(e){T(e.message);return false}if(!Lux.check(c)){T('자료 검사에 걸려 반영하지 않았습니다.');return false}
  /* 그사이 다른 창이 저장했으면: 그 내용을 불러와 같은 동작을 다시 적용한다(최대 3번). 옛 복사본으로 덮어쓰지 않는다 */
  if(disk()<=last)break;if(i>=3){await stale(T);return false}const{best}=await newest();if(age(best)>last){S=best;last=age(best);draw()}}S=c;const done=await store();draw();T(done?ok:'반영했지만 브라우저에 저장하지 못했습니다. 백업 파일을 받아 두세요.');return true})}finally{busy=false}}
 /* 시험 장부 초기화: lux_ 키를 지우고 처음 자료를 새로 저장한다(다른 창은 더 새로운 저장으로 보고 불러온다) */
 async function reset(){if(!(await LuxTab.can())){toast(LuxTab.MSG);return false}if(pinLock()){toast(SRV_PIN);return false}if(busy&&!(await idle())){toast('저장 중이라 반영하지 못했습니다. 다시 눌러 주세요.');return false}busy=true;try{return await LK(async()=>{await wipe();S=Lux.seed();last=0;const ok=await store();draw();return ok})}finally{busy=false}}
 const sync=async()=>{if(busy||!S)return;const{best}=await newest();if(age(best)>last){S=best;last=age(best);draw()}};
 if(typeof addEventListener!=='undefined'){addEventListener('storage',sync);addEventListener('luxtab',()=>{if(!LuxTab.blocked())sync()});addEventListener('focus',sync);if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})}
 return{boot,run,sync,reset,get srv(){return false},get S(){return S}}}
/* 로그인 상태: 창을 닫으면 풀린다 */
const login={get(){try{return JSON.parse(sessionStorage.getItem(LOGIN))}catch{return null}},set(id){try{sessionStorage.setItem(LOGIN,JSON.stringify({id,at:Date.now()}))}catch{}},clear(){try{sessionStorage.removeItem(LOGIN)}catch{}}};
/* 초기화는 lux_ 키만 지운다 (이름으로 정한 키 3개, sessionStorage lux_login, IndexedDB lux_terminal) */
function wipe(){try{for(const k of [KEY,KEY+'_before_v1',KEY+'_unreadable'])localStorage.removeItem(k)}catch{}try{sessionStorage.removeItem(LOGIN)}catch{}
 return new Promise(ok=>{try{const q=indexedDB.deleteDatabase(DB);q.onsuccess=q.onerror=q.onblocked=()=>ok();setTimeout(ok,1500)}catch{ok()}})}
return{KEY,DB,OS,LOGIN,newest,app,login,wipe,srvWanted}})();
if(typeof module!=='undefined')module.exports=LuxStore;
