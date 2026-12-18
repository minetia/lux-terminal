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
 uniq(S.ex.led);const tot={tUSDT:0,tBTC:0},seedSum={tUSDT:0,tBTC:0},by={};
 for(const e of S.ex.led){A(I(e.id)&&I(e.amt)&&(e.who===CORP||ids.has(e.who))&&['spot','fut'].includes(e.acct)&&['tUSDT','tBTC'].includes(e.asset)&&['conv','fee','xfer','pnl','margin','seed'].includes(e.kind));tot[e.asset]+=e.amt;if(e.kind==='seed')seedSum[e.asset]+=e.amt;const k=e.who+'|'+e.acct+'|'+e.asset;by[k]=(by[k]||0)+e.amt}
 for(const k in by)A(by[k]>=0);A(tot.tUSDT===seedSum.tUSDT&&tot.tBTC===seedSum.tBTC);
 uniq(S.ex.conv);const sw=new Map(S.lux.tx.filter(t=>t.kind==='swap').map(t=>[t.id,t]));
 for(const c of S.ex.conv){A(I(c.id)&&ids.has(c.who)&&S.ex.led.some(e=>e.ref===c.id&&e.who===c.who));
  if(c.from==='LUX'||c.to==='LUX'){const t=sw.get(c.luxTx);A(t&&t.amt===(c.from==='LUX'?c.inAmt:c.outAmt)&&(t.from===c.who||t.to===c.who))}else A(c.luxTx===null)}
 for(const t of sw.values())A(S.ex.conv.some(c=>c.luxTx===t.id));
 for(const a of S.audit)A(T(a.at)&&T(a.what));
 for(const k in S.pin)A(ids.has(+k)&&/^[0-9a-f]{64}$/.test(S.pin[k]));
 return true}catch{return false}}
return{SUPPLY,CORP,MAXLUX,corpAddr,hex,isAddr,addr,code,today,now,sum,whole,log,get,owner,bal,corpBal,txOf,credit,send,corpSend,decide,addMember,setOff,seed,check,hashPin,setPin,login}})();
if(typeof module!=='undefined')module.exports=Lux;
