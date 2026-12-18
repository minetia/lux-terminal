/* gofoint → lux-terminal 받기 시험: node test/bridge.test.js */
global.Lux=require('../lux_engine.js');const B=require('../lux_bridge.js');
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const S=Lux.seed(),a1=Lux.addr(1),a2=Lux.addr(2),a3=Lux.addr(3);
const G={v:13,agents:[{id:5,name:'테스트 요원 05'}],lux:{tx:[
 {id:1,day:'2026-12-18',at:'2026-12-18 10:00',kind:'out',from:5,to:null,addr:a1,amt:700,st:'done',memo:'',done:'2026-12-18 10:05'},
 {id:2,day:'2026-12-18',at:'2026-12-18 10:01',kind:'out',from:5,to:null,addr:a2,amt:300,st:'wait',memo:''},
 {id:3,day:'2026-12-18',at:'2026-12-18 10:02',kind:'out',from:5,to:null,addr:a2,amt:200,st:'no',memo:'',done:'2026-12-18 10:06'},
 {id:4,day:'2026-12-18',at:'2026-12-18 10:03',kind:'out',from:0,to:null,addr:a3.toUpperCase().replace('0X','0x'),amt:1000,st:'done',memo:''},
 {id:5,day:'2026-12-18',at:'2026-12-18 10:04',kind:'out',from:0,to:null,addr:Lux.corpAddr,amt:50,st:'done',memo:''},
 {id:6,day:'2026-12-18',at:'2026-12-18 10:04',kind:'out',from:5,to:null,addr:'0x'+'ab'.repeat(20),amt:90,st:'done',memo:'',done:'x'},
 {id:7,day:'2026-12-18',at:'2026-12-18 10:04',kind:'move',from:5,to:6,addr:a1,amt:10,st:'done',memo:''}]}};
const raw=JSON.stringify(G),g=B.readGofoint(raw);
T(B.readGofoint('깨진 자료')===null&&B.readGofoint('')===null&&B.readGofoint('{"x":1}')===null,'깨진 gofoint 자료는 null');
let L=B.list(S,g);
T(L.length===3,'목록 3건(승인된 회원 출금, 회사 출금, 회사 지갑 주소): '+L.length);
T(L.filter(x=>x.st==='ready').length===2&&L.find(x=>x.st==='corp')?.amt===50,'넣을 수 있음 2건, 회사 지갑 주소 1건');
T(L.find(x=>x.to===1)?.from==='gofoint T005 테스트 요원 05'&&L.find(x=>x.to===3)?.from==='gofoint 회사 지갑','보낸 쪽 이름');
const b1=Lux.bal(S,1),b3=Lux.bal(S,3),cb=Lux.corpBal(S);
const c=structuredClone(S),r=B.receive(c,g);
T(r.count===2&&r.amt===1700,'2건 1,700 LUX 넣음');
T(Lux.bal(c,1)===b1+700&&Lux.bal(c,3)===b3+1000,'L001 +700, L003 +1,000');
T(Lux.bal(c,2)===Lux.bal(S,2),'승인 대기·거절 건은 안 넣음 (L002 그대로)');
T(Lux.corpBal(c)===cb-1700,'회사 지갑은 넣은 만큼 줄어 총량 1e9 유지');
T(Lux.check(c)===true,'자료 검사 통과');
T(c.lux.tx.filter(t=>t.ref).every(t=>t.kind==='in'&&t.from===null&&t.memo==='gofoint에서 받음'),'외부 입금(from:null)으로 기록');
T(JSON.stringify(g)===raw,'gofoint 자료는 한 글자도 안 바뀜');
const snap=JSON.stringify(c);let err='';try{B.receive(c,g)}catch(e){err=e.message}
T(err==='새로 넣을 LUX가 없습니다.'&&JSON.stringify(c)===snap,'두 번 넣지 않음, 실패하면 그대로');
T(B.list(c,g).filter(x=>x.st==='done').length===2,'목록에 넣음 2건');
// 다시 열기(저장 → 불러오기) 뒤에도 한 번만
const c2=JSON.parse(JSON.stringify(c));T(B.list(c2,g).every(x=>x.st!=='ready'),'저장 후 다시 열어도 다시 넣지 않음');
// gofoint에서 새 건이 오면 그것만
const g2=JSON.parse(raw);g2.lux.tx[1].st='done';g2.lux.tx[1].done='2026-12-18 11:00';const r2=B.receive(c2,g2);
T(r2.count===1&&r2.amt===300&&Lux.bal(c2,2)===Lux.bal(S,2)+300&&Lux.check(c2),'나중에 승인된 건만 새로 넣음');
// gofoint를 초기화해 같은 번호가 다시 나와도, 시각이 다르면 새 건
const g3=JSON.parse(raw);g3.lux.tx[0].at='2026-12-19 09:00';g3.lux.tx[0].done='2026-12-19 09:01';T(B.list(c2,g3).find(x=>x.to===1&&x.amt===700&&x.st==='ready'),'gofoint 초기화 후 같은 번호라도 다른 건으로 봄');
// 회사 지갑 부족: 넣지 않고 그대로
const g4={agents:[],lux:{tx:[{id:9,at:'a',kind:'out',from:0,addr:a1,amt:Lux.MAXLUX,st:'done'}]}};const s4=Lux.seed(),j4=JSON.stringify(s4);err='';try{B.receive(s4,g4)}catch(e){err=e.message}
T(err.includes('부족')&&JSON.stringify(s4)===j4,'회사 지갑 부족이면 거부, 아무것도 안 바뀜');
// 무작위: 여러 gofoint 상태에서 받아도 늘 검사 통과, 총량 유지
let ok=true;for(let k=0;k<300;k++){const s=Lux.seed(),tx=[];for(let i=1;i<=20;i++)tx.push({id:i,at:'2026-12-18 1'+(i%10)+':00',kind:Math.random()<.9?'out':'move',from:Math.random()<.3?0:5,addr:[a1,a2,a3,Lux.corpAddr,'0x'+'cd'.repeat(20)][k*i%5],amt:1+((k*31+i*17)%5000),st:['done','wait','no'][(k+i)%3],done:'d'+i});
 const gg={agents:[],lux:{tx}};try{B.receive(s,gg)}catch{}if(!Lux.check(s))ok=false;try{B.receive(s,gg)}catch(e){if(e.message!=='새로 넣을 LUX가 없습니다.')ok=false}}
T(ok,'무작위 300번: 검사 통과, 두 번째는 늘 "새로 넣을 LUX가 없습니다"');
console.log(bad?`실패 ${bad}건 / ${n}`:`bridge ok (${n}개 모두 통과)`);process.exit(bad?1:0)
