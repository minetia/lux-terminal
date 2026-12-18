/* 모의 자동매매 실행기 (시험용). 화면이 열려 있는 탭에서만 돈다. 서버 없음.
   - 한 번에 한 탭만 실행한다: localStorage 'lux_bot_lock' 에 {id, at} 심장박동을 남기고,
     STALE(기본 30초) 넘게 갱신이 없으면 다른 탭이 이어받는다. 탭을 닫으면 잠금을 풀고 나간다.
   - 가격은 Bybit 공개 시세(LuxUI.fetchBybit)로 받은 마지막 값. 60초 넘게 못 받으면 켜진 봇을 "가격 없음"으로 멈춘다.
   - 시험 확인용 조절: 주소 뒤에 ?tick=1000&hb=1000&stale=3000 (밀리초) */
const BotRun=(()=>{
const KEY='lux_bot_lock',q=new URLSearchParams(location.search),num=(k,d)=>{const v=+q.get(k);return v>=200?v:d};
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
const wr=()=>{try{localStorage.setItem(KEY,JSON.stringify({id:ME,at:Date.now()}));return true}catch{return false}};
/* 잠금: 내 것이거나 비었거나 오래됐으면 내가 쓴다. 새로 잡았으면 잠깐 뒤 다시 읽어 내 것인지 확인한다 */
async function lock(){const l=rd(),now=Date.now();
 if(l&&l.id===ME&&now-l.at<STALE){if(now-l.at>=HB)wr();holder=true;return true}
 if(l&&l.id!==ME&&now-l.at<=STALE){holder=false;return false}
 if(!wr()){holder=false;return false}await sleep(300);const l2=rd();holder=!!l2&&l2.id===ME;return holder}
function release(){try{const l=rd();if(l&&l.id===ME)localStorage.removeItem(KEY)}catch{}holder=false}
addEventListener('pagehide',release);
function status(S){const bots=(S&&S.ex.bots)||[],on=bots.filter(b=>b.st==='on').length,sw=!!(S&&S.ex.cfg.botOn);
 return{sw,on,holder,runs,me:ME,state:!sw?'switch-off':holder?(on?'mine':'mine-idle'):'other'}}
/* 한 걸음: 잠금을 확인하고, 내 차례이면 켜진 봇에 현재 가격을 한 번 넣는다 */
async function step(){await ready;if(!app||!app.S)return;const S=app.S;if(!(await lock()))return;
 if(!S.ex.cfg.botOn||!(S.ex.bots||[]).some(b=>b.st==='on'))return;
 const now=Date.now(),p=LuxUI.priceInfo();let tk=null;
 if(p.px&&p.at&&now-p.at<=60000)tk={now,px:p.px,at:p.at};else if(now-(p.at||T0)>60000)tk={now,px:null,at:null};
 if(!tk)return;
 if(!(await lock()))return; /* 보내기 직전에 한 번 더: 다른 탭이 가져갔으면 하지 않는다 */
 await LuxUI.silent(async()=>{try{await app.run(c=>{Lux.botTick(c,tk)},'');runs++}catch(e){lastErr=String(e&&e.message||e)}})}
function start(a){app=a}
return{start,step,status,release,TICK,get holder(){return holder},get runs(){return runs},get me(){return ME},get err(){return lastErr},STALE,HB}})();
