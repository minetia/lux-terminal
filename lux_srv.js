/* lux_srv.js — 서버 장부 화면 쪽 (계획서 20261223_서버장부_고침.md §2·§3·§4·§5·§6·§10, 주군 확정).

   1. 전환 스위치: 값은 서버 한 곳(lux.srv_mode)에 있다. 브라우저는 그 사본만 lux_srv_mode(v:3)에 둔다.
      - pulse(): public.lux_pulse (공개, 약 0.1KB) 한 번으로 {c,s,on,at,q,mq,now} 를 읽고 사본을 바꾼다. sync 는 그 별칭.
      - pulseLoop(): 10초마다 pulse. 화면이 숨으면 멈추고, 다시 보이면 바로 한 번. (c,s)가 바뀐 때만 알린다.
      - judgeOk(): 선물 판정·주문 직전마다 부른다. 사본이 15초보다 오래됐으면 먼저 pulse. 끊겨도 4분까지만 사본을 믿는다.
        불변식: 낡음 4분(OLD_MS) < 러너 유예 5분(GRACE_MS) — 끊긴 채 옛 "꺼짐"을 믿는 시간이 러너가 id 1을 시작하기 전에 끝난다.
   2. 서버 값 읽기·쓰기(명령·관리자)는 모두 구글 로그인 토큰(LuxAuth.headers(), Bearer)으로 한다. 토큰은 저장·출력하지 않는다.
      PIN 서버 경로(login·read·tokGet·tokSet·load)와 gate 경로(change·push·realGet)는 뺐다.
   3. shadowS(): 서버 값을 엔진 장부 모양의 읽기 전용(얼린) 가짜 S 로 만든다. Lux.futView·Lux.futUp 같은 읽기 함수만 부른다.

   lux_engine.js 는 부르지 않는다(화면이 부른다). 장부·설정을 직접 바꾸는 일은 없다. */
const LuxSrv=(()=>{
const KEY='lux_srv_mode',PEND='lux_cmd_pend',BASE='https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/',PK='sb_publishable_mrUsmDx87fKoIe9NyhxZmA_kSwK3Cde';
const RESYNC_MS=15000,OLD_MS=240000,OFF_WAIT_MS=90000,GRACE_MS=300000,PULSE_MS=10000,LEGACY_MS=60000,STALE_MS=OLD_MS,VIEW_MS=60000;
const ls=st=>st||(typeof localStorage!=='undefined'?localStorage:null);
const ss=st=>st||(typeof sessionStorage!=='undefined'?sessionStorage:null);
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const authMod=()=>typeof LuxAuth!=='undefined'?LuxAuth:(typeof globalThis!=='undefined'?globalThis.LuxAuth:null);
/* ---- 스위치 사본 (v:3. 옛 v:2 는 q=mq=0 으로 읽는다) ---- */
const NONE={on:false,at:null,by:null,chk:0,q:0,mq:0,okAt:0,c:0,s:0,seen:false};
function mode(st){try{const o=JSON.parse(ls(st).getItem(KEY));
  if(o&&typeof o==='object'&&!Array.isArray(o)&&(o.v===2||o.v===3)&&typeof o.on==='boolean'){const v3=o.v===3;
   return{on:o.on,at:o.at||null,by:o.by??null,chk:Number(o.chk)||0,q:v3?num(o.q):0,mq:v3?num(o.mq):0,okAt:v3?num(o.okAt):0,c:v3?num(o.c):0,s:v3?num(o.s):0,sp:o.sp===true,seen:true}}}catch(e){}
 return Object.assign({},NONE)}
const on=st=>mode(st).on===true;
/* 서버가 현물 봇도 맡는가(스위치 켜짐 + 서버 답의 sp===true). 서버가 sp 를 보내기 전에는 늘 거짓 — 브라우저 현물 봇은 그대로 돈다.
   낡은 사본이어도 마지막으로 본 값을 믿는다: 서버가 맡는다고 했으면 다시 확인될 때까지 브라우저는 돌리지 않는다(두 곳 동시 매매 방지) */
const spotOn=st=>{const m=mode(st);return m.on===true&&m.sp===true};
/* 서버가 장부 전체를 맡는가(= spotOn 과 같은 뜻: 스위치 켜짐 + 마지막 pulse sp). 화면은 이때 서버 장부를 읽고 쓰기는 act 명령이다 */
const full=st=>spotOn(st);
const stale=(st,now)=>{const m=mode(st);return !m.seen||(now||Date.now())-m.chk>OLD_MS};
function remember(p,st,now){try{const at=Date.parse(p.at);
  ls(st).setItem(KEY,JSON.stringify({v:3,on:p.on===true,at:p.at||null,q:num(p.q),mq:num(p.mq),c:num(p.c),s:num(p.s),sp:p.sp===true,okAt:(p.on===true||!Number.isFinite(at))?0:at+OFF_WAIT_MS,chk:now||Date.now()}))}catch(e){}}
/* ---- 오류 문구 ---- */
const ERR={tab:'다른 탭에서 lux가 열려 있습니다. 한 탭만 쓰세요.',net:'서버에 닿지 못했습니다 — 인터넷을 확인해 주세요.',timeout:'시간 초과 — 인터넷을 확인해 주세요.',auth:'구글로 로그인해 주세요.',
 tok:'로그인이 끝났습니다. 구글로 다시 로그인해 주세요.',aal2:'관리자 2단계 인증(6자리)이 필요합니다.',off:'서버 스위치가 꺼져 있습니다. 이 브라우저가 판정합니다.',
 no_real:'서버 장부(id 1)가 아직 없습니다. 관리자에게 알려 주세요.',no_ledger:'서버 장부가 아직 없습니다.','404':'서버 기능이 아직 반영되지 않았습니다.',http:'서버 응답이 올바르지 않습니다.',
 bad:'입력이 올바르지 않습니다.',limit:'대기 중인 명령이 너무 많습니다. 잠시 뒤 다시 해 주세요.',member:'아직 회원과 연결되지 않았습니다. 관리자에게 알려 주세요.',
 not_on:'서버 장부가 켜져 있지 않아 명령을 받을 수 없습니다.',grace:'서버 장부로 바뀐 직후라 잠시 뒤에 다시 해 주세요.',
 exists:'서버 장부가 이미 있습니다.',shape:'장부 모양이 올바르지 않아 올리지 않았습니다.',big:'장부가 너무 커서 올리지 않았습니다.',adm:'관리자만 할 수 있습니다.',
 not_ready:'아직 켤 수 없습니다. 장부 올리기·합치기를 먼저 끝내 주세요.',merge:'합치기가 끝나지 않았습니다. 관리자 화면에서 합치기를 먼저 해 주세요.',
 no_push:'끈 뒤에 장부 올리기를 하지 않아 켤 수 없습니다. 먼저 장부를 올려 주세요.',same:'이미 그 상태입니다.',on:'스위치가 켜져 있어 지금은 할 수 없습니다. 먼저 끄세요.',wait:'끈 직후라 잠시 뒤에 할 수 있습니다.',
 none:'합칠 서버 장부가 없습니다.',no_base:'합치기 기준 장부가 없습니다.',seq:'합치기 차례가 맞지 않습니다. 새로 고침 뒤 다시 해 주세요.',ver:'그 사이 서버 장부가 바뀌었습니다. 새로 고침 뒤 다시 해 주세요.',
 linked:'이 계정은 이미 다른 회원에 연결되어 있습니다.',taken:'그 회원은 이미 다른 계정에 연결되어 있습니다.',adm_row:'관리자 연결은 이 화면에서 바꿀 수 없습니다.',no_member:'그런 회원이 없습니다.',
 bad_no:'새 회원 번호는 L01~L99(L+두 자리)만 씁니다.',no_full:'새 회원 번호(L01~L99)를 다 썼습니다. 관리자에게 알려 주세요.',no_req:'그 승인 신청을 찾지 못했습니다. 새로 고침해 주세요.',done:'이미 승인된 신청입니다.',
 id_used:'그 회원 번호가 서버 장부에 이미 있습니다. 새로 고침 뒤 다시 해 주세요.',full:'승인 대기 줄이 가득 찼습니다.',provider:'구글 계정으로만 신청할 수 있습니다.',corp_low:'회사 지갑 LUX가 모자라 승인하지 못했습니다.',member_off:'정지된 회원에는 구글 계정을 연결하지 않습니다.'};
const WHY={wait3:'대기 중인 명령이 3개입니다. 처리된 뒤에 다시 해 주세요.',min10:'10분에 보낼 수 있는 명령(20개)을 넘었습니다. 잠시 뒤 다시 해 주세요.'};
/* 서버 오류 글. j 가 있으면 grace(left ms)·limit(why) 를 더 자세히 */
const err=(c,j)=>{if(j&&c==='limit'&&WHY[j.why])return WHY[j.why];if(j&&c==='grace'&&Number.isFinite(Number(j.left)))return ERR.grace.replace('잠시 뒤에',Math.ceil(Number(j.left)/1000)+'초 뒤에');
 if(j&&c==='wait'&&Number.isFinite(Number(j.left)))return ERR.wait.replace('잠시 뒤에',Math.ceil(Number(j.left)/1000)+'초 뒤에');return ERR[c]||'서버 장부를 불러오지 못했습니다.'};
const mkErr=(code,j)=>{const x=new Error(err(code,j));x.code=code;if(j)x.j=j;return x};
/* ---- 보내기. auth=true 면 구글 토큰(Bearer). 던지는 오류는 모두 code 가 있다 ---- */
/* 서버 SQL 이 아직 반영되지 않아 404 를 받은 함수는 이 페이지에서 다시 부르지 않는다(메모리 깃발). 시험은 reset() 으로 지운다 */
const dead={};
async function rpc(fn,body,F,auth){if(dead[fn])throw mkErr('404');const f=F||fetch;const h={'content-type':'application/json',apikey:PK};
 if(auth){const A=authMod();if(!A)throw mkErr('auth');let a;try{a=await A.headers(F)}catch(e){throw mkErr(e&&e.code==='auth'?'auth':'net')}
  if(a&&a.authorization)h.authorization=a.authorization;if(a&&a.apikey)h.apikey=a.apikey}
 let t=null,ac=null,r;if(typeof AbortController!=='undefined'){ac=new AbortController();t=setTimeout(()=>ac.abort(),8000)}
 try{r=await f(BASE+fn,{method:'POST',signal:ac&&ac.signal,headers:h,body:JSON.stringify(body)})}
 catch(e){throw mkErr(e&&e.name==='AbortError'?'timeout':'net')}finally{if(t)clearTimeout(t)}
 if(r.status===404){dead[fn]=true;throw mkErr('404')}
 let j=null;try{j=await r.json()}catch(e){}
 if(!j||typeof j!=='object'||(!r.ok&&j.ok!==false))throw mkErr('http');
 if(j.ok===false)throw mkErr(j.err||'fail',j);
 return j}
/* ---- pulse: 공개. 실패해도 던지지 않고 {ok:false,code} — 사본은 그대로.
   lux_pulse 가 서버에 아직 없으면(404) 그 깃발을 세우고, 이 페이지에서는 다시 부르지 않고 옛 lux_srv_mode_get 으로 사본을 갱신한다(c=s=q=mq=0) ---- */
async function legacyPulse(F,st,now){let j;try{j=await rpc('lux_srv_mode_get',{},F,false)}catch(e){return{ok:false,code:e.code||'net'}}
 if(typeof j.on!=='boolean')return{ok:false,code:'http'};
 remember({on:j.on,at:j.at,q:0,mq:0,c:0,s:0},st,now);return{ok:true,c:0,s:0,on:j.on,at:j.at||null,q:0,mq:0,now:null,legacy:true}}
async function pulse(F,st,now){
 if(!dead.lux_pulse){let j=null;try{j=await rpc('lux_pulse',{},F,false)}catch(e){if(e.code!=='404')return{ok:false,code:e.code||'net'}}
  if(j){if(typeof j.on!=='boolean'||!Number.isFinite(Number(j.c))||!Number.isFinite(Number(j.s)))return{ok:false,code:'http'};
   remember(j,st,now);return{ok:true,c:Number(j.c),s:Number(j.s),on:j.on,sp:j.sp===true,at:j.at||null,q:num(j.q),mq:num(j.mq),now:j.now||null}}}
 return legacyPulse(F,st,now)}
/* 10초마다. (c,s,on,q,mq,at)이 바뀐 때만 onChange(p), 실패가 새로 생긴 때도 알린다. 숨으면 안 읽고, 보이면 바로 한 번. o 는 시험용
   (12-25 로그 수집 줄이기) 마우스·키·터치 입력이 2분 없으면 30초, 10분 없으면 60초마다만 읽는다. 입력이 오면 바로 한 번 읽고 10초로 돌아온다.
   o.read 를 주면 pulse 대신 그것으로 읽는다(관리자 스위치 칸) — 간격·숨김 규칙은 같다. */
const IDLE_GAPS=[[600000,60000],[120000,30000]],IN_EVENTS=['pointerdown','keydown','wheel','touchstart'];
const pulseGap=idle=>{for(const[t,g]of IDLE_GAPS)if(idle>=t)return g;return PULSE_MS};
function pulseLoop(onChange,o){o=o||{};const doc=o.doc!==undefined?o.doc:(typeof document!=='undefined'?document:null);
 const setI=o.setI||((f,ms)=>setInterval(f,ms)),clrI=o.clearI||(h=>clearInterval(h));let last=null,busy=false,gone=false,lastAt=0;const clock=o.clock||Date.now;let lastIn=clock();
 async function tick(force){if(gone||busy)return;if(!force&&doc&&doc.hidden)return;if(!force&&dead.lux_pulse&&clock()-lastAt<LEGACY_MS)return;if(!force){const g=pulseGap(clock()-lastIn);if(g>PULSE_MS&&clock()-lastAt<g-1000)return}lastAt=clock();busy=true;
  try{const p=await(o.read?o.read():pulse(o.F,o.st,o.now?o.now():undefined)),k=p.ok?[p.c,p.s,p.on,p.q,p.mq,p.at].join('|'):'F:'+p.code;if(k!==last){last=k;onChange(p)}}finally{busy=false}}
 const h=setI(()=>tick(false),PULSE_MS);
 const vc=()=>{if(doc&&!doc.hidden)return tick(true)};if(doc&&doc.addEventListener)doc.addEventListener('visibilitychange',vc);
 const inp=()=>{const was=clock()-lastIn;lastIn=clock();if(pulseGap(was)>PULSE_MS&&doc&&!doc.hidden)return tick(true)};
 if(doc&&doc.addEventListener)for(const e of IN_EVENTS)doc.addEventListener(e,inp,{passive:true});
 return{stop(){gone=true;clrI(h);if(doc&&doc.removeEventListener){doc.removeEventListener('visibilitychange',vc);for(const e of IN_EVENTS)doc.removeEventListener(e,inp)}},kick:()=>tick(true)}}
/* ---- 선물 판정·주문 직전 허락 (§6) ---- */
async function judgeOk(now,F,st){now=now==null?Date.now():now;let m=mode(st);
 if(!m.seen||now-m.chk>RESYNC_MS){const r=await pulse(F,st,now);m=mode(st);
  if(!r.ok){if(!m.seen)return{ok:false,why:'unseen',code:r.code};if(now-m.chk>OLD_MS)return{ok:false,why:'stale',code:r.code}}}
 if(!m.seen)return{ok:false,why:'unseen'};
 if(m.on)return{ok:false,why:'on'};
 if(now<m.okAt)return{ok:false,why:'wait',left:m.okAt-now};
 if(m.mq<m.q)return{ok:false,why:'merge'};
 return{ok:true,why:'ok'}}
/* ---- 읽기 (구글 토큰) ---- */
const SAME=['now','at','ver','ran','c','s','cmds','sig'];
async function view(prev,F){const j=await rpc('lux_view2',{p_sig:prev&&prev.sig||null},F,true);
 if(j.off)return Object.assign({},j);
 if(j.same&&prev){const o=Object.assign({},prev);for(const k of SAME)if(j[k]!==undefined)o[k]=j[k];o.same=true;return o}
 return Object.assign({},j,{same:false})}
const KINDS_ROWS=['dec','sig','pos','exit','spot']; /* spot: 현물 봇 판단 기록(lux_31). next 는 가장 큰 last(ms) */
async function rows(kind,since,F){if(!KINDS_ROWS.includes(kind))throw mkErr('bad');const j=await rpc('lux_rows',{p_kind:kind,p_since:since,p_limit:200},F,true);
 const a=Array.isArray(j)?j:Array.isArray(j.rows)?j.rows:[];let nx=Number(j.next);
 if(!Number.isFinite(nx)){nx=since;if(kind==='dec'||kind==='exit')for(const r of a)if(Number.isFinite(Number(r.id))&&Number(r.id)>nx)nx=Number(r.id);if(kind==='spot')for(const r of a)if(Number.isFinite(Number(r.last))&&Number(r.last)>nx)nx=Number(r.last)}
 return{rows:a,next:nx}}
/* ---- 서버 값 → 엔진 모양의 읽기 전용 가짜 장부 (§2). cache.pos = lux_rows('pos') 로 받아 둔 옛 포지션 ---- */
const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);for(const k of Object.keys(o))freeze(o[k])}return o};
function shadowS(vw,cache){vw=vw||{};cache=cache||{};const mb=vw.member||{},me=Number(mb.id)||0,MAXP=200;
 const fix=p=>{const q=Object.assign({},p);delete q.tickAt;delete q.ext;if(q.who==null)q.who=me;return q};
 const mine=(Array.isArray(vw.pos)?vw.pos:[]).map(fix).filter(p=>p.who===me).sort((a,b)=>b.id-a.id).slice(0,MAXP),seen=new Set(mine.map(p=>p.id));
 const extra=(Array.isArray(cache.pos)?cache.pos:[]).map(fix).filter(p=>p.who===me&&p.st!=='open'&&!seen.has(p.id)).sort((a,b)=>b.id-a.id).slice(0,Math.max(0,MAXP-mine.length));
 const pos=mine.concat(extra).sort((a,b)=>a.id-b.id);
 const led=[{id:1,who:me,acct:'fut',asset:'tUSDT',amt:Number(vw.fut_bal)||0,kind:'srv',at:'',ref:0},{id:2,who:me,acct:'spot',asset:'tUSDT',amt:Number(vw.spot_bal)||0,kind:'srv',at:'',ref:0}];
 return freeze({members:[{id:me,code:mb.code||'',name:mb.name||'',off:false}],pin:{},audit:[],lux:{tx:[]},
  ex:{cfg:{futOn:!!vw.fut_on,maxLev:vw.max_lev??20,futFeeBp:vw.fee_bp??55},pos,led,bots:[],bt:[],conv:[]}})}
/* ---- 명령 (§4) ---- */
const KINDS=['open','close','semi','fauto','act'];
function pendGet(st){try{const a=JSON.parse(ss(st).getItem(PEND));return Array.isArray(a)?a.filter(x=>x&&typeof x.req==='string'):[]}catch(e){return[]}}
function pendSet(a,st){try{ss(st).setItem(PEND,JSON.stringify((a||[]).slice(-20)))}catch(e){}}
const uuid=()=>{const c=typeof crypto!=='undefined'?crypto:(typeof globalThis!=='undefined'?globalThis.crypto:null);return c.randomUUID()};
/* 안내가 뜬 탭(lux_store.js LuxTab)에서는 서버로 명령을 보내지 않는다. 이미 보낸 명령의 결과를 기다리는 일은 막지 않는다 */
const tabOk=async()=>typeof LuxTab==='undefined'||await LuxTab.can();
const tabRpc=async(fn,body,F)=>{if(!(await tabOk()))throw mkErr('tab');return rpc(fn,body,F,true)};
async function cmd(kind,arg,F,req,st){req=req||uuid();const bad=(code,msg)=>({ok:false,req,st:'fail',res:{err:code,msg:msg||err(code)}});
 if(!KINDS.includes(kind))return bad('bad');if(!(await tabOk()))return bad('tab');
 let j;try{j=await rpc('lux_cmd_put',{p_req:req,p_kind:kind,p_arg:arg||{}},F,true)}catch(e){return bad(e.code||'net',e.message)}
 const s=['wait','ok','fail','expired'].includes(j.st)?j.st:'wait',a=pendGet(st).filter(x=>x.req!==req);a.push({req,kind,st:s,at:Date.now(),res:j.res});pendSet(a,st);
 return{ok:s==='wait'||s==='ok',req,st:s,res:j.res,dup:j.dup===true}}
/* ---- 서버 장부 읽기·쓰기 (구글 토큰) ----
   sGet(sig): lux_s_get → {ok,same,sig,ver,at,member,adm,s}. 오류는 code 있는 Error.
   act(fn,a,o): cmd('act',{fn,a}) 한 건을 보내고, 같은 req 로 2초마다 다시 물어 결과를 기다린다(최대 3분).
     결과 {st:'ok'|'fail'|'expired'|'err', res, err}. err 는 화면에 보일 글(res.msg = 엔진 한국어 글). 회원 번호는 보내지 않는다(서버가 토큰으로 안다). o 는 시험용 {F,sleep,every,max} */
/* ---- 이력 표 되붙이기 (lux_30 · 러너 v26 LUX_ARC=1) ----
   러너가 오래된 기록을 lux.ledger_hist 로 옮기고 장부에는 이월 줄(arc)만 남긴다. 화면·합치기는 이력 줄로 빼기 전 장부를 다시 만들어 쓴다.
   arcUndoAll(S,rows): rows=[{arc,part:'led'|'bt'|'pos'|'conv'|'plan',item}] 를 큰 묶음부터 거꾸로(server/functions/_shared/arc.ts arcUndo 와 같은 일).
   - 순수 함수: S 를 바꾸지 않고 새 복사본을 돌려준다. 엔진은 부르지 않는다.
   - 묶음 plan 이 없으면 그 묶음과 그보다 오래된 묶음은 붙이지 않는다(이월 줄을 못 빼면 잔고를 두 번 센다).
   - 같은 번호 항목은 한 번만 붙인다(같은 줄이 두 번 와도 겹치지 않음). */
function arcUndoAll(S,rows){if(!S||!S.ex||!Array.isArray(rows)||!rows.length)return S;
 const by=new Map();for(const r of rows){const a=Number(r&&r.arc);if(!Number.isInteger(a)||a<1||!r.item||typeof r.item!=='object')continue;
  if(!by.has(a))by.set(a,{plan:null,led:[],bt:[],pos:[],conv:[]});const g=by.get(a);if(r.part==='plan')g.plan=r.item;else if(Array.isArray(g[r.part]))g[r.part].push(r.item)}
 if(!by.size)return S;
 const O=JSON.parse(JSON.stringify(S)),X=O.ex,cp=x=>JSON.parse(JSON.stringify(x)),byId=(a,b)=>a.id-b.id;
 const add=(k,items)=>{if(!items.length)return;const cur=Array.isArray(X[k])?X[k]:[],have=new Set(cur.map(x=>x.id));
  for(const it of items)if(!have.has(it.id)){cur.push(cp(it));have.add(it.id)}cur.sort(byId);X[k]=cur};
 for(const a of [...by.keys()].sort((x,y)=>y-x)){const g=by.get(a),p=g.plan;if(!p)break;
  const cIds=new Set((Array.isArray(p.carry)?p.carry:[]).map(e=>e.id));
  if(Array.isArray(X.led))X.led=X.led.filter(e=>!cIds.has(e.id));
  add('led',g.led.concat(Array.isArray(p.folded)?p.folded:[]));add('bt',g.bt);add('pos',g.pos);add('conv',g.conv);
  const ba=p.botArc&&typeof p.botArc==='object'?p.botArc:{};
  for(const b of (Array.isArray(X.bots)?X.bots:[])){const d=ba[b.id];if(!d||!b.arc)continue;for(const k of Object.keys(d))b.arc[k]=(b.arc[k]||0)-d[k];if(Object.values(b.arc).every(v=>v===0))delete b.arc}}
 return O}
/* 이 페이지에서 받은 이력 줄(메모리만, 저장하지 않음). seq 는 서버 스위치 차례 — 바뀌면 처음부터 다시 받는다 */
const HC={seq:null,max:0,rows:[]};
async function histFor(s,F){if(dead.lux_hist_get||!s||!s.ex)return s;let j;
 try{j=await rpc('lux_hist_get',{p_seq:HC.seq,p_after:HC.seq==null?0:HC.max},F,true)}catch(e){if(e.code==='404')return s;throw e}
 const sq=Number(j.seq)||0,rs=Array.isArray(j.rows)?j.rows:[];
 if(j.full===true||HC.seq!==sq)HC.rows=rs;else HC.rows=HC.rows.concat(rs);
 HC.seq=sq;HC.max=HC.rows.reduce((m,r)=>Math.max(m,Number(r.arc)||0),0);
 return arcUndoAll(s,HC.rows)}
/* 서버 장부 읽기. 바뀐 때(same 아님)만 이력 줄을 더 받아 되붙인다. 이력을 못 받으면 오류로 던져 다음에 다시 읽는다(지난 기록이 빠진 장부를 화면에 두지 않음) */
async function sGet(sig,F){const j=await rpc('lux_s_get',{p_sig:sig||null},F,true);
 if(j&&j.same!==true&&j.s&&typeof j.s==='object')j.s=await histFor(j.s,F);return j}
/* ---- 서버에서 나눠 받기 (lux_32, 게시판 2389 1단계) ----
   sHead(sig): lux_s_head → {ok,same,slim:true,seq,sig,ver,at,member,adm,s(줄인 장부),sum(건수·합계)}. 로그인 회원 몫만.
   sRows(kind,o): lux_s_rows → {rows(큰 번호→작은 번호),more,next(다음 before),top(지금 가장 큰 번호),seq,sum(trade 첫 쪽만)}.
     o={bot,before,after,limit,since}. kind: fill·trade·fpos·xfer·conv·tx.
   서버에 아직 없으면(404) rpc 의 dead 깃발이 서고 code '404' 를 던진다 → 부른 쪽(lux_store srvApp)이 sGet(지금 길)로 간다. */
const SLIM_KINDS=['fill','trade','fpos','xfer','conv','tx'];
/* 새 길 스위치(2단계): 켬(주군 12-25 "전송량이 최우선"). 서버에 lux_32(lux_s_head·lux_s_rows)가 없으면 404 한 번 뒤 그 페이지는 지금 길로 돈다.
   ?srvfull=1 이 늘 앞선다(되돌림 확인용, lux_store). 배포 차례: SQL lux_32 먼저, 그 다음 화면 파일. */
const SLIM={on:true};
const slimOn=()=>{if(SLIM.on===true)return true;try{return typeof location!=='undefined'&&!!location.search&&new URLSearchParams(location.search).get('srvslim')==='1'}catch(e){return false}};
const nOrNull=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
async function sHead(sig,F){const j=await rpc('lux_s_head',{p_sig:sig||null},F,true);
 if(j.same!==true&&(j.slim!==true||!j.s||typeof j.s!=='object'))throw mkErr('http');return j}
async function sRows(kind,o,F){if(!SLIM_KINDS.includes(kind))throw mkErr('bad');o=o||{};
 const j=await rpc('lux_s_rows',{p_kind:kind,p_bot:nOrNull(o.bot),p_before:nOrNull(o.before),p_after:nOrNull(o.after),p_limit:nOrNull(o.limit),p_since:nOrNull(o.since)},F,true);
 return{rows:Array.isArray(j.rows)?j.rows:[],more:j.more===true,next:nOrNull(j.next),top:nOrNull(j.top),seq:nOrNull(j.seq),sum:j.sum&&typeof j.sum==='object'?j.sum:null}}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const TRANS=['net','timeout','http','404'];
const msgOf=(res,def)=>{if(res&&typeof res==='object'){if(typeof res.msg==='string'&&res.msg)return res.msg;if(typeof res.err==='string'&&res.err)return ERR[res.err]||res.err}return def};
async function act(fn,a,o){o=o||{};const F=o.F,sl=o.sleep||wait,every=o.every||2000,max=o.max||180000,req=o.req||uuid(),t0=Date.now();let first=true;
 const arg={fn:String(fn),a:Array.isArray(a)?a:[]};if(!(await tabOk()))return{st:'err',res:null,err:err('tab'),req};
 for(;;){let j;
  try{j=await rpc('lux_cmd_put',{p_req:req,p_kind:'act',p_arg:arg},F,true)}
  catch(e){if(first||!TRANS.includes(e.code))return{st:'err',res:null,err:e.message,req};
   if(Date.now()-t0>=max)return{st:'expired',res:null,err:'시간이 지나 처리되지 않았습니다. 다시 보내 주세요.',req};await sl(every);continue}
  first=false;const st=j.st;
  if(st==='ok')return{st:'ok',res:j.res||null,err:null,req};
  if(st==='fail')return{st:'fail',res:j.res||null,err:msgOf(j.res,'처리하지 못했습니다.'),req};
  if(st==='expired')return{st:'expired',res:j.res||null,err:'시간이 지나 처리되지 않았습니다. 다시 보내 주세요.',req};
  if(Date.now()-t0>=max)return{st:'expired',res:null,err:'3분 안에 처리되지 않았습니다. 잠시 뒤 장부를 확인해 주세요.',req};
  await sl(every)}}
/* ---- 관리자 (구글 토큰. admin 이 부른다) ---- */
const admMode=(v,F)=>tabRpc('lux_adm_mode',{p_on:v===true},F);
const admPush=(S,force,ver,F)=>tabRpc('lux_adm_push',{p_s:S,p_force:!!force,p_ver:ver==null?null:Number(ver)},F);
const admGet=(full,F)=>rpc('lux_adm_get',{p_full:!!full},F,true);
const mergeGet=F=>rpc('lux_merge_get',{},F,true);
const mergeDone=(seq,ver,F)=>tabRpc('lux_merge_done',{p_seq:Number(seq),p_srv_ver:Number(ver)},F);
/* 서버·화면 대조(읽기만). lux_25 뒤에는 구글 관리자만 — 공개 키만으로는 부르지 않는다 */
const cmpData=(since,who,F)=>rpc('lux_cmp_data',{p_since:Number(since),p_member:String(who)},F,true);
/* ---- 구글 승인 대기 (lux_27, 계획서 plan-google-approve §6). 모두 구글 토큰. 서버 SQL 이 아직 없으면 code '404' ---- */
const join=F=>rpc('lux_join',{},F,true);                                     // → {ok,st:'wait'|'no'|'linked'|'off',at,hint,new}
const admJoinList=(all,F)=>rpc('lux_adm_join_list',{p_all:!!all},F,true);   // → {ok,rows,linked,next_gno,log}
/* member: 새 번호(isNew)면 두 자리 번호 nn(1~99), 연결이면 장부 id */
const admJoinOk=(uid,member,isNew,name,F)=>tabRpc('lux_adm_join_ok',{p_user:String(uid),p_member:Number(member),p_new:!!isNew,p_name:isNew?String(name||''):null},F);
const admJoinNo=(uid,F)=>tabRpc('lux_adm_join_no',{p_user:String(uid)},F);
/* ---- 보이는 회원 번호 (§4-2). 장부 안 번호(id)는 1000+nn, 장부 code 는 엔진 규칙(L1001) 그대로, 보이는 번호는 회원 칸 gno(L01~L99).
   엔진은 건드리지 않는다. 구글 승인 회원은 gno, 나머지는 엔진 code. 숫자로 바꿔 비교하지 않는다(L01 ≠ L001) ---- */
const GNO=/^L(0[1-9]|[1-9][0-9])$/;
const no=m=>m&&typeof m.gno==='string'&&GNO.test(m.gno)&&m.id===1000+Number(m.gno.slice(1))?m.gno:(m&&m.code)||'';
const noOf=(S,id)=>no(S&&Array.isArray(S.members)?S.members.find(x=>x.id===id):null)||('L'+String(id).padStart(3,'0'));
/* 장부에 넣을 회원 한 줄(엔진 check 모양). 화면이 app.run 안에서 push 한다 — 엔진 함수 없이. code 는 엔진 규칙 'L'+세 자리 이상(L1001) */
const memberRow=(nn,name)=>{if(typeof nn!=='number'||!Number.isInteger(nn)||nn<1||nn>99)throw mkErr('bad_no');const id=1000+nn,g='L'+String(nn).padStart(2,'0');
 return{id,code:'L'+String(id).padStart(3,'0'),gno:g,name:String(name||'').trim().slice(0,20)||g,off:false,adm:false,joined:new Date().toISOString().slice(0,10)}};
/* ---- 화면 글 ---- */
/* 서버 값 몇 초 전에 받았나(got=받은 때 ms)·러너가 마지막으로 돈 때(초) */
function ages(j,got,now){now=now||Date.now();const ran=Date.parse(j&&j.ran);
 return{got:got?Math.max(0,Math.round((now-got)/1000)):null,ran:Number.isFinite(ran)?Math.max(0,Math.round((Date.parse(j.now)||now)-ran)/1000|0):null}}
const KN={open:'진입',close:'청산',semi:'반자동 진입',fauto:'자동매매 설정',act:'화면 명령'};
/* 서버 장부 머리 띠 (§3). E=이스케이프, U=금액, P=가격, up(p)=미실현손익(µ, 시세 없으면 null), got=받은 때, err={code,okAt,retryAt}, pend=명령 목록, reOff=새로 고침 잠금 */
function html2(j,o){o=o||{};const{E,U}=o,P=o.P||U,now=o.now||Date.now(),a=ages(j,o.got,now);
 const A=Array.isArray(j.pos)?j.pos:[],open=A.filter(p=>p.st==='open'),ups=open.map(p=>o.up?o.up(p):null),upSum=ups.some(x=>x==null)?null:ups.reduce((s,x)=>s+x,0),mg=open.reduce((s,p)=>s+(Number(p.margin)||0),0);
 const SG=x=>(x>0?'+':x<0?'−':'')+U(Math.abs(x)),cl=x=>x>0?'up':x<0?'dn':'';
 const old=a.got!=null&&a.got>30,late=a.got!=null&&a.got>60,lag=a.ran==null||a.ran>180,dim=old||!!o.err;
 const roe=upSum!=null&&mg>0?upSum/mg*100:null,mb=j.member||{};
 const head=`<div class="ord-pos${dim?' stale':''}" id="sv-head"${dim?' style="opacity:.6"':''}><div class="ord-ph"><b>서버 장부</b><span class="mut">서버가 1분마다 판정</span></div>
  <div id="sv-age" class="ord-note"><span class="${late?'dn':''}">서버 값 ${a.got==null?'—':a.got+'초 전'}${late?' <b>(늦음)</b>':''}</span> · <span class="${lag?'dn':''}">러너 ${a.ran==null?'최근 기록 없음':a.ran+'초 전'}${lag?' <b>(늦음)</b>':''}</span></div>
  <div class="mut ord-note">${E(mb.code||'')} · 장부 판 ${E(j.ver??'—')} · sv ${E(j.s??'—')} · 선물(모의) ${j.fut_on?'켜짐':'꺼짐'} · 최대 ${E(j.max_lev??20)}배 · 수수료 ${((Number(j.fee_bp)||55)/1000).toFixed(3)}%</div>
  <div class="split ord-s"><div><small>선물 잔고</small><b id="sv-bal">${U(Number(j.fut_bal)||0)}</b></div><div><small>묶인 증거금</small><b id="sv-lk">${U(mg)}</b></div>
  <div><small>미실현손익${roe==null?'':' · 증거금 대비'}</small><b id="sv-up" class="${upSum==null?'':cl(upSum)}">${!open.length?SG(0):upSum==null?'시세 없음':SG(upSum)+(roe==null?'':' ('+(roe>0?'+':'')+roe.toFixed(2)+'%)')}</b></div>
  <div><small>현물 시험 USDT</small><b id="sv-spot">${U(Number(j.spot_bal)||0)}</b></div></div>
  <div class="row ord-b"><button type="button" id="sv-re"${o.reOff?' disabled':''}>새로 고침</button></div></div>`;
 let er='';if(o.err){const e=o.err,ok=e.okAt?Math.max(0,Math.round((now-e.okAt)/1000)):null,rt=e.retryAt?Math.max(0,Math.round((e.retryAt-now)/1000)):null;
  er=`<div class="dn ord-note" id="sv-err">${E(err(e.code))} · 마지막 성공 ${ok==null?'—':ok+'초 전'}${rt==null?'':' · '+rt+'초 뒤 다시 시도'} <small class="mut">(옛 값은 지우지 않고 흐리게 두었습니다)</small></div>`}
 let pd='';const P2=Array.isArray(o.pend)?o.pend:[];if(P2.length){pd=`<div class="ord-pos" id="sv-pend"><div class="ord-ph"><b>보낸 명령</b></div>`+P2.map(c=>{const nm=E(KN[c.kind]||c.kind),m=c.res&&c.res.msg?E(c.res.msg):'';
   const tx=c.st==='ok'?`처리했습니다${m?' · '+m:''}`:c.st==='fail'?`<span class="dn">${m||'처리하지 못했습니다'}</span>`:c.st==='expired'?'<span class="dn">시간이 지나 처리하지 않았습니다 — 다시 보내 주세요</span>':
    (now-(c.at||now)>180000?'<span class="dn">아직 처리되지 않았습니다</span>':'서버로 보냄 · 다음 판에 처리(최대 약 1분)');
   return `<div class="ord-note" data-req="${E(c.req)}"><b>${nm}</b> · ${tx}</div>`}).join('')+'</div>'}
 return head+er+pd}
return{KEY,PEND,POLL_MS:PULSE_MS,PULSE_MS,VIEW_MS,STALE_MS,RESYNC_MS,OLD_MS,OFF_WAIT_MS,GRACE_MS,mode,on,spotOn,full,sGet,sHead,sRows,SLIM_KINDS,SLIM,slimOn,has:fn=>dead[fn]!==true,arcUndoAll,act,stale,pulse,sync:pulse,legacy:()=>dead.lux_pulse===true,reset:()=>{for(const k of Object.keys(dead))delete dead[k];HC.seq=null;HC.max=0;HC.rows=[]},LEGACY_MS,pulseLoop,pulseGap,judgeOk,view,rows,shadowS,cmd,pendGet,pendSet,ages,html2,err,admMode,admPush,admGet,mergeGet,mergeDone,cmpData,join,admJoinList,admJoinOk,admJoinNo,GNO,no,noOf,memberRow};
})();
if(typeof module!=='undefined')module.exports=LuxSrv;
