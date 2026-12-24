/* lux_auth.js — 구글 로그인(Supabase Auth, PKCE). 계획서 20261223 §1·§10.
   - 바깥 주소: supabase 호스트(fetch)와, start() 의 최상위 이동(supabase authorize → accounts.google.com) 뿐이다.
   - 저장 키: localStorage lux_auth_v1, sessionStorage lux_auth_pkce 둘뿐. clear() 는 쓰지 않는다.
   - 토큰은 console·주소·오류 글에 넣지 않는다. 오류는 code 만 돌려준다.
   - 브라우저 전역 LuxAuth, node 에서는 module.exports. fetch(F)·저장소(st)는 시험용으로 넣을 수 있다. */
const LuxAuth=(()=>{
const SB='https://bkhnpuymukgsdkbhtnlm.supabase.co',KEY='lux_auth_v1',PKCE='lux_auth_pkce',LOCK='lux_auth_refresh';
const PK='sb_publishable_mrUsmDx87fKoIe9NyhxZmA_kSwK3Cde';/* 공개 키(브라우저용). lux_srv.js 의 PK 와 같은 값 */
const EARLY=60000,PKCE_MAX=600000,ME_TTL=60000;
const G=typeof globalThis!=='undefined'?globalThis:this;
const LS=st=>(st&&st.ls)||G.localStorage,SS=st=>(st&&st.ss)||G.sessionStorage;
const rd=(s,k)=>{try{return JSON.parse(s.getItem(k))}catch(e){return null}};
const wr=(s,k,v)=>{try{s.setItem(k,JSON.stringify(v))}catch(e){}};
const rm=(s,k)=>{try{s.removeItem(k)}catch(e){}};
const fx=F=>F||G.fetch.bind(G);
const err=c=>{const e=new Error('auth:'+c);e.code=c;return e};
/* ---- base64url ---- */
const b64u=u8=>{let s='';for(let i=0;i<u8.length;i++)s+=String.fromCharCode(u8[i]);return G.btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const unb64u=t=>{const s=String(t).replace(/-/g,'+').replace(/_/g,'/');const b=G.atob(s+'==='.slice((s.length+3)%4));try{return decodeURIComponent(escape(b))}catch(e){return b}};
const rand=n=>{const a=new Uint8Array(n);G.crypto.getRandomValues(a);return a};
/* ---- PKCE ---- */
async function pkcePair(){const verifier=b64u(rand(48));/* 64자 */
 const d=await G.crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
 return{verifier,challenge:b64u(new Uint8Array(d))}}
const safeNext=n=>typeof n==='string'&&/^[a-z0-9_]+\.html$/i.test(n)?n:'main.html';
/* 1단계: 최상위 이동. redirect_to 는 같은 폴더의 login.html(query 없음) */
async function start(o){const p=await pkcePair(),st=b64u(rand(16));
 wr(SS(),PKCE,{v:1,ver:p.verifier,st,at:Date.now(),next:safeNext(o&&o.next)});
 const L=G.location,back=L.origin+L.pathname.replace(/[^/]*$/,'login.html');
 const q='provider=google&redirect_to='+encodeURIComponent(back)+'&code_challenge='+p.challenge+'&code_challenge_method=s256';
 L.assign(SB+'/auth/v1/authorize?'+q)}
/* 토큰 응답 → lux_auth_v1 */
function save(j,st,now){const t=now||Date.now(),at=j&&j.access_token,rt=j&&j.refresh_token;if(!at||!rt)return null;
 const exp=Number(j.expires_at)>0?Number(j.expires_at)*1000:t+(Number(j.expires_in)||3600)*1000;
 const uid=(j.user&&j.user.id)||claims(at).sub||null;if(!uid)return null;
 const s={v:1,at,rt,exp,uid,aal:aalOf(at)||'aal1'};wr(LS(st),KEY,s);meC=null;return s}
async function call(F,path,o){let t=null,ac=null;if(typeof AbortController!=='undefined'){ac=new AbortController();t=setTimeout(()=>ac.abort(),10000)}
 try{return await fx(F)(SB+path,Object.assign({signal:ac&&ac.signal},o))}finally{if(t)clearTimeout(t)}}
const jget=async r=>{try{return await r.json()}catch(e){return null}};
const params=loc=>{const q=new URLSearchParams(String(loc.search||'').replace(/^\?/,'')),h=new URLSearchParams(String(loc.hash||'').replace(/^#/,''));
 return k=>q.get(k)??h.get(k)};
const clean=loc=>{try{if(G.history&&G.history.replaceState)G.history.replaceState(null,'',loc.pathname)}catch(e){}};
/* 3단계: 돌아온 주소 처리 */
async function finish(loc,F,st){const L=loc||G.location,P=params(L),ss=SS(st);
 if(P('error')||P('error_code')){rm(ss,PKCE);clean(L);return{ok:false,code:'denied'}}
 const code=P('code');if(!code)return{ok:false,code:'no_code'};
 const pk=rd(ss,PKCE);
 if(!pk||pk.v!==1||typeof pk.ver!=='string'||pk.ver.length<43||!pk.st){rm(ss,PKCE);clean(L);return{ok:false,code:'pkce'}}
 if(!(Date.now()-Number(pk.at)<PKCE_MAX)){rm(ss,PKCE);clean(L);return{ok:false,code:'state'}}
 let r;try{r=await call(F,'/auth/v1/token?grant_type=pkce',{method:'POST',headers:{'content-type':'application/json',apikey:PK},body:JSON.stringify({auth_code:code,code_verifier:pk.ver})})}
 catch(e){return{ok:false,code:'net'}}
 rm(ss,PKCE);clean(L);/* code 는 한 번만 쓸 수 있다 */
 if(!r.ok)return{ok:false,code:'http'};
 const s=save(await jget(r),st);if(!s)return{ok:false,code:'http'};
 return{ok:true,uid:s.uid,next:safeNext(pk.next)}}
/* ---- 세션 ---- */
function claims(jwt){try{const p=String(jwt||'').split('.');if(p.length!==3)return{};const o=JSON.parse(unb64u(p[1]));return o&&typeof o==='object'?o:{}}catch(e){return{}}}
function aalOf(jwt){const a=claims(jwt).aal;return a==='aal1'||a==='aal2'?a:null}
const raw=st=>{const s=rd(LS(st),KEY);return s&&s.v===1&&typeof s.at==='string'&&typeof s.rt==='string'&&s.uid&&Number(s.exp)>0?s:null};
function session(){const s=raw();return s?{uid:s.uid,exp:Number(s.exp),aal:s.aal==='aal2'?'aal2':'aal1'}:null}
let fly=null;
async function refresh(F,now){const s=raw();if(!s)return null;/* 잠금을 얻은 뒤 다시 읽음: 다른 탭이 이미 바꿨으면 쓰지 않는다 */
 if(s.exp-now>=EARLY)return s.at;
 let r;try{r=await call(F,'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{'content-type':'application/json',apikey:PK},body:JSON.stringify({refresh_token:s.rt})})}
 catch(e){return s.exp>now?s.at:null}
 if(r.ok){const n=save(await jget(r),null,now);return n?n.at:null}
 const j=await jget(r);
 if(r.status===400||r.status===401||(j&&(j.error==='invalid_grant'||j.error_code==='refresh_token_not_found'))){rm(LS(),KEY);meC=null;return null}
 return s.exp>now?s.at:null}
async function token(F,now){const t=now||Date.now(),s=raw();if(!s)return null;
 if(s.exp-t>=EARLY)return s.at;
 if(fly)return fly;/* 같은 탭에서는 메모리 promise 하나 */
 const lk=G.navigator&&G.navigator.locks&&typeof G.navigator.locks.request==='function'?G.navigator.locks:null;
 fly=(async()=>{try{return lk?await lk.request(LOCK,()=>refresh(F,t)):await refresh(F,t)}finally{fly=null}})();
 return fly}
async function headers(F){const at=await token(F);if(!at)throw err('auth');return{apikey:PK,authorization:'Bearer '+at}}
/* ---- 회원·관리자 (메모리 60초) ---- */
let meC=null;
const NO=(code,aal)=>({ok:false,member:null,adm:false,aal:aal||null,needAal2:false,code});
async function me(F,o){const s=session();if(!s)return NO('auth');
 if(meC&&!(o&&o.force)&&meC.uid===s.uid&&meC.aal===s.aal&&Date.now()-meC.t<ME_TTL)return meC.v;
 let h;try{h=await headers(F)}catch(e){return NO('auth',s.aal)}
 let r;try{r=await call(F,'/rest/v1/rpc/lux_me',{method:'POST',headers:Object.assign({'content-type':'application/json'},h),body:'{}'})}catch(e){return NO('net',s.aal)}
 if(r.status===401)return NO('auth',s.aal);
 const j=await jget(r);if(!r.ok||!j||j.ok!==true)return NO('http',s.aal);
 const m=j.member&&Number.isInteger(Number(j.member.id))&&Number(j.member.id)>0?{id:Number(j.member.id),code:String(j.member.code||''),no:String(j.member.no||j.member.code||''),name:String(j.member.name||'')}:null;
 const v={ok:true,member:m,adm:j.adm===true&&!!m,aal:j.aal==='aal2'?'aal2':(s.aal||'aal1'),needAal2:j.need_aal2===true};
 meC={uid:s.uid,aal:s.aal,t:Date.now(),v};return v}
/* ---- MFA (TOTP) ---- */
async function factors(F){const h=await headers(F);let r;
 try{r=await call(F,'/auth/v1/user',{method:'GET',headers:h})}catch(e){throw err('net')}
 const j=await jget(r);if(!r.ok||!j)throw err('http');
 return(Array.isArray(j.factors)?j.factors:[]).filter(f=>f&&f.factor_type==='totp').map(f=>({id:String(f.id),type:'totp',status:f.status==='verified'?'verified':'unverified'}))}
async function cv(id,code6,F){if(!/^\d{6}$/.test(String(code6||''))||!id)return{ok:false,code:'bad'};
 let h;try{h=await headers(F)}catch(e){return{ok:false,code:'http'}}
 const base='/auth/v1/factors/'+encodeURIComponent(id),H=Object.assign({'content-type':'application/json'},h);
 try{const c=await call(F,base+'/challenge',{method:'POST',headers:H,body:'{}'}),cj=await jget(c);if(!c.ok||!cj||!cj.id)return{ok:false,code:'http'};
  const v=await call(F,base+'/verify',{method:'POST',headers:H,body:JSON.stringify({challenge_id:cj.id,code:String(code6)})});
  if(v.status===400||v.status===422)return{ok:false,code:'bad'};
  if(!v.ok)return{ok:false,code:'http'};
  return save(await jget(v))?{ok:true}:{ok:false,code:'http'}}
 catch(e){return{ok:false,code:'http'}}}
const mfaVerify=(factorId,code6,F)=>cv(factorId,code6,F);
async function enroll(F){const h=await headers(F);let r;
 try{r=await call(F,'/auth/v1/factors',{method:'POST',headers:Object.assign({'content-type':'application/json'},h),body:JSON.stringify({factor_type:'totp',friendly_name:'lux'})})}catch(e){throw err('net')}
 const j=await jget(r);if(!r.ok||!j||!j.id||!j.totp||typeof j.totp.qr_code!=='string')throw err('http');
 return{id:String(j.id),qr:j.totp.qr_code}}/* 비밀 문자열은 돌려주지 않는다 */
async function enrollVerify(id,code6,F){const r=await cv(id,code6,F);return r.ok?{ok:true}:{ok:false,code:r.code}}
/* ---- 나가기: lux_login(PIN 세션)은 건드리지 않는다 ---- */
async function signOut(F){const s=raw();
 if(s){try{await call(F,'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:PK,authorization:'Bearer '+s.at}})}catch(e){}}
 rm(LS(),KEY);meC=null}
return{SB,KEY,PKCE,pkcePair,start,finish,session,token,headers,aalOf,me,factors,mfaVerify,enroll,enrollVerify,signOut,safeNext}})();
if(typeof module!=='undefined'&&module.exports)module.exports=LuxAuth;
