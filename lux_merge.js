/* lux-terminal 합치기(계획서 §7, §10 LuxMerge). 서버가 선물을 맡던 동안의 서버 장부와 PC 로컬 장부를 3방향으로 합친다.
   순수 함수: 입력을 바꾸지 않고(JSON 복사), 저장·네트워크가 없다. 전역 이름 LuxMerge.
   소유 규칙
   - ex.pos: 서버. local.pos는 base.pos와 같아야 한다(다르면 fut_local). 결과는 server.pos
   - ex.led 새 줄(base 뒤) — 서버 쪽: 모두 fut 칸이 있어야 한다(없으면 srv_spot). 로컬 새 줄 뒤에 id를 새로 매겨 붙인다.
     ref·fut는 포지션 번호라 그대로 둔다. 엔진에서 led id를 가리키는 칸은 없다(next()와 check의 uniq만 led id를 본다)
   - ex.led 새 줄 — 로컬 쪽: acct 'fut'이거나 fut 칸이 있으면 fut_local
   - members·pin·lux·saved·ex.cfg·ex.conv·ex.bots·ex.bt·ex.botRunAt: 로컬 그대로
   - audit: 서버·로컬 새 항목을 at 내림차순(최근이 앞)으로 base 앞에 두고, 맨 앞에 "서버 장부 합침 seq N" 한 줄
   - 서버가 장부 전체를 맡던 때(12-23~ 스위치): 서버에 선물 밖의 바뀜(현물 줄·봇·회원 등)이 있고 로컬이 base 그대로('saved' 빼고)면
     서버 장부를 통째로 받는다(rep.whole). 로컬도 바뀌었으면 srv_spot 으로 막는다
   - 그 밖의 알 수 없는 칸: base와 다르면 shape(fail-closed)
   - 끝으로 Lux.check가 거짓이면 check */
const LuxMerge=(()=>{
const J=x=>JSON.stringify(x),cp=x=>x===undefined?undefined:JSON.parse(J(x));
const TOP=['v','saved','members','pin','lux','ex','audit'],EXK=['cfg','led','conv','pos','bots','bt','botRunAt'];
const no=(code,why)=>({ok:false,code,why});
const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const okShape=X=>isObj(X)&&isObj(X.ex)&&Array.isArray(X.ex.led)&&Array.isArray(X.audit);
const posOf=X=>X.ex.pos===undefined?[]:X.ex.pos;
const maxId=a=>a.reduce((m,x)=>Math.max(m,x.id),0);
/* 서버 쪽에서 선물 밖의 것이 base와 달라졌는지: 첫 바뀜을 글로, 없으면 null */
function spotDiff(base,server,nb){const f=server.ex.led.slice(nb).find(e=>e.fut===undefined);if(f)return `장부 줄 id ${f.id}`;
 for(const k of ['bots','bt','conv','cfg','botRunAt'])if(J(server.ex[k])!==J(base.ex[k]))return 'ex.'+k;
 for(const k of ['members','pin','lux'])if(J(server[k])!==J(base[k]))return k;return null}
function getLux(o){if(o&&o.Lux)return o.Lux;if(typeof Lux!=='undefined')return Lux;if(typeof globalThis!=='undefined'&&globalThis.Lux)return globalThis.Lux;return null}
/* 알 수 없는 칸: 셋 가운데 하나라도 base와 다르면 shape */
function unknownDiff(b,l,s,known){const ks=new Set([...Object.keys(b),...Object.keys(l),...Object.keys(s)]);
 for(const k of ks){if(known.includes(k))continue;const v=J(b[k]);if(J(l[k])!==v||J(s[k])!==v)return k}return null}
function merge(base,local,server,o){o=o||{};const L=getLux(o);
 if(!L||typeof L.check!=='function')return no('base','엔진(Lux)이 없습니다.');
 if(!okShape(base)||!okShape(local)||!okShape(server))return no('base','장부 모양이 올바르지 않습니다(ex.led·audit 없음).');
 if(!L.check(base))return no('base','base 장부가 검사를 통과하지 못했습니다.');
 /* 모양: 알 수 없는 칸, 판 번호 */
 const uk=unknownDiff(base,local,server,TOP);if(uk)return no('shape',`알 수 없는 칸이 base와 다릅니다: ${uk}`);
 const ue=unknownDiff(base.ex,local.ex,server.ex,EXK);if(ue)return no('shape',`알 수 없는 ex 칸이 base와 다릅니다: ex.${ue}`);
 if(local.v!==base.v||server.v!==base.v)return no('shape','장부 판(v)이 서로 다릅니다.');
 /* base가 두 쪽의 앞부분인지 */
 const B=base.ex.led,nb=B.length,bl=J(B);
 if(local.ex.led.length<nb||J(local.ex.led.slice(0,nb))!==bl)return no('base','로컬 장부 줄의 앞부분이 base와 다릅니다.');
 if(server.ex.led.length<nb||J(server.ex.led.slice(0,nb))!==bl)return no('base','서버 장부 줄의 앞부분이 base와 다릅니다.');
 const na=base.audit.length,ba=J(base.audit);
 if(local.audit.length<na||J(local.audit.slice(local.audit.length-na))!==ba)return no('base','로컬 기록(audit)의 뒷부분이 base와 다릅니다.');
 if(server.audit.length<na||J(server.audit.slice(server.audit.length-na))!==ba)return no('base','서버 기록(audit)의 뒷부분이 base와 다릅니다.');
 /* 서버가 장부 전체를 맡던 때(스위치 켬): 서버에 선물 밖의 바뀜이 있으면, 로컬이 base 그대로일 때만 서버 장부를 통째로 받는다.
    로컬도 바뀌었으면 어느 쪽도 버리지 않도록 막는다(srv_spot). 'saved'(저장 시각)는 비교에서 뺀다 */
 const at0=()=>o.at!==undefined?String(o.at):L.now(),noSaved=X=>J(Object.assign({},X,{saved:undefined}));
 const sd=spotDiff(base,server,nb);
 if(sd){if(noSaved(local)!==noSaved(base))return no('srv_spot',`서버 장부에 선물이 아닌 바뀜(${sd})이 있고, 이 브라우저 장부도 base 뒤에 바뀌었습니다.`);
  const W=cp(server),sa=server.audit.length-na;
  W.audit=[{at:at0(),what:`서버 장부 합침 seq ${o.seq===undefined?'?':o.seq}`}].concat(cp(server.audit));
  if(!L.check(W))return no('check','합친 장부가 검사(Lux.check)를 통과하지 못했습니다. 로컬은 그대로 둡니다.');
  return{ok:true,S:W,rep:{whole:true,srvPos:posOf(server).filter(p=>!posOf(base).some(q=>q.id===p.id)).length,srvLed:server.ex.led.length-nb,renum:[],audit:sa}}}
 /* 로컬은 선물을 건드리지 않았어야 한다 */
 if(J(posOf(local))!==J(posOf(base)))return no('fut_local','서버가 선물을 맡는 동안 로컬 포지션이 바뀌었습니다.');
 const locNew=local.ex.led.slice(nb),srvNew=server.ex.led.slice(nb);
 const lf=locNew.find(e=>e.acct==='fut'||e.fut!==undefined);
 if(lf)return no('fut_local',`서버가 선물을 맡는 동안 로컬에 선물 장부 줄이 생겼습니다(id ${lf.id}).`);
 /* 서버 새 줄은 모두 선물 줄이어야 한다 */
 const sf=srvNew.find(e=>e.fut===undefined);
 if(sf)return no('srv_spot',`서버 장부에 선물이 아닌 새 줄이 있습니다(id ${sf.id}).`);
 /* 서버 포지션: base 포지션을 잃지 않고, 닫힌 것은 그대로, 새 줄은 서버 포지션을 가리킴 */
 const sp=posOf(server),spm=new Map(sp.map(p=>[p.id,p]));
 for(const p of posOf(base)){const q=spm.get(p.id);if(!q)return no('pos_conflict',`서버 포지션에 base 포지션 F#${p.id}가 없습니다.`);
  if(p.st==='closed'&&J(q)!==J(p))return no('pos_conflict',`이미 닫힌 포지션 F#${p.id}가 서버에서 바뀌었습니다.`)}
 const bad=srvNew.find(e=>!spm.has(e.fut));if(bad)return no('pos_conflict',`서버 장부 줄(id ${bad.id})이 없는 포지션 F#${bad.fut}를 가리킵니다.`);
 /* 합치기: 로컬 복사본에 서버 포지션·줄을 얹는다 */
 const S=cp(local);
 if(server.ex.pos!==undefined||base.ex.pos!==undefined)S.ex.pos=cp(sp);
 let id=maxId(S.ex.led);const renum=[];
 for(const e of srvNew){const x=cp(e);id++;renum.push([e.id,id]);x.id=id;S.ex.led.push(x)}
 /* audit */
 const sa=server.audit.length-na,la=local.audit.length-na;
 const fresh=cp(server.audit.slice(0,sa)).concat(cp(local.audit.slice(0,la)));
 fresh.sort((a,b)=>a.at<b.at?1:a.at>b.at?-1:0);                 /* 안정 정렬: 같은 시각이면 서버 것이 앞 */
 const at=o.at!==undefined?String(o.at):L.now();
 S.audit=[{at,what:`서버 장부 합침 seq ${o.seq===undefined?'?':o.seq}`}].concat(fresh,cp(base.audit));
 if(!L.check(S))return no('check','합친 장부가 검사(Lux.check)를 통과하지 못했습니다. 로컬은 그대로 둡니다.');
 return{ok:true,S,rep:{srvPos:sp.filter(p=>!posOf(base).some(q=>q.id===p.id)).length,srvLed:srvNew.length,renum,audit:sa}}}
/* 미리보기용 숫자. base 뒤에 x에서 생긴 것 */
function diff(base,x){const bp=new Map(posOf(base).map(p=>[p.id,p])),xp=posOf(x);let posNew=0,posClosed=0;
 for(const p of xp){const b=bp.get(p.id);if(!b)posNew++;if(p.st==='closed'&&(!b||b.st!=='closed'))posClosed++}
 const mb=maxId(base.ex.led),nw=x.ex.led.filter(e=>e.id>mb);let ledFut=0;for(const e of nw)if(e.fut!==undefined)ledFut++;
 return{posNew,posClosed,ledNew:nw.length,ledFut,ledSpot:nw.length-ledFut}}
return{merge,diff}})();
if(typeof module!=='undefined')module.exports=LuxMerge;
