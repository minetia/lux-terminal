/* gofoint → lux-terminal LUX 받기 (한 방향, 시험용).
   gofoint 관리자 저장 자료(localStorage 'coingo-plan-v1')를 "읽기만" 한다. 쓰거나 지우지 않는다.
   gofoint에서 끝난 외부 출금(회원 출금은 승인된 것, 회사 지갑 출금은 바로 끝난 것) 중
   받는 주소가 이 터미널 회원 주소인 건을, 이 터미널에 외부 입금(kind:'in', from:null)으로 넣는다.
   같은 건은 고유번호(ref)로 한 번만 넣는다. 같은 브라우저·같은 사이트 주소에서 열어야 읽힌다. */
const LuxBridge=(()=>{
const GF_KEY='coingo-plan-v1',MEMO='gofoint에서 받음';
/* gofoint 자료 읽기. 문제가 있으면 null (gofoint 자료는 건드리지 않는다) */
function readGofoint(raw){try{if(raw===undefined)raw=localStorage.getItem(GF_KEY);if(!raw)return null;const j=JSON.parse(raw);return j&&j.lux&&Array.isArray(j.lux.tx)?j:null}catch{return null}}
/* 고유번호: gofoint 기록 번호·시각·승인 시각·주소·수량. gofoint를 초기화해도 다른 건과 겹치지 않게 여러 값을 묶는다 */
const refOf=t=>`gf|${t.id}|${t.at}|${t.done||''}|${String(t.addr).toLowerCase()}|${t.amt}`;
const gfWho=(G,x)=>{if(x===0)return'gofoint 회사 지갑';const a=(G.agents||[]).find(y=>y.id===x);return a?`gofoint T${String(x).padStart(3,'0')} ${a.name}`:'gofoint'};
/* gofoint에서 이 터미널로 온 건 목록. st: ready(넣을 수 있음) | done(이미 넣음) | corp(회사 지갑 주소, 넣지 않음) */
function list(S,G){if(!G)return[];const have=new Set(S.lux.tx.map(t=>t.ref).filter(Boolean)),out=[];
 for(const t of G.lux.tx){if(!t||t.kind!=='out'||t.st!=='done'||!Lux.isAddr(t.addr)||!Number.isInteger(t.amt)||t.amt<1||t.amt>Lux.MAXLUX)continue;
  const o=Lux.owner(S,t.addr);if(o===null)continue;const ref=refOf(t);
  out.push({ref,at:t.done||t.at,from:gfWho(G,t.from),to:o,amt:t.amt,st:have.has(ref)?'done':o===Lux.CORP?'corp':'ready'})}
 return out.sort((a,b)=>a.at<b.at?1:a.at>b.at?-1:0)}
/* 넣을 수 있는 건을 모두 넣는다. 실패하면 fail로 끝나고(화면은 run으로 부르므로) 아무것도 바뀌지 않는다 */
function receive(S,G){const r=list(S,G).filter(x=>x.st==='ready');if(!r.length)throw new Error('새로 넣을 LUX가 없습니다.');
 let n=0;for(const x of r){if(x.amt>Lux.corpBal(S))throw new Error('회사 지갑 LUX가 부족해 넣지 못했습니다.');
  const id=S.lux.tx.reduce((m,t)=>Math.max(m,t.id),0)+1,m=Lux.get(S,x.to);
  S.lux.tx.push({id,day:Lux.today(),at:Lux.now(),kind:'in',from:null,to:x.to,addr:Lux.addr(x.to),amt:x.amt,st:'done',memo:MEMO,ref:x.ref});
  Lux.log(S,`gofoint에서 받음: ${Lux.code(x.to)} ${m.name}에게 ${x.amt.toLocaleString()} LUX`);n+=x.amt}
 return{count:r.length,amt:n}}
return{GF_KEY,readGofoint,refOf,list,receive}})();
if(typeof module!=='undefined')module.exports=LuxBridge;
