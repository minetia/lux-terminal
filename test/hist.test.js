/* node test/hist.test.js — 거래 이력(진입→청산 묶기) 시험: 합계가 장부 확정손익과 같은지 */
const Lux=require('../lux_engine.js'),H=require('../lux_hist.js');
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const U=1e6,MIN=60000,tk=(now,px)=>({now,px,at:now});
function world(){const S=Lux.seed();Lux.setCfg(S,{dayMaxLux:0});Lux.botSwitch(S,true);Lux.credit(S,1,2e6,'시험');const t=Date.now(),q=Lux.quote(S,1,'LUX','tUSDT',2e6,{btc:null,now:t});Lux.convert(S,1,q,t+1);return S}
const realized=(S,id,px)=>Lux.botView(S,id,px).realized;
/* 1. 분할매수: 3회 매수 후 1회 매도(익절) → 한 줄 */
{const S=world(),id=Lux.botCreate(S,1,{type:'dca',name:'적립',budget:1000*U,intervalMin:15,perUsdt:100*U,tpBp:300,firstNow:true},1),px=[100000*U,98000*U,96000*U];
 Lux.botOn(S,1,id,1000);let t=1000;for(let i=0;i<3;i++){t=2000+i*16*MIN;Lux.botTick(S,tk(t,px[i]))}
 let h=H.build(S,S.ex.bots[0],96000*U);T(h.rows.length===1&&!h.rows[0].closed&&h.rows[0].nBuys===3&&h.closed===0&&h.open===1,'매수 3회는 "진행 중" 한 줄(매수 3회)');
 const f=S.ex.bt.filter(x=>x.bot===id),sat=f.reduce((s,x)=>s+x.sat,0),usd=f.reduce((s,x)=>s+x.usdt,0);
 T(h.rows[0].entryPx===Math.round(usd*1e8/sat)||Math.abs(h.rows[0].entryPx-usd*1e8/sat)<1,'진입가는 평균단가(총 쓴 금액÷받은 BTC)');
 T(h.rows[0].unreal===Math.floor(sat*96000*U/1e8)-usd&&h.total===0,'진행 중 줄은 평가손익, 합계에는 안 넣음');
 const avg=usd*1e8/sat;t+=MIN*20;Lux.botTick(S,tk(t,Math.ceil(avg*1.0301)));
 T(S.ex.bots[0].st==='closed','익절로 전량 매도');h=H.build(S,S.ex.bots[0],null);
 T(h.rows.length===1&&h.rows[0].closed&&h.rows[0].nBuys===3&&h.closed===1&&h.open===0,'매수 3회·매도 1회가 한 줄(청산됨)');
 T(h.rows[0].exitReason==='익절'&&h.rows[0].exitPx>h.rows[0].entryPx,'청산 사유·청산가');
 T(h.total===realized(S,id,null)&&h.total>0,'거래 이력 합계 = 장부 확정손익 ('+h.total+')');
 const sell=S.ex.bt.filter(x=>x.bot===id&&x.side==='sell')[0],feeBuy=f.reduce((s,x)=>s+Math.floor(x.fee*x.px/1e8),0);
 T(Math.abs(h.rows[0].feeU-(feeBuy+sell.fee))<=3,'수수료는 매수 수수료(BTC)를 USDT로 환산한 값 + 매도 수수료');
 T(h.rows[0].net===sell.usdt-f.reduce((s,x)=>s+x.usdt,0),'순손익 = 받은 USDT − 쓴 USDT');}
/* 2. 그리드: 2칸 왕복 */
{const S=world(),id=Lux.botCreate(S,1,{type:'grid',name:'격자',budget:1000*U,low:80000*U,high:100000*U,cells:4,perCell:100*U,stopPx:0},1),lv=Lux.gridLv(S.ex.bots[0].cfg);
 Lux.botOn(S,1,id,1000);let t=1000;const tick=p=>{t+=10000;Lux.botTick(S,tk(t,p))};
 tick(96000*U);tick(lv[3]-U);tick(lv[2]-U);               // 칸4·칸3 매수
 let h=H.build(S,S.ex.bots[0],lv[2]-U);T(h.rows.length===2&&h.open===2&&h.closed===0,'칸 2개 매수 = 진행 중 두 줄');
 tick(lv[3]+U);                                              // 칸3 매도(칸3 위 경계 lv[3])
 tick(lv[4]+U);                                              // 칸4 매도
 h=H.build(S,S.ex.bots[0],lv[4]+U);T(h.rows.length===2&&h.closed===2&&h.open===0&&h.rows.every(r=>r.closed&&r.nBuys===1),'두 칸 왕복 = 청산 두 줄');
 T(h.total===realized(S,id,null)&&h.total>0,'그리드 거래 이력 합계 = 장부 확정손익 ('+h.total+')');
 T(h.rows.every(r=>r.exitPx>r.entryPx&&r.entryReasons[0]==='그리드 매수'&&r.exitReason==='그리드 매도'),'칸별 진입·청산 가격과 사유');
 /* 3. 한 칸을 사서 안 판 채로 종료·정산하면 정산 매도로 청산 */
 tick(lv[3]-U);const g=H.build(S,S.ex.bots[0],lv[3]-U);T(g.open===1&&g.rows[0].cell===3,'다시 산 칸은 진행 중');
 Lux.botClose(S,1,id,{px:lv[3]-U,at:t+5000,now:t+5000});const z=H.build(S,S.ex.bots[0],null);
 T(z.open===0&&z.rows.length===3&&z.rows.some(r=>r.exitReason==='종료 정산')&&z.total===realized(S,id,null),'종료·정산하면 남은 칸도 청산 줄이 되고 합계 = 확정손익');}
/* 4. 손절·무작위 거래: 합계는 언제나 확정손익 */
{let sd=99;const rnd=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
 for(let r=0;r<60;r++){const S=world(),grid=rnd()<.5,id=Lux.botCreate(S,1,grid?{type:'grid',name:'g',budget:1000*U,low:80000*U,high:100000*U,cells:2+Math.floor(rnd()*6),perCell:50*U,stopPx:rnd()<.4?70000*U:0}:{type:'dca',name:'d',budget:800*U,intervalMin:15,perUsdt:50*U,tpBp:rnd()<.6?100+Math.floor(rnd()*500):0,firstNow:true,...(rnd()<.5?{trig:'drop',dropBp:50+Math.floor(rnd()*200),dropMult:1+Math.floor(rnd()*3)}:{})},1);
  Lux.botOn(S,1,id,1000);let t=1000,p=90000*U;for(let i=0;i<120;i++){t+=16*MIN;p=Math.max(60000*U,Math.min(110000*U,p*(1+(rnd()-.5)*0.05)));Lux.botTick(S,tk(t,Math.round(p)));if(S.ex.bots[0].st==='closed')break}
  if(rnd()<.5&&S.ex.bots[0].st!=='closed')Lux.botClose(S,1,id,{px:Math.round(p),at:t+5000,now:t+5000});
  const h=H.build(S,S.ex.bots[0],Math.round(p));T(h.total===realized(S,id,Math.round(p)),`무작위 ${r}: 합계 ${h.total} = 확정손익 ${realized(S,id,Math.round(p))}`);
  const nb=S.ex.bt.filter(f=>f.bot===id&&f.side==='buy').length,rb=h.rows.reduce((s,x)=>s+x.nBuys,0);T(nb===rb,`무작위 ${r}: 매수 ${nb}건이 모두 어느 줄에 들어감(${rb})`)}}
console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0);
