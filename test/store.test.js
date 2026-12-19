/* node test/store.test.js — 저장 이름이 모두 lux_ 로 시작하는지, 낡은 창이 덮어쓰지 않는지 (브라우저 저장소를 흉내) */
const mk=()=>{const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m}};
global.localStorage=mk();global.sessionStorage=mk();localStorage.setItem('coingo-plan-v1','다른 사이트 자료');
global.Lux=require('../lux_engine.js');const Store=require('../lux_store.js');
let bad=0;const T=(c,m)=>{if(!c){bad++;console.log('실패:',m)}};
(async()=>{const msgs=[];const A=Store.app(()=>{},m=>msgs.push(m)),B=Store.app(()=>{},m=>msgs.push(m));
 await A.boot();await B.boot();
 T(await A.run(s=>Lux.corpSend(s,Lux.addr(1),5,'a')),'A 저장');
 T(!(await B.run(s=>Lux.corpSend(s,Lux.addr(2),5,'b'))),'B는 낡았으므로 덮어쓰지 않고 불러옴');
 T(msgs.some(m=>m.includes('다른 창에서 바뀐 더 새로운 내용')),'알림 문구');
 T(await B.run(s=>Lux.corpSend(s,Lux.addr(2),5,'b')),'B 다시 하면 저장');
 T(Lux.bal(B.S,1)===10005&&Lux.bal(B.S,2)===10005,'두 창의 내용이 모두 남음');
 T(!(await A.run(s=>Lux.send(s,1,Lux.addr(2),99999))),'잔액 초과는 반영 안 됨');
 Store.login.set(3);T(Store.login.get().id===3,'로그인 상태');Store.login.clear();T(Store.login.get()===null,'로그아웃');
 /* 저장 중에 들어온 두 번째 요청은 사라지지 않고 이어서 처리된다 */
 {const C=Store.app(()=>{},m=>msgs.push(m));await C.boot();const b0=Lux.bal(C.S,3);const p1=C.run(s=>Lux.corpSend(s,Lux.addr(3),7,'x')),p2=C.run(s=>Lux.corpSend(s,Lux.addr(3),11,'y')),p3=C.run(s=>Lux.corpSend(s,Lux.addr(3),13,'z'));
  const r=await Promise.all([p1,p2,p3]);T(r.every(x=>x===true)&&Lux.bal(C.S,3)===b0+31,'동시에 들어온 요청 3개가 모두 반영됨(말없이 사라지지 않음)');
  T(!(await C.run(s=>Lux.send(s,1,Lux.addr(2),99999999))),'기다린 뒤에도 잘못된 요청은 거부')}
 /* 옛 저장 자료(members에 adm 칸이 없음)를 불러와도 깨지지 않고 L001만 관리자로 읽힌다 */
 {const old=JSON.parse(JSON.stringify(Lux.seed()));for(const m of old.members)delete m.adm;old.saved=Date.now()+5000;
  localStorage.setItem(Store.KEY,JSON.stringify(old));
  const D=Store.app(()=>{},m=>msgs.push(m));await D.boot();
  T(D.S&&D.S.members.length===5&&Lux.bal(D.S,1)===10000,'옛 자료를 그대로 불러옴');
  T(D.S.members.every(m=>typeof m.adm==='boolean'),'불러오면서 adm 칸을 메꿈');
  T(Lux.isAdm(D.S,1)&&!Lux.isAdm(D.S,2),'옛 자료는 L001만 관리자');
  T(!msgs.some(m=>m.includes('읽지 못해')),'옛 자료에 읽지 못했다는 알림 없음');
  T(await D.run(s=>Lux.setAdm(s,2,true))&&Lux.isAdm(D.S,2),'불러온 옛 자료에서 관리자 올리기가 저장됨')}
 const keys=[...localStorage.m.keys()];console.log('localStorage 키:',keys.join(', '));
 T(keys.filter(k=>!k.startsWith('lux_')&&k!=='coingo-plan-v1').length===0,'새로 생긴 키는 모두 lux_');
 T(localStorage.getItem('coingo-plan-v1')==='다른 사이트 자료','다른 사이트 자료는 그대로');
 await Store.wipe();T(localStorage.getItem('coingo-plan-v1')==='다른 사이트 자료'&&[...localStorage.m.keys()].length===1,'초기화는 lux_ 키만 지움');
 console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0)})();
