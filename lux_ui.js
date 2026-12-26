/* lux-terminal 회원 화면 공통 코드: 머리글, 로그인 확인, 시세 표시, 내역 목록. 자료(엔진·저장)는 바꾸지 않고 읽기만 한다.
   외부로 부르는 주소는 Bybit 공개 시세(현재가 조회) 하나뿐이다. */
const LuxUI=(()=>{
const $=i=>document.getElementById(i),E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),N=n=>Number(n).toLocaleString('ko-KR');
let tt,quiet=0;const toast=m=>{const t=$('toast');if(!t||quiet||!m)return;t.textContent=m;t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,4500)};
/* 서버 장부 모드(app.srv)에서는 로그인한 회원 = 구글 회원(서버가 알려 준 번호). PIN 세션은 쓰지 않는다 */
let SRVAPP=null;
const login=()=>SRVAPP?(SRVAPP.me>0?{id:SRVAPP.me,at:0}:null):LuxStore.login.get();
const NM={LUX:'LUX',tUSDT:'시험 USDT',tBTC:'시험 BTC'},fa=(a,v)=>Lux.fmt(a,v)+' '+NM[a],plain=(a,v)=>Lux.fmt(a,v).replace(/,/g,'');
/* 보이는 회원 번호: 구글 승인 회원은 L01 꼴(gno), 나머지는 엔진 code (lux_srv.js 의 no·noOf). lux_srv.js 가 없는 화면은 엔진 code 그대로 */
const hasNo=()=>typeof LuxSrv!=='undefined'&&LuxSrv&&typeof LuxSrv.no==='function';
const noM=m=>hasNo()?LuxSrv.no(m):(m&&m.code)||'';
const noOf=(S,id)=>hasNo()?LuxSrv.noOf(S,id):Lux.code(id);
const party=(S,x)=>x===null?'외부':x===Lux.CORP?'회사 지갑':`${noOf(S,x)} ${E(Lux.get(S,x)?.name||'')}`;
/* ---- Bybit 공개 시세 (BTCUSDT 현재가). 30초 넘게 못 받으면 "가격 없음" ---- */
const BYBIT='https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT';
const usd6=v=>{const m=/^(\d+)(?:\.(\d+))?$/.exec(String(v??'').trim());if(!m)return 0;const n=Number(m[1]+(m[2]||'').slice(0,6).padEnd(6,'0'));return Number.isSafeInteger(n)?n:0};
let PX={btc:null,at:0,tried:0};
async function fetchBybit(){try{const c=new AbortController(),t=setTimeout(()=>c.abort(),5000),r=await fetch(BYBIT,{signal:c.signal,cache:'no-store'});clearTimeout(t);const j=await r.json(),px=usd6(j?.result?.list?.[0]?.lastPrice);PX.tried=Date.now();if(px>0){const it=j.result.list[0],n=v=>{const x=Number(v);return isFinite(x)?x:null};PX.btc=px;PX.at=Date.now();PX.t={chg:n(it.price24hPcnt),hi:n(it.highPrice24h),lo:n(it.lowPrice24h)};return px}}catch{PX.tried=Date.now()}return null}
const price=()=>PX.btc&&Date.now()-PX.at<=30000?PX.btc:null;
const ticker=()=>PX.at&&Date.now()-PX.at<=30000?PX.t:null;

/* ---- 화면 표시 전용 시세(여러 코인). 거래·변환에는 쓰지 않음. 주소는 Bybit 공개 시세(tickers)뿐, 심볼만 다름 ---- */
const COINS=[['ETH','이더리움'],['SOL','솔라나'],['XRP','리플 XRP'],['ZRX','0x ZRX'],['ONDO','온도 ONDO'],['SUI','수이 SUI']];
const TK={};
async function fetchCoin(sym){const c=new AbortController(),t=setTimeout(()=>c.abort(),5000);try{const r=await fetch('https://api.bybit.com/v5/market/tickers?category=spot&symbol='+sym+'USDT',{signal:c.signal,cache:'no-store'}),j=await r.json(),it=j?.result?.list?.[0],p=Number(it?.lastPrice);TK[sym]=p>0?{p,chg:Number(it.price24hPcnt),at:Date.now()}:{p:null,at:Date.now(),none:true}}catch{if(TK[sym])TK[sym].err=true}finally{clearTimeout(t)}}
const fetchCoins=()=>Promise.all(COINS.map(c=>fetchCoin(c[0])));
const coinNone=sym=>!!(TK[sym]&&TK[sym].none);
const coin=sym=>{const x=TK[sym];return x&&x.p&&Date.now()-x.at<=30000?x:null};
const fmtP=x=>x>=1000?x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):x>=1?x.toLocaleString('en-US',{minimumFractionDigits:4,maximumFractionDigits:4}):x.toLocaleString('en-US',{minimumFractionDigits:6,maximumFractionDigits:6});
const priceInfo=()=>({px:PX.btc||null,at:PX.at||null});
const priceAge=()=>PX.at?Math.max(0,Math.round((Date.now()-PX.at)/1000)):null;
/* 변환 견적용: Bybit, 못 받으면 관리자 수동가, 그것도 없으면 null (BTC 쌍은 막힌다) */
async function btcForQuote(S){const cf=S.ex.cfg;
 if(cf.btcSrc==='bybit'){const p=await fetchBybit();if(p)return{btc:p,src:'Bybit 공개 시세'}}
 if(cf.btcManual>0)return{btc:cf.btcManual,src:cf.btcSrc==='bybit'?'관리자 수동가 (Bybit 시세를 받지 못해 대신 씀)':'관리자 수동가'};
 return{btc:null,src:null}}
/* ---- 자산 평가 (BigInt, 마지막에 한 번만 내림). btc는 마이크로 USDT/BTC 또는 null ---- */
function value(S,id,btc){const cf=S.ex.cfg,K=BigInt(cf.krwPerUsdt),M=1000000n,lux=Lux.bal(S,id),su=Lux.exBal(S,id,'spot','tUSDT'),fu=Lux.exBal(S,id,'fut','tUSDT'),sb=Lux.exBal(S,id,'spot','tBTC'),bots=(S.ex.bots||[]).filter(b=>b.who===id&&b.st!=='closed'),bc=bots.reduce((a,b)=>a+Lux.botBal(S,b.id,'tUSDT'),0),bs=bots.reduce((a,b)=>a+Lux.botBal(S,b.id,'tBTC'),0);
 const luxU=BigInt(lux)*BigInt(cf.luxKrw)*M/K,btcU=btc?BigInt(sb)*BigInt(btc)/100000000n:0n,spotU=luxU+BigInt(su)+btcU,futU=BigInt(fu),botBtcU=btc?BigInt(bs)*BigInt(btc)/100000000n:0n,botU=BigInt(bc)+botBtcU,krw=u=>Number(u*K/M),luxK=lux*cf.luxKrw;
 return{lux,su,fu,sb,luxU:Number(luxU),btcU:Number(btcU),spotU:Number(spotU),futU:Number(futU),botU:Number(botU),totU:Number(spotU+futU+botU),botC:bc,botS:bs,botN:bots.length,spotK:luxK+krw(BigInt(su)+btcU),futK:krw(futU),botK:krw(botU),totK:luxK+krw(BigInt(su)+btcU)+krw(futU)+krw(botU),luxK,usdK:krw(BigInt(su+fu)),btcK:krw(btcU),btcPx:btc,hasBtc:!!btc}}
/* ---- 내역: LUX 이동(변환에 딸린 swap은 빼고), 변환, 현물↔선물 이체를 한 목록으로. 시각 내림차순 ---- */
function history(S,id){const o=[];
 for(const t of S.lux.tx){if(t.kind==='swap'||(t.from!==id&&t.to!==id))continue;o.push({at:t.at,k:'lux',t,sid:t.id})}
 for(const c of S.ex.conv)if(c.who===id)o.push({at:c.at,k:'conv',c,sid:c.id});
 for(const e of S.ex.led)if(e.kind==='xfer'&&e.who===id&&e.amt<0)o.push({at:e.at,k:'xfer',e,sid:e.id});
 return o.sort((a,b)=>a.at<b.at?1:a.at>b.at?-1:b.sid-a.sid)}
/* 한 줄 모양: {ic, title, sub, amt, cls, sub2} */
function rowOf(S,id,h){
 if(h.k==='conv'){const c=h.c;return{ic:'⇄',title:`변환 ${NM[c.from]} → ${NM[c.to]}`,sub:E(c.at),amt:'+'+fa(c.to,c.outAmt),cls:'up',sub2:'−'+fa(c.from,c.inAmt)}}
 if(h.k==='xfer'){const e=h.e,s2f=e.acct==='spot';return{ic:'⤓',title:`이체 ${s2f?'현물 → 선물':'선물 → 현물'}`,sub:E(e.at),amt:Lux.fmt('tUSDT',-e.amt)+' 시험 USDT',cls:'',sub2:''}}
 const t=h.t,mine=t.from===id,st=t.st==='wait'?'승인 대기':t.st==='no'?'거절(돌려받음)':'';
 if(t.kind==='out')return{ic:'↗',title:'외부 출금'+(st?` · ${st}`:t.st==='done'?' · 승인 완료':''),sub:E(t.at)+(t.memo?' · '+E(t.memo):''),amt:'−'+N(t.amt)+' LUX',cls:t.st==='no'?'gr':'dn',sub2:E(t.addr.slice(0,10))+'…'}
 if(t.kind==='in')return{ic:'↘',title:'받음 · '+party(S,t.from),sub:E(t.at)+(t.memo?' · '+E(t.memo):''),amt:'+'+N(t.amt)+' LUX',cls:'up',sub2:''}
 return{ic:mine?'↗':'↘',title:(mine?'보냄 · ':'받음 · ')+party(S,mine?t.to:t.from),sub:E(t.at)+(t.memo?' · '+E(t.memo):''),amt:(mine?'−':'+')+N(t.amt)+' LUX',cls:mine?'dn':'up',sub2:''}}
const recHtml=(S,id,h)=>{const r=rowOf(S,id,h);return`<div class="rec"><div class="dot">${r.ic}</div><div class="m"><b>${r.title}</b><small>${r.sub}</small></div><div class="a ${r.cls}">${E(r.amt)}${r.sub2?`<small>${r.sub2}</small>`:''}</div></div>`};
/* ---- 나눠 받은 내역 (서버 나눠 받기 2단계, app.slim===true 일 때만 쓴다. 아니면 위 history 그대로) ----
   tx(LUX 이동)·conv(변환)·xfer(이체) 를 app.rows 로 따로 받아 시각순으로 합친다.
   한 종류라도 더 있으면(more) 그 종류가 받은 가장 옛 줄보다 새 줄만 보여 준다 → 안 받은 옛 줄이 새 줄 사이에 끼는 빠짐·겹침이 없다.
   (줄 번호는 시각과 같이 커지므로 안 받은 줄은 모두 그 종류의 가장 옛 받은 줄보다 옛것이다.) 변환에 딸린 swap 줄은 history 와 같이 뺀다.
   rows() 가 null(404 → 지금 길) 이면 null 을 돌려주고, 화면은 지금 코드로 다시 그린다. 네트워크 오류는 던진다. */
const HK={lux:'tx',conv:'conv',xfer:'xfer'};
const hCmp=(a,b)=>a.at<b.at?1:a.at>b.at?-1:b.sid-a.sid;
const hItem=(k,r)=>k==='lux'?{at:r.at,k:'lux',t:r,sid:r.id}:k==='conv'?{at:r.at,k:'conv',c:r,sid:r.id}:{at:r.at,k:'xfer',e:r,sid:r.id};
function hView(d,ks){let it=[],bd=null,bk=null,more=false;
 for(const k of ks){const x=d[k];for(const r of x.rows)if(!(k==='lux'&&r.kind==='swap'))it.push(hItem(k,r));
  if(x.more&&x.rows.length){more=true;const o=x.rows[x.rows.length-1],c={at:o.at,sid:o.id};if(!bd||hCmp(c,bd)<0){bd=c;bk=k}}}
 it.sort(hCmp);if(bd)it=it.filter(h=>hCmp(h,bd)<=0);return{rows:it,more,bind:bk}}
async function histSlim(app,id,f,want,limit){const ks=f==='all'||!f?['lux','conv','xfer']:[f],d={};
 for(const k of ks){const r=await app.rows(HK[k],{limit});if(r===null)return null;d[k]=r}
 let v=hView(d,ks);
 for(let i=0;i<40&&v.more&&v.rows.length<want;i++){const r=await app.rows(HK[v.bind],{more:true});if(r===null)return null;d[v.bind]=r;v=hView(d,ks)}
 return{rows:v.rows,more:v.more}}
/* 목록 한 칸: 첫 first(10)건 → [더 보기] step(10)건씩. 받는 중·받기 실패(다시 시도)·더 없음을 목록 밑에 그린다.
   o={box,load(want)→{rows,more}|null,html(row),first,step,noMore,none(없음 칸 id),count(d)}. 새 체결 뒤에는 app.rows 가 새 줄만 받는다 */
function pager(o){let want=o.first||10,busy=false,dirty=false,d=null,fail=null,off=false,last=null;const step=o.step||10;
 const stEl=()=>{let e=$('pg-'+o.box);if(!e){e=document.createElement('div');e.id='pg-'+o.box;e.className='mut';e.style.cssText='margin-top:10px;text-align:center';$(o.box).after(e)}return e};
 function paint(){if(off)return;const e=stEl(),rows=d?d.rows.slice(0,want):[],hasMore=!!d&&(d.more||d.rows.length>want);
  const h=(d?rows.map(o.html).join(''):'');if($(o.box).innerHTML!==h)$(o.box).innerHTML=h;
  if(o.none){const n=$(o.none);if(n)n.hidden=!d||rows.length>0}
  const s=fail?`<div class="dn" role="alert">내역을 받지 못했습니다. ${E(fail.message||'')}</div><button class="g full" type="button" data-pg="retry" style="margin-top:6px">다시 시도</button>`
   :!d||busy?'<div class="mut" role="status">내역을 받는 중…</div>'
   :hasMore&&!o.noMore?'<button class="g full" type="button" data-pg="more">더 보기</button>'
   :rows.length>0&&!o.noMore?'<div class="mut">더 이상 내역이 없습니다.</div>':'';
  if(last!==s){e.innerHTML=s;last=s}
  if(o.count)o.count(d,rows)}
 async function run(){if(off)return;if(busy){dirty=true;return}busy=true;paint();
  try{do{dirty=false;const r=await o.load(want);if(r===null){pg.off();return}d=r;fail=null}while(dirty)}catch(e){fail=e}finally{busy=false}paint()}
 const pg={update:run,reset(){want=o.first||10;d=null;fail=null;last=null;return run()},
  more(){want+=step;return run()},
  off(){if(off)return;off=true;const e=$('pg-'+o.box);if(e)e.remove()}};
 document.addEventListener('click',ev=>{const b=ev.target&&ev.target.closest&&ev.target.closest('#pg-'+o.box+' button');if(!b||off)return;if(b.dataset.pg==='more')pg.more();else if(b.dataset.pg==='retry')run()});
 return pg}
/* 내역 목록 상자(이력·지갑·이체·변환 화면 공통, 12-26 대표: 처음 10건 → [더 보기] 10건씩). 나눠 받기(app.slim)면 histSlim, 아니면 장부(history) 전체에서 같은 단위로 보여 준다.
   o={box,none,kind()→'all'|'lux'|'conv'|'xfer',html(S,id,h),count(d)}. 길이 바뀌면(404 → 지금 길) 목록을 새로 만든다 */
function histBox(o){let pg=null,sl=null,a=null,id=null;
 const load=w=>{if(a.slim===true)return histSlim(a,id,o.kind(),w);const f=o.kind();return{rows:history(a.S,id).filter(h=>f==='all'||h.k===f),more:false}};
 return{update(app,who){a=app;id=who;const s=app.slim===true;if(pg&&sl!==s){pg.off();pg=null}sl=s;
   if(!pg)pg=pager({box:o.box,none:o.none,first:10,step:10,load,html:h=>o.html(a.S,id,h),count:o.count});return pg.update()},
  reset(){if(pg)return pg.reset()}}}
/* ---- 머리글 ---- */
const LOGO='<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#f0b90b"/><path d="M9 7h4v14h10v4H9z" fill="#181a20"/></svg>';
function mount(title){const h=$('hd');if(!h)return;
 h.innerHTML=`<header class="hd"><a class="logo" href="main.html" aria-label="LUX Terminal 메인으로">${LOGO}<span>LUX <b>Terminal</b></span></a><div class="hr"><span class="chip" id="who"></span><button class="g" id="out" type="button">로그아웃</button></div></header>`;
 if(title){const s=$('subhd');if(s)s.innerHTML=`<a href="main.html">← 메인</a><h1>${E(title)}</h1>`}
 $('out').onclick=leave}
/* [관리자]는 구글 세션이 있으면 LuxAuth.me().adm===true 이고 그 회원이 지금 회원일 때만 그린다(아니면 아예 없음).
   구글 세션이 없으면 로컬 Lux.isAdm(넘어가는 동안 잠김 방지). 머리글 맨 끝(로그아웃 다음) */
const GA=()=>typeof LuxAuth!=='undefined'&&LuxAuth&&typeof LuxAuth.me==='function'?LuxAuth:null;
let admBusy=false;
async function admMenu(S,id){const hr=document.querySelector('#hd .hr');if(!hr||admBusy)return;let a=$('adm');
 const A=GA();let ok=false;
 if(A&&A.session()){admBusy=true;try{const m=await A.me();ok=!!(m&&m.ok&&m.adm===true&&m.member&&m.member.id===id)}catch(e){ok=false}finally{admBusy=false}}
 /* 넘어가는 동안(구글 세션 없음): 로컬 PIN 관리자는 그대로 링크를 본다 — 잠김 방지. 서버 쪽 일은 admin.html 이 구글 adm 으로 따로 막는다 */
 else ok=Lux.isAdm(S,id);
 a=$('adm');if(!ok){if(a)a.remove();return}
 if(a)return;a=document.createElement('a');a.id='adm';a.className='admb';a.href='admin.html';a.textContent='관리자';hr.appendChild(a)}
/* 로그아웃: PIN 세션을 지우고, 구글 세션이 있으면 그것도 나간다(남겨 두면 login.html 이 곧바로 다시 들여보냄) */
async function leave(){LuxStore.login.clear();const A=GA();if(A&&A.session()){try{await A.signOut()}catch(e){}}location.replace('login.html')}
const here=()=>{const n=String(location.pathname||'').split('/').pop();return /^[a-z0-9_]+\.html$/i.test(n)?n:'main.html'};
/* 로그인 없음: 구글 세션이 있으면 login.html 이 회원을 확인하고 이 화면으로 돌려보낸다(?next=) */
const toLogin=()=>location.replace(GA()&&GA().session()?'login.html?next='+here():'login.html');
/* ---- 서버 장부 모드 화면 ---- */
const srvOn=()=>{try{return LuxStore.srvWanted()}catch(e){return false}};
/* 다시 읽은 때 새로 고침은 한 번만(30초 안에 또 하지 않음). 서버 상태가 사본과 달라졌을 때 쓴다 */
function reloadOnce(){try{const k='lux_srv_rl',t=Number(sessionStorage.getItem(k))||0;if(Date.now()-t<30000)return;sessionStorage.setItem(k,String(Date.now()))}catch(e){return}location.reload()}
/* 머리 아래 상태 띠: 불러오는 중·연결 끊김·처리 기다리는 중. 값 영역(main)은 끊기면 흐리게 */
function srvBar(){let b=$('srvbar');if(b)return b;const h=$('hd');if(!h)return null;b=document.createElement('div');b.id='srvbar';b.setAttribute('role','status');b.style.cssText='padding:6px 14px;font-size:13px;position:sticky;top:0;z-index:8;background:#0b0e11';
 b.innerHTML='<div id="srvst" class="mut"></div><div id="srvpend" class="note" style="margin:0"></div>';h.after(b);return b}
function srvPaint(app){srvBar();const st=$('srvst'),m=document.querySelector('main');if(!st)return;
 if(app.gone){st.className='dn';st.textContent='서버 장부 설정이 바뀌었습니다. 화면을 다시 불러옵니다.';reloadOnce();return}
 if(!app.loaded){const e=app.err;st.className=e?'dn':'mut';st.innerHTML=e?E(e.msg)+(/^(auth|tok|member|aal2)$/.test(e.code)?' <a href="login.html">로그인 화면으로</a>':''):'서버 장부를 불러오는 중…';if(m)m.hidden=true;return}
 if(m){m.hidden=false;m.style.opacity=app.stale?'.55':'';m.style.transition='opacity .2s'}
 if(app.stale){const a=app.gotAt?Math.max(0,Math.round((Date.now()-app.gotAt)/1000)):null;st.className='dn';st.textContent='서버 연결 끊김'+(a==null?'':' · 마지막으로 받은 값은 '+a+'초 전')+' — 옛 값을 흐리게 보여 줍니다.'}
 else{st.className='mut';st.textContent=''}}
/* 서버 명령 한 건을 보내고 결과까지 보여 준다. btns 는 처리 동안 잠글 단추들. 처리했으면 true, 아니면 false(오류 글은 화면에 표시) */
async function srvAct(app,btns,fn,args,okMsg){const pe=()=>$('srvpend'),say=(t,c)=>{srvBar();const e=pe();if(e){e.textContent=t;e.className=c||'note'}};
 const was=btns.map(b=>b.disabled);btns.forEach(b=>b.disabled=true);say('서버로 보냄 · 처리 기다리는 중');
 try{await app.act(fn,...args);say(okMsg||'처리했습니다.');toast(okMsg||'처리했습니다.');return true}
 catch(e){say(e.message,'dn');toast(e.message);return false}
 finally{btns.forEach((b,i)=>b.disabled=was[i])}}
function bootSrv(o){mount(o.title);let app;
 app=LuxStore.app(()=>{srvPaint(app);const S=app.S;if(!S||!app.me)return;const id=app.me,m=Lux.get(S,id)||{code:Lux.code(id),name:'',off:false};
  admMenu(S,id);const w=$('who');if(w)w.innerHTML=`${E(noM(m))}<small>${E(m.name)}${m.off?' · 정지':''}</small>`;document.body.hidden=false;o.draw(S,id,m)},toast,{slim:true});
 SRVAPP=app;document.body.hidden=false;srvBar();srvPaint(app);app.boot();setInterval(()=>app.sync(),o.sync||5000);setInterval(()=>srvPaint(app),5000);return app}
/* 구글 회원인데 이 기기 장부에 그 번호가 없을 때만(로컬 모드 전용 — 서버 장부 모드는 서버 장부에 회원이 있다): 서버(lux_me)가 확인한 번호·코드가 같으면
   회원 한 줄을 덧붙인다(잔액 0, 다른 자료 그대로). 엔진 함수 없이 app.run 안에서 push — run 이 Lux.check 를 한다. 구글 세션이 없거나 서버와 다르면 false(지금처럼 나감) */
let fix=0;/* 0 안 함 · 1 하는 중(그동안 다시 그려져도 나가지 않음) · 2 끝 */
async function fixMe(app,id){const A=GA();if(!A||!A.session())return false;
 let me;try{me=await A.me()}catch(e){return false}
 if(!me||!me.ok||!me.member||me.member.id!==id||me.member.code!==Lux.code(id))return false;
 const nn=id-1000,two=hasNo()&&LuxSrv.GNO.test(me.member.no||'')&&id>1000&&me.member.no==='L'+String(nn).padStart(2,'0');
 const name=String(me.member.name||'').trim().slice(0,20)||(two?me.member.no:Lux.code(id));
 const r=two?LuxSrv.memberRow(nn,name):{id,code:Lux.code(id),name,off:false,adm:false};
 return app.run(s=>{if(!Lux.get(s,id))s.members.push(r)},'이 기기 장부에 회원 번호 '+(two?me.member.no:me.member.code)+' 한 줄을 넣었습니다.')}
/* 페이지 시작: 로그인 확인(PIN 세션 또는 구글 회원) → 머리글 → 저장 불러오기 → 그리기. draw(S,id,member)
   서버 장부 모드(LuxSrv.full() + 구글 세션)면 PIN 로그인 없이 서버 장부를 읽는다. */
function boot(o){if(srvOn())return bootSrv(o);
 if(!login()){toLogin();return null}
 /* 서버가 장부를 맡게 됐는데 사본이 옛것이면: 구글 세션이 있을 때만 한 번 물어보고, 맡았으면 서버 모드로 다시 연다 */
 try{if(GA()&&GA().session()&&typeof LuxSrv!=='undefined'&&LuxSrv.pulse)setTimeout(()=>{if(LuxSrv.legacy())return;const m=LuxSrv.mode();if(m.seen&&Date.now()-m.chk<LuxSrv.RESYNC_MS){if(m.on&&m.sp)reloadOnce();return}LuxSrv.pulse().then(p=>{if(p&&p.ok&&p.on===true&&p.sp===true)reloadOnce()}).catch(()=>{})},2500)}catch(e){}
 mount(o.title);addEventListener('pageshow',()=>{if(!login())toLogin()});
 let app;app=LuxStore.app(()=>{const S=app.S,l=login();if(!S||!l)return;const m=Lux.get(S,l.id);if(!m){if(fix===0){fix=1;fixMe(app,l.id).then(ok=>{fix=2;if(!ok)leave()})}else if(fix===2)leave();return}
  admMenu(S,l.id);const w=$('who');if(w)w.innerHTML=`${E(noM(m))}<small>${E(m.name)}${m.off?' · 정지':''}</small>`;document.body.hidden=false;o.draw(S,l.id,m)},toast);
 app.boot();setInterval(()=>app.sync(),o.sync||5000);return app}
const silent=async f=>{quiet++;try{return await f()}finally{quiet--}};
return{silent,$,E,N,toast,login,NM,fa,plain,party,fetchBybit,price,priceAge,priceInfo,ticker,COINS,fetchCoins,coin,coinNone,fmtP,btcForQuote,value,history,rowOf,recHtml,mount,leave,boot,usd6,srvAct,srvOn,histSlim,pager,histBox}})();
