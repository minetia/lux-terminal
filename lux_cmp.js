/* lux_cmp.js — 서버 섀도와 화면(브라우저)의 판단을 봉마다 대조한다 (대표 지시 2026-12-22).

   읽기만 한다. 장부·설정·기록을 하나도 바꾸지 않는다. 저장 키를 쓰지 않는다(부르는 쪽이 정한다).

   대조하는 두 가지
   - 판단기록(dec): 화면 lux_fsig(LuxFLog) ↔ 서버 lux.decision.  열쇠 = 프리셋|tf|봉|길(bar·ib)
       같음 = act(진입·건너뜀·유지·청산만)와 방향과 이유(why)가 모두 같음.
   - 신호로그(sig): 화면 lux_siglog(LuxSigLog) ↔ 서버 lux.sig_log.  열쇠 = 프리셋|tf|봉
       같음 = 방향과 ok(진입 가능)와 막은 이유(blk)가 모두 같음.

   구간: 서버가 기록을 시작한 봉(from)부터. 그 전 봉은 서버가 없었으니 세지 않는다.
   한쪽에만 있는 줄은 "불일치"가 아니라 따로 센다 — 화면은 탭이 열려 있을 때만 적고(onlyS가 생김),
   서버는 서버 설정 프리셋만 적기 때문이다(onlyB가 생김).
   일치율 = 같음 / (같음 + 다름).  한쪽만 있는 줄은 일치율에 넣지 않는다.

   프리셋 이름은 옛 이름도 LuxSig.preName 으로 바꿔 맞춘다(있으면).                              */
var LuxCmp=(function(){
'use strict';
const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const num=v=>{const n=typeof v==='string'&&v.trim()!==''?Number(v):v;return typeof n==='number'&&isFinite(n)?n:null};
const str=v=>v==null?'':String(v).trim();
function pn(p,Sig){p=str(p);try{if(Sig&&Sig.known&&Sig.known(p))return Sig.preName(p)}catch(e){}return p}

/* 판단기록 한 줄을 같은 모양으로. b=화면(LuxFLog: pre·bar), s=서버(decision: preset·bar_t) */
function decOf(r,Sig){if(!isObj(r))return null;
 const bar=num(r.bar!=null?r.bar:r.bar_t),pre=pn(r.pre!=null?r.pre:r.preset,Sig);if(bar==null||!pre)return null;
 return{kind:'dec',bar,tf:str(r.tf),pre,src:r.src==='ib'?'ib':'bar',side:num(r.side)||0,act:str(r.act)||'none',why:str(r.why)}}
function sigOf(r,Sig){if(!isObj(r))return null;
 const bar=num(r.bar_t!=null?r.bar_t:r.bar),pre=pn(r.preset!=null?r.preset:r.pre,Sig);if(bar==null||!pre)return null;
 return{kind:'sig',bar,tf:str(r.tf),pre,side:num(r.side)||0,ok:!!r.ok,blk:str(r.blk)}}
const kDec=r=>[r.pre,r.tf,r.bar,r.src].join('|'),kSig=r=>[r.pre,r.tf,r.bar].join('|');

function diffDec(b,s){const w=[];if(b.act!==s.act)w.push('판단 다름');if(b.side!==s.side)w.push('방향 다름');if(b.why!==s.why)w.push('이유 다름');return w}
function diffSig(b,s){const w=[];if(b.side!==s.side)w.push('방향 다름');if(b.ok!==s.ok)w.push('진입 가능 다름');if(b.blk!==s.blk)w.push('막은 이유 다름');return w}

function side(kind,bs,ss,mk,key,dif,from,out,n){
 const B=new Map(),S=new Map();
 for(const r of bs){const x=mk(r);if(x&&(from==null||x.bar>=from)&&!B.has(key(x)))B.set(key(x),x)}
 for(const r of ss){const x=mk(r);if(x&&(from==null||x.bar>=from)&&!S.has(key(x)))S.set(key(x),x)}
 for(const [k,b] of B){const s=S.get(k);
  if(!s){n.onlyB++;out.push({kind,bar:b.bar,tf:b.tf,pre:b.pre,st:'onlyB',b,s:null,why:'화면에만 있음'});continue}
  const w=dif(b,s);if(w.length){n.diff++;out.push({kind,bar:b.bar,tf:b.tf,pre:b.pre,st:'diff',b,s,why:w.join(' · ')})}
  else{n.same++;out.push({kind,bar:b.bar,tf:b.tf,pre:b.pre,st:'same',b,s,why:''})}}
 for(const [k,s] of S)if(!B.has(k)){n.onlyS++;out.push({kind,bar:s.bar,tf:s.tf,pre:s.pre,st:'onlyS',b:null,s,why:'서버에만 있음'})}}

/* o = {bDec, sDec, bSig, sSig, Sig}  — 배열은 없거나 망가져도 터지지 않는다.
   돌려줌 {from, n:{same,diff,onlyB,onlyS}, dec:{…}, sig:{…}, rate(0~1 또는 null), rows(새 봉이 앞)} */
function compare(o){o=isObj(o)?o:{};const A=v=>Array.isArray(v)?v:[],Sig=o.Sig||null;
 const sD=A(o.sDec),sS=A(o.sSig);
 /* 서버가 기록을 시작한 봉: 서버 두 기록 중 가장 이른 봉 */
 let from=null;for(const r of sD.concat(sS)){const b=num(isObj(r)?(r.bar_t!=null?r.bar_t:r.bar):null);if(b!=null&&(from==null||b<from))from=b}
 if(num(o.from)!=null)from=num(o.from);
 const z=()=>({same:0,diff:0,onlyB:0,onlyS:0}),nd=z(),ns=z(),rows=[];
 side('dec',A(o.bDec),sD,r=>decOf(r,Sig),kDec,diffDec,from,rows,nd);
 side('sig',A(o.bSig),sS,r=>sigOf(r,Sig),kSig,diffSig,from,rows,ns);
 const n={same:nd.same+ns.same,diff:nd.diff+ns.diff,onlyB:nd.onlyB+ns.onlyB,onlyS:nd.onlyS+ns.onlyS};
 rows.sort((a,b)=>b.bar-a.bar||(a.kind<b.kind?-1:1));
 return{from,n,dec:nd,sig:ns,rate:(n.same+n.diff)?n.same/(n.same+n.diff):null,rows}}

return{compare,decOf,sigOf};
})();
if(typeof module!=='undefined')module.exports=LuxCmp;
