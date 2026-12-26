/* 봇 상세 가격 차트 (시험용).
   모양과 지표 계산(EMA 20·50·200, 거래량, K·D·RSI(StochRSI), 지지·저항 박스, 1m~12M 봉, 전체화면)은 btc-pon 터미널 화면의 차트 부분을
   읽기만 해서 같은 방식으로 다시 쓴 것이다. 매매 신호·자동매매·로그인·API 코드는 가져오지 않았다. 화살표는 이 봇의 체결로만 그린다.
   차트 라이브러리: TradingView Lightweight Charts 4.1.3 (lux_chart_lib.js, btc-pon 과 같은 것).
   캔들은 Bybit 공개 캔들(api.bybit.com, 이미 쓰는 같은 주소)만 쓴다. 키·주문·서명·웹소켓 없음. 엔진은 읽기만 한다. */
const LuxChart=(()=>{
const TFS=['1m','5m','15m','30m','1h','4h','1d','1w','1M','3M','6M','12M'];
const IV={'1m':'1','5m':'5','15m':'15','30m':'30','1h':'60','4h':'240','1d':'D','1w':'W','1M':'M','3M':'M','6M':'M','12M':'M'};
const SEC={'1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400,'1w':604800,'1M':2592000,'3M':7776000,'6M':15552000,'12M':31104000};
const SYNN={'3M':3,'6M':6,'12M':12};
const KL='https://api.bybit.com/v5/market/kline?category=spot&symbol=BTCUSDT';
const P={pr:14,ps:14,pk:3,pd:3,os:25,ob:75},TARGET=2000;
const UP='#20e3a0',DN='#ff5a5f',BLU='#5aa9ff',FOUR='#f0b90b',GR='#4b5563';
const E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),usd=v=>v/1e6,U=v=>Lux.fmt('tUSDT',v),P2=v=>(v/1e6).toLocaleString('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmt=(x,d=2)=>x==null||isNaN(x)?'-':Number(x).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
/* 시간 표시는 btc-pon 과 같이 한국시간(UTC+9) 고정 */
const KP=n=>String(n).padStart(2,'0'),KD=t=>new Date((t+32400)*1000);
const TL=t=>{const d=KD(t);return`${String(d.getUTCFullYear()).slice(2)}-${KP(d.getUTCMonth()+1)}-${KP(d.getUTCDate())} ${KP(d.getUTCHours())}:${KP(d.getUTCMinutes())} KST`};
const TK=(t,ty)=>{const d=KD(t);return ty===0?String(d.getUTCFullYear()):ty===1?`${d.getUTCFullYear()}-${KP(d.getUTCMonth()+1)}`:ty===2?`${KP(d.getUTCMonth()+1)}/${KP(d.getUTCDate())}`:`${KP(d.getUTCHours())}:${KP(d.getUTCMinutes())}`};
/* ---- 지표 (btc-pon 과 같은 식) ---- */
function ema(a,n){const k=2/(n+1);let e=null;return a.map(v=>{e=e==null?v:v*k+e*(1-k);return e})}
function rsi(c,n){const o=Array(c.length).fill(null);if(c.length<=n)return o;let g=0,l=0;for(let i=1;i<=n;i++){const d=c[i]-c[i-1];d>0?g+=d:l-=d}g/=n;l/=n;o[n]=l===0?100:100-100/(1+g/l);for(let i=n+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;o[i]=l===0?100:100-100/(1+g/l)}return o}
function stoch(r,n){return r.map((v,i)=>{if(i<n-1)return null;const w=r.slice(i-n+1,i+1);if(w.some(x=>x==null))return null;const mn=Math.min(...w),mx=Math.max(...w);return mx===mn?50:(v-mn)/(mx-mn)*100})}
const sma=(a,n)=>a.map((_,i)=>{if(i<n-1)return null;let s=0;for(let j=i-n+1;j<=i;j++){if(a[j]==null)return null;s+=a[j]}return s/n});
function pivots(arr,L,Rr,hi){const p=[];for(let i=L;i<arr.length-Rr;i++){let ok=true;for(let k=1;k<=L&&ok;k++)if(hi?arr[i-k]>=arr[i]:arr[i-k]<=arr[i])ok=false;for(let k=1;k<=Rr&&ok;k++)if(hi?arr[i+k]>arr[i]:arr[i+k]<arr[i])ok=false;if(ok)p.push(i)}return p}
/* 지지·저항 박스: 좌우 8봉 피벗 저점·고점을 봉 종류별 허용 폭으로 묶고, 현재가 아래 2개는 지지, 위 2개는 저항 */
function srZones(data,tf,price){try{if(data.length<30||!(price>0))return[];const L=8,lo=data.map(d=>d.low),hi=data.map(d=>d.high),pts=[];
 pivots(lo,L,L,false).forEach(i=>pts.push({v:lo[i],t:data[i].time}));pivots(hi,L,L,true).forEach(i=>pts.push({v:hi[i],t:data[i].time}));pts.sort((a,b)=>a.v-b.v);
 const tol=({'1m':.002,'5m':.003,'15m':.004,'30m':.005,'1h':.006,'4h':.01,'1d':.015,'1w':.02,'1M':.03,'3M':.04,'6M':.05,'12M':.06})[tf]||.01,cl=[];
 pts.forEach(p=>{const c=cl[cl.length-1];if(c&&p.v<=c.hi*(1+tol)){c.n++;c.hi=p.v;c.t=Math.min(c.t,p.t)}else cl.push({n:1,lo:p.v,hi:p.v,t:p.t})});
 const mk=c=>{const m=(c.lo+c.hi)/2,h=Math.max(c.hi-c.lo,m*.004);return{n:c.n,t:c.t,m,lo:m-h/2,hi:m+h/2}};
 const lv=cl.map(mk),pick=a=>{const s=a.filter(x=>x.n>=2);return(s.length>=2?s:a).slice(0,2)};
 const dn=pick(lv.filter(x=>x.hi<price*0.999).sort((a,b)=>b.m-a.m)),up=pick(lv.filter(x=>x.lo>price*1.001).sort((a,b)=>a.m-b.m));
 return dn.map(x=>({t:x.t,hi:x.hi,lo:x.lo,fill:'rgba(59,130,246,.16)',line:'rgba(96,165,250,.85)',label:'지지 x'+x.n})).concat(up.map(x=>({t:x.t,hi:x.hi,lo:x.lo,fill:'rgba(245,158,11,.16)',line:'rgba(251,191,36,.85)',label:'저항 x'+x.n})))}catch(e){return[]}}
/* ---- 3·6·12개월 봉은 Bybit 월봉을 달력(1월 시작) 기준으로 묶어 만든다 ---- */
const RAWM=new Map();
function aggM(list,tf){const n=SYNN[tf];if(!n)return list;const rows=list.map(k=>[+k[0],+k[1],+k[2],+k[3],+k[4],+k[5]||0]).sort((a,b)=>a[0]-b[0]),out=[];
 rows.forEach(k=>{const d=new Date(k[0]),b=Date.UTC(d.getUTCFullYear(),Math.floor(d.getUTCMonth()/n)*n,1),l=out[out.length-1];if(l&&l[0]===b){l[2]=Math.max(l[2],k[2]);l[3]=Math.min(l[3],k[3]);l[4]=k[4];l[5]+=k[5]}else out.push([b,k[1],k[2],k[3],k[4],k[5]])});return out.reverse()}
const toBars=a=>a.map(k=>({time:Math.floor(+k[0]/1000),open:+k[1],high:+k[2],low:+k[3],close:+k[4],volume:+k[5]||0})).filter(d=>d.time>0&&d.open>0&&d.high>0&&d.low>0&&d.close>0).sort((x,y)=>x.time-y.time);
/* ---- 상태 ---- */
let card=null,main=null,sub=null,cs=null,vol=null,e20=null,e50=null,e200=null,ks=null,ds=null,rs=null,zp=null,bp=null;
let tf='15m',candles=[],idx=new Map(),A=null,bid=null,lines=[],lsig='',msig='',loadAt=0,tryAt=0,tok=0,state='idle',extra=null,tmr=null,cur=null,lastMs=[],lastL=[],zAt=0,zoneN=0,syncing=false,pw=0,pwT=null;
/* 상자(박스) 그리기: btc-pon 과 같은 방식(시리즈 프리미티브) */
class ZonePrim{constructor(){this.z=[]}attached(p){this.ch=p.chart;this.sr=p.series;this.rq=p.requestUpdate}detached(){this.rq=null}set(z){this.z=z;if(this.rq)this.rq()}updateAllViews(){}
 paneViews(){const me=this;return[{zOrder:()=>'bottom',renderer:()=>({draw:tg=>tg.useMediaCoordinateSpace(({context:cx,mediaSize:ms})=>{me.z.forEach(o=>{const y1=me.sr.priceToCoordinate(o.hi),y2=me.sr.priceToCoordinate(o.lo);if(y1==null||y2==null)return;
  let x=0;if(o.t!=null){const xx=me.ch.timeScale().timeToCoordinate(o.t);x=xx==null?0:Math.max(0,xx)}const top=Math.min(y1,y2);cx.fillStyle=o.fill;cx.fillRect(x,top,ms.width-x,Math.abs(y2-y1));
  if(o.line){cx.strokeStyle=o.line;cx.lineWidth=1;cx.beginPath();cx.moveTo(x,y1);cx.lineTo(ms.width,y1);cx.moveTo(x,y2);cx.lineTo(ms.width,y2);cx.stroke()}
  if(o.label){cx.fillStyle=o.line||'#aaa';cx.font='10px sans-serif';cx.textAlign='right';cx.fillText(o.label,ms.width-44,top+11)}})})})}];}}
function build(){card=document.createElement('section');card.className='card chartcard';card.id='chc';
 card.innerHTML=`<div class="chh"><h2>가격 차트 <span class="mut">BTC/USDT · Bybit 공개 시세</span></h2><button type="button" id="ch-fs" title="차트와 보조지표만 화면 가득 보기 (다시 누르면 원래대로)">⛶ 차트 전체화면</button></div>
 <div class="tfs" id="ch-tfs" role="tablist">${TFS.map(t=>`<button type="button" data-tf="${t}" role="tab">${t}</button>`).join('')}<span class="mut chk">EMA <b style="color:#3b82f6">20</b> <b style="color:#f59e0b">50</b> <b style="color:#e879f9">200</b> · 박스=지지·저항</span></div>
 <div class="chleg"><span class="up">▲ 매수</span><span class="dn">▼ 매도</span><span class="mut">(이 봇의 체결)</span><span class="mut" id="ch-px"></span></div>
 <div class="chbox"><div id="lxmain"></div><div class="lxedge" id="lxedge"></div><div class="chmsg" id="ch-msg" hidden></div></div>
 <div class="chbar mut"><span style="color:#22d3ee">━ K</span><span style="color:#f59e0b">━ D</span><span style="color:#a78bfa">━ RSI</span><span id="ch-ind"></span><span id="ch-hov"></span></div>
 <div class="chbox"><div id="lxsub"></div></div>
 <div class="chinfo" id="ch-info"></div>`;
 card.querySelector('#ch-tfs').addEventListener('click',e=>{const b=e.target.closest('[data-tf]');if(b&&b.dataset.tf!==tf)setTf(b.dataset.tf)});
 card.querySelector('#ch-fs').onclick=fsToggle;
 const base={layout:{background:{color:'#12161f'},textColor:'#7d8699'},grid:{vertLines:{color:'#1b2030'},horzLines:{color:'#1b2030'}},rightPriceScale:{borderColor:'#232938'},timeScale:{borderColor:'#232938',timeVisible:true,rightOffset:6,tickMarkFormatter:TK},localization:{timeFormatter:TL},
  crosshair:{mode:0,vertLine:{style:2,width:1,color:'#9aa3b8aa',labelBackgroundColor:'#2b3245'},horzLine:{style:2,width:1,color:'#9aa3b8aa',labelBackgroundColor:'#2b3245'}},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},autoSize:true};
 main=LightweightCharts.createChart(card.querySelector('#lxmain'),base);sub=LightweightCharts.createChart(card.querySelector('#lxsub'),base);
 sub.priceScale('right').applyOptions({scaleMargins:{top:0.06,bottom:0.06}});main.applyOptions({timeScale:{visible:false}});
 cs=main.addCandlestickSeries({upColor:UP,downColor:DN,borderVisible:false,wickUpColor:UP,wickDownColor:DN,priceFormat:{type:'price',precision:2,minMove:0.01}});
 vol=main.addHistogramSeries({priceScaleId:'vol',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false});main.priceScale('vol').applyOptions({scaleMargins:{top:.82,bottom:0}});
 e20=main.addLineSeries({color:'#3b82f6',lineWidth:1,priceLineVisible:false,lastValueVisible:false});e50=main.addLineSeries({color:'#f59e0b',lineWidth:1,priceLineVisible:false,lastValueVisible:false});e200=main.addLineSeries({color:'#e879f9',lineWidth:2,priceLineVisible:false,lastValueVisible:false});
 ks=sub.addLineSeries({color:'#22d3ee',lineWidth:2,priceLineVisible:true,priceLineStyle:2,autoscaleInfoProvider:()=>({priceRange:{minValue:0,maxValue:100}})});ds=sub.addLineSeries({color:'#f59e0b',lineWidth:2,priceLineVisible:true,priceLineStyle:2,lastValueVisible:true});rs=sub.addLineSeries({color:'#a78bfa',lineWidth:1,priceLineVisible:false,lastValueVisible:false});
 zp=new ZonePrim();bp=new ZonePrim();try{cs.attachPrimitive(zp);ks.attachPrimitive(bp)}catch(e){console.warn('primitive',e)}
 ks.createPriceLine({price:P.os,color:'#7d8699',lineStyle:2,lineWidth:1,axisLabelVisible:true,title:''});ks.createPriceLine({price:P.ob,color:'#7d8699',lineStyle:2,lineWidth:1,axisLabelVisible:true,title:''});
 bp.set([{hi:100,lo:P.ob,fill:'rgba(255,90,95,.09)'},{hi:P.os,lo:0,fill:'rgba(32,227,160,.09)'}]);
 main.timeScale().subscribeVisibleLogicalRangeChange(()=>requestAnimationFrame(edge));
 [[main,sub],[sub,main]].forEach(([a,b])=>a.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(syncing||!r)return;syncing=true;try{b.timeScale().setVisibleLogicalRange(r)}catch(e){}syncing=false}));
 /* 두 차트의 가격 눈금 폭을 같게 */
 const syncPW=()=>{try{const w=Math.max(main.priceScale('right').width(),sub.priceScale('right').width(),60);if(w!==pw){pw=w;main.priceScale('right').applyOptions({minimumWidth:w});sub.priceScale('right').applyOptions({minimumWidth:w})}}catch(e){}};pwT=setInterval(syncPW,1200);setTimeout(syncPW,300);
 let xs=false;const xsync=(from,p)=>{if(xs)return;xs=true;try{const i=p&&p.time?idx.get(p.time):null;if(i==null){(from==='main'?sub:main).clearCrosshairPosition()}else if(from==='main')sub.setCrosshairPosition(A.K[i]==null?0:A.K[i],p.time,ks);else main.setCrosshairPosition(candles[i].close,p.time,cs)}catch(e){}xs=false};
 main.subscribeCrosshairMove(p=>{hover(p.time);xsync('main',p)});sub.subscribeCrosshairMove(p=>{hover(p.time);xsync('sub',p)});
 mark()}
/* 화면 밖에 있는 선(상한·하한·손절·평균단가·익절가)은 범위를 늘리지 않고, 가격축 위·아래 끝에 라벨만 보인다 */
let edgeSig='';
function edge(){if(!card||!cs)return;const box=card.querySelector('#lxedge'),el=card.querySelector('#lxmain');if(!box||!el)return;let h='';
 try{const H=el.clientHeight,pt=cs.coordinateToPrice(0),pb=cs.coordinateToPrice(H);if(pt!=null&&pb!=null&&H>0){const up=[],dn=[];lastL.forEach(o=>{if(!o.title)return;if(o.price>pt)up.push(o);else if(o.price<pb)dn.push(o)});
  up.sort((a,b)=>a.price-b.price);dn.sort((a,b)=>b.price-a.price);
  const tag=(o,i,top)=>`<span class="lxe" style="background:${o.color};${top?'top':'bottom'}:${2+i*19}px" data-t="${top?'up':'dn'}">${top?'▲':'▼'} ${o.title} ${fmt(o.price,2)}</span>`;
  h=up.map((o,i)=>tag(o,i,true)).join('')+dn.map((o,i)=>tag(o,i,false)).join('')}}catch(e){}
 if(h!==edgeSig){edgeSig=h;box.innerHTML=h}
 try{const w=main.priceScale('right').width();box.style.right=(w+4)+'px'}catch(e){}}
function mark(){if(!card)return;card.querySelectorAll('#ch-tfs button').forEach(b=>b.classList.toggle('on',b.dataset.tf===tf))}
function msg(t){const m=card.querySelector('#ch-msg');m.hidden=!t;m.textContent=t||''}
/* 전체화면: 차트와 보조지표만 화면 가득 */
function fsToggle(){const on=!card.classList.contains('fs');card.classList.toggle('fs',on);document.body.classList.toggle('chfs',on);const b=card.querySelector('#ch-fs');b.textContent=on?'✕ 전체화면 해제':'⛶ 차트 전체화면';
 try{if(on){card.requestFullscreen&&card.requestFullscreen()}else if(document.fullscreenElement){document.exitFullscreen()}}catch(e){}[60,400].forEach(m=>setTimeout(()=>window.dispatchEvent(new Event('resize')),m))}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&card&&card.classList.contains('fs')){card.classList.remove('fs');document.body.classList.remove('chfs');card.querySelector('#ch-fs').textContent='⛶ 차트 전체화면';setTimeout(()=>window.dispatchEvent(new Event('resize')),60)}});
function setTf(v){tf=v;candles=[];idx=new Map();A=null;lsig=msig='';RAWM.clear();cs.setData([]);vol.setData([]);[e20,e50,e200,ks,ds,rs].forEach(s=>s.setData([]));zp.set([]);mark();load(true)}
/* ---- 자료 받기 (Bybit 공개 캔들만) ---- */
async function get(url){const c=new AbortController(),t=setTimeout(()=>c.abort(),6000);try{const r=await fetch(url,{signal:c.signal,cache:'no-store'});const j=await r.json();const L=j&&j.result&&j.result.list;if(!Array.isArray(L))throw 0;return L}finally{clearTimeout(t)}}
const raw=L=>{if(!SYNN[tf])return L;L.forEach(k=>RAWM.set(+k[0],[+k[0],+k[1],+k[2],+k[3],+k[4],+k[5]||0]));return aggM([...RAWM.values()],tf)};
async function load(first){const my=++tok;tryAt=Date.now();if(first){state='load';msg('캔들을 불러오는 중…')}
 try{if(first)RAWM.clear();const L=await get(`${KL}&interval=${IV[tf]}&limit=1000`);if(my!==tok)return;const b=toBars(raw(L));if(!b.length)throw 0;
  candles=b;state='ok';loadAt=Date.now();msg('');setAll(first);if(first)backfill(my)}
 catch{if(my!==tok)return;if(first||!candles.length){state='fail';msg('캔들 자료를 받지 못했습니다. 잠시 뒤 다시 시도합니다.')}}}
async function backfill(my){if(SYNN[tf])return;let g=0;while(candles.length<TARGET&&g++<4){if(my!==tok)return;
 try{const L=await get(`${KL}&interval=${IV[tf]}&limit=1000&end=${candles[0].time*1000-1}`);if(my!==tok)return;const f=candles[0].time,add=toBars(L).filter(d=>d.time<f);if(!add.length)break;
  const rg=main.timeScale().getVisibleLogicalRange();candles=add.concat(candles);setAll(false);if(rg){syncing=true;try{main.timeScale().setVisibleLogicalRange({from:rg.from+add.length,to:rg.to+add.length})}catch(e){}syncing=false}}catch{break}
 await new Promise(r=>setTimeout(r,150))}}
/* ---- 계산과 그리기 ---- */
function calc(){const c=candles.map(d=>d.close),R=rsi(c,P.pr),S=stoch(R,P.ps),K=sma(S,P.pk),D=sma(K,P.pd);A={E20:ema(c,20),E50:ema(c,50),E200:ema(c,200),R,K,D}}
const ln=(arr)=>candles.map((d,i)=>arr[i]==null?{time:d.time}:{time:d.time,value:arr[i]});
function setAll(first){calc();idx=new Map(candles.map((d,i)=>[d.time,i]));
 cs.setData(candles);vol.setData(candles.map(d=>({time:d.time,value:d.volume,color:d.close>=d.open?'#20e3a033':'#ff5a5f33'})));
 e20.setData(ln(A.E20));e50.setData(ln(A.E50));e200.setData(ln(A.E200));ks.setData(ln(A.K));ds.setData(ln(A.D));rs.setData(ln(A.R));
 zones();if(first){const n=candles.length,mob=innerWidth<=900;main.timeScale().setVisibleLogicalRange({from:n-(mob?70:120),to:n+6})}
 lsig=msig='';paint()}
function zones(){zAt=Date.now();const z=srZones(candles,tf,candles.length?candles[candles.length-1].close:0);zoneN=z.length;zp.set(z)}
/* 현재가로 마지막 캔들을 움직인다 (해당 봉의 시간 범위 안일 때만, 일·시간 봉은 새 봉도 만든다) */
function live(px){if(!px||!candles.length||!A)return;const now=Math.floor(Date.now()/1000),last=candles[candles.length-1],v=usd(px),sp=SEC[tf],cal=tf==='1w'||/M$/.test(tf);let c;
 const inLast=cal?(now>=last.time&&now<last.time+sp*(tf==='1w'?1:(SYNN[tf]||1))+86400*3):(now>=last.time&&now<last.time+sp);
 if(inLast){c={time:last.time,open:last.open,high:Math.max(last.high,v),low:Math.min(last.low,v),close:v,volume:last.volume};candles[candles.length-1]=c}
 else if(!cal&&now>=last.time+sp){const t=now-now%sp;c={time:t,open:last.close,high:Math.max(last.close,v),low:Math.min(last.close,v),close:v,volume:0};candles.push(c);idx.set(t,candles.length-1)}else return;
 calc();const i=candles.length-1;cs.update(c);vol.update({time:c.time,value:c.volume,color:c.close>=c.open?'#20e3a033':'#ff5a5f33'});
 [[e20,A.E20],[e50,A.E50],[e200,A.E200],[ks,A.K],[ds,A.D],[rs,A.R]].forEach(([s,a])=>s.update(a[i]==null?{time:c.time}:{time:c.time,value:a[i]}));
 if(Date.now()-zAt>15000)zones()}
/* 마우스·손가락 위치의 값을 위 줄에 */
function hover(t){const h=card&&card.querySelector('#ch-hov');if(!h)return;if(!t||!A){h.innerHTML='';return}const i=idx.get(t);if(i==null)return;const d=candles[i],chg=(d.close-d.open)/d.open*100;
 h.innerHTML=`<span class="mut">${TL(d.time)}</span> O ${fmt(d.open,1)} H ${fmt(d.high,1)} L ${fmt(d.low,1)} C ${fmt(d.close,1)} <span class="${chg>=0?'up':'dn'}">${fmt(chg)}%</span> · 거래량 ${fmt(d.volume,1)} · EMA ${fmt(A.E20[i],0)}/${fmt(A.E50[i],0)}/${fmt(A.E200[i],0)} · K ${fmt(A.K[i],1)} D ${fmt(A.D[i],1)} RSI ${fmt(A.R[i],1)}`}
function paint(){if(!cur||state==='idle'||!candles.length)return;const{S,b}=cur;
 /* 체결 표시: 매수 ▲ 초록 아래, 매도 ▼ 빨강 위 (이 봇의 체결만, 체결 시각이 속한 봉에) */
 /* fills(넘겨받은 줄 배열, 나눠 받기 2단계)가 있으면 그것으로, 없으면 장부 S.ex.bt 로(지금과 같음) */
 const F=(b?(Array.isArray(cur.fills)?cur.fills:S.ex.bt||[]):[]).filter(f=>b&&f.bot===b.id&&Number.isFinite(f.tickAt)),first=candles[0].time;
 const at=s=>{let lo=0,hi=candles.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(candles[m].time<=s)lo=m;else hi=m-1}return candles[lo].time};
 const ms=F.map(f=>({time:at(Math.floor(f.tickAt/1000)),s:Math.floor(f.tickAt/1000),side:f.side})).filter(m=>m.s>=first).sort((a,d)=>a.time-d.time).map(m=>m.side==='buy'?{time:m.time,position:'belowBar',color:UP,shape:'arrowUp',size:1}:{time:m.time,position:'aboveBar',color:DN,shape:'arrowDown',size:1});
 const sg=bid+'|'+tf+'|'+first+'|'+ms.map(m=>m.time+m.shape).join(',');lastMs=ms;if(sg!==msig){msig=sg;cs.setMarkers(ms)}
 /* 가로선 (그리드 칸·범위·손절, 분할매수 평균단가·익절가) */
 const L=[],ex=[];const add=(v,color,title,dash,w)=>{L.push({price:usd(v),color,lineWidth:w||1,lineStyle:dash,axisLabelVisible:!!title,title:title||''})};
 if(!b||b.st==='closed'){} /* 종료된 봇: 선은 그리지 않고 체결 ▲▼만 */
 else if(b.type==='grid'){const c=b.cfg,lv=Lux.gridLv(c);lv.forEach((v,i)=>{if(i===0)add(v,BLU,'하한',0,2);else if(i===lv.length-1)add(v,BLU,'상한',0,2);else add(v,GR,'',2,1)});ex.push(usd(c.low),usd(c.high));if(c.stopPx)add(c.stopPx,DN,'손절',0,1)}
 else{const s=b.state;if(b.cfg.trig&&b.cfg.trig!=='time'&&s.lastPx!=null&&b.st!=='closed'){const nd=Math.floor(s.lastPx*(10000-b.cfg.dropBp)/10000);add(nd,'#c084fc','다음 하락 매수',2,1)}
 if(s.heldSat>0){const avg=Math.round(s.costU*1e8/s.heldSat);add(avg,FOUR,'평균단가',2,1);ex.push(usd(avg));const tp=b.cfg.tpBp;if(tp){const t=Math.round(avg*(1+tp/10000));add(t,UP,'익절가',0,1);ex.push(usd(t))}}}
 extra=ex;lastL=L;const ls=JSON.stringify(L)+bid;if(ls!==lsig){lsig=ls;lines.forEach(l=>cs.removePriceLine(l));lines=L.map(o=>cs.createPriceLine(o))}
 info();edge();requestAnimationFrame(edge)}
function info(){if(!cur||!card)return;const{S,b}=cur,el=card.querySelector('#ch-info');let h='';
 if(!b)h='<span>오른쪽 [내 봇]에서 봇을 고르면 그 봇의 체결 ▲▼와 선이 차트에 나옵니다.</span>';
 else if(b.st==='closed')h='<span>종료된 봇입니다. 가격 선은 그리지 않고, 이 봇의 체결 ▲▼만 보입니다.</span>';
 else if(b.type==='grid'){const c=b.cfg,hc=b.state.cells.filter(x=>x.held).length,px=cur.px,lv=Lux.gridLv(c);let at='—';if(px){at=px<c.low?'범위 아래':px>c.high?'범위 위':`${lv.findIndex((v,i)=>i<lv.length-1&&px>=v&&px<lv[i+1])+1}번 칸`}
  h=`<span>범위 <b>${U(c.low)} ~ ${U(c.high)}</b></span><span>${c.cells}칸 · 칸 폭 <b>${U(Math.floor((c.high-c.low)/c.cells))}</b></span><span>현재 위치 <b>${at}</b></span><span>보유 칸 <b>${hc}/${c.cells}</b></span>${c.stopPx?`<span>손절 <b class="dn">${U(c.stopPx)}</b></span>`:''}`}
 else{const s=b.state,c=b.cfg;let nx;if(b.st==='on'&&s.nextAt){const d=Math.max(0,Math.round((s.nextAt-Date.now())/1000));nx=`${new Date(s.nextAt).toLocaleTimeString('ko-KR')} (${d>=60?Math.floor(d/60)+'분 ':''}${d%60}초 뒤)`}else nx=b.st==='on'?'—':'꺼져 있어 예정 없음';
  const avg=s.heldSat>0?Math.round(s.costU*1e8/s.heldSat):0;
  h=`<span>평균단가 <b>${avg?P2(avg):'—'}</b></span><span>익절가 <b class="up">${avg&&c.tpBp?P2(Math.round(avg*(1+c.tpBp/10000)))+` (+${(c.tpBp/100).toFixed(2)}%)`:avg?'없음':'—'}</b></span>${b.cfg.trig==='drop'?'':`<span>다음 매수 <b>${nx}</b></span>`}${b.cfg.trig&&b.cfg.trig!=='time'&&s.lastPx!=null?`<span>다음 하락 매수 <b style="color:#c084fc">${P2(Math.floor(s.lastPx*(10000-b.cfg.dropBp)/10000))} (−${(b.cfg.dropBp/100).toFixed(2)}%)</b></span>`:''}`}
 if(el.dataset.h!==h){el.dataset.h=h;el.innerHTML=h}
 edge();
 const px=cur.px;card.querySelector('#ch-px').textContent=px?`현재가 ${U(px)}`:'현재가 없음';
 if(A&&candles.length){const i=candles.length-1,K=A.K[i],z=K==null?'':K<=P.os?'과매도':K>=P.ob?'과매수':'중립';card.querySelector('#ch-ind').innerHTML=K==null?'':` &nbsp; K <b>${fmt(K,1)}</b> D <b>${fmt(A.D[i],1)}</b> RSI <b>${fmt(A.R[i],1)}</b> · ${z}`}}
/* 바깥에서 부르는 곳: 상세 화면을 그릴 때마다 */
function show(slot,S,b,px,fills){if(typeof LightweightCharts==='undefined'){slot.innerHTML='<section class="card"><h2>가격 차트</h2><div class="mut">차트 라이브러리를 불러오지 못했습니다.</div></section>';return}
 if(!card)build();const nb=b?b.id:null,fresh=bid!==nb;cur={S,b,px,fills};
 if(fresh){bid=nb;lsig=msig='';extra=null;if(state!=='ok'){candles=[];idx=new Map();A=null}}
 if(card.parentNode!==slot)slot.appendChild(card);mark();
 if(state==='idle'){load(true)}else if(state==='fail'){if(Date.now()-tryAt>15000)load(true)}else if(state==='ok'&&Date.now()-loadAt>60000&&Date.now()-tryAt>20000)load(false)
 if(state==='ok')live(px);paint();if(!tmr)tmr=setInterval(info,1000)}
/* 전체화면 중: 화면은 그대로 두고 값만 갱신 */
function refresh(S,b,px,fills){if(!card)return;cur={S,b,px,fills};if(state==='ok')live(px);paint()}
function hide(){tok++;state='idle';bid=null;cur=null;if(tmr){clearInterval(tmr);tmr=null}if(card){if(card.classList.contains('fs')){card.classList.remove('fs');document.body.classList.remove('chfs');try{document.fullscreenElement&&document.exitFullscreen()}catch(e){}}if(card.parentNode)card.remove()}}
/* 선물 표시용 공개 길 (위의 현물 ▲▼·봇 선 코드와는 따로 동작한다).
   futPane(): 지금 차트와 캔들 줄을 {chart,series}로 내준다(차트가 아직 없으면 null).
   futMarks(list): 선물 표시를 캔들 줄에 올린다. list가 배열이면 현물 ▲▼와 시각순으로 섞어 같이 올리고(12-25 2412, 전에는 현물 ▲▼를 가렸다), null이면 현물 ▲▼만 남는다.
   현물 쪽 setMarkers 호출은 그대로 두되 가운데서 받아 두고, 선물 표시가 켜져 있는 동안에는 섞어서 올린다. */
let fm=null,fOwn=null,fRaw=null;
const fmix=()=>(fOwn||[]).concat(fm.map(m=>{const{meta,...r}=m;return r})).sort((a,b)=>a.time-b.time); /* 현물 ▲▼ + 선물 표시, 시각순(라이브러리가 요구) */
function futPane(){return main&&cs?{chart:main,series:cs}:null}
function futMarks(list){if(!cs)return false;
 if(!fRaw){fOwn=lastMs||[];fRaw=cs.setMarkers.bind(cs);cs.setMarkers=m=>{fOwn=m||[];fRaw(fm?fmix():fOwn)}}
 fm=Array.isArray(list)?list:null;
 try{fRaw(fm?fmix():fOwn);return true}catch(e){return false}}
return{show,hide,refresh,futPane,futMarks,TFS,get iv(){return tf},get candles(){return candles},get state(){return state},get marks(){return lastMs},get hlines(){return lastL},get fs(){return !!(card&&card.classList.contains('fs'))},get zones(){return zoneN},get price(){return y=>cs.coordinateToPrice(y)},get edges(){return card?[...card.querySelectorAll('#lxedge .lxe')].map(x=>x.textContent):[]},get fill(){if(!cs||!candles.length||!main)return null;const r=main.timeScale().getVisibleLogicalRange();if(!r)return null;const a=Math.max(0,Math.ceil(r.from)),b=Math.min(candles.length-1,Math.floor(r.to));let hi=-1e18,lo=1e18;for(let i=a;i<=b;i++){hi=Math.max(hi,candles[i].high);lo=Math.min(lo,candles[i].low)}const y1=cs.priceToCoordinate(hi),y2=cs.priceToCoordinate(lo),H=card.querySelector('#lxmain').clientHeight;return y1==null||y2==null||!H?null:(y2-y1)/H},get ind(){return A}}})();
