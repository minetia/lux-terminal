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
const RES0={tUSDT:1000000000000,tBTC:2000000000},CFG0=()=>({luxKrw:30,krwPerUsdt:1400,feeBp:30,quoteSec:15,minLux:100,dayMaxLux:1000000,btcSrc:'bybit',btcManual:0,reserve:{...RES0},futOn:false,maxLev:20,futFeeBp:55,botOn:false,botFeeBp:10,botMax:5,botMinMin:15,botMinDropBp:50});
const ledAdd=(S,o)=>{const L=S.ex.led;L.push({id:next(L),at:now(),day:today(),acct:'spot',...o})};
function addMember(S,name){name=String(name??'').trim().slice(0,20);if(!name)fail('이름을 입력하세요.');const id=next(S.members);S.members.push({id,code:code(id),name,off:false,adm:false,joined:today()});log(S,`시험 회원 추가: ${code(id)} ${name}`);return id}
function setOff(S,id,off){const a=get(S,id);if(!a)fail('회원을 찾을 수 없습니다.');a.off=!!off;log(S,`시험 회원 ${off?'정지':'활동 재개'}: ${code(id)} ${a.name}`)}
/* ---- 관리자 구분. 회원 한 줄의 adm 칸 하나로만 가린다. 메뉴도 admin.html도 isAdm 하나만 쓴다.
   옛 자료에는 adm 칸이 없다: 없으면 false로 읽되 L001(id 1)만 기본 관리자로 본다 ---- */
const admDef=id=>id===1;                                   /* 칸이 없는 옛 자료의 기본값 */
const admOf=m=>!!m&&(m.adm===undefined?admDef(m.id):m.adm===true);
function isAdm(S,id){if(!S||!Array.isArray(S.members))return false;const n=Number(id);if(!Number.isInteger(n)||n<=0)return false;return admOf(get(S,n))}
const admIds=S=>S.members.filter(admOf).map(m=>m.id);
/* 옛 자료 메꾸기: adm 칸이 없는 회원에게 칸을 만들어 준다. 자료를 불러올 때 한 번 부른다 */
function admFix(S){if(S&&Array.isArray(S.members))for(const m of S.members)if(m.adm===undefined)m.adm=admDef(m.id);return S}
/* 관리자 올리기·내리기. 바뀌면 true, 이미 그 상태면 false. 마지막 관리자는 내릴 수 없다 */
function setAdm(S,id,on){const n=Number(id);if(!Number.isInteger(n)||n<=0)fail('회원을 찾을 수 없습니다.');const a=get(S,n);if(!a)fail('회원을 찾을 수 없습니다.');
 admFix(S);on=!!on;if(admOf(a)===on)return false;
 if(on&&a.off)fail('활동이 정지된 회원은 관리자로 올릴 수 없습니다.');
 if(!on&&admIds(S).length<=1)fail('마지막 관리자는 내릴 수 없습니다. 먼저 다른 회원을 관리자로 올리세요.');
 a.adm=on;log(S,`관리자 ${on?'올림':'내림'}: ${code(n)} ${a.name}`);return true}
function seed(){const S={v:1,saved:0,members:[],pin:{},lux:{tx:[]},ex:{cfg:CFG0(),led:[],conv:[],pos:[]},audit:[]};
 ledAdd(S,{who:CORP,asset:'tUSDT',amt:RES0.tUSDT,kind:'seed',ref:null});ledAdd(S,{who:CORP,asset:'tBTC',amt:RES0.tBTC,kind:'seed',ref:null});
 for(let i=1;i<=5;i++){const id=addMember(S,'시험 회원 '+i);credit(S,id,10000,'시험용 지급')}
 get(S,1).adm=true;                                        /* 처음 자료에서는 L001만 관리자 */
 log(S,'처음 자료 만듦');return S}
/* ---- 시험용 로그인. 보안이 없는 시험용이다. 비밀번호는 4자리 숫자, 저장은 SHA-256 값만. 정하지 않은 회원은 0000 ---- */
const PINRE=/^\d{4}$/;
async function hashPin(id,pin){const d=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode('lux:'+id+':'+pin));return[...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function setPin(S,id,hash){if(!get(S,id))fail('회원을 찾을 수 없습니다.');if(!/^[0-9a-f]{64}$/.test(String(hash)))fail('비밀번호 값이 올바르지 않습니다.');S.pin[id]=hash;log(S,`시험 비밀번호 바꿈: ${code(id)}`)}
async function login(S,c,pin){const m=S.members.find(x=>x.code===String(c??'').trim().toUpperCase());const bad='회원 코드 또는 비밀번호가 맞지 않습니다.';if(!m||!PINRE.test(String(pin)))fail(bad);
 const h=S.pin[m.id],ok=h?h===await hashPin(m.id,String(pin)):String(pin)==='0000';if(!ok)fail(bad);return m.id}
/* 비밀번호가 아직 기본값 0000인지 알려 준다(확인·강제 변경은 화면 쪽 일). 정하지 않았으면 0000으로 열린다 */
async function isPin0(S,id){const a=get(S,Number(id));if(!a)return false;const h=S.pin[a.id];return h?h===await hashPin(a.id,'0000'):true}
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
/* futFeeBp는 0.001% 단위다(55 = 0.055%, 1000 = 1%). 변환 수수료 feeBp(1bp=0.01%)와 단위가 다르니 주의 */
const CFGR={luxKrw:[1,1e6],krwPerUsdt:[1,1e7],feeBp:[0,1000],quoteSec:[1,120],minLux:[1,1e6],dayMaxLux:[0,1e9],btcManual:[0,1e13],maxLev:[1,100],futFeeBp:[0,1000],botFeeBp:[0,1000],botMax:[1,50],botMinMin:[1,1440],botMinDropBp:[1,5000]};
function setCfg(S,patch){const cf=S.ex.cfg,keys=Object.keys(patch||{});if(!keys.length)fail('바꿀 값이 없습니다.');const nx={};
 for(const k of keys){if(k==='btcSrc'){if(patch[k]!=='bybit'&&patch[k]!=='manual')fail('BTC 시세 출처는 Bybit 또는 수동입니다.');nx[k]=patch[k]}
  else if(CFGR[k])nx[k]=whole(patch[k],{luxKrw:'LUX 원화 가격',krwPerUsdt:'원/USDT 환율',feeBp:'수수료(bp)',quoteSec:'견적 유효 초',minLux:'최소 LUX',dayMaxLux:'하루 최대 LUX',btcManual:'BTC 수동가',maxLev:'선물 최대 배율',futFeeBp:'선물 수수료(0.001% 단위, 55=0.055%)',botFeeBp:'봇 수수료(bp)',botMax:'회원당 최대 봇 수',botMinMin:'분할매수 최소 간격(분)',botMinDropBp:'분할매수 최소 하락률(bp)'}[k],...CFGR[k]);
  else fail('바꿀 수 없는 설정입니다: '+k)}
 const t={...cf,...nx};if(!(luxPx(t)>=1))fail('이 환율에서는 LUX 가격이 1 마이크로 USDT보다 낮아집니다.');
 const ch=keys.filter(k=>cf[k]!==nx[k]);Object.assign(cf,nx);if(ch.length)log(S,'변환 설정: '+ch.map(k=>`${k} ${nx[k]}`).join(', '))}
/* ---- 3단계: 모의 자동매매 엔진 (시험 USDT ↔ 시험 BTC). 전략은 dca(분할매수)·grid(그리드) 두 개.
   봇은 자기 "봇 계정"(장부 acct:'bot', bot:번호) 안에서만 사고판다. 상대는 회사 현물 계정(변환과 같다).
   가격은 호출하는 쪽이 넘긴다: tk={now(ms), px(마이크로 USDT/BTC 또는 null), at(그 가격을 받은 시각 ms)}.
   이 엔진은 시계·네트워크를 쓰지 않는다. 시험 USDT·BTC를 밖으로 내보내는 길은 없다. ---- */
const BOTFEE0=10,BOTMAX0=5,BOTMIN0=15,BOTDROP0=50,STALE=60000,BOTST=['off','on','noprice','fin','closed'];
const bcf=S=>{const c=S.ex.cfg;return{on:!!c.botOn,fee:c.botFeeBp??BOTFEE0,max:c.botMax??BOTMAX0,minMin:c.botMinMin??BOTMIN0,minDrop:c.botMinDropBp??BOTDROP0}};
const ensBot=S=>{if(!S.ex.bots)S.ex.bots=[];if(!S.ex.bt)S.ex.bt=[]};
const botBal=(S,id,asset)=>{let b=0;for(const e of S.ex.led)if(e.acct==='bot'&&e.bot===id&&e.asset===asset)b+=e.amt;return b};
const gb=(S,id)=>{const b=(S.ex.bots||[]).find(x=>x.id===id);return b||fail('봇을 찾을 수 없습니다.')};
const mine=(S,who,id)=>{const m=get(S,who);if(!m)fail('회원을 찾을 수 없습니다.');const b=gb(S,id);if(b.who!==who)fail('내 봇이 아닙니다.');return{m,b}};
const priceOk=tk=>tk&&Number.isInteger(tk.px)&&tk.px>0&&Number.isInteger(tk.at)&&Number.isInteger(tk.now)&&tk.now-tk.at<=STALE&&tk.now>=tk.at;
/* 칸 경계 가격. 기본(mode 없음·'amt')은 같은 금액 간격, 'pct'는 같은 % 간격(하한×(상한/하한)^(i/칸수)) */
const gridLv=(c)=>{if(c.mode==='pct'){const o=[];for(let i=0;i<=c.cells;i++)o.push(i===0?c.low:i===c.cells?c.high:Math.round(c.low*Math.pow(c.high/c.low,i/c.cells)));return o}
 const L=BI(c.low),H=BI(c.high),n=BI(c.cells),o=[];for(let i=0n;i<=n;i++)o.push(Number(L+(H-L)*i/n));return o};
/* 새 봇. 꺼진 상태로 생기고, 예산이 현물 계정에서 봇 계정으로 옮겨진다 */
function botCreate(S,who,spec,nowMs){const m=get(S,who);if(!m)fail('회원을 찾을 수 없습니다.');if(m.off)fail('활동이 정지된 회원은 봇을 만들 수 없습니다.');const k=bcf(S);
 if(!k.on)fail('관리자가 자동매매를 멈춰 두었습니다.');if(!Number.isInteger(nowMs))fail('시각이 없습니다.');
 if((S.ex.bots||[]).filter(b=>b.who===who&&b.st!=='closed').length>=k.max)fail(`봇은 한 사람당 ${k.max}개까지 만들 수 있습니다. 끝낸 봇은 정산하면 자리가 납니다.`);
 spec=spec||{};const type=spec.type,MINU=1000000;let name=String(spec.name??'').trim().slice(0,20);
 const live=(S.ex.bots||[]).filter(b=>b.who===who&&b.st!=='closed').map(b=>b.name.trim().toLowerCase());
 if(!name){const base=type==='grid'?'그리드 봇':'분할매수 봇';name=base;for(let n=2;live.includes(name.toLowerCase());n++)name=`${base} ${n}`}
 else if(live.includes(name.toLowerCase()))fail(`같은 이름의 운영 중인 봇이 있습니다: "${name}". 다른 이름을 쓰거나, 그 봇을 종료·정산한 뒤 만드세요. (종료된 봇과는 같은 이름도 됩니다)`);
 const budget=whole(spec.budget,'총 예산(시험 USDT)',MINU,1e14);let cfg,state;
 if(type==='dca'){const iv=whole(spec.intervalMin,`간격(분, ${k.minMin}분 이상)`,k.minMin,43200),per=whole(spec.perUsdt,'1회 금액(시험 USDT)',MINU,1e14),tp=spec.tpBp===undefined||spec.tpBp===null||spec.tpBp===0?0:whole(spec.tpBp,'익절률(bp)',1,1000000);
  if(per>budget)fail('1회 금액이 총 예산보다 큽니다.');cfg={intervalMin:iv,perUsdt:per,tpBp:tp,firstNow:!!spec.firstNow};state={started:false,nextAt:null,costU:0,heldSat:0};
  /* 새 조건(고르지 않으면 예전 방식: 시간 간격만) */
  const trig=spec.trig===undefined||spec.trig===null?'time':spec.trig;if(!['time','drop','either'].includes(trig))fail('매수 조건은 시간 간격·하락률·둘 중 먼저 중에서 고르세요.');
  if(trig!=='time'||spec.dropBp!=null||spec.dropMult!=null){cfg.trig=trig;
   if(trig!=='time'){if(!Number.isInteger(spec.dropBp)||spec.dropBp<k.minDrop)fail(`하락률은 ${(k.minDrop/100).toFixed(2)}% 이상이어야 합니다(관리자 설정 최소값).`);cfg.dropBp=whole(spec.dropBp,'하락률',k.minDrop,9000);const mu=spec.dropMult==null?1:spec.dropMult;if(!Number.isInteger(mu)||mu<1||mu>3)fail('하락 매수 금액 배수는 1배·2배·3배 중에서 고르세요.');cfg.dropMult=mu;
    if(per*mu>budget)fail('하락 매수 금액(1회 금액×배수)이 총 예산보다 큽니다.')}else{cfg.dropBp=0;cfg.dropMult=1}
   state.lastPx=null}}
 else if(type==='grid'){const low=whole(spec.low,'하한 가격',1,1e13),high=whole(spec.high,'상한 가격',2,1e13),n=whole(spec.cells,'칸 수',2,50),per=whole(spec.perCell,'칸당 금액(시험 USDT)',MINU,1e14),stop=spec.stopPx?whole(spec.stopPx,'손절가',1,1e13):0;
  if(high<=low)fail('상한은 하한보다 커야 합니다.');if(high-low<n)fail('가격 범위가 칸 수보다 좁습니다.');if(per>budget)fail('칸당 금액이 총 예산보다 큽니다.');if(stop&&stop>=low)fail('손절가는 하한보다 낮아야 합니다.');
  cfg={low,high,cells:n,perCell:per,stopPx:stop};
  const mode=spec.mode===undefined||spec.mode===null?'amt':spec.mode;if(!['amt','pct'].includes(mode))fail('칸 방식은 같은 금액 간격 또는 같은 % 간격 중에서 고르세요.');
  if(mode==='pct'){cfg.mode='pct';const lv=gridLv(cfg);for(let i=1;i<lv.length;i++)if(lv[i]<=lv[i-1])fail('가격 범위가 칸 수보다 좁아 같은 % 간격으로 나눌 수 없습니다.')}
  state={base:false,armed:Array(n).fill(false),cells:Array.from({length:n},()=>({held:false,sat:0,cost:0}))}}
 else fail('전략을 고르세요: 분할매수 또는 그리드.');
 const have=exBal(S,who,'spot','tUSDT');if(budget>have)fail(`현물 계정 시험 USDT가 부족합니다. 쓸 수 있는 양은 ${fmt('tUSDT',have)}입니다.`);
 ensBot(S);const id=next(S.ex.bots);S.ex.bots.push({id,who,type,name,st:'off',why:'만든 직후(꺼짐)',budget,cfg,state,created:now(),createdMs:nowMs,lastTick:nowMs,offAt:nowMs,pauseAt:null,missed:0,note:''});
 ledAdd(S,{who,acct:'spot',asset:'tUSDT',amt:-budget,kind:'botx',ref:id,bot:id});ledAdd(S,{who,acct:'bot',asset:'tUSDT',amt:budget,kind:'botx',ref:id,bot:id});
 log(S,`봇 만듦 B#${id}: ${code(who)} ${type==='dca'?'분할매수':'그리드'} 예산 ${fmt('tUSDT',budget)} 시험 USDT`);return id}
function botOn(S,who,id,nowMs){const{m,b}=mine(S,who,id);if(m.off)fail('활동이 정지된 회원은 봇을 켤 수 없습니다.');if(!bcf(S).on)fail('관리자가 자동매매를 멈춰 두었습니다.');
 if(b.st==='on')fail('이미 켜져 있습니다.');if(b.st==='fin'||b.st==='closed')fail('끝난 봇은 다시 켤 수 없습니다.');if(!Number.isInteger(nowMs))fail('시각이 없습니다.');
 if(b.type==='dca'){const s=b.state;if(!s.started){s.started=true;s.nextAt=b.cfg.firstNow?nowMs:nowMs+b.cfg.intervalMin*60000}else s.nextAt+=Math.max(0,nowMs-(b.offAt??nowMs))}else b.state.base=false;
 b.st='on';b.why='켜짐';b.offAt=null;b.pauseAt=null;b.lastTick=nowMs;b.note='';log(S,`봇 켬 B#${id}`)}
function botOff(S,who,id,nowMs){const{b}=mine(S,who,id);if(b.st!=='on')fail('켜져 있는 봇이 아닙니다.');if(!Number.isInteger(nowMs))fail('시각이 없습니다.');b.st='off';b.why='사용자가 껐습니다';b.offAt=nowMs;log(S,`봇 끔 B#${id}`)}
/* 한 번의 체결. 검사를 모두 끝낸 뒤 한 번에 넣는다. 안 되면 아무것도 바꾸지 않고 false(이유는 b.note) */
function bfill(S,b,side,tk,o){const bp=BI(bcf(S).fee),px=BI(tk.px);let sat,usd,fee,gs,gu,feeAs;
 if(side==='buy'){const U=BI(o.usdt),N=U*E8;gs=N/px;sat=N*(10000n-bp)/(px*10000n);fee=gs-sat;usd=U;feeAs='tBTC';gu=U;if(sat<1n){b.note='매수 수량이 너무 작습니다.';return false}
  if(botBal(S,b.id,'tUSDT')<o.usdt){b.note='봇 계정 시험 USDT가 부족합니다.';return false}if(exBal(S,CORP,'spot','tBTC')<Number(gs)){b.note='회사 보유 시험 BTC가 모자라 체결하지 못했습니다.';return false}}
 else{const s=BI(o.sat);gu=s*px/E8;usd=s*px*(10000n-bp)/(E8*10000n);fee=gu-usd;sat=s;feeAs='tUSDT';if(usd<1n){b.note='매도 금액이 너무 작습니다.';return false}
  if(botBal(S,b.id,'tBTC')<o.sat){b.note='봇 계정 시험 BTC가 부족합니다.';return false}if(exBal(S,CORP,'spot','tUSDT')<Number(gu)){b.note='회사 보유 시험 USDT가 모자라 체결하지 못했습니다.';return false}}
 for(const v of[sat,usd,fee,gs??0n,gu])if(v>BI(MAXN)){b.note='너무 큰 금액입니다.';return false}
 const id=next(S.ex.bt),r=(who,acct,asset,amt)=>{if(amt!==0)ledAdd(S,{who,acct,asset,amt,kind:'bot',ref:id,bot:b.id})};
 if(side==='buy'){r(b.who,'bot','tUSDT',-Number(usd));r(CORP,'spot','tUSDT',Number(usd));r(b.who,'bot','tBTC',Number(gs));r(CORP,'spot','tBTC',-Number(gs));r(b.who,'bot','tBTC',-Number(fee));r(CORP,'spot','tBTC',Number(fee))}
 else{r(b.who,'bot','tBTC',-Number(sat));r(CORP,'spot','tBTC',Number(sat));r(b.who,'bot','tUSDT',Number(gu));r(CORP,'spot','tUSDT',-Number(gu));r(b.who,'bot','tUSDT',-Number(fee));r(CORP,'spot','tUSDT',Number(fee))}
 S.ex.bt.push({id,bot:b.id,at:now(),day:today(),tickAt:tk.at,side,sat:Number(sat),px:tk.px,usdt:Number(usd),fee:Number(fee),feeAsset:feeAs,reason:o.reason,gridPx:o.gridPx??null,slip:o.gridPx==null?null:tk.px-o.gridPx,cell:o.cell??null,cost:side==='sell'?(o.cost??0):0});
 b.note='';return true}
/* 보유분을 모두 판다(정산·익절·손절). 하나라도 못 팔면 false. 판 만큼은 이미 반영되므로 호출 쪽에서 상태를 맞춘다 */
function sellAll(S,b,tk,reason){if(b.type==='dca'){const s=b.state;if(s.heldSat>0){if(!bfill(S,b,'sell',tk,{sat:s.heldSat,reason,cost:s.costU}))return false;s.heldSat=0;s.costU=0}return true}
 const lv=gridLv(b.cfg);for(let k=b.state.cells.length-1;k>=0;k--){const c=b.state.cells[k];if(!c.held)continue;if(!bfill(S,b,'sell',tk,{sat:c.sat,reason,cost:c.cost,gridPx:lv[k+1],cell:k}))return false;c.held=false;c.sat=0;c.cost=0}return true}
function giveBack(S,b){const c=botBal(S,b.id,'tUSDT');if(c>0){ledAdd(S,{who:b.who,acct:'bot',asset:'tUSDT',amt:-c,kind:'botx',ref:b.id,bot:b.id});ledAdd(S,{who:b.who,acct:'spot',asset:'tUSDT',amt:c,kind:'botx',ref:b.id,bot:b.id})}}
function closeOut(S,b,tk,reason,why){if(!sellAll(S,b,tk,reason))return false;giveBack(S,b);b.st='closed';if(tk&&Number.isInteger(tk.now))b.closedAt=tk.now;b.why=why;b.offAt=null;log(S,`봇 정산 B#${b.id}: ${why}`);return true}
/* 종료·정산(되돌릴 수 없음): 보유 BTC를 현재가에 전량 팔고, 봇 계정 시험 USDT를 현물 계정으로 돌려보낸다 */
function botClose(S,who,id,tk){const{m,b}=mine(S,who,id);if(m.off)fail('활동이 정지된 회원은 봇을 정산할 수 없습니다.');if(b.st==='closed')fail('이미 정산한 봇입니다.');
 const held=botBal(S,id,'tBTC')>0;if(held&&!(tk&&Number.isInteger(tk.px)&&tk.px>0&&Number.isInteger(tk.at)&&Number.isInteger(tk.now)&&tk.now-tk.at<=STALE&&tk.now>=tk.at))fail('BTC 시세를 받지 못해 정산할 수 없습니다. 시세가 들어온 뒤 다시 해 주세요.');
 if(!closeOut(S,b,tk,'종료 정산','사용자가 종료·정산했습니다'))fail(b.note||'정산하지 못했습니다.')}
/* 종료된 봇을 내 목록에서 뺀다. 자료(체결·장부·정산 기록)는 지우지 않고 표시만 숨긴다 */
function botHide(S,who,id){const{b}=mine(S,who,id);if(b.st!=='closed')fail('종료·정산한 봇만 목록에서 뺄 수 있습니다.');b.hidden=true;log(S,`봇 목록에서 뺌 B#${id}`)}
/* 관리자: 전체 스위치와 강제 끄기 */
function botSwitch(S,on){S.ex.cfg.botOn=!!on;log(S,`자동매매 전체 스위치 ${on?'켬':'끔'}`)}
function botForceOff(S,id,nowMs){const b=gb(S,id);if(b.st!=='on')fail('켜져 있는 봇이 아닙니다.');b.st='off';b.why='관리자가 껐습니다';b.offAt=Number.isInteger(nowMs)?nowMs:b.lastTick;log(S,`봇 강제 끔 B#${id}`)}
/* 가격이 한 번 들어올 때마다 부른다. 켜진 봇만 움직인다. 같은 가격 시각(tk.at)을 두 번 넣어도 두 번 체결되지 않는다 */
function botTick(S,tk){if(!tk||!Number.isInteger(tk.now))fail('시각이 없습니다.');const out={fills:0,closed:[],stopped:[]},k=bcf(S),fresh=priceOk(tk);
 /* 탭 두 개가 거의 동시에 불러도 한 번만 처리한다(2초 안의 두 번째 호출은 건너뜀) */
 const ra=S.ex.botRunAt;if(Number.isInteger(ra)&&tk.now>=ra&&tk.now-ra<2000)return out;let ran=false;
 for(const b of S.ex.bots||[]){if(b.st!=='on')continue;
  if(!k.on){if(b.pauseAt==null)b.pauseAt=tk.now;continue}
  if(b.pauseAt!=null){const d=Math.max(0,tk.now-b.pauseAt);if(b.type==='dca')b.state.nextAt+=d;else b.state.base=false;b.pauseAt=null;b.lastTick=tk.now}
  const m=get(S,b.who);if(!m||m.off){b.st='off';b.why='회원이 정지되어 멈췄습니다';b.offAt=tk.now;out.stopped.push(b.id);continue}
  if(!fresh){b.st='noprice';b.why='가격 없음: 시세를 60초 넘게 받지 못해 멈췄습니다. 시세가 돌아오면 직접 다시 켜세요';b.offAt=tk.now;out.stopped.push(b.id);continue}
  if(tk.at<=b.lastTick)continue;if(b.type==='grid'&&tk.at-b.lastTick>STALE)b.state.base=false;b.lastTick=tk.at;ran=true;const n0=S.ex.bt.length;
  if(b.type==='dca')dcaStep(S,b,tk,out);else gridStep(S,b,tk,out);out.fills+=S.ex.bt.length-n0}
 if(ran)S.ex.botRunAt=tk.now;
 return out}
function dcaStep(S,b,tk,out){const s=b.state,c=b.cfg,iv=c.intervalMin*60000,trig=c.trig||'time';
 if(s.heldSat>0&&c.tpBp>0&&BI(s.heldSat)*BI(tk.px)*10000n>=BI(s.costU)*BI(10000+c.tpBp)*E8){if(closeOut(S,b,tk,'익절','익절률에 도달해 전량 매도 후 종료했습니다'))out.closed.push(b.id);return}
 const fin=()=>{if(botBal(S,b.id,'tUSDT')<c.perUsdt){b.st='fin';b.why='예산을 다 썼습니다. 보유분은 정산하면 현물 계정으로 돌아옵니다';return true}return false};
 const buy=(usdt,reason)=>{if(!bfill(S,b,'buy',tk,{usdt,reason}))return false;const f=S.ex.bt[S.ex.bt.length-1];s.heldSat+=f.sat;s.costU+=f.usdt;if(trig!=='time')s.lastPx=tk.px;return true};
 if(trig==='time'){/* 예전 방식 그대로 */
  if(tk.now<s.nextAt)return;
  const late=tk.now-s.nextAt,mi=Math.floor(late/iv);if(mi>=1){b.missed+=mi;s.nextAt+=mi*iv}
  if(botBal(S,b.id,'tUSDT')<c.perUsdt){fin();return}
  if(!buy(c.perUsdt,'정기 매수'))return;s.nextAt+=iv;fin();return}
 /* 하락률·둘 중 먼저: 기준가는 직전 매수가. 아직 사지 않았다면 첫 매수(켠 즉시) 또는 켠 뒤 처음 받은 가격 */
 if(s.lastPx==null){if(c.firstNow){if(botBal(S,b.id,'tUSDT')<c.perUsdt){fin();return}if(buy(c.perUsdt,'첫 매수')){s.nextAt=tk.now+iv;fin()}return}s.lastPx=tk.px;b.note=`기준가 ${fmt('tUSDT',tk.px)} 로 시작합니다(켠 뒤 처음 받은 가격). 여기서 ${(c.dropBp/100).toFixed(2)}% 내려가면 매수합니다.`}
 if(trig==='either'&&tk.now>=s.nextAt){const late=tk.now-s.nextAt,mi=Math.floor(late/iv);if(mi>=1){b.missed+=mi;s.nextAt+=mi*iv}
  if(botBal(S,b.id,'tUSDT')<c.perUsdt){fin();return}
  if(buy(c.perUsdt,'정기 매수'))s.nextAt+=iv;fin();return}
 const lim=Math.floor(s.lastPx*(10000-c.dropBp)/10000);
 if(tk.px<=lim){const amt=c.perUsdt*c.dropMult,cash=botBal(S,b.id,'tUSDT');
  if(cash<amt){const msg=`하락 매수를 하지 못했습니다: 필요 ${fmt('tUSDT',amt)}(1회 ${fmt('tUSDT',c.perUsdt)}×${c.dropMult}배), 봇 예산 남은 ${fmt('tUSDT',cash)}. 예산이 모자라 사지 않았습니다.`;if(b.note!==msg){b.note=msg;log(S,`봇 B#${b.id} ${msg}`)}return}
  if(buy(amt,`하락 매수 (${(c.dropBp/100).toFixed(2)}% 하락${c.dropMult>1?` · ${c.dropMult}배`:''})`)){if(trig==='either')s.nextAt=tk.now+iv;fin()}}}
function gridStep(S,b,tk,out){const s=b.state,c=b.cfg,lv=gridLv(c),px=tk.px,n=c.cells;
 if(c.stopPx>0&&px<=c.stopPx){if(closeOut(S,b,tk,'손절','손절가에 도달해 전량 매도 후 종료했습니다'))out.closed.push(b.id);return}
 for(let k=0;k<n;k++){const e=s.cells[k];if(e.held&&px>=lv[k+1]){if(bfill(S,b,'sell',tk,{sat:e.sat,reason:'그리드 매도',cost:e.cost,gridPx:lv[k+1],cell:k})){e.held=false;e.sat=0;e.cost=0}}}
 if(!s.base){s.base=true;for(let k=0;k<n;k++)s.armed[k]=px>lv[k];return}
 for(let k=n-1;k>=0;k--){const e=s.cells[k];if(e.held)continue;if(px>lv[k]){s.armed[k]=true;continue}
  if(s.armed[k]&&px>=c.low&&px<=lv[k]){if(botBal(S,b.id,'tUSDT')<c.perCell)break;if(bfill(S,b,'buy',tk,{usdt:c.perCell,reason:'그리드 매수',gridPx:lv[k],cell:k})){const f=S.ex.bt[S.ex.bt.length-1];e.held=true;e.sat=f.sat;e.cost=f.usdt;s.armed[k]=false}}}}
/* 손익: 총 손익 = 평가액 − 배정 예산. 확정 = 판 체결의 (받은 USDT − 취득원가). 평가손익 = 총 − 확정 */
function botView(S,id,px){const b=gb(S,id),F=(S.ex.bt||[]).filter(f=>f.bot===id),cash=botBal(S,id,'tUSDT'),held=botBal(S,id,'tBTC');
 let ret=0;for(const e of S.ex.led)if(e.acct==='bot'&&e.bot===id&&e.kind==='botx'&&e.asset==='tUSDT'&&e.amt<0)ret-=e.amt;
 const hv=px&&held?Number(BI(held)*BI(px)/E8):0,value=cash+ret+hv,total=value-b.budget;let realized=0,wins=0,sells=0,feeU=0,feeSat=0;
 for(const f of F){if(f.side==='sell'){realized+=f.usdt-f.cost;sells++;if(f.usdt>f.cost)wins++;if(f.feeAsset==='tUSDT')feeU+=f.fee}else feeSat+=f.fee}
 const refPx=px||(F.length?F[F.length-1].px:0),feeAll=feeU+(refPx?Number(BI(feeSat)*BI(refPx)/E8):0);
 return{id,st:b.st,budget:b.budget,cash,held,heldVal:hv,returned:ret,value,total,retBp:Number(BI(total)*10000n/BI(b.budget)),realized,unreal:total-realized,fees:feeAll,sells,wins,fills:F.length,missed:b.missed,hasPx:!!px}}
/* ---- 4단계: 선물(모의) 엔진. 현물 봇 엔진과 완전히 따로 돈다 — 봇의 체결·정산 코드는 한 줄도 쓰지 않는다.
   장부: 회원은 acct:'fut', 상대는 회사 현물 계정(acct:'spot', 변환·봇과 같다). kind는 margin·pnl·fee 세 가지.
   증거금은 열 때 회원 선물 계정에서 빠져 회사로 묶이고(kind:'margin'), 청산할 때 그대로 돌아온다.
   그래서 exBal(who,'fut')은 늘 "쓸 수 있는 돈"이고, 묶인 증거금은 S.ex.pos의 열린 포지션에 있다.
   모든 선물 장부 줄에는 fut:<포지션 번호>를 적어 변환 쪽 묶음(byRef)과 섞이지 않게 한다.
   단위: 금액 µUSDT, 수량 사토시, 가격 µUSDT/BTC. 가격·시각은 부르는 쪽이 tk={now,px,at}로 넘긴다.
   신호 판정은 lux_sig.js(LuxSig)에 맡긴다. 브라우저에서는 전역, node에서는 require로 찾는다. ---- */
const FUTMM=5,FUTDIV=100000,FUTSTALE=30000;   /* 유지증거금 0.5%(=5/1000), 수수료 단위 0.001%, 신호 매매 때 시세 멈춤 한도 30초 */
let SIGC=null;
const SIG=()=>{if(SIGC)return SIGC;
 if(typeof LuxSig!=='undefined'&&LuxSig)return SIGC=LuxSig;
 if(typeof globalThis!=='undefined'&&globalThis.LuxSig)return SIGC=globalThis.LuxSig;
 try{if(typeof require==='function')return SIGC=require('./lux_sig.js')}catch(e){}
 return null};
const needSig=()=>SIG()||fail('신호 모듈(lux_sig.js)을 불러오지 못했습니다.');
const fcf=S=>{const c=S.ex.cfg;return{on:!!c.futOn,max:c.maxLev??20,fee:c.futFeeBp??55}};
const ensFut=S=>{if(!S.ex.pos)S.ex.pos=[]};
const futBal=(S,who)=>exBal(S,who,'fut','tUSDT');
const futPos=(S,who)=>(S.ex.pos||[]).find(p=>p.who===who&&p.st==='open')||null;
const futLock=(S,who)=>{let m=0;for(const p of S.ex.pos||[])if(p.who===who&&p.st==='open')m+=p.margin;return m};
/* 청산가 — 지시서(docs/spec.md 6.7) 그대로: liq = ep × (1 − side × (1/lev − 0.005)) */
const futLiq=(ep,side,lev)=>{const L=BI(lev),T=1000n*L,M=BI(FUTMM)*L;return Number(BI(ep)*(side>0?T-1000n+M:T+1000n-M)/T)};
const futQty=(margin,lev,ep)=>Number(BI(margin)*BI(lev)*E8/BI(ep));
const futFeeOf=(qty,px,bp)=>Number(BI(qty)*BI(px)*BI(bp)/(E8*BI(FUTDIV)));
const futUp=(p,px)=>(!p||!(px>0))?0:Number(BI(p.side)*BI(p.qty)*(BI(px)-BI(p.ep))/E8);
const pct3=(v,l)=>{const x=Number(v==null?0:v);if(!isFinite(x)||x<0||x>100)fail(`${l}: 0~100% 사이로 입력하세요.`);return Math.round(x*1000)};
const futTgt=(ep,sign,t3)=>t3?Number(BI(ep)*BI(100000+sign*t3)/100000n):0;
/* 장부 한 쌍. 회원 선물 계정과 회사 현물 계정이 늘 0으로 맞는다 */
const fled=(S,p,kind,amt)=>{if(!amt)return;
 ledAdd(S,{who:p.who,acct:'fut',asset:'tUSDT',amt,kind,ref:p.id,fut:p.id});
 ledAdd(S,{who:CORP,acct:'spot',asset:'tUSDT',amt:-amt,kind,ref:p.id,fut:p.id})};
function futSwitch(S,on){S.ex.cfg.futOn=!!on;log(S,`선물(모의) 전체 스위치 ${on?'켬':'끔'}`)}
/* 포지션 열기. o={margin,lev,tpPct,slPct,feeBp,auto,semi,stk,tf,trOn,trBk}. 익절·손절은 가격 변동 %(레버리지 제외)
   auto: 자동매매가 스스로 연 것(1). semi: 신호를 보고 회원이 [이 신호로 진입]을 눌러 연 것(1) = 반자동.
   둘 다 0이면 수동이다. semi는 꼬리표 한 칸뿐 — 돈 계산(수량·수수료·청산가·정산)은 셋이 똑같다.
   자동매매는 자기가 연 포지션(auto:1)만 건드린다. 반자동은 수동과 같이 건드리지 않는다(계획서 7장) */
function futOpen(S,who,side,o,tk){
 const m=get(S,who);if(!m)fail('회원을 찾을 수 없습니다.');if(m.off)fail('활동이 정지된 회원은 포지션을 열 수 없습니다.');
 const k=fcf(S);if(!k.on)fail('관리자가 선물(모의)을 꺼 두었습니다.');
 side=Number(side);if(side!==1&&side!==-1)fail('롱(1) 또는 숏(-1)을 고르세요.');
 if(!priceOk(tk))fail('시세가 없습니다. 잠시 뒤 다시 해 보세요.');
 o=o||{};const lev=o.lev;
 if(!Number.isInteger(lev)||lev<1||lev>k.max)fail(`배율은 1~${k.max}배 사이의 정수로 입력하세요.`);
 const margin=whole(o.margin,'증거금(시험 USDT, 100만분의 1 단위)',1,1e15);
 const bp=o.feeBp===undefined||o.feeBp===null?k.fee:whole(o.feeBp,'수수료(0.001% 단위)',0,1000);
 const tp3=pct3(o.tpPct,'익절 %'),sl3=pct3(o.slPct,'손절 %');
 ensFut(S);if(futPos(S,who))fail('이미 포지션이 있습니다. 먼저 청산하세요.');
 const b=futBal(S,who);if(margin>b)fail(`선물 계정 시험 USDT가 부족합니다. 쓸 수 있는 금액은 ${fmt('tUSDT',b)} 시험 USDT입니다.`);
 const ep=tk.px,qty=futQty(margin,lev,ep);if(qty<1)fail('증거금이 너무 작아 수량이 0이 됩니다.');
 const fee=futFeeOf(qty,ep,bp);if(margin+fee>b)fail(`증거금과 수수료를 합쳐 ${fmt('tUSDT',margin+fee)} 시험 USDT가 있어야 합니다. 지금은 ${fmt('tUSDT',b)}입니다.`);
 const id=next(S.ex.pos),pos={id,who,side,ep,qty,margin,lev,
  tp:futTgt(ep,side,tp3),sl:futTgt(ep,-side,sl3),tp3,sl3,liq:futLiq(ep,side,lev),
  feeBp:bp,feeIn:fee,st:'open',at:now(),day:today(),t:Math.floor(tk.now/1000),atMs:tk.now,tickAt:tk.at,ext:null,live:false,
  auto:o.auto?1:0,semi:o.semi?1:0,stk:(o.stk===undefined||o.stk===null)?null:o.stk,tf:o.tf||null,
  trOn:Number(o.trOn)||0,trBk:Number(o.trBk)||0,
  cf:{stk:!!o.cfStk,stkx:o.cfStkx===undefined?true:!!o.cfStkx,xe:!!o.cfXe}};
 S.ex.pos.push(pos);fled(S,pos,'margin',-margin);fled(S,pos,'fee',-fee);
 log(S,`선물 진입 F#${id}: ${code(who)} ${side>0?'롱':'숏'} ${lev}배 증거금 ${fmt('tUSDT',margin)} 진입가 ${ep}`);
 return id}
/* 청산. px는 체결 가격(µUSDT). 손실은 증거금까지만, 수수료는 남은 잔고까지만 받는다(장부가 음수로 가지 않게) */
function futClose(S,who,why,px,tk){
 const m=get(S,who);if(!m)fail('회원을 찾을 수 없습니다.');
 ensFut(S);const p=futPos(S,who);if(!p)fail('열린 포지션이 없습니다.');
 let q=px==null?(tk&&tk.px):px;q=Math.round(Number(q));
 if(!Number.isInteger(q)||q<=0)fail('청산 가격이 올바르지 않습니다.');
 why=String(why==null?'청산':why).trim().slice(0,20)||'청산';
 let pnl=futUp(p,q);if(pnl<-p.margin)pnl=-p.margin;
 fled(S,p,'margin',p.margin);fled(S,p,'pnl',pnl);
 let fee=futFeeOf(p.qty,q,p.feeBp);const av=futBal(S,who);if(fee>av)fee=av;fled(S,p,'fee',-fee);
 Object.assign(p,{st:'closed',why,cpx:q,pnl,feeOut:fee,closed:now(),closedDay:today(),
  closedAt:(tk&&Number.isInteger(tk.now))?tk.now:null,closedTickAt:(tk&&Number.isInteger(tk.at))?tk.at:null});
 log(S,`선물 청산 F#${p.id}: ${code(who)} ${why} 가격 ${q} 손익 ${fmt('tUSDT',pnl)}`);
 return{id:p.id,who,why,px:q,pnl,fee,side:p.side,ep:p.ep,qty:p.qty,margin:p.margin}}
/* 시세마다 하는 판정 — LuxSig.exitAt 차례 그대로(강제청산 → SL → TP → 추적). 추적은 pos.ext를 갱신한다 */
function futTick(S,tk,cfg){const sg=needSig();const out={closed:[],noPrice:false};
 ensFut(S);if(!priceOk(tk)){out.noPrice=true;return out}
 for(const p of (S.ex.pos||[]).slice()){if(p.st!=='open')continue;
  const c=cfg||{trOn:p.trOn||0,trBk:p.trBk||0};p.tickAt=tk.at;
  const r=sg.exitAt(p,tk.px,c);
  if(r)out.closed.push(futClose(S,p.who,r.why,r.px,tk))}
 return out}
/* 확정 봉에서 하는 판정 — 배열 변경 청산·EMA 교차 청산(LuxSig.exitBar).
   자동매매로 연 포지션만 본다: pos.auto·pos.stk·pos.tf 가운데 하나라도 없으면 청산이 나지 않는다(계획서 8.1 나) */
function futBar(S,arr,tf,tk){const sg=needSig();const out={closed:[],noPrice:false};
 ensFut(S);if(!Array.isArray(arr)||arr.length<3)return out;
 if(!priceOk(tk)){out.noPrice=true;return out}
 for(const p of (S.ex.pos||[]).slice()){if(p.st!=='open')continue;
  if(!p.auto)continue;                      /* 손으로 연 포지션은 봉 판정을 하지 않는다 */
  if(!p.tf||p.tf!==tf)continue;             /* 매매 기준 봉이 아니면 판정하지 않는다 */
  const c={stk:!!(p.cf&&p.cf.stk),stkx:!(p.cf&&p.cf.stkx===false),xe:!!(p.cf&&p.cf.xe),auto:!!p.auto};
  const r=sg.exitBar(p,arr,tf,c);
  if(r)out.closed.push(futClose(S,p.who,r.why,r.px==null?tk.px:r.px,tk))}
 return out}
/* 신호 한 판. cfg는 LuxSig 프리셋에 주문값을 얹은 것:
   {…preset, who, margin(µUSDT) 또는 mg(USDT), lev, tp, sl, fee(%) 또는 feeBp, tf, late, ib, ibm, xm, arbm}
   st={bar,side,since,done,sig}는 부르는 쪽이 들고 있는다. 시각은 인자 now(ms)만 쓴다 — Date.now()를 부르지 않는다.
   차례: build → late 문턱(8.1 다) → 배열 필터 → decide(8.1 라) → 반대 포지션(xm) → futOpen. cfg.ib면 preSide+ibArm으로 봉 중간 진입(8.1 가) */
function futSig(S,arr,cfg,tk,st,nowMs){
 const sg=needSig();cfg=cfg||{};
 if(!Number.isInteger(nowMs))fail('시각이 없습니다.');
 const who=cfg.who;if(!get(S,who))fail('회원 번호(cfg.who)가 없습니다.');
 ensFut(S);
 const r={act:'none',side:0,src:null,why:'',i:null,mg:0,blk:null,age:null,el:null,pos:null,closed:null,pre:null,err:null};
 if(!Array.isArray(arr)||arr.length<3){r.why='봉이 모자랍니다.';return r}
 const n=arr.length,span=sg.TFSEC[cfg.tf]||0,late=cfg.late==null?2:cfg.late;
 const margin=Number.isInteger(cfg.margin)?cfg.margin:Math.round((cfg.mg==null?1000:cfg.mg)*1e6);
 const bp=cfg.feeBp!==undefined?cfg.feeBp:(cfg.fee!==undefined?Math.round(cfg.fee*1000):fcf(S).fee);
 const oo=sd=>({margin,lev:cfg.lev,tpPct:cfg.tp,slPct:cfg.sl,feeBp:bp,auto:1,stk:b.stk,tf:cfg.tf,
  trOn:cfg.trOn,trBk:cfg.trBk,cfStk:cfg.stk,cfStkx:cfg.stkx,cfXe:cfg.xe,side:sd});
 const b=sg.build(arr,cfg);
 const open=sd=>{try{r.pos=futOpen(S,who,sd,oo(sd),tk);r.act='enter';r.side=sd;r.why=r.src==='ib'?'봉 진행 중 진입':'확정 봉 신호 진입'}
  catch(e){r.act='skip';r.why=r.err=e.message}};
 const MANU='손으로 연 포지션이 있어 자동매매가 건드리지 않아요 — 한 회원에 포지션은 하나뿐이라 새로 열지도 않아요. 직접 청산하시면 다음 신호부터 자동으로 들어가요';
 const stale=tk&&Number.isInteger(tk.now)&&Number.isInteger(tk.at)&&tk.now-tk.at>FUTSTALE;
 /* ---- 1) 확정 봉 신호: 가장 최근 것 하나 ---- */
 const all=b.sig.concat(b.blk).sort((x,y)=>x.i-y.i),last=all.length?all[all.length-1]:null;
 if(last){
  const i=last.i,age=(n-2)-i,el=Math.round(nowMs/1000-(arr[i].time+span)),lim2=Math.max(300,late*span);
  r.i=i;r.age=age;r.el=el;r.mg=last.mg;r.blk=last.why||null;
  if(age>late||el>lim2){r.act='skip';r.why=`신호가 너무 묵었어요 (${age}봉 전, 확정 뒤 ${el}초 — 한도 ${late}봉·${lim2}초)`}
  else if(st&&st.sig===arr[i].time){r.act='skip';r.why='이미 처리한 신호예요'}
  else{
   if(st)st.sig=arr[i].time;
   const side=last.side,g=sg.gate(side,b,cfg),act=sg.decide(side,r.blk,cfg),p=futPos(S,who);
   r.side=side;r.src='bar';
   /* 차례: 시세 멈춤 → 손으로 연 포지션이면 손대지 않음 → 같은 방향이면 유지 → 반대 포지션(xm → 심판 → 청산) → 배열 필터 → 새 진입.
      자동매매는 **자기가 연 포지션(auto:1)만** 청산·관리한다. 손으로 연 포지션(auto 0)은 반대 신호가 와도 닫지 않는다(2026-12-19).
      배열 필터(gate)는 **새 진입만** 막는다. 들고 있던 반대 포지션은 '신호 반전'으로 닫는다.
      근거(btc-pon 실제 기록): 12-17 01:45 롱 신호가 배열 −1로 막혔는데 들고 있던 숏은 '신호 반전' +57.25로 청산됐다.
      xm(반전 문턱)을 먼저 본다 — 꺾임 폭이 xm보다 작으면 필터와 상관없이 그대로 들고 있는다(semi autoTrade와 같은 차례). */
   if(stale){r.act='skip';r.why='시세가 30초 넘게 멈춰 주문하지 않아요'}
   else if(p&&!p.auto){r.act='skip';r.why=MANU}    /* 손으로 연 포지션(auto 0)은 닫지도, 새로 열지도 않는다 */
   else if(p&&p.side===side){r.act='hold';r.why='이미 보유 — 유지'}
   else if(p){
    const xm=Number(cfg.xm)||0;
    if(xm>0&&r.mg<xm){r.act='hold';r.why=`반대 신호지만 꺾임 폭 ${r.mg.toFixed(1)} < ${xm} — 유지`}
    else if(act==='skip'){r.act='skip';r.why='심판이 막았어요: '+r.blk}
    else{r.closed=futClose(S,who,'신호 반전',tk&&tk.px,tk);
     if(g){r.act='exitOnly';r.why='청산만 하고 새로 들어가지 않아요 — '+g}
     else if(act==='exitOnly'){r.act='exitOnly';r.why='청산만 하고 새로 들어가지 않아요 (심판: '+r.blk+')'}
     else open(side)}}
   else if(g){r.act='skip';r.why=g}
   else if(act==='enter')open(side);
   else{r.act=act==='exitOnly'?'exitOnly':'skip';r.why='심판이 막았어요: '+r.blk}
  }}
 else r.why='진입 신호가 없어요';
 /* ---- 2) 봉 진행 중 진입(ib) — preSide + ibArm. st는 ibArm이 제자리 갱신한다 ---- */
 /* 확정 봉 길과 같다: 배열 필터(gate)는 **새 진입만** 막고, 들고 있던 반대 포지션은 '신호 반전'으로 닫는다.
    그래서 ok에서 gate를 빼고 아래에서 따로 본다(2026-12-19). */
 if(cfg.ib&&st){
  const pre=sg.preSide(b,cfg),dec=pre.side?sg.decide(pre.side,pre.blk,cfg):'skip';
  const g2=pre.side?sg.gate(pre.side,b,cfg):null;
  const ok=!!(pre.side&&pre.ok&&dec==='enter');
  const arm=sg.ibArm(st,nowMs,arr[n-1].time,span,ok?pre.side:0,cfg);
  r.pre={side:pre.side,mg:pre.mg,blk:pre.blk,ok,gate:g2||null,arm:!!arm};
  if(arm&&r.act!=='enter'&&r.act!=='exitOnly'){
   const p=futPos(S,who);
   if(stale){r.act='skip';r.why='시세가 30초 넘게 멈춰 주문하지 않아요'}
   else if(p&&!p.auto){r.act='skip';r.why=MANU}    /* ib 길도 같다 — 손 포지션은 자동매매가 건드리지 않는다 */
   else if(p&&p.side===pre.side){r.act='hold';r.why='이미 보유 — 유지'}
   else if(p){const xm=Number(cfg.xm)||0;
    if(xm>0&&pre.mg<xm){r.act='hold';r.why=`반대 신호지만 꺾임 폭 ${pre.mg.toFixed(1)} < ${xm} — 유지`}
    else{r.closed=futClose(S,who,'신호 반전',tk&&tk.px,tk);r.src='ib';r.mg=pre.mg;
     if(g2){r.act='exitOnly';r.why='청산만 하고 새로 들어가지 않아요 — '+g2}
     else open(pre.side)}}
   else if(g2){r.act='skip';r.why=g2}
   else{r.src='ib';r.mg=pre.mg;open(pre.side)}}}
 return r}
/* 화면에 보여 줄 값 한 묶음 */
function futView(S,who,px){ensFut(S);const p=futPos(S,who),free=futBal(S,who),lock=futLock(S,who),up=p?futUp(p,px):0;
 const fee=(p&&px>0)?futFeeOf(p.qty,px,p.feeBp):0;
 return{who,bal:free,margin:lock,up,equity:free+lock+up,hasPx:!!(px>0),
  pos:p?{id:p.id,side:p.side,ep:p.ep,qty:p.qty,margin:p.margin,lev:p.lev,tp:p.tp,sl:p.sl,liq:p.liq,feeBp:p.feeBp,ext:p.ext,auto:p.auto,semi:p.semi?1:0,stk:p.stk,tf:p.tf,at:p.at}:null,
  liq:p?p.liq:null,closeFee:fee,roeBp:(p&&px>0)?Number(BI(up)*10000n/BI(p.margin)):0}}
function stats(S){const c=S.ex.conv;return{members:S.members.length,conv:c.length,convByPair:c.reduce((o,x)=>{const k=x.from+'→'+x.to;o[k]=(o[k]||0)+1;return o},{}),corp:{LUX:corpBal(S),tUSDT:exBal(S,CORP,'spot','tUSDT'),tBTC:exBal(S,CORP,'spot','tBTC')},luxPx:luxPx(S.ex.cfg),waiting:S.lux.tx.filter(t=>t.kind==='out'&&t.st==='wait').length}}
/* ---- 자료 검사. 맞으면 true ---- */
function check(S){try{
 const I=Number.isInteger,T=x=>typeof x==='string',B=x=>typeof x==='boolean',D=x=>/^\d{4}-\d\d-\d\d$/.test(x),A=x=>{if(!x)throw 0},uniq=a=>A(new Set(a.map(x=>x.id)).size===a.length);
 A(S&&S.v===1&&Array.isArray(S.members)&&S.lux&&Array.isArray(S.lux.tx)&&S.ex&&Array.isArray(S.ex.led)&&Array.isArray(S.ex.conv)&&Array.isArray(S.audit)&&S.pin&&typeof S.pin==='object');
 const ids=new Set();for(const a of S.members){A(I(a.id)&&a.id>0&&!ids.has(a.id)&&T(a.name)&&B(a.off)&&(a.adm===undefined||B(a.adm))&&a.code===code(a.id));ids.add(a.id)}A(S.members.length);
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
 for(const e of X.led){A(I(e.id)&&I(e.amt)&&(e.who===CORP||ids.has(e.who))&&['spot','fut','bot'].includes(e.acct)&&['tUSDT','tBTC'].includes(e.asset)&&['conv','fee','xfer','pnl','margin','seed','botx','bot'].includes(e.kind));tot[e.asset]+=e.amt;if(e.kind==='seed')seedSum[e.asset]+=e.amt;if(e.kind==='xfer')xf[e.asset]+=e.amt;const k=e.who+'|'+e.acct+'|'+e.asset;by[k]=(by[k]||0)+e.amt;
  if((e.kind==='conv'||e.kind==='fee')&&e.fut===undefined){A(I(e.ref));let r=byRef.get(e.ref);if(!r)byRef.set(e.ref,r=[]);r.push(e)}}   /* 선물 수수료(fut 있음)는 변환 묶음과 섞지 않는다 */
 for(const k in by)A(by[k]>=0);A(tot.tUSDT===seedSum.tUSDT&&tot.tBTC===seedSum.tBTC&&xf.tUSDT===0&&xf.tBTC===0);
 uniq(X.conv);const sw=new Map(S.lux.tx.filter(t=>t.kind==='swap').map(t=>[t.id,t])),used=new Set();
 for(const c of X.conv){A(I(c.id)&&ids.has(c.who)&&ASSETS.includes(c.from)&&ASSETS.includes(c.to)&&c.from!==c.to&&I(c.inAmt)&&c.inAmt>0&&I(c.outAmt)&&c.outAmt>0&&I(c.fee)&&c.fee>=0&&I(c.eqLux));
  const R=byRef.get(c.id);A(R&&R.some(e=>e.who===c.who));const net={};for(const e of R){A(e.who===CORP||e.who===c.who);const k=(e.who===CORP?'C':'M')+e.asset;net[k]=(net[k]||0)+e.amt}
  for(const as of['tUSDT','tBTC']){A((net['C'+as]||0)+(net['M'+as]||0)===0);A((net['M'+as]||0)===(c.from===as?-c.inAmt:c.to===as?c.outAmt:0))}
  if(c.from==='LUX'||c.to==='LUX'){const t=sw.get(c.luxTx);A(t&&!used.has(t.id)&&t.amt===(c.from==='LUX'?c.inAmt:c.outAmt)&&(c.from==='LUX'?t.from===c.who&&t.to===CORP:t.to===c.who&&t.from===CORP));used.add(t.id)}else A(c.luxTx===null)}
 for(const t of sw.values())A(used.has(t.id));
 /* 3단계: 봇 자료. 봇 항목이 없는 옛 자료도 그대로 통과한다 */
 {const cf2=cf,rg=(v,lo,hi)=>v===undefined||(I(v)&&v>=lo&&v<=hi);A(X.botRunAt===undefined||I(X.botRunAt));A(rg(cf2.botFeeBp,0,1000)&&rg(cf2.botMax,1,50)&&rg(cf2.botMinMin,1,1440)&&rg(cf2.botMinDropBp,1,5000)&&(cf2.botOn===undefined||B(cf2.botOn)));
 const BO=X.bots===undefined?[]:X.bots,BT=X.bt===undefined?[]:X.bt;A(Array.isArray(BO)&&Array.isArray(BT));uniq(BO);uniq(BT);const bid=new Map(BO.map(b=>[b.id,b]));
 const fills=new Map(),bx={tUSDT:0,tBTC:0};
 for(const e of X.led){if(e.acct==='bot'){A(I(e.bot)&&bid.has(e.bot)&&bid.get(e.bot).who===e.who&&['botx','bot'].includes(e.kind))}
  if(e.kind==='botx'){A(I(e.bot)&&bid.has(e.bot)&&e.ref===e.bot&&e.asset==='tUSDT'&&(e.acct==='spot'||e.acct==='bot')&&bid.get(e.bot).who===e.who);bx[e.asset]+=e.amt}
  if(e.kind==='bot'){A(I(e.bot)&&bid.has(e.bot)&&I(e.ref)&&(e.who===CORP&&e.acct==='spot'||e.who===bid.get(e.bot).who&&e.acct==='bot'));let r=fills.get(e.ref);if(!r)fills.set(e.ref,r=[]);r.push(e)}}
 A(bx.tUSDT===0);const fid=new Set();
 for(const f of BT){A(I(f.id)&&bid.has(f.bot)&&(f.side==='buy'||f.side==='sell')&&I(f.sat)&&f.sat>0&&I(f.px)&&f.px>0&&I(f.usdt)&&f.usdt>0&&I(f.fee)&&f.fee>=0&&['tUSDT','tBTC'].includes(f.feeAsset)&&T(f.reason)&&I(f.tickAt)&&I(f.cost)&&f.cost>=0&&D(f.day));fid.add(f.id);
  const R=fills.get(f.id);A(R&&R.length>=4);const net={},bn={};for(const e of R){net[e.asset]=(net[e.asset]||0)+e.amt;if(e.who!==CORP)bn[e.asset]=(bn[e.asset]||0)+e.amt}
  A(net.tUSDT===0&&net.tBTC===0);A(f.side==='buy'?bn.tUSDT===-f.usdt&&bn.tBTC===f.sat:bn.tBTC===-f.sat&&bn.tUSDT===f.usdt)}
 for(const k of fills.keys())A(fid.has(k));
 for(const b of BO){A(I(b.id)&&ids.has(b.who)&&['dca','grid'].includes(b.type)&&BOTST.includes(b.st)&&T(b.name)&&T(b.why)&&I(b.budget)&&b.budget>0&&I(b.lastTick)&&I(b.missed)&&b.missed>=0&&b.cfg&&b.state&&T(b.note)&&(b.hidden===undefined||(B(b.hidden)&&b.st==='closed'))&&(b.closedAt===undefined||(I(b.closedAt)&&b.st==='closed')));
  const cash=botBal(S,b.id,'tUSDT'),held=botBal(S,b.id,'tBTC');A(cash>=0&&held>=0);let moved=0,bsum=0,ssum=0,bsat=0,ssat=0;
  for(const e of X.led)if(e.acct==='bot'&&e.bot===b.id&&e.kind==='botx')moved+=e.amt;
  for(const f of BT)if(f.bot===b.id){if(f.side==='buy'){bsum+=f.usdt;bsat+=f.sat}else{ssum+=f.usdt;ssat+=f.sat}}
  A(cash===moved+ssum-bsum&&held===bsat-ssat);
  if(b.type==='dca'){const c=b.cfg,t=b.state;A(I(c.intervalMin)&&c.intervalMin>=1&&I(c.perUsdt)&&c.perUsdt>0&&I(c.tpBp)&&c.tpBp>=0&&I(t.heldSat)&&t.heldSat>=0&&I(t.costU)&&t.costU>=0&&t.heldSat===held&&(t.nextAt===null||I(t.nextAt))&&(c.trig===undefined||(['time','drop','either'].includes(c.trig)&&I(c.dropBp)&&c.dropBp>=0&&I(c.dropMult)&&c.dropMult>=1&&c.dropMult<=3))&&(t.lastPx===undefined||t.lastPx===null||I(t.lastPx)))}
  else{const c=b.cfg,t=b.state;A(I(c.low)&&I(c.high)&&c.high>c.low&&(c.mode===undefined||c.mode==='amt'||c.mode==='pct')&&I(c.cells)&&c.cells>=2&&c.cells<=50&&Array.isArray(t.cells)&&t.cells.length===c.cells&&Array.isArray(t.armed)&&t.armed.length===c.cells);let hs=0;for(const e of t.cells){A(B(e.held)&&I(e.sat)&&I(e.cost)&&(e.held?e.sat>0:e.sat===0&&e.cost===0));hs+=e.sat}A(hs===held)}
  if(b.st==='closed')A(cash===0&&held===0)}}
 /* 4단계: 선물(모의). 포지션 항목이 없는 옛 자료도 그대로 통과한다 */
 {const rg=(v,lo,hi)=>v===undefined||(I(v)&&v>=lo&&v<=hi);
 A(rg(cf.maxLev,1,100)&&rg(cf.futFeeBp,0,1000)&&(cf.futOn===undefined||B(cf.futOn)));
 const PS=X.pos===undefined?[]:X.pos;A(Array.isArray(PS));uniq(PS);
 const pid=new Map(PS.map(p=>[p.id,p])),op=new Set();
 for(const p of PS){A(I(p.id)&&ids.has(p.who)&&(p.side===1||p.side===-1)&&I(p.ep)&&p.ep>0&&I(p.qty)&&p.qty>0&&I(p.margin)&&p.margin>0
   &&I(p.lev)&&p.lev>=1&&p.lev<=1000&&I(p.liq)&&p.liq>0&&I(p.tp)&&p.tp>=0&&I(p.sl)&&p.sl>=0&&I(p.feeBp)&&p.feeBp>=0&&p.feeBp<=1000
   &&I(p.feeIn)&&p.feeIn>=0&&['open','closed'].includes(p.st)&&T(p.at)&&D(p.day)&&(p.ext==null||p.ext>0)&&(p.tf==null||T(p.tf))
   &&(p.semi===undefined||p.semi===0||p.semi===1));   /* semi 칸이 없는 옛 자료는 그대로 통과(없으면 0으로 읽는다) */
  A(p.liq===futLiq(p.ep,p.side,p.lev));                                   /* 청산가는 지시서 6.7 공식과 늘 같아야 한다 */
  if(p.st==='open'){A(!op.has(p.who));op.add(p.who)}
  else A(I(p.cpx)&&p.cpx>0&&T(p.why)&&I(p.pnl)&&p.pnl>=-p.margin&&I(p.feeOut)&&p.feeOut>=0)}
 const grp=new Map();
 for(const e of X.led)if(e.fut!==undefined){A(I(e.fut)&&e.ref===e.fut&&pid.has(e.fut)&&e.asset==='tUSDT'&&['margin','pnl','fee'].includes(e.kind));
  const p=pid.get(e.fut);A((e.who===p.who&&e.acct==='fut')||(e.who===CORP&&e.acct==='spot'));
  let g=grp.get(e.fut);if(!g)grp.set(e.fut,g=[]);g.push(e)}
 for(const e of X.led)if(e.acct==='fut')A(['xfer','margin','pnl','fee'].includes(e.kind)&&(e.kind==='xfer'||e.fut!==undefined));
 for(const[k,G]of grp){const p=pid.get(k);let net=0,mg=0,pl=0;
  for(const e of G){net+=e.amt;if(e.who===p.who){if(e.kind==='margin')mg+=e.amt;if(e.kind==='pnl')pl+=e.amt}}
  A(net===0);A(mg===(p.st==='open'?-p.margin:0));A(p.st==='open'?pl===0:pl===p.pnl)}
 for(const p of PS)A(grp.has(p.id));}
 for(const a of S.audit)A(T(a.at)&&T(a.what));
 for(const k in S.pin)A(ids.has(+k)&&/^[0-9a-f]{64}$/.test(S.pin[k]));
 return true}catch{return false}}
return{SUPPLY,CORP,MAXLUX,corpAddr,hex,isAddr,addr,code,today,now,sum,whole,log,get,owner,bal,corpBal,txOf,credit,send,corpSend,decide,addMember,setOff,seed,check,hashPin,setPin,login,isAdm,admFix,setAdm,admIds,isPin0,ASSETS,DEC,luxPx,exBal,parse,fmt,quote,convert,xfer,fund,setCfg,stats,botCreate,botOn,botOff,botClose,botTick,botSwitch,botForceOff,botHide,botBal,botView,gridLv,BOTST,
 futOpen,futClose,futTick,futBar,futSig,futView,futPos,futBal,futLock,futLiq,futQty,futFeeOf,futUp,futSwitch,FUTMM,FUTDIV,FUTSTALE}})();
if(typeof module!=='undefined')module.exports=Lux;
