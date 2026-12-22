/* lux_siglog.js — 신호로그 (주군 지시 2026-12-22).

   매 봉 마감마다 프리셋 10개 모두의 신호를 쌓는다. 자동매매 켜짐과 무관.
   같은 (bar_t, tf, preset)은 한 줄 (첫 판단 유지).
   사후 수익(1·4·12봉 뒤)은 봉이 쌓이면 채운다. 아직 없으면 null(대기), 봉 없으면 false.

   서버 lux.sig_log 스키마와 같은 칸:
     bar_t, tf, preset, side, px, mg, blk, ok, r1, r4, r12 (서버 r15/r60/r240 아님: TF 기준 1·4·12봉)
   나중에 서버 통합 시 변환.                                   */
var LuxSigLog=(function(){
'use strict';
const KEY='lux_siglog',V=2,CAP=1000;

const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const num=v=>(typeof v==='number'&&isFinite(v))?v:null;
const str=(v,n)=>String(v==null?'':v).trim().slice(0,n||160);

function store(){try{return typeof localStorage!=='undefined'?localStorage:null}catch(e){return null}}
function empty(){return{v:V,rows:[],bad:null}}

function fixRow(r){
  if(!isObj(r))return null;
  const bar_t=num(r.bar_t);if(bar_t==null)return null;
  const tf=r.tf==null?null:str(r.tf,8);if(!tf)return null;
  const preset=str(r.preset,40);if(!preset)return null;
  const side=r.side===1?1:r.side===-1?-1:0;if(!side)return null;
  const pnlV=v=>v===undefined?null:v===false?false:(typeof v==='number'&&isFinite(v)?v:null);
  return{v:V,bar_t,tf,preset,side,px:num(r.px),mg:num(r.mg),
    blk:r.blk==null?null:str(r.blk,80),ok:!!r.ok,
    r1:pnlV(r.r1),r4:pnlV(r.r4),r12:pnlV(r.r12),at:num(r.at)};
}

const keyOf=r=>r?`${r.bar_t}|${r.tf}|${r.preset}`:'';

function load(){
  const S=store();if(!S)return empty();
  let raw=null;
  try{raw=S.getItem(KEY)}catch(e){return empty()}
  if(raw==null)return empty();
  let o=null;
  try{o=JSON.parse(raw)}catch(e){const s=empty();s.bad='parse';return s}
  if(!isObj(o)){const s=empty();s.bad='shape';return s}
  if(o.v!==V&&o.v!==1){const s=empty();s.bad='v';return s}
  const s=empty();
  s.rows=(Array.isArray(o.rows)?o.rows:[]).map(fixRow).filter(Boolean).slice(0,CAP);
  /* v1은 진행 중 봉으로 사후 수익을 채웠다 → 줄은 두고 사후 수익만 다시 계산 */
  if(o.v===1)for(const r of s.rows){r.r1=null;r.r4=null;r.r12=null}
  return s;
}

function save(st){
  const S=store();if(!S)return false;
  try{S.setItem(KEY,JSON.stringify({v:V,rows:(st&&st.rows||[]).slice(0,CAP)}));return true}catch(e){return false}}

/* 중복 없이 추가 — 같은 열쇠면 첫 판단 유지 */
function put(row){
  const r=fixRow(row);
  if(!r)return{ok:false,status:'남기지 않음'};
  const st=load(),k=keyOf(r);
  const old=st.rows.find(x=>keyOf(x)===k);
  if(old)return{ok:true,status:'이미 있음',row:old};
  st.rows.unshift(r);
  if(st.rows.length>CAP)st.rows=st.rows.slice(0,CAP);
  save(st);
  return{ok:true,status:'새 줄',row:r};
}

/* 사후 수익 채우기 — getBars(tf) => arr | null 동기 함수
   null인(대기) 필드만 채운다. false(불가)는 그대로 둔다. */
function fillPnl(getBars){
  if(typeof getBars!=='function')return;
  const st=load();let updated=false;
  for(const r of st.rows){
    if(r.r1!==null&&r.r4!==null&&r.r12!==null)continue;
    const arr=getBars(r.tf);
    if(!Array.isArray(arr)||arr.length<2){continue} /* 자료 없음 → 대기 유지 */
    const i=arr.findIndex(c=>c.time===r.bar_t);
    if(i<0){/* 봉이 차트 범위 밖 → 불가 */
      if(r.r1===null)r.r1=false;if(r.r4===null)r.r4=false;if(r.r12===null)r.r12=false;
      updated=true;continue;
    }
    const c0=arr[i].close;
    /* 맨 끝 봉은 진행 중이다. 마감된 봉(arr.length-2까지)으로만 계산한다 */
    const pnl=n=>{if(i+n>=arr.length-1)return null;return(arr[i+n].close-c0)/c0*100*r.side};
    let ch=false;
    if(r.r1===null){const v=pnl(1);if(v!==null){r.r1=v;ch=true}}
    if(r.r4===null){const v=pnl(4);if(v!==null){r.r4=v;ch=true}}
    if(r.r12===null){const v=pnl(12);if(v!==null){r.r12=v;ch=true}}
    if(ch)updated=true;
  }
  if(updated)save(st);
}

/* 필터링된 행 반환 (최신이 앞) */
function rows(n,pre,tf){
  const st=load();let r=st.rows;
  if(pre)r=r.filter(x=>x.preset===pre);
  if(tf)r=r.filter(x=>x.tf===tf);
  return r.slice(0,n==null?CAP:n);
}

const count=()=>load().rows.length;

return{KEY,V,CAP,empty,load,save,put,fillPnl,rows,count};
})();
if(typeof module!=='undefined')module.exports=LuxSigLog;
