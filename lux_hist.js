/* 거래 이력: 체결(한 건씩)을 "진입 → 청산" 한 줄로 묶는다. 화면에서 묶기만 하고 장부·정산 계산은 건드리지 않는다.
   분할매수: 첫 매수부터 전량 매도까지 한 줄(진입가=평균단가, 매수 횟수). 그리드: 칸별 매수와 그 칸의 매도를 한 줄.
   팔지 않은 것은 "진행 중"(평가손익). 순손익 = 매도로 받은 시험 USDT − 그 매도의 원가(엔진의 확정손익과 같은 식). */
const LuxHist=(()=>{
const BI=BigInt,E8=100000000n,feeEq=(f)=>f.feeAsset==='tBTC'?Number(BI(f.fee)*BI(f.px)/E8):f.fee;
function build(S,b,px){const F=(S.ex.bt||[]).filter(f=>f.bot===b.id).sort((a,c)=>a.id-c.id),rows=[];
 const mk=(buys,sell)=>{const sat=buys.reduce((s,f)=>s+f.sat,0),usd=buys.reduce((s,f)=>s+f.usdt,0),ep=sat>0?Number(BI(usd)*E8/BI(sat)):buys[0].px;
  const r={cell:buys[0].cell,nBuys:buys.length,entryAt:buys[0].tickAt??null,entryAtStr:buys[0].at,entryPx:ep,entryReasons:buys.map(f=>f.reason),feeU:buys.reduce((s,f)=>s+feeEq(f),0),sat,cost:usd,lastId:(sell||buys[buys.length-1]).id};
  if(sell){r.closed=true;r.exitAt=sell.tickAt??null;r.exitAtStr=sell.at;r.exitPx=sell.px;r.exitReason=sell.reason;r.feeU+=feeEq(sell);r.net=sell.usdt-sell.cost}
  else{r.closed=false;r.unreal=px?Number(BI(sat)*BI(px)/E8)-usd:null}
  return r};
 if(b.type==='grid'){const open=new Map();for(const f of F){const k=f.cell;if(f.side==='buy')open.set(k,[f]);else if(open.has(k)){rows.push(mk(open.get(k),f));open.delete(k)}}for(const bs of open.values())rows.push(mk(bs,null))}
 else{let open=[];for(const f of F){if(f.side==='buy')open.push(f);else if(open.length){rows.push(mk(open,f));open=[]}}if(open.length)rows.push(mk(open,null))}
 rows.sort((a,c)=>c.lastId-a.lastId);
 const total=rows.reduce((s,r)=>s+(r.closed?r.net:0),0);return{rows,total,closed:rows.filter(r=>r.closed).length,open:rows.filter(r=>!r.closed).length}}
return{build}})();
if(typeof module!=='undefined')module.exports=LuxHist;
