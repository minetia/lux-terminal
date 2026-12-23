/* lux-terminal 저장. localStorage와 IndexedDB 두 곳에 쓰고, 읽을 때는 더 새로운 쪽을 쓴다.
   저장 이름은 모두 lux_ 로 시작한다. 다른 사이트 자료(남의 키)는 읽지도 지우지도 않는다.
   방식은 gofoint 화면의 run/store/stale/newest를 복사해 고침: 복사본에 적용 → 성공할 때만 교체,
   다른 창이 더 새로 저장했으면 덮어쓰지 않고 불러온다. */
const LuxStore=(()=>{
const KEY='lux_terminal_v1',DB='lux_terminal',OS='lux_s',LOGIN='lux_login';
const db=f=>new Promise((ok,no)=>{const q=indexedDB.open(DB,1);q.onupgradeneeded=()=>q.result.createObjectStore(OS);q.onerror=()=>no(q.error);q.onsuccess=()=>{const d=q.result,t=d.transaction(OS,'readwrite'),v=f(t.objectStore(OS));t.oncomplete=()=>{d.close();ok(v.result)};t.onerror=t.onabort=()=>{d.close();no(t.error)}}});
const soon=p=>Promise.race([p,new Promise(ok=>setTimeout(ok,1500))]).catch(()=>{});
/* 불러온 자료는 한 번 메꾼다: 옛 자료에 없는 members의 adm 칸을 채운다(L001만 관리자) */
const parse=raw=>{try{const j=JSON.parse(raw);return j&&Lux.check(j)?(Lux.admFix?Lux.admFix(j):j):null}catch{return null}},age=j=>j?.saved||0;
async function newest(){let raw=null;try{raw=localStorage.getItem(KEY)}catch{}const alt=await soon(db(o=>o.get(KEY))),a=parse(raw),b=parse(alt);return{best:age(b)>age(a)?b:a||b,raw:raw||alt}}
/* 만들어 쓰기: draw(다시 그리기), toast(알림) 를 넘긴다. */
function app(draw,toast){let S=null,last=0,busy=false;
 async function store(){S.saved=Math.max(Date.now(),last+1);last=S.saved;const t=JSON.stringify(S);let ok=false;
  try{const o=localStorage.getItem(KEY);if(o)localStorage.setItem(KEY+'_before_v'+(S.v||1),o)}catch{}
  try{localStorage.setItem(KEY,t);ok=true}catch{}try{await db(o=>o.put(t,KEY));ok=true}catch{}return ok}
 async function boot(){const{best,raw}=await newest();S=best||Lux.seed();last=age(best);
  if(raw&&!best){try{localStorage.setItem(KEY+'_unreadable',raw)}catch{}toast('저장된 내용을 읽지 못해 처음 상태로 열었습니다. 원본은 브라우저에 따로 보관했습니다.')}
  if(!best)await store();draw();return S}
 async function stale(){const{best}=await newest();if(age(best)<=last)return false;S=best;last=age(best);draw();toast('다른 창에서 바뀐 더 새로운 내용을 불러왔습니다. 확인한 뒤 다시 해 주세요.');return true}
 /* 복사본에서 실행하고 성공했을 때만 반영한다 */
 /* 다른 저장이 끝나기를 잠깐 기다린다(자동매매 실행기가 저장 중일 때 누른 클릭이 말없이 사라지지 않게). 끝내 못 기다리면 알린다 */
 /* 쓰기 바로 앞에 저장소를 한 번 더 본다(동기): 읽은 뒤에 다른 창(관리자 창 등)이 저장했으면 옛 복사본으로 덮어쓰지 않고 물러난다 */
 const disk=()=>{try{const r=localStorage.getItem(KEY);return r?(JSON.parse(r).saved||0):0}catch{return 0}};
 async function idle(){for(let i=0;i<80&&busy;i++)await new Promise(r=>setTimeout(r,50));return !busy}
 async function run(f,ok='저장했습니다.'){if(busy&&!(await idle())){toast('저장 중이라 반영하지 못했습니다. 다시 눌러 주세요.');return false}busy=true;try{if(await stale())return false;let c;for(let i=0;;i++){c=structuredClone(S);try{f(c)}catch(e){toast(e.message);return false}if(!Lux.check(c)){toast('자료 검사에 걸려 반영하지 않았습니다.');return false}
  /* 그사이 다른 창이 저장했으면: 그 내용을 불러와 같은 동작을 다시 적용한다(최대 3번). 옛 복사본으로 덮어쓰지 않는다 */
  if(disk()<=last)break;if(i>=3){await stale();return false}const{best}=await newest();if(age(best)>last){S=best;last=age(best);draw()}}S=c;const done=await store();draw();toast(done?ok:'반영했지만 브라우저에 저장하지 못했습니다. 백업 파일을 받아 두세요.');return true}finally{busy=false}}
 /* 시험 장부 초기화: lux_ 키를 지우고 처음 자료를 새로 저장한다(다른 창은 더 새로운 저장으로 보고 불러온다) */
 async function reset(){if(busy&&!(await idle())){toast('저장 중이라 반영하지 못했습니다. 다시 눌러 주세요.');return false}busy=true;try{await wipe();S=Lux.seed();last=0;const ok=await store();draw();return ok}finally{busy=false}}
 const sync=async()=>{if(busy||!S)return;const{best}=await newest();if(age(best)>last){S=best;last=age(best);draw()}};
 if(typeof addEventListener!=='undefined'){addEventListener('storage',sync);addEventListener('focus',sync);if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})}
 return{boot,run,sync,reset,get S(){return S}}}
/* 로그인 상태: 창을 닫으면 풀린다 */
const login={get(){try{return JSON.parse(sessionStorage.getItem(LOGIN))}catch{return null}},set(id){try{sessionStorage.setItem(LOGIN,JSON.stringify({id,at:Date.now()}))}catch{}},clear(){try{sessionStorage.removeItem(LOGIN)}catch{}}};
/* 초기화는 lux_ 키만 지운다 (이름으로 정한 키 3개, sessionStorage lux_login, IndexedDB lux_terminal) */
function wipe(){try{for(const k of [KEY,KEY+'_before_v1',KEY+'_unreadable'])localStorage.removeItem(k)}catch{}try{sessionStorage.removeItem(LOGIN)}catch{}
 return new Promise(ok=>{try{const q=indexedDB.deleteDatabase(DB);q.onsuccess=q.onerror=q.onblocked=()=>ok();setTimeout(ok,1500)}catch{ok()}})}
return{KEY,DB,OS,LOGIN,newest,app,login,wipe}})();
if(typeof module!=='undefined')module.exports=LuxStore;
