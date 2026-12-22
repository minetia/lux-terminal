/* lux_srv.js — 서버 장부 전환 2단계(PC 준비, 주군 2026-12-22 "보내").

   두 가지만 한다.
   1. 전환 스위치(lux_srv_mode): 관리자 화면에서 켜고 끈다. 기본은 꺼짐.
      켜져 있으면 이 브라우저의 선물 자동매매·판정(faStep·ftStep)과 선물 주문 단추가 멈추고,
      [선물] 화면은 서버 장부를 읽어 보여 주기만 한다. 꺼져 있으면 지금과 하나도 다르지 않다.
      값이 망가졌거나 못 읽으면 꺼짐으로 본다(켜짐으로 오해하지 않는다).
   2. 서버 장부 읽기: public.lux_shadow_view 를 공개 키로 부른다. 비밀번호 확인값(해시)만 보낸다.
      비밀번호·확인값은 부르는 쪽 변수에만 두고, 여기서는 저장하지 않는다.

   장부·설정을 바꾸는 일은 없다. lux_engine.js 는 부르지 않는다. */
const LuxSrv=(()=>{
const KEY='lux_srv_mode';
const RPC='https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/lux_shadow_view',PK='sb_publishable_mrUsmDx87fKoIe9NyhxZmA_kSwK3Cde';
const ls=st=>st||(typeof localStorage!=='undefined'?localStorage:null);
function mode(st){try{const o=JSON.parse(ls(st).getItem(KEY));
  if(o&&typeof o==='object'&&!Array.isArray(o)&&o.on===true)return{on:true,at:Number(o.at)||0,by:o.by??null};
  if(o&&typeof o==='object'&&!Array.isArray(o))return{on:false,at:Number(o.at)||0,by:o.by??null}}catch(e){}
 return{on:false,at:0,by:null}}
const on=st=>mode(st).on===true;
function set(v,by,st,now){ls(st).setItem(KEY,JSON.stringify({v:1,on:v===true,at:now||Date.now(),by:by??null}))}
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
return{KEY,mode,on,set,err,view,html,load};
})();
if(typeof module!=='undefined')module.exports=LuxSrv;
