/* node test/join.test.js — 구글 로그인 승인 대기 화면 쪽(계획서 plan-google-approve §4-2·§6·§7-1·§7-6).
   LuxSrv.join/admJoinList/admJoinOk/admJoinNo 의 모양, 보이는 번호(no/noOf/memberRow), 오류 문구. 네트워크 없음(가짜 fetch). 가짜 메일은 이 파일 안에만 있다. */
const Lux=require('../lux_engine.js');
globalThis.LuxAuth={headers:async()=>({apikey:'PUBKEY',authorization:'Bearer JWT-TEST'})};
const S=require('../lux_srv.js');
let bad=0,n=0;
const ok=(c,m)=>{n++;if(!c){bad++;console.log('실패: '+m)}};
const T=async(m,f)=>{try{await f()}catch(e){n++;bad++;console.log('실패: '+m+' — 예외 '+(e&&e.message||e).toString().slice(0,100))}};
const REC=(status,body)=>{const f=async(u,o)=>{f.n++;f.url=u;f.h=o.headers;f.body=JSON.parse(o.body);return{status,ok:status>=200&&status<300,json:async()=>body}};f.n=0;return f};
const THROWS=async(p,code)=>{try{await p}catch(e){return e&&e.code===code?e:null}return null};
const UID='11111111-2222-3333-4444-555555555555';

(async()=>{
 /* ---- 번호 규칙: memberRow / no / noOf ---- */
 await T('memberRow 있음',()=>{ok(typeof S.memberRow==='function'&&typeof S.no==='function'&&typeof S.noOf==='function'&&S.GNO instanceof RegExp,'memberRow·no·noOf·GNO 내보냄')});
 await T('memberRow(1)',()=>{const r=S.memberRow(1,'새 회원');
  ok(r.id===1001&&r.code==='L1001'&&r.gno==='L01'&&r.name==='새 회원'&&r.off===false&&r.adm===false,'memberRow(1) = id 1001 · code L1001 · gno L01 '+JSON.stringify(r));
  ok(Lux.code(1001)==='L1001','엔진 규칙 code(1001)==="L1001" (memberRow 의 code 와 같음)');
  ok(S.memberRow(99,'x').id===1099&&S.memberRow(99,'x').gno==='L99'&&S.memberRow(99,'x').code===Lux.code(1099),'memberRow(99) = 1099 · L99 · '+Lux.code(1099));
  ok(S.memberRow(7,'').name==='L07','이름이 비면 보이는 번호로 채움: '+S.memberRow(7,'').name);
  ok(S.memberRow(3,'가'.repeat(30)).name.length===20,'이름은 20자까지')});
 await T('memberRow 오류',()=>{for(const bad_ of[0,100,1.5,'1',-1,NaN,null,undefined]){let e=null;try{S.memberRow(bad_,'x')}catch(x){e=x}ok(e&&e.code==='bad_no'&&/L01~L99/.test(e.message),'memberRow('+String(bad_)+') → bad_no · 문구')}});
 await T('진짜 Lux.check',()=>{const A=Lux.seed();ok(Lux.check(A),'seed 는 check 통과(기준)');
  A.members.push(S.memberRow(1,'새 회원'));ok(Lux.check(A),'memberRow(1) 한 줄을 넣어도 check 통과');
  A.members.push(S.memberRow(2,'둘째'));ok(Lux.check(A),'memberRow(2) 도 통과');
  const B=Lux.seed();const r=S.memberRow(1,'새 회원');r.code='L01';B.members.push(r);ok(!Lux.check(B),'code 칸에 L01 을 넣은 장부는 check 실패(이렇게 하면 안 됨)');
  const C=Lux.seed();C.members.push(Object.assign(S.memberRow(1,'x'),{code:'L001'}));ok(!Lux.check(C),'id 1001 에 code L001 도 check 실패');
  const D=Lux.seed();Lux.addMember(D,'옛 방식');const A2=Lux.seed();A2.members.push(S.memberRow(1,'x'));Lux.addMember(A2,'다음');
  ok(Lux.check(A2)&&A2.members.at(-1).id===1002&&A2.members.at(-1).code==='L1002','1001 이 있으면 [회원 추가]는 1002(L1002) — 엔진 그대로')});
 await T('no()',()=>{
  ok(S.no({id:1001,code:'L1001',gno:'L01'})==='L01','no(1001·L01) = L01');
  ok(S.no({id:1099,code:'L1099',gno:'L99'})==='L99','no(1099·L99) = L99');
  ok(S.no({id:1,code:'L001'})==='L001','no(옛 L001) = L001');
  ok(S.no({id:5,code:'L005',gno:'L01'})==='L005','맞지 않는 gno(id 5·L01) → code');
  ok(S.no({id:1001,code:'L1001',gno:'L001'})==='L1001','gno L001 → code');
  ok(S.no({id:1001,code:'L1001',gno:'L1'})==='L1001','gno L1 → code');
  ok(S.no({id:1001,code:'L1001',gno:'L00'})==='L1001','gno L00 → code');
  ok(S.no({id:1002,code:'L1002',gno:'L01'})==='L1002','id 와 gno 숫자가 다르면 → code');
  ok(S.no({id:1001,code:'L1001',gno:'l01'})==='L1001','소문자 gno → code');
  ok(S.no(null)===''&&S.no(undefined)==='','no(null) = 빈 글자')});
 await T('noOf()',()=>{const A=Lux.seed();A.members.push(S.memberRow(1,'새 회원'));
  ok(S.noOf(A,1001)==='L01'&&S.noOf(A,1)==='L001'&&S.noOf(A,2)==='L002','noOf: L01 / L001 / L002 가 섞이지 않음');
  ok(S.noOf(A,77)==='L077','장부에 없는 번호는 L+세 자리: '+S.noOf(A,77));
  ok(S.noOf(null,3)==='L003','장부 없으면 L+세 자리')});
 /* ---- 보내기 모양 ---- */
 S.reset();
 await T('join',async()=>{const f=REC(200,{ok:true,st:'wait',at:'2026-12-23T05:00:00Z',hint:'te…@example.test',new:true});const j=await S.join(f);
  ok(j.st==='wait'&&j.hint==='te…@example.test','join 답');
  ok(/\/rest\/v1\/rpc\/lux_join$/.test(f.url),'주소 lux_join: '+f.url);
  ok(JSON.stringify(f.body)==='{}','join 몸통은 빈 {}');
  ok(f.h.authorization==='Bearer JWT-TEST'&&f.h.apikey==='PUBKEY','구글 토큰 머리글(Bearer)')});
 await T('admJoinList',async()=>{const f=REC(200,{ok:true,rows:[],linked:[],next_gno:1,log:[]});const j=await S.admJoinList(true,f);
  ok(j.ok===true&&/\/lux_adm_join_list$/.test(f.url)&&JSON.stringify(f.body)==='{"p_all":true}'&&f.h.authorization==='Bearer JWT-TEST','admJoinList(true) 몸통·머리글: '+JSON.stringify(f.body));
  const g=REC(200,{ok:true,rows:[]});await S.admJoinList(undefined,g);ok(g.body.p_all===false,'admJoinList() → p_all:false')});
 await T('admJoinOk 새 번호',async()=>{const f=REC(200,{ok:true,member:1001,no:'L01',name:'새 회원',how:'new'});await S.admJoinOk(UID,1,true,'새 회원',f);
  ok(/\/lux_adm_join_ok$/.test(f.url),'주소 lux_adm_join_ok');
  ok(f.body.p_user===UID&&f.body.p_member===1&&f.body.p_new===true&&f.body.p_name==='새 회원'&&Object.keys(f.body).length===4,'몸통 p_user(문자) p_member(숫자) p_new(불) p_name(글): '+JSON.stringify(f.body));
  ok(typeof f.body.p_member==='number'&&typeof f.body.p_new==='boolean','p_member 는 숫자, p_new 는 불');
  ok(f.h.authorization==='Bearer JWT-TEST','Bearer');
  const g=REC(200,{ok:true});await S.admJoinOk(UID,'1',1,'가',g);ok(g.body.p_member===1&&g.body.p_new===true,'문자 "1" → 숫자 1, 참값 → true')});
 await T('admJoinOk 기존 연결',async()=>{const f=REC(200,{ok:true,member:3,how:'link'});await S.admJoinOk(UID,3,false,'무시될 이름',f);
  ok(f.body.p_new===false&&f.body.p_member===3&&f.body.p_name===null,'연결이면 p_new false · p_name null: '+JSON.stringify(f.body))});
 await T('admJoinNo',async()=>{const f=REC(200,{ok:true});await S.admJoinNo(UID,f);
  ok(/\/lux_adm_join_no$/.test(f.url)&&JSON.stringify(f.body)==='{"p_user":"'+UID+'"}'&&f.h.authorization==='Bearer JWT-TEST','admJoinNo 주소·몸통·머리글')});
 /* ---- 오류 ---- */
 await T('404',async()=>{S.reset();const f=REC(404,{message:'x'});const e=await THROWS(S.join(f),'404');ok(!!e&&/아직 반영/.test(e.message),'404 → code "404" + 문구');
  const e2=await THROWS(S.join(f),'404');ok(!!e2&&f.n===1,'같은 페이지에서 404 뒤에는 다시 부르지 않음(요청 '+f.n+'번)');
  const g=REC(404,{});ok(!!(await THROWS(S.admJoinList(false,g),'404')),'admJoinList 404 도 code 404');ok(!!(await THROWS(S.admJoinOk(UID,1,true,'x',REC(404,{})),'404')),'admJoinOk 404');ok(!!(await THROWS(S.admJoinNo(UID,REC(404,{})),'404')),'admJoinNo 404');S.reset()});
 const MSG={id_used:/이미 있습니다/,done:/이미 승인/,no_req:/찾지 못/,no_ledger:/장부/,full:/가득/,provider:/구글 계정으로만/,bad_no:/L01~L99/,no_full:/다 썼습니다/,taken:/이미 다른 계정/,linked:/이미 다른 회원/,adm_row:/관리자 연결/,no_member:/그런 회원이 없/,corp_low:/회사 지갑 LUX가 모자라/,member_off:/정지된 회원에는/};
 for(const[c,re] of Object.entries(MSG))await T('오류 '+c,async()=>{S.reset();const f=REC(200,{ok:false,err:c});const e=await THROWS(S.admJoinOk(UID,1,true,'x',f),c);ok(!!e&&re.test(e.message)&&re.test(S.err(c)),'ok:false err='+c+' → code 그대로 + 문구 '+(e&&e.message))});
 await T('http 오류',async()=>{S.reset();const e=await THROWS(S.join(REC(500,{})),'http');ok(!!e,'500 → code http');
  const e2=await THROWS(S.join(async()=>{throw new TypeError('Failed to fetch')}),'net');ok(!!e2,'끊김 → code net')});
 await T('구글 세션 없음',async()=>{S.reset();const keep=globalThis.LuxAuth;globalThis.LuxAuth={headers:async()=>{const e=new Error('x');e.code='auth';throw e}};
  try{const f=REC(200,{ok:true});const e=await THROWS(S.join(f),'auth');ok(!!e&&f.n===0,'토큰 없으면 서버를 부르지 않고 code auth')}finally{globalThis.LuxAuth=keep}});
 /* ---- lux_auth.me() 가 보이는 번호(no)를 넘김 (계획서 §4-2) ---- */
 await T('LuxAuth.me no',async()=>{const mk=()=>{const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
  const keepL=globalThis.localStorage,keepS=globalThis.sessionStorage;globalThis.localStorage=mk();globalThis.sessionStorage=mk();
  try{localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:'a.b.c',rt:'rt',exp:Date.now()+3600e3,uid:'u1',aal:'aal1'}));
   const A=require('../lux_auth.js'),res=b=>async()=>({ok:true,status:200,json:async()=>b});
   let v=await A.me(res({ok:true,member:{id:1001,code:'L1001',no:'L01',name:'새 회원'},adm:false,aal:'aal1'}),{force:true});
   ok(v.ok&&v.member&&v.member.id===1001&&v.member.code==='L1001'&&v.member.no==='L01','me().member.no = L01 (code 는 L1001 그대로)');
   v=await A.me(res({ok:true,member:{id:2,code:'L002',name:'둘'},adm:false}),{force:true});ok(v.member&&v.member.no==='L002','서버가 no 를 안 주면 code 로 채움: '+(v.member&&v.member.no))}
  finally{globalThis.localStorage=keepL;globalThis.sessionStorage=keepS}});
 await T('내보내기',()=>{for(const k of['join','admJoinList','admJoinOk','admJoinNo','GNO','no','noOf','memberRow'])ok(k in S,'내보냄: '+k)});
 console.log(bad?('join.test: '+n+'건 중 실패 '+bad):('join.test: '+n+'건 전체 통과'));process.exit(bad?1:0);
})();
