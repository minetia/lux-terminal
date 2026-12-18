/* btc-pon semi 화면 원본 코드(읽기 전용 참고, /tmp/semi_ref_src.js)를 시험에서 쓸 수 있게 담은 것.
   식은 한 글자도 고치지 않았다. 전역(cfg·price·acct·busy·data)만 인자로 받게 감쌌고,
   이번 비교에 안 쓰는 것(score·findOB·SP·pivots·다이버전스)은 줄을 지우고 자리에 주석을 남겼다.
   이 파일은 시험 전용이다. 화면·엔진은 이것을 쓰지 않는다. */

const sma=(a,n)=>a.map((_,i)=>{if(i<n-1)return null;let s=0;for(let j=i-n+1;j<=i;j++){if(a[j]==null)return null;s+=a[j]}return s/n});

function rsi(c,n){const o=Array(c.length).fill(null);if(c.length<=n)return o;let g=0,l=0;for(let i=1;i<=n;i++){const d=c[i]-c[i-1];d>0?g+=d:l-=d}g/=n;l/=n;o[n]=l===0?100:100-100/(1+g/l);for(let i=n+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;o[i]=l===0?100:100-100/(1+g/l)}return o}

function stoch(r,n){return r.map((v,i)=>{if(i<n-1)return null;const w=r.slice(i-n+1,i+1);if(w.some(x=>x==null))return null;const mn=Math.min(...w),mx=Math.max(...w);return mx===mn?50:(v-mn)/(mx-mn)*100})}

function ema(a,n){const k=2/(n+1);let e=null;return a.map(v=>{e=e==null?v:v*k+e*(1-k);return e})}

function atrArr(n,arr){const o=[];let a=null;for(let i=0;i<arr.length;i++){const d=arr[i],pc=i?arr[i-1].close:d.open,tr=Math.max(d.high-d.low,Math.abs(d.high-pc),Math.abs(d.low-pc));a=a==null?tr:(a*(n-1)+tr)/n;o.push(a)}return o}

function sigCore(arr,cfg){
  const n=arr.length,c=arr.map(d=>d.close);
  const R=rsi(c,cfg.pr),S=stoch(R,cfg.ps),K=sma(S,cfg.pk),D=sma(K,cfg.pd),E20=ema(c,20),E50=ema(c,50),E200=ema(c,200);
  /* const obs=findOB(arr);  — 이번 비교에 안 씀 */
  const Ln=cfg.tl==='D'?D:K;
  const sideAt=i=>{
    if(i<2||K[i]==null||D[i]==null||K[i-1]==null||D[i-1]==null||Ln[i]==null||Ln[i-1]==null||Ln[i-2]==null)return 0;
    let up,dn;const sm=cfg.sm;
    if(sm==='cross'){
      up=K[i-1]<=D[i-1]&&K[i]>D[i]&&Math.min(K[i],D[i])<=cfg.os&&K[i]>K[i-1];
      dn=K[i-1]>=D[i-1]&&K[i]<D[i]&&Math.max(K[i],D[i])>=cfg.ob&&K[i]<K[i-1];
    }else if(sm==='xany'||sm==='xturn'){ // 구간 무관 교차
      up=K[i-1]<=D[i-1]&&K[i]>D[i];dn=K[i-1]>=D[i-1]&&K[i]<D[i];
    }else if(sm==='both'){ // 꺾임 또는 K/D 교차 — 첫 꺾임이 작아 놓쳐도 뒤이은 교차로 잡음
      const tu=Ln[i-1]<=Ln[i-2]&&Ln[i]>Ln[i-1]&&(Ln[i]-Ln[i-1])>=cfg.mb,td=Ln[i-1]>=Ln[i-2]&&Ln[i]<Ln[i-1]&&(Ln[i-1]-Ln[i])>=cfg.mb;
      up=tu||(K[i-1]<=D[i-1]&&K[i]>D[i]&&K[i]>K[i-1]);dn=td||(K[i-1]>=D[i-1]&&K[i]<D[i]&&K[i]<K[i-1]);
    }else{ // 꺾임: 기준선의 직전 봉이 저점/고점이었고 이번 봉에서 방향이 바뀜
      const tu=Ln[i-1]<=Ln[i-2]&&Ln[i]>Ln[i-1]&&(Ln[i]-Ln[i-1])>=cfg.mb,td=Ln[i-1]>=Ln[i-2]&&Ln[i]<Ln[i-1]&&(Ln[i-1]-Ln[i])>=cfg.mb;
      up=tu&&(sm==='any'||Ln[i-1]<=cfg.os);dn=td&&(sm==='any'||Ln[i-1]>=cfg.ob);
    }
    if(cfg.rf){up=up&&R[i]>R[i-1];dn=dn&&R[i]<R[i-1]}
    if(cfg.t50){up=up&&c[i]>E50[i];dn=dn&&c[i]<E50[i]}
    if(cfg.t200){up=up&&c[i]>E200[i];dn=dn&&c[i]<E200[i]}
    return up?1:dn?-1:0;
  };
  // ---- 방향 심판: 추세 역행 / K 과열 고착 / 돌파 직후 반대 진입 차단 ----
  const AT=atrArr(14,arr),vavg=arr.map((_,i)=>{if(i<20)return null;let t=0;for(let k=i-20;k<i;k++)t+=arr[k].volume;return t/20});
  const bkU=arr.map((d,i)=>vavg[i]!=null&&d.high-d.low>1.5*AT[i]&&d.volume>2*vavg[i]&&d.close>d.open);
  const bkD=arr.map((d,i)=>vavg[i]!=null&&d.high-d.low>1.5*AT[i]&&d.volume>2*vavg[i]&&d.close<d.open);
  const recent=(arr,i,w)=>{for(let k=Math.max(0,i-w+1);k<=i;k++)if(arr[k])return true;return false};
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
  const sig=[],rawSig=[],blk=[];
  for(let i=1;i<n-1;i++){
    const sd=sideAt(i);if(!sd)continue;
    /* const sc=score(...); if(sc<(cfg.msc||0))continue;  — 모든 프로필 msc=0이라 이번 비교에서 뺌 */
    const mg=(cfg.sm==='cross'||cfg.sm==='xany'||cfg.sm==='xturn')?999:cfg.sm==='both'?Math.abs(K[i]-K[i-1]):(sd>0?Ln[i]-Ln[i-1]:Ln[i-1]-Ln[i]);
    const zn=sd>0?Math.min(K[i],D[i])<cfg.os:Math.max(K[i],D[i])>cfg.ob; /* pf는 SP(지지·저항) 전역이 필요해 뺌 */
    rawSig.push({i,side:sd,zn,mg});
    const why=cfg.arb?arbBlock(i,sd):null;
    if(why)blk.push({i,side:sd,why,mg});else sig.push({i,side:sd,zn,mg});
  }
  /* xs(xturn 청산)·cr(교차 목록)·divs(다이버전스)는 이번 비교에 안 씀 */
  return {n,c,R,S,K,D,E20,E50,E200,Ln,sideAt,AT,vavg,bkU,bkD,recent,pinned,pcs,sd96,spUp,upT,dnT,arbBlock,sig,rawSig,blk};
}

/* closePos(why,px)를 불러 쓰는 대신 그 인자를 돌려준다. 판정 차례·부등호는 원본 그대로. */
function checkPos(acct,price,cfg){
  let out=null;const closePos=(why,px)=>{out={why,px:px===undefined?null:px}};
  function trCfg(p){const on=+cfg.trOn,bk=+cfg.trBk;return(on>0&&bk>0&&p&&!p.live)?[on/100,bk/100]:null}
  function trTick(p){const c=trCfg(p);if(!c)return;const s=p.side;const e=p.ext==null?p.ep:p.ext;if(s>0?price>e:price<e){p.ext=price;return}p.ext=e;if(s*(e-p.ep)/p.ep<c[0])return;const L=e*(1-s*c[1]);if(s>0?price<=L:price>=L)closePos('추적청산',L)}
  const p=acct.pos;if(!p||!(price>0))return out; // 시세 로딩 전(price=0)에는 점검하지 않음
  if(p.side>0){if(price<=p.liq)closePos('강제청산',p.liq);else if(p.sl&&price<=p.sl)closePos('SL',p.sl);else if(p.tp&&price>=p.tp)closePos('TP',p.tp);else trTick(p)}
  else{if(price>=p.liq)closePos('강제청산',p.liq);else if(p.sl&&price>=p.sl)closePos('SL',p.sl);else if(p.tp&&price<=p.tp)closePos('TP',p.tp);else trTick(p)}
  return out;
}

function trTick(p,price,cfg){
  const trCfg=q=>{const on=+cfg.trOn,bk=+cfg.trBk;return(on>0&&bk>0&&q&&!q.live)?[on/100,bk/100]:null};
  let out=null;const closePos=(why,px)=>{out={why,px:px===undefined?null:px}};
  const c=trCfg(p);if(!c)return out;const s=p.side;const e=p.ext==null?p.ep:p.ext;if(s>0?price>e:price<e){p.ext=price;return out}p.ext=e;if(s*(e-p.ep)/p.ep<c[0])return out;const L=e*(1-s*c[1]);if(s>0?price<=L:price>=L)closePos('추적청산',L);
  return out;
}

const TFSEC={'1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400,'1w':604800,'1M':2592000,'3M':7776000,'6M':15552000,'12M':31104000};
const stkName=v=>v>0?'정배열':v<0?'역배열':'혼조';

function stkGate(side,acct,cfg,data){
  if(!cfg.stk)return null;
  const s=stkOf(data,cfg);
  if(s!==null&&s===side)return null;
  return `[배열 필터] ${side>0?'롱':'숏'} 진입 안 함 — ${s==null?'배열 계산 불가(봉 부족)':stkName(s)+(s===0?' (새 진입 없음)':' (반대 방향)')}`;
}

function stkExit(arr,tf,acct,cfg,busy){
  try{
    const p=acct.pos;
    if(!cfg.stk||!cfg.stkx||!cfg.auto||!p||!p.stk||busy||arr.length<202||(p.tf&&p.tf!==tf))return null;
    const bt=arr[arr.length-2].time;if(p.stkc===bt)return null;p.stkc=bt;
    const s=stkOf(arr,cfg);if(s===null||s===p.stk)return null;
    return {why:'배열 변경 청산',px:null,from:p.stk,to:s};
  }catch(e){return null}
}

function xeExit(arr,tf,acct,cfg,busy){
  try{
    const p=acct.pos;
    if(!cfg.xe||!cfg.auto||!p||!p.auto||p.live||busy||arr.length<60||(p.tf&&p.tf!==tf))return null;
    const n=arr.length,bt=arr[n-2].time;if(p.xec===bt)return null;p.xec=bt;
    if(bt+(TFSEC[tf]||0)<=p.t)return null;
    const c=arr.map(d=>d.close),a=ema(c,20)[n-2],b=ema(c,50)[n-2];
    if(!(a>0)||!(b>0))return null;
    if(p.side>0?a<b:a>b)return {why:'EMA교차 청산',px:null,e20:a,e50:b};
    return null;
  }catch(e){return null}
}

const stkOf=(arr,cfg)=>{try{const n=arr.length,m2=!!cfg.stk2;if(n<(m2?60:202))return null;const c=arr.map(d=>d.close),a=ema(c,20)[n-2],b=ema(c,50)[n-2];if(m2)return a>b?1:a<b?-1:0;const e=ema(c,200)[n-2];return a>b&&b>e?1:a<b&&b<e?-1:0}catch(x){return null}};

function mkPos(side,m,lev,tp,sl,P,feeR){var ep=P,qty=m*lev/ep;return {t:Math.floor(Date.now()/1000),side:side,ep:ep,qty:qty,m:m,lev:lev,tp:tp>0?ep*(1+side*tp/100):0,sl:sl>0?ep*(1-side*sl/100):0,liq:ep*(1-side*0.9/lev),efee:qty*ep*feeR,man:1}}

module.exports={sma,rsi,stoch,ema,atrArr,sigCore,checkPos,trTick,stkGate,stkExit,xeExit,stkOf,stkName,mkPos,TFSEC};
