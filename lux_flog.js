/* lux_flog.js — 선물 자동매매 **판단 기록** (주군 지시 2026-12-20).

   Lux.futSig()가 내놓은 결과를 **진입이든 건너뜀이든** 한 줄로 남긴다.
   한 줄 = 시각 · 프리셋 · 신호 봉 · act · why (+ 방향·꺾임 폭·몇 봉 전·확정 뒤 몇 초·꼬리말).

   지키는 것
   - **futSig 를 고치지 않는다.** 바깥에서 결과를 받아 적기만 한다 — 돈 계산도 판단도 건드리지 않는다.
   - 저장 키는 **lux_fsig 하나**. 남의 키는 읽지도 지우지도 않는다. clear()는 쓰지 않는다.
   - **같은 신호를 되풀이해 확인한 것은 쌓지 않는다.** 한 신호(프리셋·봉·길) 당 **첫 판단 한 줄**뿐이다.
     futSig 가 '이미 처리한 신호예요'로 돌아온 것은 아예 적지 않는다.
   - **신호 봉이 없는 판정(진입 신호가 없어요)은 적지 않는다.** 되풀이를 가려낼 자리가 없기 때문이다.
   - 최근 200건만 남긴다(새것이 앞).
   - 키 없음 · v 다름 · 망가진 글자 · 모양이 아닌 줄 → 빈 상태로 시작하고 **터지지 않는다**.
   - "지금"을 스스로 보지 않는다. 시각(at)은 부르는 쪽이 넘긴다.

   쓰는 법 (화면)
     const res = Lux.futSig(S,arr,cfg,tk,st,now);
     LuxFLog.put(res,{at:now,pre:fa.p,tf:cfg.tf,arr:arr,note:''});   // 저장까지 한 번에
     LuxFLog.latestSig()  → "마지막 신호" 칸에 보일 **그 신호의 첫 판단** 한 줄          */
var LuxFLog=(function(){
'use strict';
const KEY='lux_fsig', V=1, CAP=200;

const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const str=(v,n)=>String(v==null?'':v).trim().slice(0,n==null?160:n);
const num=v=>(typeof v==='number'&&isFinite(v))?v:null;
const int=v=>Number.isInteger(v)?v:null;
const ACTS=['enter','skip','hold','exitOnly','none'];
/* futSig 가 "같은 신호를 또 봤다"고 돌아온 것 — 쌓지 않는다 */
const DUPWHY=/^이미 처리한/;

function store(){try{return typeof localStorage!=='undefined'?localStorage:null}catch(e){return null}}
function empty(){return{v:V,rows:[],bad:null}}

/* 한 줄을 안전하게 추린다. 모양이 아니면 null (쓰레기 줄은 버리고 나머지는 산다) */
function fixRow(r){
  if(!isObj(r))return null;
  const bar=num(r.bar);if(bar==null)return null;
  const pre=str(r.pre,40);if(!pre)return null;
  const act=ACTS.indexOf(r.act)>=0?r.act:'none';
  return{v:V,at:num(r.at),pre:pre,tf:r.tf==null?null:str(r.tf,8),bar:bar,
    src:r.src==='ib'?'ib':r.src==='bar'?'bar':null,
    side:r.side===1?1:r.side===-1?-1:0,act:act,why:str(r.why),
    mg:num(r.mg),age:num(r.age),el:num(r.el),blk:r.blk==null?null:str(r.blk,80),
    pos:int(r.pos),note:r.note==null||r.note===''?null:str(r.note,60)};
}
/* 같은 신호인가를 가리는 열쇠 — 프리셋 · 봉 · 봉 길(확정 봉 / 봉 진행 중) */
const keyOf=r=>r?[r.pre,r.tf==null?'':r.tf,r.bar,r.src||'bar'].join('|'):'';

/* ---------- 불러오기 · 저장 ---------- */
function load(){
  const S=store();if(!S)return empty();
  let raw=null;
  try{raw=S.getItem(KEY)}catch(e){return empty()}
  if(raw==null)return empty();
  let o=null;
  try{o=JSON.parse(raw)}catch(e){const st=empty();st.bad='parse';return st}
  if(!isObj(o)){const st=empty();st.bad='shape';return st}
  if(o.v!==V){const st=empty();st.bad='v';return st}
  const st=empty();
  st.rows=(Array.isArray(o.rows)?o.rows:[]).map(fixRow).filter(Boolean).slice(0,CAP);
  return st;
}
function save(st){
  const S=store();if(!S)return false;
  try{S.setItem(KEY,JSON.stringify({v:V,rows:(st&&st.rows||[]).slice(0,CAP)}));return true}catch(e){return false}
}
function clear(){const S=store();if(!S)return false;try{S.removeItem(KEY);return true}catch(e){return false}}

/* ---------- futSig 결과 → 한 줄 ---------- */
/* res = Lux.futSig()가 돌려준 것. meta = {at, pre, tf, arr | bar/barNow, note}
   arr 를 넘기면 신호 봉 시각을 res.i 로 집어낸다(확정 봉 길). 봉 진행 중 진입(src 'ib')은 마지막 봉이 신호 봉이다.
   적을 것이 아니면 null 을 돌려준다. */
function rowOf(res,meta){
  if(!isObj(res))return null;
  meta=meta||{};
  const why=str(res.why);
  if(DUPWHY.test(why))return null;                       /* 되풀이 확인은 쌓지 않는다 */
  const arr=Array.isArray(meta.arr)?meta.arr:null;
  const barFix=(arr&&Number.isInteger(res.i)&&isObj(arr[res.i]))?num(arr[res.i].time):num(meta.bar);
  const barNow=(arr&&arr.length&&isObj(arr[arr.length-1]))?num(arr[arr.length-1].time):num(meta.barNow);
  const src=res.src==='ib'?'ib':res.src==='bar'?'bar':null;
  const bar=src==='ib'?(barNow==null?barFix:barNow):barFix;
  if(bar==null)return null;                              /* 신호 봉이 없으면(신호 자체가 없음) 적지 않는다 */
  return fixRow({at:meta.at,pre:meta.pre,tf:meta.tf,bar:bar,src:src,side:res.side,
    act:res.act,why:why,mg:res.mg,age:res.age,el:res.el,blk:res.blk,
    pos:Number.isInteger(res.pos)?res.pos:(isObj(res.pos)?int(res.pos.id):null),
    note:meta.note});
}

/* ---------- 쌓기 — 한 신호에 첫 판단 한 줄 ---------- */
/* add(st,row) → {ok, status, state, row}   status: '새 줄' | '이미 있음' | '남기지 않음' */
function add(st,row){
  const base=isObj(st)?st:empty();
  const state={v:V,rows:(base.rows||[]).slice(),bad:base.bad||null};
  const r=fixRow(row);
  if(!r)return{ok:false,status:'남기지 않음',state:base,row:null};
  const k=keyOf(r),old=state.rows.find(x=>keyOf(x)===k)||null;
  if(old)return{ok:true,status:'이미 있음',state:base,row:old};
  state.rows.unshift(r);
  if(state.rows.length>CAP)state.rows=state.rows.slice(0,CAP);
  return{ok:true,status:'새 줄',state:state,row:r};
}
/* 불러오기 → 줄 만들기 → 쌓기 → 저장까지 한 번에. 적지 않았으면 status '남기지 않음' */
function put(res,meta){
  const row=rowOf(res,meta);
  if(!row)return{ok:false,status:'남기지 않음',row:null,state:load()};
  const st=load(),out=add(st,row);
  if(out.status==='새 줄')out.saved=save(out.state);
  return out;
}

/* ---------- 화면이 꺼내 쓰는 길 ---------- */
/* st 를 안 넘기면 저장소에서 바로 읽는다 */
const useSt=st=>isObj(st)&&Array.isArray(st.rows)?st:load();
function rows(n,st){const s=useSt(st);return s.rows.slice(0,n==null?CAP:n)}
/* 그 신호 봉의 **첫 판단** 한 줄 (줄은 새것이 앞이라 뒤에서 찾는다) */
function first(bar,pre,st){
  const s=useSt(st),b=num(bar);if(b==null)return null;
  for(let i=s.rows.length-1;i>=0;i--){const r=s.rows[i];
    if(r.bar===b&&(pre==null||r.pre===pre))return r}
  return null;
}
/* 가장 마지막에 적힌 줄 */
function latest(st){const s=useSt(st);return s.rows.length?s.rows[0]:null}
/* "마지막 신호" 칸 — 가장 최근 신호 봉의 **첫 판단** (되풀이·뒤이은 판단이 아니라 처음 본 그 판단) */
function latestSig(pre,st){
  const s=useSt(st);
  let top=null;
  for(const r of s.rows){if(pre!=null&&r.pre!==pre)continue;if(!top||r.bar>top.bar)top=r}
  return top?first(top.bar,top.pre,s):null;
}
/* 몇 줄인가 */
const count=st=>useSt(st).rows.length;

return{KEY,V,CAP,empty,load,save,clear,fixRow,keyOf,rowOf,add,put,rows,first,latest,latestSig,count};
})();
if(typeof module!=='undefined')module.exports=LuxFLog;
