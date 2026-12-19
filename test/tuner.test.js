/* node test/tuner.test.js — 조정기(tools/tuner.js) 시험. docs/plan-tuner.md 11번 3단계·11.1.
   관문마다 **통과하는 값 하나와 걸리는 값 하나를 짝으로** 만들어, 걸려야 할 것이 실제로 걸리는지 본다.
   실제 설정에는 손대지 않는다. 기존 코드(lux_engine.js·lux_sig.js·replay.js·ab_trail.js)는 읽기만 한다. */
const T=require('../tools/tuner.js'),R=T.R,AB=T.AB,fs=require('fs');
let bad=0,n=0;const C=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const J=o=>JSON.stringify(o);
const near=(a,b,e)=>Math.abs(a-b)<=(e==null?1e-9:e);
const ST=o=>Object.assign({n:40,sum:0,ret:10,mddPct:10,wr:0.5},o);

/* ===================== 1. 점수식 (3.2) ===================== */
{
  const s=T.scoreOf(ST({ret:10,mddPct:10,n:30,wr:0.5}));
  C(near(s.raw,5),'raw = ret − 0.5×mdd = 10 − 5');
  C(near(s.conf,1),'conf = min(1, 30/30) = 1');
  C(near(s.wrAdj,1),'wrAdj = 0.8 + 0.4×0.5 = 1');
  C(near(s.score,5),'score = raw × conf × wrAdj');
  const few=T.scoreOf(ST({ret:10,mddPct:10,n:15,wr:0.5}));
  C(near(few.conf,0.5)&&few.score<s.score,'거래가 적으면 점수가 깎인다 (conf 0.5)');
  const neg=T.scoreOf(ST({ret:-10,mddPct:10,n:15,wr:0.5}));
  const neg30=T.scoreOf(ST({ret:-10,mddPct:10,n:30,wr:0.5}));
  C(neg.score<neg30.score,'손실일 때는 거래가 적다고 유리해지지 않는다(음수 가지)');
  C(T.scoreOf(ST({wr:0.1})).wrAdj===T.scoreOf(ST({wr:0.3})).wrAdj,'이긴 비율은 0.3~0.7로 자른다(아래)');
  C(T.scoreOf(ST({wr:0.9})).wrAdj===T.scoreOf(ST({wr:0.7})).wrAdj,'이긴 비율은 0.3~0.7로 자른다(위)');
}

/* ===================== 2. 하루 변화 범위 제한 (2절) ===================== */
{
  const cur={mb:3,os:25,ob:75,pr:14,ps:14,pk:3,pd:3,xm:0,late:2,lev:20,tp:0,sl:0,
    trOn:0.4,trBk:0.15,rf:false,t50:false,t200:false,stk:false,stkx:true,xe:false,arb:true,spk:true,
    sm:'zone',tl:'K',arbm:'trade',tf:'15m',fee:0.055,ib:false,ibm:1,msc:0};
  /* 통과하는 값 / 걸리는 값 짝 */
  C(T.limitWhy(cur,Object.assign({},cur,{mb:4}))===null,'통과: mb 3→4 (하루 ±1)');
  C(/이동폭/.test(T.limitWhy(cur,Object.assign({},cur,{mb:6}))||''),'걸림: mb 3→6 (하루 ±1을 넘음)');
  C(T.limitWhy(cur,Object.assign({},cur,{os:20}))===null,'통과: os 25→20 (하루 ±5)');
  C(/이동폭/.test(T.limitWhy(cur,Object.assign({},cur,{os:10}))||''),'걸림: os 25→10');
  C(T.limitWhy(cur,Object.assign({},cur,{trOn:0.5}))===null,'통과: trOn 0.4→0.5 (하루 ±0.1)');
  C(/이동폭/.test(T.limitWhy(cur,Object.assign({},cur,{trOn:0.8}))||''),'걸림: trOn 0.4→0.8');
  C(T.limitWhy(cur,Object.assign({},cur,{trBk:0.2}))===null,'통과: trBk 0.15→0.2 (하루 ±0.05)');
  C(/이동폭/.test(T.limitWhy(cur,Object.assign({},cur,{trBk:0.35}))||''),'걸림: trBk 0.15→0.35');
  /* 값 개수 */
  C(T.limitWhy(cur,Object.assign({},cur,{mb:4,os:20,pr:15}))===null,'통과: 값 3개까지');
  C(/3개/.test(T.limitWhy(cur,Object.assign({},cur,{mb:4,os:20,pr:15,pk:4}))||''),'걸림: 값 4개');
  /* 불리언은 하루 1개 */
  C(T.limitWhy(cur,Object.assign({},cur,{stk:true}))===null,'통과: 불리언 1개');
  C(/켜기·끄기/.test(T.limitWhy(cur,Object.assign({},cur,{stk:true,rf:true}))||''),'걸림: 불리언 2개');
  /* 끄기·켜기도 불리언 묶음 */
  C(T.limitWhy(cur,Object.assign({},cur,{trOn:0,trBk:0}))===null,'통과: 추적 끄기(trOn·trBk 두 값이 한 묶음)');
  C(/켜기·끄기/.test(T.limitWhy(cur,Object.assign({},cur,{trOn:0,trBk:0,stk:true}))||''),'걸림: 추적 끄기 + 불리언 1개 = 묶음 2개');
  C(/켜기·끄기/.test(T.limitWhy(cur,Object.assign({},cur,{tp:0.5,stk:true}))||''),'걸림: 익절 켜기 + 불리언');
  C(/아래끝/.test(T.limitWhy(cur,Object.assign({},cur,{tp:3}))||''),'걸림: 익절을 켤 때는 아래끝 0.5로만');
  /* 범주형 */
  C(/주 1회/.test(T.limitWhy(cur,Object.assign({},cur,{sm:'any'}))||''),'걸림: sm은 하루에 안 바꿈');
  C(/주 1회/.test(T.limitWhy(cur,Object.assign({},cur,{tl:'D'}))||''),'걸림: tl은 하루에 안 바꿈');
  C(T.limitWhy(cur,Object.assign({},cur,{arbm:'exit'}))===null,'통과: arbm 한 칸 (trade→exit)');
  C(/한 칸/.test(T.limitWhy(cur,Object.assign({},cur,{arbm:'skip'}))||''),'걸림: arbm 두 칸 (trade→skip)');
  /* 후보에 아예 안 들어가는지 */
  const nb=T.neighbors(cur,['mb','trOn','trBk','stk']);
  C(nb.every(x=>T.limitWhy(cur,x.cfg)===null),'후보는 모두 하루 이동폭 안');
  C(nb.every(x=>{const ch=Object.keys(T.KNOBS).filter(k=>x.cfg[k]!==cur[k]);
    return ch.length===1||(ch.length===2&&ch.every(k=>k==='trOn'||k==='trBk'))}),'후보는 값 하나씩만 바꾼다(추적 켜기·끄기만 두 값 한 묶음)');
  /* 추적 켜기·끄기는 두 값을 함께 움직인다 — 한쪽만 0이면 2.3 제약에 걸려 영영 못 켠다 */
  const off=T.neighbors(Object.assign({},cur,{trOn:0,trBk:0}),['trOn']);
  C(off.length===1&&off[0].cfg.trOn===0.3&&off[0].cfg.trBk===0.15,`끔에서 켜면 둘 다 아래끝 (trOn ${off[0]&&off[0].cfg.trOn} / trBk ${off[0]&&off[0].cfg.trBk})`);
  C(T.constraints(off[0].cfg)===null&&T.limitWhy(Object.assign({},cur,{trOn:0,trBk:0}),off[0].cfg)===null,'켜기 후보는 제약·이동폭을 지난다');
  const offNb=T.neighbors(cur,['trBk']).filter(x=>x.to===0);
  C(offNb.length===1&&offNb[0].cfg.trOn===0&&offNb[0].cfg.trBk===0,'끄기도 둘 다 0으로');
  C(!T.neighbors(cur,['trBk']).some(x=>x.to<0.15&&x.to!==0),'trBk는 0.15 아래로 내려가지 않는다(0=끔만)');
  C(T.step({trBk:0.15},'trBk',-1)===0,'trBk 아래끝에서 한 칸 더 내리면 끔(0)');
  C(T.step({trOn:1.2},'trOn',1)===null,'trOn 위끝에서는 더 못 올린다');
  C(T.step({mb:8},'mb',1)===null&&T.step({mb:1},'mb',-1)===null,'mb 범위 끝에서는 더 못 움직인다');
  /* 함께 지키는 제약 */
  C(T.constraints(cur)===null,'통과: 지금 값은 제약을 지킨다');
  C(/구간/.test(T.constraints(Object.assign({},cur,{os:70}))||''),'걸림: os ≥ ob−19');
  C(/손절/.test(T.constraints(Object.assign({},cur,{sl:9}))||''),'걸림: 손절이 청산보다 뒤 (20배)');
  C(/trBk > 0.6/.test(T.constraints(Object.assign({},cur,{trOn:0.3,trBk:0.3}))||''),'걸림: trBk > 0.6×trOn');
  /* 추적 기본값 */
  C(T.TRAIL.trOn===0.4&&T.TRAIL.trBk===0.15,'추적 기본값 0.4/0.15 (주군 결정)');
  C(T.KNOBS.trBk.min===0.15,'trBk 아래끝은 0.15');
}

/* ===================== 3. 표본 관문 ① 전체 거래 수 · 낙폭 (3.3) ===================== */
{
  C(T.gateSample(ST({n:10,mddPct:10}))===null,'통과: 거래 10건');
  C(/거래 수/.test(T.gateSample(ST({n:9}))||''),'걸림 ①: 거래 9건 < 10건');
  C(/낙폭/.test(T.gateSample(ST({n:40,mddPct:41}))||''),'걸림: 낙폭 41% > 40%');
  C(T.gateSample(ST({n:40,mddPct:40}))===null,'통과: 낙폭 40%는 경계라 통과');
  C(/20건/.test(T.gateSample(ST({n:15}),20)||''),'문턱을 20건으로 올리면 15건은 걸린다');
}

/* ===================== 4. 표본 관문 ② 구간별 거래 수 · 장세 관문 (3.4) ===================== */
{
  const good={n:20,ret:10,mddPct:10,wr:0.5},bad2={n:20,ret:-10,mddPct:10,wr:0.4},few={n:7,ret:50,mddPct:1,wr:0.9};
  let g=T.gateSeg({상승:good,하락:good,횡보:good},5);
  C(g.verdict==='pass','통과: 세 구간 모두 좋으면 pass');
  C(g.ok.length===3&&typeof g.scoreSeg==='number','세 구간이 모두 판정됨 · 섞은 점수가 나온다');
  C(near(g.scoreSeg,0.5*5+0.5*g.minSeg,2e-4),'scoreSeg = 0.5×전체 + 0.5×가장 나쁜 구간');
  /* ① 한 구간만 좋고 다른 구간이 음수면 버린다 */
  g=T.gateSeg({상승:bad2,하락:good,횡보:good},5);
  C(g.verdict==='reject'&&/상승/.test(g.reason),`걸림: 한 구간 점수가 음수면 버린다 (${g.reason})`);
  /* ② 판정 가능한 구간이 하나뿐이면 보류 */
  g=T.gateSeg({상승:good,하락:few,횡보:few},5);
  C(g.verdict==='hold'&&/보류/.test(g.reason),`걸림 ②: 판정 가능한 구간이 1개면 보류 (${g.reason})`);
  C(g.hold.length===2,'거래가 모자란 구간은 판정 불가로 빠진다');
  g=T.gateSeg({상승:good,하락:good,횡보:few},5);
  C(g.verdict==='pass','통과: 두 구간만 판정돼도 pass');
  C(T.MIN_SEG_N===8,'구간별 최소 거래 수는 8건');
  /* 구간 나누기는 ab_trail 것을 그대로 쓴다 */
  const mk=(f,N)=>{const a=[];for(let i=0;i<N;i++){const p=f(i);a.push({time:i*900,open:p,high:p,low:p,close:p,volume:1})}return a};
  const up=AB.segments(mk(i=>100*Math.pow(1.0012,i),192),900,1,5);
  C(up.every(s=>s.label==='상승'),'장세 구간 나누기는 ab_trail.segments 그대로');
}

/* ===================== 5. 표본 관문 ③ 바뀐 거래 수 ④ 한 거래 쏠림 (3.5) ===================== */
{
  const mk=(t,why,net)=>({t,xt:t+900,why:why||'신호 반전',net:net==null?1:net,side:1,ep:100,xp:101,margin:100});
  const A=[];for(let i=0;i<20;i++)A.push(mk(i*3600,'신호 반전',1));
  /* ③ 거의 안 바뀐 짝 — dn이 모자라 걸린다 */
  const B1=A.map((x,i)=>i<2?mk(x.t,'강제청산',-50):x);
  const d1=T.deltaTrades(A,B1,900);
  C(d1.dn===2,`바뀐 거래를 2건으로 센다 (${d1.dn})`);
  C(/바뀐 거래/.test(T.gateDelta(d1,20)||''),`걸림 ③: 바뀐 거래 2건 < 8건 (${T.gateDelta(d1,20)})`);
  /* 통과하는 짝 — 10건이 바뀌고 쏠림도 없다 */
  const B2=A.map((x,i)=>i<10?mk(x.t,'추적청산',2):x);
  const d2=T.deltaTrades(A,B2,900);
  C(d2.dn===10&&T.gateDelta(d2,20)===null,`통과: 바뀐 거래 10건 · 쏠림 ${Math.round(d2.topShare*100)}%`);
  /* ③-2 비율로 걸리는 짝 — 전체가 많으면 8건으로는 모자라다 */
  const A2=[];for(let i=0;i<100;i++)A2.push(mk(i*3600,'신호 반전',1));
  const B3=A2.map((x,i)=>i<8?mk(x.t,'추적청산',2):x);
  const d3=T.deltaTrades(A2,B3,900);
  C(d3.dn===8&&/20%/.test(T.gateDelta(d3,100)||''),`걸림 ③-2: 8건은 전체 100건의 20%에 못 미친다 (${T.gateDelta(d3,100)})`);
  /* ④ 한 거래 쏠림 */
  const B4=A.map((x,i)=>i===0?mk(x.t,'추적청산',500):(i<10?mk(x.t,'추적청산',1.01):x));
  const d4=T.deltaTrades(A,B4,900);
  C(d4.dn===10,'바뀐 거래 수는 10건인데');
  C(/한 거래가/.test(T.gateDelta(d4,20)||''),`걸림 ④: 한 거래가 달라진 손익의 절반을 넘음 (${T.gateDelta(d4,20)})`);
  C(T.MIN_DN===8&&T.DN_RATIO===0.2&&T.TOP_SHARE===0.5,'문턱은 dn≥8 · 20% · 쏠림 50%');
  /* 짝이 아예 없는 거래도 센다 */
  const d5=T.deltaTrades(A,A.slice(0,15),900);
  C(d5.dn===5,'짝이 없는 거래(사라진 5건)도 바뀐 거래로 센다');
}

/* ===================== 6. 확인 기간 · 나아짐 문턱 ===================== */
{
  C(T.gateOos({sum:1})===null,'통과: 확인 기간 손익 +1');
  C(/확인 기간/.test(T.gateOos({sum:0})||''),'걸림: 확인 기간 손익 0');
  C(/확인 기간/.test(T.gateOos({sum:-1})||''),'걸림: 확인 기간 손익 −1');
  /* score_new ≥ score_cur × 1.15 + 0.5 */
  C(T.gateImprove(1.65,1)===null,'통과: 1 → 1.65 (= 1×1.15+0.5)');
  C(/필요/.test(T.gateImprove(1.64,1)||''),`걸림: 1 → 1.64는 문턱 미달 (${T.gateImprove(1.64,1)})`);
  C(T.gateImprove(0.5,0)===null,'통과: 0 → 0.5');
  C(/필요/.test(T.gateImprove(0.49,0)||''),'걸림: 0 → 0.49');
  C(T.gateImprove(-0.6,-1)===null,'통과: −1 → −0.6 (−1×1.15+0.5 = −0.65)');
}

/* ===================== 7. 그날 고를 값 — 늘 같은 차례 ===================== */
{
  const cur={mb:3,os:25,ob:75,pr:14,ps:14,pk:3,pd:3,xm:0,late:2,lev:20,tp:0,sl:0,trOn:0.4,trBk:0.15,
    rf:false,t50:false,t200:false,stk:false,stkx:true,xe:false,arb:true,spk:true,sm:'zone',tl:'K',arbm:'trade'};
  const k1=T.pickKeys(cur,{},0),k2=T.pickKeys(cur,{},0);
  C(J(k1)===J(k2),'같은 입력이면 고르는 값도 같다');
  C(k1.length===3,'하루에 값 3개');
  C(k1.every(k=>!T.KNOBS[k].weekly),'주 1회 값(sm·tl)은 하루 후보에 안 들어간다');
  const k3=T.pickKeys(cur,{touched:{trOn:0,trBk:0}},3);
  C(!k3.includes('trOn')&&!k3.includes('trBk'),'지난 7일 안에 건드린 값은 쉰다');
  const k4=T.pickKeys(cur,{touched:{trOn:0,trBk:0}},7);
  C(k4.includes('trOn'),'7일이 지나면 다시 후보가 된다');
  const k5=T.pickKeys(cur,{sens:{pd:9}},0);
  C(k5[0]==='pd','민감도가 큰 값을 먼저 고른다');
}

/* ===================== 8. 한 판 돌리기 — 같은 입력이면 같은 추천 ===================== */
function synth(N,t0,span){const a=[];let t=t0;for(let i=0;i<N;i++){
  const o=45000+900*Math.sin(i/9)+300*Math.sin(i/2.3)+2*i,c=45000+900*Math.sin((i+1)/9)+300*Math.sin((i+1)/2.3)+2*(i+1);
  a.push({time:t,open:o,high:Math.max(o,c)+40,low:Math.min(o,c)-40,close:c,volume:100+40*Math.sin(i/3)});t+=span}return a}
{
  const arr=synth(1400,Date.UTC(2026,0,1)/1000,900);
  const cur={sm:'zone',tl:'K',pr:14,ps:14,pk:3,pd:3,mb:3,os:25,ob:75,rf:false,t50:false,t200:false,msc:0,
    stk:false,stkx:true,xe:false,xm:0,arb:true,spk:true,arbm:'trade',ib:false,ibm:1,late:2,
    trOn:T.TRAIL.trOn,trBk:T.TRAIL.trBk,lev:20,tp:0,sl:0,fee:0.055,tf:'15m'};
  const o={arr,cur,day:0,N:5,M:2,margin:100,gaps:null,keys:['mb','trOn']};
  const a=T.run(o),b=T.run(o);
  C(J(a.rows)===J(b.rows)&&J(a.reco)===J(b.reco),'같은 입력이면 추천이 글자까지 같다');
  C(T.toJson(a)===T.toJson(b),'JSON으로 내놔도 같다');
  C(a.rows.length>0,`후보가 생긴다 (${a.rows.length}개)`);
  C(a.rows.every(r=>r.gate===null||typeof r.why==='string'),'버려진 후보에는 까닭이 적힌다');
  C(a.reco===null||Object.keys(a.reco.diff).length<=3,'추천이 나와도 바뀌는 값은 3개 이하');
  C(a.reco===null||T.limitWhy(cur,a.reco.cfg)===null,'추천은 하루 이동폭을 지킨다');
  C(typeof a.curScore.score==='number','지금 값 점수를 함께 낸다');
  C(a.win.N.from<a.win.M.from,'고르는 창(N)이 확인 창(M)보다 앞이다');
  /* 평가 창 시작을 late만큼 더 데운다 */
  const w=T.window_(arr,900,arr[300].time,arr[500].time,2);
  C(w.from===arr[303].time,'평가 창 시작을 late+1봉만큼 더 데운다 (창 밖 묵은 신호 방지)');
  const w0=T.window_(arr,900,arr[300].time,arr[500].time,0);
  C(w0.from===arr[301].time,'late=0이면 1봉만 더 데운다');
}

/* ===================== 9. 규칙 지키기 ===================== */
{
  const src=fs.readFileSync(__dirname+'/../tools/tuner.js','utf8');
  const code=src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
  C(!/Date\.now\(/.test(code),'tuner.js는 Date.now()를 부르지 않는다');
  C(!/Math\.random\(/.test(code),'tuner.js는 Math.random()을 부르지 않는다 (늘 같은 추천)');
  C(!/document\.|window\.|localStorage|fetch\(/.test(code),'tuner.js는 DOM·저장소·fetch를 쓰지 않는다');
  C(!/api\.bybit|supabase|http/i.test(code),'tuner.js에 바깥 주소가 없다');
  C(!/writeFileSync|appendFileSync/.test(code),'tuner.js는 스스로 파일을 쓰지 않는다 (추천만 돌려준다)');
  C(/require\(path\.join\(__dirname,'replay\.js'\)\)/.test(code),'되돌려 보기 묶음을 통해서만 엔진을 쓴다');
}

console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0);
