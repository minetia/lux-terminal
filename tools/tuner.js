/* 진입·청산 값 자동 조정기 — 학습기 3단계. docs/plan-tuner.md 11번 3단계.
   **추천만 계산해서 돌려준다. 실제 설정(lux·btc-pon)에는 손대지 않는다.**

   지키는 것
   - lux_sig.js·lux_engine.js는 고치지 않는다. tools/replay.js·tools/ab_trail.js를 통해 부르기만 한다.
   - Date.now()·Math.random()을 부르지 않는다. 시각은 캔들에서, 차례는 고정 목록에서 온다.
     → **같은 입력이면 늘 같은 추천**이 나온다.
   - 돈을 옮기지 않는다. 되돌려 보기는 Lux.seed()로 만든 별도 장부에서만 돈다.
   - 저장소 안에 결과 파일을 남기지 않는다(쓰는 자리는 부르는 쪽이 정한다).
   - **브라우저와 node가 같은 한 벌을 쓴다.** node는 require, 브라우저는 <script>로 읽어 전역 LuxTunerCalc.
     브라우저에서는 lux_tuner.js가 먼저 require/module/path/__dirname 자리를 만들어 준다
     (읽는 차례: lux_engine.js → lux_sig.js → lux_tuner.js → tools/replay.js → tools/ab_trail.js → tools/tuner.js).
   - **"지금"을 스스로 보지 않는다.** 마감 시각(cutoff)·날짜는 밖에서 받는다(대표 결정 2026-12-19).

   차례 (계획서 4.3)
   ① 장세 구간 나누기(7일·±5%)  ② 지금 값으로 N일 되돌려 보기 → score_cur
   ③ 그날 고를 값 3개 → 지금 값 둘레 ±1칸만 후보  ④ 후보마다 관문 다섯을 차례로
   ⑤ 통과한 것 가운데 가장 좋은 것을 하나씩 쌓아 최대 3개까지  ⑥ 쌓은 것을 다시 관문에 걸어 추천
   관문 차례: 범위·이동폭 → 표본(거래 수·낙폭) → 바뀐 거래 수·쏠림 → 장세 구간 → 확인 기간(M일) → 나아짐 문턱 */
'use strict';
const path=require('path');
const R=require(path.join(__dirname,'replay.js'));
const AB=require(path.join(__dirname,'ab_trail.js'));
const Sig=R.Sig;
const r2=v=>Math.round(v*100)/100, r4=v=>Math.round(v*10000)/10000;
const DAY=86400;

/* ---------- 1. 고를 값과 범위 (계획서 2.1·2.2) ---------- */
/* dayStep = 하루에 움직일 수 있는 최대 폭. off=0을 가진 값은 "켜기/끄기"를 불리언 묶음으로 센다. */
const KNOBS={
  mb  :{t:'num',min:1,max:8,step:1,day:1},
  os  :{t:'num',min:10,max:40,step:5,day:5},
  ob  :{t:'num',min:60,max:90,step:5,day:5},
  pr  :{t:'num',min:7,max:28,step:1,day:2},
  ps  :{t:'num',min:7,max:28,step:1,day:2},
  pk  :{t:'num',min:1,max:9,step:1,day:1},
  pd  :{t:'num',min:1,max:9,step:1,day:1},
  xm  :{t:'num',min:0,max:30,step:1,day:5},
  late:{t:'num',min:1,max:6,step:1,day:1},
  lev :{t:'num',min:1,max:20,step:1,day:2},
  tp  :{t:'num',min:0.5,max:10,step:0.5,day:0.5,off:0},
  sl  :{t:'num',min:0.5,max:10,step:0.5,day:0.5,off:0},
  trOn:{t:'num',min:0.3,max:1.2,step:0.1,day:0.1,off:0},
  trBk:{t:'num',min:0.15,max:0.6,step:0.05,day:0.05,off:0},
  rf  :{t:'bool'},t50:{t:'bool'},t200:{t:'bool'},stk:{t:'bool'},stkx:{t:'bool'},
  xe  :{t:'bool'},arb:{t:'bool'},spk:{t:'bool'},
  sm  :{t:'enum',weekly:true,groups:[['any','zone','both'],['cross','xany','xturn']]},
  tl  :{t:'enum',weekly:true,groups:[['K','D']]},
  arbm:{t:'enum',order:['skip','exit','trade']}
};
/* 하루에 고를 값의 차례 — 고정 목록이라 늘 같다 */
const PRIORITY=['trOn','trBk','mb','xm','os','ob','stk','t200','pr','ps','pk','pd','late','lev','tp','sl','rf','t50','stkx','xe','arb','spk','arbm'];
/* 추적 기본값 (대표 결정 2026-12-19) */
const TRAIL={trOn:0.4,trBk:0.15};
/* 2.3 함께 지키는 제약 */
function constraints(c){
  if(!(c.os<c.ob-19))return '구간이 겹침 (os < ob−19)';
  if(!(c.pk<=c.pd+3))return 'pk > pd+3';
  if(c.sl>0&&!(c.sl<(1/c.lev-0.005)*100))return '손절이 청산보다 뒤 (sl ≥ (1/lev − 0.5%)×100)';
  if(c.trOn>0&&!(c.trBk>0))return '추적 발동만 켜고 되돌림이 0';
  if(c.trOn>0&&!(c.trBk<=0.6*c.trOn+1e-9))return 'trBk > 0.6 × trOn';
  if(c.trBk>0&&!(c.trOn>0))return '되돌림만 켜고 발동이 0';
  return null;
}
/* 값 하나를 한 칸 움직인다. 못 움직이면 null */
function step(cur,key,dir){
  const k=KNOBS[key];if(!k)return null;const v=cur[key];
  if(k.t==='bool')return !v;
  if(k.t==='enum'){
    if(k.order){const i=k.order.indexOf(v),j=i+dir;return (i<0||j<0||j>=k.order.length)?null:k.order[j]}
    for(const g of k.groups){const i=g.indexOf(v),j=i+dir;if(i>=0)return (j<0||j>=g.length)?null:g[j]}
    return null;
  }
  const off=k.off;
  if(off!==undefined&&v===off)return dir>0?k.min:null;            /* 끔 → 아래끝만(켜기) */
  let nx=r4(v+dir*k.step);
  if(off!==undefined&&dir<0&&nx<k.min-1e-9)return off;            /* 아래끝 아래로 = 끄기 */
  if(nx<k.min-1e-9||nx>k.max+1e-9)return null;
  return nx;
}
/* 하루 이동폭·값 개수·불리언 한 개 — 계획서 2절 */
/* 추적(trOn·trBk)은 두 값이 한 장치라, 함께 켜고 끄는 것은 **한 묶음으로** 센다 */
const FLIPG=k=>(k==='trOn'||k==='trBk')?'추적':k;
function limitWhy(cur,cand){
  const ch=[];
  for(const key of Object.keys(KNOBS))if(cand[key]!==undefined&&cand[key]!==cur[key])ch.push(key);
  if(ch.length>3)return `하루에 바꾸는 값이 ${ch.length}개 (최대 3개)`;
  const flipSet=new Set();
  for(const key of ch){
    const k=KNOBS[key];
    if(k.t==='bool'){flipSet.add(key);continue}
    if(k.t==='enum'){
      if(k.weekly)return `${key}는 하루에 바꾸지 않음(주 1회)`;
      const i=k.order.indexOf(cur[key]),j=k.order.indexOf(cand[key]);
      if(Math.abs(i-j)>1)return `${key}가 한 칸을 넘음`;
      continue;
    }
    const off=k.off,a=cur[key],b=cand[key];
    if(off!==undefined&&(a===off)!==(b===off)){flipSet.add(FLIPG(key));   /* 켜기·끄기는 불리언 묶음 */
      if(b!==off&&b!==k.min)return `${key} 켤 때는 아래끝 ${k.min}로만`;
      continue}
    if(Math.abs(b-a)>k.day+1e-9)return `${key} 이동폭 ${r4(Math.abs(b-a))} > 하루 ${k.day}`;
  }
  if(flipSet.size>1)return `켜기·끄기를 하루에 ${flipSet.size}개 (최대 1개)`;
  return null;
}
/* 추적을 켜고 끄는 것은 trOn·trBk를 **함께** 움직여야 한다(2.3 제약: 한쪽만 0이면 안 된다).
   그래서 켜기/끄기일 때만 두 값을 같이 바꾼다 — limitWhy도 이것을 한 묶음으로 센다. */
function applyPair(cand,key,nv){
  cand[key]=nv;
  if(key!=='trOn'&&key!=='trBk')return cand;
  const other=key==='trOn'?'trBk':'trOn';
  if(nv===0)cand[other]=0;                                  /* 끄기 — 둘 다 0 */
  else if(cand[other]===0)cand[other]=KNOBS[other].min;      /* 켜기 — 둘 다 아래끝 */
  return cand;
}
/* 지금 값 둘레 ±1칸 후보. 값 하나씩만 바꾼다(추적 켜기·끄기만 두 값 한 묶음) */
function neighbors(cur,keys){
  const out=[],seen=new Set();
  for(const key of keys)for(const dir of [-1,1]){
    const nv=step(cur,key,dir);if(nv===null||nv===cur[key])continue;
    const cand=applyPair(Object.assign({},cur),key,nv);
    const sig=Object.keys(KNOBS).map(k=>k+'='+cand[k]).join('|');
    if(seen.has(sig))continue;seen.add(sig);
    out.push({key,dir,from:cur[key],to:nv,cfg:cand});
  }
  return out;
}
/* 그날 고를 값 — 늘 같은 차례. state.touched[key]=마지막으로 건드린 날(일 수) */
function pickKeys(cur,state,day,max){
  state=state||{};const touched=state.touched||{},sens=state.sens||{};
  const able=PRIORITY.filter(k=>{
    const K=KNOBS[k];if(!K)return false;
    if(K.weekly)return false;                                       /* 범주형은 주 1회 날에만 */
    if(touched[k]!=null&&day-touched[k]<7)return false;             /* 지난 7일 안에 건드렸으면 쉰다 */
    return neighbors(cur,[k]).length>0;
  });
  able.sort((a,b)=>{const d=(sens[b]||0)-(sens[a]||0);return d||(PRIORITY.indexOf(a)-PRIORITY.indexOf(b))});
  return able.slice(0,max==null?3:max);
}

/* ---------- 2. 점수 (계획서 3.2) ---------- */
function scoreOf(st){
  const n=st.n||0,ret=st.ret||0,mdd=st.mddPct||0,wr=st.wr||0;
  const raw=ret-0.5*mdd, conf=Math.min(1,n/30),
        wrAdj=0.8+0.4*Math.max(0.3,Math.min(0.7,wr));
  const d=conf*wrAdj;
  const score=raw>0?raw*d:(d>0?raw/d:raw);
  return{raw:r4(raw),conf:r4(conf),wrAdj:r4(wrAdj),score:r4(score)};
}

/* ---------- 3. 관문 ---------- */
/* ① 표본·낙폭 (계획서 3.3) */
const MIN_N=10,MAX_MDD=40,MIN_SEG_N=8,MIN_DN=8,DN_RATIO=0.2,TOP_SHARE=0.5;
function gateSample(st,minN){
  const m=minN==null?MIN_N:minN;
  if((st.n||0)<m)return`거래 수 ${st.n||0}건 < ${m}건`;
  if((st.mddPct||0)>MAX_MDD)return`최대 낙폭 ${r2(st.mddPct)}% > ${MAX_MDD}%`;
  return null;
}
/* ② 바뀐 거래 수·한 거래 쏠림 (계획서 3.5) */
/* a·b는 거래 목록. 진입 시각 ±halfSpan 으로 짝짓고, 짝이 없거나 청산 사유·시각이 다르면 "바뀐 거래"다. */
function deltaTrades(a,b,span){
  const used=new Set();let dn=0,diffs=[];
  const half=span==null?1800:span*2;
  for(const x of a){
    let bi=-1,bd=1e18;
    b.forEach((y,i)=>{if(used.has(i))return;const d=Math.abs(y.t-x.t);if(d<bd){bd=d;bi=i}});
    const y=(bi>=0&&bd<=half)?b[bi]:null;
    if(y)used.add(bi);
    if(!y){dn++;diffs.push(x.net)}
    else if(y.why!==x.why||y.xt!==x.xt){dn++;diffs.push(y.net-x.net)}
  }
  b.forEach((y,i)=>{if(!used.has(i)){dn++;diffs.push(y.net)}});
  const tot=diffs.reduce((s,v)=>s+Math.abs(v),0);
  const top=diffs.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
  return{dn,topShare:tot>0?r4(top/tot):0,sum:r4(diffs.reduce((s,v)=>s+v,0))};
}
function gateDelta(d,n){
  if(d.dn<MIN_DN)return`바뀐 거래 ${d.dn}건 < ${MIN_DN}건`;
  if(d.dn<DN_RATIO*n)return`바뀐 거래 ${d.dn}건 < 전체 ${n}건의 ${DN_RATIO*100}%`;
  if(d.topShare>=TOP_SHARE)return`한 거래가 달라진 손익의 ${Math.round(d.topShare*100)}% (${TOP_SHARE*100}% 이상)`;
  return null;
}
/* ③ 장세 구간 (계획서 3.4). segStats = {상승:{n,…}|null, 하락:…, 횡보:…} */
function gateSeg(segStats,scoreAll){
  const ok=[],hold=[];
  for(const k of ['상승','하락','횡보']){
    const st=segStats[k];
    if(!st||(st.n||0)<MIN_SEG_N){hold.push(k);continue}
    ok.push({k,...scoreOf(st)});
  }
  if(ok.length<2)return{verdict:'hold',reason:`판정 가능한 장세 구간이 ${ok.length}개 (2개 이상이어야 함) — 보류`,ok,hold};
  const bad=ok.find(x=>x.score<0);
  if(bad)return{verdict:'reject',reason:`${bad.k} 구간 점수 ${bad.score} < 0`,ok,hold};
  const mn=Math.min(...ok.map(x=>x.score));
  return{verdict:'pass',reason:null,ok,hold,scoreSeg:r4(0.5*scoreAll+0.5*mn),minSeg:r4(mn)};
}
/* ④ 확인 기간(M일) */
function gateOos(st){return (st.sum||0)>0?null:`확인 기간 손익 ${r2(st.sum||0)} ≤ 0`}
/* ⑤ 나아짐 문턱 (계획서 3.3) */
function gateImprove(nw,cu){
  const need=r4(cu*1.15+0.5);
  return nw>=need?null:`점수 ${r4(nw)} < 필요 ${need} (지금 ${r4(cu)} × 1.15 + 0.5)`;
}

/* ---------- 4. 창 자르기 ---------- */
/* 평가 창 시작은 late만큼 더 데운다 — 창 밖 묵은 신호를 줍지 않게(계획서 11.5 마) */
function window_(arr,span,fromT,toT,late){
  const i0=arr.findIndex(d=>d.time>=fromT);
  const pad=Math.max(0,(late==null?2:late))+1;
  const j=Math.min(arr.length-1,(i0<0?0:i0)+pad);
  return{from:arr[j].time,to:toT};
}

/* ---------- 4-2. KST 날짜·마감 · 지문 (대표 결정 2026-12-19) ----------
   자료는 "그날 0시(KST)에 닫힌 봉까지만" 쓴다 → 그날 언제 열어도 같은 추천이 나온다.
   마감 시각은 **밖에서 받는다**. 이 묶음은 스스로 "지금"을 보지 않는다(Date.now 없음). */
const KST=9*3600;                                   /* KST = UTC+9 */
/* ms(에포크 밀리초) → 'YYYY-MM-DD' (KST 날짜) */
function kstDay(ms){return new Date(Math.floor(ms)+KST*1000).toISOString().slice(0,10)}
/* 'YYYY-MM-DD' → 그날 0시 KST의 에포크 초 (= 전날 15:00 UTC). 이것이 "마감 시각"이다 */
function cutoffOf(day){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day||''));if(!m)return null;
  const ms=Date.UTC(+m[1],+m[2]-1,+m[3]);
  if(!isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==m[0])return null;   /* 13월·99일 같은 것 */
  return ms/1000-KST;
}
/* 마감까지 **닫힌** 봉만 남긴다 (봉 끝 time+span 이 마감 이하) */
function cutBars(arr,cutoff,span){
  if(cutoff==null)return arr;
  const s=span||900;
  return arr.filter(b=>b.time+s<=cutoff);
}
/* 칸 차례를 고정한 JSON — 같은 내용이면 늘 같은 글자 */
function canon(v){
  if(v===null||typeof v!=='object')return JSON.stringify(v===undefined?null:v);
  if(Array.isArray(v))return '['+v.map(canon).join(',')+']';
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';
}
/* FNV-1a 32비트 두 벌 = 16자리. 암호용이 아니라 "같은 입력인가"를 견주는 용도다 */
function h32(s,seed){
  let h=seed>>>0;
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);
    h=Math.imul(h^(c&255),16777619)>>>0;
    if(c>255)h=Math.imul(h^(c>>>8),16777619)>>>0;}
  return h>>>0;
}
const hex8=n=>('0000000'+n.toString(16)).slice(-8);
function hash(s){return hex8(h32(s,2166136261))+hex8(h32(s,1099991))}
/* 지문 = 마감 시각 + 지금 설정 (+ 창 길이·증거금처럼 결과를 바꾸는 값).
   fp({cutoff, cfg, N, M, margin, base, keys}) → 16자리 */
const FPV=1;
function fpBody(o){
  o=o||{};
  return canon({v:FPV,cutoff:o.cutoff==null?null:+o.cutoff,cfg:o.cfg||null,
    N:o.N==null?14:o.N,M:o.M==null?5:o.M,margin:o.margin==null?100:o.margin,
    base:o.base==null?10000:o.base,keys:o.keys||null,gaps:o.gaps===null?null:'GAPS'});
}
function fp(o){return hash(fpBody(o))}
/* 시험·맞춰 보기용 캔들 — 난수 없이 같은 글자를 만든다(브라우저·node 대조에 쓴다) */
function synth(N,t0,span){
  const a=[];let t=t0;
  for(let i=0;i<N;i++){
    const o=45000+900*Math.sin(i/9)+300*Math.sin(i/2.3)+2*i,
          c=45000+900*Math.sin((i+1)/9)+300*Math.sin((i+1)/2.3)+2*(i+1);
    a.push({time:t,open:o,high:Math.max(o,c)+40,low:Math.min(o,c)-40,close:c,volume:100+40*Math.sin(i/3)});
    t+=span;
  }
  return a;
}

/* ---------- 5. 한 판 ---------- */
/* 조각 크기 — 한 조각에 훑을 봉 수.
   봉 하나를 재는 값은 뒤로 갈수록 무거워진다(지표를 봉 처음부터 다시 재므로 i에 거의 비례한다).
   그래서 봉 수를 i에 따라 줄여 **조각 하나가 어디서나 비슷한 시간**이 되게 한다.
   어디서 끊어도 셈과 차례는 같다 — 끊는 자리만 다를 뿐 건너뛰거나 되풀이하지 않는다.
   시계를 보지 않는다(Date.now 없음) → 늘 같은 자리에서 끊긴다.
   데우기만 하는 봉(from 앞)은 신호를 묻지 않아 훨씬 가볍다 → hot 이 아니면 더 크게 잡는다. */
const SLICE_BARS=100, SLICE_DIV=600, SLICE_MIN=8, SLICE_COLD=2;
function sliceBars(i,hot){
  const n=Math.floor(SLICE_BARS*(hot?1:SLICE_COLD)/(1+(i>0?i:0)/SLICE_DIV));
  return n<SLICE_MIN?SLICE_MIN:n;
}
/* o = {arr|rows, cur, day, state, N, M, margin, base, gaps, keys, tf, maxKeys, cutoff}
   plan(o) = **조각내어 돌리는 일감**. 화면이 진행 줄을 보일 수 있게 step()을 나누어 부른다.
     job = {phase, done, total, keys, rows, result, step()}
     step()을 result 가 찰 때까지 부르면 run(o)와 **글자까지 같은 결과**가 나온다(run이 그렇게 돈다).
   한 조각은 **후보 하나가 아니라 봉 몇 십 개**다 — 되돌려 보기 가운데에서도 멈췄다 이어 간다.
   cutoff(마감, 초)를 주면 그때까지 닫힌 봉만 쓴다. */
function plan(o){
  o=o||{};
  const job={phase:'준비',done:0,total:null,keys:null,rows:null,result:null,step:null};
  let S=null,PH='준비';
  /* 되돌려 보기 하나를 조각내어 — R.runJob 과 셈은 똑같고 돌아오는 값도 똑같다 */
  function* runG(opt,lab){
    const j=R.runJob(opt);
    while(j.result===null){
      j.step(sliceBars(j.i,j.hot));
      if(j.result===null){job.phase=PH+' · '+lab+' '+j.i+'/'+j.to+'봉';yield j}
    }
    return j.result;
  }
  function* prep(){
    const arr0=o.arr||R.klines(o.rows||[]);
    const cur=Object.assign({},o.cur);
    const tf=cur.tf||o.tf||'15m',span=Sig.TFSEC[tf]||900;
    const arr=cutBars(arr0,o.cutoff,span);
    const N=o.N==null?14:o.N, M=o.M==null?5:o.M;
    const margin=o.margin==null?100:o.margin, base=o.base==null?10000:o.base;
    const gaps=o.gaps===null?null:o.gaps;
    const warm=o.warm==null?210:o.warm;
    if(arr.length<warm+20)throw new Error('캔들이 모자랍니다 ('+arr.length+'봉 ≤ '+(warm+20)+')');
    const last=arr[arr.length-1].time;
    const mFrom=last-M*DAY, nFrom=mFrom-N*DAY;
    const W=window_(arr,span,nFrom,mFrom,cur.late), O=window_(arr,span,mFrom,last+span,cur.late);
    const segs=o.segs||AB.segments(arr,span);
    /* 되돌려 보기에 넘길 값 — 전과 글자까지 같다. 돌리는 일만 조각으로 나눈다 */
    const repO=(cfg,w)=>({arr,cfg,from:w.from,to:w.to,margin,base,gaps,warm});
    const segStatsOf=trades=>{const out={};for(const k of ['상승','하락','횡보']){
      const sub=trades.filter(t=>AB.segOf(t.t,segs)===k);out[k]=sub.length?R.stats(sub,base):null}return out};
    const fullO=cfg=>({arr,cfg,from:arr[Math.min(arr.length-1,warm+((cur.late==null?2:cur.late)+1))].time,margin,base,gaps,warm});
    const curRun=yield* runG(repO(cur,W),'지금 값'), curSc=scoreOf(curRun.stat), day=o.day==null?0:o.day;
    const keys=o.keys||pickKeys(cur,o.state,day,o.maxKeys);
    S={arr,cur,span,W,O,segs,repO,segStatsOf,fullO,curRun,curSc,keys,rows:[],nbs:neighbors(cur,keys)};
    job.keys=keys;job.rows=S.rows;job.total=S.nbs.length+1;
  }
  /* 후보 하나 — 관문을 차례로 */
  function* one(nb){
    const cur=S.cur,span=S.span,rows=S.rows,curRun=S.curRun,curSc=S.curSc;
    const row={key:nb.key,from:nb.from,to:nb.to,gate:null,why:null,score:null};
    const bad=limitWhy(cur,nb.cfg)||constraints(nb.cfg);
    if(bad){row.gate='범위·이동폭';row.why=bad;rows.push(row);return}
    const rr=yield* runG(S.repO(nb.cfg,S.W),'고르는 창'),sc=scoreOf(rr.stat);
    row.score=sc.score;row.n=rr.stat.n;row.sum=rr.stat.sum;row.mddPct=rr.stat.mddPct;
    let why=gateSample(rr.stat);
    if(why){row.gate='표본';row.why=why;rows.push(row);return}
    const d=deltaTrades(curRun.trades,rr.trades,span);row.dn=d.dn;row.topShare=d.topShare;
    why=gateDelta(d,curRun.stat.n||rr.stat.n);
    if(why){row.gate='바뀐 거래 수';row.why=why;rows.push(row);return}
    const fr=yield* runG(S.fullO(nb.cfg),'장세 구간'),g=gateSeg(S.segStatsOf(fr.trades),sc.score);row.seg=g.verdict;row.segWhy=g.reason;
    if(g.verdict!=='pass'){row.gate='장세 구간';row.why=g.reason;rows.push(row);return}
    row.scoreSeg=g.scoreSeg;
    const oo=yield* runG(S.repO(nb.cfg,S.O),'확인 기간');row.oosSum=oo.stat.sum;
    why=gateOos(oo.stat);
    if(why){row.gate='확인 기간';row.why=why;rows.push(row);return}
    why=gateImprove(g.scoreSeg,curSc.score);
    if(why){row.gate='나아짐 문턱';row.why=why;rows.push(row);return}
    row.gate=null;row.why='통과';rows.push(row);
  }
  /* 통과한 것 가운데 좋은 것을 하나씩 쌓는다(최대 3개). 차례는 점수 → PRIORITY라 늘 같다 */
  function* finish(){
    const cur=S.cur,span=S.span,rows=S.rows,curRun=S.curRun,curSc=S.curSc;
    const pass=rows.filter(r=>r.gate===null).sort((a,b)=>(b.scoreSeg-a.scoreSeg)||(PRIORITY.indexOf(a.key)-PRIORITY.indexOf(b.key)));
    let reco=null,diff={},perKey={};
    if(pass.length){
      let cfg=Object.assign({},cur);
      for(const p of pass){
        const nx=applyPair(Object.assign({},cfg),p.key,p.to);     /* 추적은 두 값 한 묶음 */
        const no=limitWhy(cur,nx)||constraints(nx);
        if(no){rows.push({key:'(쌓기) '+p.key,gate:'쌓다가 걸림',why:no});continue}
        for(const k of Object.keys(KNOBS))if(nx[k]!==cfg[k])diff[k]=[cur[k],nx[k]];
        cfg=nx;perKey[p.key]=[curSc.score,p.scoreSeg];
        if(Object.keys(diff).length>=3)break;
      }
      if(!Object.keys(diff).length)rows.push({key:'(쌓은 것)',gate:'마지막 확인',why:'통과한 후보를 하나도 쌓지 못했습니다'});
      if(Object.keys(diff).length){
        const rr=yield* runG(S.repO(cfg,S.W),'고르는 창'),sc=scoreOf(rr.stat),
              fr=yield* runG(S.fullO(cfg),'장세 구간'),g=gateSeg(S.segStatsOf(fr.trades),sc.score);
        const d=deltaTrades(curRun.trades,rr.trades,span),oo=yield* runG(S.repO(cfg,S.O),'확인 기간');
        const why=limitWhy(cur,cfg)||constraints(cfg)||gateSample(rr.stat)||gateDelta(d,curRun.stat.n||rr.stat.n)
          ||(g.verdict!=='pass'?g.reason:null)||gateOos(oo.stat)||gateImprove(g.verdict==='pass'?g.scoreSeg:sc.score,curSc.score);
        if(why)reco=null,diff={},perKey={},rows.push({key:'(쌓은 것)',gate:'마지막 확인',why});
        else reco={cfg,diff,perKey,score:g.scoreSeg,stat:rr.stat,oos:oo.stat,seg:g,dn:d.dn,topShare:d.topShare};
      }
    }
    job.result={reco,cur,curScore:curSc,curStat:S.curRun.stat,rows,keys:S.keys,segs:S.segs,
      win:{N:{from:S.W.from,to:S.W.to},M:{from:S.O.from,to:S.O.to}},
      bars:S.arr.length,cutoff:o.cutoff==null?null:+o.cutoff,
      counts:rows.reduce((m,r)=>{const k=r.gate||'통과';m[k]=(m[k]||0)+1;return m},{})};
  }
  /* 일감 한 가닥 — 준비 → 후보 → 쌓기. yield 마다 주 가닥을 놓아 준다 */
  function* main(){
    yield* prep();
    job.phase=PH='후보 0/'+S.nbs.length;
    yield job;
    for(let i=0;i<S.nbs.length;i++){
      PH='후보 '+(i+1)+'/'+S.nbs.length;
      yield* one(S.nbs[i]);
      job.done=i+1;job.phase=PH;
      yield job;
    }
    PH='쌓은 것';job.phase=PH;
    yield* finish();
    job.done=job.total;job.phase='끝';
  }
  const g=main();
  job.step=function(){if(job.result===null)g.next();return job};
  return job;
}
/* 한 번에 끝까지 (node·시험용). plan()을 끝까지 돌린 것과 같다 */
function run(o){const j=plan(o);while(j.result===null)j.step();return j.result}
/* 결과를 JSON 한 장으로 (부르는 쪽이 어디에 쓸지 정한다. 저장소 안에는 쓰지 않는다) */
function toJson(res){
  return JSON.stringify({v:1,day:res.win,keys:res.keys,cur:res.cur,curScore:res.curScore,
    reco:res.reco?{cfg:res.reco.cfg,diff:res.reco.diff,perKey:res.reco.perKey,score:res.reco.score,
      stat:{n:res.reco.stat.n,sum:res.reco.stat.sum,mddPct:res.reco.stat.mddPct,wr:res.reco.stat.wr},
      oos:{n:res.reco.oos.n,sum:res.reco.oos.sum},dn:res.reco.dn,topShare:res.reco.topShare}:null,
    rows:res.rows,counts:res.counts},null,1);
}
const API={KNOBS,PRIORITY,TRAIL,applyPair,MIN_N,MAX_MDD,MIN_SEG_N,MIN_DN,DN_RATIO,TOP_SHARE,
  constraints,step,limitWhy,neighbors,pickKeys,scoreOf,gateSample,deltaTrades,gateDelta,gateSeg,gateOos,gateImprove,
  window_,plan,run,toJson,R,AB,
  KST,FPV,kstDay,cutoffOf,cutBars,canon,hash,fp,fpBody,synth};
/* node 는 require, 브라우저는 <script> 로 읽어 전역 LuxTunerCalc 로 쓴다 — 계산 코드는 한 벌뿐이다 */
if(typeof globalThis!=='undefined')globalThis.LuxTunerCalc=API;
if(typeof module!=='undefined')module.exports=API;
