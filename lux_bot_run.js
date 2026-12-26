/* 모의 자동매매 실행기 (시험용). 화면이 열려 있는 탭에서만 돈다. 서버 없음.
   - 한 번에 한 탭만 실행한다: localStorage 'lux_bot_lock' 에 {id, at} 심장박동을 남기고,
     STALE(기본 30초) 넘게 갱신이 없으면 다른 탭이 이어받는다. 탭을 닫으면 잠금을 풀고 나간다.
   - 가격은 Bybit 공개 시세(LuxUI.fetchBybit)로 받은 마지막 값. 60초 넘게 못 받으면 켜진 봇을 "가격 없음"으로 멈춘다.
   - 시험 확인용 조절: 주소 뒤에 ?tick=1000&hb=1000&stale=3000 (밀리초) */
const BotRun=(()=>{
let gotAt=0;const KEY='lux_bot_lock',q=new URLSearchParams(location.search),num=(k,d)=>{const v=+q.get(k);return v>=200?v:d};
const TICK=num('tick',5000),HB=num('hb',10000),STALE=num('stale',30000),T0=Date.now();
/* 탭 표지: 같은 탭 안에서 페이지를 옮겨도 같은 표지를 쓴다(window.name 은 탭 안에서 유지됨).
   탭을 "복제"하면 window.name 이 같이 복사되므로, 시작할 때 BroadcastChannel 로 "이 표지를 쓰는 살아 있는 페이지가 있나?" 묻고
   대답이 오면 복제로 보고 새 표지를 만든다. 페이지를 옮긴 경우는 옛 페이지가 이미 없어 대답이 없다 */
const rid=()=>'luxbot-'+Math.random().toString(36).slice(2,10)+Date.now().toString(36);
let ME=(()=>{try{if(/^luxbot-/.test(window.name))return window.name;const n=rid();window.name=n;return n}catch{return rid()}})();
const NONCE=Math.random().toString(36).slice(2),sleep=ms=>new Promise(r=>setTimeout(r,ms));
let bc=null;try{bc=new BroadcastChannel('lux_bot_tab')}catch{}
const ready=(async()=>{if(!bc)return;let dup=false;
 bc.onmessage=e=>{const d=e.data||{};if(d.t==='ping'&&d.id===ME&&d.from!==NONCE)bc.postMessage({t:'pong',id:ME,to:d.from});if(d.t==='pong'&&d.to===NONCE&&d.id===ME)dup=true};
 bc.postMessage({t:'ping',id:ME,from:NONCE});await sleep(300);if(dup){ME=rid();try{window.name=ME}catch{}}})();
let app=null,holder=false,runs=0,lastErr='';
const rd=()=>{try{return JSON.parse(localStorage.getItem(KEY))}catch{return null}};
const wr=()=>{try{const n=Date.now();localStorage.setItem(KEY,JSON.stringify({id:ME,at:n,since:gotAt||n}));return true}catch{return false}};
/* 잠금: 내 것이거나 비었거나 오래됐으면 내가 쓴다. 새로 잡았으면 잠깐 뒤 다시 읽어 내 것인지 확인한다 */
const tabNo=()=>typeof LuxTab!=='undefined'&&LuxTab.blocked();  /* 안내가 뜬 탭(lux_store.js LuxTab)은 자동매매를 맡지 않는다 */
async function lock(){if(tabNo()){if(busy===0)release();return false}const l=rd(),now=Date.now();
 if(l&&l.id===ME&&now-l.at<STALE){if(yieldNow())return false;if(now-l.at>=HB)wr();got();return true}
 if(l&&l.id!==ME&&now-l.at<=STALE){holder=false;return false}
 gotAt=Date.now();if(!wr()){holder=false;return false}await sleep(300);const l2=rd();if(l2&&l2.id===ME)got();else holder=false;return holder}
function release(){try{const l=rd();if(l&&l.id===ME)localStorage.removeItem(KEY)}catch{}holder=false}
addEventListener('pagehide',()=>{release();dropClaim()});
addEventListener('luxtab',()=>{if(tabNo()){dropClaim();if(busy===0)release()}});  /* 주인 자리를 뺏기면 하던 한 걸음만 마치고 바로 내놓는다 */
/* ---- 보이게 된 탭이 잠금을 가져오는 길 ----
   숨은 탭은 타이머가 늦어지므로, 보이게 된 탭이 'lux_bot_claim' 에 {id, at} 을 남긴다(claim()).
   지금 임자는 하던 한 걸음(busy>0: 현물 틱·선물 판정/주문)이 끝난 뒤에 잠금을 넘기고(yieldNow), 그 뒤 판단부터 멈춘다.
   넘기는 일은 storage 이벤트로 바로 한다(숨은 탭에서도 이벤트는 늦춰지지 않는다). 새로 잡은 탭은 HOLD 동안은 뺏기지 않는다: 요청하는 쪽(보이는 탭, 타이머가 정상)이 잠금의 since 로부터 HOLD 가 지날 때까지 기다렸다가 요청한다(맞붙어 깜빡임 방지. 숨은 임자의 타이머에 기대지 않는다).
   보이는 탭이 없으면 claim 이 없으니 마지막 임자가 그대로 돈다. */
const CK='lux_bot_claim',HOLD=num('hold',4000),CLAIM_TTL=20000;let busy=0;
const rdc=()=>{try{return JSON.parse(localStorage.getItem(CK))}catch{return null}};
function dropClaim(){try{const c=rdc();if(c&&c.id===ME)localStorage.removeItem(CK)}catch{}}
function got(){holder=true;dropClaim()}
/* 내가 임자이고 쉬는 중(busy 0)이며 HOLD 가 지났고 다른 탭의 신선한 요청이 있으면 잠금을 그 탭에 넘긴다. 넘겼으면 true */
function yieldNow(){const c=rdc(),now=Date.now();
 if(!c||c.id===ME||typeof c.id!=='string'||typeof c.at!=='number'||now-c.at>CLAIM_TTL)return false;
 const l=rd();if(!l||l.id!==ME)return false;
 if(busy>0)return false;
 try{localStorage.setItem(KEY,JSON.stringify({id:c.id,at:now,since:now}));localStorage.removeItem(CK)}catch{return false}
 holder=false;return true}
if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')dropClaim()}); /* 다시 숨으면 요청을 거둔다 */
addEventListener('storage',e=>{if(e.key===CK&&holder)yieldNow()});
/* 보이게 된 탭에서 부른다. 잠금이 내 것이 되거나 maxMs 가 지나면 끝난다. 반환: 내가 임자인가 */
async function claim(maxMs){await ready;if(tabNo())return false;const l=rd(),now=Date.now();
 if(l&&l.id===ME&&now-l.at<STALE)return await lock();
 if(!l||now-l.at>STALE)return await lock();
 const end=now+(maxMs||8000)+HOLD;
 const w=(typeof l.since==='number'?l.since:0)+HOLD-Date.now();if(w>0)await sleep(Math.min(w,HOLD));
 { const y=rd();if(!y||y.id===ME||Date.now()-y.at>STALE)return await lock() }
 if(document.visibilityState==='hidden')return false; /* 기다리는 사이 다시 숨었으면 요청하지 않는다 */
 try{localStorage.setItem(CK,JSON.stringify({id:ME,at:Date.now()}))}catch{return false}
 while(Date.now()<end){await sleep(150);const x=rd();if(x&&x.id===ME){got();return true}
  if(document.visibilityState==='hidden'){dropClaim();return false}
  if(!x||Date.now()-x.at>STALE){const ok=await lock();if(ok)return true}}
 dropClaim();return false}
/* 한 걸음 감싸기: 잠금을 확인하고(내 것이 아니면 false) 일이 도는 동안 busy 로 표시해 넘기기를 미룬다.
   확인과 busy 올리기 사이에 await 가 없다. */
async function work(fn){if(!(await own()))return false;busy++;try{await fn()}finally{busy--;if(busy===0)yieldNow()}return true}
function status(S){const bots=(S&&S.ex.bots)||[],on=bots.filter(b=>b.st==='on').length,sw=!!(S&&S.ex.cfg.botOn);
 return{sw,on,holder,runs,me:ME,state:!sw?'switch-off':srvSpot()?'server':holder?(on?'mine':'mine-idle'):'other'}}
/* 한 걸음: 잠금을 확인하고, 내 차례이면 켜진 봇에 현재 가격을 한 번 넣는다 */
/* 서버가 현물 봇을 맡는다고 알려 왔으면(LuxSrv.spotOn) 이 탭은 현물 틱을 돌리지 않는다 — 두 곳 동시 매매 방지. 서버가 sp 를 보내기 전에는 늘 거짓이라 지금과 같다 */
const srvSpot=()=>{try{return typeof LuxSrv!=='undefined'&&typeof LuxSrv.spotOn==='function'&&LuxSrv.spotOn()===true}catch(e){return false}};
/* 서버가 장부 전체를 맡으면(LuxSrv.full()) 이 탭은 아무것도 돌리지 않는다 */
const srvFull=()=>{try{return typeof LuxSrv!=='undefined'&&typeof LuxSrv.full==='function'&&LuxSrv.full()===true}catch(e){return false}};
async function step(){if(srvFull())return;await ready;if(!app||!app.S)return;if(srvSpot())return;const S=app.S;if(!(await lock()))return;
 if(!S.ex.cfg.botOn||!(S.ex.bots||[]).some(b=>b.st==='on'))return;
 const now=Date.now(),p=LuxUI.priceInfo();let tk=null;
 if(p.px&&p.at&&now-p.at<=60000)tk={now,px:p.px,at:p.at};else if(now-(p.at||T0)>60000)tk={now,px:null,at:null};
 if(!tk)return;
 if(!(await lock())||srvSpot())return; /* 보내기 직전에 한 번 더: 다른 탭이 가져갔거나 서버가 맡았으면 하지 않는다 */
 /* 봇 틱의 저장 알림만 조용히 한다({quiet:true}). 예전처럼 LuxUI.silent 로 감싸면 그동안 사용자가 누른 단추의 알림까지 삼켜졌다(12-24) */
 busy++;try{try{await app.run(c=>{Lux.botTick(c,tk)},'',{quiet:true});runs++}catch(e){lastErr=String(e&&e.message||e)}}finally{busy--;if(busy===0)yieldNow()}}
function start(a){app=a}
/* ---- 잠금을 밖에서 물어보는 길 (선물 자동매매도 같이 쓴다) ----
   선물 faStep 은 이 잠금을 **따로 두지 않고 같이 쓴다** — 한 탭이 현물·선물을 다 맡는다(총괄 판단 2026-12-20).
     if(!(await BotRun.own()))return;        // 내 차례가 아니면 선물 판정도 건너뛴다
   own()  : 잠금을 확인하고(비었거나 오래됐으면 잡는다) **내 차례인지** true/false. await 해야 한다.
   holder : 마지막으로 확인한 결과(동기). 그릴 때 쓴다.
   lockInfo(): {me, id, at, age, stale, mine, holder} — 지금 잠금의 임자·나이. */
async function own(){await ready;return await lock()}
function lockInfo(){const l=rd(),now=Date.now(),id=(l&&typeof l.id==='string')?l.id:null,at=(l&&typeof l.at==='number')?l.at:null;
 return{me:ME,id,at,age:at==null?null:now-at,stale:at==null||now-at>STALE,mine:id!=null&&id===ME,holder}}
return{start,step,own,work,claim,lockInfo,status,release,srvSpot,TICK,get holder(){return holder},get runs(){return runs},get me(){return ME},get err(){return lastErr},STALE,HB}})();
if(typeof module!=='undefined')module.exports=BotRun;
