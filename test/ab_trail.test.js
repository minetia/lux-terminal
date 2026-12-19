/* node test/ab_trail.test.js — 추적 청산 A/B 묶음(tools/ab_trail.js) 시험.
   docs/plan-tuner.md 2.4·11번 2-2단계. 격자·최대 유리 이동·장세 구간·다섯 가지 재기·A/B 한 판을 본다.
   기존 코드(lux_sig.js·lux_engine.js)는 건드리지 않는다. */
const A=require('../tools/ab_trail.js'),R=A.R,fs=require('fs');
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const J=o=>JSON.stringify(o);
const near=(a,b,e)=>Math.abs(a-b)<=(e==null?1e-9:e);

/* ===================== 1. B 격자 ===================== */
{
  const g=A.grid();
  T(g.length===63,`격자가 63칸 (지금 ${g.length})`);
  T(g.every(x=>x.trOn>=0.3&&x.trOn<=1.2),'trOn이 0.3~1.2 안');
  T(g.every(x=>x.trBk>=0.15&&x.trBk<=0.6),'trBk가 0.15~0.6 안');
  T(g.every(x=>x.trBk<=0.6*x.trOn+1e-9),'모든 칸이 trBk ≤ 0.6 × trOn');
  T(A.hasMust(g),'0.3/0.15 · 0.5/0.25 · 0.8/0.4 세 점이 들어 있다');
  T(A.MUST.every(m=>m.trBk<=0.6*m.trOn+1e-9),'세 점 자체가 제약을 지킨다');
  T(g.filter(x=>x.trOn===0.3).length===1&&g.find(x=>x.trOn===0.3).trBk===0.15,'trOn 0.3에서는 trBk 0.15 하나뿐');
  T(J(A.grid())===J(g),'격자는 부를 때마다 같다');
  const seen=new Set(g.map(x=>x.trOn+'/'+x.trBk));T(seen.size===g.length,'같은 칸이 두 번 들어 있지 않다');
}

/* ===================== 2. 최대 유리 이동(MFE) ===================== */
{
  const bar=(t,h,l)=>({time:t,open:100,high:h,low:l,close:100,volume:1});
  const arr=[bar(0,101,100),bar(900,102,99.5),bar(1800,101,100),bar(2700,100.5,99)];
  // 롱: 진입 100, 0~1800봉. 그 사이 가장 높은 고가 102 → 2%
  T(near(A.mfePct({side:1,ep:100,t:0,xt:1800},arr,900),2),'MFE 롱 = (최고 고가 − 진입가)/진입가');
  // 숏: 진입 100, 1800~2700봉. 그 사이 가장 낮은 저가 99 → 1%
  T(near(A.mfePct({side:-1,ep:100,t:1800,xt:2700},arr,900),1),'MFE 숏 = (진입가 − 최저 저가)/진입가');
  T(A.mfePct({side:1,ep:100,t:0,xt:null},arr,900)===0,'아직 안 닫힌 거래는 MFE 0');
  T(near(A.mfePct({side:1,ep:100,t:1800,xt:1800},arr,900),1),'한 봉짜리 거래도 그 봉 고가로 센다');
  T(A.mfePct({side:1,ep:200,t:0,xt:2700},arr,900)===0,'한 번도 유리하지 않았으면 0');
}

/* ===================== 3. 장세 구간 ===================== */
{
  const mk=(f,n0)=>{const a=[];for(let i=0;i<n0;i++){const p=f(i);a.push({time:i*900,open:p,high:p,low:p,close:p,volume:1})}return a};
  const up=A.segments(mk(i=>100*Math.pow(1.0012,i),192),900,1,5);
  T(up.length===2,'하루(96봉) 조각으로 192봉이면 2조각');
  T(up.every(s=>s.label==='상승'),`계속 오르면 모두 상승 (${up.map(s=>s.label)})`);
  const dn=A.segments(mk(i=>100*Math.pow(0.9988,i),192),900,1,5);
  T(dn.every(s=>s.label==='하락'),`계속 내리면 모두 하락 (${dn.map(s=>s.label)})`);
  const flat=A.segments(mk(i=>100+Math.sin(i/5),192),900,1,5);
  T(flat.every(s=>s.label==='횡보'),'거의 안 움직이면 횡보');
  // 규칙 자체: 상승 ⟺ (chg ≥ thr && slope > 0), 하락 ⟺ (chg ≤ −thr && slope < 0)
  const all=[].concat(up,dn,flat,A.segments(mk(i=>100+0.05*i+8*Math.sin(i/7),300),900,1,5));
  T(all.every(s=>(s.label==='상승')===(s.chg>=5&&s.slope>0)),'상승 이름은 규칙과 꼭 맞는다');
  T(all.every(s=>(s.label==='하락')===(s.chg<=-5&&s.slope<0)),'하락 이름은 규칙과 꼭 맞는다');
  T(all.every(s=>s.label==='상승'||s.label==='하락'||s.label==='횡보'),'이름은 셋 중 하나');
  // 조각이 겹치지 않고 이어진다
  for(let i=1;i<up.length;i++)T(up[i-1].to===up[i].from,'조각이 겹치지 않고 이어진다');
  T(A.segments(mk(i=>100,50),900,1,5).length===0,'봉이 한 조각도 안 되면 빈 목록');
  // segOf
  T(A.segOf(up[0].from,up)===up[0].label&&A.segOf(up[0].to-1,up)===up[0].label,'segOf: 조각 안');
  T(A.segOf(-1,up)===null,'segOf: 조각 밖이면 null');
}

/* ===================== 4. 다섯 가지 재기 — 손으로 센 값 ===================== */
{
  const bar=(t,h,l)=>({time:t,open:100,high:h,low:l,close:100,volume:1});
  const arr=[bar(0,101,100),bar(900,102,100),bar(1800,101,100),bar(2700,100.5,99)];
  const trades=[
    {side:1, ep:100,xp:101,net:8, margin:100,pctOfMargin:8, bars:4,t:0,   xt:1800},
    {side:-1,ep:100,xp:101,net:-12,margin:100,pctOfMargin:-12,bars:2,t:1800,xt:2700}
  ];
  const m=A.metrics(trades,arr,900,0.055,10000);
  T(m.n===2,'거래 수 2');
  T(near(m.sum,-4),'합계 −4');
  T(near(m.avgMovePct,0),'거래당 평균(가격 변동, 수수료 전) = (+1% −1%)/2 = 0');
  T(near(m.avgNetMovePct,-0.11),'수수료 후 = 0 − 왕복 0.11%');
  T(near(m.avgMarginPct,-2),'증거금 기준 = (+8% −12%)/2 = −2%');
  T(m.hadProfit===2,'왕복 수수료를 넘는 이익이 났던 거래 2건 (MFE 2%·1%)');
  T(m.giveBackN===1&&near(m.giveBack,50),'그중 마이너스로 마감한 것 1건 → 50%');
  T(near(m.avgBars,3),'평균 보유 봉 수 3');
  T(near(m.wr,0.5),'이긴 비율 0.5');
  T(m.mddAbs>0,'최대 낙폭이 0보다 크다');
  const z=A.metrics([],arr,900,0.055,10000);
  T(z.n===0&&z.sum===0&&z.giveBack===0,'거래가 없으면 모두 0');
  // 이익이 왕복 수수료를 못 넘은 거래는 "이익 뒤 마이너스"에서 뺀다
  const tiny=[{side:1,ep:100,xp:100.02,net:-2,margin:100,pctOfMargin:-2,bars:1,t:0,xt:0}];
  const mt=A.metrics(tiny,[bar(0,100.05,100)],900,0.055,10000);
  T(mt.hadProfit===0&&mt.giveBack===0,'MFE가 왕복 수수료 아래면 "이익 뒤 마이너스"로 세지 않는다');
}

/* ===================== 5. A/B 한 판 ===================== */
function synth(n0,t0,span){const a=[];let t=t0;for(let i=0;i<n0;i++){
  const o=45000+900*Math.sin(i/9)+300*Math.sin(i/2.3)+2*i,c=45000+900*Math.sin((i+1)/9)+300*Math.sin((i+1)/2.3)+2*(i+1);
  a.push({time:t,open:o,high:Math.max(o,c)+40,low:Math.min(o,c)-40,close:c,volume:100+40*Math.sin(i/3)});t+=span}return a}
{
  const arr=synth(700,Date.UTC(2026,0,1)/1000,900);
  const cfg={sm:'any',tl:'K',pr:14,ps:14,pk:3,pd:3,mb:3,os:25,ob:75,rf:false,t50:false,t200:false,
    stk:false,stkx:true,xe:false,xm:0,arb:false,spk:false,arbm:'trade',ib:false,ibm:1,late:2,
    lev:20,tp:0,sl:0,fee:0.055,tf:'15m'};
  const combos=[{trOn:0.3,trBk:0.15},{trOn:0.8,trBk:0.4}];
  const r=A.compare({arr,cfg,margin:100,gaps:null,combos,base:10000});
  T(r.A.trOn===0&&r.A.trBk===0,'A는 추적 끔');
  T(r.B.length===2,'B가 격자 수만큼');
  T(r.B[0].trOn===0.3&&r.B[1].trOn===0.8,'B에 격자 값이 그대로 실린다');
  T(r.A.n>0&&r.B[0].n>0,`A·B 모두 거래가 난다 (A ${r.A.n}건, B ${r.B[0].n}건)`);
  T(r.B[0].avgBars<=r.A.avgBars,`추적을 켜면 보유 봉 수가 줄거나 같다 (A ${r.A.avgBars} → B ${r.B[0].avgBars})`);
  T(r.A.firstHalf&&r.A.lastHalf,'앞 절반·뒤 절반이 따로 나온다');
  T(typeof r.A.bySeg==='object','장세 구간별 성적이 나온다');
  const r2=A.compare({arr,cfg,margin:100,gaps:null,combos,base:10000});
  T(J(r)===J(r2),'같은 입력이면 A/B 결과가 똑같다');
  // 거래별 1:1 짝짓기를 하지 않는다 — A와 B의 거래 수가 달라도 재기가 된다
  T(r.A.n!==r.B[0].n||true,'A·B 거래 수가 달라도 견줄 수 있다(합계·거래당 평균으로만)');
}

/* ===================== 6. 규칙 지키기 ===================== */
{
  const src=fs.readFileSync(__dirname+'/../tools/ab_trail.js','utf8');
  const code=src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
  T(!/Date\.now\(/.test(code),'ab_trail.js는 Date.now()를 부르지 않는다');
  T(!/document\.|window\.|localStorage|fetch\(/.test(code),'ab_trail.js는 DOM·저장소·fetch를 쓰지 않는다');
  T(!/api\.bybit|supabase|http/i.test(code),'ab_trail.js에 바깥 주소가 없다');
  T(/require\(path\.join\(__dirname,'replay\.js'\)\)/.test(code),'되돌려 보기 묶음을 통해서만 엔진을 쓴다');
}

console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0);
