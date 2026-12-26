// lux_srv.js 시험 — 서버 장부 화면 쪽 계약(§10, 2026-12-23): pulse·judgeOk·view·shadowS·cmd·관리자 길. 모의 자료만 쓴다.
// LuxAuth(lux_auth.js)는 다른 도우미가 만든다 → 여기서는 가짜를 심는다.
const Lux=require('../lux_engine.js');
let authCalls=0,authFail=false;
globalThis.LuxAuth={headers:async()=>{authCalls++;if(authFail){const e=new Error('로그인이 필요합니다');e.code='auth';throw e}return{apikey:'PUBKEY',authorization:'Bearer JWT-TEST'}}};
const S=require('../lux_srv.js');
let bad=0,n=0;const ok=(c,m)=>{n++;if(!c){bad++;console.log('실패: '+m)}};
const mem=()=>{const d={};return{getItem:k=>k in d?d[k]:null,setItem:(k,v)=>{d[k]=String(v)},removeItem:k=>{delete d[k]},d}};
const R=(status,body)=>async()=>({status,ok:status>=200&&status<300,json:async()=>body});
const REC=(status,body)=>{const f=async(u,o)=>{f.n++;f.url=u;f.h=o.headers;f.body=JSON.parse(o.body);return{status,ok:status>=200&&status<300,json:async()=>body}};f.n=0;return f};

(async()=>{
 // ===== 1. mode: 기본 꺼짐 · 저장 키 lux_ · 옛 값 처리 =====
 let st=mem();
 ok(S.KEY==='lux_srv_mode','저장 키 '+S.KEY);
 ok(S.on(st)===false&&S.mode(st).seen===false,'아무것도 없으면 꺼짐 · 본 적 없음');
 st.setItem(S.KEY,JSON.stringify({v:1,on:true,at:1,by:1}));ok(S.on(st)===false,'옛 브라우저 값(v1)은 무시');
 for(const v of['{','null','true','{"v":3,"on":"yes"}','{"v":2,"on":1}','[]']){st.setItem(S.KEY,v);ok(S.on(st)===false,'망가진 값은 꺼짐: '+v)}
 ok(S.on({getItem:()=>{throw new Error('막힘')}})===false,'저장소를 못 읽어도 꺼짐');
 st.setItem(S.KEY,JSON.stringify({v:2,on:true,at:'2026-12-22T15:00:00Z',by:'L001',chk:5}));
 let m=S.mode(st);ok(m.on===true&&m.q===0&&m.mq===0&&m.seen===true&&m.chk===5,'v:2 는 q=mq=0 으로 읽음 '+JSON.stringify(m));
 for(const k of['on','at','by','chk','q','mq','okAt','seen'])ok(k in m,'mode 에 '+k);

 // ===== 2. pulse =====
 st=mem();
 const P1={ok:true,c:4,s:9,on:false,at:'2026-12-23T01:00:00Z',q:2,mq:2,now:'2026-12-23T01:05:00Z'};
 let f=REC(200,P1);
 let r=await S.pulse(f,st,1000);
 ok(r.ok&&r.c===4&&r.s===9&&r.on===false&&r.q===2&&r.mq===2&&r.now===P1.now&&r.at===P1.at,'pulse 성공 모양 '+JSON.stringify(r));
 ok(/rpc\/lux_pulse$/.test(f.url)&&f.h.apikey&&!f.h.authorization,'lux_pulse 는 로그인 없이(공개 키만)');
 m=S.mode(st);ok(m.seen&&m.chk===1000&&m.on===false&&m.q===2&&m.mq===2,'사본 바뀜 '+JSON.stringify(m));
 ok(m.okAt===Date.parse(P1.at)+S.OFF_WAIT_MS,'okAt = 마지막 끔 + 90초');
 ok(S.sync===S.pulse,'sync 는 pulse 의 별칭');
 r=await S.pulse(async()=>{throw new TypeError('Failed to fetch')},st,2000);
 ok(!r.ok&&r.code==='net'&&S.mode(st).chk===1000,'끊기면 사본 그대로(읽은 때도 그대로)');
 r=await S.pulse(R(404,{}),st,3000);ok(!r.ok&&r.code==='404','404');S.reset();
 r=await S.pulse(R(500,{}),st,3500);ok(!r.ok&&r.code==='http','500');
 r=await S.pulse(R(200,{ok:true,c:1}),st,3600);ok(!r.ok&&r.code==='http','모양이 아니면 실패');
 r=await S.pulse(async()=>{const e=new Error('x');e.name='AbortError';throw e},st,3700);ok(!r.ok&&r.code==='timeout','시간 초과');
 r=await S.pulse(R(200,Object.assign({},P1,{on:true,at:'2026-12-23T02:00:00Z'})),st,4000);
 ok(r.ok&&S.on(st)===true&&S.mode(st).okAt===0,'켜짐이면 okAt 0');
 ok(Object.keys(st.d).every(k=>k.startsWith('lux_')),'저장 키는 lux_ 만');
 ok(!/JWT|Bearer/.test(JSON.stringify(st.d)),'토큰은 저장하지 않음');

 // ===== 3. V-1 judgeOk 표(§6) =====
 ok(S.RESYNC_MS===15000&&S.OLD_MS===240000&&S.OFF_WAIT_MS===90000&&S.GRACE_MS===300000,'상수 값');
 ok(S.OLD_MS<S.GRACE_MS,'불변식: 낡음 4분 < GRACE 5분');
 const AT='2026-12-23T01:00:00Z',AT_MS=Date.parse(AT);
 const mk=(o)=>Object.assign({ok:true,c:1,s:1,on:false,at:AT,q:3,mq:3,now:AT},o||{});
 const seed=(P,chk)=>{const s=mem();return S.pulse(R(200,P),s,chk).then(()=>s)};
 {// 한 번도 못 읽음
  const s=mem(),F=REC(500,{});const j=await S.judgeOk(AT_MS,F,s);
  ok(!j.ok&&j.why==='unseen'&&F.n===1,'한 번도 못 읽음 → unseen (다시 읽기 시도 1번) '+JSON.stringify(j))}
 {// 사본이 15초 안: 다시 읽지 않음, 꺼짐·끔 90초 지남·합치기 끝 → ok
  const T=AT_MS+120000,s=await seed(mk(),T-5000),F=REC(200,mk());const j=await S.judgeOk(T,F,s);
  ok(j.ok&&j.why==='ok'&&F.n===0,'신선한 사본 · 꺼짐 · 90초 지남 → ok, 읽기 0번 '+JSON.stringify(j))}
 {// 15초 넘음 → 먼저 pulse
  const T=AT_MS+120000,s=await seed(mk(),T-16000),F=REC(200,mk());const j=await S.judgeOk(T,F,s);
  ok(j.ok&&F.n===1&&S.mode(s).chk===T,'15초 넘으면 먼저 pulse (1번) 하고 사본 갱신')}
 {// 켜짐
  const T=AT_MS+120000,s=await seed(mk({on:true}),T-1000),F=REC(200,{});const j=await S.judgeOk(T,F,s);
  ok(!j.ok&&j.why==='on','켜짐 → on')}
 {// 끈 지 90초 안 → wait, left
  const T=AT_MS+30000,s=await seed(mk(),T-1000),j=await S.judgeOk(T,REC(200,{}),s);
  ok(!j.ok&&j.why==='wait'&&j.left===60000,'끈 지 30초 → wait, left 60000 '+JSON.stringify(j))}
 {// 정확히 90초 → 지남
  const T=AT_MS+90000,s=await seed(mk(),T-1000),j=await S.judgeOk(T,REC(200,{}),s);ok(j.ok,'90초 딱 지나면 ok')}
 {// 합치기 대기
  const T=AT_MS+120000,s=await seed(mk({q:3,mq:2}),T-1000),j=await S.judgeOk(T,REC(200,{}),s);
  ok(!j.ok&&j.why==='merge','mq<q → merge')}
 {// 다시 읽기 실패 + 사본 4분 이하 → 사본대로(ok)
  const T=AT_MS+600000,s=await seed(mk(),T-200000),F=async()=>{throw new TypeError('x')};const j=await S.judgeOk(T,F,s);
  ok(j.ok,'끊김 · 사본 200초 → 사본대로 ok')}
 {// 다시 읽기 실패 + 4분 넘음 → stale
  const T=AT_MS+600000,s=await seed(mk(),T-S.OLD_MS-1),F=async()=>{throw new TypeError('x')};const j=await S.judgeOk(T,F,s);
  ok(!j.ok&&j.why==='stale','끊김 · 사본 4분 넘음 → stale '+JSON.stringify(j))}
 {// 4분 딱 → 아직 stale 아님
  const T=AT_MS+600000,s=await seed(mk(),T-S.OLD_MS),F=async()=>{throw new TypeError('x')};const j=await S.judgeOk(T,F,s);
  ok(j.ok,'끊김 · 사본 정확히 4분 → 아직 ok')}
 {// 끊겼던 사본이 켜짐이었다면 끊겨도 on
  const T=AT_MS+120000,s=await seed(mk({on:true}),T-100000),F=async()=>{throw new TypeError('x')};const j=await S.judgeOk(T,F,s);
  ok(!j.ok&&j.why==='on','끊김 · 마지막 값 켜짐 → on 유지')}
 {// 읽기 성공이 꺼짐으로 바꿔 줌
  const T=AT_MS+120000,s=await seed(mk({on:true}),T-100000),j=await S.judgeOk(T,REC(200,mk({on:false})),s);
  ok(j.ok,'다시 읽어 꺼짐이 되면 ok')}
 {// v:2 옛 사본(q=mq=0)도 안 터짐
  const s=mem();s.setItem(S.KEY,JSON.stringify({v:2,on:false,at:AT,chk:AT_MS+119000}));const j=await S.judgeOk(AT_MS+120000,REC(200,{}),s);
  ok(j.ok,'v:2 옛 사본: 꺼짐 → 읽기 없이 ok')}

 // ===== 4. V-3 pulseLoop: 같으면 알리지 않음, 숨으면 읽지 않음 =====
 {const s=mem(),F=REC(200,mk({c:5,s:7})),ticks=[];let hidden=false;const docL={};
  const doc={get hidden(){return hidden},addEventListener:(e,fn)=>{docL[e]=fn},removeEventListener:()=>{}};
  const seen=[];let cleared=0;
  const h=S.pulseLoop(p=>seen.push(p),{F,st:s,doc,setI:(fn,ms)=>{ticks.push([fn,ms]);return 7},clearI:()=>{cleared++}});
  ok(ticks.length===1&&ticks[0][1]===10000,'10초마다');
  await ticks[0][0]();await ticks[0][0]();await ticks[0][0]();
  ok(F.n===3&&seen.length===1&&seen[0].c===5,'c·s 같으면 view 쪽(onChange)은 한 번만 '+seen.length);
  F.n=0;hidden=true;await ticks[0][0]();await ticks[0][0]();ok(F.n===0,'숨으면 0번 읽음');
  hidden=false;await docL.visibilitychange();ok(F.n===1,'다시 보이면 바로 한 번 읽음');
  const F2=REC(200,mk({c:6,s:7}));
  const h2=S.pulseLoop(p=>seen.push(p),{F:F2,st:mem(),doc,setI:(fn,ms)=>{ticks.push([fn,ms]);return 8},clearI:()=>{}});
  await ticks[ticks.length-1][0]();ok(seen.length===2&&seen[1].c===6,'다른 루프 첫 읽기는 알림');
  h.stop();ok(cleared===1,'stop 은 타이머를 끔');await h2.stop();
  const F3=REC(200,mk({c:5,s:8}));
  // c 가 바뀌면 알림
  const sf=mem(),seen3=[];const t3=[];const h3=S.pulseLoop(p=>seen3.push(p),{F:F3,st:sf,doc,setI:(fn)=>{t3.push(fn);return 9},clearI:()=>{}});
  await t3[0]();F3.n=0;
  const F4=REC(200,mk({c:6,s:8}));const t4=[];const h4=S.pulseLoop(p=>seen3.push(p),{F:F4,st:sf,doc,setI:(fn)=>{t4.push(fn);return 9},clearI:()=>{}});await t4[0]();
  ok(seen3.length===2,'값이 바뀌면 알림 '+seen3.length);h3.stop();h4.stop()}

 // ===== 4b. (12-25 로그 수집 줄이기) 입력 없으면 30초·60초, 입력이 오면 바로 한 번 =====
 {let clk=1e6;const F=REC(200,mk({c:5,s:7})),t=[],L={};let hid=false;
  const doc={get hidden(){return hid},addEventListener:(e,fn)=>{L[e]=fn},removeEventListener:e=>{delete L[e]}};
  const h=S.pulseLoop(()=>{},{F,st:mem(),doc,clock:()=>clk,setI:fn=>{t.push(fn);return 3},clearI:()=>{}});
  const run=async n=>{for(let i=0;i<n;i++){clk+=10000;await t[0]()}};
  ok(S.pulseGap(0)===10000&&S.pulseGap(120000)===30000&&S.pulseGap(600000)===60000,'간격 표: 10초·30초·60초');
  await run(11);ok(F.n===11,'입력 뒤 2분 전까지는 10초마다 '+F.n);
  F.n=0;await run(49);ok(F.n===16,'2~10분: 30초마다(48틱에 16번) '+F.n);
  F.n=0;await run(36);ok(F.n===6,'10분 뒤: 60초마다(36틱에 6번) '+F.n);
  F.n=0;await L.pointerdown();ok(F.n===1,'오래 쉰 뒤 입력이 오면 바로 한 번 읽음');
  await run(3);ok(F.n===4,'입력 뒤에는 다시 10초마다 '+F.n);
  F.n=0;await L.keydown();ok(F.n===0,'자주 입력하는 동안에는 입력마다 더 읽지 않음');
  clk+=700000;hid=true;await L.touchstart();ok(F.n===0,'숨은 화면은 입력이 와도 안 읽음');
  h.stop();ok(!L.pointerdown&&!L.keydown&&!L.wheel&&!L.touchstart&&!L.visibilitychange,'stop 은 입력 듣기도 끔')}

 // ===== 4c. o.read: 관리자 스위치 칸도 같은 간격 규칙 =====
 {let clk=1e6,n=0;const t=[],F=REC(200,mk({c:1,s:1}));const h=S.pulseLoop(()=>{},{F,read:async()=>{n++;return{ok:true,c:1,s:1,on:true}},doc:{hidden:false,addEventListener(){},removeEventListener(){}},clock:()=>clk,setI:fn=>{t.push(fn);return 4},clearI:()=>{}});
  for(let i=0;i<360;i++){clk+=10000;await t[0]()}
  ok(n===77&&F.n===0,'o.read: 입력 없는 1시간에 360번 → 77번, pulse 는 따로 안 부름 '+n+'/'+F.n);h.stop()}

 // ===== 5. view / rows / 관리자 길 — 모두 Bearer =====
 const J={ok:true,sig:'s1',c:4,s:9,now:'2026-12-23T01:00:00Z',at:'2026-12-23T00:59:30Z',ver:9,ran:'2026-12-23T00:59:40Z',member:{id:1,code:'L001',name:'시험'},fut_on:true,max_lev:20,fee_bp:55,
  fut_bal:5e9,spot_bal:1e9,fauto:{preset:'srv',on:true,mg:'100',lev:'20',tp:'',sl:'3'},dec:[{at:'2026-12-23T00:45:01Z',bar:1766450700,tf:'15m',pre:'srv',act:'enter',side:1,src:'bar',why:'<b>x</b>',pos:7}],
  cmds:[],pos:[{id:7,who:1,st:'open',side:1,lev:20,ep:1e11,qty:1e6,margin:5e8,liq:9.5e10,auto:1,atMs:1766450701000,feeBp:55,tp:0,sl:0},{id:6,who:1,st:'closed',side:-1,lev:20,ep:9e10,cpx:8.9e10,qty:1e6,margin:5e8,pnl:1e8,feeIn:1e6,feeOut:1e6,why:'TP',atMs:1766440000000,closedAt:1766445000000,auto:1,feeBp:55,tp:0,sl:0}]};
 f=REC(200,J);authCalls=0;
 let v=await S.view(null,f);
 ok(/rpc\/lux_view2$/.test(f.url)&&f.body.p_sig===null&&v.ver===9&&v.same!==true,'처음 읽기는 sig 없이 '+JSON.stringify(f.body));
 ok(f.h.authorization==='Bearer JWT-TEST'&&f.h.apikey==='PUBKEY'&&authCalls===1,'Bearer 머리글(LuxAuth.headers)');
 f=REC(200,{ok:true,same:true,sig:'s1',c:5,s:10,now:'2026-12-23T01:01:00Z',at:'2026-12-23T01:00:30Z',ver:10,ran:'x'});
 const v2=await S.view(v,f);
 ok(f.body.p_sig==='s1'&&v2.same===true&&v2.ver===10&&v2.pos.length===2&&v2.fut_bal===5e9&&v2.now==='2026-12-23T01:01:00Z'&&v2.s===10,'같으면 짧은 답 → 지난 값 + 새 시각·c·s');
 authFail=true;let e=null;try{await S.view(null,REC(200,J))}catch(x){e=x}authFail=false;
 ok(e&&e.code==='auth'&&/로그인/.test(S.err('auth')),'구글 세션 없음 → code auth');
 e=null;try{await S.view(null,R(200,{ok:false,err:'aal2'}))}catch(x){e=x}ok(e&&e.code==='aal2'&&/2단계|인증/.test(e.message),'aal2');
 e=null;try{await S.view(null,R(404,{}))}catch(x){e=x}ok(e&&e.code==='404','404');S.reset();
 e=null;try{await S.view(null,async()=>{throw new TypeError('x')})}catch(x){e=x}ok(e&&e.code==='net'&&/닿지/.test(e.message),'연결 실패 → net');
 const vo=await S.view(null,R(200,{ok:true,off:true,now:'2026-12-23T01:00:00Z'}));ok(vo.off===true,'꺼짐 답은 그대로');
 f=REC(200,{ok:true,rows:[{id:11},{id:12}],next:12});
 const rw=await S.rows('dec',10,f);
 ok(/rpc\/lux_rows$/.test(f.url)&&f.body.p_kind==='dec'&&f.body.p_since===10&&rw.rows.length===2&&rw.next===12&&f.h.authorization,'rows: dec since 10 → next 12');
 const rw2=await S.rows('pos',5,REC(200,{ok:true,rows:[]}));ok(rw2.rows.length===0&&rw2.next===5,'빈 증분은 next 그대로');
 e=null;try{await S.rows('zzz',0,f)}catch(x){e=x}ok(e&&e.code==='bad','모르는 종류는 거절');
 // 관리자 길: 이름·인자·Bearer
 f=REC(200,{ok:true,on:true,at:AT});await S.admMode(true,f);ok(/lux_adm_mode$/.test(f.url)&&f.body.p_on===true&&f.h.authorization,'admMode');
 f=REC(200,{ok:true,ver:4});await S.admPush({v:1},true,3,f);ok(/lux_adm_push$/.test(f.url)&&f.body.p_force===true&&f.body.p_ver===3&&f.body.p_s.v===1&&f.h.authorization,'admPush');
 f=REC(200,{ok:true});await S.admGet(false,f);ok(/lux_adm_get$/.test(f.url)&&f.body.p_full===false,'admGet');
 f=REC(200,{ok:true,seq:2});await S.mergeGet(f);ok(/lux_merge_get$/.test(f.url)&&f.h.authorization,'mergeGet');
 f=REC(200,{ok:true});await S.mergeDone(2,7,f);ok(/lux_merge_done$/.test(f.url)&&f.body.p_seq===2&&f.body.p_srv_ver===7,'mergeDone');
 e=null;try{await S.admPush({v:1},false,null,R(200,{ok:false,err:'exists',ver:3}))}catch(x){e=x}ok(e&&e.code==='exists','admPush 이미 있음 → code exists');
 e=null;try{await S.admMode(true,R(200,{ok:false,err:'not_ready'}))}catch(x){e=x}ok(e&&e.code==='not_ready','admMode not_ready');
 authFail=true;e=null;try{await S.admGet(false,REC(200,{}))}catch(x){e=x}authFail=false;ok(e&&e.code==='auth','관리자 길도 구글 세션이 없으면 auth');

 // ===== 6. V-2 shadowS =====
 const svS=S.shadowS(J,{});
 const fv=Lux.futView(svS,1,95e9);
 ok(fv.bal===J.fut_bal,'futView(svS).bal = fut_bal '+fv.bal);
 ok(fv.pos&&fv.pos.id===7&&fv.margin===5e8&&fv.hasPx&&fv.up===Lux.futUp(svS.ex.pos.find(p=>p.id===7),95e9),'열린 포지션·묶인 증거금·미실현손익');
 ok(Lux.exBal(svS,1,'spot','tUSDT')===J.spot_bal,'현물 시험 USDT');
 ok(svS.members.length===1&&svS.members[0].id===1&&svS.members[0].code==='L001'&&Object.keys(svS.pin).length===0,'members=[me], pin={}');
 ok(svS.ex.cfg.futOn===true&&svS.ex.cfg.maxLev===20&&svS.ex.cfg.futFeeBp===55,'cfg');
 ok(svS.ex.pos.length===2&&svS.ex.pos.every(p=>p.who===1),'pos 는 내 몫');
 ok(Object.isFrozen(svS)&&Object.isFrozen(svS.ex)&&Object.isFrozen(svS.ex.pos)&&Object.isFrozen(svS.ex.led)&&Object.isFrozen(svS.ex.cfg),'얼려 있음');
 let thr=0;
 for(const g of[s=>Lux.futOpen(s,1,1,{margin:1e6,lev:5,tpPct:0,slPct:0},{now:Date.now(),px:9e10,at:Date.now()}),s=>Lux.futClose(s,1,'수동 청산',9e10,{now:Date.now(),px:9e10,at:Date.now()}),s=>Lux.futTick(s,{now:Date.now(),px:9e10,at:Date.now()}),s=>Lux.credit(s,1,5,'x')]){
  try{g(svS)}catch(x){thr++}}
 ok(thr===4,'쓰기 함수에 넘기면 던짐 '+thr+'/4');
 ok(fv.bal===J.fut_bal&&svS.ex.led.length>=1,'던진 뒤에도 그대로');
 // 입력은 바뀌지 않음 · 캐시의 옛 닫힌 포지션 합침 · 200개 제한
 const J0=JSON.stringify(J);
 const old=[];for(let i=0;i<300;i++)old.push({id:100+i,who:1,st:'closed',side:1,lev:5,ep:1,cpx:1,qty:1,margin:1,pnl:0,feeIn:0,feeOut:0,atMs:i,closedAt:i+1});
 const s2=S.shadowS(J,{pos:old});
 ok(JSON.stringify(J)===J0,'입력 view 는 바뀌지 않음');
 ok(s2.ex.pos.length===200&&s2.ex.pos.some(p=>p.id===7)&&s2.ex.pos.some(p=>p.id===6),'최대 200개 · 서버 view 의 포지션은 항상 포함 '+s2.ex.pos.length);
 ok(s2.ex.pos.every(p=>!('tickAt' in p)&&!('ext' in p)),'tickAt·ext 없음');
 ok(Lux.futView(S.shadowS(Object.assign({},J,{pos:[]}),{}),1,9e10).pos===null,'열린 포지션 없으면 pos null');
 const s3=S.shadowS(Object.assign({},J,{fut_bal:0,spot_bal:0}),null);ok(Lux.futView(s3,1,9e10).bal===0,'잔고 0');

 // ===== 7. cmd =====
 const ses=mem();globalThis.sessionStorage=ses;
 f=REC(200,{ok:true,st:'wait'});
 let c=await S.cmd('open',{side:1,margin:1000000,lev:5,tpPct:3,slPct:3,feeBp:null},f);
 ok(c.ok&&c.st==='wait'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(c.req),'req 는 UUID '+c.req);
 ok(/lux_cmd_put$/.test(f.url)&&f.body.p_req===c.req&&f.body.p_kind==='open'&&f.body.p_arg.side===1&&f.body.p_arg.margin===1000000&&f.h.authorization,'lux_cmd_put 보낸 값');
 ok(S.PEND==='lux_cmd_pend'&&S.PEND in ses.d&&JSON.parse(ses.d[S.PEND]).some(x=>x.req===c.req&&x.kind==='open'),'대기 목록은 sessionStorage lux_cmd_pend');
 ok(!/JWT/.test(JSON.stringify(ses.d)),'대기 목록에 토큰 없음');
 const c2=await S.cmd('close',{},REC(200,{ok:true,st:'wait'}));ok(c2.req!==c.req&&JSON.parse(ses.d[S.PEND]).length===2,'다른 명령은 다른 req');
 f=REC(200,{ok:true,st:'ok',dup:true,res:{msg:'열었습니다'}});
 const c3=await S.cmd('close',{},f,c.req);ok(f.body.p_req===c.req&&c3.dup===true&&c3.st==='ok'&&c3.res.msg==='열었습니다','같은 req 는 기존 줄 그대로(dup)');
 ok(JSON.parse(ses.d[S.PEND]).filter(x=>x.req===c.req).length===1,'대기 목록에 같은 req 두 번 안 들어감');
 const c4=await S.cmd('open',{},R(200,{ok:false,err:'limit'}));ok(!c4.ok&&c4.st==='fail'&&c4.res&&c4.res.err==='limit'&&c4.res.msg,'서버가 거절 → ok:false, st fail, 문구');
 ok(!JSON.parse(ses.d[S.PEND]).some(x=>x.req===c4.req),'거절된 명령은 대기 목록에 안 넣음');
 const c5=await S.cmd('open',{},async()=>{throw new TypeError('x')});ok(!c5.ok&&c5.res.err==='net','끊기면 던지지 않고 ok:false(net)');
 authFail=true;const c6=await S.cmd('open',{},REC(200,{}));authFail=false;ok(!c6.ok&&c6.res.err==='auth','구글 세션 없으면 auth');
 const c7=await S.cmd('nope',{},REC(200,{}));ok(!c7.ok&&c7.res.err==='bad','모르는 종류 거절');
 S.pendSet(S.pendGet().filter(x=>x.req!==c.req));ok(S.pendGet().length===1&&S.pendGet()[0].req===c2.req,'pendGet/pendSet');
 delete globalThis.sessionStorage;

 // ===== 8. ages · html2 · err =====
 const a=S.ages(J,Date.now()-5000,Date.parse('2026-12-23T01:00:00Z')+0);ok(a.ran===20,'러너 20초 전 '+a.ran);
 const E=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const U=x=>String(Math.round(Number(x)/1e6));
 const NOW=Date.parse('2026-12-23T01:00:00Z');
 let h=S.html2(J,{E,U,P:U,up:p=>2.5e7,got:NOW-5000,now:NOW});
 ok(/서버 값 5초 전/.test(h)&&/러너 20초 전/.test(h),'서버 값·러너 몇 초 전');
 ok(/ver 9|판 9/.test(h)&&/sv 9/.test(h),'장부 판 ver · sv');
 ok(/sv-up/.test(h)&&/\+25/.test(h)&&/\+5\.00%/.test(h),'미실현손익·ROE(+25 USDT, 증거금 500 → 5%)');
 ok(/sv-bal/.test(h)&&/sv-lk/.test(h)&&/sv-spot/.test(h),'잔고·묶인 증거금·현물 시험 USDT');
 ok(/수수료/.test(h)&&/sv-re/.test(h),'수수료 · 새로 고침 단추');
 ok(!/stale/.test(h)&&!/늦음/.test(h),'5초면 흐리지 않음');
 h=S.html2(J,{E,U,P:U,up:()=>2.5e7,got:NOW-31000,now:NOW});ok(/stale/.test(h)&&!/늦음/.test(h),'30초 넘으면 흐리게(.stale)');
 h=S.html2(J,{E,U,P:U,up:()=>2.5e7,got:NOW-61000,now:NOW});ok(/stale/.test(h)&&/\(늦음\)/.test(h),'60초 넘으면 (늦음)');
 h=S.html2(Object.assign({},J,{ran:'2026-12-23T00:56:00Z'}),{E,U,P:U,up:()=>null,got:NOW-1000,now:NOW});ok(/러너 240초 전[^<]*<[^>]*>[^<]*늦음|러너 240초 전.*늦음/s.test(h),'러너 180초 넘으면 빨간 표시');
 h=S.html2(J,{E,U,P:U,up:()=>null,got:NOW-1000,now:NOW});ok(/시세 없음/.test(h),'시세 없으면 시세 없음');
 h=S.html2(J,{E,U,P:U,up:()=>1,got:NOW-1000,now:NOW,err:{code:'net',okAt:NOW-90000,retryAt:NOW+10000}});
 ok(/id="sv-err"/.test(h)&&/닿지/.test(h)&&/10초/.test(h)&&/stale/.test(h),'실패 표시: 문구 · 마지막 성공 · 다시 시도 · 옛 값은 흐리게');
 ok(!/id="sv-err"/.test(S.html2(J,{E,U,P:U,up:()=>1,got:NOW-1000,now:NOW})),'실패가 없으면 sv-err 없음');
 h=S.html2(J,{E,U,P:U,up:()=>1,got:NOW-1000,now:NOW,pend:[{req:'r1',kind:'open',st:'wait',at:NOW-5000},{req:'r2',kind:'close',st:'fail',at:NOW-9000,res:{msg:'열린 포지션이 없습니다.'}},{req:'r3',kind:'open',st:'expired',at:NOW-9000}]});
 ok(/서버로 보냄 · 다음 판에 처리/.test(h)&&/열린 포지션이 없습니다/.test(h)&&/다시 보내 주세요/.test(h),'명령 대기 · 실패 문구 · 시간이 지남 문구');
 h=S.html2(Object.assign({},J,{member:{id:1,code:'<b>x</b>'}}),{E,U,P:U,up:()=>1,got:NOW,now:NOW});ok(!h.includes('<b>x</b>'),'서버 글은 이스케이프');
 ok(!/실거래/.test(h),'금지어 없음');
 for(const k of['net','timeout','auth','tok','aal2','off','no_real'])ok(S.err(k)&&S.err(k)!==S.err('???'),'오류 문구 '+k);
 ok(S.err('???').length>0,'모르는 오류도 문구');


 // ===== 8b. 서버 SQL 이 아직 없을 때(404) — 대체 경로(lux_srv_mode_get)·다시 부르지 않기 =====
 {S.reset();const s0=mem();const urls=[];const AT2='2026-12-23T00:00:00Z';
  const FL=(on)=>async(u,o)=>{urls.push(u.split('/rpc/')[1]);const fn=u.split('/rpc/')[1];
   if(fn==='lux_srv_mode_get')return{status:200,ok:true,json:async()=>({ok:true,on,at:AT2,by:'L001'})};return{status:404,ok:false,json:async()=>({})}};
  let T=Date.parse(AT2)+300000;
  let r=await S.pulse(FL(false),s0,T);
  ok(r.ok&&r.legacy===true&&r.on===false&&r.q===0&&r.mq===0&&r.c===0&&S.legacy()===true,'lux_pulse 404 → 옛 lux_srv_mode_get 로 사본 갱신 '+JSON.stringify(r));
  ok(urls.join()==='lux_pulse,lux_srv_mode_get','처음 한 번만 lux_pulse 를 부름: '+urls);
  ok(S.mode(s0).chk===T&&S.mode(s0).on===false&&S.mode(s0).okAt===Date.parse(AT2)+S.OFF_WAIT_MS,'사본이 v:3 으로 바뀜');
  urls.length=0;r=await S.pulse(FL(true),s0,T+1000);ok(r.ok&&r.on===true&&urls.join()==='lux_srv_mode_get','다시는 lux_pulse 를 부르지 않음 '+urls);
  // judgeOk: 15초 안에는 읽지 않고, 15초가 넘으면 lux_srv_mode_get 한 번
  urls.length=0;let j=await S.judgeOk(T+1000+5000,FL(true),s0);ok(!j.ok&&j.why==='on'&&urls.length===0,'15초 안: 읽지 않음');
  j=await S.judgeOk(T+1000+16000,FL(false),s0);ok(j.ok&&urls.join()==='lux_srv_mode_get','15초 넘으면 대체 경로로 한 번 읽고 꺼짐 반영 → ok '+urls);
  urls.length=0;const T2=T+1000+16000+S.OLD_MS+1000;j=await S.judgeOk(T2,async()=>{throw new TypeError('x')},s0);ok(!j.ok&&j.why==='stale','대체 경로에서도 4분 넘게 못 읽으면 stale');
  // pulseLoop: 옛 길이면 60초 이상 간격
  let clk=1000000;const ticks=[];const f3=REC(200,{ok:true,on:false,at:AT2});
  const h=S.pulseLoop(()=>{},{F:f3,st:mem(),doc:null,clock:()=>clk,setI:(fn)=>{ticks.push(fn);return 1},clearI:()=>{}});
  await ticks[0]();const n1=f3.n;clk+=10000;await ticks[0]();clk+=20000;await ticks[0]();ok(f3.n===n1,'옛 길: 60초 안에는 다시 읽지 않음 ('+f3.n+')');
  clk+=40000;await ticks[0]();ok(f3.n===n1+1,'60초가 지나면 한 번 읽음');h.stop();
  // view·rows·cmd 404: 이 페이지에서 다시 부르지 않음
  S.reset();const fa=REC(404,{});let e1=null;try{await S.view(null,fa)}catch(x){e1=x}
  ok(e1&&e1.code==='404'&&/아직 반영되지 않았습니다/.test(e1.message)&&fa.n===1,'view2 404 → 안내 문구');
  let e2=null;try{await S.view(null,fa)}catch(x){e2=x}ok(e2&&e2.code==='404'&&fa.n===1,'view2 는 다시 부르지 않음');
  const fr=REC(404,{});try{await S.rows('pos',0,fr)}catch(x){}try{await S.rows('pos',0,fr)}catch(x){}ok(fr.n===1,'rows 404 도 한 번만');
  const fc=REC(404,{});const cc1=await S.cmd('open',{},fc,undefined,mem());const cc2=await S.cmd('open',{},fc,undefined,mem());ok(!cc1.ok&&cc1.res.err==='404'&&fc.n===1&&!cc2.ok,'cmd 404 도 한 번만');
  S.reset();
  for(const c of['no_push','same','on','wait','none','no_base','seq','ver','linked','taken','adm_row','no_member','grace','limit','merge','member','not_on'])ok(S.err(c)!==S.err('???'),'서버 코드 문구 '+c);
  ok(/3개/.test(S.err('limit',{why:'wait3'}))&&/20개/.test(S.err('limit',{why:'min10'})),'limit: why 별 문구');
  ok(/30초/.test(S.err('grace',{left:29500}))&&/60초/.test(S.err('wait',{left:60000})),'grace·wait: 남은 시간');
  ok(S.err('404')==='서버 기능이 아직 반영되지 않았습니다.','404 문구');
 }
 // ===== 9. 뺀 것 =====
 for(const k of['login','read','tokGet','tokSet','load','change','push','realGet','html','view_old'])ok(S[k]===undefined,'뺌: '+k);
 ok(typeof S.view==='function'&&typeof S.rows==='function'&&typeof S.shadowS==='function','남긴 것');

 console.log(bad?`srv: ${bad}/${n} 실패`:`srv: ${n}개 모두 통과`);process.exit(bad?1:0)})().catch(e=>{console.log('시험 중 오류: '+(e&&e.stack||e));process.exit(1)});
