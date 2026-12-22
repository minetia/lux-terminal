/* lux_srv.js — 서버 장부 전환 2단계 (주군 2026-12-22 "보내", 같은 날 고침 "전환 스위치를 서버에 두는 1~4번").

   1. 전환 스위치: 값은 **서버 한 곳**(lux.srv_mode, lux_09)에 있다. 브라우저는 그 값의 사본만 lux_srv_mode 에 둔다.
      - 화면을 열 때·다시 보일 때·POLL_MS(2분)마다 public.lux_srv_mode_get 으로 읽어 사본을 바꾼다.
      - 바꾸기는 관리자 화면에서 관리자 비밀값과 함께 public.lux_srv_mode_set 으로만 한다. 비밀값은 저장하지 않는다.
      - 서버에 못 닿으면(끊김·404·500) **마지막으로 읽은 값을 그대로 쓴다**. 켜짐을 한 번 읽었으면 끊겨도 멈춘 채로 있다.
      - 한 번도 읽지 못했으면 꺼짐(지금처럼 브라우저가 판정). 서버는 아직 섀도 장부(id=2)에만 쓰므로 둘이 같은 장부로 매매하지 않는다.
      - 20727cc 때 브라우저 혼자 켠 값(v:1)은 따르지 않는다. 값이 망가졌거나 못 읽으면 꺼짐.
      켜짐이면 이 브라우저의 선물 판정(faStep·ftStep)·주문·반자동이 멈추고 [선물]은 서버 장부만 보여 준다.
   2. 서버 장부 읽기: public.lux_shadow_view (비밀번호 확인값만 보냄).

   장부·설정을 바꾸는 일은 없다. lux_engine.js 는 부르지 않는다. */
const LuxSrv=(()=>{
const KEY='lux_srv_mode',BASE='https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/',RPC=BASE+'lux_shadow_view',PK='sb_publishable_mrUsmDx87fKoIe9NyhxZmA_kSwK3Cde';
const POLL_MS=120000,STALE_MS=600000,GRACE_MS=300000;/* 러너가 진짜 장부를 쓰기 시작하기 전 기다릴 시간(3단계 계획). 브라우저 확인 간격보다 길어야 한다 */
const ls=st=>st||(typeof localStorage!=='undefined'?localStorage:null);
function mode(st){try{const o=JSON.parse(ls(st).getItem(KEY));
  if(o&&typeof o==='object'&&!Array.isArray(o)&&o.v===2&&typeof o.on==='boolean')return{on:o.on,at:o.at||null,by:o.by??null,chk:Number(o.chk)||0,seen:true}}catch(e){}
 return{on:false,at:null,by:null,chk:0,seen:false}}
const on=st=>mode(st).on===true;
const stale=(st,now)=>{const m=mode(st);return !m.seen||(now||Date.now())-m.chk>STALE_MS};
function remember(j,st,now){try{ls(st).setItem(KEY,JSON.stringify({v:2,on:j.on===true,at:j.at||null,by:j.by??null,chk:now||Date.now()}))}catch(e){}}
async function post(fn,body,F){const f=F||fetch;let t=null,ac=null;if(typeof AbortController!=='undefined'){ac=new AbortController();t=setTimeout(()=>ac.abort(),8000)}
 try{return await f(BASE+fn,{method:'POST',signal:ac&&ac.signal,headers:{'content-type':'application/json',apikey:PK},body:JSON.stringify(body)})}finally{if(t)clearTimeout(t)}}
/* 서버 값 읽기. 실패해도 던지지 않고 {ok:false,code} — 사본은 그대로 둔다 */
async function sync(F,st,now){try{const r=await post('lux_srv_mode_get',{},F);
  if(r.status===404)return{ok:false,code:'404'};
  const j=await r.json();if(!r.ok||!j||j.ok!==true||typeof j.on!=='boolean')return{ok:false,code:'http'};
  remember(j,st,now);return{ok:true,on:j.on,j}}
 catch(e){return{ok:false,code:e&&e.name==='AbortError'?'timeout':'net'}}}
/* 관리자 바꾸기. 실패하면 Error(문구, code). 성공하면 사본도 바로 바꾼다 */
const CERR={gate:'관리자 비밀값이 맞지 않습니다. (10분에 5번까지)',locked:'여러 번 틀려 잠시 막혔습니다. 10분 뒤 다시 해 주세요.',bad:'입력이 올바르지 않습니다.'};
async function change(v,by,gate,F,st,now){let r;
 try{r=await post('lux_srv_mode_set',{p_on:v===true,p_by:by==null?null:String(by),p_gate:String(gate||'')},F)}
 catch(e){const x=new Error('서버에 닿지 못했습니다 — 인터넷을 확인해 주세요.');x.code='net';throw x}
 if(r.status===404){const x=new Error('서버에 전환 스위치가 아직 없습니다(23시 묶음에 올릴 예정).');x.code='404';throw x}
 const j=await r.json();if(!j||j.ok!==true){const x=new Error(CERR[j&&j.err]||('바꾸지 못했습니다 (응답 '+r.status+')'));x.code=(j&&j.err)||'http';throw x}
 remember(j,st,now);return j}
const ERR={pin:'회원 코드 또는 비밀번호가 맞지 않습니다. (10분에 5번까지)',locked:'여러 번 틀려 잠시 막혔습니다. 10분 뒤 다시 해 주세요.',
 no_shadow:'서버 장부가 아직 없습니다. 관리자 화면에서 [서버 섀도 시작]을 먼저 눌러 주세요.',bad:'입력이 올바르지 않습니다.'};
const err=c=>ERR[c]||'서버 장부를 불러오지 못했습니다.';
/* 서버 응답 → 화면용 정리. 숫자는 숫자로, 순손익 = 손익 − 들어갈 때 수수료 − 나올 때 수수료 */
function view(j){const at=Date.parse(j.at),nw=Date.parse(j.now)||Date.now(),ago=Number.isFinite(at)?Math.max(0,Math.round((nw-at)/60000)):null;
 const P=Array.isArray(j.pos)?j.pos:[],nt=p=>(Number(p.pnl)||0)-(Number(p.feeIn)||0)-(Number(p.feeOut)||0);
 return{at,ago,stale:ago==null||ago>2,ver:j.ver,member:j.member||{},futOn:!!j.fut_on,maxLev:j.max_lev??20,bal:Number(j.fut_bal)||0,fauto:j.fauto||null,
  open:P.filter(p=>p.st==='open'),closed:P.filter(p=>p.st!=='open').map(p=>Object.assign({},p,{net:nt(p)}))}}
/* 읽기 전용 화면 글. E=이스케이프, U=시험 USDT 표시. 단추·입력칸은 만들지 않는다 */
function html(v,{E,U}){const sd=p=>p.side>0?'<span class="up">롱</span>':'<span class="dn">숏</span>',kd=p=>p.auto?'자동':p.semi?'반자동':'수동';
 const SG=x=>(x>0?'+':x<0?'−':'')+U(Math.abs(x)),f=v.fauto;
 const head=`<div class="ord-pos" id="sv-head"><div class="ord-ph"><b>서버 장부</b><span class="mut">읽기 전용</span></div>
  <div id="sv-age" class="${v.stale?'dn':'up'}">${v.ago==null?'갱신 시각 모름':v.ago+'분 전 갱신'}${v.stale?' (늦음)':''}</div>
  <div class="mut ord-note">${E(v.member.code||'')} · 장부 판 ${E(v.ver??'—')} · 선물(모의) ${v.futOn?'켜짐':'꺼짐'} · 최대 ${E(v.maxLev)}배</div>
  <div class="split ord-s"><div><small>선물 잔고 (서버)</small><b id="sv-bal">${U(v.bal)}</b></div><div><small>열린 포지션</small><b>${v.open.length}개</b></div></div></div>`;
 const fa=`<div class="ord-pos" id="sv-fa"><div class="ord-ph"><b>자동매매 설정 (서버)</b><span class="mut">${f?(f.on?'켜짐':'꺼짐'):'없음'}</span></div>`+
  (f?`<div class="mut ord-note">프리셋 <b>${E(f.preset)}</b> · 증거금 ${E(f.mg)} · ${E(f.lev)}배 · 익절 ${E(f.tp)}% · 손절 ${E(f.sl)}%</div>`:'<div class="mut">서버에 자동매매 설정이 없습니다.</div>')+'</div>';
 const op=`<div class="ord-pos" id="sv-op"><div class="ord-ph"><b>열린 포지션 (서버)</b></div>`+(v.open.length?v.open.map(p=>`<div class="ord-note">F#${E(p.id)} ${sd(p)} ${E(p.lev)}배 <span class="mut">· ${kd(p)}${p.tf?' · '+E(p.tf):''}</span><br><small class="mut">진입 ${U(p.ep)} · 증거금 ${U(p.margin)} · 청산가 ${U(p.liq)}${p.tp?' · 익절 '+U(p.tp):''}${p.sl?' · 손절 '+U(p.sl):''}</small></div>`).join(''):'<div class="mut">열린 포지션이 없습니다.</div>')+'</div>';
 const cl=`<div class="ord-pos" id="sv-cl"><div class="ord-ph"><b>최근 청산 (서버)</b><span class="mut">${v.closed.length}개</span></div>`+(v.closed.length?v.closed.slice(0,10).map(p=>`<div class="ord-note">F#${E(p.id)} ${sd(p)} ${E(p.lev)}배 <span class="mut">· ${kd(p)}${p.why?' · '+E(p.why):''}</span> · <b class="${p.net>0?'up':p.net<0?'dn':''}">${SG(p.net)}</b></div>`).join(''):'<div class="mut">청산 기록이 없습니다.</div>')+'</div>';
 return head+fa+op+cl}
/* 서버 장부 불러오기. 실패하면 Error(문구, code) 를 던진다. fetchFn 은 시험용 */
async function load(who,hash,fetchFn){const F=fetchFn||fetch;let t=null,ac=null;
 if(typeof AbortController!=='undefined'){ac=new AbortController();t=setTimeout(()=>ac.abort(),10000)}
 try{const r=await F(RPC,{method:'POST',signal:ac&&ac.signal,headers:{'content-type':'application/json',apikey:PK},body:JSON.stringify({p_member:who,p_hash:hash})});
  if(r.status===404){const e=new Error('서버에 장부 보기 기능이 아직 없습니다(묶음 시간에 올릴 예정).');e.code='404';throw e}
  const j=await r.json();if(!r.ok||!j||typeof j!=='object'){const e=new Error('서버 응답 '+r.status);e.code='http';throw e}
  if(!j.ok){const e=new Error(err(j.err));e.code=j.err||'fail';throw e}
  return j}
 catch(e){if(e&&e.name==='AbortError'){const x=new Error('시간 초과 — 인터넷을 확인해 주세요.');x.code='timeout';throw x}
  if(e&&!e.code){const x=new Error('서버에 닿지 못했습니다 — 인터넷을 확인해 주세요.');x.code='net';throw x}throw e}
 finally{if(t)clearTimeout(t)}}
/* ===== 3. 서버 로그인 + 진짜 장부(id 1) 읽기 — lux_13 (주군 결정 2026-12-23: 전환 뒤 id 1 · 60초·보일 때만·짧은 답 · token)
   - 비밀번호 확인값은 로그인 때 한 번만 보낸다. 받은 token 은 sessionStorage lux_srv_tok(이 탭을 닫으면 사라짐)에만 둔다.
   - 읽을 때 지난번 sig 를 보내 바뀐 것이 없으면 서버가 {same:true} 짧은 답만 준다.
   - lux_13 이 아직 서버에 없으면(404) code '404' — 화면은 옛 길(lux_shadow_view, 섀도 id 2)로 돌아간다. */
const TOK='lux_srv_tok';
const ss=st=>st||(typeof sessionStorage!=='undefined'?sessionStorage:null);
function tokGet(st,now){try{const o=JSON.parse(ss(st).getItem(TOK));
  if(o&&typeof o==='object'&&/^[0-9a-f]{48}$/.test(o.t)&&Number(o.who)>0&&Date.parse(o.exp)>(now||Date.now()))return o}catch(e){}return null}
function tokSet(o,st){try{if(o)ss(st).setItem(TOK,JSON.stringify(o));else ss(st).removeItem(TOK)}catch(e){}}
Object.assign(ERR,{tok:'서버 로그인이 끝났습니다. 비밀번호를 다시 넣어 주세요.',no_real:'서버 진짜 장부(id 1)가 아직 없습니다. 관리자에게 알려 주세요.',
 no_ledger:'서버 장부가 아직 없습니다.'});
async function rpc(fn,body,F){let r;
 try{r=await post(fn,body,F)}catch(e){const x=new Error(e&&e.name==='AbortError'?'시간 초과 — 인터넷을 확인해 주세요.':'서버에 닿지 못했습니다 — 인터넷을 확인해 주세요.');x.code=e&&e.name==='AbortError'?'timeout':'net';throw x}
 if(r.status===404){const x=new Error('서버에 이 기능이 아직 없습니다(묶음 시간에 올릴 예정).');x.code='404';throw x}
 let j=null;try{j=await r.json()}catch(e){}
 if(!r.ok||!j||typeof j!=='object'){const x=new Error('서버 응답 '+r.status);x.code='http';throw x}
 if(!j.ok){const x=new Error(err(j.err));x.code=j.err||'fail';throw x}
 return j}
/* 로그인 → token 저장. 반환 {t,who,exp,led} */
async function login(who,hash,F,st){const j=await rpc('lux_login_srv',{p_member:who,p_hash:hash},F);
 if(!/^[0-9a-f]{48}$/.test(String(j.tok))){const x=new Error('서버 응답이 올바르지 않습니다.');x.code='http';throw x}
 const o={t:j.tok,who:Number(who),exp:j.exp,led:j.led};tokSet(o,st);return o}
/* 읽기. prev = 지난번 전체 응답(있으면 sig 를 보냄). same 이면 prev 에 시각만 새로 덮어 돌려준다.
   token 이 끝났으면(tok) 저장한 token 을 지우고 던진다 */
async function read(tk,prev,F,st){try{const j=await rpc('lux_view',{p_tok:tk.t,p_sig:prev&&prev.sig||null},F);
  if(j.same&&prev)return Object.assign({},prev,{now:j.now,at:j.at,ver:j.ver,ran:j.ran,same:true});
  return Object.assign({},j,{same:false})}
 catch(e){if(e.code==='tok')tokSet(null,st);throw e}}
/* 서버 값 몇 초 전에 받았나·러너가 마지막으로 돈 때 */
function ages(j,got,now){now=now||Date.now();const ran=Date.parse(j&&j.ran);
 return{got:got?Math.max(0,Math.round((now-got)/1000)):null,ran:Number.isFinite(ran)?Math.max(0,Math.round((Date.parse(j.now)||now)-ran)/1000|0):null}}
/* 진짜 장부 화면 글(읽기 전용). up(p)=미실현손익(µ단위, 시세 없으면 null) */
function html2(j,{E,U,P,up,got,now}){P=P||U;/* U=금액(소수 둘째), P=가격 */const v=view(j),a=ages(j,got,now),sd=p=>p.side>0?'<span class="up">롱</span>':'<span class="dn">숏</span>',kd=p=>p.auto?'자동':p.semi?'반자동':'수동';
 const SG=x=>(x>0?'+':x<0?'−':'')+U(Math.abs(x)),cl=x=>x>0?'up':x<0?'dn':'',f=v.fauto;
 const ups=v.open.map(p=>up?up(p):null),upSum=ups.some(x=>x==null)?null:ups.reduce((s,x)=>s+x,0),mg=v.open.reduce((s,p)=>s+(Number(p.margin)||0),0);
 const lag=a.ran==null||a.ran>180;
 const head=`<div class="ord-pos" id="sv-head"><div class="ord-ph"><b>서버 장부</b><span class="mut">서버가 1분마다 판정 · 읽기 전용</span></div>
  <div id="sv-age" class="${lag?'dn':'up'}">서버 값 ${a.got==null?'—':a.got+'초 전'} 받음 · 러너 ${a.ran==null?'최근 1시간 기록 없음':a.ran+'초 전'}${lag?' (늦음)':''}</div>
  <div class="mut ord-note">${E(v.member.code||'')} · 장부 판 ${E(v.ver??'—')} · 선물(모의) ${v.futOn?'켜짐':'꺼짐'} · 최대 ${E(v.maxLev)}배 · 수수료 ${((Number(j.fee_bp)||55)/1000).toFixed(3)}%</div>
  <div class="split ord-s"><div><small>선물 잔고</small><b id="sv-bal">${U(v.bal)}</b></div><div><small>묶인 증거금</small><b id="sv-lk">${U(mg)}</b></div>
  <div><small>미실현손익</small><b id="sv-up" class="${upSum==null?'':cl(upSum)}">${!v.open.length?SG(0):upSum==null?'시세 없음':SG(upSum)}</b></div><div><small>현물 시험 USDT</small><b id="sv-spot">${U(Number(j.spot_bal)||0)}</b></div></div></div>`;
 const fa=`<div class="ord-pos" id="sv-fa"><div class="ord-ph"><b>자동매매 설정 (서버)</b><span class="mut">${f?(f.on?'켜짐':'꺼짐'):'없음'}</span></div>`+
  (f?`<div class="mut ord-note">프리셋 <b>${E(f.preset)}</b> · 증거금 ${E(f.mg)} · ${E(f.lev)}배 · 익절 ${E(f.tp)}% · 손절 ${E(f.sl)}%</div>`:'<div class="mut">서버에 자동매매 설정이 없습니다.</div>')+'</div>';
 const op=`<div class="ord-pos" id="sv-op"><div class="ord-ph"><b>열린 포지션 (서버)</b></div>`+(v.open.length?v.open.map((p,i)=>{const u=ups[i],roe=u!=null&&Number(p.margin)>0?u/Number(p.margin)*100:null;
   return `<div class="ord-note">F#${E(p.id)} ${sd(p)} ${E(p.lev)}배 <span class="mut">· ${kd(p)}${p.tf?' · '+E(p.tf):''}</span> · <b class="${u==null?'':cl(u)}">${u==null?'시세 없음':SG(u)+(roe==null?'':' ('+(roe>0?'+':'')+roe.toFixed(2)+'%)')}</b><br><small class="mut">진입 ${P(p.ep)} · 증거금 ${U(p.margin)} · 청산가 ${P(p.liq)}${p.tp?' · 익절 '+P(p.tp):''}${p.sl?' · 손절 '+P(p.sl):''}</small></div>`}).join(''):'<div class="mut">열린 포지션이 없습니다.</div>')+'</div>';
 const cls=`<div class="ord-pos" id="sv-cl"><div class="ord-ph"><b>최근 청산 (서버)</b><span class="mut">${v.closed.length}개</span></div>`+(v.closed.length?v.closed.slice(0,10).map(p=>`<div class="ord-note">F#${E(p.id)} ${sd(p)} ${E(p.lev)}배 <span class="mut">· ${kd(p)}${p.why?' · '+E(p.why):''}</span> · <b class="${cl(p.net)}">${SG(p.net)}</b></div>`).join(''):'<div class="mut">청산 기록이 없습니다.</div>')+'</div>';
 const D=Array.isArray(j.dec)?j.dec:[],AC={enter:'진입',skip:'건너뜀',hold:'유지',exitOnly:'청산만',none:'없음'};
 const dec=`<div class="ord-pos" id="sv-dec"><div class="ord-ph"><b>판단 기록 (서버)</b><span class="mut">최근 ${Math.min(D.length,10)}개</span></div>`+(D.length?D.slice(0,10).map(d=>`<div class="ord-note"><small class="mut">${E(String(d.at||'').replace('T',' ').slice(5,16))}</small> ${E(AC[d.act]||d.act||'')} ${d.side>0?'<span class="up">롱</span>':d.side<0?'<span class="dn">숏</span>':''} <span class="mut">· ${E(d.why||'')}</span></div>`).join(''):'<div class="mut">판단 기록이 없습니다.</div>')+'</div>';
 return head+fa+op+cls+dec}
/* 관리자: 이 브라우저 장부 → 서버 진짜 장부(id 1). 스위치 꺼짐일 때만. 이미 있으면 force+ver 가 맞아야 덮음(옛 것은 서버 ledger_snap 에 한 벌) */
Object.assign(ERR,{gate:'관리자 비밀값이 맞지 않습니다. (10분에 5번까지)',exists:'서버 진짜 장부가 이미 있습니다.',on:'스위치가 켜져 있어 올릴 수 없습니다. 먼저 끄세요.',
 shape:'장부 모양이 올바르지 않아 올리지 않았습니다.',big:'장부가 너무 커서 올리지 않았습니다.'});
CERR.no_real='서버 진짜 장부(id 1)가 아직 없어 켤 수 없습니다. 먼저 [서버 장부로 올리기]를 하세요.';
const realGet=(gate,F)=>rpc('lux_ledger_get',{p_gate:String(gate||''),p_full:false},F);
const push=(gate,S,by,force,ver,F)=>rpc('lux_ledger_push',{p_gate:String(gate||''),p_s:S,p_by:by==null?null:String(by),p_force:!!force,p_ver:ver==null?null:Number(ver)},F);
return{realGet,push,KEY,TOK,POLL_MS,STALE_MS,GRACE_MS,VIEW_MS:60000,mode,on,stale,sync,change,err,view,html,html2,load,login,read,tokGet,tokSet,ages};
})();
if(typeof module!=='undefined')module.exports=LuxSrv;
