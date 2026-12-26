/* node test/sig.test.js — 신호·지표 모듈 시험.
   핵심은 "semi 비교 시험": btc-pon semi 원본(test/semi_ref.js)과 lux_sig.js에 같은 캔들을 넣어
   sideAt·arbBlock·exitAt(checkPos)·exitBar(stkExit/xeExit)가 한 자리도 다르지 않은지 본다. */
const G=require('../lux_sig.js'),Rf=require('./semi_ref.js');
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
let cmp=0;const eq=(a,b)=>Object.is(a,b);
const J=o=>JSON.stringify(o);

/* ===================== 1. 지표값 ===================== */
{ // sma
  T(J(G.sma([1,2,3,4],2))===J([null,1.5,2.5,3.5]),'sma(2)');
  T(J(G.sma([1,2],3))===J([null,null]),'sma: 길이 부족이면 null');
  T(G.sma([1,null,3,4],2)[2]===null,'sma: 창 안에 null이 있으면 null');
  // rsi
  const up=[];for(let i=0;i<20;i++)up.push(100+i);
  T(G.rsi(up,14)[14]===100&&G.rsi(up,14)[13]===null,'rsi: 계속 오르면 100, n 앞은 null');
  const dn=up.slice().reverse();T(G.rsi(dn,14)[14]===0,'rsi: 계속 내리면 0');
  const alt=[];for(let i=0;i<20;i++)alt.push(100+(i%2));
  T(Math.abs(G.rsi(alt,14)[14]-50)<1e-9,'rsi: 오르내림이 같으면 50');
  T(J(G.rsi([1,2,3],5))===J([null,null,null]),'rsi: 길이 ≤ n이면 모두 null');
  // stoch
  T(J(G.stoch([10,20,30],3))===J([null,null,100]),'stoch: 마지막이 최고면 100');
  T(J(G.stoch([30,20,10],3))===J([null,null,0]),'stoch: 마지막이 최저면 0');
  T(G.stoch([5,5,5],3)[2]===50,'stoch: 최고=최저면 50');
  T(G.stoch([null,20,30],3)[2]===null,'stoch: 창 안에 null이 있으면 null');
  T(G.stoch([10,20,40,30],3)[3]===50,'stoch: (30-20)/(40-20)*100 = 50');
  // ema
  T(J(G.ema([2,4],1))===J([2,4]),'ema(1)은 값 그대로');
  T(J(G.ema([10,20,30],3))===J([10,15,22.5]),'ema(3): k=0.5');
  T(G.ema([7],5)[0]===7,'ema: 첫 값은 그대로(null 아님)');
  // atr
  const a1=[{open:100,high:110,low:90,close:105}];
  T(G.atr(1,a1)[0]===20,'atr: 첫 봉은 시가 기준 TR');
  const a2=a1.concat([{open:105,high:130,low:100,close:115}]);
  T(G.atr(2,a2)[1]===25,'atr(2): (20+30)/2 = 25');
  T(G.atr(14,[])[0]===undefined&&G.atr(14,[]).length===0,'atr: 봉이 없으면 빈 배열');
}

/* ===================== 2. 프리셋 (계획서 5.8 · 대표 결정 2026-12-20) ===================== */
/* 프리셋은 **신호 조건만** 담는다. lev·tp·sl·mg 는 회원 주문값이라 프리셋에서 뺐다.
   조건만 남기니 서로 다른 것은 10개뿐이라 겹치는 넷(ma15m·t1h10·t1h20·ma1h)을 지우고 ALIAS로 바꿔 읽는다. */
{const tbl={        /* tf, sm, t200, arb, spk, stk, xe, xm, ib, arbm, trOn, trBk */
  srv:        ['15m','both',false,true ,true ,false,false, 0,true ,'skip' ,0  ,0   ],
  srv_stk:    ['15m','both',false,true ,true ,true ,false, 0,true ,'skip' ,0  ,0   ],
  t15:        ['15m','any' ,true ,false,false,false,false,10,false,'trade',0  ,0   ],
  t15_tr:     ['15m','any' ,true ,false,false,false,false,10,false,'trade',0.3,0.15],
  t15_stk:    ['15m','any' ,false,false,false,true ,false,10,false,'trade',0  ,0   ],
  t15_stk_xe: ['15m','any' ,false,false,false,true ,true ,10,false,'trade',0  ,0   ],
  t1h:        ['1h' ,'any' ,true ,false,false,false,false,10,false,'trade',0  ,0   ],
  t1h_tr:     ['1h' ,'any' ,true ,false,false,false,false,10,false,'trade',0.3,0.15],
  t1h_stk:    ['1h' ,'any' ,false,false,false,true ,false,10,false,'trade',0  ,0   ],
  t1h_stk_xe: ['1h' ,'any' ,false,false,false,true ,true ,10,false,'trade',0  ,0   ]};
 T(Object.keys(G.PRESETS).length===10,`프리셋 10개 (${Object.keys(G.PRESETS).length})`);
 T(J(Object.keys(G.PRESETS))===J(Object.keys(tbl)),'프리셋 이름·차례가 표와 같음');
 T(G.DEFAULT==='srv','기본 프리셋은 srv');
 T(G.preset('srv').tf==='15m'&&G.preset('srv').sm==='both'&&G.preset('srv').arb===true,'srv = 15분·both·심판');
 T(G.preset('없는것').sm===G.preset('srv').sm,'모르는 이름이면 기본(srv)');
 /* 프리셋에 주문값이 남아 있으면 안 된다 */
 for(const k of Object.keys(G.PRESETS)){const p=G.PRESETS[k];
  T(!('lev' in p)&&!('tp' in p)&&!('sl' in p)&&!('mg' in p),`프리셋 ${k}에 lev·tp·sl·mg 가 없다`)}
 for(const k in tbl){const p=G.PRESETS[k],v=tbl[k];
  T(p.tf===v[0]&&p.sm===v[1]&&p.t200===v[2]&&p.arb===v[3]&&p.spk===v[4]&&p.stk===v[5]&&p.xe===v[6]&&p.xm===v[7]&&p.ib===v[8],`프리셋 ${k}이 5.8 표와 같음`);
  T(p.arbm===v[9],`프리셋 ${k}의 arbm은 ${v[9]} (${p.arbm})`);
  T(p.trOn===v[10]&&p.trBk===v[11],`프리셋 ${k}의 추적 trOn·trBk = ${v[10]}/${v[11]} (${p.trOn}/${p.trBk})`);
  T(p.tl==='K'&&p.pr===14&&p.ps===14&&p.pk===3&&p.pd===3&&p.mb===3&&p.os===25&&p.ob===75&&p.rf===false&&p.t50===false&&p.stkx===true&&p.fee===0.055,`프리셋 ${k} 공통값`);
  T(p.ibm===1&&p.late===2,`프리셋 ${k}의 ibm=1·late=2`);}
 // semi 프로필에서 추적이 켜진 것은 t15_tr·t1h_tr 둘뿐이다
 const trOnKeys=Object.keys(G.PRESETS).filter(k=>G.PRESETS[k].trOn>0&&G.PRESETS[k].trBk>0);
 T(J(trOnKeys)===J(['t15_tr','t1h_tr']),`추적이 켜진 프리셋은 t15_tr·t1h_tr 둘뿐 (${J(trOnKeys)})`);
 // t15_tr·t1h_tr은 추적 값만 빼면 t15·t1h와 같다
 for(const [a,b] of [['t15_tr','t15'],['t1h_tr','t1h']]){
  const x=G.preset(a),y=G.preset(b);delete x.trOn;delete x.trBk;delete y.trOn;delete y.trBk;
  T(J(x)===J(y),`${a}는 추적 값만 빼면 ${b}와 같음`);}
 // arbm은 srv·srv_stk만 skip
 const skipKeys=Object.keys(G.PRESETS).filter(k=>G.PRESETS[k].arbm==='skip');
 T(J(skipKeys)===J(['srv','srv_stk']),`arbm='skip'은 srv·srv_stk 둘뿐 (${J(skipKeys)})`);
 /* 옛 이름 넷을 새 이름으로 바꿔 읽는다 — 조건이 글자까지 같아야 한다 */
 for(const [a,b] of [['ma15m','t15'],['t1h10','t1h'],['t1h20','t1h'],['ma1h','t1h']]){
  T(G.preName(a)===b,`옛 이름 ${a} → ${b}`);
  T(J(G.preset(a))===J(G.preset(b)),`preset('${a}') 는 ${b} 조건과 글자까지 같음`);
  T(G.known(a)===true&&!(a in G.PRESETS),`${a} 는 아는 이름이지만 프리셋 목록에는 없다`);}
 T(G.known('zzz')===false&&G.preName('zzz')==='srv','모르는 이름은 known false · 기본(srv)으로 읽는다');
 T(G.known(null)===false&&G.known(undefined)===false&&J(G.preset(null))===J(G.preset('srv')),'null·undefined 도 안 깨지고 기본으로');
 /* 지운 프리셋의 주문값은 **옮겨 담기용 표**로 남아 있다 */
 const leg={srv:[20,3,3],srv_stk:[20,3,3],t15:[1,0,0],t15_tr:[1,0,0],t15_stk:[1,0,0],t15_stk_xe:[1,0,0],
   t1h:[1,0,0],t1h_tr:[1,0,0],t1h_stk:[1,0,0],t1h_stk_xe:[1,0,0],
   t1h10:[10,3,3],t1h20:[20,3,3],ma15m:[5,0,8],ma1h:[5,0,8]};
 for(const k in leg){const o=G.ordOf(k);
  T(o.lev===leg[k][0]&&o.tp===leg[k][1]&&o.sl===leg[k][2]&&o.mg===1000,`옛 주문값 ${k} = ${leg[k].join('·')}배/익절/손절`)}
 T(J(G.ordOf('zzz'))===J(G.ordOf('srv'))&&J(G.ORD)===J(G.ordOf('srv')),'모르는 이름의 주문값·기본 주문값은 srv 것');
 {const a=G.ordOf('srv');a.lev=99;T(G.ordOf('srv').lev===20,'ordOf 는 복사본 — 고쳐도 표가 안 바뀐다')}
}

/* ===================== 3. 캔들 만들기 (씨앗 고정) ===================== */
function mkCandles(N){
  let sd=20261219>>>0;const rnd=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
  const arr=[];let p=60000,t=1700000000;
  for(let i=0;i<N;i++){
    const ph=Math.floor(i/150)%4,drift=ph===0?0.0025:ph===1?-0.0025:0;   // 상승·하락·횡보 구간을 섞음
    const o=p;let cl=o*(1+(rnd()-0.5)*0.012+drift);
    if(rnd()<0.012)cl=o*(1+(rnd()<0.5?1:-1)*(0.02+rnd()*0.03));           // 급등·급락
    const hi=Math.max(o,cl)*(1+rnd()*0.006),lo=Math.min(o,cl)*(1-rnd()*0.006);
    let v=50+rnd()*100;if(rnd()<0.06)v*=4;                                 // 거래량 급증
    arr.push({time:t+i*900,open:o,high:hi,low:lo,close:cl,volume:v});p=cl;
  }
  return arr;
}
const CAN=mkCandles(2200);
T(CAN.length===2200,`시험 캔들 ${CAN.length}개`);

/* ===================== 4. semi 비교 — sideAt / arbBlock / sig·blk ===================== */
let sideCmp=0,arbCmp=0,sigCmp=0;
for(const k of Object.keys(G.PRESETS)){
  const cfg=G.preset(k),b=G.build(CAN,cfg),r=Rf.sigCore(CAN,cfg);
  // 지표 배열이 통째로 같은지
  let ibad=null;
  for(let i=0;i<CAN.length;i++)for(const key of ['R','S','K','D','E20','E50','E200','Ln','AT'])
    if(!eq(b[key][i],r[key][i])&&ibad==null)ibad=`${key}[${i}] ${b[key][i]} vs ${r[key][i]}`;
  T(ibad==null,`[${k}] 지표 배열이 semi와 같음 ${ibad||''}`);
  // sideAt
  let sbad=null;
  for(let i=0;i<b.n;i++){const x=b.sideAt(i),y=r.sideAt(i);sideCmp++;if(x!==y&&sbad==null)sbad=`봉 ${i}: lux ${x} / semi ${y}`}
  T(sbad==null,`[${k}] 모든 봉의 sideAt이 semi와 같음 ${sbad||''}`);
  // arbBlock (롱·숏 두 방향 모두)
  let abad=null;
  for(let i=0;i<b.n;i++)for(const sd of [1,-1]){const x=b.arbBlock(i,sd),y=r.arbBlock(i,sd);arbCmp++;
    if(x!==y&&abad==null)abad=`봉 ${i} ${sd>0?'롱':'숏'}: lux ${x} / semi ${y}`}
  T(abad==null,`[${k}] arbBlock 차단 까닭이 semi와 같음 ${abad||''}`);
  // sig·blk 목록
  sigCmp+=b.sig.length+b.blk.length;
  T(J(b.sig)===J(r.sig),`[${k}] 진입 신호 목록이 semi와 같음 (${b.sig.length}건)`);
  T(J(b.blk)===J(r.blk),`[${k}] 차단 목록이 semi와 같음 (${b.blk.length}건)`);
  // 배열 필터
  const st=G.stkOf(CAN),st2=Rf.stkOf(CAN,cfg);T(eq(st,st2),`[${k}] stkOf가 semi와 같음 (${st})`);
  for(const sd of [1,-1])T(G.gate(sd,st,cfg)===Rf.stkGate(sd,{},cfg,CAN),`[${k}] gate(${sd>0?'롱':'숏'})가 stkGate와 같음`);
}
{ // 심판이 실제로 여러 까닭으로 막았는지(시험 캔들이 쓸 만한지)
  const b=G.build(CAN,G.preset('srv')),ws={};b.blk.forEach(x=>ws[x.why]=(ws[x.why]||0)+1);
  T(Object.keys(ws).length>=4,`srv 심판 차단 까닭 ${Object.keys(ws).length}가지: ${J(ws)}`);
  T(b.sig.length>0&&b.sig.some(x=>x.side>0)&&b.sig.some(x=>x.side<0),`srv 진입 신호 롱·숏 모두 나옴 (${b.sig.length}건)`);
}

/* ===================== 4-2. 꺾임 폭이 정확히 cfg.mb(=3.0)인 경계 봉 ===================== */
/* 식의 `(Ln[i]-Ln[i-1])>=cfg.mb`를 `>`로 바꾸면 반드시 실패하도록 만든 시험이다.
   K는 종가 → RSI → 스토캐스틱 → SMA를 거쳐 나와 거꾸로 맞출 수 없으므로,
   씨앗 고정 난수로 종가를 만든 뒤 끝에서 둘째 봉의 종가만 이분법 + ULP 훑기로 움직여
   Ln[i]-Ln[i-1]이 double 연산으로 **정확히 3**이 되는 값을 한 번 찾아 아래에 박아 두었다.
     롱  종가 61231.742802979      → Ln 50.376181559917484 → 53.376181559917484 (차 정확히 3)
     숏  종가 59359.088695993436   → Ln 58.58354547607542  → 55.58354547607542 (차 정확히 3)
   종가를 한 자리라도 고치면 경계가 깨진다. 고치지 말 것. */
const MBC_L=[59803.54895442724,59474.62271663314,59550.65452995158,59389.98294034811,59250.691868778165,58797.13507617148,58601.82686281763,58893.8409492547,58744.19736722911,58623.34134091293,58357.6600671911,58370.57118214907,57972.342247137145,57984.59741533713,58393.487349288356,58699.301095365845,58361.500575234306,58489.73046476265,58084.890814316444,57919.58563117272,57698.25278898451,57840.89900773003,58253.572341843465,57991.39593011084,58431.4520038203,58770.3839869377,58940.19786313309,59387.897623869394,59255.44720938938,59333.53066014028,59092.84825591323,59334.765110653585,59579.35622491966,59250.3774859039,59524.75864566009,59816.09875961139,59974.3672010099,60395.198952030354,60336.21391844977,60801.565375274935,60604.99890864811,60312.63559553937,60034.53840009226,61231.742802979,60471.05231275317];
const MBC_S=[59757.41471350193,60148.44438251646,60317.89328834489,60550.80867067173,60755.808370623046,60566.66108678959,60899.826046502785,60615.761488034805,60383.49834971324,60139.842585664956,60577.43864685849,60671.569707147646,61101.42035746229,61089.51984704624,61214.84909611854,60755.99457669928,60414.98822807335,60659.04953309266,60215.47240072074,60081.861005560655,60145.67041422962,60495.710198516426,60821.96160560701,60653.35765411026,60572.76272195534,60163.73360991899,60032.858687451386,60376.1673026201,60800.08806071029,60348.36412126292,60235.977415750815,60255.92635747973,60069.758491124514,60514.01542677551,60528.59333709907,60417.240559167534,60369.095234789886,59896.16742675139,59447.24047452583,59745.80162892349,59714.99121861828,60082.438907819596,60393.25892539525,59359.088695993436,60927.77782899528];
/* 종가만으로 봉을 만든다 — 고가·저가·거래량은 꺾임 판정에 안 쓰이지만 말이 되게 채운다. */
const mkMB=CL=>CL.map((cl,k)=>{const o=k?CL[k-1]:CL[0];
  return{time:1700000000+k*900,open:o,high:Math.max(o,cl)*1.001,low:Math.min(o,cl)*0.999,close:cl,volume:100}});
/* srv에서 심판·배열 필터만 끈 설정(mb=3, t200·rf·t50 꺼짐) — 꺾임 조건만 남긴다. */
const cfgMB=sm=>Object.assign({},G.preset('srv'),{sm,arb:false,stk:false});
for(const [nm,CL,side] of [['롱(위로 꺾임)',MBC_L,1],['숏(아래로 꺾임)',MBC_S,-1]]){
  const arr=mkMB(CL),i=CL.length-2;
  const b0=G.build(arr,cfgMB('any')),dv=side>0?b0.Ln[i]-b0.Ln[i-1]:b0.Ln[i-1]-b0.Ln[i];
  T(dv===3,`[경계 ${nm}] 꺾임 폭이 double로 정확히 3 (${dv}, 3과의 차 ${dv-3})`);
  T(side>0?b0.Ln[i-1]<=b0.Ln[i-2]:b0.Ln[i-1]>=b0.Ln[i-2],
    `[경계 ${nm}] 직전 봉이 ${side>0?'저점':'고점'} (Ln[i-2] ${b0.Ln[i-2]} / Ln[i-1] ${b0.Ln[i-1]})`);
  for(const sm of ['any','both']){
    const cfg=cfgMB(sm);
    const b=G.build(arr,cfg),r=Rf.sigCore(arr,cfg);
    // 폭이 딱 mb면 `>=`라서 신호가 나와야 한다 — lux와 semi 둘 다
    T(b.sideAt(i)===side,`[경계 ${nm}·${sm}] 폭 = mb이면 LuxSig가 신호 ${side}를 냄 (${b.sideAt(i)})`);
    T(r.sideAt(i)===side,`[경계 ${nm}·${sm}] 폭 = mb이면 semi 원본도 신호 ${side}를 냄 (${r.sideAt(i)})`);
    T(b.sig.some(x=>x.i===i&&x.side===side)&&J(b.sig)===J(r.sig),`[경계 ${nm}·${sm}] 진입 신호 목록에 들어가고 semi와 같음`);
    // `>` 로 바꾼 것과 같은 효과: mb를 1e-9만 올리면 신호가 사라져야 한다
    const cfgU=Object.assign({},cfg,{mb:3+1e-9});
    const bu=G.build(arr,cfgU),ru=Rf.sigCore(arr,cfgU);
    T(bu.sideAt(i)===0,`[경계 ${nm}·${sm}] mb를 3+1e-9로 올리면 LuxSig 신호가 사라짐 (${bu.sideAt(i)})`);
    T(ru.sideAt(i)===0,`[경계 ${nm}·${sm}] mb를 3+1e-9로 올리면 semi 원본도 사라짐 (${ru.sideAt(i)})`);
    T(!bu.sig.some(x=>x.i===i),`[경계 ${nm}·${sm}] mb를 올리면 진입 신호 목록에서도 빠짐`);
    // 반대로 아주 조금 내리면 그대로 남아 있어야 한다
    const bd=G.build(arr,Object.assign({},cfg,{mb:3-1e-9}));
    T(bd.sideAt(i)===side,`[경계 ${nm}·${sm}] mb를 3-1e-9로 내리면 신호는 그대로 (${bd.sideAt(i)})`);
  }
  // 신호 상태 줄도 이 봉을 "통과"로 적어야 한다
  {const cfg=cfgMB('any'),L=G.explain(side,G.build(arr,cfg),i,cfg),t=L.find(x=>/꺾임/.test(x.label));
   T(t&&t.ok===true&&/≥ 3/.test(t.label),`[경계 ${nm}] explain의 꺾임 줄이 통과로 적힘 (${t?t.label:'-'})`);
   const cfgU=Object.assign({},cfg,{mb:3+1e-9}),LU=G.explain(side,G.build(arr,cfgU),i,cfgU),tu=LU.find(x=>/꺾임/.test(x.label));
   T(tu&&tu.ok===false,`[경계 ${nm}] mb를 올리면 explain의 꺾임 줄이 못 미침으로 바뀜`);}
}

/* ===================== 4-3. preSide — 봉 진행 중(마지막 봉) 조건 판정 ===================== */
/* semi의 AN.pre/preMg/preBlock/preOk와 같은 식인지. 시점 판단(ibArm)은 아래 4-4에서 따로 본다. */
let preCmp=0,preNz=0;
{let pbad=null;
 for(const k of Object.keys(G.PRESETS)){
  const cfg=G.preset(k);
  for(const cut of [3,40,60,202,700,1400,2200]){
    const arr=CAN.slice(0,cut),L=arr.length-1;
    const b=G.build(arr,cfg),r=Rf.sigCore(arr,cfg),ps=G.preSide(arr,cfg);preCmp++;
    if(ps.side!==b.sideAt(L)&&pbad==null)pbad=`[${k}] 봉수 ${cut}: preSide.side ${ps.side} / build().sideAt(n-1) ${b.sideAt(L)}`;
    if(ps.side!==r.sideAt(L)&&pbad==null)pbad=`[${k}] 봉수 ${cut}: preSide.side ${ps.side} / semi sideAt(n-1) ${r.sideAt(L)}`;
    if(ps.ok!==true&&pbad==null)pbad=`[${k}] 봉수 ${cut}: preOk가 true가 아님`;
    const wantBlk=(ps.side&&cfg.arb)?r.arbBlock(L,ps.side):null;
    if(!eq(ps.blk,wantBlk)&&pbad==null)pbad=`[${k}] 봉수 ${cut}: preBlock ${ps.blk} / semi ${wantBlk}`;
    if(cut>=40){ // 지표가 나오는 구간에서만 꺾임 폭을 견준다
      const want=(cfg.sm==='cross'||cfg.sm==='xany'||cfg.sm==='xturn')?999
        :cfg.sm==='both'?Math.abs(r.K[L]-r.K[L-1]):(ps.side>0?r.Ln[L]-r.Ln[L-1]:r.Ln[L-1]-r.Ln[L]);
      if(!eq(ps.mg,want)&&pbad==null)pbad=`[${k}] 봉수 ${cut}: preMg ${ps.mg} / semi 식 ${want}`;
    }
    // build() 결과를 그대로 넣어도 같아야 한다
    const ps2=G.preSide(b,cfg);
    if(J(ps2)!==J(ps)&&pbad==null)pbad=`[${k}] 봉수 ${cut}: build() 결과를 넣으면 달라짐 ${J(ps2)} / ${J(ps)}`;
  }
 }
 T(pbad==null,`preSide가 semi의 pre/preMg/preBlock와 같음 ${pbad||''}`);
 T(J(G.preSide(CAN.slice(0,2),G.preset('srv')))===J({side:0,mg:0,blk:null,ok:true}),'봉이 2개뿐이면 preSide는 방향 0');
 // 방향이 실제로 나는 봉(진행 중 봉 자리)에서도 같은지 — 롱·숏 둘 다
 let nzL=0,nzS=0,nbad=null;
 for(const k of ['srv','t15','t1h10']){
  const cfg=G.preset(k),bf=G.build(CAN,cfg),got={1:0,'-1':0};
  for(let i=250;i<CAN.length&&(got[1]<6||got[-1]<6);i++){
    const sd=bf.sideAt(i);if(!sd||got[sd]>=6)continue;got[sd]++;sd>0?nzL++:nzS++;
    const arr=CAN.slice(0,i+1),ps=G.preSide(arr,cfg);preCmp++;preNz++;
    if(ps.side!==sd&&nbad==null)nbad=`[${k}] 봉 ${i}: 진행 중 봉으로 넣으면 ${ps.side}, 확정 봉으로는 ${sd}`;
    const wb=cfg.arb?G.build(arr,cfg).arbBlock(i,sd):null;
    if(!eq(ps.blk,wb)&&nbad==null)nbad=`[${k}] 봉 ${i}: preBlock ${ps.blk} / ${wb}`;
  }
 }
 T(nbad==null,`방향이 난 진행 중 봉에서도 preSide가 같음 ${nbad||''}`);
 T(nzL>0&&nzS>0,`진행 중 봉 롱 ${nzL}건·숏 ${nzS}건을 견줌`);
}

/* ===================== 4-4. ibArm — 봉 진행 중 진입 시점 (가짜 시계) ===================== */
/* 벽시계·"같은 방향 유지"가 필요한 부분이라 lux_sig는 조건만 보고, 실제 호출은 2단계 엔진(tick 루프) 몫이다. */
{const bt=1700000000,span=900,cfg={ibm:1};       // 15분 봉, 진행률 문턱 1% = 9초, 끝 3초 금지, 유지 15초
 const st={bar:0,side:0,since:0,done:0};
 let now=bt*1000;
 T(G.ibArm(st,now,bt,span,1,cfg)===null,'ibArm: 방향을 처음 본 호출은 진입하지 않음');
 T(st.bar===bt&&st.side===1&&st.since===now,'ibArm: 첫 호출에 봉·방향·시작 시각을 기억함');
 T(G.ibArm(st,now+5000,bt,span,1,cfg)===null,'ibArm: 5초 — 진행률 문턱(9초) 미만이면 진입 안 함');
 T(G.ibArm(st,now+10000,bt,span,1,cfg)===null,'ibArm: 10초 — 진행률은 넘었어도 같은 방향 유지 15초 미만이면 진입 안 함');
 const arm=G.ibArm(st,now+15000,bt,span,1,cfg);
 T(arm!==null&&arm.sd===1&&arm.bt===bt&&arm.span===span&&arm.el===15&&arm.held===15,`ibArm: 15초 — 통과 ${J(arm)}`);
 T(G.ibArm(st,now+20000,bt,span,1,cfg)===null,'ibArm: 한 봉에 한 번만 진입함(done)');
 // 방향이 바뀌면 유지 시간을 다시 센다
 {const s2={bar:0,side:0,since:0,done:0};
  G.ibArm(s2,now,bt,span,1,cfg);
  T(G.ibArm(s2,now+14000,bt,span,-1,cfg)===null&&s2.side===-1&&s2.since===now+14000,'ibArm: 방향이 바뀌면 유지 시간을 처음부터 다시 셈');
  T(G.ibArm(s2,now+20000,bt,span,-1,cfg)===null,'ibArm: 방향이 바뀐 뒤 6초로는 아직 진입 안 함');
  T(G.ibArm(s2,now+29000,bt,span,-1,cfg)!==null,'ibArm: 바뀐 방향으로 15초를 채우면 진입');}
 // 방향이 없으면 아무것도 안 하고 기억도 지운다
 {const s3={bar:0,side:0,since:0,done:0};G.ibArm(s3,now,bt,span,1,cfg);
  T(G.ibArm(s3,now+1000,bt,span,0,cfg)===null&&s3.side===0&&s3.since===0,'ibArm: 방향 0이면 진입 없음, 기억도 지움');}
 // 봉이 바뀌면 처음부터
 {const s4={bar:0,side:0,since:0,done:0};G.ibArm(s4,now,bt,span,1,cfg);G.ibArm(s4,now+15000,bt,span,1,cfg);
  const bt2=bt+span;
  T(G.ibArm(s4,(bt2)*1000+20000,bt2,span,1,cfg)===null&&s4.bar===bt2&&s4.since===(bt2)*1000+20000,'ibArm: 새 봉이면 방향·유지 시간을 처음부터');
  T(G.ibArm(s4,(bt2)*1000+40000,bt2,span,1,cfg)!==null,'ibArm: 새 봉에서도 조건을 채우면 진입');}
 // 봉 끝 3초 안에는 진입하지 않는다
 {const s5={bar:0,side:0,since:0,done:0};G.ibArm(s5,bt*1000+800000,bt,span,1,cfg);
  T(G.ibArm(s5,bt*1000+898000,bt,span,1,cfg)===null,'ibArm: 봉 끝 3초 안(el>span-3)에는 진입 안 함');
  T(G.ibArm(s5,bt*1000+896000,bt,span,1,cfg)!==null,'ibArm: 끝 4초 전이면 진입');}
 // ibm 자르기: 0·음수는 1로, 100 넘으면 99로
 {const s6={bar:0,side:0,since:0,done:0},c0={ibm:0};G.ibArm(s6,now,bt,span,1,c0);
  T(G.ibArm(s6,now+15000,bt,span,1,c0)!==null,'ibArm: ibm=0은 1%로 봄');
  const s7={bar:0,side:0,since:0,done:0},c9={ibm:150};G.ibArm(s7,now,bt,span,1,c9);
  T(G.ibArm(s7,now+400000,bt,span,1,c9)===null,'ibArm: ibm=150은 99%로 잘라 400초로는 진입 안 함');
  T(G.ibArm(s7,now+892000,bt,span,1,c9)!==null,'ibArm: ibm=99%면 891초를 넘겨야 진입');}
 // 진행률 문턱이 큰 경우(ibm=50)
 {const s8={bar:0,side:0,since:0,done:0},c5={ibm:50};G.ibArm(s8,now,bt,span,1,c5);
  T(G.ibArm(s8,now+200000,bt,span,1,c5)===null,'ibArm: ibm=50%면 450초 전에는 진입 안 함');
  T(G.ibArm(s8,now+460000,bt,span,1,c5)!==null,'ibArm: ibm=50%면 450초를 넘겨야 진입');}
 // 짧은 봉은 유지 시간도 짧다 — min(15초, 봉초×100ms)
 {const sp=60,b1=1700003600,s9={bar:0,side:0,since:0,done:0};G.ibArm(s9,b1*1000,b1,sp,1,cfg);
  T(G.ibArm(s9,b1*1000+5000,b1,sp,1,cfg)===null,'ibArm: 1분 봉은 6초 유지가 필요 — 5초로는 진입 안 함');
  T(G.ibArm(s9,b1*1000+6000,b1,sp,1,cfg)!==null,'ibArm: 1분 봉은 6초를 채우면 진입');}
 T(G.ibArm({bar:0,side:0,since:0,done:0},now,bt,0,1,cfg)===null&&G.ibArm(null,now,bt,span,1,cfg)===null,'ibArm: 봉 길이를 모르거나 기억이 없으면 판정 안 함');
 T(G.preset('srv').ib===true&&G.preset('srv').ibm===1,'srv는 봉 진행 중 진입(ib)이 켜져 있고 문턱 1%');
}

/* ===================== 4-5. decide — 심판이 막았을 때 (cfg.arbm) ===================== */
{T(G.decide(1,null,G.preset('srv'))==='enter','막히지 않으면 진입');
 T(G.decide(0,null,G.preset('srv'))==='skip','방향이 없으면 아무것도 안 함');
 T(G.decide(1,'상승 추세 역행',{arbm:'skip'})==='skip',"arbm='skip'이면 막혔을 때 진입 안 함");
 T(G.decide(-1,'상승 추세 역행',{arbm:'exit'})==='exitOnly',"arbm='exit'이면 반대 포지션만 청산");
 T(G.decide(1,'하방 돌파 직후',{arbm:'trade'})==='enter',"arbm='trade'면 기록만 하고 그대로 매매");
 T(G.decide(1,'하방 돌파 직후',{})==='enter','arbm이 없으면 trade로 봄');
 T(G.decide(1,'하방 돌파 직후',G.preset('srv'))==='skip','srv는 막히면 진입 안 함(skip)');
 T(G.decide(1,'하방 돌파 직후',G.preset('t15'))==='enter','t15는 막혀도 설정대로 매매(trade)');
 // 실제 신호·차단 목록에 걸어 봄
 {const cfg=G.preset('srv'),b=G.build(CAN,cfg);
  T(b.blk.length>0&&b.blk.every(x=>G.decide(x.side,x.why,cfg)==='skip'),`srv 차단 ${b.blk.length}건은 모두 skip`);
  T(b.sig.length>0&&b.sig.every(x=>G.decide(x.side,null,cfg)==='enter'),`srv 신호 ${b.sig.length}건은 모두 enter`);
  const c2=Object.assign({},cfg,{arbm:'trade'});
  T(b.blk.every(x=>G.decide(x.side,x.why,c2)==='enter'),"같은 차단도 arbm='trade'면 모두 enter");}
}

/* ===================== 5. semi 비교 — exitAt vs checkPos ===================== */
let exCmp=0;const seen={};
{let sd=777>>>0;const rnd=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
 let ebad=null;
 for(const k of Object.keys(G.PRESETS)){
  const base=G.preset(k);
  for(let r=0;r<40;r++){
    const cfg=Object.assign({},base,{trOn:[0,1,2][r%3],trBk:[0,0.5,1][r%3]});
    const side=r%2?1:-1,ep=50000+Math.floor(rnd()*50000);
    const noSt=r%5===0;                                        // 익절·손절을 안 건 판 → 강제청산까지 간다
    const lev=noSt?20:(base.lev||1);
    const tp=noSt?0:base.tp>0?ep*(1+side*base.tp/100):(r%4===0?ep*(1+side*0.02):0);
    const sl=noSt?0:base.sl>0?ep*(1-side*base.sl/100):(r%4===1?ep*(1-side*0.02):0);
    const liq=ep*(1-side*(1/Math.max(lev,1)-0.005));          // 지시서 6.7 공식
    const mk=()=>({side,ep,qty:1,m:1000,lev,tp,sl,liq,live:r%7===0?1:0,ext:null,t:CAN[0].time});
    const pA=mk(),pB=mk();
    let px=ep;
    for(let i=0;i<120;i++){
      // 올렸다 내렸다 — 추적·TP·SL·강제청산이 모두 나오도록
      const w=noSt?-side:(i<40?1:i<80?-1:(rnd()<0.5?1:-1));
      px=px*(1+w*(0.002+rnd()*0.004));
      const x=G.exitAt(pA,px,cfg),y=Rf.checkPos({pos:pB},px,cfg);exCmp++;
      const xs=x?x.why+'@'+x.px:'-',ys=y?y.why+'@'+y.px:'-';
      if(x)seen[x.why]=(seen[x.why]||0)+1;
      if(xs!==ys&&ebad==null)ebad=`[${k}] r${r} 틱 ${i} 가격 ${px}: lux ${xs} / semi ${ys}`;
      if(!eq(pA.ext,pB.ext)&&ebad==null)ebad=`[${k}] r${r} 틱 ${i}: ext ${pA.ext} vs ${pB.ext}`;
      if(x)break;
    }
  }
 }
 T(ebad==null,`exitAt의 why·px·ext가 checkPos와 같음 ${ebad||''}`);
 T(seen['강제청산']>0,`강제청산이 나옴 (${seen['강제청산']||0}건)`);
 T(seen['SL']>0,`SL이 나옴 (${seen['SL']||0}건)`);
 T(seen['TP']>0,`TP가 나옴 (${seen['TP']||0}건)`);
 T(seen['추적청산']>0,`추적청산이 나옴 (${seen['추적청산']||0}건)`);
 // 차례 확인: 강제청산 ↔ SL이 한꺼번에 걸리면 강제청산이 먼저
 {const cfg=Object.assign({},G.preset('srv'),{trOn:0,trBk:0});
  const p={side:1,ep:100000,qty:1,m:1000,lev:20,tp:103000,sl:95000,liq:94500,ext:null};
  T(J(G.exitAt(p,94000,cfg))===J({why:'강제청산',px:94500}),'강제청산이 SL보다 먼저');
  const q={side:1,ep:100000,qty:1,m:1000,lev:20,tp:103000,sl:97000,liq:94500,ext:null};
  T(J(G.exitAt(q,96000,cfg))===J({why:'SL',px:97000}),'SL은 걸어 둔 값으로 청산');
  T(G.exitAt(q,0,cfg)===null&&G.exitAt(null,100,cfg)===null,'시세 0이거나 포지션 없으면 판정 안 함');}
 // 프리셋의 추적 값을 그대로 썼을 때 — t15_tr(0.3/0.15)는 추적이 걸리고 t15(0/0)는 안 걸린다
 {const mk=()=>({side:1,ep:100000,qty:1,m:1000,lev:1,tp:0,sl:0,liq:0,ext:null,live:0});
  const run=(cfg,p)=>{let out=null;for(const px of [100100,100400,100500,100400,100300,100200]){out=G.exitAt(p,px,cfg);if(out)break}return out};
  const a=mk(),x=run(G.preset('t15_tr'),a);
  T(x&&x.why==='추적청산'&&x.px===100500*(1-0.0015),`t15_tr은 프리셋 추적(0.3%/0.15%)으로 청산 ${J(x)}`);
  const b=mk();
  T(run(G.preset('t15'),b)===null&&b.ext==null,'t15는 추적이 꺼져 있어 같은 움직임에서 청산도 ext 갱신도 없음');
  const c=mk();c.live=1;
  T(run(G.preset('t15_tr'),c)===null,'수동 판(live)에는 추적을 걸지 않음');}
}

/* ===================== 6. semi 비교 — exitBar vs stkExit·xeExit ===================== */
let barCmp=0;
{let bbad=null;
 for(const k of Object.keys(G.PRESETS)){
  const base=G.preset(k);
  const cuts=[58,59,60,61,200,201,202,203];for(let s=0;s<30;s++)cuts.push(300+s*60);   // 봉 수 경계도 함께
  for(const cut of cuts){
    const arr=CAN.slice(0,cut),tf=base.tf;
    for(const side of [1,-1])for(const au of [true,false])for(const pstk of [1,-1,0]){
      const cfg=Object.assign({},base,{auto:au});
      const mk=()=>({side,ep:arr[cut-1].close,qty:1,m:1000,lev:base.lev,tp:0,sl:0,liq:0,
        stk:pstk,auto:1,live:0,tf,t:arr[0].time,ext:null});
      const pA=mk(),pB=mk();
      const x=G.exitBar(pA,arr,tf,cfg);
      const y1=Rf.stkExit(arr,tf,{pos:pB},cfg,false),y=y1||Rf.xeExit(arr,tf,{pos:pB},cfg,false);
      barCmp++;
      if(J(x)!==J(y)&&bbad==null)bbad=`[${k}] 봉수 ${cut} ${side>0?'롱':'숏'} auto=${au} stk=${pstk}: lux ${J(x)} / semi ${J(y)}`;
      if((pA.stkc!==pB.stkc||pA.xec!==pB.xec)&&bbad==null)bbad=`[${k}] 봉수 ${cut}: stkc/xec 갱신이 다름`;
      // 같은 확정 봉을 두 번 보면 두 쪽 다 다시 판정하지 않는다
      const x2=G.exitBar(pA,arr,tf,cfg),y2=Rf.stkExit(arr,tf,{pos:pB},cfg,false)||Rf.xeExit(arr,tf,{pos:pB},cfg,false);
      barCmp++;
      if(J(x2)!==J(y2)&&bbad==null)bbad=`[${k}] 봉수 ${cut} 두 번째 판정이 다름: lux ${J(x2)} / semi ${J(y2)}`;
    }
  }
 }
 T(bbad==null,`exitBar가 stkExit·xeExit와 같음 ${bbad||''}`);
 // 실제로 배열 변경·EMA 교차 청산이 한 번씩은 나오는지
 let nStk=0,nXe=0;
 for(const k of ['srv_stk','t15_stk_xe']){const base=G.preset(k);
  for(let s=0;s<30;s++){const cut=300+s*60,arr=CAN.slice(0,cut);
   for(const pstk of [1,-1,0]){const cfg=Object.assign({},base,{auto:true});
    const p={side:1,ep:arr[cut-1].close,qty:1,m:1000,lev:1,tp:0,sl:0,liq:0,stk:pstk,auto:1,live:0,tf:base.tf,t:arr[0].time};
    const x=G.exitBar(p,arr,base.tf,cfg);if(x&&x.why==='배열 변경 청산')nStk++;if(x&&x.why==='EMA교차 청산')nXe++}}}
 T(nStk>0,`배열 변경 청산이 나옴 (${nStk}건)`);
 T(nXe>0,`EMA교차 청산이 나옴 (${nXe}건)`);
 // 꺼져 있으면 판정 안 함
 {const cfg=Object.assign({},G.preset('srv'),{auto:true});
  const p={side:1,ep:1,qty:1,stk:1,auto:1,live:0,tf:'15m',t:0};
  T(G.exitBar(p,CAN,'15m',cfg)===null,'stk·xe가 꺼진 프리셋은 확정 봉 청산 없음');}
}

/* ===================== 6-2. 2단계 엔진은 자동매매 포지션에 auto·stk를 넣어야 한다 =====================
   exitBar는 semi와 같이 cfg.auto가 켜져 있어야 판정한다(확정 봉 청산은 자동매매 전용).
   게다가 배열 변경 청산은 pos.stk가, EMA 교차 청산은 pos.auto가 있어야 하고 pos.live면 안 된다.
   2단계 엔진이 이 표시를 빠뜨리면 자동 청산이 조용히 사라지므로 여기에 못 박아 둔다. */
{
 // (1) 배열 변경 청산이 실제로 나는 한 판을 찾는다 — stk 켜짐·xe 꺼짐 프리셋
 const base=G.preset('srv_stk');let found=null;
 for(let cut=300;cut<=CAN.length&&!found;cut+=20){
   const arr=CAN.slice(0,cut),s=G.stkOf(arr);if(s===null)continue;
   const pstk=s===1?-1:1;                                   // 지금 배열과 다르고 0이 아닌 값
   const mk=a=>({side:1,ep:arr[cut-1].close,qty:1,m:1000,lev:base.lev,tp:0,sl:0,liq:0,stk:pstk,auto:1,live:0,tf:base.tf,t:arr[0].time});
   const x=G.exitBar(mk(),arr,base.tf,Object.assign({},base,{auto:true}));
   if(x&&x.why==='배열 변경 청산')found={arr,tf:base.tf,pstk,mk};
 }
 T(!!found,'배열 변경 청산이 나는 봉을 찾음');
 if(found){const {arr,tf,mk}=found;
  T(G.exitBar(mk(),arr,tf,Object.assign({},base,{auto:true})).why==='배열 변경 청산','cfg.auto가 참이면 배열 변경 청산이 남');
  T(G.exitBar(mk(),arr,tf,Object.assign({},base,{auto:false}))===null,'cfg.auto가 거짓이면 같은 자리에서 배열 변경 청산이 안 남 — 2단계 엔진은 자동매매일 때 auto를 반드시 넣어야 한다');
  T(G.exitBar(mk(),arr,tf,Object.assign({},base,{auto:0}))===null,'cfg.auto가 0이어도 판정 안 함');
  const p0=mk();p0.stk=0;
  T(G.exitBar(p0,arr,tf,Object.assign({},base,{auto:true}))===null,'pos.stk가 없으면 배열 변경 청산을 안 함 — 2단계 엔진은 진입 때 pos.stk에 그때의 배열을 넣어야 한다');
 }
 // (2) EMA 교차 청산이 실제로 나는 한 판을 찾는다 — xe 켜짐 프리셋(pos.stk=0으로 배열 변경 쪽은 막는다)
 const xb=G.preset('t15_stk_xe');let fx=null;
 for(let cut=300;cut<=CAN.length&&!fx;cut+=20){
   const arr=CAN.slice(0,cut);
   const mk=()=>({side:1,ep:arr[cut-1].close,qty:1,m:1000,lev:xb.lev,tp:0,sl:0,liq:0,stk:0,auto:1,live:0,tf:xb.tf,t:arr[0].time});
   const x=G.exitBar(mk(),arr,xb.tf,Object.assign({},xb,{auto:true}));
   if(x&&x.why==='EMA교차 청산')fx={arr,tf:xb.tf,mk};
 }
 T(!!fx,'EMA 교차 청산이 나는 봉을 찾음');
 if(fx){const {arr,tf,mk}=fx;
  T(G.exitBar(mk(),arr,tf,Object.assign({},xb,{auto:true})).why==='EMA교차 청산','cfg.auto가 참이면 EMA 교차 청산이 남');
  T(G.exitBar(mk(),arr,tf,Object.assign({},xb,{auto:false}))===null,'cfg.auto가 거짓이면 같은 자리에서 EMA 교차 청산이 안 남 — 2단계 엔진은 자동매매일 때 auto를 반드시 넣어야 한다');
  const pa=mk();pa.auto=0;
  T(G.exitBar(pa,arr,tf,Object.assign({},xb,{auto:true}))===null,'pos.auto가 없으면 EMA 교차 청산을 안 함 — 2단계 엔진은 자동 진입한 포지션에 pos.auto를 넣어야 한다');
  const pl=mk();pl.live=1;
  T(G.exitBar(pl,arr,tf,Object.assign({},xb,{auto:true}))===null,'pos.live(수동 판)면 EMA 교차 청산을 안 함');
  // 봉 길이·tf 어긋남도 그대로
  const pt=mk();pt.tf='1h';
  T(G.exitBar(pt,arr,tf,Object.assign({},xb,{auto:true}))===null,'포지션의 봉과 지금 봉이 다르면 확정 봉 청산을 안 함');
 }
}

/* ===================== 7. 신호 상태 줄 글귀 ===================== */
{const cfg=G.preset('srv'),b=G.build(CAN,cfg),i=b.sig.length?b.sig[b.sig.length-1].i:b.n-2;
 const sd=b.sideAt(i),L=G.explain(sd||1,b,i,cfg);
 const okv=x=>typeof x.ok==='boolean'||x.ok===null;      // 배열 필터 꺼짐만 null(통과도 차단도 아님)
 T(Array.isArray(L)&&L.length>=4&&L.every(x=>typeof x.label==='string'&&okv(x)),'explain은 {label,ok} 목록');
 T(L.some(x=>/꺾임/.test(x.label))&&L.some(x=>/구간/.test(x.label))&&L.some(x=>/EMA200/.test(x.label))&&L.some(x=>/배열 필터/.test(x.label))&&L.some(x=>/심판/.test(x.label)),'꺾임·구간·EMA200·배열 필터·심판이 모두 들어감');
 if(sd)T(L.every(x=>x.ok!==false),`진입 신호가 난 봉 ${i}은 막는 조건이 하나도 없음 (${L.map(x=>x.label+(x.ok===null?' —':x.ok?' ✅':' ✕')).join(' · ')})`);
 const b2=G.build(CAN,G.preset('t15')),L2=G.explain(1,b2,b2.n-2,G.preset('t15'));
 T(L2.some(x=>/EMA200 (위|아래)/.test(x.label)),'t200이 켜진 프리셋은 EMA200 위·아래를 적음');
 T(G.explain(1,b,1,cfg)[0].label.indexOf('봉이 모자라')===0,'봉이 모자라면 그렇게 적음');
 const b3=G.build(CAN,G.preset('srv_stk')),L3=G.explain(1,b3,b3.n-2,G.preset('srv_stk'));
 T(L3.some(x=>/배열 필터 (정배열|역배열|혼조)/.test(x.label)),'배열 필터가 켜지면 지금 배열을 적음');
 // 다른 줄(꺾임·구간·EMA200·심판)은 모양 그대로 — true/false만 쓴다
 T(L.filter(x=>!/배열 필터|배열 계산/.test(x.label)).every(x=>typeof x.ok==='boolean'),'배열 필터 말고는 ok가 늘 true·false');
}

/* ===================== 7-2. explain의 배열 필터 줄 — 꺼짐·통과·막힘·계산 불가 넷을 구분 ===================== */
{const pick=L=>L.find(x=>/배열 필터|배열 계산/.test(x.label));
 // (가) 꺼짐 — srv는 stk가 꺼져 있다
 {const cfg=G.preset('srv'),b=G.build(CAN,cfg),r=pick(G.explain(1,b,b.n-2,cfg));
  T(r&&r.label==='배열 필터 꺼짐'&&r.ok===null,`배열 필터 꺼짐은 ok=null (${r?r.label+'/'+r.ok:'-'})`);}
 // (나) 켜짐 + 통과 / (다) 켜짐 + 막힘 — 같은 봉에서 방향만 바꿔 본다
 {const cfg=G.preset('srv_stk');let hit={1:0,'-1':0,0:0};
  for(let cut=300;cut<=CAN.length;cut+=37){
    const arr=CAN.slice(0,cut),s=G.stkOf(arr);if(s===null)continue;
    const b=G.build(arr,cfg),i=b.n-2;
    if(b.K[i]==null||b.Ln[i-2]==null)continue;
    const pass=pick(G.explain(s||1,b,i,cfg)),blkd=pick(G.explain(s>0?-1:1,b,i,cfg));
    if(s!==0){
      if(hit[s]<1){
        T(pass.ok===true&&pass.label.indexOf(`배열 필터 ${G.stkName(s)} ✅`)===0&&/\((롱|숏) 허용\)/.test(pass.label),`배열 ${G.stkName(s)}에서 같은 방향은 통과로 적힘 (${pass.label})`);
        T(blkd.ok===false&&/진입 막힘$/.test(blkd.label)&&blkd.label.indexOf(`배열 필터 ${G.stkName(s)}`)===0,`배열 ${G.stkName(s)}에서 반대 방향은 막힘으로 적힘 (${blkd.label})`);
        T(pass.label!==blkd.label,'통과와 막힘의 글귀가 다름');
      }
      hit[s]++;
    }else{
      if(hit[0]<1){
        const z=pick(G.explain(1,b,i,cfg));
        T(z.ok===false&&/혼조 \(새 진입 없음\)/.test(z.label)&&/진입 막힘$/.test(z.label),`혼조는 "새 진입 없음"으로 적고 막힘 (${z.label})`);
      }
      hit[0]++;
    }
  }
  T(hit[1]>0&&hit[-1]>0&&hit[0]>0,`정배열 ${hit[1]}·역배열 ${hit[-1]}·혼조 ${hit[0]} 세 경우를 모두 봄`);
  // 글귀와 gate()의 판정이 어긋나지 않는지
  for(let cut=300;cut<=CAN.length;cut+=211){
    const arr=CAN.slice(0,cut),s=G.stkOf(arr),b=G.build(arr,cfg),i=b.n-2;
    if(b.K[i]==null||b.Ln[i-2]==null)continue;
    for(const sd of [1,-1]){const r=pick(G.explain(sd,b,i,cfg)),g=G.gate(sd,s,cfg);
      T(r.ok===!g,`봉수 ${cut} ${sd>0?'롱':'숏'}: explain의 배열 줄과 gate()가 같은 판정 (${r.label} / ${g||'통과'})`);}
  }
 }
 // (라) 배열을 계산할 수 없음 — 봉 202개 미만
 {const cfg=G.preset('srv_stk'),arr=CAN.slice(0,150),b=G.build(arr,cfg),i=b.n-2;
  T(b.stk===null,'봉 150개로는 배열을 계산할 수 없음');
  const r=pick(G.explain(1,b,i,cfg));
  T(r&&r.label==='배열 계산 불가(봉 부족)'&&r.ok===false,`봉이 모자라면 배열 계산 불가로 적고 막힘 (${r?r.label+'/'+r.ok:'-'})`);}
}

/* ===================== 8. 화면·전역을 건드리지 않는지 ===================== */
{const src=require('fs').readFileSync(__dirname+'/../lux_sig.js','utf8');
 T(!/document\.|window\.|localStorage|fetch\(/.test(src),'lux_sig.js는 DOM·저장소·fetch를 쓰지 않음');
 T(/if\(typeof module!=='undefined'\)module\.exports=LuxSig;/.test(src),'전역 LuxSig + node용 module.exports');
 T(!/api\.bybit|http/.test(src),'lux_sig.js에 바깥 주소 없음');}

console.log(`semi 비교: sideAt ${sideCmp}건 · arbBlock ${arbCmp}건 · 신호목록 ${sigCmp}건 · preSide ${preCmp}건(그중 방향 있는 봉 ${preNz}건) · exitAt ${exCmp}건 · exitBar ${barCmp}건 = 모두 ${sideCmp+arbCmp+sigCmp+preCmp+exCmp+barCmp}건`);
console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0);
