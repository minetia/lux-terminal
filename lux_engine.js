/* lux-terminal 지갑 엔진. gofoint 관리자 페이지 엔진(커밋 36fea1c)의 LUX 지갑 부분을 복사해 고침.
   시험 전용: 실제 블록체인·거래소와 연결하지 않는다. 금액은 정수. 전역 이름 Lux.
   (변환·선물 함수는 2단계에서 이 파일에 추가한다) */
const Lux=(()=>{
const pad=n=>String(n).padStart(2,'0'),pad3=n=>String(n).padStart(3,'0'),ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today=()=>ymd(new Date());
const now=()=>{const d=new Date();return`${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`};
const fail=m=>{throw new Error(m)},sum=a=>a.reduce((x,y)=>x+y,0),next=a=>a.reduce((m,x)=>Math.max(m,x.id),0)+1;
const whole=(v,l,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi?v:fail(`${l}: ${lo.toLocaleString()}~${hi.toLocaleString()} 사이의 정수로 입력하세요.`);
const log=(S,w)=>S.audit.unshift({at:now(),what:w});
const MAXLUX=1e9,SUPPLY=1e9,CORP=0;
/* 주소는 번호로 늘 같게 만든다. 씨앗이 gofoint(LUX-)와 달라 주소가 겹치지 않는다 */
const hex=s=>{let o='';for(let k=0;k<5;k++){let h=(2166136261^Math.imul(k+1,0x9e3779b9))>>>0;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0}h^=h>>>16;h=Math.imul(h,0x85ebca6b)>>>0;h^=h>>>13;h=Math.imul(h,0xc2b2ae35)>>>0;h^=h>>>16;o+=(h>>>0).toString(16).padStart(8,'0')}return'0x'+o};
const addr=id=>hex('LUXT-'+id),isAddr=a=>/^0x[0-9a-fA-F]{40}$/.test(String(a)),corpAddr=hex('LUXT-COMPANY');
const code=id=>'L'+pad3(id);
const get=(S,id)=>S.members.find(m=>m.id===id);
const owner=(S,a)=>{a=String(a).trim().toLowerCase();if(a===corpAddr)return CORP;return S.members.find(x=>addr(x.id)===a)?.id??null};
/* 회사 지갑 잔액: 발행량에서 회사가 내보낸 것(from이 회사 또는 외부 입금 null)을 빼고, 회사로 들어온 것을 더한다 */
function corpBal(S){let b=SUPPLY;for(const t of S.lux.tx){if(t.st==='no')continue;if(t.from===null||t.from===CORP)b-=t.amt;if(t.to===CORP&&t.st==='done')b+=t.amt}return b}
/* 회원 LUX 잔액. 승인을 기다리는 출금은 이미 빠진 것으로 보고, 거절되면 돌아온다 */
function bal(S,id){let b=0;for(const t of S.lux.tx){if(t.st==='no')continue;if(t.to===id&&t.st==='done')b+=t.amt;if(t.from===id)b-=t.amt}return b}
const txOf=(S,f)=>S.lux.tx.filter(f);
function credit(S,to,amt,memo='시험용 지급',day=today()){const a=get(S,to);if(!a)fail('회원을 찾을 수 없습니다.');whole(amt,'넣을 LUX',1,MAXLUX);if(amt>corpBal(S))fail(`회사 지갑에 LUX가 부족합니다. 보낼 수 있는 LUX는 ${corpBal(S).toLocaleString()}입니다.`);memo=String(memo??'').trim().slice(0,40)||'시험용 지급';
 const L=S.lux,id=next(L.tx);L.tx.push({id,day,at:day===today()?now():day+' 09:00',kind:'in',from:CORP,to,addr:addr(to),amt,st:'done',memo});log(S,`LUX 넣기: ${code(to)} ${a.name}에게 ${amt.toLocaleString()} LUX (${memo})`);return id}
function send(S,from,to,amt,memo='',day=today()){const a=get(S,from);if(!a)fail('회원을 찾을 수 없습니다.');if(a.off)fail('활동이 정지된 회원은 LUX를 보낼 수 없습니다.');
 to=String(to??'').trim().toLowerCase();if(!isAddr(to))fail('받는 주소는 0x로 시작하는 42자리입니다.');whole(amt,'보낼 LUX',1,MAXLUX);const b=bal(S,from);if(amt>b)fail(`잔액이 부족합니다. 보낼 수 있는 LUX는 ${b.toLocaleString()}입니다.`);
 const o=owner(S,to);if(o===from)fail('내 주소로는 보낼 수 없습니다.');memo=String(memo??'').trim().slice(0,40);const ins=o!==null;
 const L=S.lux,id=next(L.tx);L.tx.push({id,day,at:day===today()?now():day+' 10:00',kind:ins?'move':'out',from,to:o,addr:to,amt,st:ins?'done':'wait',memo});
 log(S,ins?`LUX 내부 이동: ${code(from)} → ${o===CORP?'회사 지갑':code(o)} ${amt.toLocaleString()} LUX`:`LUX 외부 출금 요청: ${code(from)} ${amt.toLocaleString()} LUX → ${to.slice(0,10)}…`);return id}
/* 회사 지갑에서 보내기. 회원 주소면 그 회원에게 넣고, 외부 주소면 바로 내보낸다 */
function corpSend(S,to,amt,memo=''){to=String(to??'').trim().toLowerCase();if(!isAddr(to))fail('받는 주소는 0x로 시작하는 42자리입니다.');whole(amt,'보낼 LUX',1,MAXLUX);const o=owner(S,to);if(o===CORP)fail('회사 지갑 주소로는 보낼 수 없습니다.');
 if(o!==null)return credit(S,o,amt,String(memo??'').trim()||'회사 지갑에서 보냄');if(amt>corpBal(S))fail(`회사 지갑에 LUX가 부족합니다. 보낼 수 있는 LUX는 ${corpBal(S).toLocaleString()}입니다.`);
 const L=S.lux,id=next(L.tx);L.tx.push({id,day:today(),at:now(),kind:'out',from:CORP,to:null,addr:to,amt,st:'done',memo:String(memo??'').trim().slice(0,40)});log(S,`LUX 회사 지갑 외부 출금: ${amt.toLocaleString()} LUX → ${to.slice(0,10)}…`);return id}
function decide(S,id,ok){const t=S.lux.tx.find(x=>x.id===id);if(!t||t.kind!=='out'||t.st!=='wait')fail('이미 처리했거나 없는 출금 요청입니다.');t.st=ok?'done':'no';t.done=now();log(S,`LUX 외부 출금 ${ok?'승인':'거절'}: ${code(t.from)} ${t.amt.toLocaleString()} LUX`)}
/* ---- 처음 자료와 회원 ---- */
const RES0={tUSDT:1000000000000,tBTC:2000000000},CFG0=()=>({luxKrw:30,krwPerUsdt:1400,feeBp:30,quoteSec:15,minLux:100,dayMaxLux:1000000,btcSrc:'bybit',btcManual:0,reserve:{...RES0},futOn:false,maxLev:20});
const ledAdd=(S,o)=>{const L=S.ex.led;L.push({id:next(L),at:now(),day:today(),acct:'spot',...o})};
function addMember(S,name){name=String(name??'').trim().slice(0,20);if(!name)fail('이름을 입력하세요.');const id=next(S.members);S.members.push({id,code:code(id),name,off:false,joined:today()});log(S,`시험 회원 추가: ${code(id)} ${name}`);return id}
function setOff(S,id,off){const a=get(S,id);if(!a)fail('회원을 찾을 수 없습니다.');a.off=!!off;log(S,`시험 회원 ${off?'정지':'활동 재개'}: ${code(id)} ${a.name}`)}
function seed(){const S={v:1,saved:0,members:[],pin:{},lux:{tx:[]},ex:{cfg:CFG0(),led:[],conv:[],pos:[]},audit:[]};
 ledAdd(S,{who:CORP,asset:'tUSDT',amt:RES0.tUSDT,kind:'seed',ref:null});ledAdd(S,{who:CORP,asset:'tBTC',amt:RES0.tBTC,kind:'seed',ref:null});
 for(let i=1;i<=5;i++){const id=addMember(S,'시험 회원 '+i);credit(S,id,10000,'시험용 지급')}log(S,'처음 자료 만듦');return S}
/* ---- 시험용 로그인. 보안이 없는 시험용이다. 비밀번호는 4자리 숫자, 저장은 SHA-256 값만. 정하지 않은 회원은 0000 ---- */
const PINRE=/^\d{4}$/;
async function hashPin(id,pin){const d=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode('lux:'+id+':'+pin));return[...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function setPin(S,id,hash){if(!get(S,id))fail('회원을 찾을 수 없습니다.');if(!/^[0-9a-f]{64}$/.test(String(hash)))fail('비밀번호 값이 올바르지 않습니다.');S.pin[id]=hash;log(S,`시험 비밀번호 바꿈: ${code(id)}`)}
async function login(S,c,pin){const m=S.members.find(x=>x.code===String(c??'').trim().toUpperCase());const bad='회원 코드 또는 비밀번호가 맞지 않습니다.';if(!m||!PINRE.test(String(pin)))fail(bad);
 const h=S.pin[m.id],ok=h?h===await hashPin(m.id,String(pin)):String(pin)==='0000';if(!ok)fail(bad);return m.id}
/* ---- 시험 장부 (2단계): 현물 변환, 현물↔선물 이체, 시험 자산 채우기. 시험 USDT·BTC를 밖으로 보내는 함수는 없다 ---- */
const ASSETS=['LUX','tUSDT','tBTC'],DEC={LUX:0,tUSDT:6,tBTC:8},BI=BigInt,E8=100000000n,MAXN=Number.MAX_SAFE_INTEGER;
const luxPx=cfg=>Number(BI(cfg.luxKrw)*1000000n/BI(cfg.krwPerUsdt));
const exBal=(S,who,acct,asset)=>{let b=0;for(const e of S.ex.led)if(e.who===who&&e.acct===acct&&e.asset===asset)b+=e.amt;return b};
/* 화면용 숫자: "12.5" ↔ 정수 단위. 소수 자리를 넘으면 거부한다 */
function parse(asset,str){str=String(str??'').trim().replace(/,/g,'');const d=DEC[asset];if(!/^\d+(\.\d+)?$/.test(str))fail('숫자로 입력하세요.');const[i,f='']=str.split('.');if(f.length>d)fail(d?`소수 ${d}자리까지 입력할 수 있습니다.`:'정수로 입력하세요.');const v=Number(i+f.padEnd(d,'0'));if(!Number.isSafeInteger(v))fail('너무 큰 수입니다.');return v}
function fmt(asset,v){const d=DEC[asset],neg=v<0,a=BI(Math.abs(v)),u=10n**BI(d),i=(a/u).toLocaleString('ko-KR');if(!d)return(neg?'−':'')+i;let f=(a%u).toString().padStart(d,'0');const min=asset==='tUSDT'?2:8;while(f.length>min&&f.endsWith('0'))f=f.slice(0,-1);return(neg?'−':'')+i+'.'+f}
/* 한 건의 계산. 모두 BigInt 정수. 1 LUX 가격(원 가격 ÷ 환율)을 따로 자르지 않고,
   (수량 × 원 가격 × 1e6 ÷ 환율) 같은 총액을 분수 N/D로 먼저 만든 뒤 마지막에 한 번만 내린다.
   받을 양 = 내림(총액 × (1 − 수수료)), 수수료 = 총액(내림) − 받을 양. 이론값과의 차이는 1 최소 단위 미만 */
function calc(from,to,amt,lk,K,bp,xp){const a=BI(amt),Lk=BI(lk),Kn=BI(K),X=xp?BI(xp):0n,M=1000000n;let N,D,eq;
 if(from==='LUX'&&to==='tUSDT'){N=a*Lk*M;D=Kn}else if(from==='LUX'&&to==='tBTC'){N=a*Lk*M*E8;D=Kn*X}
 else if(from==='tUSDT'&&to==='LUX'){N=a*Kn;D=Lk*M}else if(from==='tBTC'&&to==='LUX'){N=a*X*Kn;D=E8*Lk*M}
 else if(from==='tUSDT'&&to==='tBTC'){N=a*E8;D=X}else if(from==='tBTC'&&to==='tUSDT'){N=a*X;D=E8}else fail('바꿀 수 없는 조합입니다.');
 eq=from==='LUX'?a:from==='tUSDT'?a*Kn/(Lk*M):a*X*Kn/(E8*Lk*M);
 const gross=N/D,out=N*(10000n-BI(bp))/(D*10000n);
 for(const v of[gross,out,eq])if(v>BI(MAXN))fail('너무 큰 금액입니다.');
 return{gross:Number(gross),out:Number(out),fee:Number(gross-out),eq:Number(eq)}}
/* 검사만 한다(바꾸지 않는다). 견적과 확정이 같은 검사를 쓴다 */
function plan(S,who,from,to,amt,P){const m=get(S,who);if(!m)fail('회원을 찾을 수 없습니다.');if(m.off)fail('활동이 정지된 회원은 변환할 수 없습니다.');
 if(!ASSETS.includes(from)||!ASSETS.includes(to)||from===to)fail('보내는 자산과 받는 자산을 다르게 골라 주세요.');
 if(!Number.isInteger(amt)||amt<1||amt>MAXN)fail('바꿀 양은 1 이상의 숫자로 입력하세요.');
 if((from==='tBTC'||to==='tBTC')&&!(Number.isInteger(P.btc)&&P.btc>0))fail('BTC 시세를 받지 못했습니다.');
 if(!(Number.isInteger(P.lux)&&P.lux>=1&&Number.isInteger(P.luxKrw)&&P.luxKrw>0&&Number.isInteger(P.krwPerUsdt)&&P.krwPerUsdt>0))fail('LUX 가격이 너무 낮습니다. 환율을 확인하세요.');
 const cf=S.ex.cfg,r=calc(from,to,amt,P.luxKrw,P.krwPerUsdt,P.bp,P.btc);
 if(r.out<1)fail('받을 양이 너무 적습니다.');
 if(r.eq<cf.minLux)fail(`1회 최소 변환은 ${cf.minLux.toLocaleString()} LUX 상당입니다.`);
 const day=today();let used=0;for(const c of S.ex.conv)if(c.who===who&&c.day===day)used+=c.eqLux||0;
 if(cf.dayMaxLux>0&&used+r.eq>cf.dayMaxLux)fail(`하루 변환 한도(${cf.dayMaxLux.toLocaleString()} LUX 상당)를 넘습니다.`);
 const have=from==='LUX'?bal(S,who):exBal(S,who,'spot',from);if(amt>have)fail(`${from==='LUX'?'LUX':'시험 '+from.slice(1)} 잔액이 부족합니다.`);
 const corp=to==='LUX'?corpBal(S):exBal(S,CORP,'spot',to);if(r.out>corp)fail('회사 보유분이 모자라 변환할 수 없습니다.');
 return r}
/* px.lux는 화면에 보이는 참고 가격(내림 6자리)일 뿐이고, 계산에는 luxKrw와 krwPerUsdt를 쓴다 */
const pxOf=(cfg,btc)=>({lux:luxPx(cfg),luxKrw:cfg.luxKrw,btc:btc??null,krwPerUsdt:cfg.krwPerUsdt,bp:cfg.feeBp});
/* 견적: 저장하지 않는다. px={btc(마이크로 USDT/BTC), now(ms)} */
function quote(S,who,from,to,amt,px){const cf=S.ex.cfg,now=px&&px.now;if(!Number.isInteger(now))fail('시각이 없습니다.');const P=pxOf(cf,px.btc),r=plan(S,who,from,to,amt,P);
 return{who,from,to,inAmt:amt,outAmt:r.out,gross:r.gross,fee:r.fee,feeAsset:to,eqLux:r.eq,px:P,sec:cf.quoteSec,quotedAt:now,expAt:now+cf.quoteSec*1000,krw:r.eq*cf.luxKrw}}
/* 확정: 모든 검사를 먼저 끝내고, 통과하면 한 번에 넣는다. 실패하면 아무것도 바꾸지 않는다 */
function convert(S,who,q,nowMs){if(!q||q.who!==who)fail('견적이 이 회원의 것이 아닙니다.');if(!Number.isInteger(nowMs))fail('시각이 없습니다.');
 if(!(Number.isInteger(q.sec)&&q.sec>=1&&q.sec<=120&&q.expAt===q.quotedAt+q.sec*1000))fail('견적이 올바르지 않습니다. 다시 견적을 받으세요.');
 if(nowMs>q.expAt)fail('견적이 만료되었습니다. 다시 견적을 받으세요.');
 if(S.ex.conv.some(c=>c.who===who&&c.quotedAt===q.quotedAt&&c.from===q.from&&c.to===q.to&&c.inAmt===q.inAmt))fail('이미 확정한 견적입니다.');
 const P=q.px;if(!P||!Number.isInteger(P.lux)||!Number.isInteger(P.bp)||P.bp<0||P.bp>1000||!(P.btc===null||Number.isInteger(P.btc)))fail('견적이 올바르지 않습니다. 다시 견적을 받으세요.');
 const r=plan(S,who,q.from,q.to,q.inAmt,P);if(r.out!==q.outAmt||r.fee!==q.fee||r.gross!==q.gross)fail('견적 값이 맞지 않습니다. 다시 견적을 받으세요.');
 const{from,to}=q,id=next(S.ex.conv),a=addr(who),day=today(),at=now();let luxTx=null;
 if(from==='LUX'||to==='LUX'){luxTx=next(S.lux.tx);S.lux.tx.push({id:luxTx,day,at,kind:'swap',from:from==='LUX'?who:CORP,to:from==='LUX'?CORP:who,addr:a,amt:from==='LUX'?q.inAmt:r.out,st:'done',memo:`변환 C#${id}`})}
 if(from!=='LUX'){ledAdd(S,{who,asset:from,amt:-q.inAmt,kind:'conv',ref:id});ledAdd(S,{who:CORP,asset:from,amt:q.inAmt,kind:'conv',ref:id})}
 if(to!=='LUX'){ledAdd(S,{who,asset:to,amt:r.gross,kind:'conv',ref:id});ledAdd(S,{who:CORP,asset:to,amt:-r.gross,kind:'conv',ref:id});
  if(r.fee>0){ledAdd(S,{who,asset:to,amt:-r.fee,kind:'fee',ref:id});ledAdd(S,{who:CORP,asset:to,amt:r.fee,kind:'fee',ref:id})}}
 S.ex.conv.push({id,at,day,who,from,to,inAmt:q.inAmt,outAmt:r.out,fee:r.fee,feeAsset:to,px:{lux:P.lux,luxKrw:P.luxKrw,btc:P.btc,krwPerUsdt:P.krwPerUsdt},quotedAt:q.quotedAt,luxTx,eqLux:r.eq});
 log(S,`변환 C#${id}: ${code(who)} ${q.inAmt.toLocaleString()} ${from} → ${r.out.toLocaleString()} ${to}`);return id}
/* 현물 ↔ 선물 시험 USDT 이체. 같은 회원의 두 계정 사이에서만 움직인다 */
function xfer(S,who,dir,amt){const m=get(S,who);if(!m)fail('회원을 찾을 수 없습니다.');if(m.off)fail('활동이 정지된 회원은 이체할 수 없습니다.');if(dir!=='s2f'&&dir!=='f2s')fail('이체 방향을 골라 주세요.');
 whole(amt,'이체할 시험 USDT',1,1e15);const src=dir==='s2f'?'spot':'fut',dst=dir==='s2f'?'fut':'spot',b=exBal(S,who,src,'tUSDT');if(amt>b)fail(`${src==='spot'?'현물':'선물'} 계정 시험 USDT가 부족합니다.`);
 ledAdd(S,{who,acct:src,asset:'tUSDT',amt:-amt,kind:'xfer',ref:null});ledAdd(S,{who,acct:dst,asset:'tUSDT',amt:amt,kind:'xfer',ref:null});
 log(S,`이체: ${code(who)} ${src==='spot'?'현물':'선물'} → ${dst==='spot'?'현물':'선물'} ${fmt('tUSDT',amt)} 시험 USDT`)}
/* 관리자: 회사 현물 계정에 시험 USDT·BTC를 채운다 */
function fund(S,asset,amt){if(asset!=='tUSDT'&&asset!=='tBTC')fail('시험 USDT 또는 시험 BTC를 고르세요.');whole(amt,'채울 양',1,asset==='tUSDT'?1e14:1e11);
 let t=0;for(const e of S.ex.led)if(e.asset===asset)t+=e.amt;if(t+amt>1e15)fail('시험 자산이 너무 많아졌습니다.');
 ledAdd(S,{who:CORP,asset,amt,kind:'seed',ref:null});log(S,`시험 자산 채우기: 회사 현물 ${fmt(asset,amt)} 시험 ${asset.slice(1)}`)}
/* 관리자 설정. 범위를 어기면 아무것도 바꾸지 않는다. dayMaxLux 0 = 하루 한도 없음 */
const CFGR={luxKrw:[1,1e6],krwPerUsdt:[1,1e7],feeBp:[0,1000],quoteSec:[1,120],minLux:[1,1e6],dayMaxLux:[0,1e9],btcManual:[0,1e13]};
function setCfg(S,patch){const cf=S.ex.cfg,keys=Object.keys(patch||{});if(!keys.length)fail('바꿀 값이 없습니다.');const nx={};
 for(const k of keys){if(k==='btcSrc'){if(patch[k]!=='bybit'&&patch[k]!=='manual')fail('BTC 시세 출처는 Bybit 또는 수동입니다.');nx[k]=patch[k]}
  else if(CFGR[k])nx[k]=whole(patch[k],{luxKrw:'LUX 원화 가격',krwPerUsdt:'원/USDT 환율',feeBp:'수수료(bp)',quoteSec:'견적 유효 초',minLux:'최소 LUX',dayMaxLux:'하루 최대 LUX',btcManual:'BTC 수동가'}[k],...CFGR[k]);
  else fail('바꿀 수 없는 설정입니다: '+k)}
 const t={...cf,...nx};if(!(luxPx(t)>=1))fail('이 환율에서는 LUX 가격이 1 마이크로 USDT보다 낮아집니다.');
 const ch=keys.filter(k=>cf[k]!==nx[k]);Object.assign(cf,nx);if(ch.length)log(S,'변환 설정: '+ch.map(k=>`${k} ${nx[k]}`).join(', '))}
function stats(S){const c=S.ex.conv;return{members:S.members.length,conv:c.length,convByPair:c.reduce((o,x)=>{const k=x.from+'→'+x.to;o[k]=(o[k]||0)+1;return o},{}),corp:{LUX:corpBal(S),tUSDT:exBal(S,CORP,'spot','tUSDT'),tBTC:exBal(S,CORP,'spot','tBTC')},luxPx:luxPx(S.ex.cfg),waiting:S.lux.tx.filter(t=>t.kind==='out'&&t.st==='wait').length}}
/* ---- 자료 검사. 맞으면 true ---- */
function check(S){try{
 const I=Number.isInteger,T=x=>typeof x==='string',B=x=>typeof x==='boolean',D=x=>/^\d{4}-\d\d-\d\d$/.test(x),A=x=>{if(!x)throw 0},uniq=a=>A(new Set(a.map(x=>x.id)).size===a.length);
 A(S&&S.v===1&&Array.isArray(S.members)&&S.lux&&Array.isArray(S.lux.tx)&&S.ex&&Array.isArray(S.ex.led)&&Array.isArray(S.ex.conv)&&Array.isArray(S.audit)&&S.pin&&typeof S.pin==='object');
 const ids=new Set();for(const a of S.members){A(I(a.id)&&a.id>0&&!ids.has(a.id)&&T(a.name)&&B(a.off)&&a.code===code(a.id));ids.add(a.id)}A(S.members.length);
 uniq(S.lux.tx);let ext=0;
 for(const t of S.lux.tx){A(I(t.id)&&D(t.day)&&T(t.at)&&I(t.amt)&&t.amt>0&&t.amt<=MAXLUX&&['done','wait','no'].includes(t.st)&&T(t.memo)&&isAddr(t.addr)&&(t.done===undefined||T(t.done)));
  if(t.kind==='in')A((t.from===null||t.from===CORP)&&ids.has(t.to)&&t.st==='done');
  else if(t.kind==='move')A(ids.has(t.from)&&(ids.has(t.to)||t.to===CORP)&&t.from!==t.to&&t.st==='done');
  else if(t.kind==='swap')A(t.st==='done'&&(t.from===CORP&&ids.has(t.to)||t.to===CORP&&ids.has(t.from)));
  else{A(t.kind==='out'&&(ids.has(t.from)||t.from===CORP)&&t.to===null);if(t.st!=='no')ext+=t.amt}}
 let mem=0;for(const a of S.members){const b=bal(S,a.id);A(b>=0);mem+=b}const cb=corpBal(S);A(cb>=0);A(mem+cb+ext===SUPPLY);
 /* 시험 장부 */
 const X=S.ex,cf=X.cfg;A(cf&&I(cf.luxKrw)&&cf.luxKrw>0&&I(cf.krwPerUsdt)&&cf.krwPerUsdt>0&&I(cf.feeBp)&&cf.feeBp>=0&&cf.feeBp<=1000&&I(cf.quoteSec)&&cf.quoteSec>=1&&cf.quoteSec<=120&&I(cf.minLux)&&cf.minLux>=1&&I(cf.dayMaxLux)&&cf.dayMaxLux>=0&&['bybit','manual'].includes(cf.btcSrc)&&I(cf.btcManual)&&cf.btcManual>=0);
 uniq(X.led);const tot={tUSDT:0,tBTC:0},seedSum={tUSDT:0,tBTC:0},xf={tUSDT:0,tBTC:0},by={},byRef=new Map();
 for(const e of X.led){A(I(e.id)&&I(e.amt)&&(e.who===CORP||ids.has(e.who))&&['spot','fut'].includes(e.acct)&&['tUSDT','tBTC'].includes(e.asset)&&['conv','fee','xfer','pnl','margin','seed'].includes(e.kind));tot[e.asset]+=e.amt;if(e.kind==='seed')seedSum[e.asset]+=e.amt;if(e.kind==='xfer')xf[e.asset]+=e.amt;const k=e.who+'|'+e.acct+'|'+e.asset;by[k]=(by[k]||0)+e.amt;
  if(e.kind==='conv'||e.kind==='fee'){A(I(e.ref));let r=byRef.get(e.ref);if(!r)byRef.set(e.ref,r=[]);r.push(e)}}
 for(const k in by)A(by[k]>=0);A(tot.tUSDT===seedSum.tUSDT&&tot.tBTC===seedSum.tBTC&&xf.tUSDT===0&&xf.tBTC===0);
 uniq(X.conv);const sw=new Map(S.lux.tx.filter(t=>t.kind==='swap').map(t=>[t.id,t])),used=new Set();
 for(const c of X.conv){A(I(c.id)&&ids.has(c.who)&&ASSETS.includes(c.from)&&ASSETS.includes(c.to)&&c.from!==c.to&&I(c.inAmt)&&c.inAmt>0&&I(c.outAmt)&&c.outAmt>0&&I(c.fee)&&c.fee>=0&&I(c.eqLux));
  const R=byRef.get(c.id);A(R&&R.some(e=>e.who===c.who));const net={};for(const e of R){A(e.who===CORP||e.who===c.who);const k=(e.who===CORP?'C':'M')+e.asset;net[k]=(net[k]||0)+e.amt}
  for(const as of['tUSDT','tBTC']){A((net['C'+as]||0)+(net['M'+as]||0)===0);A((net['M'+as]||0)===(c.from===as?-c.inAmt:c.to===as?c.outAmt:0))}
  if(c.from==='LUX'||c.to==='LUX'){const t=sw.get(c.luxTx);A(t&&!used.has(t.id)&&t.amt===(c.from==='LUX'?c.inAmt:c.outAmt)&&(c.from==='LUX'?t.from===c.who&&t.to===CORP:t.to===c.who&&t.from===CORP));used.add(t.id)}else A(c.luxTx===null)}
 for(const t of sw.values())A(used.has(t.id));
 for(const a of S.audit)A(T(a.at)&&T(a.what));
 for(const k in S.pin)A(ids.has(+k)&&/^[0-9a-f]{64}$/.test(S.pin[k]));
 return true}catch{return false}}
return{SUPPLY,CORP,MAXLUX,corpAddr,hex,isAddr,addr,code,today,now,sum,whole,log,get,owner,bal,corpBal,txOf,credit,send,corpSend,decide,addMember,setOff,seed,check,hashPin,setPin,login,ASSETS,DEC,luxPx,exBal,parse,fmt,quote,convert,xfer,fund,setCfg,stats}})();
if(typeof module!=='undefined')module.exports=Lux;
