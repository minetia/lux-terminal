/* node test/auth.test.js — 구글 로그인(LuxAuth) 시험 A-1~A-4. 네트워크 없음: fetch·저장소·주소를 모두 흉내 낸다 */
const mk=()=>{const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m}};
global.localStorage=mk();global.sessionStorage=mk();localStorage.setItem('coingo-plan-v1','다른 사이트 자료');
const NAV=[];global.history={replaceState:(a,b,u)=>NAV.push(['replace',String(u)])};
global.location={origin:'https://minetia.github.io',pathname:'/lux-terminal/login.html',search:'',hash:'',assign:u=>NAV.push(['assign',String(u)])};
/* console에 토큰이 나가는지 보려고 모든 출력을 모은다 */
const OUT=[];for(const k of ['log','warn','error','info','debug']){const o=console[k].bind(console);console[k]=(...a)=>{OUT.push(a.map(String).join(' '));if(k==='log')o(...a)}}
let A;try{A=require('../lux_auth.js')}catch(e){console.log('실패: lux_auth.js 를 불러오지 못함 —',e.code||e.message);process.exit(1)}
let bad=0;const T=(c,m)=>{if(!c){bad++;console.log('실패:',m)}else console.log('  통과:',m)};
const b64u=s=>Buffer.from(s).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const jwt=(o)=>b64u(JSON.stringify({alg:'HS256',typ:'JWT'}))+'.'+b64u(JSON.stringify(o))+'.c2ln';
const AT1=jwt({sub:'u-1',aal:'aal1',exp:9e9}),AT2=jwt({sub:'u-1',aal:'aal2',exp:9e9}),RT1='rt-one-xyz',RT2='rt-two-xyz';
const res=(st,j)=>({ok:st>=200&&st<300,status:st,json:async()=>j});
const crypto=require('crypto');
(async()=>{
 /* ---- A-1 pkcePair ---- */
 console.log('A-1 pkcePair');
 {const p=await A.pkcePair();
  T(typeof p.verifier==='string'&&p.verifier.length>=43&&p.verifier.length<=128,'verifier 길이 43~128 ('+p.verifier.length+')');
  T(/^[A-Za-z0-9\-._~]+$/.test(p.verifier),'verifier 는 RFC 7636 글자만');
  T(/^[A-Za-z0-9_-]{43}$/.test(p.challenge),'challenge 는 base64url 43자(= 없음)');
  const want=crypto.createHash('sha256').update(p.verifier).digest('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  T(p.challenge===want,'challenge = base64url(sha256(verifier))');
  const q=await A.pkcePair();T(q.verifier!==p.verifier,'부를 때마다 다른 verifier')}
 /* start: sessionStorage lux_auth_pkce 와 최상위 이동 주소 */
 {NAV.length=0;await A.start({next:'bot.html'});const pk=JSON.parse(sessionStorage.getItem('lux_auth_pkce'));
  T(pk&&pk.v===1&&pk.ver&&pk.st&&pk.at>0&&pk.next==='bot.html','start: lux_auth_pkce={v,ver,st,at,next}');
  const u=NAV.find(x=>x[0]==='assign');T(!!u,'start: location.assign 으로 최상위 이동');
  const U=new URL(u[1]);T(U.origin==='https://bkhnpuymukgsdkbhtnlm.supabase.co'&&U.pathname==='/auth/v1/authorize','start: supabase authorize 로 감');
  T(U.searchParams.get('provider')==='google'&&U.searchParams.get('code_challenge_method')==='s256','start: provider=google, s256');
  T(U.searchParams.get('redirect_to')==='https://minetia.github.io/lux-terminal/login.html','start: redirect_to = login.html(주소 그대로, query 없음)');
  const ch=crypto.createHash('sha256').update(pk.ver).digest('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  T(U.searchParams.get('code_challenge')===ch,'start: 주소의 challenge 가 저장한 verifier 와 짝');
  T(!u[1].includes(pk.ver),'start: verifier 는 주소에 안 나감');
  await A.start({next:'https://evil.example/x'});T(JSON.parse(sessionStorage.getItem('lux_auth_pkce')).next==='main.html','start: 바깥 next 는 main.html 로 바꿈')}
 /* ---- A-2 finish ---- */
 console.log('A-2 finish');
 {const pk=JSON.parse(sessionStorage.getItem('lux_auth_pkce'));NAV.length=0;const calls=[];
  const F=async(url,o)=>{calls.push([url,o]);return res(200,{access_token:AT1,refresh_token:RT1,expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'u-1'}})};
  const loc={origin:'https://minetia.github.io',pathname:'/lux-terminal/login.html',search:'?code=abc-123',hash:''};
  const r=await A.finish(loc,F);
  T(r.ok===true&&r.uid==='u-1','finish 성공 → {ok,uid}');
  T(calls.length===1&&calls[0][0]==='https://bkhnpuymukgsdkbhtnlm.supabase.co/auth/v1/token?grant_type=pkce','POST /auth/v1/token?grant_type=pkce');
  const body=JSON.parse(calls[0][1].body);T(calls[0][1].method==='POST'&&body.auth_code==='abc-123'&&body.code_verifier===pk.ver,'본문 {auth_code, code_verifier}');
  T(calls[0][1].headers.apikey&&calls[0][1].headers.apikey.startsWith('sb_publishable_'),'헤더 apikey = 공개 키');
  const s=JSON.parse(localStorage.getItem('lux_auth_v1'));
  T(s&&s.v===1&&s.at===AT1&&s.rt===RT1&&s.uid==='u-1'&&s.aal==='aal1'&&s.exp>Date.now(),'lux_auth_v1={v,at,rt,exp(ms),uid,aal}');
  T(sessionStorage.getItem('lux_auth_pkce')===null,'pkce 지움');
  T(NAV.some(x=>x[0]==='replace'&&x[1]==='/lux-terminal/login.html'),'주소의 code 지움(history.replaceState)');
  const ss=A.session();T(ss&&ss.uid==='u-1'&&ss.aal==='aal1'&&ss.exp===s.exp,'session() 네트워크 없이 읽음');
  /* 같은 code 다시 → pkce 없음 */
  const r2=await A.finish(loc,async()=>{throw new Error('부르면 안 됨')});T(r2.ok===false&&r2.code==='pkce','pkce 없음 → pkce (fetch 안 함)')}
 {const r=await A.finish({pathname:'/x/login.html',search:'',hash:''},async()=>{throw 0});T(r.ok===false&&r.code==='no_code','code 없음 → no_code')}
 {sessionStorage.setItem('lux_auth_pkce',JSON.stringify({v:1,ver:'a'.repeat(43),st:'s',at:Date.now(),next:'main.html'}));
  const r=await A.finish({pathname:'/x/login.html',search:'?error=access_denied&error_description=no',hash:''},async()=>{throw 0});
  T(r.ok===false&&r.code==='denied','?error= → denied');T(sessionStorage.getItem('lux_auth_pkce')===null,'denied 뒤 pkce 지움')}
 {sessionStorage.setItem('lux_auth_pkce',JSON.stringify({v:1,st:'s',at:Date.now()}));
  const r=await A.finish({pathname:'/x/login.html',search:'?code=z',hash:''},async()=>{throw 0});T(r.ok===false&&r.code==='pkce','verifier 없음 → pkce')}
 {sessionStorage.setItem('lux_auth_pkce',JSON.stringify({v:1,ver:'a'.repeat(43),at:Date.now()}));
  const r=await A.finish({pathname:'/x/login.html',search:'?code=z',hash:''},async()=>{throw 0});T(r.ok===false&&r.code==='pkce','state 없음 → pkce')}
 {sessionStorage.setItem('lux_auth_pkce',JSON.stringify({v:1,ver:'a'.repeat(43),st:'s',at:Date.now()-11*60000}));
  const r=await A.finish({pathname:'/x/login.html',search:'?code=z',hash:''},async()=>{throw 0});T(r.ok===false&&r.code==='state','10분 넘은 pkce → state')}
 {sessionStorage.setItem('lux_auth_pkce',JSON.stringify({v:1,ver:'a'.repeat(43),st:'s',at:Date.now()}));
  const r=await A.finish({pathname:'/x/login.html',search:'?code=z',hash:''},async()=>res(400,{error:'invalid_grant',error_description:'bad '+AT1}));T(r.ok===false&&r.code==='http','교환 400 → http');
  T(!JSON.stringify(r).includes(AT1),'오류 결과에 서버 글(토큰 모양) 안 담음')}
 {sessionStorage.setItem('lux_auth_pkce',JSON.stringify({v:1,ver:'a'.repeat(43),st:'s',at:Date.now()}));
  const r=await A.finish({pathname:'/x/login.html',search:'?code=z',hash:''},async()=>{throw new TypeError('fail')});T(r.ok===false&&r.code==='net','교환 끊김 → net')}
 /* ---- A-3 token / refresh ---- */
 console.log('A-3 token');
 {const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+3600e3,uid:'u-1',aal:'aal1'}));
  let n=0;const F=async()=>{n++;return res(200,{})};T(await A.token(F,now)===AT1&&n===0,'많이 남음 → refresh 안 함')}
 {const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+30e3,uid:'u-1',aal:'aal1'}));
  let n=0,body=null,url=null;const F=async(u,o)=>{n++;url=u;body=JSON.parse(o.body);await new Promise(r=>setTimeout(r,20));return res(200,{access_token:AT2,refresh_token:RT2,expires_in:3600,user:{id:'u-1'}})};
  const [a,b]=await Promise.all([A.token(F,now),A.token(F,now)]);
  T(n===1,'30초 남음 + 동시 두 번 → fetch 1번 ('+n+')');
  T(a===AT2&&b===AT2,'둘 다 새 토큰');
  T(url==='https://bkhnpuymukgsdkbhtnlm.supabase.co/auth/v1/token?grant_type=refresh_token'&&body.refresh_token===RT1,'POST grant_type=refresh_token {refresh_token}');
  const s=JSON.parse(localStorage.getItem('lux_auth_v1'));T(s.rt===RT2&&s.at===AT2&&s.aal==='aal2','새 값 저장(aal 도 새로 읽음)');
  T(await A.token(F,now)===AT2&&n===1,'다음 부름은 새 값 그대로')}
 {/* 잠금을 얻고 나니 다른 탭이 이미 바꿔 둔 경우: 다시 읽어 쓰지 않음 */
  const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+30e3,uid:'u-1',aal:'aal1'}));
  const real=global.navigator&&global.navigator.locks;
  const fake={request:async(name,fn)=>{T(name==='lux_auth_refresh','잠금 이름 lux_auth_refresh');localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT2,rt:RT2,exp:now+3600e3,uid:'u-1',aal:'aal1'}));return fn()}};
  Object.defineProperty(globalThis,'navigator',{value:{locks:fake},configurable:true,writable:true});
  let n=0;const t=await A.token(async()=>{n++;return res(200,{})},now);T(t===AT2&&n===0,'잠금 뒤 다시 읽어 이미 새것이면 refresh 안 함(rotation 재사용 피함)');
  Object.defineProperty(globalThis,'navigator',{value:{locks:real},configurable:true,writable:true})}
 {/* locks 가 없을 때: 메모리 promise 로 하나만 */
  const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+10e3,uid:'u-1',aal:'aal1'}));
  const keep=globalThis.navigator;Object.defineProperty(globalThis,'navigator',{value:undefined,configurable:true,writable:true});
  let n=0;const F=async()=>{n++;await new Promise(r=>setTimeout(r,10));return res(200,{access_token:AT1,refresh_token:'rt-3',expires_in:3600})};
  const r=await Promise.all([A.token(F,now),A.token(F,now),A.token(F,now)]);T(n===1&&r.every(x=>x===AT1),'locks 없음 → 메모리 promise 로 fetch 1번');
  Object.defineProperty(globalThis,'navigator',{value:keep,configurable:true,writable:true})}
 {const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+10e3,uid:'u-1',aal:'aal1'}));
  const t=await A.token(async()=>res(400,{error:'invalid_grant',error_description:'Invalid Refresh Token'}),now);
  T(t===null,'invalid_grant → null');T(localStorage.getItem('lux_auth_v1')===null,'invalid_grant → lux_auth_v1 지움');T(A.session()===null,'session() 도 null')}
 {const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+10e3,uid:'u-1',aal:'aal1'}));
  const t=await A.token(async()=>{throw new TypeError('net')},now);T(t===AT1,'끊김: 아직 안 끝난 토큰은 그대로 씀');T(localStorage.getItem('lux_auth_v1')!==null,'끊김: 세션 지우지 않음');
  const t2=await A.token(async()=>{throw new TypeError('net')},now+20e3);T(t2===null&&localStorage.getItem('lux_auth_v1')!==null,'끊김+만료: null, 세션은 남김(다음에 다시)')}
 {localStorage.removeItem('lux_auth_v1');T(await A.token(async()=>{throw 0})===null,'세션 없음 → null');
  let e=null;try{await A.headers(async()=>{throw 0})}catch(x){e=x}T(e&&e.code==='auth','headers: 세션 없음 → Error code auth');
  T(e&&!/eyJ/.test(e.message),'오류 글에 토큰 없음')}
 {const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+3600e3,uid:'u-1',aal:'aal1'}));
  const h=await A.headers(async()=>{throw 0});T(h.authorization==='Bearer '+AT1&&h.apikey.startsWith('sb_publishable_'),'headers {apikey, authorization}')}
 /* ---- A-4 aalOf / needAal2 / me / 저장 키 / 새는 곳 ---- */
 console.log('A-4 aal·me·키');
 T(A.aalOf(AT1)==='aal1'&&A.aalOf(AT2)==='aal2','aalOf aal1·aal2');
 T(A.aalOf('x.y.z')===null&&A.aalOf('')===null&&A.aalOf(null)===null&&A.aalOf(jwt({sub:'a'}))===null,'aalOf 망가진 값 → null');
 {const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+3600e3,uid:'u-1',aal:'aal1'}));
  let n=0,seen=null;const F=async(u,o)=>{n++;seen=[u,o];return res(200,{ok:true,member:{id:3,code:'L003',name:'주군'},adm:true,aal:'aal1',need_aal2:true})};
  const m=await A.me(F,{force:true});
  T(seen[0]==='https://bkhnpuymukgsdkbhtnlm.supabase.co/rest/v1/rpc/lux_me'&&seen[1].headers.authorization==='Bearer '+AT1,'me → rpc/lux_me (Bearer)');
  T(m.ok&&m.member.id===3&&m.adm===true&&m.needAal2===true&&m.aal==='aal1','me: needAal2 (TOTP 등록 + aal1)');
  await A.me(F);T(n===1,'me 60초 캐시');await A.me(F,{force:true});T(n===2,'force 면 다시 부름');
  const m2=await A.me(async()=>res(200,{ok:true,member:null,adm:false,aal:'aal1',need_aal2:false}),{force:true});T(m2.ok&&m2.member===null&&!m2.adm,'member 없음 → member null');
  const m3=await A.me(async()=>{throw new TypeError('x')},{force:true});T(m3.ok===false&&m3.code==='net'&&m3.adm===false,'me 끊김 → ok:false code net, adm 거짓');
  const m4=await A.me(async()=>res(404,{}),{force:true});T(m4.ok===false&&m4.code==='http'&&m4.adm===false,'me 404 → http');}
 {/* MFA: challenge → verify → aal2 토큰으로 바꿈 */
  const now=Date.now();localStorage.setItem('lux_auth_v1',JSON.stringify({v:1,at:AT1,rt:RT1,exp:now+3600e3,uid:'u-1',aal:'aal1'}));
  const C=[];const F=async(u,o)=>{C.push([u,o&&o.method,o&&o.body]);
   if(u.endsWith('/auth/v1/user'))return res(200,{id:'u-1',factors:[{id:'f-1',factor_type:'totp',status:'verified'},{id:'f-2',factor_type:'phone',status:'verified'}]});
   if(u.endsWith('/challenge'))return res(200,{id:'ch-1',expires_at:1});
   if(u.endsWith('/verify')){const b=JSON.parse(o.body);return b.code==='123456'?res(200,{access_token:AT2,refresh_token:RT2,expires_in:3600,user:{id:'u-1'}}):res(422,{code:'mfa_verification_failed',msg:'Invalid TOTP code entered'})}
   if(u.endsWith('/auth/v1/factors'))return res(200,{id:'f-9',type:'totp',totp:{qr_code:'data:image/svg+xml;utf-8,<svg/>',secret:'SEKRIT',uri:'otpauth://x'}});
   return res(404,{})};
  const fs=await A.factors(F);T(fs.length===1&&fs[0].id==='f-1'&&fs[0].type==='totp'&&fs[0].status==='verified','factors: totp 만');
  const bad1=await A.mfaVerify('f-1','000000',F);T(bad1.ok===false&&bad1.code==='bad','mfaVerify 틀림 → bad');
  T(JSON.parse(localStorage.getItem('lux_auth_v1')).aal==='aal1','틀리면 세션 그대로');
  const ok=await A.mfaVerify('f-1','123456',F);T(ok.ok===true,'mfaVerify 맞음');
  const s=JSON.parse(localStorage.getItem('lux_auth_v1'));T(s.at===AT2&&s.rt===RT2&&s.aal==='aal2','verify 뒤 aal2 토큰으로 바꿈');
  T(C.some(c=>c[0].endsWith('/auth/v1/factors/f-1/challenge')&&c[1]==='POST')&&C.some(c=>c[0].endsWith('/auth/v1/factors/f-1/verify')&&JSON.parse(c[2]).challenge_id==='ch-1'),'challenge → verify {challenge_id, code}');
  const bf=await A.mfaVerify('f-1','12a',F);T(bf.ok===false&&bf.code==='bad','6자리 숫자 아님 → bad');
  const en=await A.enroll(F);T(en.id==='f-9'&&en.qr.startsWith('data:image/svg+xml')&&!('secret' in en),'enroll → {id, qr}, 비밀 문자열은 돌려주지 않음');
  const ev=await A.enrollVerify('f-9','123456',F);T(ev.ok===true,'enrollVerify');
  const enb=C.find(c=>c[0].endsWith('/auth/v1/factors')&&c[1]==='POST');T(enb&&JSON.parse(enb[2]).factor_type==='totp'&&JSON.parse(enb[2]).friendly_name==='lux','enroll 본문 {factor_type:totp, friendly_name:lux}')}
 {/* 나가기 */
  const C=[];await A.signOut(async(u,o)=>{C.push([u,o]);return res(204,null)});
  T(C.length===1&&C[0][0]==='https://bkhnpuymukgsdkbhtnlm.supabase.co/auth/v1/logout?scope=local','signOut → logout?scope=local');
  T(localStorage.getItem('lux_auth_v1')===null&&A.session()===null,'signOut 뒤 lux_auth_v1 지움');
  await A.signOut(async()=>{throw new TypeError('net')});T(true,'세션 없어도·끊겨도 던지지 않음')}
 {const keys=[...localStorage.m.keys(),...sessionStorage.m.keys()].filter(k=>k!=='coingo-plan-v1');
  T(keys.every(k=>k.startsWith('lux_')),'저장 키 모두 lux_ ('+keys.join(',')+')');
  T(localStorage.getItem('coingo-plan-v1')==='다른 사이트 자료','남의 키 그대로')}
 {const toks=[AT1,AT2,RT1,RT2];
  T(!OUT.some(l=>toks.some(t=>l.includes(t))),'console 에 토큰 없음');
  T(!NAV.some(x=>toks.some(t=>x[1].includes(t))),'주소(assign·replaceState)에 토큰 없음')}
 {const src=require('fs').readFileSync(require('path').join(__dirname,'..','lux_auth.js'),'utf8');
  T(!/localStorage\.clear|sessionStorage\.clear|console\.|eyJ[A-Za-z0-9_-]{20,}|sb_secret_|실거래/.test(src),'소스에 clear·console·키 값·금지어 없음');
  const hosts=[...src.matchAll(/https?:\/\/([^/'"`]+)/g)].map(m=>m[1]);T(hosts.every(h=>h==='bkhnpuymukgsdkbhtnlm.supabase.co'),'바깥 주소는 supabase 하나 ('+[...new Set(hosts)].join(',')+')')}
 console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0)})();
