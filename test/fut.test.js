/* node test/fut.test.js — 선물(모의) 엔진 2단계 시험.
   계획서 docs/plan-fut.md 3.3·8.1을 그대로 확인한다. 외부 라이브러리 없음.
   돈은 모두 정수다: 시험 USDT는 µ(1e-6), 수량은 사토시(1e-8), 가격은 µUSDT/BTC. */
const Lux=require('../lux_engine.js'),G=require('../lux_sig.js');
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const throws=(f,re)=>{try{f();return false}catch(e){return re?re.test(e.message):true}};
const same=(S,f)=>{const b=JSON.stringify(S);let e=false;try{f()}catch{e=true}return e&&JSON.stringify(S)===b};
const U=1e6,E8=100000000n,BI=BigInt;
const tk=(now,px,at=now)=>({now,px,at});
const sumAll=S=>{const t={tUSDT:0,tBTC:0};for(const e of S.ex.led)t[e.asset]+=e.amt;return t};
const seedSum=S=>{const t={tUSDT:0,tBTC:0};for(const e of S.ex.led)if(e.kind==='seed')t[e.asset]+=e.amt;return t};
/* 장부 점검: 자산 총합이 처음 넣은 양 그대로이고(합 0), check()가 통과하는지 */
const okLed=S=>{const a=sumAll(S),b=seedSum(S);return a.tUSDT===b.tUSDT&&a.tBTC===b.tBTC&&Lux.check(S)};
/* 회원 1~5에게 LUX를 주고 시험 USDT로 바꿔 선물 계정으로 옮긴다 */
function world(){const S=Lux.seed();Lux.setCfg(S,{dayMaxLux:0});Lux.futSwitch(S,true);
 for(const id of[1,2,3,4,5]){Lux.credit(S,id,2e6,'시험');const q=Lux.quote(S,id,'LUX','tUSDT',2e6,{btc:null,now:1});Lux.convert(S,id,q,2);
  Lux.xfer(S,id,'s2f',Lux.exBal(S,id,'spot','tUSDT'))}
 return S}
const P0=90000*U;                      /* 기준 가격 90,000 USDT */

/* ===================== 1. 기본값·스위치·설정 범위 ===================== */
{const S=Lux.seed();
 T(S.ex.cfg.futOn===false&&S.ex.cfg.maxLev===20&&S.ex.cfg.futFeeBp===55,'기본값: futOn 꺼짐·최대 20배·수수료 55(=0.055%)');
 T(Array.isArray(S.ex.pos)&&S.ex.pos.length===0,'처음에는 포지션이 없다');
 Lux.setCfg(S,{maxLev:50});T(S.ex.cfg.maxLev===50,'최대 배율 바꾸기');
 Lux.setCfg(S,{futFeeBp:0});T(S.ex.cfg.futFeeBp===0,'선물 수수료 0 설정');
 Lux.setCfg(S,{futFeeBp:1000});T(S.ex.cfg.futFeeBp===1000,'선물 수수료 1% 설정');
 T(throws(()=>Lux.setCfg(S,{maxLev:0}),/선물 최대 배율/)&&throws(()=>Lux.setCfg(S,{maxLev:101}))&&throws(()=>Lux.setCfg(S,{maxLev:1.5})),'최대 배율 범위 밖 거부(이름표 보임)');
 T(throws(()=>Lux.setCfg(S,{futFeeBp:1001}),/선물 수수료/)&&throws(()=>Lux.setCfg(S,{futFeeBp:-1})),'선물 수수료 범위 밖 거부(이름표 보임)');
 Lux.futSwitch(S,true);T(S.ex.cfg.futOn===true&&Lux.check(S),'선물 스위치 켜기');
 /* 옛 자료(선물 항목 없음)도 그대로 열린다 */
 const S2=Lux.seed();delete S2.ex.cfg.futOn;delete S2.ex.cfg.maxLev;delete S2.ex.cfg.futFeeBp;delete S2.ex.pos;
 T(Lux.check(S2),'선물 항목이 없는 옛 자료도 check 통과');
 T(throws(()=>Lux.futOpen(S2,1,1,{margin:U,lev:1},tk(1,P0)),/꺼 두었습니다/),'옛 자료는 futOn이 없으니 꺼진 것으로 본다');}

/* ===================== 2. 진입 거절 — 경우 전부 ===================== */
{const S=world();const o=(x={})=>Object.assign({margin:1000*U,lev:20,tpPct:3,slPct:3},x);
 const S0=Lux.seed();Lux.setCfg(S0,{dayMaxLux:0});
 T(same(S0,()=>Lux.futOpen(S0,1,1,o(),tk(1,P0)))&&throws(()=>Lux.futOpen(S0,1,1,o(),tk(1,P0)),/꺼 두었습니다/),'futOn이 꺼져 있으면 진입 거절(아무것도 안 바뀜)');
 T(throws(()=>Lux.futOpen(S,99,1,o(),tk(1,P0)),/회원을 찾을 수 없습니다/),'없는 회원 거절');
 Lux.setOff(S,5,true);T(throws(()=>Lux.futOpen(S,5,1,o(),tk(1,P0)),/정지/),'정지된 회원 거절');Lux.setOff(S,5,false);
 T(throws(()=>Lux.futOpen(S,1,0,o(),tk(1,P0)),/롱|숏/)&&throws(()=>Lux.futOpen(S,1,2,o(),tk(1,P0))),'롱·숏이 아니면 거절');
 T(throws(()=>Lux.futOpen(S,1,1,o({lev:0}),tk(1,P0)),/배율/)&&throws(()=>Lux.futOpen(S,1,1,o({lev:21}),tk(1,P0)),/1~20배/)&&throws(()=>Lux.futOpen(S,1,1,o({lev:2.5}),tk(1,P0))),'배율 1~maxLev 밖이면 거절');
 T(throws(()=>Lux.futOpen(S,1,1,o({margin:0}),tk(1,P0)),/증거금/)&&throws(()=>Lux.futOpen(S,1,1,o({margin:1.5}),tk(1,P0))),'증거금이 0이거나 정수가 아니면 거절');
 T(throws(()=>Lux.futOpen(S,1,1,o({margin:1e15+1}),tk(1,P0))),'증거금이 너무 크면 거절');
 T(throws(()=>Lux.futOpen(S,1,1,o({margin:Lux.futBal(S,1)+1}),tk(1,P0)),/부족합니다/),'증거금이 선물 계정 잔고보다 크면 거절');
 T(throws(()=>Lux.futOpen(S,1,1,o({tpPct:-1}),tk(1,P0)),/익절/)&&throws(()=>Lux.futOpen(S,1,1,o({slPct:101}),tk(1,P0)),/손절/),'익절·손절 %가 0~100 밖이면 거절');
 T(throws(()=>Lux.futOpen(S,1,1,o({feeBp:1001}),tk(1,P0)),/수수료/),'수수료가 범위 밖이면 거절');
 T(throws(()=>Lux.futOpen(S,1,1,o(),null),/시세/)&&throws(()=>Lux.futOpen(S,1,1,o(),tk(1,0)),/시세/)&&throws(()=>Lux.futOpen(S,1,1,o(),{now:200000,px:P0,at:1}),/시세/),'시세가 없거나 너무 묵었으면 거절');
 T(throws(()=>Lux.futOpen(S,1,1,o({margin:1,lev:1}),tk(1,P0)),/수량이 0/),'증거금이 너무 작아 수량이 0이면 거절');
 /* 증거금은 되지만 수수료까지는 모자랄 때 */
 {const S3=world(),b=Lux.futBal(S3,2);T(throws(()=>Lux.futOpen(S3,2,1,o({margin:b}),tk(1,P0)),/합쳐/),'증거금은 되지만 수수료까지는 모자라면 거절');
  T(okLed(S3),'거절해도 장부는 그대로')}
 const id=Lux.futOpen(S,1,1,o(),tk(1,P0));
 T(id===1&&Lux.futPos(S,1).id===1,'정상 진입');
 T(throws(()=>Lux.futOpen(S,1,-1,o(),tk(1,P0)),/이미 포지션/),'이미 포지션이 있으면 거절');
 T(Lux.futOpen(S,2,-1,o(),tk(1,P0))===2,'다른 회원은 따로 포지션을 가질 수 있다');
 T(okLed(S),'진입 뒤 장부 합 0 · check 통과');}

/* ===================== 3. 수수료·수량·청산가 ===================== */
{const S=world();
 const b0=Lux.futBal(S,1);
 const id=Lux.futOpen(S,1,1,{margin:1000*U,lev:20,tpPct:3,slPct:3},tk(1,P0)),p=S.ex.pos.find(x=>x.id===id);
 const qty=Number(BI(1000*U)*20n*E8/BI(P0));
 T(p.qty===qty&&p.qty===22222222,`수량 = 증거금×배율×1e8÷가격 (${p.qty} 사토시)`);
 const fee=Number(BI(p.qty)*BI(P0)*55n/(E8*100000n));
 T(p.feeIn===fee&&p.feeIn===10999999,`진입 수수료 = 명목×0.055% (${p.feeIn/U} 시험 USDT)`);
 T(Lux.futBal(S,1)===b0-1000*U-p.feeIn&&Lux.futView(S,1,P0).bal===Lux.futBal(S,1),`잔고에서 증거금과 수수료가 빠짐 (${b0/U} → ${Lux.futBal(S,1)/U})`);
 T(Lux.futLock(S,1)===1000*U,'묶인 증거금은 열린 포지션의 증거금 합');
 /* 청산가: 지시서 6.7 공식 그대로 */
 const f=(ep,side,lev)=>ep*(1-side*(1/lev-0.005));
 let okAll=true;for(const lev of[1,2,3,5,7,10,13,20,25,33,50,100])for(const side of[1,-1]){
  const v=Lux.futLiq(P0,side,lev),w=f(P0,side,lev);if(Math.abs(v-w)>1.5)okAll=false}
 T(okAll,'청산가가 지시서 6.7 공식(진입가×(1 ∓ 1/레버리지 + 0.5%))과 같다');
 T(Lux.futLiq(P0,1,20)===85950*U,'롱 20배 청산가 = 진입가×0.955 (85,950)');
 T(Lux.futLiq(P0,-1,20)===94050*U,'숏 20배 청산가 = 진입가×1.045 (94,050)');
 T(Lux.futLiq(P0,1,1)===450*U&&Lux.futLiq(P0,-1,1)===179550*U,'1배 청산가 = 진입가×0.005 / ×1.995');
 T(p.liq===85950*U&&p.tp===92700*U&&p.sl===87300*U,'익절·손절은 가격 변동 % 기준(레버리지 제외): 3% → 92,700 / 87,300');
 T(p.tp>p.sl&&p.sl>p.liq,'롱: 익절 > 손절 > 청산가');
 const id2=Lux.futOpen(S,2,-1,{margin:1000*U,lev:10,tpPct:2.5,slPct:0},tk(1,P0)),q2=S.ex.pos.find(x=>x.id===id2);
 T(q2.tp===87750*U&&q2.sl===0&&q2.liq===98550*U,'숏: 익절 −2.5% → 87,750, 손절 0이면 없음, 10배 청산가 98,550');
 T(okLed(S),'장부 합 0 · check 통과');}

/* ===================== 4. 익절·손절·강제청산·추적 ===================== */
{const S=world();
 /* 익절 */
 Lux.futOpen(S,1,1,{margin:1000*U,lev:20,tpPct:3,slPct:3},tk(1,P0));
 let r=Lux.futTick(S,tk(2,92699*U));T(r.closed.length===0,'익절가에 닿기 전에는 그대로');
 r=Lux.futTick(S,tk(3,92700*U));
 T(r.closed.length===1&&r.closed[0].why==='TP'&&r.closed[0].px===92700*U,'익절: 익절가에 닿으면 TP로 청산');
 T(r.closed[0].pnl===599999994&&Math.abs(r.closed[0].pnl-600*U)<10,'익절 손익 = 증거금×60% (3%×20배)');
 T(Lux.futPos(S,1)===null&&okLed(S),'청산 뒤 열린 포지션 없음 · 장부 합 0');
 /* 손절 */
 Lux.futOpen(S,2,1,{margin:1000*U,lev:20,tpPct:3,slPct:3},tk(10,P0));
 r=Lux.futTick(S,tk(11,87300*U));
 T(r.closed.length===1&&r.closed[0].why==='SL'&&r.closed[0].px===87300*U&&r.closed[0].pnl<0,'손절: 손절가에 닿으면 SL로 청산');
 T(Math.abs(r.closed[0].pnl+600*U)<10,'손절 손익 = −증거금×60%');
 /* 강제청산 */
 Lux.futOpen(S,3,1,{margin:1000*U,lev:20,tpPct:0,slPct:0},tk(20,P0));
 r=Lux.futTick(S,tk(21,85000*U));
 T(r.closed.length===1&&r.closed[0].why==='강제청산'&&r.closed[0].px===85950*U,'강제청산: 청산가 아래로 가면 청산가에 강제청산');
 T(Math.abs(r.closed[0].pnl+900*U)<10&&r.closed[0].pnl>-1000*U,'강제청산 손실 = 증거금×90%(유지증거금 0.5% 남음)');
 /* 차례: 손절이 청산가보다 멀면 강제청산이 먼저 */
 Lux.futOpen(S,4,1,{margin:1000*U,lev:20,tpPct:0,slPct:10},tk(30,P0));
 const p4=Lux.futPos(S,4);T(p4.sl<p4.liq,'손절 10%가 청산가(4.5%)보다 멀다');
 r=Lux.futTick(S,tk(31,80000*U));
 T(r.closed.length===1&&r.closed[0].why==='강제청산','차례: 강제청산 → SL → TP (손절이 더 멀면 강제청산)');
 /* 숏 */
 Lux.futOpen(S,5,-1,{margin:1000*U,lev:20,tpPct:3,slPct:3},tk(40,P0));
 r=Lux.futTick(S,tk(41,87300*U));
 T(r.closed.length===1&&r.closed[0].why==='TP'&&r.closed[0].pnl>0,'숏: 가격이 내리면 익절');
 T(okLed(S),'네 가지 청산 뒤 장부 합 0 · check 통과');}
{/* 추적청산 — t15_tr 프리셋 값(발동 0.3% · 되돌림 0.15%) */
 const S=world(),pr=G.preset('t15_tr');
 T(pr.trOn===0.3&&pr.trBk===0.15,'t15_tr 프리셋의 추적 값 0.3 / 0.15');
 Lux.futOpen(S,1,1,{margin:1000*U,lev:1,tpPct:0,slPct:0,trOn:pr.trOn,trBk:pr.trBk},tk(1,P0));
 let r=Lux.futTick(S,tk(2,90180*U));                       /* +0.2% — 아직 발동 전 */
 const p=Lux.futPos(S,1);T(r.closed.length===0&&p.ext===90180*U,'추적: 최고가를 pos.ext에 적는다');
 r=Lux.futTick(S,tk(3,90100*U));T(r.closed.length===0&&p.ext===90180*U,'추적: 이익이 0.3%를 넘기 전에는 되돌려도 청산 안 함');
 r=Lux.futTick(S,tk(4,90360*U));T(r.closed.length===0&&p.ext===90360*U,'추적: 더 오르면 최고가 갱신(+0.4%)');
 const L=Math.round(90360*U*(1-0.0015));
 r=Lux.futTick(S,tk(5,L));
 T(r.closed.length===1&&r.closed[0].why==='추적청산'&&r.closed[0].px===L,`추적청산: 최고가에서 0.15% 되돌리면 그 값에 청산 (${L/U})`);
 T(okLed(S),'추적청산 뒤 장부 합 0 · check 통과');
 /* 추적을 안 쓰면(기본 0) 같은 움직임에도 청산되지 않는다 */
 const S2=world();Lux.futOpen(S2,1,1,{margin:1000*U,lev:1,tpPct:0,slPct:0},tk(1,P0));
 Lux.futTick(S2,tk(2,90360*U));T(Lux.futTick(S2,tk(3,L)).closed.length===0,'추적 값이 0이면 추적청산이 없다');}

/* ===================== 5. 손으로 청산 · futView ===================== */
{const S=world();
 T(throws(()=>Lux.futClose(S,1,'손절',P0,tk(1,P0)),/열린 포지션이 없습니다/),'포지션이 없으면 청산 거절');
 Lux.futOpen(S,1,1,{margin:1000*U,lev:20,tpPct:0,slPct:0},tk(1,P0));
 const v=Lux.futView(S,1,91000*U);
 T(v.margin===1000*U&&v.bal===Lux.futBal(S,1)&&v.pos.liq===85950*U,'futView: 잔고·묶인 증거금·청산가');
 T(v.up===Number(BI(22222222)*BI(1000*U)/E8)&&v.up===222222220,`futView: 미실현손익 ${v.up/U} 시험 USDT`);
 T(v.equity===v.bal+v.margin+v.up,'futView: 평가자산 = 잔고 + 묶인 증거금 + 미실현손익');
 T(v.roeBp===Number(BI(v.up)*10000n/BI(1000*U)),'futView: 증거금 대비 수익률(bp)');
 const c=Lux.futClose(S,1,'손으로 청산',91000*U,tk(2,91000*U));
 T(c.why==='손으로 청산'&&c.pnl===v.up,'손으로 청산하면 그때 미실현손익이 그대로 확정된다');
 T(Lux.futView(S,1,91000*U).pos===null&&okLed(S),'청산 뒤 futView 포지션 없음 · 장부 합 0');
 {Lux.futOpen(S,1,-1,{margin:10*U,lev:2,tpPct:0,slPct:0},tk(3,P0));
  T(throws(()=>Lux.futClose(S,1,'x',0,tk(4,P0)),/가격/)&&throws(()=>Lux.futClose(S,1,'x',-1,tk(4,P0)),/가격/),'청산 가격이 0이거나 음수면 거절');
  Lux.futClose(S,1,'정리',P0,tk(5,P0))}
 /* 장부 줄 모양 */
 const E=S.ex.led.filter(e=>e.fut===1);
 T(E.length>=6&&E.every(e=>e.asset==='tUSDT'&&['margin','pnl','fee'].includes(e.kind)&&e.ref===1),"장부 kind는 margin·pnl·fee만 쓰고 fut 번호를 적는다");
 T(E.filter(e=>e.who===1).every(e=>e.acct==='fut')&&E.filter(e=>e.who!==1).every(e=>e.acct==='spot'),"회원은 acct 'fut', 상대는 회사 현물 계정");
 T(E.reduce((a,e)=>a+e.amt,0)===0,'포지션 한 건의 장부 줄 합이 0');}

/* ===================== 6. 캔들 (씨앗 고정) ===================== */
function mkCandles(N){
  let sd=20261219>>>0;const rnd=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
  const arr=[];let p=60000,t=1700000000;
  for(let i=0;i<N;i++){
    const ph=Math.floor(i/150)%4,drift=ph===0?0.0025:ph===1?-0.0025:0;
    const o=p;let cl=o*(1+(rnd()-0.5)*0.012+drift);
    if(rnd()<0.012)cl=o*(1+(rnd()<0.5?1:-1)*(0.02+rnd()*0.03));
    const hi=Math.max(o,cl)*(1+rnd()*0.006),lo=Math.min(o,cl)*(1-rnd()*0.006);
    let v=50+rnd()*100;if(rnd()<0.06)v*=4;
    arr.push({time:t+i*900,open:o,high:hi,low:lo,close:cl,volume:v});p=cl;
  }
  return arr;
}
const CAN=mkCandles(2200);                      /* sig.test.js와 같은 캔들 */
const PX=a=>Math.round(a[a.length-1].close*U); /* 마지막 종가를 µUSDT 정수로 */
/* 프리셋은 신호 조건만 담는다(2026-12-20) — 주문값(lev·tp·sl·mg)은 회원 값이라 따로 얹는다.
   여기서는 그 프리셋이 지우기 전에 쓰던 주문값(G.ordOf)을 그대로 얹어 정리 전과 같은 판정을 본다. */
const C=(k,o)=>Object.assign({},G.preset(k),G.ordOf(k),{who:1},o||{});
/* 조건에 맞는 자리를 찾아 준다 */
const findLast=(cfg,test)=>{for(let cut=320;cut<CAN.length;cut++){const arr=CAN.slice(0,cut),b=G.build(arr,cfg);
  const all=b.sig.concat(b.blk);if(!all.length)continue;const i=Math.max(...all.map(x=>x.i));
  const it=all.find(x=>x.i===i),blk=b.blk.some(x=>x.i===i);
  if(test({arr,b,i,it,blk,age:(arr.length-2)-i}))return{arr,b,i,it,blk,age:(arr.length-2)-i}}return null};
const atBar=(arr,i,cfg,plus)=>(arr[i].time+(G.TFSEC[cfg.tf]||0)+(plus||0))*1000;   /* 신호 봉이 닫힌 뒤 plus초 */

/* ===================== 7. 8.1 다 — late 문턱 ===================== */
{const cfg=C('srv',{arb:false});
 const fresh=findLast(cfg,x=>x.age===0&&!x.blk);
 T(!!fresh,'갓 확정된 신호 자리를 찾음');
 if(fresh){
  {const S=world(),st={},now=atBar(fresh.arr,fresh.i,cfg,60);
   const r=Lux.futSig(S,fresh.arr,cfg,tk(now,PX(fresh.arr)),st,now);
   T(r.act==='enter'&&r.age===0,`갓 나온 신호로는 진입한다 (${r.why})`);
   T(Lux.futPos(S,1)&&okLed(S),'신호 진입 뒤 장부 합 0 · check 통과')}
  /* 시간 기준: 확정 뒤 max(300초, late×봉초)=1800초를 넘기면 건너뜀 */
  {const S=world(),st={},now=atBar(fresh.arr,fresh.i,cfg,1801);
   const r=Lux.futSig(S,fresh.arr,cfg,tk(now,PX(fresh.arr)),st,now);
   T(r.act==='skip'&&/묵었/.test(r.why)&&Lux.futPos(S,1)===null,`[late 시간] 확정 뒤 1801초 지난 신호로는 진입 안 함 (${r.why})`)}
  {const S=world(),st={},now=atBar(fresh.arr,fresh.i,cfg,1799);
   const r=Lux.futSig(S,fresh.arr,cfg,tk(now,PX(fresh.arr)),st,now);
   T(r.act==='enter',`[late 시간] 1799초면 아직 들어간다 (${r.why})`)}
  /* 1시간 봉이면 한도는 2×3600=7200초 */
  {const cfg1=C('t1h',{arb:false,tf:'1h'});
   const S=world(),st={},now=atBar(fresh.arr,fresh.i,cfg1,7201);
   const r=Lux.futSig(S,fresh.arr,cfg1,tk(now,PX(fresh.arr)),st,now);
   T(r.el>7200&&r.act==='skip','[late 시간] 1시간 봉은 한도가 7200초')}
 }
 /* 봉 수 기준: age > late(=2)면 건너뜀 */
 const old3=findLast(cfg,x=>x.age===3&&!x.blk);
 T(!!old3,'3봉 전 신호 자리를 찾음');
 if(old3){const S=world(),st={},now=atBar(old3.arr,old3.i,cfg,10);
  const r=Lux.futSig(S,old3.arr,cfg,tk(now,PX(old3.arr)),st,now);
  T(r.act==='skip'&&r.age===3&&/묵었/.test(r.why)&&Lux.futPos(S,1)===null,`[late 봉 수] 3봉 전 신호로는 진입 안 함 (${r.why})`);
  const r2=Lux.futSig(S,old3.arr,Object.assign({},cfg,{late:3}),tk(now,PX(old3.arr)),{},now);
  T(r2.act==='enter','[late 봉 수] late를 3으로 올리면 같은 신호로 진입한다')}
 const old2=findLast(cfg,x=>x.age===2&&!x.blk);
 if(old2){const S=world(),st={},now=atBar(old2.arr,old2.i,cfg,10);
  const r=Lux.futSig(S,old2.arr,cfg,tk(now,PX(old2.arr)),st,now);
  T(r.act==='enter'&&r.age===2,'[late 봉 수] 2봉 전(한도와 같음)이면 진입한다')}
}

/* ===================== 8. 8.1 라 — arbm(decide) ===================== */
{const cfg=C('srv');                                   /* srv: arb 켜짐 · arbm 'skip' */
 T(cfg.arb===true&&cfg.arbm==='skip','srv 프리셋은 심판 켜짐 · 막히면 skip');
 const f=findLast(cfg,x=>x.blk&&x.age===0);
 T(!!f,'심판이 막은 신호 자리를 찾음');
 if(f){const now=atBar(f.arr,f.i,cfg,60),px=PX(f.arr);
  {const S=world(),r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false}),tk(now,px),{},now);
   T(r.act==='skip'&&Lux.futPos(S,1)===null&&/심판/.test(r.why),`[arbm skip] srv에서는 막힌 신호로 진입하지 않는다 (${r.why})`)}
  {const S=world(),r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false,arbm:'trade'}),tk(now,px),{},now);
   T(r.act==='enter'&&Lux.futPos(S,1)&&okLed(S),`[arbm trade] trade면 같은 자리에서 진입한다 (${r.why})`)}
  {const S=world(),r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false,arb:false}),tk(now,px),{},now);
   T(r.act==='enter','심판을 끄면 막힘이 없어 진입한다')}
  {/* exit: 반대 포지션만 청산하고 새로 들어가지 않는다 */
   const S=world(),side=f.it.side;
   Lux.futOpen(S,1,-side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,tf:cfg.tf,stk:1},tk(now-1000,px));
   const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false,arbm:'exit'}),tk(now,px),{},now);
   T(r.act==='exitOnly'&&r.closed&&r.closed.why==='신호 반전'&&Lux.futPos(S,1)===null&&okLed(S),`[arbm exit] 반대 포지션만 청산하고 새로 안 들어감 (${r.why})`)}
 }}

/* ===================== 9. 반대 신호와 xm ===================== */
{const cfg=C('srv',{arb:false});
 const f=findLast(cfg,x=>x.age===0&&!x.blk);
 if(f){const now=atBar(f.arr,f.i,cfg,60),px=PX(f.arr),side=f.it.side;
  {const S=world();Lux.futOpen(S,1,-side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,tf:cfg.tf},tk(now-1000,px));
   const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false}),tk(now,px),{},now);
   T(r.closed&&r.closed.why==='신호 반전'&&r.act==='enter'&&Lux.futPos(S,1).side===side&&okLed(S),'xm=0이면 반대 신호에 신호 반전으로 청산하고 새로 진입');}
  {const S=world();Lux.futOpen(S,1,-side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,tf:cfg.tf},tk(now-1000,px));
   const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false,xm:f.it.mg+1}),tk(now,px),{},now);
   T(r.act==='hold'&&Lux.futPos(S,1).side===-side&&/유지/.test(r.why),`xm보다 꺾임 폭이 작으면 반대 신호에도 포지션 유지 (${r.why})`);}
  {const S=world();Lux.futOpen(S,1,side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,tf:cfg.tf},tk(now-1000,px));
   const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false}),tk(now,px),{},now);
   T(r.act==='hold'&&/이미 보유/.test(r.why),'같은 방향 신호면 이미 보유 — 유지');}
  {/* 같은 신호를 두 번 처리하지 않는다 */
   const S=world(),st={};
   const r1=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false}),tk(now,px),st,now);
   const r2=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false}),tk(now+1000,px),st,now+1000);
   T(r1.act==='enter'&&r2.act==='skip'&&/이미 처리/.test(r2.why),'같은 봉의 신호는 한 번만 처리');}
  {/* 시세가 30초 넘게 멈추면 주문하지 않는다 */
   const S=world();
   const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false}),{now:now,px:px,at:now-31000},{},now);
   T(r.act==='skip'&&/30초/.test(r.why)&&Lux.futPos(S,1)===null,'시세가 30초 넘게 멈추면 주문하지 않는다');}
 }}

/* ===================== 10. 8.1 가 — ib(봉 진행 중 진입)를 가짜 시계로 ===================== */
{const cfg=C('srv',{arb:false});
 T(cfg.ib===true&&cfg.ibm===1,'srv 프리셋은 ib 켜짐 · 진행률 문턱 1%');
 /* 아직 닫히지 않은 마지막 봉에 방향이 있는 자리를 찾는다(확정 봉에는 신호가 없어야 ib만 본다) */
 let F=null;
 for(let cut=320;cut<CAN.length&&!F;cut++){const arr=CAN.slice(0,cut),b=G.build(arr,cfg),pre=G.preSide(b,cfg);
  if(!pre.side||pre.blk)continue;const all=b.sig.concat(b.blk);const i=all.length?Math.max(...all.map(x=>x.i)):-1;
  if(i>=0&&(arr.length-2)-i<=2)continue;                 /* 확정 봉 신호가 아직 살아 있으면 건너뜀 */
  F={arr,b,pre}}
 T(!!F,'봉 진행 중 방향이 잡힌 자리를 찾음');
 if(F){const arr=F.arr,bt=arr[arr.length-1].time,px=PX(arr),span=900;
  const S=world(),st={};
  const call=(el)=>{const now=(bt+el)*1000;return Lux.futSig(S,arr,cfg,tk(now,px),st,now)};
  const r1=call(5);
  T(r1.act!=='enter'&&r1.pre&&r1.pre.side===F.pre.side&&!r1.pre.arm,'[ib] 방향이 처음 잡힌 때에는 아직 진입 안 함(유지 0초)');
  const r2=call(10);T(r2.act!=='enter'&&!r2.pre.arm,'[ib] 같은 방향 유지가 15초가 안 되면 진입 안 함(5초)');
  const r3=call(19);T(r3.act!=='enter'&&!r3.pre.arm,'[ib] 유지 14초에도 아직 진입 안 함');
  const r4=call(20);
  T(r4.act==='enter'&&r4.src==='ib'&&r4.pre.arm&&Lux.futPos(S,1).side===F.pre.side,`[ib] 15초 넘게 유지되면 봉 진행 중에 진입 (${r4.why})`);
  T(Lux.futPos(S,1).auto===1&&Lux.futPos(S,1).tf==='15m'&&okLed(S),'[ib] 진입한 포지션에 auto·tf가 들어 있고 장부 합 0');
  Lux.futClose(S,1,'시험 청산',px,tk((bt+21)*1000,px));
  const r5=call(40);T(r5.act!=='enter'&&!r5.pre.arm&&Lux.futPos(S,1)===null,'[ib] 한 봉에 한 번만 — 같은 봉에서는 다시 진입하지 않음');
  /* 진행률 문턱(ibm 1% = 9초)만 따로 — 유지 시간은 미리 채워 둔다 */
  {const S2=world(),sd=F.pre.side,mkst=()=>({bar:bt,side:sd,since:(bt-100)*1000,done:0});
   const c2=(st2,el)=>{const now=(bt+el)*1000;return Lux.futSig(S2,arr,cfg,tk(now,px),st2,now)};
   T(c2(mkst(),5).act!=='enter','[ib] 진행률 1%(9초) 전에는 진입 안 함(5초)');
   T(c2(mkst(),8).act!=='enter','[ib] 8초에도 아직 진입 안 함');
   T(c2(mkst(),9).act==='enter','[ib] 9초(진행률 1%)가 되면 진입한다')}
  /* 끝 3초 전까지만 — el > 봉초−3 이면 진입 안 함 */
  {const S3=world(),sd=F.pre.side,mkst=()=>({bar:bt,side:sd,since:(bt-100)*1000,done:0});
   const c3=(st3,el)=>{const now=(bt+el)*1000;return Lux.futSig(S3,arr,cfg,tk(now,px),st3,now)};
   T(c3(mkst(),span-2).act!=='enter','[ib] 봉 끝 2초 전에는 진입 안 함(el > 봉초−3)');
   T(c3(mkst(),span-3).act==='enter','[ib] 봉 끝 3초 전까지는 진입한다')}
  /* 진행률 문턱을 올리면 늦게 들어간다 */
  {const S3=world(),st3={},cfg50=Object.assign({},cfg,{ibm:50}),
   call3=el=>{const now=(bt+el)*1000;return Lux.futSig(S3,arr,cfg50,tk(now,px),st3,now)};
   call3(100);call3(200);
   T(call3(300).act!=='enter','[ib] 진행률 문턱 50%면 450초 전에는 진입 안 함');
   T(call3(449).act!=='enter','[ib] 449초에도 아직 진입 안 함');
   T(call3(460).act==='enter','[ib] 진행률 50%를 넘고 15초 유지되면 진입')}
  /* ib가 꺼진 프리셋은 봉 중간에 들어가지 않는다 */
  {const S4=world(),st4={},off=Object.assign({},cfg,{ib:false});
   let any=false;for(const el of[10,30,60,120,300])
    {const now=(bt+el)*1000;if(Lux.futSig(S4,arr,off,tk(now,px),st4,now).act==='enter')any=true}
   T(!any&&Lux.futPos(S4,1)===null,'[ib] ib가 꺼져 있으면 봉 진행 중 진입이 없다')}
  /* futSig는 Date.now()를 쓰지 않는다 — 시계를 바꿔도 결과가 같다 */
  {const real=Date.now;Date.now=()=>0;let okz=true;
   try{const S5=world(),st5={},c5=el=>{const now=(bt+el)*1000;return Lux.futSig(S5,arr,cfg,tk(now,px),st5,now)};
    c5(10);c5(20);okz=c5(40).act==='enter'}catch(e){okz=false}
   Date.now=real;T(okz,'futSig는 넘겨받은 now만 쓴다(Date.now를 0으로 바꿔도 같은 판정)')}
 }}

/* ===================== 11. 8.1 나 — 자동 포지션에는 auto·stk·tf를 넣어야 한다 ===================== */
{const base=C('t15_stk',{arb:false});
 /* 배열 변경 청산이 나는 자리 찾기 */
 let F=null;
 for(let cut=320;cut<CAN.length&&!F;cut++){const arr=CAN.slice(0,cut),s=G.stkOf(arr);if(s===null)continue;
  for(const pstk of[1,-1]){if(pstk===s)continue;
   const p={side:pstk,ep:arr[cut-1].close,qty:1,margin:1,lev:1,tp:0,sl:0,liq:0,stk:pstk,auto:1,live:false,tf:'15m',t:arr[0].time};
   const x=G.exitBar(p,arr,'15m',{stk:true,stkx:true,xe:false,auto:true});
   if(x&&x.why==='배열 변경 청산'){F={arr,pstk};break}}}
 T(!!F,'배열 변경 청산이 나는 자리를 찾음');
 if(F){const arr=F.arr,px=PX(arr),tt=tk(5000,px);
  const mk=(S,who,o)=>Lux.futOpen(S,who,F.pstk,Object.assign({margin:1000*U,lev:5,tpPct:0,slPct:0,auto:1,stk:F.pstk,tf:'15m',cfStk:true,cfStkx:true},o),tk(1000,px));
  {const S=world();mk(S,1,{});
   const r=Lux.futBar(S,arr,'15m',tt);
   T(r.closed.length===1&&r.closed[0].why==='배열 변경 청산'&&okLed(S),'[8.1 나] auto·stk·tf를 다 넣으면 배열 변경 청산이 난다');}
  {const S=world();mk(S,1,{});delete Lux.futPos(S,1).auto;
   T(Lux.futBar(S,arr,'15m',tt).closed.length===0&&Lux.futPos(S,1),'[8.1 나] 자동 포지션에는 auto·stk·tf를 넣어야 한다 — auto가 빠지면 청산이 안 난다');}
  {const S=world();mk(S,1,{});Lux.futPos(S,1).stk=null;
   T(Lux.futBar(S,arr,'15m',tt).closed.length===0&&Lux.futPos(S,1),'[8.1 나] 자동 포지션에는 auto·stk·tf를 넣어야 한다 — stk가 빠지면 청산이 안 난다');}
  {const S=world();mk(S,1,{});Lux.futPos(S,1).tf=null;
   T(Lux.futBar(S,arr,'15m',tt).closed.length===0&&Lux.futPos(S,1),'[8.1 나] 자동 포지션에는 auto·stk·tf를 넣어야 한다 — tf가 빠지면 청산이 안 난다');}
  {const S=world();mk(S,1,{});
   T(Lux.futBar(S,arr,'1h',tt).closed.length===0,'매매 기준 봉이 아니면 봉 판정을 하지 않는다');}
  {const S=world();mk(S,1,{cfStk:false});
   T(Lux.futBar(S,arr,'15m',tt).closed.length===0,'배열 필터를 안 쓴 포지션은 배열 변경 청산이 없다');}
  {const S=world();mk(S,1,{cfStkx:false});
   T(Lux.futBar(S,arr,'15m',tt).closed.length===0,'stkx가 꺼져 있으면 배열 변경 청산이 없다');}
  {const S=world();mk(S,1,{auto:0});
   T(Lux.futBar(S,arr,'15m',tt).closed.length===0,'손으로 연 포지션(auto 0)은 봉 판정을 하지 않는다');}
  {const S=world();mk(S,1,{});
   T(Lux.futBar(S,arr,'15m',null).closed.length===0&&Lux.futBar(S,arr,'15m',null).noPrice===true,'시세가 없으면 봉 판정을 미룬다');
   T(Lux.futBar(S,arr,'15m',tt).closed.length===1,'시세가 돌아오면 그때 판정한다');}
 }
 /* EMA 교차 청산 */
 const xb=C('t15_stk_xe',{arb:false});let FX=null;
 for(let cut=320;cut<CAN.length&&!FX;cut++){const arr=CAN.slice(0,cut);
  const p={side:1,ep:arr[cut-1].close,qty:1,margin:1,lev:1,tp:0,sl:0,liq:0,stk:0,auto:1,live:false,tf:'15m',t:arr[0].time};
  const x=G.exitBar(p,arr,'15m',{stk:false,stkx:true,xe:true,auto:true});
  if(x&&x.why==='EMA교차 청산')FX={arr}}
 T(!!FX,'EMA 교차 청산이 나는 자리를 찾음');
 if(FX){const arr=FX.arr,px=PX(arr),tt=tk(5000,px);
  {const S=world();Lux.futOpen(S,1,1,{margin:1000*U,lev:5,tpPct:0,slPct:0,auto:1,stk:1,tf:'15m',cfXe:true},tk(1000,px));
   const r=Lux.futBar(S,arr,'15m',tt);
   T(r.closed.length===1&&r.closed[0].why==='EMA교차 청산'&&okLed(S),'EMA 교차 청산이 난다(xe 켜짐)');}
  {const S=world();Lux.futOpen(S,1,1,{margin:1000*U,lev:5,tpPct:0,slPct:0,auto:1,stk:1,tf:'15m'},tk(1000,px));
   T(Lux.futBar(S,arr,'15m',tt).closed.length===0,'xe가 꺼진 포지션은 EMA 교차 청산이 없다');}
  {const S=world();Lux.futOpen(S,1,1,{margin:1000*U,lev:5,tpPct:0,slPct:0,auto:1,stk:1,tf:'15m',cfXe:true},tk(1000,px));
   delete Lux.futPos(S,1).auto;
   T(Lux.futBar(S,arr,'15m',tt).closed.length===0,'[8.1 나] auto가 빠지면 EMA 교차 청산도 안 난다');}
 }}

/* ===================== 12. futSig가 연 포지션에는 auto·stk·tf가 들어 있다 ===================== */
{const cfg=C('srv_stk',{arb:false});
 const f=findLast(cfg,x=>x.age===0&&!x.blk&&!G.gate(x.it.side,x.b,cfg));
 T(!!f,'배열 필터를 지난 신호 자리를 찾음');
 if(f){const now=atBar(f.arr,f.i,cfg,60),S=world();
  const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false}),tk(now,PX(f.arr)),{},now);
  const p=Lux.futPos(S,1);
  T(r.act==='enter'&&p&&p.auto===1&&p.tf==='15m'&&p.stk===f.b.stk&&p.cf.stk===true,'[8.1 나] futSig로 연 포지션에는 auto=1 · stk=진입 때 배열값 · tf가 들어 있다');
  T(p.feeBp===55&&p.lev===20&&p.margin===1000*U,'프리셋 값이 그대로 쓰인다(20배·증거금 1000·수수료 0.055%)');}
 /* 배열 필터가 막으면 진입하지 않는다 */
 const g=findLast(cfg,x=>x.age===0&&!x.blk&&!!G.gate(x.it.side,x.b,cfg));
 if(g){const now=atBar(g.arr,g.i,cfg,60),S=world();
  const r=Lux.futSig(S,g.arr,Object.assign({},cfg,{ib:false}),tk(now,PX(g.arr)),{},now);
  T(r.act==='skip'&&/배열 필터/.test(r.why)&&Lux.futPos(S,1)===null,`배열 필터가 막으면 진입 안 함 (${r.why})`)}
 /* ⚠ 배열 필터가 **새 진입**을 막아도, 들고 있던 **반대 포지션**은 '신호 반전'으로 청산해야 한다.
    근거(btc-pon 실제 기록): 12-17 01:45 롱 신호가 배열 −1 때문에 막혔는데,
    그때 들고 있던 숏은 '신호 반전'으로 +57.25에 청산됐다. */
 if(g){const side=g.it.side,now=atBar(g.arr,g.i,cfg,60),S=world();
  Lux.futOpen(S,1,-side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,stk:-side,tf:'15m',cfStk:true},tk(now-1000,PX(g.arr)));
  const r=Lux.futSig(S,g.arr,Object.assign({},cfg,{ib:false,xm:0}),tk(now,PX(g.arr)),{},now);
  T(!!(r.closed&&r.closed.why==='신호 반전'),`배열 필터가 막아도 반대 포지션은 '신호 반전'으로 청산한다 (${r.act} · ${r.why})`);
  T(Lux.futPos(S,1)===null,'청산 뒤 새 진입은 하지 않는다 (필터가 막았으므로)');
  T(/배열 필터/.test(r.why||''),'까닭에 배열 필터가 적힌다');
  T(okLed(S),'그래도 장부는 맞는다');}
 /* 같은 방향 포지션은 필터가 막아도 그대로 들고 있는다 */
 if(g){const side=g.it.side,now=atBar(g.arr,g.i,cfg,60),S=world();
  Lux.futOpen(S,1,side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,stk:side,tf:'15m',cfStk:true},tk(now-1000,PX(g.arr)));
  const r=Lux.futSig(S,g.arr,Object.assign({},cfg,{ib:false,xm:0}),tk(now,PX(g.arr)),{},now);
  T(!r.closed&&Lux.futPos(S,1)!==null,'같은 방향이면 필터가 막아도 청산하지 않는다');}
 /* xm 문턱이 먼저다 — 꺾임 폭이 xm보다 작으면 필터와 상관없이 그대로 들고 있는다 */
 if(g){const side=g.it.side,now=atBar(g.arr,g.i,cfg,60),S=world();
  Lux.futOpen(S,1,-side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,stk:-side,tf:'15m',cfStk:true},tk(now-1000,PX(g.arr)));
  const r=Lux.futSig(S,g.arr,Object.assign({},cfg,{ib:false,xm:999}),tk(now,PX(g.arr)),{},now);
  T(!r.closed&&Lux.futPos(S,1)!==null&&r.act==='hold','xm 문턱을 못 넘으면 필터가 막든 말든 유지한다');}
 /* futOn이 꺼져 있으면 신호가 나도 열리지 않는다 */
 if(f){const S=world();Lux.futSwitch(S,false);const now=atBar(f.arr,f.i,cfg,60);
  const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false}),tk(now,PX(f.arr)),{},now);
  T(r.act==='skip'&&/꺼 두었습니다/.test(r.why)&&Lux.futPos(S,1)===null,'futOn이 꺼져 있으면 신호가 나도 진입하지 않는다')}}

/* ========== 12-2. ib(봉 진행 중) 길도 같다 — 필터가 막아도 반대 포지션은 청산 ========== */
{const cfg=C('srv_stk',{arb:false,ib:true,xm:0,late:0,ibm:1});
 let F=null;
 for(let cut=320;cut<CAN.length&&!F;cut++){const arr=CAN.slice(0,cut),b=G.build(arr,cfg),pre=G.preSide(b,cfg);
  if(!pre.side||!G.gate(pre.side,b,cfg))continue;
  const all=b.sig.concat(b.blk),latest=all.length?Math.max(...all.map(x=>x.i)):-1;
  if(latest>=0&&(arr.length-2)-latest<1)continue;        /* 확정 봉 길이 먼저 움직이면 안 된다 */
  F={arr,side:pre.side}}
 T(!!F,'ib: 필터가 봉 진행 중 진입을 막는 자리를 찾음');
 if(F){const arr=F.arr,bar=arr[arr.length-1].time,px=PX(arr);
  const n1=(bar+60)*1000,n2=n1+20000;                    /* 봉 진행 60초 → 80초, 같은 방향 20초 유지 */
  const S=world();
  Lux.futOpen(S,1,-F.side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,stk:-F.side,tf:'15m',cfStk:true},tk(n1-1000,px));
  const st={};
  Lux.futSig(S,arr,cfg,tk(n1,px),st,n1);
  const r=Lux.futSig(S,arr,cfg,tk(n2,px),st,n2);
  T(!!(r.closed&&r.closed.why==='신호 반전'),`ib: 필터가 막아도 반대 포지션은 '신호 반전'으로 청산한다 (${r.act} · ${r.why})`);
  T(Lux.futPos(S,1)===null,'ib: 청산 뒤 새 진입은 하지 않는다');
  T(okLed(S),'ib: 그래도 장부는 맞는다');
  /* 같은 방향이면 그대로 들고 있는다 */
  const S2=world();
  Lux.futOpen(S2,1,F.side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,stk:F.side,tf:'15m',cfStk:true},tk(n1-1000,px));
  const st2={};Lux.futSig(S2,arr,cfg,tk(n1,px),st2,n1);
  const r2=Lux.futSig(S2,arr,cfg,tk(n2,px),st2,n2);
  T(!r2.closed&&Lux.futPos(S2,1)!==null,'ib: 같은 방향이면 필터가 막아도 청산하지 않는다');
  /* 포지션이 없으면 그냥 진입만 안 한다 */
  const S3=world(),st3={};Lux.futSig(S3,arr,cfg,tk(n1,px),st3,n1);
  const r3=Lux.futSig(S3,arr,cfg,tk(n2,px),st3,n2);
  T(Lux.futPos(S3,1)===null&&!r3.closed,'ib: 포지션이 없으면 필터가 막을 때 아무 일도 없다');}}

/* ========== 12-3. 손으로 연 포지션(auto 0)은 자동매매가 건드리지 않는다 ==========
   자동매매는 자기가 연 포지션(auto:true)만 청산·관리한다.
   손 포지션이 열려 있으면 닫지도 않고, 새로 열지도 않는다(한 회원에 포지션은 하나뿐이므로). */
{const cfg=C('srv',{arb:false});
 const f=findLast(cfg,x=>x.age===0&&!x.blk);
 T(!!f,'[손 포지션] 갓 확정된 신호 자리를 찾음');
 if(f){const now=atBar(f.arr,f.i,cfg,60),px=PX(f.arr),side=f.it.side;
  /* (가) 반대 방향 손 포지션 — 닫지 않는다 */
  {const S=world();
   const id=Lux.futOpen(S,1,-side,{margin:1000*U,lev:20,tpPct:0,slPct:0},tk(now-1000,px));   /* auto 안 줌 = 손 */
   T(Lux.futPos(S,1).auto===0,'[손 포지션] auto를 안 주고 연 포지션은 auto=0이다');
   const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false,xm:0}),tk(now,px),{},now);
   const p=Lux.futPos(S,1);
   T(!r.closed&&p&&p.id===id&&p.side===-side&&p.st==='open','[손 포지션] 반대 신호가 와도 손으로 연 포지션은 닫지 않는다');
   T(r.act==='skip'&&/손으로 연 포지션/.test(r.why||''),`[손 포지션] act=skip이고 까닭에 '손으로 연 포지션'이 적힌다 (${r.act} · ${r.why})`);
   T(S.ex.pos.filter(x=>x.who===1&&x.st==='open').length===1,'[손 포지션] 새로 열지도 않는다');
   T(okLed(S),'[손 포지션] 장부 합 0 · check 통과')}
  /* (나) 같은 방향 손 포지션 — 역시 건드리지 않는다 */
  {const S=world();
   const id=Lux.futOpen(S,1,side,{margin:1000*U,lev:20,tpPct:0,slPct:0},tk(now-1000,px));
   const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false,xm:0}),tk(now,px),{},now);
   T(!r.closed&&Lux.futPos(S,1).id===id&&r.act==='skip'&&/손으로 연 포지션/.test(r.why||''),
     `[손 포지션] 같은 방향 신호에도 건드리지 않는다 (${r.act} · ${r.why})`)}
  /* (다) 자동이 연 포지션은 전처럼 '신호 반전'으로 청산된다 */
  {const S=world();Lux.futOpen(S,1,-side,{margin:1000*U,lev:20,tpPct:0,slPct:0,auto:1,tf:cfg.tf},tk(now-1000,px));
   const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false,xm:0}),tk(now,px),{},now);
   T(!!(r.closed&&r.closed.why==='신호 반전')&&r.act==='enter'&&Lux.futPos(S,1).side===side,
     '[손 포지션] 자동이 연 포지션은 전처럼 신호 반전으로 청산하고 반대 진입한다')}
 }
 /* (라) ib(봉 진행 중) 길도 같다 */
 {const cfg2=C('srv',{arb:false,ib:true,xm:0,late:0,ibm:1});
  let F=null;
  for(let cut=320;cut<CAN.length&&!F;cut++){const arr=CAN.slice(0,cut),b=G.build(arr,cfg2),pre=G.preSide(b,cfg2);
   if(!pre.side||pre.blk||G.gate(pre.side,b,cfg2))continue;
   const all=b.sig.concat(b.blk),latest=all.length?Math.max(...all.map(x=>x.i)):-1;
   if(latest>=0&&(arr.length-2)-latest<1)continue;       /* 확정 봉 길이 먼저 움직이면 안 된다 */
   F={arr,side:pre.side}}
  T(!!F,'[손 포지션·ib] 봉 진행 중 진입이 나는 자리를 찾음');
  if(F){const arr=F.arr,bar=arr[arr.length-1].time,px=PX(arr),n1=(bar+60)*1000,n2=n1+20000;
   /* 자리 확인: 포지션이 없으면 그 자리에서 ib 진입이 난다 */
   {const S=world(),st={};Lux.futSig(S,arr,cfg2,tk(n1,px),st,n1);
    const r=Lux.futSig(S,arr,cfg2,tk(n2,px),st,n2);
    T(r.act==='enter'&&r.src==='ib'&&Lux.futPos(S,1),'[손 포지션·ib] 자리 확인 — 포지션이 없으면 봉 진행 중 진입이 난다')}
   /* 반대 방향 손 포지션 */
   {const S=world(),st={};
    const id=Lux.futOpen(S,1,-F.side,{margin:1000*U,lev:20,tpPct:0,slPct:0},tk(n1-1000,px));
    Lux.futSig(S,arr,cfg2,tk(n1,px),st,n1);
    const r=Lux.futSig(S,arr,cfg2,tk(n2,px),st,n2);
    const p=Lux.futPos(S,1);
    T(!r.closed&&p&&p.id===id&&p.side===-F.side,'[손 포지션·ib] 봉 진행 중에도 손 포지션은 닫지 않는다');
    T(r.act==='skip'&&/손으로 연 포지션/.test(r.why||''),`[손 포지션·ib] 까닭에 '손으로 연 포지션'이 적힌다 (${r.act} · ${r.why})`);
    T(S.ex.pos.filter(x=>x.who===1&&x.st==='open').length===1&&okLed(S),'[손 포지션·ib] 새로 열지도 않고 장부도 그대로');}
   /* 같은 방향 손 포지션 */
   {const S=world(),st={};
    const id=Lux.futOpen(S,1,F.side,{margin:1000*U,lev:20,tpPct:0,slPct:0},tk(n1-1000,px));
    Lux.futSig(S,arr,cfg2,tk(n1,px),st,n1);
    const r=Lux.futSig(S,arr,cfg2,tk(n2,px),st,n2);
    T(!r.closed&&Lux.futPos(S,1).id===id&&/손으로 연 포지션/.test(r.why||''),'[손 포지션·ib] 같은 방향이어도 건드리지 않는다');}
 }}}

/* ===================== 13. 봇 엔진과 따로 돈다 ===================== */
{const S=world();Lux.botSwitch(S,true);
 Lux.xfer(S,1,'f2s',3000*U);
 const b=Lux.botCreate(S,1,{type:'dca',name:'적립',budget:1000*U,intervalMin:15,perUsdt:100*U,tpBp:0,firstNow:true},1000);
 Lux.botOn(S,1,b,1000);Lux.botTick(S,tk(2000,P0));
 const fills0=S.ex.bt.length,bot0=JSON.stringify(S.ex.bots);
 Lux.futOpen(S,1,1,{margin:1000*U,lev:20,tpPct:3,slPct:3},tk(3000,P0));
 Lux.futTick(S,tk(4000,92700*U));
 T(S.ex.bt.length===fills0&&JSON.stringify(S.ex.bots)===bot0,'선물 거래는 봇 체결·봇 상태를 건드리지 않는다');
 T(Lux.botView(S,b,P0).cash>=0&&okLed(S),'봇 손익 보기와 장부 점검이 그대로 통과');}

/* ===================== 14. 무작위 수천 건 (씨앗 고정) ===================== */
{let sd=777777;const rnd=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296},ri=(a,b)=>a+Math.floor(rnd()*(b-a+1));
 const S=world();let opens=0,closes=0,ticks=0,rej=0,t=1000,px=P0;
 for(let k=0;k<4000;k++){
  const who=ri(1,5);t+=ri(1,5000);px=Math.max(1000*U,Math.min(300000*U,Math.round(px*(1+(rnd()-0.5)*0.04))));
  const a=rnd();
  if(a<0.35){try{Lux.futOpen(S,who,rnd()<0.5?1:-1,{margin:ri(1,3000)*U,lev:ri(1,20),tpPct:[0,1,3,5][ri(0,3)],slPct:[0,1,3,10][ri(0,3)],
    feeBp:[0,55,1000][ri(0,2)],auto:rnd()<0.5?1:0,stk:[1,-1,0,null][ri(0,3)],tf:'15m',trOn:rnd()<0.3?0.3:0,trBk:rnd()<0.3?0.15:0},tk(t,px));opens++}catch(e){rej++}}
  else if(a<0.5){try{Lux.futClose(S,who,'무작위 청산',px,tk(t,px));closes++}catch(e){rej++}}
  else{const r=Lux.futTick(S,tk(t,px));closes+=r.closed.length;ticks++}
  if(k%400===0&&!okLed(S)){T(false,'무작위 중간 장부 점검 실패 k='+k);break}}
 T(opens>200&&closes>100&&ticks>1000,`무작위 ${4000}건: 진입 ${opens} · 청산 ${closes} · 시세 판정 ${ticks} · 거절 ${rej}`);
 T(okLed(S),'무작위 수천 건 뒤에도 장부 합 0 · check 통과');
 const bals=[1,2,3,4,5].map(i=>Lux.futBal(S,i));
 T(bals.every(b=>b>=0),'어느 회원도 선물 잔고가 음수가 되지 않는다');
 T(S.ex.pos.every(p=>p.st==='closed'||p.liq===Lux.futLiq(p.ep,p.side,p.lev)),'모든 포지션의 청산가가 공식과 같다');
 T(S.ex.pos.filter(p=>p.st==='open').length<=5,'회원마다 열린 포지션은 많아야 하나');
 T(S.ex.pos.filter(p=>p.st==='closed').every(p=>p.pnl>=-p.margin),'손실은 증거금을 넘지 않는다');}

/* ===================== 15. 저장·복원 ===================== */
{const S=world();Lux.futOpen(S,1,1,{margin:1000*U,lev:20,tpPct:3,slPct:3,auto:1,stk:1,tf:'15m'},tk(1,P0));
 const J=JSON.stringify(S),S2=JSON.parse(J);
 T(Lux.check(S2)&&Lux.futPos(S2,1).id===1,'저장했다 다시 읽어도 그대로');
 Lux.futTick(S2,tk(2,92700*U));T(okLed(S2)&&Lux.futPos(S2,1)===null,'다시 읽은 자료로도 청산 판정이 된다');}

/* ===================== 16. 관리자 설정이 futOpen에 그대로 들어간다 (3단계) ===================== */
{const S=world();
 /* 최대 배율: 저장한 값이 곧 진입 한도 */
 Lux.setCfg(S,{maxLev:10});
 T(throws(()=>Lux.futOpen(S,1,1,{margin:1000*U,lev:11,tpPct:0,slPct:0},tk(1,P0)),/1~10배/),'maxLev를 10으로 바꾸면 11배 진입은 거절(안내도 1~10배)');
 T(Lux.futPos(S,1)===null,'거절된 뒤에도 포지션이 없다');
 const i10=Lux.futOpen(S,1,1,{margin:1000*U,lev:10,tpPct:0,slPct:0},tk(1,P0));
 T(S.ex.pos.find(p=>p.id===i10).lev===10,'maxLev와 같은 10배는 진입된다');
 Lux.setCfg(S,{maxLev:100});
 T(Lux.futOpen(S,2,1,{margin:1000*U,lev:100,tpPct:0,slPct:0},tk(1,P0))>0,'maxLev를 100으로 올리면 100배도 진입된다');
 T(throws(()=>Lux.futOpen(S,3,1,{margin:1000*U,lev:101,tpPct:0,slPct:0},tk(1,P0)),/배율/),'maxLev가 100이어도 101배는 거절');
 /* 선물 수수료: 칸에 안 적으면 관리자 값을 그대로 쓴다 */
 Lux.setCfg(S,{futFeeBp:80});
 const i3=Lux.futOpen(S,3,1,{margin:1000*U,lev:20,tpPct:0,slPct:0},tk(1,P0)),p3=S.ex.pos.find(p=>p.id===i3);
 T(p3.feeBp===80&&p3.feeIn===Number(BI(p3.qty)*BI(P0)*80n/(E8*100000n)),`futFeeBp 80(=0.080%)이 그대로 쓰인다 (수수료 ${p3.feeIn/U} 시험 USDT)`);
 Lux.setCfg(S,{futFeeBp:0});
 const i4=Lux.futOpen(S,4,-1,{margin:1000*U,lev:20,tpPct:0,slPct:0},tk(1,P0)),p4=S.ex.pos.find(p=>p.id===i4);
 T(p4.feeBp===0&&p4.feeIn===0,'futFeeBp 0이면 수수료를 받지 않는다');
 /* 주문 칸에 적은 수수료는 관리자 값보다 우선 */
 Lux.setCfg(S,{futFeeBp:55});
 const i5=Lux.futOpen(S,5,1,{margin:1000*U,lev:20,tpPct:0,slPct:0,feeBp:100},tk(1,P0)),p5=S.ex.pos.find(p=>p.id===i5);
 T(p5.feeBp===100,'주문 칸의 수수료(0.100%)가 관리자 기본값보다 우선');
 /* 이미 열린 포지션은 열 때의 수수료를 그대로 쓴다 */
 Lux.setCfg(S,{futFeeBp:1000});
 const bf=Lux.futBal(S,4);Lux.futClose(S,4,'설정 확인',P0,tk(2,P0));
 T(Lux.futBal(S,4)===bf+1000*U,'열 때 수수료 0이던 포지션은 설정을 바꿔도 청산 수수료가 0');
 T(okLed(S),'설정을 여러 번 바꿔도 장부 합 0 · check 통과');
 /* 범위를 어기면 아무것도 바뀌지 않는다 */
 const before=JSON.stringify(S.ex.cfg);
 T(throws(()=>Lux.setCfg(S,{maxLev:0}))&&throws(()=>Lux.setCfg(S,{maxLev:101}))&&throws(()=>Lux.setCfg(S,{futFeeBp:1001}))&&JSON.stringify(S.ex.cfg)===before,'범위 밖 설정은 거절되고 cfg가 그대로다');
 /* 스위치를 끄면 새 진입만 막히고 열린 포지션은 그대로 판정된다 */
 Lux.futSwitch(S,false);
 T(throws(()=>Lux.futOpen(S,3,1,{margin:1*U,lev:1,tpPct:0,slPct:0},tk(3,P0)),/꺼 두었습니다/),'끄면 새 진입이 막힌다');
 T(Lux.futPos(S,3)!==null,'끄기 전에 연 포지션은 남아 있다');
 Lux.futClose(S,3,'수동 청산',P0,tk(4,P0));T(Lux.futPos(S,3)===null&&okLed(S),'꺼진 뒤에도 열린 포지션은 청산할 수 있다');}

/* ===================== 17. 자동 진입 → '신호 반전' 청산 → 반대 진입 (시계·봉 주입) =====================
   futOpen/futClose를 직접 부르지 않고, futSig만으로 한살이가 도는지 끝까지 본다.
   봉은 고정 씨앗 캔들(CAN)을 한 봉씩 늘려 주입하고, 시각은 신호 봉이 닫힌 60초 뒤로 맞춘다(late에 안 걸리게). */
{const cfg=C('srv',{arb:false,ib:false,xm:0});
 const S=world(),st={},ev=[];let cls=0;
 for(let cut=320;cut<CAN.length&&cls<2;cut++){
  const arr=CAN.slice(0,cut),b=G.build(arr,cfg);
  if(!b.sig.length)continue;
  const i=Math.max(...b.sig.map(x=>x.i));
  if((arr.length-2)-i!==0)continue;                      /* 갓 확정된 신호만 쓴다 */
  const it=b.sig.find(x=>x.i===i);
  const inSig=b.sig.some(x=>x.i===i);                    /* 그 자리에 정말 신호가 있는지 시험 안에서 확인 */
  const now=atBar(arr,i,cfg,60),px=Math.round(arr[i].close*U);   /* 확정 봉 종가로 체결 */
  const before=Lux.futPos(S,1);
  const r=Lux.futSig(S,arr,cfg,tk(now,px),st,now);
  const p=Lux.futPos(S,1);
  if(r.closed)cls++;
  ev.push({t:arr[i].time,i,inSig,side:it.side,px,now,act:r.act,why:r.why,closed:r.closed,
   had:before?before.side:0,pos:p?{id:p.id,side:p.side,auto:p.auto,ep:p.ep,tf:p.tf}:null});
 }
 const D=t=>new Date(t*1000).toISOString().replace('T',' ').slice(0,16)+' UTC';
 T(cls===2,`[한살이] 자동 진입 뒤 반전 청산이 두 번 날 때까지 돌림 (신호 ${ev.length}건 · 청산 ${cls}건)`);
 if(cls===2){
  T(ev.every(e=>e.inSig),'[한살이] 쓴 자리는 모두 LuxSig.build().sig 안에 있는 진짜 신호다');
  T(ev.every(e=>!/묵었/.test(e.why||'')),'[한살이] late 때문에 묵었다고 걸러진 자리가 없다');
  T(ev.every(e=>e.act==='enter'||e.act==='hold'),'[한살이] 모든 자리에서 진입이거나 같은 방향 유지였다');
  /* ① 자동 진입 */
  const e0=ev[0];
  T(e0.act==='enter'&&e0.pos&&e0.pos.auto===1&&e0.pos.side===e0.side&&e0.pos.ep===e0.px&&!e0.closed,
    `[한살이 ①] 자동 진입: ${D(e0.t)} ${e0.side>0?'롱':'숏'} ${e0.px/U} (auto=1 · tf=${e0.pos?e0.pos.tf:'?'})`);
  /* ②③ 반대 신호 → '신호 반전' 청산 → 반대 방향 자동 진입 */
  const rev=ev.filter(e=>e.closed);
  T(rev.length===2&&rev.every(e=>e.side===-e.had),'[한살이 ②③] 청산이 난 자리는 모두 들고 있던 것과 반대 방향 신호였다');
  T(rev.every(e=>e.closed.why==='신호 반전'&&e.closed.px===e.px),
    `[한살이 ②③] 둘 다 '신호 반전'으로 확정 봉 종가에 청산 (${rev.map(e=>D(e.t)+' '+(e.px/U)+' 손익 '+(e.closed.pnl/U).toFixed(2)).join(' · ')})`);
  T(rev.every(e=>e.act==='enter'&&e.pos&&e.pos.side===e.side&&e.pos.auto===1),
    '[한살이 ②③] 청산한 뒤 곧바로 반대 방향으로 자동 진입한다');
  /* 이력에 사유·가격이 남는가 */
  const cl=S.ex.pos.filter(p=>p.st==='closed');
  T(cl.length===2&&cl.every(p=>p.why==='신호 반전'&&p.cpx>0&&p.ep>0&&Number.isInteger(p.pnl)&&p.auto===1&&Number.isInteger(p.closedAt)),
    `[한살이] 닫힌 포지션 ${cl.length}건에 why='신호 반전'·진입가·청산가·손익·청산 시각이 남는다`);
  T(okLed(S)&&Lux.check(S),'[한살이] 장부 합 0 · check 통과');
  console.log('  [한살이] '+ev.map((e,k)=>`${k+1}) ${D(e.t)} ${e.side>0?'롱':'숏'} ${e.px/U} ${e.act}${e.closed?' / 청산 '+e.closed.why+' 손익 '+(e.closed.pnl/U).toFixed(2):''}`).join('\n           '));
 }}

/* ===================== 18. 반자동(semi) — pos.semi 칸 =====================
   반자동: 신호가 났을 때 엔진이 저절로 들어가지 않고, 회원이 [이 신호로 진입]을 눌러
   [주문] 탭 값으로 여는 것. 화면은 futOpen(..., {semi:true})로 넘긴다.
   돈 계산은 자동·수동과 똑같다 — semi는 꼬리표 한 칸뿐이다. */
{const o=(x={})=>Object.assign({margin:1000*U,lev:20,tpPct:3,slPct:3},x);
 /* (가) semi 칸이 auto와 같은 모양(0/1)으로 들어간다 */
 {const S=world();
  const i1=Lux.futOpen(S,1,1,o({semi:true}),tk(1,P0)),p1=S.ex.pos.find(x=>x.id===i1);
  T(p1.semi===1,'[반자동] semi:true로 열면 pos.semi===1');
  T(p1.auto===0,'[반자동] 반자동은 auto=0 (자동매매가 연 것이 아니다)');
  const i2=Lux.futOpen(S,2,-1,o(),tk(1,P0)),p2=S.ex.pos.find(x=>x.id===i2);
  T(p2.semi===0,'[반자동] semi를 안 주면 pos.semi===0');
  T(Object.keys(p1).indexOf('semi')===Object.keys(p1).indexOf('auto')+1,'[반자동] semi 칸은 auto 바로 옆에 있다');
  const i3=Lux.futOpen(S,3,1,o({semi:1}),tk(1,P0));
  T(S.ex.pos.find(x=>x.id===i3).semi===1,'[반자동] semi:1도 1로 읽는다');
  const i4=Lux.futOpen(S,4,1,o({semi:false}),tk(1,P0));
  T(S.ex.pos.find(x=>x.id===i4).semi===0,'[반자동] semi:false는 0');
  T(okLed(S)&&Lux.check(S),'[반자동] 진입 뒤 장부 합 0 · check 통과');}
 /* (나) 자동·수동·반자동 셋이 auto/semi 짝으로 갈린다 */
 {const S=world();
  Lux.futOpen(S,1,1,o({auto:1,stk:1,tf:'15m'}),tk(1,P0));   /* 자동 */
  Lux.futOpen(S,2,1,o({semi:true}),tk(1,P0));               /* 반자동 */
  Lux.futOpen(S,3,1,o(),tk(1,P0));                          /* 수동 */
  const g=w=>{const p=Lux.futPos(S,w);return p.auto+'/'+p.semi};
  T(g(1)==='1/0'&&g(2)==='0/1'&&g(3)==='0/0',`[반자동] 자동 1/0 · 반자동 0/1 · 수동 0/0 (${g(1)} · ${g(2)} · ${g(3)})`);
  T(new Set([g(1),g(2),g(3)]).size===3,'[반자동] 셋이 서로 구별된다');
  T(Lux.futView(S,2,P0).pos.semi===1&&Lux.futView(S,3,P0).pos.semi===0,'[반자동] futView의 포지션에도 semi가 실린다');
  T(okLed(S)&&Lux.check(S),'[반자동] 셋이 섞여 있어도 장부 합 0 · check 통과');}
 /* (다) 옛 장부 — 포지션에 semi 칸이 아예 없어도 check()가 통과하고 false로 읽힌다 */
 {const S=world();Lux.futOpen(S,1,1,o(),tk(1,P0));Lux.futOpen(S,2,-1,o({auto:1,stk:1,tf:'15m'}),tk(1,P0));
  for(const p of S.ex.pos)delete p.semi;
  T(S.ex.pos.every(p=>p.semi===undefined),'[반자동·옛 장부] semi 칸을 지웠다');
  T(Lux.check(S),'[반자동·옛 장부] semi 칸이 없는 옛 자료도 check 통과');
  T(!S.ex.pos[0].semi&&!Lux.futPos(S,1).semi,'[반자동·옛 장부] 없으면 거짓(false)으로 읽힌다');
  /* 저장·복원을 거쳐도 그대로 */
  const S2=JSON.parse(JSON.stringify(S));T(Lux.check(S2),'[반자동·옛 장부] 저장·복원 뒤에도 check 통과');
  /* 그 뒤에 새로 열어도 깨지지 않는다 */
  Lux.futClose(S,1,'수동',P0,tk(2,P0));
  const id=Lux.futOpen(S,1,1,o({semi:true}),tk(3,P0));
  T(Lux.futPos(S,1).semi===1&&Lux.check(S),'[반자동·옛 장부] 옛 포지션이 섞여 있어도 새 반자동 진입이 된다');
  /* 0/1이 아닌 값은 거부한다 */
  S.ex.pos.find(x=>x.id===id).semi=2;T(!Lux.check(S),'[반자동] semi가 0·1이 아니면 check 실패');}
 /* (라) 자동매매는 반자동 포지션을 건드리지 않는다 — 수동과 똑같이 본다 */
 {const cfg=C('srv',{arb:false});
  const f=findLast(cfg,x=>x.age===0&&!x.blk);
  T(!!f,'[반자동·자동매매] 갓 확정된 신호 자리를 찾음');
  if(f){const now=atBar(f.arr,f.i,cfg,60),px=PX(f.arr),side=f.it.side;
   const run=(open)=>{const S=world();const id=open(S);
    const r=Lux.futSig(S,f.arr,Object.assign({},cfg,{ib:false,xm:0}),tk(now,px),{},now);
    return{S,id,r,p:Lux.futPos(S,1)}};
   /* 반대 방향 반자동 포지션 — 닫지 않고 새로 열지도 않는다 */
   {const{S,id,r,p}=run(S=>Lux.futOpen(S,1,-side,o({tpPct:0,slPct:0,semi:true}),tk(now-1000,px)));
    T(!r.closed&&p&&p.id===id&&p.side===-side&&p.st==='open','[반자동·자동매매] 반대 신호가 와도 반자동 포지션은 닫지 않는다');
    T(r.act==='skip'&&/손으로 연 포지션/.test(r.why||''),`[반자동·자동매매] act=skip이고 수동과 같은 안내가 나온다 (${r.act} · ${r.why})`);
    T(S.ex.pos.filter(x=>x.who===1&&x.st==='open').length===1,'[반자동·자동매매] 새로 열지도 않는다');
    T(okLed(S)&&Lux.check(S),'[반자동·자동매매] 장부 합 0 · check 통과');}
   /* 같은 방향 반자동 포지션 — 역시 건드리지 않는다 */
   {const{id,r,p}=run(S=>Lux.futOpen(S,1,side,o({tpPct:0,slPct:0,semi:true}),tk(now-1000,px)));
    T(!r.closed&&p&&p.id===id&&r.act==='skip'&&/손으로 연 포지션/.test(r.why||''),'[반자동·자동매매] 같은 방향 신호에도 건드리지 않는다');}
   /* 수동일 때와 글자까지 같은 안내 */
   {const a=run(S=>Lux.futOpen(S,1,-side,o({tpPct:0,slPct:0,semi:true}),tk(now-1000,px))).r;
    const b=run(S=>Lux.futOpen(S,1,-side,o({tpPct:0,slPct:0}),tk(now-1000,px))).r;
    T(a.act===b.act&&a.why===b.why,'[반자동·자동매매] 안내가 수동일 때와 글자까지 같다');}
   /* 확정 봉 청산(futBar)도 반자동은 건드리지 않는다 */
   {const S=world();const id=Lux.futOpen(S,1,-side,o({tpPct:0,slPct:0,semi:true,tf:cfg.tf}),tk(now-1000,px));
    const out=Lux.futBar(S,f.arr,cfg.tf,tk(now,px));
    T(out.closed.length===0&&Lux.futPos(S,1).id===id,'[반자동·자동매매] futBar(확정 봉 청산)도 반자동 포지션을 닫지 않는다');}
  }}
 /* (마) futClose·futTick은 반자동 포지션에도 그대로 돈다 — 돈 계산이 수동과 한 치도 다르지 않다 */
 {const cmp=(extra,px2,why)=>{                       /* 같은 조건을 수동/반자동으로 각각 열고 결과를 견준다 */
   const mk=(x)=>{const S=world();Lux.futOpen(S,1,1,Object.assign({margin:1000*U,lev:20},extra,x),tk(1,P0));
    const out=px2?Lux.futTick(S,tk(2,px2)):null,cl=why?Lux.futClose(S,1,why,px2||P0,tk(2,px2||P0)):null;
    const p=S.ex.pos[0];
    return{bal:Lux.futBal(S,1),pos:Object.assign({},p,{semi:undefined}),out:JSON.stringify(out),cl:JSON.stringify(cl),ok:okLed(S)&&Lux.check(S)}};
   const a=mk({}),b=mk({semi:true});
   return JSON.stringify(a)===JSON.stringify(b)&&a.ok&&b.ok};
  T(cmp({tpPct:3,slPct:3},92700*U),'[반자동] 익절이 반자동 포지션에도 그대로 (수동과 값이 같다)');
  T(cmp({tpPct:3,slPct:3},87300*U),'[반자동] 손절이 반자동 포지션에도 그대로');
  T(cmp({tpPct:0,slPct:0},85000*U),'[반자동] 강제청산이 반자동 포지션에도 그대로');
  T(cmp({tpPct:0,slPct:0,trOn:1,trBk:0.5},91000*U),'[반자동] 추적이 반자동 포지션에도 그대로');
  T(cmp({tpPct:0,slPct:0},91000*U,'직접 청산'),'[반자동] 손으로 청산도 그대로 (손익·수수료가 같다)');
  /* 청산 뒤에도 semi 꼬리표가 남는다 */
  {const S=world();Lux.futOpen(S,1,1,{margin:1000*U,lev:20,tpPct:0,slPct:0,semi:true},tk(1,P0));
   Lux.futClose(S,1,'직접 청산',91000*U,tk(2,91000*U));
   T(S.ex.pos[0].st==='closed'&&S.ex.pos[0].semi===1,'[반자동] 청산한 뒤에도 semi=1이 이력에 남는다');
   T(okLed(S)&&Lux.check(S),'[반자동] 청산 뒤 장부 합 0 · check 통과');}}
 /* (바) 자동매매(futSig)가 연 포지션은 늘 semi=0이다 */
 {const cfg=C('srv',{arb:false,ib:false,xm:0});
  const f=findLast(cfg,x=>x.age===0&&!x.blk);
  if(f){const now=atBar(f.arr,f.i,cfg,60),px=PX(f.arr),S=world();
   const r=Lux.futSig(S,f.arr,cfg,tk(now,px),{},now);
   T(r.act==='enter'&&Lux.futPos(S,1).auto===1&&Lux.futPos(S,1).semi===0,'[반자동] futSig가 연 포지션은 auto=1 · semi=0');}}}

console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0);
