/* 추적 청산 A/B 견주기 — 학습기 2단계. docs/plan-tuner.md 2.4·11번 2-2단계.
   A(추적 끔: 신호 반전·강제청산으로만 청산)와 B(추적 켬: trOn/trBk 격자)를
   **같은 캔들·같은 진입 조건**으로 나란히 돌려 다섯 가지를 견준다.

   지키는 것
   - lux_sig.js·lux_engine.js는 고치지 않는다. tools/replay.js를 통해 부르기만 한다.
   - Date.now()를 부르지 않는다. 시각은 캔들의 time에서 만든다.
   - 거래별 1:1 짝짓기를 하지 않는다 — 추적이 먼저 닫으면 뒤 진입이 전부 어긋나므로
     **기간 전체 합계와 거래당 평균으로만** 견준다(계획서 2.4).

   재는 다섯 가지
   1) 거래당 평균 손익 — 가격 변동 기준(수수료 전/후)과 증거금 기준 둘 다
   2) 이익 뒤 마이너스 마감 비율 — 최대 유리 이동이 왕복 수수료를 넘었는데 손익이 0 이하인 거래 비율
   3) 거래당 평균 보유 봉 수
   4) 거래 수
   5) 최대 낙폭 */
'use strict';
const path=require('path');
const R=require(path.join(__dirname,'replay.js'));
const Sig=R.Sig;
const r2=v=>Math.round(v*100)/100, r3=v=>Math.round(v*1000)/1000, r4=v=>Math.round(v*10000)/10000;

/* ---------- 1. B 격자 ---------- */
/* trOn 0.3~1.2(0.1 눈금) × trBk 0.15~0.6(0.05 눈금) 가운데 trBk ≤ 0.6 × trOn 인 것만.
   0.3/0.15 · 0.5/0.25 · 0.8/0.4 세 점은 반드시 들어간다(계획서 2.4). */
function grid(){
  const out=[];
  for(let a=3;a<=12;a++)for(let b=3;b<=12;b++){
    const trOn=r2(a/10),trBk=r2(b/20);
    if(trBk<=r4(0.6*trOn)+1e-9)out.push({trOn,trBk});
  }
  return out;
}
const MUST=[{trOn:0.3,trBk:0.15},{trOn:0.5,trBk:0.25},{trOn:0.8,trBk:0.4}];
const hasMust=g=>MUST.every(m=>g.some(x=>x.trOn===m.trOn&&x.trBk===m.trBk));

/* ---------- 2. 최대 유리 이동(MFE) ---------- */
/* 거래가 열려 있던 봉들의 고가·저가로, 진입가에서 가장 유리했던 쪽 폭(%)을 센다.
   1분 캔들이 없어 봉 안 차례는 모르지만, 고가·저가 자체는 캔들에 있으므로 MFE는 정확하다. */
function mfePct(tr,arr,span){
  if(tr.xt==null)return 0;
  let best=0;
  for(const d of arr){
    if(d.time+span<=tr.t)continue;
    if(d.time>tr.xt)break;
    const m=tr.side>0?(d.high-tr.ep)/tr.ep:(tr.ep-d.low)/tr.ep;
    if(m>best)best=m;
  }
  return best*100;
}

/* ---------- 3. 장세 구간 (계획서 3.4) ---------- */
/* 7일(기본) 조각으로 자르고, 가격 변화율 ±thr%와 EMA200 기울기 부호로 상승·하락·횡보를 붙인다.
   두 기준이 엇갈리면 횡보로 본다. */
function segments(arr,span,days,thr){
  days=days==null?7:days;thr=thr==null?5:thr;
  const per=Math.round(days*86400/span),n=arr.length;
  const c=arr.map(d=>d.close),E=Sig.ema(c,200),out=[];
  for(let end=n;end-per>=0;end-=per){
    const a=end-per,b=end-1;
    const chg=(c[b]/c[a]-1)*100, slope=(E[b]&&E[a])?(E[b]/E[a]-1)*100:0;
    const label=(chg>=thr&&slope>0)?'상승':(chg<=-thr&&slope<0)?'하락':'횡보';
    out.unshift({from:arr[a].time,to:arr[b].time+span,label,chg:r2(chg),slope:r2(slope)});
  }
  return out;
}
const segOf=(t,segs)=>{for(const s of segs)if(t>=s.from&&t<s.to)return s.label;return null};

/* ---------- 4. 다섯 가지 재기 ---------- */
/* feePct는 편도 수수료 %(0.055). 왕복은 그 두 배다. */
function metrics(trades,arr,span,feePct,base){
  const rt=2*(feePct==null?0.055:feePct);
  const n=trades.length;
  if(!n)return{n:0,sum:0,avgMovePct:0,avgNetMovePct:0,avgMarginPct:0,giveBack:0,giveBackN:0,hadProfit:0,avgBars:0,mddAbs:0,mddPct:0,wr:0};
  let move=0,mg=0,bars=0,had=0,gave=0,sum=0,win=0;
  for(const t of trades){
    const mv=t.side>0?(t.xp-t.ep)/t.ep*100:(t.ep-t.xp)/t.ep*100;
    move+=mv;mg+=t.pctOfMargin;bars+=t.bars;sum+=t.net;if(t.net>0)win++;
    const m=mfePct(t,arr,span);
    if(m>rt){had++;if(t.net<=0)gave++}
  }
  const st=R.stats(trades,base==null?10000:base);
  return{n,sum:r2(sum),wr:r4(win/n),
    avgMovePct:r4(move/n),                 /* 수수료 전, 가격 변동 기준 */
    avgNetMovePct:r4(move/n-rt),           /* 수수료 포함, 가격 변동 기준 */
    avgMarginPct:r4(mg/n),                 /* 수수료 포함, 증거금 기준 */
    hadProfit:had,giveBackN:gave,
    giveBack:had?r4(gave/had*100):0,       /* 이익 뒤 마이너스 마감 비율 % */
    avgBars:r2(bars/n),mddAbs:st.mddAbs,mddPct:st.mddPct};
}

/* ---------- 5. A/B 한 판 ---------- */
/* o = replay.run에 넘길 것 + {combos}. A는 trOn/trBk를 0으로 덮어쓴 같은 설정이다. */
function compare(o){
  o=o||{};
  const arr=o.arr||R.klines(o.rows||[]);
  const span=Sig.TFSEC[(o.cfg&&o.cfg.tf)||o.tf||'15m']||900;
  const fee=(o.cfg&&o.cfg.fee!=null)?o.cfg.fee:0.055;
  const combos=o.combos||grid();
  const half=o.half==null?true:o.half;
  const segs=o.segs||segments(arr,span);
  const one=(trOn,trBk)=>{
    const cfg=Object.assign({},o.cfg,{trOn,trBk});
    const r=R.run(Object.assign({},o,{arr,cfg,combos:undefined}));
    const m=metrics(r.trades,arr,span,fee,o.base);
    m.trOn=trOn;m.trBk=trBk;
    if(half&&r.trades.length){                       /* 앞 절반·뒤 절반 (시각 기준) */
      const t0=r.trades[0].t,t1=r.trades[r.trades.length-1].t,mid=(t0+t1)/2;
      m.firstHalf=metrics(r.trades.filter(x=>x.t<=mid),arr,span,fee,o.base);
      m.lastHalf =metrics(r.trades.filter(x=>x.t> mid),arr,span,fee,o.base);
    }
    m.bySeg={};
    for(const lb of ['상승','하락','횡보']){
      const sub=r.trades.filter(x=>segOf(x.t,segs)===lb);
      if(sub.length)m.bySeg[lb]=metrics(sub,arr,span,fee,o.base);
    }
    return m;
  };
  const A=one(0,0);
  const B=combos.map(c=>one(c.trOn,c.trBk));
  return{A,B,segs,span,fee,combos};
}

module.exports={grid,MUST,hasMust,mfePct,segments,segOf,metrics,compare,R};
