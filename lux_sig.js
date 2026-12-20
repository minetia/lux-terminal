/* 신호·지표 계산(선물 1단계). btc-pon semi 화면의 sigCore()·checkPos() 식을 그대로 옮긴 것이다.
   순수 계산만 한다 — DOM·fetch·전역 상태를 쓰지 않고, 돈을 옮기지도 않는다.
   계획서 docs/plan-fut.md 5.1(지표)·5.2(진입)·5.4(청산)·5.8(프리셋)을 담는다.
   숫자는 semi와 한 자리도 달라지면 안 된다. 식을 고치지 말 것. */
const LuxSig=(()=>{

/* ---------- 1. 지표 (5.1) — semi 원본 그대로 ---------- */
const sma=(a,n)=>a.map((_,i)=>{if(i<n-1)return null;let s=0;for(let j=i-n+1;j<=i;j++){if(a[j]==null)return null;s+=a[j]}return s/n});

function rsi(c,n){const o=Array(c.length).fill(null);if(c.length<=n)return o;let g=0,l=0;for(let i=1;i<=n;i++){const d=c[i]-c[i-1];d>0?g+=d:l-=d}g/=n;l/=n;o[n]=l===0?100:100-100/(1+g/l);for(let i=n+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;o[i]=l===0?100:100-100/(1+g/l)}return o}

function stoch(r,n){return r.map((v,i)=>{if(i<n-1)return null;const w=r.slice(i-n+1,i+1);if(w.some(x=>x==null))return null;const mn=Math.min(...w),mx=Math.max(...w);return mx===mn?50:(v-mn)/(mx-mn)*100})}

function ema(a,n){const k=2/(n+1);let e=null;return a.map(v=>{e=e==null?v:v*k+e*(1-k);return e})}

function atr(n,arr){const o=[];let a=null;for(let i=0;i<arr.length;i++){const d=arr[i],pc=i?arr[i-1].close:d.open,tr=Math.max(d.high-d.low,Math.abs(d.high-pc),Math.abs(d.low-pc));a=a==null?tr:(a*(n-1)+tr)/n;o.push(a)}return o}

/* ---------- 2. 프리셋 (5.8) ---------- */
/* 프리셋은 **신호 조건만** 담는다 (주군 결정 2026-12-20).
   배율(lev)·익절(tp)·손절(sl)·증거금(mg)은 프리셋에서 뺐다 — 그것은 회원의 주문값이고
   [자동매매] 탭의 자기 칸(lux_fauto)에서 온다. 비우면 "없음"이다.
   조건만 남기니 서로 다른 프리셋은 10개뿐이었다: ma15m=t15, t1h10=t1h20=ma1h=t1h.
   겹치는 넷(ma15m·t1h10·t1h20·ma1h)은 지우고 ALIAS로 바꿔 읽는다.
   공통: tl='K', pr/ps/pk/pd=14/14/3/3, mb=3, os/ob=25/75, rf=false, t50=false, stkx=true,
   fee=0.055, ibm=1(ib 진입 봉 진행률 문턱 %), late=2(semi 프로필 값 그대로 옮긴 것) */
const COMMON={tl:'K',pr:14,ps:14,pk:3,pd:3,mb:3,os:25,ob:75,rf:false,t50:false,stkx:true,fee:0.055,ibm:1,late:2};
/* arbm — 심판이 막았을 때 무엇을 하는가: 'skip'=진입 안 함, 'exit'=반대 포지션만 청산, 'trade'=기록만 하고 그대로 매매.
   trOn·trBk — 추적(트레일링) 발동 %·되돌림 %. semi 프로필 가운데 t15_tr·t1h_tr만 0.3/0.15이고 나머지는 꺼짐(0). */
const P=(tf,sm,t200,arb,spk,stk,xe,xm,ib,arbm,trOn,trBk)=>
  Object.assign({},COMMON,{tf,sm,t200,stk,xe,xm,arb,spk,ib,arbm,trOn:trOn||0,trBk:trBk||0});
const PRESETS={
  /*            봉     sm     t200  arb   spk   stk   xe    xm  ib    arbm     trOn trBk */
  srv:          P('15m','both',false,true ,true ,false,false, 0,true ,'skip' ,0   ,0   ),
  srv_stk:      P('15m','both',false,true ,true ,true ,false, 0,true ,'skip' ,0   ,0   ),
  t15:          P('15m','any' ,true ,false,false,false,false,10,false,'trade',0   ,0   ),
  t15_tr:       P('15m','any' ,true ,false,false,false,false,10,false,'trade',0.3 ,0.15),
  t15_stk:      P('15m','any' ,false,false,false,true ,false,10,false,'trade',0   ,0   ),
  t15_stk_xe:   P('15m','any' ,false,false,false,true ,true ,10,false,'trade',0   ,0   ),
  t1h:          P('1h' ,'any' ,true ,false,false,false,false,10,false,'trade',0   ,0   ),
  t1h_tr:       P('1h' ,'any' ,true ,false,false,false,false,10,false,'trade',0.3 ,0.15),
  t1h_stk:      P('1h' ,'any' ,false,false,false,true ,false,10,false,'trade',0   ,0   ),
  t1h_stk_xe:   P('1h' ,'any' ,false,false,false,true ,true ,10,false,'trade',0   ,0   )
};
const DEFAULT='srv';
/* 옛 이름 → 같은 조건의 남는 이름. 저장된 lux_fauto·학습기 이력·시험 어디서 들어와도 이것으로 바꿔 읽는다 */
const ALIAS={ma15m:'t15',t1h10:'t1h',t1h20:'t1h',ma1h:'t1h'};
/* 지우기 전 프리셋이 들고 있던 주문값 — **옮겨 담기(한 번만)에만** 쓴다.
   조건을 바꿔 읽는 것(ALIAS)과는 별개다. lux_fauto에 tp·sl이 없는 옛 회원의 값을 여기서 한 번 옮겨 담는다. */
const LEGACY={
  srv:        {mg:1000,lev:20,tp:3,sl:3},
  srv_stk:    {mg:1000,lev:20,tp:3,sl:3},
  t15:        {mg:1000,lev: 1,tp:0,sl:0},
  t15_tr:     {mg:1000,lev: 1,tp:0,sl:0},
  t15_stk:    {mg:1000,lev: 1,tp:0,sl:0},
  t15_stk_xe: {mg:1000,lev: 1,tp:0,sl:0},
  t1h:        {mg:1000,lev: 1,tp:0,sl:0},
  t1h_tr:     {mg:1000,lev: 1,tp:0,sl:0},
  t1h_stk:    {mg:1000,lev: 1,tp:0,sl:0},
  t1h_stk_xe: {mg:1000,lev: 1,tp:0,sl:0},
  t1h10:      {mg:1000,lev:10,tp:3,sl:3},
  t1h20:      {mg:1000,lev:20,tp:3,sl:3},
  ma15m:      {mg:1000,lev: 5,tp:0,sl:8},
  ma1h:       {mg:1000,lev: 5,tp:0,sl:8}
};
/* 아는 이름인가 — 남은 10개 + 옛 이름 4개 */
const known=k=>typeof k==='string'&&(Object.prototype.hasOwnProperty.call(PRESETS,k)||Object.prototype.hasOwnProperty.call(ALIAS,k));
/* 정규 이름 — 옛 이름은 바꿔 읽고, 모르는 이름은 기본(srv) */
const preName=k=>(typeof k==='string'&&Object.prototype.hasOwnProperty.call(PRESETS,k))?k
  :(typeof k==='string'&&Object.prototype.hasOwnProperty.call(ALIAS,k))?ALIAS[k]:DEFAULT;
const preset=k=>Object.assign({},PRESETS[preName(k)]);
/* 그 이름이 쓰던 옛 주문값 한 벌(복사본). 모르는 이름이면 기본(srv) 것 */
const ordOf=k=>Object.assign({},LEGACY[known(k)?k:DEFAULT]);
const ORD=Object.assign({},LEGACY[DEFAULT]);   /* 새 회원 기본 주문값 = 옛 srv 값 */
/* 익절·손절 칸 값 → %. 비었거나 숫자가 아니면 0 = "없음" */
const pct=v=>{if(v===''||v==null)return 0;const x=Number(v);return isFinite(x)&&x>0?x:0};
/* 저장된 lux_fauto 에 tp·sl 이 없으면 **그 회원이 고른 옛 프리셋의 값을 한 번만** 옮겨 담는다.
   {fa:새 객체, moved:옮겨 담았는가, from:어느 옛 이름에서} 를 돌려준다. 저장은 부르는 쪽이 한다.
   한 번 담겨 tp·sl 칸이 생기면(빈 글자 ''도 칸이다) 다시는 덮지 않는다 — 그 뒤로는 회원 값만 쓴다. */
function faFill(o){
  const src=(o&&typeof o==='object'&&!Array.isArray(o))?o:{};
  const nm=typeof src.p==='string'?src.p:DEFAULT;      /* 옛 이름 그대로 — 옮겨 담기는 옛 이름의 값으로 */
  const L=ordOf(nm),fa=Object.assign({},src);
  const has=k=>Object.prototype.hasOwnProperty.call(src,k)&&(typeof src[k]==='string'||typeof src[k]==='number');
  let moved=false;
  for(const k of ['mg','lev','tp','sl']){
    if(has(k))fa[k]=String(src[k]);
    else{fa[k]=String(L[k]);if(k==='tp'||k==='sl')moved=true}
  }
  fa.p=preName(nm);                                     /* 조건 이름은 새 이름으로 */
  return{fa,moved,from:moved?nm:null};
}
/* 배율 10배 이상인데 손절이 비어 있는가 — 경고 한 줄을 보일지 판정만 한다(막지 않는다) */
const slWarn=(lev,sl)=>{const L=Number(lev);return isFinite(L)&&L>=10&&pct(sl)<=0};
const TFSEC={'1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400,'1w':604800,'1M':2592000,'3M':7776000,'6M':15552000,'12M':31104000};
const stkName=v=>v>0?'정배열':v<0?'역배열':'혼조';

/* 배열(EMA 20·50·200) 판정 — 확정 봉 n-2 기준. semi stkOf에서 cfg.stk2 가지를 빼고 세 개 EMA만 쓴다. */
const stkOf=arr=>{try{const n=arr.length;if(n<202)return null;const c=arr.map(d=>d.close),a=ema(c,20)[n-2],b=ema(c,50)[n-2];const e=ema(c,200)[n-2];return a>b&&b>e?1:a<b&&b<e?-1:0}catch(x){return null}};

/* ---------- 3. build — sigCore 그대로 (score·findOB·다이버전스·xs·cr 제외) ---------- */
function build(arr,cfg){
  const n=arr.length,c=arr.map(d=>d.close);
  const R=rsi(c,cfg.pr),S=stoch(R,cfg.ps),K=sma(S,cfg.pk),D=sma(K,cfg.pd),E20=ema(c,20),E50=ema(c,50),E200=ema(c,200);
  const Ln=cfg.tl==='D'?D:K;
  const sideAt=i=>{
    if(i<2||K[i]==null||D[i]==null||K[i-1]==null||D[i-1]==null||Ln[i]==null||Ln[i-1]==null||Ln[i-2]==null)return 0;
    let up,dn;const sm=cfg.sm;
    if(sm==='cross'){
      up=K[i-1]<=D[i-1]&&K[i]>D[i]&&Math.min(K[i],D[i])<=cfg.os&&K[i]>K[i-1];
      dn=K[i-1]>=D[i-1]&&K[i]<D[i]&&Math.max(K[i],D[i])>=cfg.ob&&K[i]<K[i-1];
    }else if(sm==='xany'||sm==='xturn'){ // 구간 무관 교차
      up=K[i-1]<=D[i-1]&&K[i]>D[i];dn=K[i-1]>=D[i-1]&&K[i]<D[i];
    }else if(sm==='both'){ // 꺾임 또는 K/D 교차
      const tu=Ln[i-1]<=Ln[i-2]&&Ln[i]>Ln[i-1]&&(Ln[i]-Ln[i-1])>=cfg.mb,td=Ln[i-1]>=Ln[i-2]&&Ln[i]<Ln[i-1]&&(Ln[i-1]-Ln[i])>=cfg.mb;
      up=tu||(K[i-1]<=D[i-1]&&K[i]>D[i]&&K[i]>K[i-1]);dn=td||(K[i-1]>=D[i-1]&&K[i]<D[i]&&K[i]<K[i-1]);
    }else{ // 'any' | 'zone' — 꺾임
      const tu=Ln[i-1]<=Ln[i-2]&&Ln[i]>Ln[i-1]&&(Ln[i]-Ln[i-1])>=cfg.mb,td=Ln[i-1]>=Ln[i-2]&&Ln[i]<Ln[i-1]&&(Ln[i-1]-Ln[i])>=cfg.mb;
      up=tu&&(sm==='any'||Ln[i-1]<=cfg.os);dn=td&&(sm==='any'||Ln[i-1]>=cfg.ob);
    }
    if(cfg.rf){up=up&&R[i]>R[i-1];dn=dn&&R[i]<R[i-1]}
    if(cfg.t50){up=up&&c[i]>E50[i];dn=dn&&c[i]<E50[i]}
    if(cfg.t200){up=up&&c[i]>E200[i];dn=dn&&c[i]<E200[i]}
    return up?1:dn?-1:0;
  };
  // ---- 방향 심판: 추세 역행 / K 과열 고착 / 돌파 직후 반대 진입 차단 ----
  const AT=atr(14,arr),vavg=arr.map((_,i)=>{if(i<20)return null;let t=0;for(let k=i-20;k<i;k++)t+=arr[k].volume;return t/20});
  const bkU=arr.map((d,i)=>vavg[i]!=null&&d.high-d.low>1.5*AT[i]&&d.volume>2*vavg[i]&&d.close>d.open);
  const bkD=arr.map((d,i)=>vavg[i]!=null&&d.high-d.low>1.5*AT[i]&&d.volume>2*vavg[i]&&d.close<d.open);
  const recent=(a,i,w)=>{for(let k=Math.max(0,i-w+1);k<=i;k++)if(a[k])return true;return false};
  const pinned=(i,hi)=>{let q=0;for(let k=Math.max(0,i-3);k<=i;k++)if(K[k]!=null&&(hi?K[k]>=cfg.ob:K[k]<=cfg.os))q++;return q>=3};
  const pcs=c.map((v,i)=>i?v/c[i-1]-1:0),sd96=Array(n).fill(null);
  {let s1=0,s2=0;for(let i=0;i<n;i++){s1+=pcs[i];s2+=pcs[i]*pcs[i];if(i>=96){s1-=pcs[i-96];s2-=pcs[i-96]*pcs[i-96]}if(i>=95){const mu=s1/96;sd96[i]=Math.sqrt(Math.max(s2/96-mu*mu,0)*96/95)}}}
  const spUp=c.map((v,i)=>{if(sd96[i]==null||!sd96[i])return false;for(const N of [12,24])if(i>=N&&(v-c[i-N])/c[i-N]/(sd96[i]*Math.sqrt(N))>=2)return true;return false});
  const upT=i=>c[i]>E200[i]&&E20[i]>E50[i],dnT=i=>c[i]<E200[i]&&E20[i]<E50[i];
  const arbBlock=(i,sd)=>{
    if(sd<0){if(upT(i))return '상승 추세 역행';if(!dnT(i)&&pinned(i,true))return 'K 과매수 고착(추세 강세)';if(recent(bkU,i,6))return '상방 돌파 직후';if(cfg.spk&&recent(spUp,i,6))return '급등 직후 숏(과거 매년 손실)'}
    if(sd>0){if(dnT(i))return '하락 추세 역행';if(!upT(i)&&pinned(i,false))return 'K 과매도 고착(추세 약세)';if(recent(bkD,i,6))return '하방 돌파 직후'}
    return null;
  };
  const sig=[],blk=[];
  for(let i=1;i<n-1;i++){
    const sd=sideAt(i);if(!sd)continue;
    const mg=(cfg.sm==='cross'||cfg.sm==='xany'||cfg.sm==='xturn')?999:cfg.sm==='both'?Math.abs(K[i]-K[i-1]):(sd>0?Ln[i]-Ln[i-1]:Ln[i-1]-Ln[i]);
    const zn=sd>0?Math.min(K[i],D[i])<cfg.os:Math.max(K[i],D[i])>cfg.ob;
    const why=cfg.arb?arbBlock(i,sd):null;
    if(why)blk.push({i,side:sd,why,mg});else sig.push({i,side:sd,zn,mg});
  }
  return {n,c,R,S,K,D,E20,E50,E200,Ln,AT,vavg,upT,dnT,pinned,recent,bkU,bkD,spUp,sd96,sideAt,arbBlock,sig,blk,stk:stkOf(arr),cfg};
}

/* ---------- 3-2. 봉 진행 중 진입(ib) — 조건 판정만 ---------- */
/* semi는 AN.pre = sideAt(L) (L=data.length-1, 아직 닫히지 않은 마지막 봉)로 확정 봉과 똑같은 식을 쓴다.
   실제 진입 시점은 ibArm이 정하는데 벽시계와 "같은 방향 유지 시간"이 필요하다.
   그래서 여기에는 조건 판정만 두고, 시점 판단(tick 루프·Date.now)은 2단계 엔진 몫이다. */

/* 마지막 봉(n-1)의 방향·꺾임 폭·심판 차단. x는 캔들 배열 또는 build() 결과. */
function preSide(x,cfg){
  const b=(x&&x.sideAt)?x:build(x,cfg),cf=cfg||b.cfg,L=b.n-1;
  if(b.n<3)return{side:0,mg:0,blk:null,ok:true};          // 봉이 모자라면 sideAt도 0이다
  const side=b.sideAt(L),K=b.K,Ln=b.Ln;
  const mg=(cf.sm==='cross'||cf.sm==='xany'||cf.sm==='xturn')?999:cf.sm==='both'?Math.abs(K[L]-K[L-1]):(side>0?Ln[L]-Ln[L-1]:Ln[L-1]-Ln[L]);
  const blk=side&&cf.arb?b.arbBlock(L,side):null;
  const ok=!side||!cf.msc;                                 // semi의 preOk. lux는 score()를 안 옮겼고 모든 프리셋이 msc 없음 → 늘 true
  return{side,mg,blk,ok};
}

/* semi ibArm 그대로. st={bar,side,since,done}은 호출자가 들고 있고 여기서 제자리 갱신한다.
   now는 ms(Date.now()와 같은 뜻), barTime·span은 초. 통과하면 진입해도 되는 때. */
function ibArm(st,now,barTime,span,side,cfg){
  if(!st||!span)return null;
  const minPct=Math.min(99,Math.max(1,+cfg.ibm||1)),bt=barTime;
  if(st.bar!==bt){st.bar=bt;st.side=0;st.since=0}
  const sd=side||0;
  if(!sd||sd!==st.side){st.side=sd;st.since=sd?now:0;return null}
  if(st.done===bt)return null;
  const el=now/1000-bt;
  if(el<span*minPct/100||el>span-3)return null;
  if(now-st.since<Math.min(15000,span*100))return null;
  st.done=bt;
  return{bt,span,sd,el,now,held:Math.round((now-st.since)/1000)};
}

/* ---------- 3-3. 심판이 막았을 때 무엇을 할지 (cfg.arbm) ---------- */
/* 'enter'=진입, 'skip'=아무것도 안 함, 'exitOnly'=반대 포지션만 청산하고 신규 진입 안 함. */
function decide(side,blk,cfg){
  if(!side)return'skip';
  if(!blk)return'enter';
  const m=cfg&&cfg.arbm;
  return m==='skip'?'skip':m==='exit'?'exitOnly':'enter';   // 모르는 값·빈 값은 semi 프로필 12개와 같은 'trade'로 본다
}

/* ---------- 4. 배열 필터 (stkGate와 같은 뜻) ---------- */
/* s: stkOf 값(1·0·-1·null) 또는 build() 결과. 막으면 까닭 문자열, 아니면 null. */
function gate(side,s,cfg){
  let v=s,cf=cfg;
  if(s&&typeof s==='object'){v=s.stk;if(!cf)cf=s.cfg}
  if(!cf||!cf.stk)return null;
  if(v!==null&&v===side)return null;
  return `[배열 필터] ${side>0?'롱':'숏'} 진입 안 함 — ${v==null?'배열 계산 불가(봉 부족)':stkName(v)+(v===0?' (새 진입 없음)':' (반대 방향)')}`;
}

/* ---------- 5. 시세마다 하는 청산 판정 (5.4) — checkPos 차례 그대로 ---------- */
/* 강제청산 → SL → TP → 추적. {why,px} 또는 null. 추적은 pos.ext를 갱신한다. */
function trCfg(p,cfg){const on=+cfg.trOn,bk=+cfg.trBk;return(on>0&&bk>0&&p&&!p.live)?[on/100,bk/100]:null}
function trTick(p,price,cfg){const c=trCfg(p,cfg);if(!c)return null;const s=p.side;const e=p.ext==null?p.ep:p.ext;
  if(s>0?price>e:price<e){p.ext=price;return null}p.ext=e;
  if(s*(e-p.ep)/p.ep<c[0])return null;
  const L=e*(1-s*c[1]);
  if(s>0?price<=L:price>=L)return{why:'추적청산',px:L};return null}
function exitAt(p,price,cfg){
  if(!p||!(price>0))return null;
  if(p.side>0){if(price<=p.liq)return{why:'강제청산',px:p.liq};else if(p.sl&&price<=p.sl)return{why:'SL',px:p.sl};else if(p.tp&&price>=p.tp)return{why:'TP',px:p.tp};else return trTick(p,price,cfg)}
  else{if(price>=p.liq)return{why:'강제청산',px:p.liq};else if(p.sl&&price>=p.sl)return{why:'SL',px:p.sl};else if(p.tp&&price<=p.tp)return{why:'TP',px:p.tp};else return trTick(p,price,cfg)}
}

/* ---------- 6. 확정 봉에서 하는 청산 판정 (stkExit·xeExit) ---------- */
/* semi와 같이 cfg.auto가 켜져 있어야 하고, 배열 변경 → EMA 교차 차례로 본다. 가격은 시장가라 px는 null. */
function exitBar(p,arr,tf,cfg){
  // 배열 변경 청산
  if(cfg.stk&&cfg.stkx&&cfg.auto&&p&&p.stk&&arr.length>=202&&!(p.tf&&p.tf!==tf)){
    const bt=arr[arr.length-2].time;
    if(p.stkc!==bt){p.stkc=bt;const s=stkOf(arr);
      if(!(s===null||s===p.stk))return{why:'배열 변경 청산',px:null,from:p.stk,to:s}}
  }
  // EMA20/50 교차 청산
  if(cfg.xe&&cfg.auto&&p&&p.auto&&!p.live&&arr.length>=60&&!(p.tf&&p.tf!==tf)){
    const n=arr.length,bt=arr[n-2].time;
    if(p.xec!==bt){p.xec=bt;
      if(!(bt+(TFSEC[tf]||0)<=p.t)){
        const c=arr.map(d=>d.close),a=ema(c,20)[n-2],b=ema(c,50)[n-2];
        if(a>0&&b>0&&(p.side>0?a<b:a>b))return{why:'EMA교차 청산',px:null,e20:a,e50:b}}}
  }
  return null;
}

/* ---------- 7. 신호 상태 줄 글귀 (5.9) ---------- */
/* 조건별 통과 여부를 [{label,ok}]로. 글귀만 만들고 DOM은 건드리지 않는다. */
function explain(side,b,i,cfg){
  const cf=cfg||b.cfg,K=b.K,D=b.D,R=b.R,Ln=b.Ln,c=b.c,o=[],f1=v=>(v==null?'-':v.toFixed(1)),sm=cf.sm;
  if(i<2||Ln[i]==null||Ln[i-1]==null||Ln[i-2]==null||K[i]==null||D[i]==null||K[i-1]==null||D[i-1]==null)
    return [{label:'봉이 모자라 계산할 수 없어요',ok:false}];
  const nm=cf.tl==='D'?'D':'K',dv=side>0?Ln[i]-Ln[i-1]:Ln[i-1]-Ln[i];
  if(sm==='cross'||sm==='xany'||sm==='xturn'){
    const cx=side>0?(K[i-1]<=D[i-1]&&K[i]>D[i]):(K[i-1]>=D[i-1]&&K[i]<D[i]);
    o.push({label:`K/D 교차 K ${f1(K[i])} / D ${f1(D[i])}`,ok:cx});
  }else if(sm==='both'){
    const tu=side>0?(Ln[i-1]<=Ln[i-2]&&Ln[i]>Ln[i-1]&&(Ln[i]-Ln[i-1])>=cf.mb):(Ln[i-1]>=Ln[i-2]&&Ln[i]<Ln[i-1]&&(Ln[i-1]-Ln[i])>=cf.mb);
    const cx=side>0?(K[i-1]<=D[i-1]&&K[i]>D[i]&&K[i]>K[i-1]):(K[i-1]>=D[i-1]&&K[i]<D[i]&&K[i]<K[i-1]);
    o.push({label:`꺾임 ${nm} ${f1(Ln[i-1])}→${f1(Ln[i])} (${dv>=0?'+':''}${dv.toFixed(1)} ≥ ${cf.mb}) 또는 K/D 교차`,ok:tu||cx});
  }else{
    const tu=side>0?(Ln[i-1]<=Ln[i-2]&&Ln[i]>Ln[i-1]&&(Ln[i]-Ln[i-1])>=cf.mb):(Ln[i-1]>=Ln[i-2]&&Ln[i]<Ln[i-1]&&(Ln[i-1]-Ln[i])>=cf.mb);
    o.push({label:`꺾임 ${nm} ${f1(Ln[i-1])}→${f1(Ln[i])} (${dv>=0?'+':''}${dv.toFixed(1)} ≥ ${cf.mb})`,ok:tu});
  }
  if(sm==='any'||sm==='xany'||sm==='both'||sm==='xturn')o.push({label:'구간 전 구간',ok:true});
  else if(sm==='zone')o.push({label:side>0?`구간 ${nm} ${f1(Ln[i-1])} ≤ ${cf.os}`:`구간 ${nm} ${f1(Ln[i-1])} ≥ ${cf.ob}`,ok:side>0?Ln[i-1]<=cf.os:Ln[i-1]>=cf.ob});
  else o.push({label:side>0?`구간 min(K,D) ${f1(Math.min(K[i],D[i]))} ≤ ${cf.os}`:`구간 max(K,D) ${f1(Math.max(K[i],D[i]))} ≥ ${cf.ob}`,ok:side>0?Math.min(K[i],D[i])<=cf.os:Math.max(K[i],D[i])>=cf.ob});
  if(cf.rf)o.push({label:`RSI 방향 ${f1(R[i-1])}→${f1(R[i])}`,ok:side>0?R[i]>R[i-1]:R[i]<R[i-1]});
  if(cf.t50)o.push({label:`EMA50 ${side>0?'위':'아래'}`,ok:side>0?c[i]>b.E50[i]:c[i]<b.E50[i]});
  if(cf.t200)o.push({label:`EMA200 ${side>0?'위':'아래'}`,ok:side>0?c[i]>b.E200[i]:c[i]<b.E200[i]});
  else o.push({label:'EMA200 필터 꺼짐',ok:true});
  if(!cf.stk)o.push({label:'배열 필터 꺼짐',ok:null});                       // 꺼짐은 통과도 차단도 아니다
  else if(b.stk==null)o.push({label:'배열 계산 불가(봉 부족)',ok:false});
  else if(b.stk===side)o.push({label:`배열 필터 ${stkName(b.stk)} ✅ (${side>0?'롱':'숏'} 허용)`,ok:true});
  else o.push({label:`배열 필터 ${stkName(b.stk)}${b.stk===0?' (새 진입 없음)':''} — ${side>0?'롱':'숏'} 진입 막힘`,ok:false});
  if(cf.arb){const w=b.arbBlock(i,side);o.push({label:w?`심판 ${w}`:'심판 통과',ok:!w})}
  else o.push({label:'심판 꺼짐',ok:true});
  return o;
}

return {sma,rsi,stoch,ema,atr,stkOf,stkName,TFSEC,PRESETS,DEFAULT,ALIAS,LEGACY,ORD,known,preName,preset,ordOf,pct,faFill,slWarn,build,preSide,ibArm,decide,gate,trCfg,trTick,exitAt,exitBar,explain};
})();
if(typeof module!=='undefined')module.exports=LuxSig;
