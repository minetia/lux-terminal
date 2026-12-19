/* node test/engine.test.js — 1단계: 지갑 엔진 무작위 시험 (외부 라이브러리 없음) */
const Lux=require('../lux_engine.js');
let seedv=12345;const rnd=()=>{seedv=(Math.imul(seedv,1664525)+1013904223)>>>0;return seedv/4294967296},ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=a=>a[ri(0,a.length-1)];
const S=Lux.seed();let ok=0,rej=0,bad=0;
const assert=(c,m)=>{if(!c){bad++;console.log('실패:',m)}};
assert(Lux.check(S),'처음 자료 검사');
assert(Lux.corpBal(S)+Lux.sum(S.members.map(m=>Lux.bal(S,m.id)))===1e9,'처음 총량');
assert(S.members.length===5&&S.members.every(m=>Lux.bal(S,m.id)===10000),'시험 회원 5명 각 10,000 LUX');
assert(Lux.corpAddr!==Lux.hex('LUX-COMPANY')&&Lux.addr(1)!==Lux.hex('LUX-1'),'gofoint 주소와 겹치지 않음');
const ext=()=>Lux.hex('EXT-'+ri(1,40));
for(let i=0;i<2000;i++){
 const before=JSON.stringify(S),r=rnd();let fn;
 const ids=S.members.map(m=>m.id),mem=()=>pick(ids),big=()=>pick([1,ri(1,500),ri(1,20000),ri(1,3e5),Lux.corpBal(S),Lux.corpBal(S)+1,0,-5,1.5,1e9+1]),fit=f=>{const b=Lux.bal(S,f);return rnd()<.8&&b>0?ri(1,b):big()};
 const target=()=>pick([()=>Lux.addr(mem()),()=>Lux.addr(mem()),()=>Lux.corpAddr,ext,ext,ext,()=>'0x12'])();
 if(r<.3){const f=mem(),t=target(),a=fit(f);fn=s=>Lux.send(s,f,t,a,'t')}
 else if(r<.5){const t=target(),a=big();fn=s=>Lux.corpSend(s,t,a,'c')}
 else if(r<.8){const w=S.lux.tx.filter(t=>t.kind==='out'&&t.st==='wait'),id=w.length&&rnd()<.95?pick(w).id:ri(1,99999),y=rnd()<.5;fn=s=>Lux.decide(s,id,y)}
 else if(r<.9){const id=mem(),o=rnd()<.5;fn=s=>Lux.setOff(s,id,o)}
 else if(r<.98){const a=big(),t=mem();fn=s=>Lux.credit(s,t,a)}
 else{fn=s=>Lux.addMember(s,rnd()<.2?'':'시험 회원 '+i)}
 try{fn(S);ok++}catch(e){rej++;assert(JSON.stringify(S)===before,`실패한 연산이 자료를 바꿈 (${i}번째)`)}
 assert(Lux.check(S),`${i}번째 연산 뒤 check`);
 const m=Lux.sum(S.members.map(x=>Lux.bal(S,x.id))),x=Lux.sum(S.lux.tx.filter(t=>t.kind==='out'&&t.st!=='no').map(t=>t.amt));
 assert(m+Lux.corpBal(S)+x===1e9,`${i}번째 LUX 총량 ${m+Lux.corpBal(S)+x}`);
 assert(S.members.every(a=>Lux.bal(S,a.id)>=0)&&Lux.corpBal(S)>=0,`${i}번째 음수 잔액`);
 if(bad>5)break}
const k=['in','move','out'].map(x=>S.lux.tx.filter(t=>t.kind===x).length),st=['done','wait','no'].map(x=>S.lux.tx.filter(t=>t.st===x).length);
console.log(`연산 2000번: 성공 ${ok}, 거부 ${rej} | 기록 in/move/out ${k} | 완료/대기/거절 ${st} | 회원 ${S.members.length}명`);
/* 경계: 정지 회원, 잔액 초과, 내 주소 */
const T=Lux.seed();Lux.setOff(T,1,true);let e=0;try{Lux.send(T,1,Lux.addr(2),1)}catch{e++}try{Lux.send(T,2,Lux.addr(2),1)}catch{e++}try{Lux.send(T,2,Lux.addr(3),10001)}catch{e++}assert(e===3,'경계 거부 3건');
/* 깨진 자료는 check가 거른다 */
const X=Lux.seed();X.lux.tx.push({id:99,day:Lux.today(),at:'x',kind:'move',from:1,to:2,addr:Lux.addr(2),amt:10001,st:'done',memo:''});assert(!Lux.check(X),'잔액이 음수가 되는 자료를 거름');
const X2=Lux.seed();X2.lux.tx[0].st='wait';assert(!Lux.check(X2),'in 기록이 대기 상태인 자료를 거름');
const Y=Lux.seed();Y.lux.tx[0].kind='trade';assert(!Lux.check(Y),'모르는 종류를 거름');
/* ---- 관리자 구분 (members의 adm 칸) ---- */
{const A=Lux.seed();
 assert(Lux.isAdm(A,1)===true,'처음 자료: L001만 관리자');
 assert([2,3,4,5].every(i=>Lux.isAdm(A,i)===false),'처음 자료: 나머지는 관리자 아님');
 assert([null,undefined,0,'',NaN,-1,'1x'].every(v=>Lux.isAdm(A,v)===false),'로그인 안 한 상태(id 없음)는 false');
 assert(Lux.isAdm(A,999)===false,'없는 회원은 false');
 const nid=Lux.addMember(A,'새 회원');
 assert(Lux.isAdm(A,nid)===false&&Lux.get(A,nid).adm===false,'addMember로 만든 회원은 관리자 아님');
 /* 옛 자료: adm 칸이 아예 없는 자료 */
 const O=JSON.parse(JSON.stringify(Lux.seed()));for(const m of O.members)delete m.adm;
 assert(Lux.check(O),'adm 칸 없는 옛 자료도 check 통과');
 assert(Lux.isAdm(O,1)===true&&[2,3,4,5].every(i=>Lux.isAdm(O,i)===false),'옛 자료는 L001만 관리자로 읽힘');
 Lux.admFix(O);
 assert(O.members.every(m=>typeof m.adm==='boolean')&&O.members.filter(m=>m.adm).length===1&&Lux.get(O,1).adm===true,'메꾸기: adm 칸이 생기고 L001만 true');
 assert(Lux.check(O)&&Lux.isAdm(O,1)===true,'메꾼 자료도 check 통과');
 /* 올리기·내리기 */
 const B=Lux.seed();
 assert(Lux.setAdm(B,2,true)===true&&Lux.isAdm(B,2)===true,'관리자 올리기');
 assert(Lux.setAdm(B,2,true)===false,'이미 관리자면 바뀐 것 없음(false)');
 assert(Lux.setAdm(B,2,false)===true&&Lux.isAdm(B,2)===false,'관리자 둘일 때 한 명 내려짐');
 assert(Lux.setAdm(B,2,false)===false,'이미 일반이면 바뀐 것 없음(false)');
 let er=0,msg='';try{Lux.setAdm(B,1,false)}catch(e){er++;msg=e.message}
 assert(er===1&&/마지막 관리자/.test(msg),'관리자가 한 명뿐이면 내리기 거절 ('+msg+')');
 assert(Lux.isAdm(B,1)===true,'거절 뒤에도 L001은 그대로 관리자');
 let er2=0;for(const v of [999,null,0,'x',1.5])try{Lux.setAdm(B,v,true);er2--}catch{er2++}
 assert(er2===5,'없는 회원·잘못된 id 올리기 거절');
 let er3=0;for(const v of [999,null])try{Lux.setAdm(B,v,false);er3--}catch{er3++}
 assert(er3===2,'없는 회원 내리기 거절');
 Lux.setOff(B,3,true);let er4=0;try{Lux.setAdm(B,3,true)}catch{er4++}
 assert(er4===1&&Lux.isAdm(B,3)===false,'정지된 회원은 관리자로 못 올림');
 assert(Lux.setAdm(B,4,true)===true&&Lux.setAdm(B,1,false)===true&&Lux.isAdm(B,1)===false&&Lux.isAdm(B,4)===true,'관리자가 둘이면 L001도 내려짐');
 assert(Lux.check(B),'관리자 바꾼 뒤 check');
 /* 정지된 관리자를 내리는 것은 된다 */
 const C=Lux.seed();Lux.setAdm(C,2,true);Lux.setOff(C,2,true);
 assert(Lux.setAdm(C,2,false)===true&&Lux.isAdm(C,2)===false,'정지된 관리자는 내릴 수 있음');
}
/* 기본 비밀번호(0000)인지 알려 주는 함수 — 화면에서 쓴다 */
const P=Lux.seed();
(async()=>{
 assert(await Lux.isPin0(P,1)===true,'비밀번호를 정하지 않았으면 0000으로 봄');
 Lux.setPin(P,1,await Lux.hashPin(1,'1234'));assert(await Lux.isPin0(P,1)===false,'비밀번호를 바꾼 뒤에는 false');
 Lux.setPin(P,1,await Lux.hashPin(1,'0000'));assert(await Lux.isPin0(P,1)===true,'0000으로 정해 둔 것도 알아냄');
 assert(await Lux.isPin0(P,999)===false,'없는 회원은 false');
 console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0)})();
