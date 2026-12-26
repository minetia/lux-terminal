/* node test/replay.test.js — 되돌려 보기 묶음(tools/replay.js) 시험.
   docs/plan-tuner.md 11번 1단계·11.1. 빈 구간 빼기·성적 계산·결정성·가장자리를 본다.
   돈은 Lux.seed()로 만든 별도 장부에서만 돈다. 실제 설정·btc-pon은 건드리지 않는다. */
const R=require('../tools/replay.js'),fs=require('fs');
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const J=o=>JSON.stringify(o);
const near=(a,b,e)=>Math.abs(a-b)<=(e==null?1e-9:e);

/* ===================== 1. 캔들 변환 ===================== */
{
  const a=R.klines([[100,1,2,0.5,1.5,10]]);
  T(J(a)===J([{time:100,open:1,high:2,low:0.5,close:1.5,volume:10}]),'klines: 배열 꼴을 객체로');
  const b=R.klines([{time:'7',open:'1',high:'2',low:'1',close:'2',volume:'3'}]);
  T(b[0].time===7&&b[0].close===2,'klines: 문자열도 수로');
}

/* ===================== 2. 실제로 빠진 봉 세기 ===================== */
{
  const mk=ts=>({time:ts,open:1,high:1,low:1,close:1,volume:1});
  const arr=[0,900,1800,4500,5400].map(mk);           // 1800 다음이 4500 → 2봉 빠짐
  const g=R.findGaps(arr,900);
  T(g.length===1&&g[0].after===1800&&g[0].next===4500&&g[0].missing===2,'findGaps: 빠진 봉 수');
  T(R.findGaps([0,900,1800].map(mk),900).length===0,'findGaps: 빈 구간이 없으면 빈 목록');
}

/* ===================== 3. 빈 구간 판정 (앞뒤 pad봉 포함) ===================== */
{
  const gaps=[{name:'g',from:10000,to:20000}],S=900;
  T(R.inGap(15000,S,gaps,0)==='g','inGap: 구간 한가운데');
  T(R.inGap(9500,S,gaps,0)==='g','inGap: 봉이 구간 시작을 걸치면 막힘');
  T(R.inGap(9100,S,gaps,0)===null,'inGap: 구간 시작에 딱 맞춰 끝나는 봉은 안 막힘');
  T(R.inGap(5000,S,gaps,0)===null,'inGap: 멀리 앞은 안 막힘');
  T(R.inGap(7300,S,gaps,2)===null,'inGap: pad 2봉 밖은 안 막힘 (끝이 pad 시작에 딱 맞음)');
  T(R.inGap(8200,S,gaps,2)==='g','inGap: pad 두 번째 봉은 막힘');
  T(R.inGap(9100,S,gaps,2)==='g','inGap: pad 첫 봉은 막힘');
  T(R.inGap(20000+2*900-1,S,gaps,2)==='g','inGap: 구간 뒤 pad도 막힘');
  T(R.inGap(20000+2*900,S,gaps,2)===null,'inGap: 뒤 pad 밖은 안 막힘');
  T(R.inGap(15000,S,[],2)===null,'inGap: 구간 목록이 비면 아무것도 안 막힘');
  // 거래 쪽
  const t=(a,b)=>({t:a,xt:b});
  T(R.tradeInGap(t(15000,16000),S,gaps,0)==='g','tradeInGap: 진입이 구간 안');
  T(R.tradeInGap(t(5000,15000),S,gaps,0)==='g','tradeInGap: 청산이 구간 안');
  T(R.tradeInGap(t(5000,25000),S,gaps,0)==='g','tradeInGap: 구간을 통째로 넘김');
  T(R.tradeInGap(t(1000,5000),S,gaps,0)===null,'tradeInGap: 구간 앞에서 끝난 거래는 그대로');
  T(R.tradeInGap(t(25000,26000),S,gaps,0)===null,'tradeInGap: 구간 뒤 거래는 그대로');
  T(R.tradeInGap(t(5000,null),S,gaps,0)===null,'tradeInGap: 아직 안 닫힌 거래는 시각만 봄');
}

/* ===================== 4. 성적 — 손으로 센 값과 맞는지 ===================== */
{
  const tr=[10,-5,20,-30].map(v=>({net:v,margin:100}));
  const s=R.stats(tr,100);
  // 곡선 100 → 110 → 105 → 125 → 95. 꼭대기 125, 가장 깊은 하락 30 (125-95), 24%
  T(s.n===4,'stats: 거래 수');
  T(near(s.sum,-5),'stats: 합계 -5');
  T(s.win===2&&near(s.wr,0.5),'stats: 이긴 2건·비율 0.5');
  T(near(s.mddAbs,30),'stats: 최대 낙폭 30');
  T(near(s.mddPct,24),'stats: 최대 낙폭 24% (30/125)');
  T(near(s.ret,-5),'stats: base 100 대비 -5%');
  T(near(s.avg,-1.25),'stats: 거래당 평균 -1.25');
  T(near(s.avgPct,-1.25),'stats: 증거금 합 400 대비 -1.25%');
  T(J(s.curve)===J([100,110,105,125,95]),'stats: 평가자산 곡선');
  const e=R.stats([],1000);
  T(e.n===0&&e.sum===0&&e.wr===0&&e.mddAbs===0&&e.ret===0,'stats: 거래가 없으면 모두 0');
  const up=R.stats([{net:5,margin:100},{net:5,margin:100}],100);
  T(up.mddAbs===0&&up.mddPct===0,'stats: 계속 오르면 낙폭 0');
}

/* ===================== 5. 가짜 캔들로 한 판 돌리기 ===================== */
/* 흔들리며 오르내리는 값 — 신호가 나오게 만든 것이다. 무작위가 아니라 식으로 만들어 늘 같다. */
function synth(n0,t0,span,gapAt,gapBars){
  const a=[];let t=t0;
  for(let i=0;i<n0;i++){
    if(gapAt!=null&&i===gapAt)t+=span*gapBars;                 // 여기서 봉이 빠진다
    const p=45000+900*Math.sin(i/9)+300*Math.sin(i/2.3)+2*i;
    const o=p,c=45000+900*Math.sin((i+1)/9)+300*Math.sin((i+1)/2.3)+2*(i+1);
    a.push({time:t,open:o,high:Math.max(o,c)+40,low:Math.min(o,c)-40,close:c,volume:100+40*Math.sin(i/3)});
    t+=span;
  }
  return a;
}
const CFG={sm:'any',tl:'K',pr:14,ps:14,pk:3,pd:3,mb:3,os:25,ob:75,rf:false,t50:false,t200:false,
  stk:false,stkx:true,xe:false,xm:0,arb:false,spk:false,arbm:'trade',ib:false,ibm:1,late:2,
  trOn:0,trBk:0,lev:20,tp:3,sl:3,fee:0.055,tf:'15m'};
{
  const arr=synth(700,Date.UTC(2026,0,1)/1000,900);
  const r=R.run({arr,cfg:CFG,margin:100,gaps:null});
  T(r.trades.length>0,`가짜 캔들로 거래가 난다 (${r.trades.length}건)`);
  T(r.ledgerOk===true,'장부 검사 통과 (Lux.check)');
  T(r.stat.n===r.trades.length,'성적의 거래 수 = 거래 목록 길이');
  T(r.trades.every(t=>t.margin===100),'증거금이 모두 100');
  T(r.trades.every(t=>t.lev===20),'레버리지가 모두 20');
  T(r.trades.every(t=>near(t.net,t.pnl-t.feeIn-t.feeOut,2e-4)),'net = 손익 − 진입수수료 − 청산수수료');
  T(near(r.stat.sum,r.trades.reduce((s,t)=>s+t.net,0),0.02),'합계 = net의 합');
  T(r.trades.every(t=>t.feeIn>0&&t.feeOut>0),'수수료가 양쪽 다 붙는다');
  // 수수료: 증거금 100 × 20배 = 2000 USDT 명목 × 0.055% = 1.1 USDT 언저리
  T(r.trades.every(t=>t.feeIn>1&&t.feeIn<1.3),'진입 수수료가 1.1 USDT 언저리');
  // 결정성
  const r2=R.run({arr,cfg:CFG,margin:100,gaps:null});
  T(J(r.trades)===J(r2.trades),'같은 입력이면 거래 목록이 똑같다');
  T(J(r.stat)===J(r2.stat),'같은 입력이면 성적이 똑같다');
}

/* ===================== 6. 빈 구간 빼기 (가짜 캔들) ===================== */
{
  const t0=Date.UTC(2026,0,1)/1000,span=900,gapAt=400,gapBars=66;
  const arr=synth(700,t0,span,gapAt,gapBars);
  const gFrom=arr[gapAt-1].time+span,gTo=arr[gapAt].time;       // 빠진 구간
  const gaps=[{name:'테스트',from:gFrom,to:gTo}];
  const r=R.run({arr,cfg:CFG,margin:100,gaps,pad:2});
  T(r.blocked.length>0,`빈 구간 둘레 봉이 막힌다 (${r.blocked.length}봉)`);
  // 막힌 봉은 모두 구간 둘레여야 한다
  T(r.blocked.every(b=>b.time+span>gFrom-2*span&&b.time<gTo+2*span),'막힌 봉이 모두 구간 둘레');
  // 구간 안(또는 pad 안)에서 시작된 거래가 없어야 한다
  T(r.trades.every(t=>!(t.t>=gFrom-2*span&&t.t<gTo+2*span)),'구간 둘레에서 새로 진입하지 않는다');
  // 걸치는 거래는 성적에서 빠진다
  const crossed=r.all.filter(t=>R.tradeInGap(t,span,gaps,2));
  T(crossed.length===r.skipped.length,`걸치는 거래가 모두 skipped로 빠진다 (${r.skipped.length}건)`);
  T(r.skipped.every(t=>t.skip==='테스트'),'빠진 거래에 사유가 적힌다');
  T(r.stat.n+r.skipped.length===r.stat0.n,'stat(뺀 뒤) + 빠진 수 = stat0(빼기 전)');
  if(r.skipped.length)T(!near(r.stat.sum,r.stat0.sum,1e-9),'빼기 전·뒤 합계가 다르다(뺀 것이 있으니)');
  T(r.stat.curve.length===r.trades.length+1,'평가자산 곡선이 남은 거래만큼 이어 붙는다');
  // 구간을 아예 안 뺀 경우와 견주기
  const r0=R.run({arr,cfg:CFG,margin:100,gaps:null});
  T(r0.stat.n>=r.stat.n,'구간을 빼면 거래 수가 줄거나 같다');
}

/* ===================== 7. 가장자리 ===================== */
{
  const t0=Date.UTC(2026,0,1)/1000;
  T(R.run({arr:[],cfg:CFG}).err!=null,'빈 캔들이면 err');
  T(R.run({arr:synth(50,t0,900),cfg:CFG}).err!=null,'봉이 모자라면 err (warm 210봉)');
  const short=R.run({arr:synth(50,t0,900),cfg:CFG});
  T(short.trades.length===0&&short.stat.n===0,'모자랄 때 거래 0건·성적 0');
  const only=R.run({arr:synth(215,t0,900),cfg:CFG,margin:100,gaps:null});
  T(only.err==null,'215봉이면 돌아간다');
  // from/to 밖에서는 진입하지 않는다
  const arr=synth(700,t0,900);
  const mid=arr[500].time;
  const rr=R.run({arr,cfg:CFG,margin:100,gaps:null,from:mid});
  T(rr.trades.every(t=>t.t>=mid),'from 앞에서는 진입하지 않는다');
  const rt=R.run({arr,cfg:CFG,margin:100,gaps:null,to:mid});
  T(rt.trades.every(t=>t.t<=mid+900),'to 뒤에서는 진입하지 않는다');
  T(rt.all.filter(t=>t.cutoff).length<=1,'기간 끝에 열려 있던 포지션은 한 건만 닫힌다');
}

/* ===================== 8. 규칙 지키기 ===================== */
{
  const src=fs.readFileSync(__dirname+'/../tools/replay.js','utf8');
  const code=src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');   // 주석을 뺀 알맹이
  T(!/Date\.now\(/.test(code),'replay.js는 Date.now()를 부르지 않는다 (주석 뺀 알맹이)');
  T(!/document\.|window\.|localStorage|fetch\(/.test(code),'replay.js는 DOM·저장소·fetch를 쓰지 않는다');
  T(!/api\.bybit|supabase|http/i.test(code),'replay.js에 바깥 주소가 없다');
  T(/require\(path\.join\(__dirname,'\.\.','lux_engine\.js'\)\)/.test(code),'엔진을 그대로 require 한다');
  T(R.GAPS.length===1,'빈 구간은 ① 하나뿐이다 (②는 대표 착오로 지움)');
  T(R.GAPS[0].from===Date.UTC(2026,11,7,10,15)/1000,'빈 구간 ① UTC 12-07 10:15 시작');
  T(R.GAPS[0].to===Date.UTC(2026,11,8,3,0)/1000,'빈 구간 ① UTC 12-08 03:00 끝');
  T((R.GAPS[0].to-R.GAPS[0].from)/900===67,'빈 구간 ①은 66봉 빠짐(끝 봉 포함 67칸)');
}

console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0);
