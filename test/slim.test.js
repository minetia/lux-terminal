// node test/slim.test.js — 서버에서 나눠 받기 1단계(lux_32) 화면 통신층 시험. 가짜 fetch 만 쓴다(서버에 닿지 않음).
//  1) LuxSrv.sHead·sRows: 부르는 주소·인자·구글 토큰, 404 깃발(다시 부르지 않음), 모양 검사
//  2) LuxStore.app 서버 모드(srvApp): 기본은 지금과 똑같이 lux_s_get(+lux_hist_get) — head 는 {slim:true} 옵션일 때만
//     head 404 → 그 페이지는 지금 길, ?srvfull=1 → 지금 길, rows 이어 받기·새 줄만·seq 바뀜·rows 404 → 지금 길
const mk=()=>{const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m}};
global.localStorage=mk();global.sessionStorage=mk();
global.LuxAuth={session:()=>({user:'t'}),headers:async()=>({apikey:'PUBKEY',authorization:'Bearer JWT-TEST'})};
const S=require('../lux_srv.js');global.LuxSrv=S;
global.Lux=require('../lux_engine.js');
const Store=require('../lux_store.js');
let bad=0,n=0;const ok=(c,m)=>{n++;if(!c){bad++;console.log('실패: '+m)}};
const J=JSON.stringify;
/* 서버 흉내: 함수 이름 → (body)=>[status, json]. calls 에 부른 차례를 남긴다 */
function fakeServer(h){const f=async(u,o)=>{const fn=String(u).split('/rpc/')[1];const body=JSON.parse(o.body);f.calls.push({fn,body,auth:o.headers&&o.headers.authorization});
  const r=h[fn]?h[fn](body):[404,{}];return{status:r[0],ok:r[0]>=200&&r[0]<300,json:async()=>r[1]}};f.calls=[];f.of=fn=>f.calls.filter(c=>c.fn===fn);return f}
const PULSE=()=>[200,{ok:true,c:1,s:1,on:true,sp:true,at:'2026-12-24T00:00:00Z',q:1,mq:0,now:'2026-12-24T01:00:00Z'}];
const SFULL={v:1,members:[{id:1,code:'L001',name:'m1'}],pin:{},audit:[],lux:{tx:[]},ex:{cfg:{},bots:[],bt:[],led:[{id:1,who:1,acct:'spot',asset:'tUSDT',amt:5}],pos:[],conv:[]}};
const SSLIM={v:1,members:[{id:1,code:'L001',name:'m1'}],pin:{},audit:[],lux:{tx:[]},ex:{cfg:{},bots:[],bt:[],led:[{id:-1,who:1,acct:'spot',asset:'tUSDT',amt:5,kind:'srv'}],pos:[],conv:[]}};
const GET=()=>[200,{ok:true,same:false,sig:'g1',ver:3,member:1,adm:false,s:SFULL}];
const HIST=()=>[200,{ok:true,seq:1,full:true,rows:[]}];
const HEAD=(sig='h1',seq=1)=>()=>[200,{ok:true,same:false,slim:true,seq,sig,ver:3,member:1,adm:false,s:SSLIM,sum:{bots:{},fut:{closed:2,open:0,total:-5},xfer:1,conv:0,tx:0}}];
const modeOn=()=>localStorage.setItem(S.KEY,J({v:3,on:true,at:'2026-12-24T00:00:00Z',q:1,mq:0,c:1,s:1,sp:true,okAt:0,chk:Date.now()}));
const tick=()=>new Promise(r=>setTimeout(r,5));

(async()=>{
 // ===== 1. LuxSrv.sHead =====
 S.reset();
 let f=fakeServer({lux_s_head:HEAD()});
 let j=await S.sHead(null,f);
 ok(f.calls.length===1&&f.calls[0].fn==='lux_s_head'&&J(f.calls[0].body)===J({p_sig:null})&&f.calls[0].auth==='Bearer JWT-TEST','sHead: lux_s_head 를 구글 토큰으로, p_sig 만 보냄 '+J(f.calls[0]));
 ok(j.slim===true&&j.sig==='h1'&&j.s&&j.sum&&j.seq===1,'sHead: 받은 답 그대로');
 j=await S.sHead('h1',fakeServer({lux_s_head:()=>[200,{ok:true,same:true,sig:'h1',ver:3}]}));ok(j.same===true,'sHead: same 답');
 let e=null;try{await S.sHead(null,fakeServer({lux_s_head:()=>[200,{ok:true,same:false,sig:'x',s:SFULL}]}))}catch(x){e=x}
 ok(e&&e.code==='http','sHead: slim 표시나 s 가 없는 답은 http 오류(지금 장부를 slim 으로 잘못 읽지 않음)');
 e=null;try{await S.sHead(null,fakeServer({lux_s_head:()=>[200,{ok:false,err:'member'}]}))}catch(x){e=x}ok(e&&e.code==='member','sHead: 서버 거절 code 그대로');
 ok(S.has('lux_s_head')===true,'has: 404 전에는 true');
 f=fakeServer({});e=null;try{await S.sHead(null,f)}catch(x){e=x}
 ok(e&&e.code==='404'&&S.has('lux_s_head')===false,'sHead: 404 → code 404 던짐 · dead 깃발');
 e=null;try{await S.sHead(null,f)}catch(x){e=x}ok(e&&e.code==='404'&&f.calls.length===1,'sHead: 404 뒤에는 이 페이지에서 다시 부르지 않음');
 S.reset();ok(S.has('lux_s_head')===true,'reset 으로 깃발 지움');

 // ===== 2. LuxSrv.sRows =====
 f=fakeServer({lux_s_rows:b=>[200,{ok:true,seq:1,kind:b.p_kind,rows:[{id:9},{id:8}],more:true,next:8,top:9}]});
 let r=await S.sRows('fill',{bot:3,limit:10},f);
 ok(J(f.calls[0].body)===J({p_kind:'fill',p_bot:3,p_before:null,p_after:null,p_limit:10,p_since:null}),'sRows: 인자 이름·차례 '+J(f.calls[0].body));
 ok(r.rows.length===2&&r.more===true&&r.next===8&&r.top===9&&r.seq===1&&r.sum===null,'sRows: 답 모양 '+J(r));
 await S.sRows('trade',{bot:'3',before:100,after:null,since:5},f);ok(J(f.calls[1].body)===J({p_kind:'trade',p_bot:3,p_before:100,p_after:null,p_limit:null,p_since:5}),'sRows: 숫자로 바꿔 보냄');
 e=null;try{await S.sRows('wallet',{},f)}catch(x){e=x}ok(e&&e.code==='bad'&&f.calls.length===2,'sRows: 모르는 kind 는 보내지 않고 bad');
 for(const k of['fill','trade','fpos','xfer','conv','tx'])ok(S.SLIM_KINDS.includes(k),'SLIM_KINDS 에 '+k);
 r=await S.sRows('fpos',{},fakeServer({lux_s_rows:()=>[200,{ok:true,seq:1,rows:'x'}]}));ok(Array.isArray(r.rows)&&r.rows.length===0&&r.more===false&&r.next===null,'sRows: 이상한 rows 는 빈 배열');
 e=null;try{await S.sRows('fill',{bot:1},fakeServer({lux_s_rows:()=>[200,{ok:false,err:'bad',field:'bot'}]}))}catch(x){e=x}ok(e&&e.code==='bad','sRows: 남의 봇 → bad');
 f=fakeServer({});e=null;try{await S.sRows('fill',{bot:1},f)}catch(x){e=x}ok(e&&e.code==='404'&&!S.has('lux_s_rows'),'sRows: 404 → code 404');S.reset();

 // ===== 3. srvApp 기본 = 지금과 똑같음(head 안 부름) =====
 modeOn();ok(Store.srvWanted()===true,'시험 준비: 서버 모드');
 f=fakeServer({lux_pulse:PULSE,lux_s_get:GET,lux_hist_get:HIST,lux_s_head:HEAD()});global.fetch=f;
 let A=Store.app(()=>{},()=>{});await A.boot();
 ok(A.srv===true&&f.of('lux_s_get').length===1&&f.of('lux_hist_get').length===1&&f.of('lux_s_head').length===0,'기본(옵션 없음): lux_s_get+lux_hist_get, lux_s_head 는 부르지 않음');
 ok(J(A.S)===J(SFULL)&&A.sig==='g1'&&A.slim===false&&A.sum===null,'기본: S·sig 지금과 같음, slim 꺼짐');
 S.reset();

 // ===== 4. {slim:true}: head 로 열기 =====
 f=fakeServer({lux_pulse:PULSE,lux_s_get:GET,lux_hist_get:HIST,lux_s_head:HEAD()});global.fetch=f;
 let B=Store.app(()=>{},()=>{},{slim:true});await B.boot();
 ok(f.of('lux_s_head').length===1&&f.of('lux_s_get').length===0&&f.of('lux_hist_get').length===0,'slim: head 하나만 부름(장부 전체·이력 안 받음)');
 ok(B.slim===true&&J(B.S)===J(SSLIM)&&B.sig==='h1'&&B.sum.fut.closed===2&&B.seq===1&&B.me===1,'slim: S=head 몸통, sum·seq·me');
 ok(Object.isFrozen(B.S)&&Object.isFrozen(B.sum),'slim: S·sum 얼림(화면이 못 바꿈)');
 f.calls.length=0;f.h=null;
 // 같은 sig → same
 global.fetch=fakeServer({lux_pulse:PULSE,lux_s_head:()=>[200,{ok:true,same:true,sig:'h1',ver:3}]});
 ok((await B.refresh(true))===false&&B.sig==='h1'&&B.slim===true,'slim: same 이면 바뀜 없음');
 S.reset();

 // ===== 5. head 404 → 그 페이지는 지금 길 =====
 f=fakeServer({lux_pulse:PULSE,lux_s_get:GET,lux_hist_get:HIST});global.fetch=f;
 let C=Store.app(()=>{},()=>{},{slim:true});await C.boot();
 ok(f.of('lux_s_head').length===1&&f.of('lux_s_get').length===1&&f.of('lux_hist_get').length===1,'head 404 → 같은 읽기에서 lux_s_get+lux_hist_get');
 ok(C.slim===false&&J(C.S)===J(SFULL)&&C.sig==='g1'&&C.err===null,'head 404 → slim 꺼짐, S 는 지금과 같음, 오류 아님');
 ok(J(f.of('lux_s_get')[0].body)===J({p_sig:null}),'head 404 → 옛 길은 sig 없이 처음부터');
 await C.refresh(true);ok(f.of('lux_s_head').length===1&&f.of('lux_s_get').length===2,'head 404 뒤에는 head 를 다시 부르지 않음');
 ok((await C.rows('fill',{bot:1}))===null,'지금 길에서 rows 는 null(화면은 지금 코드로)');
 S.reset();

 // ===== 6. ?srvfull=1 → 새 함수가 있어도 지금 길 =====
 global.location={search:'?srvfull=1'};
 f=fakeServer({lux_pulse:PULSE,lux_s_get:GET,lux_hist_get:HIST,lux_s_head:HEAD()});global.fetch=f;
 let D=Store.app(()=>{},()=>{},{slim:true});await D.boot();
 ok(f.of('lux_s_head').length===0&&f.of('lux_s_get').length===1&&D.slim===false,'?srvfull=1: head 안 부르고 지금 길');
 delete global.location;S.reset();

 // ===== 7. rows: 첫 쪽 10 · 더 보기 20 · 새 줄만 · seq 바뀜 =====
 // 서버 흉내: fill 줄 id 1..35, 체결 하나 더(36) 생기면 top 36
 let fills=[];for(let i=1;i<=35;i++)fills.push({id:i,bot:1});let seq=1,sig='h1';
 const ROWS=b=>{const all=fills.filter(x=>b.p_kind==='fill').sort((a,c)=>c.id-a.id),src=all.filter(x=>(b.p_before==null||x.id<b.p_before)&&(b.p_after==null||x.id>b.p_after));
  const pg=src.slice(0,b.p_limit||10),mn=pg.length?pg[pg.length-1].id:null;
  return[200,{ok:true,seq,kind:b.p_kind,rows:pg,more:b.p_after==null&&mn!=null&&all.some(x=>x.id<mn),next:mn,top:all.length?all[0].id:null}]};
 f=fakeServer({lux_pulse:PULSE,lux_s_head:()=>HEAD(sig,seq)(),lux_s_rows:ROWS});global.fetch=f;
 let E=Store.app(()=>{},()=>{},{slim:true});await E.boot();
 let p=await E.rows('fill',{bot:1});
 ok(p.rows.length===10&&p.rows[0].id===35&&p.rows[9].id===26&&p.more===true&&p.top===35,'rows 첫 쪽 10건 '+J(p.rows.map(x=>x.id)));
 ok(f.of('lux_s_rows')[0].body.p_limit===10&&f.of('lux_s_rows')[0].body.p_bot===1,'첫 쪽 p_limit 10');
 p=await E.rows('fill',{bot:1});ok(p.rows.length===10&&f.of('lux_s_rows').length===1,'다시 물으면 받아 둔 것(서버 안 부름)');
 p=await E.rows('fill',{bot:1,more:true});ok(p.rows.length===30&&p.rows[29].id===6&&p.more===true&&f.of('lux_s_rows')[1].body.p_before===26&&f.of('lux_s_rows')[1].body.p_limit===20,'[더 보기] 20건 (before=26)');
 p=await E.rows('fill',{bot:1,more:true});ok(p.rows.length===35&&p.more===false,'[더 보기] 끝까지 35건');
 ok(new Set(p.rows.map(x=>x.id)).size===35&&J(p.rows.map(x=>x.id))===J(fills.map(x=>x.id).sort((a,c)=>c-a)),'빠짐·겹침 0');
 // 체결 1건 → head sig 바뀜 → rows 는 새 줄만(after=top)
 fills.push({id:36,bot:1});sig='h2';await E.refresh(true);
 const before=f.of('lux_s_rows').length;p=await E.rows('fill',{bot:1});
 const last=f.of('lux_s_rows')[before];
 ok(last&&last.body.p_after===35&&last.body.p_before===null&&p.rows.length===36&&p.rows[0].id===36&&p.more===false,'head 바뀐 뒤 rows: 새 줄만(p_after=35) 받아 앞에 붙임');
 p=await E.rows('fill',{bot:1});ok(f.of('lux_s_rows').length===before+1,'바뀐 것 없으면 다시 안 부름');
 // seq 바뀜(끄기→합치기→다시 켜기) → 받아 둔 줄을 버리고 처음부터
 seq=2;sig='h3';await E.refresh(true);ok(E.seq===2,'head seq 2');
 p=await E.rows('fill',{bot:1});const l2=f.of('lux_s_rows').slice(-1)[0];
 ok(l2.body.p_after===null&&l2.body.p_before===null&&p.rows.length===10,'seq 바뀌면 처음부터 10건');
 // 차트용 since 는 받아 두지 않고 그대로
 p=await E.rows('fill',{bot:1,since:1000});ok(f.of('lux_s_rows').slice(-1)[0].body.p_since===1000&&Array.isArray(p.rows),'since 는 그대로 보냄');
 S.reset();

 // ===== 8. trade 새 줄: 같은 칸(pk) 열린 줄은 빼고 끼움 =====
 let trades=[{lastId:10,pk:'1',closed:true},{lastId:12,pk:'2',closed:false},{lastId:14,pk:'3',closed:false}];
 const TR=b=>{const all=trades.slice().sort((a,c)=>c.lastId-a.lastId),src=all.filter(x=>(b.p_before==null||x.lastId<b.p_before)&&(b.p_after==null||x.lastId>b.p_after));const pg=src.slice(0,b.p_limit||10);
  return[200,{ok:true,seq:1,kind:'trade',rows:pg,more:false,next:pg.length?pg[pg.length-1].lastId:null,top:all[0].lastId,sum:b.p_before==null&&b.p_after==null?{n:all.length}:undefined}]};
 sig='t1';f=fakeServer({lux_pulse:PULSE,lux_s_head:()=>HEAD(sig,1)(),lux_s_rows:TR});global.fetch=f;
 let G=Store.app(()=>{},()=>{},{slim:true});await G.boot();
 p=await G.rows('trade',{bot:1});ok(p.rows.length===3&&p.sum&&p.sum.n===3,'trade 첫 쪽 + sum');
 trades=[{lastId:10,pk:'1',closed:true},{lastId:14,pk:'3',closed:false},{lastId:15,pk:'2',closed:true},{lastId:16,pk:'4',closed:false}];sig='t2';await G.refresh(true);
 p=await G.rows('trade',{bot:1});
 ok(J(p.rows.map(x=>[x.lastId,x.closed]))===J([[16,false],[15,true],[14,false],[10,true]]),'trade 새 줄: 칸 2 열린 줄(12)을 빼고 닫힌 줄(15)·새 칸(16) 끼움 '+J(p.rows.map(x=>x.lastId)));
 ok(p.sum&&p.sum.n===4,'trade 새 줄 뒤 건수·합계(sum)도 새로 받음 '+J(p.sum));
 S.reset();

 // ===== 9. rows 404 → 그 페이지는 지금 길(toFull) =====
 f=fakeServer({lux_pulse:PULSE,lux_s_head:HEAD(),lux_s_get:GET,lux_hist_get:HIST});global.fetch=f;
 let H=Store.app(()=>{},()=>{},{slim:true});await H.boot();ok(H.slim===true,'head 는 있음');
 p=await H.rows('fill',{bot:1});
 ok(p===null&&H.slim===false&&f.of('lux_s_get').length===1&&J(H.S)===J(SFULL)&&H.sum===null,'rows 404 → slim 끄고 lux_s_get 으로 다시 읽음, rows 는 null');
 S.reset();

 console.log(`slim 시험 ${n}건 중 실패 ${bad}`);process.exit(bad?1:0)})().catch(e=>{console.log('오류',e);process.exit(1)});
