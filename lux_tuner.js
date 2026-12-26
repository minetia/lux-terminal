/* lux_tuner.js — 학습기 저장·이력 (4단계). docs/plan-tuner.md 6.2 · 대표 결정 2026-12-19.

   **추천은 기록만 한다.** lux에도 btc-pon에도 실제 설정을 아무것도 적용하지 않는다.
   자동 적용 스위치(cfg.tunerAuto)도 [이 추천 쓰기] 단추도 없다 — 대표 결정이다.

   지키는 것
   - 저장 키는 **lux_tuner 하나**. 남의 키는 읽지도 지우지도 않는다. clear()는 쓰지 않는다.
   - 옛 자료를 불러와도 **터지지 않는다**: 키 없음 · v 다름 · 칸 모자람 · 망가진 글자 → 빈 상태로 시작.
   - 하루 한 줄(day = KST 날짜) + 지문(fp = 마감 시각 + 지금 설정).
     같은 날 두 번 돌려도 한 줄, 같은 입력이면 **글자까지 같은 줄**.
   - 계산은 tools/tuner.js **한 벌**만 쓴다(전역 LuxTunerCalc). 여기서 다시 셈하지 않는다.
   - "지금"을 스스로 보지 않는다. 때(at)와 마감(cutoff)은 부르는 쪽이 넘긴다.

   브라우저에서 읽는 차례 (admin.html 에서만)
     lux_engine.js → lux_sig.js → lux_tuner.js → <script>LuxTuner.boot()</script>
     → <script type="module" src="tools/replay.js">   (type="module" 이라야 한다 —
     → <script type="module" src="tools/ab_trail.js">   세 파일이 모두 top-level const 를 쓰므로
     → <script type="module" src="tools/tuner.js">      보통 <script>로 읽으면 이름이 부딪힌다)
   boot()을 부르기 전에는 아무것도 전역에 넣지 않는다(딴 화면에 영향 없게).                      */
var LuxTuner=(function(){
'use strict';
const KEY='lux_tuner', V=1, CAP=50;

/* ---------- 0. 브라우저에서 tools/*.js 를 그대로 읽히게 하는 자리 ---------- */
/* node 의 require/module/path/__dirname 흉내만 낸다. 계산 코드는 베끼지 않는다.
   어느 파일인지는 내놓은 칸 이름으로 알아본다(차례·DOM 에 기대지 않게). */
const SIG=[['replay.js',['GAPS','klines','barPath']],
           ['ab_trail.js',['grid','compare','segments']],
           ['tuner.js',['KNOBS','plan','gateSeg']],
           ['lux_engine.js',['futOpen','seed']],
           ['lux_sig.js',['decide','build']]];
function boot(){
  if(typeof require!=='undefined')return false;                 /* node — 흉내낼 것이 없다 */
  const G=typeof globalThis!=='undefined'?globalThis:null;
  if(!G||G.__luxCjs)return !!(G&&G.__luxCjs);
  const reg={};
  const base=p=>String(p).split('/').pop();
  const nameOf=v=>{for(let i=0;i<SIG.length;i++){const ks=SIG[i][1];
    let ok=true;for(let j=0;j<ks.length;j++)if(typeof v[ks[j]]==='undefined')ok=false;
    if(ok)return SIG[i][0]}return null};
  const path={sep:'/',basename:base,
    join:function(){return Array.prototype.slice.call(arguments).join('/')}};
  /* lux_engine.js·lux_sig.js 는 const 로 선언해 globalThis 에 안 붙는다(전역 어휘 자리).
     여기서는 이름으로 바로 집는다 — 이 파일도 같은 전역 자리에 있어 보인다. */
  const engine=()=>(typeof Lux!=='undefined'&&Lux)||G.Lux||null;
  const sig=()=>(typeof LuxSig!=='undefined'&&LuxSig)||G.LuxSig||null;
  const req=function(p){
    if(p==='path')return path;
    const b=base(p);
    if(reg[b])return reg[b];
    if(b==='lux_engine.js'&&engine())return engine();
    if(b==='lux_sig.js'&&sig())return sig();
    throw new Error('lux_tuner: '+b+' 를 먼저 읽어야 합니다');
  };
  const cjs={reg:reg,path:path,require:req,last:null};
  const mod={get exports(){return cjs.last||{}},
             set exports(v){cjs.last=v;const n=(v&&typeof v==='object')?nameOf(v):null;if(n)reg[n]=v}};
  G.__luxCjs=cjs;G.require=req;G.module=mod;G.__dirname='';G.__filename='';
  return true;
}
/* 계산 묶음 — 없으면 null (화면이 "아직 준비 중"을 보일 수 있게) */
let CALC=null;
function calc(){
  if(CALC)return CALC;
  if(typeof LuxTunerCalc!=='undefined'&&LuxTunerCalc)return(CALC=LuxTunerCalc);
  const G=typeof globalThis!=='undefined'?globalThis:null;
  if(G&&G.LuxTunerCalc)return(CALC=G.LuxTunerCalc);
  try{if(typeof require!=='undefined'&&typeof __dirname!=='undefined')
    return(CALC=require(require('path').join(__dirname,'tools','tuner.js')))}catch(e){}
  return null;
}
/* 계산 묶음이 다 읽힐 때까지 기다린다(브라우저의 type="module" 은 늦게 돈다) */
function ready(ms){
  const lim=ms==null?8000:ms;
  return new Promise(function(ok,no){
    let t=0;
    (function tick(){
      const C=calc();if(C)return ok(C);
      t+=40;if(t>lim)return no(new Error('tools/tuner.js 를 읽지 못했습니다'));
      setTimeout(tick,40);
    })();
  });
}
const r2=v=>Math.round((+v||0)*100)/100;
const C_=()=>{const C=calc();if(!C)throw new Error('tools/tuner.js 가 아직 안 읽혔습니다');return C};

/* ---------- 1. 날짜·마감·지문 (계산은 tools/tuner.js 것을 그대로) ---------- */
const kstDay=ms=>C_().kstDay(ms);
const cutoffOf=day=>C_().cutoffOf(day);
const canon=v=>C_().canon(v);
/* 그날 쓴 프리셋 — 화면(admin.html)이 L001 의 lux_fauto 에서 읽어 meta.pre 로 넘긴다.
   {name:'t1h', mg:증거금, lev:배율, dflt:기본값(srv)으로 놓았는가}.
   여기서는 셈하지 않는다 — 받은 것을 줄에 적고 지문에 넣는 일만 한다.
   dflt 는 "기본값 사용" 표시일 뿐이라 지문에 넣지 않는다(같은 srv 면 같은 입력이다). */
function fixPre(p){
  if(!isObj(p))return null;
  if(typeof p.name!=='string'||!p.name)return null;
  const num=v=>typeof v==='number'&&isFinite(v)?v:null;
  return{name:p.name,mg:num(p.mg),lev:num(p.lev),dflt:p.dflt===true};
}
/* lux_sig.js — 옛 프리셋 이름을 새 이름으로 바꿔 읽으려고 찾는다(브라우저는 전역, node는 require) */
let SIGM=null;
function sigMod(){
  if(SIGM)return SIGM;
  if(typeof LuxSig!=='undefined'&&LuxSig)return(SIGM=LuxSig);
  const G=typeof globalThis!=='undefined'?globalThis:null;
  if(G&&G.LuxSig)return(SIGM=G.LuxSig);
  try{if(typeof require==='function'&&typeof __dirname!=='undefined')
    return(SIGM=require(require('path').join(__dirname,'lux_sig.js')))}catch(e){}
  return null;
}
/* 옛 이름(ma15m·t1h10·t1h20·ma1h)은 같은 조건의 남는 이름으로 읽는다 — 그래야 옛 줄과 새 줄의 **지문이 같다** */
function preCanon(n){try{const M=sigMod();return(M&&M.preName)?M.preName(n):n}catch(e){return n}}
/* raw=true 면 바꿔 읽지 않는다(옛 글자로 셈한 지문도 알아보려고 쓴다) */
function preKey(p,raw){const q=fixPre(p);if(!q)return null;
  return C_().canon({name:raw?q.name:preCanon(q.name),mg:q.mg,lev:q.lev})}
/* 지문 = 마감 시각 + 지금 설정 (+ 창 길이·증거금) + 그날 쓴 프리셋.
   셈은 tools/tuner.js 것 그대로 쓰고(fpBody·hash), 프리셋만 뒤에 얹는다.
   프리셋이 없으면 글자가 그대로라 **옛 줄의 지문은 하나도 바뀌지 않는다.** */
function fpOf(o,raw){
  const C=C_(),body=C.fpBody(o),k=preKey(o&&o.pre,raw);
  return k?C.hash(body+'|pre:'+k):C.hash(body);
}
/* 줄의 지문을 다시 셈한다(못 셈하면 null) — 옛 줄은 적힌 지문이 옛 글자로 셈한 것이라 다시 셈해 견준다 */
function refp(row,raw){try{return fpOf(fpIn(row),raw)}catch(e){return null}}
/* 두 줄이 같은 입력인가 — 적힌 지문이 같거나, 다시 셈한 지문이 같으면 같다 */
function fpSame(a,b){
  if(!isObj(a)||!isObj(b))return false;
  if(a.fp&&b.fp&&a.fp===b.fp)return true;
  const y=b.fp||refp(b);if(!y)return false;
  const x=refp(a);
  return !!(x&&x===y);
}
function fpIn(row){return{cutoff:row.cutoff,cfg:row.cur,N:row.N,M:row.M,margin:row.margin,base:row.base,
  keys:row.keys,pre:row.pre||null}}

/* ---------- 2. 저장 ---------- */
function store(){try{return typeof localStorage!=='undefined'?localStorage:null}catch(e){return null}}
function empty(){return{v:V,day:null,at:null,cutoff:null,fp:null,cur:null,reco:null,diff:{},stat:null,hist:[],bad:null}}
const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
/* 이력 한 줄을 안전하게 추린다. 모양이 아니면 null (쓰레기 줄은 버리고 나머지는 산다) */
function fixRow(r){
  if(!isObj(r)||typeof r.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.day))return null;
  const o={v:V,day:r.day,at:typeof r.at==='number'?r.at:null,
    cutoff:typeof r.cutoff==='number'?r.cutoff:null,fp:typeof r.fp==='string'?r.fp:null,
    src:r.src==='A'||r.src==='B'||r.src==='skip'?r.src:'skip',
    cur:isObj(r.cur)?r.cur:null,reco:isObj(r.reco)?r.reco:null,diff:isObj(r.diff)?r.diff:{},
    stat:isObj(r.stat)?r.stat:null,n:isObj(r.n)?r.n:{},
    gates:Array.isArray(r.gates)?r.gates.filter(isObj):[],counts:isObj(r.counts)?r.counts:{},
    top:isObj(r.top)?r.top:null,keys:Array.isArray(r.keys)?r.keys:[],
    win:isObj(r.win)?r.win:null,N:typeof r.N==='number'?r.N:null,M:typeof r.M==='number'?r.M:null,
    margin:typeof r.margin==='number'?r.margin:null,base:typeof r.base==='number'?r.base:null,
    pre:fixPre(r.pre),
    reason:typeof r.reason==='string'?r.reason:''};
  return o;
}
/* 옛 자료를 불러와도 안 깨진다. 무슨 일이 있어도 쓸 수 있는 상태를 돌려준다 */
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
  st.day=typeof o.day==='string'?o.day:null;
  st.at=typeof o.at==='number'?o.at:null;
  st.cutoff=typeof o.cutoff==='number'?o.cutoff:null;
  st.fp=typeof o.fp==='string'?o.fp:null;
  st.cur=isObj(o.cur)?o.cur:null;st.reco=isObj(o.reco)?o.reco:null;
  st.diff=isObj(o.diff)?o.diff:{};st.stat=isObj(o.stat)?o.stat:null;
  st.hist=(Array.isArray(o.hist)?o.hist:[]).map(fixRow).filter(Boolean).slice(0,CAP);
  return st;
}
function save(st){
  const S=store();if(!S)return false;
  const o={v:V,day:st.day||null,at:st.at==null?null:st.at,cutoff:st.cutoff==null?null:st.cutoff,
    fp:st.fp||null,cur:st.cur||null,reco:st.reco||null,diff:st.diff||{},stat:st.stat||null,
    hist:(st.hist||[]).slice(0,CAP)};
  try{S.setItem(KEY,JSON.stringify(o));return true}catch(e){return false}
}
function clear(){const S=store();if(!S)return false;try{S.removeItem(KEY);return true}catch(e){return false}}

/* ---------- 3. 이력 한 줄 ---------- */
/* 대표 지시 2번: 날짜(KST) · 추천값 · 지금 값 · 버린 값과 걸린 관문 · 표본 수 */
/* res = tools/tuner.js 의 결과, meta = {at, src, reason, N, M, margin, base, keys, pre} */
function rowOf(res,meta){
  const C=C_();meta=meta||{};
  const cutoff=res.cutoff==null?(meta.cutoff==null?null:+meta.cutoff):+res.cutoff;
  if(cutoff==null)throw new Error('마감 시각(cutoff)이 없습니다');
  const day=C.kstDay(cutoff*1000);
  const pass=(res.rows||[]).filter(r=>r.gate===null&&r.key&&r.scoreSeg!=null)
    .sort((a,b)=>(b.scoreSeg-a.scoreSeg)||0);
  const row={v:V,day:day,at:meta.at==null?null:+meta.at,cutoff:cutoff,fp:null,
    src:meta.src||'A',
    cur:res.cur||null,
    reco:res.reco?{cfg:res.reco.cfg,diff:res.reco.diff,perKey:res.reco.perKey,score:res.reco.score}:null,
    diff:res.reco?res.reco.diff:{},
    stat:{score:res.curScore?res.curScore.score:null,
      cur:{n:res.curStat.n,sum:res.curStat.sum,ret:res.curStat.ret,mddPct:res.curStat.mddPct,wr:res.curStat.wr},
      reco:res.reco?{n:res.reco.stat.n,sum:res.reco.stat.sum,ret:res.reco.stat.ret,
        mddPct:res.reco.stat.mddPct,wr:res.reco.stat.wr,score:res.reco.score,
        dn:res.reco.dn,topShare:res.reco.topShare}:null,
      oos:res.reco?{n:res.reco.oos.n,sum:res.reco.oos.sum}:null},
    n:{bars:res.bars==null?null:res.bars,cur:res.curStat.n,
      reco:res.reco?res.reco.stat.n:null,oos:res.reco?res.reco.oos.n:null,
      cand:(res.rows||[]).length},
    /* 버린 값과 걸린 관문 — tuner.js 가 실제로 내놓은 그대로 */
    gates:(res.rows||[]).filter(r=>r.gate!==null).map(r=>({key:r.key,from:r.from,to:r.to,
      gate:r.gate,why:r.why,score:r.score==null?null:r.score,n:r.n==null?null:r.n,
      sum:r.sum==null?null:r.sum,dn:r.dn==null?null:r.dn,topShare:r.topShare==null?null:r.topShare})),
    counts:res.counts||{},
    top:pass.length?{key:pass[0].key,from:pass[0].from,to:pass[0].to,score:pass[0].scoreSeg}:null,
    keys:res.keys||[],win:res.win||null,
    pre:fixPre(meta.pre),
    N:meta.N==null?14:meta.N,M:meta.M==null?5:meta.M,
    margin:meta.margin==null?100:meta.margin,base:meta.base==null?10000:meta.base,
    reason:meta.reason||(meta.src==='B'?'붙여넣기 (기록만 · 설정은 안 바꿈)':'브라우저 계산 (기록만 · 설정은 안 바꿈)')};
  row.fp=fpOf(fpIn(row));
  return row;
}
/* "안 돌림" 줄 — 나중에 그 날짜 마감으로 채울 수 있다 */
function skipRow(day,why,at){
  const C=C_();const cutoff=C.cutoffOf(day);
  if(cutoff==null)throw new Error('날짜가 YYYY-MM-DD 가 아닙니다: '+day);
  return{v:V,day:day,at:at==null?null:+at,cutoff:cutoff,fp:null,src:'skip',
    cur:null,reco:null,diff:{},stat:null,n:{},gates:[],counts:{},top:null,keys:[],win:null,
    pre:null,N:null,M:null,margin:null,base:null,reason:why||'안 돌림'};
}
const rowAt=(st,day)=>(st.hist||[]).find(r=>r.day===day)||null;
const isSkip=r=>!!r&&r.src==='skip';
/* 두 줄의 지문이 왜 다른지 — 덮지 않고 무엇이 다른지 돌려준다 */
function whatDiffers(a,b){
  const out=[];
  if(a.cutoff!==b.cutoff)out.push({what:'마감',from:a.cutoff,to:b.cutoff});
  for(const k of ['N','M','margin','base'])if(a[k]!==b[k])out.push({what:k,from:a[k],to:b[k]});
  /* 그날 쓴 프리셋 — 사람 말로 */
  const pa=a.pre||{},pb=b.pre||{};
  for(const kw of [['name','프리셋'],['mg','증거금'],['lev','배율']]){
    let x=pa[kw[0]]==null?null:pa[kw[0]],y=pb[kw[0]]==null?null:pb[kw[0]];
    /* 프리셋 이름은 옛 이름을 새 이름으로 바꿔 견준다 — t1h20 과 t1h 는 같은 조건이라 다르다고 하지 않는다 */
    if(kw[0]==='name'){if(x!=null)x=preCanon(x);if(y!=null)y=preCanon(y)}
    if(x!==y)out.push({what:kw[1],from:x,to:y});
  }
  const ca=a.cur||{},cb=b.cur||{};
  const keys=Object.keys(ca).concat(Object.keys(cb)).filter((v,i,s)=>s.indexOf(v)===i).sort();
  for(const k of keys)if(ca[k]!==cb[k])out.push({what:'설정 '+k,from:ca[k],to:cb[k]});
  /* 적힌 지문이 달라도 다시 셈해 같으면(옛 프리셋 이름으로 적힌 줄) 다른 데가 없는 것이다 */
  if(!out.length&&a.fp!==b.fp&&!fpSame(a,b))out.push({what:'지문',from:a.fp,to:b.fp});
  return out;
}

/* ---------- 4. 쌓기 — 하루 한 줄 자물쇠 ---------- */
/* put(st,row,{force}) → {ok, status, why, state, diff}
     status: '새 줄' | '채움' | '이미 있음' | '지문 다름'(ok=false) */
function put(st,row,opt){
  opt=opt||{};
  const state={v:V,day:st.day,at:st.at,cutoff:st.cutoff,fp:st.fp,cur:st.cur,reco:st.reco,
    diff:st.diff,stat:st.stat,hist:(st.hist||[]).slice(),bad:st.bad||null};
  const old=rowAt(state,row.day);
  let status='새 줄';
  if(old){
    if(isSkip(old)&&!isSkip(row))status='채움';
    else if(fpSame(old,row))status='이미 있음';
    else if(isSkip(row))status='이미 있음';
    else if(!opt.force)
      return{ok:false,status:'지문 다름',state:st,diff:whatDiffers(old,row),
        why:'같은 날('+row.day+') 줄이 이미 있는데 지문이 다릅니다. 덮지 않았습니다.'};
    else status='덮어씀';
  }
  if(status==='이미 있음')return{ok:true,status:status,state:st,row:old,diff:[],
    why:'같은 날 같은 입력이라 그대로 둡니다 (한 줄)'};
  state.hist=state.hist.filter(r=>r.day!==row.day);
  state.hist.unshift(row);
  state.hist.sort((a,b)=>a.day<b.day?1:a.day>b.day?-1:0);
  state.hist=state.hist.slice(0,CAP);
  const top=state.hist[0];
  state.day=top.day;state.at=top.at;state.cutoff=top.cutoff;state.fp=top.fp;
  state.cur=top.cur;state.reco=top.reco;state.diff=top.diff||{};state.stat=top.stat;
  return{ok:true,status:status,state:state,row:row,diff:[],why:null};
}
/* "안 돌림" 줄을 그 날짜 마감으로 채우기 — A(브라우저)든 B(붙여넣기)든 같은 길 */
function fill(st,row){
  const old=rowAt(st,row.day);
  if(!old)return put(st,row);
  if(!isSkip(old))return put(st,row);
  return put(st,row,{force:true});
}

/* ---------- 5. B — 붙여넣기 ---------- */
/* exportJson(row) → 붙여넣는 글자 (칸 차례 고정이라 node·브라우저가 같은 글자를 낸다) */
function exportJson(row){return C_().canon({kind:'lux_tuner_row',v:V,row:row})}
/* accept(st, text, {day}) → {ok, why, status, state, row, diff}
   버전·날짜·지문이 맞을 때만 받는다. 같은 날 값이 있고 지문이 다르면 덮지 않고 무엇이 다른지 돌려준다. */
function accept(st,text,opt){
  opt=opt||{};
  let o=null;
  try{o=typeof text==='string'?JSON.parse(text):text}catch(e){return{ok:false,why:'JSON 이 아닙니다',state:st}}
  if(!isObj(o))return{ok:false,why:'JSON 이 아닙니다',state:st};
  if(o.kind!=='lux_tuner_row')return{ok:false,why:'학습기 줄이 아닙니다 (kind)',state:st};
  if(o.v!==V)return{ok:false,why:'버전이 다릅니다 (여기 v'+V+' · 받은 v'+o.v+')',state:st};
  const row=fixRow(o.row);
  if(!row)return{ok:false,why:'줄 모양이 아닙니다',state:st};
  if(opt.day&&row.day!==opt.day)return{ok:false,why:'날짜가 다릅니다 (여기 '+opt.day+' · 받은 '+row.day+')',state:st};
  const C=C_();
  const cut=C.cutoffOf(row.day);
  if(row.cutoff!==cut)return{ok:false,why:'마감이 그 날짜의 0시(KST)가 아닙니다',state:st};
  const want=fpOf(fpIn(row));
  /* 옛 프리셋 이름으로 적힌 줄은 그 옛 글자로 셈한 지문도 받는다(같은 조건이다) */
  if(row.fp!==want&&row.fp!==fpOf(fpIn(row),true))
    return{ok:false,why:'지문이 안 맞습니다 (적힌 '+row.fp+' · 셈한 '+want+')',state:st};
  row.src=o.row&&o.row.src==='skip'?'skip':'B';
  if(!row.reason)row.reason='붙여넣기 (기록만 · 설정은 안 바꿈)';
  const res=put(st,row,opt);
  res.row=res.row||row;
  return res;
}

/* ---------- 6. 돌리기 — 조각내어 ---------- */
/* plan(o) → tools/tuner.js 의 일감 그대로. o.cutoff 를 꼭 넣는다(마감까지 닫힌 봉만 쓴다) */
function plan(o){return C_().plan(o)}
/* 한 번에 끝까지 (node·시험용) */
function runAll(o){return C_().run(o)}
/* 일감 + meta → 이력 한 줄 → 쌓기까지 한 번에 (브라우저는 step()을 나누어 부른 뒤 이것을 쓴다) */
function putResult(st,res,meta){return put(st,rowOf(res,meta),meta&&meta.force?{force:true}:null)}

/* ---------- 7. 화면이 쓸 숫자 ---------- */
/* 섀도 기간 며칠째인가 — 첫 줄부터 오늘까지 (계획서 4.1) */
function shadow(st,today){
  const h=(st.hist||[]).filter(r=>r.day);
  if(!h.length)return{days:0,from:null,to:today||null,rows:0,ran:0};
  const days=h.map(r=>r.day).sort();
  const from=days[0],to=today||days[days.length-1];
  const d=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000;
  return{days:(isNaN(d)?0:d)+1,from:from,to:to,rows:h.length,ran:h.filter(r=>!isSkip(r)).length};
}
/* trOn = 0.3 이 1등이었던 날 수 (대표 지시 화면 4번) */
function trOnTop(st,val){
  const v=val==null?0.3:val;
  return(st.hist||[]).filter(r=>r.top&&r.top.key==='trOn'&&+r.top.to===v).length;
}
const recent=(st,k)=>(st.hist||[]).slice(0,k==null?10:k);

/* ---------- 8. 맞춰 보기용 한 판 (브라우저 = node 글자까지 같은지) ---------- */
/* 난수도 시계도 쓰지 않는다. 같은 날짜를 넣으면 늘 같은 캔들·같은 설정이다. */
const DEMOCFG={sm:'zone',tl:'K',pr:14,ps:14,pk:3,pd:3,mb:3,os:25,ob:75,rf:false,t50:false,t200:false,msc:0,
  stk:false,stkx:true,xe:false,xm:0,arb:true,spk:true,arbm:'trade',ib:false,ibm:1,late:2,
  trOn:0.4,trBk:0.15,lev:20,tp:0,sl:0,fee:0.055,tf:'15m'};
function demoInput(day){
  const C=C_(),cutoff=C.cutoffOf(day),span=900;
  if(cutoff==null)throw new Error('날짜가 YYYY-MM-DD 가 아닙니다: '+day);
  /* 마감 뒤 봉 20개를 일부러 넣는다 — 마감이 실제로 자르는지 보이게 */
  return{arr:C.synth(800,cutoff-780*span,span),cur:Object.assign({},DEMOCFG),
    cutoff:cutoff,day:0,N:4,M:2,margin:100,gaps:null,warm:180,keys:['mb','trOn']};
}
const DEMOMETA={at:null,src:'A',N:4,M:2,margin:100,base:10000,reason:'맞춰 보기 (기록만)'};
function demoPlan(day){return plan(demoInput(day))}
function demoRow(res){return rowOf(res,DEMOMETA)}
/* 글자 한 장 — node 와 브라우저가 이것을 견준다 */
function demo(day){return exportJson(demoRow(runAll(demoInput(day))))}

return{KEY,V,CAP,boot,calc,ready,r2,
  kstDay,cutoffOf,canon,fpOf,fpIn,
  empty,load,save,clear,fixRow,fixPre,preKey,
  rowOf,skipRow,rowAt,isSkip,whatDiffers,put,fill,putResult,preCanon,refp,fpSame,
  exportJson,accept,
  plan,runAll,
  shadow,trOnTop,recent,
  DEMOCFG,DEMOMETA,demoInput,demoPlan,demoRow,demo};
})();
if(typeof module!=='undefined')module.exports=LuxTuner;
