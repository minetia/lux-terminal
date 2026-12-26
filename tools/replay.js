/* 되돌려 보기(backtest) 묶음 — 학습기 1단계. docs/plan-tuner.md 11번 1단계.
   지난 캔들과 설정을 받아 lux_sig.js·lux_engine.js를 **그대로 불러** 기간을 다시 돌리고,
   거래 목록과 성적(합계 손익·총수익·최대 낙폭·거래 수·이긴 비율·거래당 평균)을 돌려준다.

   지키는 것
   - 기존 코드(lux_sig.js·lux_engine.js)는 한 줄도 고치지 않는다. require 해서 쓰기만 한다.
   - Date.now()를 부르지 않는다. 시각은 모두 캔들의 time(초)에서 만들어 인자로 넘긴다.
   - 돈을 옮기지 않는다. Lux.seed()로 만든 **별도 장부**에서만 돈다.
   - 브라우저 전역 없이 node에서 require로 쓴다.

   빈 구간(계획서 5.3) — 아래 GAPS 한 구간
   1) 구간 **안에서는 새 진입을 하지 않는다** (futSig를 아예 부르지 않는다).
   2) 구간 **앞뒤 pad봉(기본 2봉)**도 같이 막는다 — 지표가 경계에서 튀기 때문이다.
   3) 구간을 **걸치는 거래**(앞에서 열려 구간을 넘어 닫힌 거래)는 **성적에서 통째로 뺀다**.
      장부는 그대로 두고(청산은 정상 처리) 성적 계산에서만 뺀다. 빼기 전 숫자도 함께 돌려준다(stat0).
   4) 평가자산 곡선(최대 낙폭을 세는 선)은 뺀 거래를 건너뛰고 **이어 붙인다**(없는 구간을 0으로 보지 않는다). */
'use strict';
const path=require('path');
const Lux=require(path.join(__dirname,'..','lux_engine.js'));
const Sig=require(path.join(__dirname,'..','lux_sig.js'));

/* ---------- 빈 구간 (UTC 초). 끝은 "그 봉부터 다시 있다"는 열린 끝이다 ---------- */
/* ① 마닐라 12-07 18:15 ~ 12-08 11:00 = KST 12-07 19:15 ~ 12-08 12:00 = UTC 12-07 10:15 ~ 12-08 03:00
      — 66봉 빠짐(끝 봉까지 67칸). ts 간격을 세어 실제로 비어 있는 것을 확인했다.
   전에 넣었던 ②(UTC 12-09 11:15부터 66봉)는 **대표 착오로 밝혀져 지웠다**(2026-12-19).
   대표가 준 숫자 재현은 빈 구간을 빼지 않고 하신 것이므로, 그때는 run({gaps:null})로 부른다. */
const GAPS=[
  {name:'gap1',from:Date.UTC(2026,11,7,10,15)/1000,to:Date.UTC(2026,11,8,3,0)/1000}
];

/* ---------- 캔들 ---------- */
/* [[ts,o,h,l,c,v], …] 또는 이미 {time,open,…} 꼴을 받아 엔진이 쓰는 꼴로 맞춘다 */
function klines(rows){
  return rows.map(r=>Array.isArray(r)
    ?{time:+r[0],open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[5]}
    :{time:+r.time,open:+r.open,high:+r.high,low:+r.low,close:+r.close,volume:+r.volume});
}
/* 실제로 빠진 봉을 세어 돌려준다(보고용). gaps 인자와는 별개다 */
function findGaps(arr,span){
  const o=[];for(let i=1;i<arr.length;i++){const d=arr[i].time-arr[i-1].time;
    if(d!==span)o.push({after:arr[i-1].time,next:arr[i].time,missing:Math.round(d/span)-1});}
  return o;
}
/* 이 봉이 빈 구간(앞뒤 pad봉 포함)에 걸리는가 */
function inGap(t,span,gaps,pad){
  for(const g of gaps){if(t+span>g.from-pad*span&&t<g.to+pad*span)return g.name}
  return null;
}
/* 이 거래가 빈 구간에 걸리는가 — 진입·청산 시각이 걸치거나, 구간을 통째로 넘어간 거래 */
function tradeInGap(tr,span,gaps,pad){
  for(const g of gaps){
    const a=g.from-pad*span,b=g.to+pad*span;
    if(tr.t>=a&&tr.t<b)return g.name;                    // 진입이 구간 안
    if(tr.xt!=null&&tr.xt>=a&&tr.xt<b)return g.name;     // 청산이 구간 안
    if(tr.xt!=null&&tr.t<a&&tr.xt>=b)return g.name;      // 구간을 통째로 넘김
  }
  return null;
}

/* ---------- 봉 안 가격 흐름 ----------
   1분 캔들이 없어 봉 안 흐름을 모른다. 그래서 네 걸음으로 **가정**한다(계획서 13번 한계).
   양봉이면 시가 → 저가 → 고가 → 종가, 음봉이면 시가 → 고가 → 저가 → 종가. /tmp/real.js와 같은 가정이다. */
const barPath=d=>d.close>=d.open?[d.open,d.low,d.high,d.close]:[d.open,d.high,d.low,d.close];
const PX=p=>Math.round(p*1e6);                 /* USDT → µUSDT */
const U=v=>v/1e6;                              /* µUSDT → USDT */

/* ---------- 별도 장부 하나 ---------- */
function setup(seedUsdt){
  const S=Lux.seed();Lux.futSwitch(S,true);
  const who=Lux.addMember(S,{name:'되돌려보기'});
  const amt=Math.round(seedUsdt*1e6);
  S.ex.led.push({id:(S.ex.led.length?Math.max(...S.ex.led.map(e=>e.id)):0)+1,
    who,acct:'spot',asset:'tUSDT',amt,kind:'seed',ref:null});
  Lux.xfer(S,who,'s2f',amt);
  return{S,who};
}

/* ---------- 성적 ----------
   sum   합계 손익(USDT) = Σ(손익 − 진입수수료 − 청산수수료)  ← 대표가 준 숫자와 견주는 값
   ret   base 대비 %      mdd 최대 낙폭(누적 손익 곡선, base에서 시작)
   wr    이긴 비율        avg 거래당 평균(USDT)   avgPct 거래당 평균(증거금 대비 %) */
function stats(trades,base){
  let sum=0,win=0,eq=base,peak=base,mddAbs=0,mddPct=0,mgSum=0;
  const curve=[base];
  for(const t of trades){
    sum+=t.net;if(t.net>0)win++;mgSum+=t.margin;
    eq+=t.net;curve.push(eq);
    if(eq>peak)peak=eq;
    const dd=peak-eq;if(dd>mddAbs)mddAbs=dd;
    const p=peak>0?dd/peak*100:0;if(p>mddPct)mddPct=p;
  }
  const n=trades.length;
  return{n,sum:r2(sum),win,wr:n?r4(win/n):0,ret:base?r2(sum/base*100):0,
    mddAbs:r2(mddAbs),mddPct:r2(mddPct),
    avg:n?r4(sum/n):0,avgPct:(n&&mgSum)?r4(sum/mgSum*100):0,curve};
}
const r2=v=>Math.round(v*100)/100,r4=v=>Math.round(v*10000)/10000;

/* ---------- 되돌려 보기 한 판 ----------
   o = {rows|arr, cfg, from, to, margin(USDT), lev, fee(%), tf, gaps, pad, seed, base, warm}
   from·to는 UTC 초. from 앞의 봉은 지표를 데우는 데만 쓰고 진입하지 않는다.

   전에 두었던 gateClose 손잡이는 치웠다(2026-12-19). 엔진 futSig가 고쳐져
   "배열 필터가 새 진입을 막아도 반대 포지션은 '신호 반전'으로 청산"하게 되었기 때문이다. */
/* 조각내어 돌리기 — runJob(o).step(봉수) 를 result 가 찰 때까지 부르면
   run(o) 와 **같은 셈을 같은 차례로** 한다. 봉 훑기를 어디서 끊어도 결과는 글자까지 같다
   (끊는 자리만 다를 뿐 건너뛰거나 되풀이하지 않는다). run(o) 는 이것을 한 번에 끝까지 돌린 것이라
   되돌려 보기 셈 코드는 아래 **한 벌뿐**이다. */
function runJob(o){
  o=o||{};
  const arr=o.arr||klines(o.rows||[]);
  const tf=o.tf||(o.cfg&&o.cfg.tf)||'15m',span=Sig.TFSEC[tf]||900;
  const gaps=o.gaps===null?[]:(o.gaps||GAPS),pad=o.pad==null?2:o.pad;
  const warm=o.warm==null?210:o.warm;                 /* EMA200·stkOf(202봉)를 위해 */
  const marginU=o.margin==null?100:o.margin;          /* 증거금 USDT */
  const base=o.base==null?10000:o.base;               /* 낙폭을 재는 기준 자본 */
  const seed=o.seed==null?Math.max(100000,marginU*200):o.seed;
  const from=o.from==null?-Infinity:o.from,to=o.to==null?Infinity:o.to;
  const job={bars:arr.length,i:0,to:arr.length,hot:false,result:null,step:null};
  if(arr.length<warm+3){
    job.result={trades:[],stat:stats([],base),stat0:stats([],base),
      skipped:[],gapsUsed:gaps,bars:arr.length,err:'봉이 모자랍니다'};
    job.step=function(){return job};
    return job;
  }

  const cfg=Object.assign({},Sig.preset(o.preset||'srv'),o.cfg||{});
  cfg.tf=tf;
  if(o.lev!=null)cfg.lev=o.lev;
  cfg.margin=Math.round(marginU*1e6);
  if(o.fee!=null)cfg.fee=o.fee;
  cfg.feeBp=Math.round((cfg.fee==null?0.055:cfg.fee)*1000);

  const{S,who}=setup(seed);cfg.who=who;
  const st={};const blocked=[];let entries=0;
  let i=warm,over=false;                              /* i = 다음에 볼 봉. over = to 를 지나 멈췄다 */
  job.i=i;job.hot=arr[i].time>=from;
  /* 봉 nBars 개만 훑고 돌아온다. 끝까지 갔으면 last() 로 마무리하고 job.result 를 채운다 */
  job.step=function(nBars){
    if(job.result!==null)return job;
    const lim=Math.min(arr.length,i+(nBars>0?nBars:1));
    const cold0=arr[i].time<from;                     /* 이 조각은 데우기에서 시작했나 */
    for(;i<lim;i++){
      const d=arr[i];
      if(d.time>to){over=true;break}
      if(cold0&&d.time>=from&&i>job.i)break;           /* 데우기 → 신호 보기로 넘어가는 자리에서 조각을 끊는다
                                                         (끊는 자리만 다를 뿐 셈은 그대로다 — 무거운 봉이 한 조각에 몰리지 않게) */
      const pathPx=barPath(d),sub=arr.slice(0,i+1);
      const gap=inGap(d.time,span,gaps,pad);
      if(gap)blocked.push({time:d.time,gap});
      const canEnter=d.time>=from&&!gap;
      for(let s=0;s<pathPx.length;s++){
        const nowMs=(d.time+Math.round(span*s/pathPx.length))*1000;
        const tk={now:nowMs,px:PX(pathPx[s]),at:nowMs};
        Lux.futTick(S,tk,cfg);
        if(s===0)Lux.futBar(S,sub,tf,tk);
        if(canEnter&&(s===0||cfg.ib)){const r=Lux.futSig(S,sub,cfg,tk,st,nowMs);if(r.act==='enter')entries++}
      }
    }
    job.i=i;
    job.hot=i<arr.length&&arr[i].time>=from;     /* from 앞 봉은 데우기만 해 가볍다 — 조각 크기를 정할 때 쓴다 */
    if(over||i>=arr.length)job.result=last();
    return job;
  };
  return job;
  /* 기간 끝에 열려 있으면 마지막 종가로 닫고 'cutoff'로 표시한다 */
  function last(){
    const lastIdx=arr.length-1,last=arr[lastIdx];
    if(Lux.futPos(S,who)){const nowMs=(last.time+span)*1000;
      Lux.futClose(S,who,'기간끝',PX(last.close),{now:nowMs,at:nowMs,px:PX(last.close)})}

    /* 거래 목록 */
    const all=(S.ex.pos||[]).filter(p=>p.st==='closed').map(p=>({
      id:p.id,side:p.side,t:p.t,xt:p.closedAt==null?null:Math.floor(p.closedAt/1000),
      ep:U(p.ep),xp:U(p.cpx),why:p.why,lev:p.lev,
      margin:U(p.margin),pnl:U(p.pnl),feeIn:U(p.feeIn),feeOut:U(p.feeOut),
      net:r4(U(p.pnl-p.feeIn-p.feeOut)),
      pctOfMargin:r4(U(p.pnl-p.feeIn-p.feeOut)/U(p.margin)*100),
      bars:(p.closedAt==null?0:Math.round((Math.floor(p.closedAt/1000)-p.t)/span)),
      cutoff:p.why==='기간끝'}));
    const skipped=[],keep=[];
    for(const t of all){const g=tradeInGap(t,span,gaps,pad);
      if(g){t.skip=g;skipped.push(t)}else keep.push(t)}
    return{trades:keep,all,skipped,blocked,entries,
      stat:stats(keep,base),stat0:stats(all,base),
      gapsUsed:gaps,pad,span,tf,cfg,bars:arr.length,
      ledgerOk:Lux.check(S),S,who};
  }
}
/* 한 번에 끝까지 (전과 같은 손잡이). 조각을 봉 전체로 잡아 runJob 을 한 번 돌린 것이다 */
function run(o){const j=runJob(o);while(j.result===null)j.step(Infinity);return j.result}

module.exports={GAPS,klines,findGaps,inGap,tradeInGap,barPath,stats,setup,run,runJob,Lux,Sig};
