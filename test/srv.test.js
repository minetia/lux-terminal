// lux_srv.js 시험 — 전환 2단계(서버 장부 보기 + 브라우저 자동매매 멈춤 스위치). 모의 자료만 쓴다.
const S=require('../lux_srv.js');
let bad=0,n=0;const ok=(c,m)=>{n++;if(!c){bad++;console.log('실패: '+m)}};
const mem=()=>{const d={};return{getItem:k=>k in d?d[k]:null,setItem:(k,v)=>{d[k]=String(v)},removeItem:k=>{delete d[k]},d}};

// 1. 기본은 꺼짐, 저장 키는 lux_ 로 시작
let st=mem();
ok(S.KEY==='lux_srv_mode','저장 키 '+S.KEY);
ok(S.on(st)===false,'아무것도 없으면 꺼짐');
ok(S.mode(st).on===false,'mode 기본 꺼짐');

// 2. 켜고 끄기, 누가·언제 남김
S.set(true,1,st,1700000000000);
ok(S.on(st)===true,'켠 뒤 켜짐');
let m=S.mode(st);ok(m.by===1&&m.at===1700000000000,'누가·언제 '+JSON.stringify(m));
S.set(false,1,st,1700000001000);ok(S.on(st)===false,'끈 뒤 꺼짐');
ok(Object.keys(st.d).every(k=>k.startsWith('lux_')),'저장 키는 lux_ 만');

// 3. 망가진 값·엉뚱한 값은 꺼짐으로 본다(켜짐으로 오해하지 않음)
for(const v of['{','null','true','{"on":"yes"}','{"on":1}','[]']){st.setItem(S.KEY,v);ok(S.on(st)===false,'망가진 값은 꺼짐: '+v)}
ok(S.on({getItem:()=>{throw new Error('막힘')}})===false,'저장소를 못 읽어도 꺼짐');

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
 console.log(bad?`srv: ${bad}/${n} 실패`:`srv: ${n}개 모두 통과`);process.exit(bad?1:0)})();
