// lux_srv.js 시험 — 전환 2단계(서버 장부 보기 + 브라우저 자동매매 멈춤 스위치). 모의 자료만 쓴다.
const S=require('../lux_srv.js');
let bad=0,n=0;const ok=(c,m)=>{n++;if(!c){bad++;console.log('실패: '+m)}};
const mem=()=>{const d={};return{getItem:k=>k in d?d[k]:null,setItem:(k,v)=>{d[k]=String(v)},removeItem:k=>{delete d[k]},d}};

// 1. 기본은 꺼짐, 저장 키는 lux_ 로 시작. 스위치는 서버 값의 '사본'이다
let st=mem();
ok(S.KEY==='lux_srv_mode','저장 키 '+S.KEY);
ok(S.on(st)===false,'아무것도 없으면 꺼짐');
ok(S.mode(st).on===false&&S.mode(st).seen===false,'mode 기본 꺼짐, 서버 값 본 적 없음');

// 2. 20727cc 의 브라우저 혼자 켠 값(v:1)은 따르지 않는다 → 꺼짐
st.setItem(S.KEY,JSON.stringify({v:1,on:true,at:1,by:1}));ok(S.on(st)===false,'옛 브라우저 값(v1)은 무시');

// 3. 망가진 값·엉뚱한 값은 꺼짐
for(const v of['{','null','true','{"v":2,"on":"yes"}','{"v":2,"on":1}','[]']){st.setItem(S.KEY,v);ok(S.on(st)===false,'망가진 값은 꺼짐: '+v)}
ok(S.on({getItem:()=>{throw new Error('막힘')}})===false,'저장소를 못 읽어도 꺼짐');

// 3a. 서버 값 따르기(sync): 켜짐을 읽으면 켜짐, 서버에 못 닿으면 마지막 값 유지
const R=(status,body)=>async()=>({status,ok:status===200,json:async()=>body});
(async()=>{
 st=mem();
 let r=await S.sync(R(200,{ok:true,on:true,at:'2026-12-22T15:00:00Z',by:'L001'}),st,1000);
 ok(r.ok&&r.on===true&&S.on(st)===true,'서버 켜짐 → 켜짐');
 ok(S.mode(st).by==='L001'&&S.mode(st).chk===1000&&S.mode(st).seen===true,'누가·읽은 때 '+JSON.stringify(S.mode(st)));
 r=await S.sync(async()=>{throw new TypeError('Failed to fetch')},st,2000);
 ok(!r.ok&&r.code==='net'&&S.on(st)===true,'못 닿으면 켜짐 그대로 유지');
 r=await S.sync(R(404,{}),st,3000);
 ok(!r.ok&&r.code==='404'&&S.on(st)===true,'404 여도 마지막 값 유지');
 r=await S.sync(R(500,{}),st,3500);ok(!r.ok&&S.on(st)===true,'500 여도 유지');
 r=await S.sync(R(200,{ok:true,on:false,at:'2026-12-22T15:10:00Z',by:'L001'}),st,4000);
 ok(r.ok&&S.on(st)===false,'서버 꺼짐 → 꺼짐');
 ok(Object.keys(st.d).every(k=>k.startsWith('lux_')),'저장 키는 lux_ 만');
 // 3b. 한 번도 못 읽었으면 꺼짐(서버는 아직 섀도 장부만 쓴다)
 const st2=mem();r=await S.sync(async()=>{throw new TypeError('x')},st2,1);ok(S.on(st2)===false&&S.mode(st2).seen===false,'못 읽은 적만 있으면 꺼짐');
 // 3c. 오래 못 읽었는지(stale): 마지막으로 읽은 지 10분 넘으면 true
 ok(S.stale(st,4000+S.STALE_MS+1)===true&&S.stale(st,4000+1000)===false,'오래 못 읽음 판단');
 // 3d. 바꾸기(change): 비밀값은 보내기만 하고 어디에도 남기지 않음, 성공하면 사본도 바뀜
 let sent=null;const F2=(b)=>async(u,o)=>{sent={u,b:JSON.parse(o.body)};return{status:200,ok:true,json:async()=>b}};
 r=await S.change(true,'L001','gate-value-xyz',F2({ok:true,on:true,at:'2026-12-22T15:20:00Z',by:'L001'}),st,5000);
 ok(r.ok&&S.on(st)===true&&/lux_srv_mode_set/.test(sent.u)&&sent.b.p_on===true&&sent.b.p_by==='L001','켜기 보냄 '+JSON.stringify(Object.keys(sent.b)));
 ok(!JSON.stringify(st.d).includes('gate-value-xyz'),'비밀값은 저장 안 함');
 let e=null;try{await S.change(false,'L001','wrong-gate',F2({ok:false,err:'gate'}),st,6000)}catch(x){e=x}
 ok(e&&e.code==='gate'&&S.on(st)===true,'틀린 비밀값 → 안 바뀜');
 e=null;try{await S.change(false,'L001','gate-value-xyz',R(404,{}),st,6000)}catch(x){e=x}
 ok(e&&e.code==='404'&&/아직/.test(e.message),'서버 함수 없음 → 안내');
 ok(S.POLL_MS<=120000&&S.GRACE_MS>S.POLL_MS,'러너 유예 > 브라우저 확인 간격');
 done1=true;fin()})();
let done1=false,done2=false,done3=false;function fin(){if(!(done1&&done2&&done3))return;console.log(bad?`srv: ${bad}/${n} 실패`:`srv: ${n}개 모두 통과`);process.exit(bad?1:0)}

// 4. 서버 응답 정리
const now=Date.parse('2026-12-22T14:00:00Z');
const j={ok:true,at:'2026-12-22T13:59:00Z',now:'2026-12-22T14:00:00Z',ver:58,member:{id:1,code:'L001',name:'시험 회원 1'},fut_on:true,max_lev:20,fut_bal:'14079507461',
 pos:[{id:13,side:-1,ep:88123450000,qty:1,margin:1000000000,lev:20,liq:92000000000,st:'open',auto:1,tf:'15m'},
      {id:12,side:-1,ep:88500000000,cpx:88100000000,pnl:90000000,feeIn:9700000,feeOut:9600000,lev:20,st:'closed',why:'익절',auto:1},
      {id:11,side:1,ep:88000000000,cpx:87700000000,pnl:-68000000,feeIn:9700000,feeOut:9600000,lev:20,st:'liq',why:'<b>강제</b>'}],
 fauto:{preset:'srv_stk',on:true,mg:'1000',lev:'20',tp:'3',sl:'3',at:'2026-12-22T13:02:14Z'}};
let v=S.view(j);
ok(v.ago===1&&v.stale===false,'갱신 1분 전 '+v.ago);
ok(v.open.length===1&&v.closed.length===2,'열림 1 · 닫힘 2');
ok(v.closed[0].net===90000000-9700000-9600000,'순손익 = 손익−수수료 '+v.closed[0].net);
ok(v.bal===14079507461,'잔고 숫자로');
ok(S.view(Object.assign({},j,{at:'2026-12-22T13:55:00Z'})).stale===true,'5분 전이면 늦음');

// 5. 화면 글: 이스케이프, 읽기 전용 표시, 주문 단추 없음
const E=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const U=x=>String(Math.round(Number(x)/1e6));
const h=S.html(v,{E,U});
ok(!h.includes('<b>강제</b>')&&h.includes('&lt;b&gt;강제'),'서버 글은 이스케이프');
ok(h.includes('읽기 전용'),'읽기 전용이라고 적음');
ok(!/<button|<input|<form/.test(h),'바꾸는 단추·입력 없음');
ok(h.includes('srv_stk')&&h.includes('F#13'),'설정·열린 포지션 보임');
ok(!/실거래/.test(h),'금지어 없음');

// 6. 오류 문구
ok(/비밀번호/.test(S.err('pin'))&&/막혔/.test(S.err('locked'))&&/아직/.test(S.err('no_shadow')),'오류 문구');
ok(S.err('???').length>0,'모르는 오류도 문구');

// 7. 불러오기: 404 · pin · 성공, 보낸 값에는 확인값만
(async()=>{
 let sent=null;const F=(st,b)=>async(u,o)=>{sent=JSON.parse(o.body);return{status:st,ok:st===200,json:async()=>b}};
 let e=null;try{await S.load(1,'a'.repeat(64),F(404,{}))}catch(x){e=x}
 ok(e&&/아직/.test(e.message),'404 → 아직 없음');
 e=null;try{await S.load(1,'a'.repeat(64),F(200,{ok:false,err:'pin'}))}catch(x){e=x}
 ok(e&&e.code==='pin','틀린 비밀번호 → code pin');
 e=null;try{await S.load(1,'a'.repeat(64),async()=>{throw new TypeError('Failed to fetch')})}catch(x){e=x}
 ok(e&&e.code==='net'&&/닿지/.test(e.message),'연결 실패 → 한글 문구');
 const r=await S.load(1,'a'.repeat(64),F(200,j));
 ok(r.ok&&sent.p_member===1&&sent.p_hash.length===64&&Object.keys(sent).length===2,'보낸 값 '+JSON.stringify(Object.keys(sent)));
 done2=true;fin()})();

// 8. lux_13 서버 로그인·진짜 장부 읽기 (2026-12-23)
(async()=>{
 const ses=mem();let sent=null,url=null;const F=(st,b)=>async(u,o)=>{url=u;sent=JSON.parse(o.body);return{status:st,ok:st===200,json:async()=>b}};
 const TK='ab'.repeat(24),EXP=new Date(Date.now()+3600e3).toISOString();
 let e=null;try{await S.login(1,'a'.repeat(64),F(404,{}),ses)}catch(x){e=x}
 ok(e&&e.code==='404','lux_13 없음 → code 404 (옛 길로)');
 e=null;try{await S.login(1,'a'.repeat(64),F(200,{ok:false,err:'locked'}),ses)}catch(x){e=x}
 ok(e&&e.code==='locked'&&/막혔/.test(e.message),'잠김 문구');
 const t=await S.login(1,'a'.repeat(64),F(200,{ok:true,tok:TK,exp:EXP,led:1}),ses);
 ok(/lux_login_srv$/.test(url)&&sent.p_member===1&&Object.keys(sent).length===2,'로그인 보낸 값 '+JSON.stringify(Object.keys(sent)));
 ok(S.TOK==='lux_srv_tok'&&S.TOK.startsWith('lux_'),'token 저장 키 lux_');
 ok(t.t===TK&&S.tokGet(ses).t===TK,'token 은 sessionStorage 에');
 ok(!ses.d[S.TOK].includes('a'.repeat(64)),'비밀번호 확인값은 저장하지 않음');
 ok(S.tokGet(ses,Date.now()+7200e3)===null,'만료된 token 은 안 씀');
 const J={ok:true,sig:'s1',now:'2026-12-23T01:00:00Z',at:'2026-12-23T00:59:30Z',ver:9,ran:'2026-12-23T00:59:40Z',member:{id:1,code:'L001'},fut_on:true,max_lev:20,fee_bp:55,
  fut_bal:5e9,spot_bal:1e9,fauto:{preset:'srv',on:true,mg:'100',lev:'20',tp:'',sl:'3'},dec:[{at:'2026-12-23T00:45:01Z',act:'enter',side:1,why:'<b>x</b>'}],
  pos:[{id:7,who:1,st:'open',side:1,lev:20,ep:1e11,qty:1e6,margin:5e8,liq:9.5e10,auto:true},{id:6,who:1,st:'closed',side:-1,lev:20,pnl:1e8,feeIn:1e6,feeOut:1e6,why:'익절'}]};
 const a=await S.read(t,null,F(200,J),ses);
 ok(/lux_view$/.test(url)&&sent.p_tok===TK&&sent.p_sig===null&&a.same===false&&a.ver===9,'처음 읽기는 sig 없이');
 const b=await S.read(t,a,F(200,{ok:true,same:true,sig:'s1',now:'2026-12-23T01:01:00Z',at:'2026-12-23T01:00:30Z',ver:10,ran:'x'}),ses);
 ok(sent.p_sig==='s1'&&b.same===true&&b.ver===10&&b.pos.length===2&&b.fut_bal===5e9,'같으면 짧은 답 → 지난 값 + 새 시각');
 e=null;try{await S.read(t,a,F(200,{ok:false,err:'tok'}),ses)}catch(x){e=x}
 ok(e&&e.code==='tok'&&S.tokGet(ses)===null,'token 끝남 → 지우고 다시 로그인');
 const h=S.html2(J,{E:x=>String(x).replace(/</g,'&lt;'),U:x=>String(Math.round(x)),up:p=>2.5e7,got:Date.now()-5000,now:Date.parse('2026-12-23T01:00:00Z')});
 ok(/sv-up/.test(h)&&/\+25000000/.test(h)&&/\+5\.00%/.test(h),'미실현손익·ROE 표시');
 ok(/러너 20초 전/.test(h)&&/서버 값 \d+초 전 받음/.test(h),'서버 값·러너 몇 초 전');
 ok(!h.includes('<b>x</b>')&&/진입/.test(h),'판단 기록 글 이스케이프');
 ok(!/<button|<input/.test(h),'읽기 전용(단추·입력 없음)');
 const h2=S.html2(J,{E:String,U:String,up:()=>null});ok(/시세 없음/.test(h2),'시세 없으면 시세 없음');
 let pe=null;try{await S.push('g'.repeat(10),{v:1},null,false,null,F(200,{ok:false,err:'exists',ver:3}))}catch(x){pe=x}
 ok(pe&&pe.code==='exists','이미 있음 → code exists');
 const pr=await S.push('g'.repeat(10),{v:1},'L001',true,3,F(200,{ok:true,ver:4,bytes:100}));
 ok(/lux_ledger_push$/.test(url)&&sent.p_force===true&&sent.p_ver===3&&pr.ver===4,'덮기는 force+ver 를 보냄');
 pe=null;try{await S.push('g'.repeat(10),{v:1},null,false,null,F(200,{ok:false,err:'on'}))}catch(x){pe=x}
 ok(pe&&/끄세요/.test(pe.message),'켜짐이면 거절 문구');
 const rg=await S.realGet('g'.repeat(10),F(200,{ok:true,none:true}));ok(rg.none&&sent.p_full===false,'id 1 보기는 장부 통째 안 받음');
 pe=null;try{await S.change(true,'L001','g'.repeat(10),F(200,{ok:false,err:'no_real'}),mem())}catch(x){pe=x}
 ok(pe&&/올리기/.test(pe.message),'id 1 없이 켜기 → 올리기 먼저 문구');
 done3=true;fin()})();
