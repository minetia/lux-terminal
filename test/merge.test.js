/* node test/merge.test.js — 합치기(LuxMerge) 시험. 계획서 §7·§8 M-1·M-2, §10 계약.
   실제 엔진으로 base를 만들고, server 쪽은 futOpen/futClose, local 쪽은 현물 봇 체결로 갈라지게 한다. */
const Lux=require('../lux_engine.js');
const LuxMerge=require('../lux_merge.js');
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const U=1e6,J=x=>JSON.stringify(x),cp=x=>JSON.parse(J(x));
const tk=(now,px,at=now)=>({now,px,at});
const P0=90000*U;

/* base: 회원 1·2에게 시험 USDT(변환), 회원 1은 선물 계정에 이체. 선물·봇 스위치 켬 */
function mkBase(){const S=Lux.seed();Lux.setCfg(S,{dayMaxLux:0});Lux.botSwitch(S,true);Lux.futSwitch(S,true);
 for(const id of[1,2]){Lux.credit(S,id,2e6,'시험');const t=1000,q=Lux.quote(S,id,'LUX','tUSDT',2e6,{btc:null,now:t});Lux.convert(S,id,q,t+1)}
 Lux.xfer(S,1,'s2f',5000*U);
 /* 회원 2: 봇 하나(켜 둠). 체결은 local 쪽에서만 일어난다 */
 const b=Lux.botCreate(S,2,{type:'dca',name:'적립',budget:1000*U,intervalMin:15,perUsdt:100*U,tpBp:0,firstNow:true},1000);
 Lux.botOn(S,2,b,1000);
 return S}
/* server: 선물 진입·청산 2건(회원 1) */
function mkServer(base){const S=cp(base);
 Lux.futOpen(S,1,1,{margin:1000*U,lev:10,tpPct:0,slPct:0},tk(2000,P0));
 Lux.futClose(S,1,'수동 청산',91000*U,tk(3000,91000*U));
 Lux.futOpen(S,1,-1,{margin:500*U,lev:5,tpPct:0,slPct:0},tk(4000,91000*U));
 Lux.futClose(S,1,'수동 청산',90500*U,tk(5000,90500*U));
 return S}
/* local: 현물 봇 체결 3건(정기 매수 15분 간격) */
function mkLocal(base){const S=cp(base);
 for(const [i,px] of[[0,P0],[1,89000*U],[2,88000*U]]){const t=2000+i*15*60000;Lux.botTick(S,tk(t,px))}
 return S}

const base=mkBase(),server=mkServer(base),local=mkLocal(base);
T(Lux.check(base)&&Lux.check(server)&&Lux.check(local),'준비한 세 장부가 모두 check 통과');
T(local.ex.bt.length===3,'local 봇 체결 3건 ('+local.ex.bt.length+')');
T(server.ex.pos.length===2&&server.ex.pos.every(p=>p.st==='closed'),'server 선물 진입·청산 2건');
const bj=J(base),lj=J(local),sj=J(server);

/* ---- M-1 ---- */
{const r=LuxMerge.merge(base,local,server,{Lux,seq:7,at:'2026-12-23 18:00'});
 T(r.ok===true,'M-1 합치기 성공 '+(r.ok?'':r.code+' '+r.why));
 if(r.ok){const S=r.S,ids=S.ex.led.map(e=>e.id);
  T(new Set(ids).size===ids.length,'M-1 led id 겹침 없음');
  T(Lux.check(S),'M-1 합친 장부 Lux.check 참');
  T(J(S.ex.pos)===J(server.ex.pos),'M-1 pos는 server 것');
  T(J(S.ex.bt)===J(local.ex.bt)&&J(S.ex.bots)===J(local.ex.bots),'M-1 봇·체결은 local 것');
  const nb=base.ex.led.length,nl=local.ex.led.length,srvNew=server.ex.led.slice(nb);
  T(J(S.ex.led.slice(0,nl))===J(local.ex.led),'M-1 local 줄은 그대로(앞쪽)');
  T(S.ex.led.length===nl+srvNew.length,'M-1 server 새 줄이 모두 붙음');
  /* 차례·내용 유지, id만 새로, ref·fut는 그대로 */
  const tail=S.ex.led.slice(nl);let okTail=true;const maxL=Math.max(...local.ex.led.map(e=>e.id));
  tail.forEach((e,i)=>{const o=srvNew[i],{id:_a,...x}=e,{id:_b,...y}=o;if(J(x)!==J(y)||e.id!==maxL+1+i||e.ref!==o.ref||e.fut!==o.fut)okTail=false});
  T(okTail,'M-1 server 줄: 차례 유지, id=local 최대+1부터, ref·fut 그대로');
  /* renum 목록 */
  T(J(r.rep.renum)===J(srvNew.map((o,i)=>[o.id,maxL+1+i])),'renum 목록이 [옛 id, 새 id] 차례대로 맞음');
  T(r.rep.srvLed===srvNew.length&&r.rep.srvPos===2,'rep.srvLed·srvPos');
  /* audit: 서버 새 항목 + 합침 한 줄 */
  const sa=server.audit.length-base.audit.length,la=local.audit.length-base.audit.length;
  T(r.rep.audit===sa,'rep.audit = 서버 새 audit 수 '+sa);
  T(S.audit.length===local.audit.length+sa+1,'audit 길이 = local + 서버 새 항목 + 1');
  T(S.audit[0].what==='서버 장부 합침 seq 7'&&S.audit[0].at==='2026-12-23 18:00','맨 앞에 "서버 장부 합침 seq 7"');
  const mid=S.audit.slice(1,1+sa+la).map(a=>J(a)).sort(),want=server.audit.slice(0,sa).concat(local.audit.slice(0,la)).map(a=>J(a)).sort();
  T(J(mid)===J(want),'서버·로컬 새 audit 항목이 모두 들어감');
  T(S.audit.slice(1,1+sa+la).every((a,i,A)=>i===0||A[i-1].at>=a.at),'새 audit 항목은 at 내림차순(최근이 앞)');
  T(J(S.audit.slice(1+sa+la))===J(base.audit),'뒤쪽은 base audit 그대로');
  /* 로컬 소유 칸 */
  T(J(S.members)===J(local.members)&&J(S.pin)===J(local.pin)&&J(S.lux)===J(local.lux)&&J(S.ex.cfg)===J(local.ex.cfg)&&J(S.ex.conv)===J(local.ex.conv),'members·pin·lux·cfg·conv는 local 것');
  /* 시험 USDT 총합 보존 */
  const all=(X,as)=>{let t=0;for(const e of X.ex.led)t+=e.amt*(e.asset===as?1:0);return t};
  const who=X=>{let t=0;for(const m of X.members)for(const a of['spot','fut','bot'])t+=Lux.exBal(X,m.id,a,'tUSDT');return t+Lux.exBal(X,Lux.CORP,'spot','tUSDT')};
  T(who(S)===who(base)&&all(S,'tUSDT')===all(base,'tUSDT')&&all(S,'tBTC')===all(base,'tBTC'),'회원+회사 시험 USDT 총합이 base와 같음(BTC도)');
  /* 서버 쪽 흐름: 회사 현물 = base + local 변화 + (서버 수수료 + 회원 손실) */
  let feeSum=0,pnlSum=0;for(const p of server.ex.pos){feeSum+=p.feeIn+p.feeOut;pnlSum+=p.pnl}
  const cs=X=>Lux.exBal(X,Lux.CORP,'spot','tUSDT');
  T(cs(S)-cs(base)===(cs(local)-cs(base))+feeSum-pnlSum,'회사 현물 변화 = 로컬 변화 + 서버 수수료 − 회원 손익');
  T(Lux.futBal(S,1)-Lux.futBal(base,1)===pnlSum-feeSum,'회원 1 선물 변화 = 손익 − 수수료 (futBal)');
  T(Lux.exBal(S,1,'spot','tUSDT')===Lux.exBal(base,1,'spot','tUSDT'),'회원 1 현물은 그대로');
  T(Lux.botBal(S,1,'tUSDT')===Lux.botBal(local,1,'tUSDT')&&Lux.exBal(S,2,'bot','tBTC')===Lux.exBal(local,2,'bot','tBTC'),'회원 2 봇 계정은 local과 같음');
  /* diff */
  const ds=LuxMerge.diff(base,server),dl=LuxMerge.diff(base,local),dm=LuxMerge.diff(base,S);
  T(ds.posNew===2&&ds.posClosed===2&&ds.ledNew===srvNew.length&&ds.ledFut===srvNew.length&&ds.ledSpot===0,'diff(base,server) '+J(ds));
  T(dl.posNew===0&&dl.posClosed===0&&dl.ledNew===nl-nb&&dl.ledFut===0&&dl.ledSpot===nl-nb,'diff(base,local) '+J(dl));
  T(dm.ledNew===ds.ledNew+dl.ledNew&&dm.ledFut===ds.ledFut&&dm.posNew===2,'diff(base,합친 것) '+J(dm));
 }
 T(J(base)===bj&&J(local)===lj&&J(server)===sj,'M-1 입력 세 개가 바뀌지 않음');
}

/* 열린 포지션이 남은 채 합쳐도 된다 */
{const sv=cp(server);Lux.futOpen(sv,1,1,{margin:200*U,lev:3,tpPct:0,slPct:0},tk(6000,P0));
 const r=LuxMerge.merge(base,local,sv,{Lux,seq:8});T(r.ok&&Lux.check(r.S)&&r.S.ex.pos.filter(p=>p.st==='open').length===1,'열린 포지션이 있는 server도 합침');
 T(r.ok&&LuxMerge.diff(base,sv).posClosed===2&&LuxMerge.diff(base,sv).posNew===3,'diff: 새 3·닫힘 2');}

/* ---- M-2 ---- */
const fails=(r,code,m)=>T(r&&r.ok===false&&r.code===code&&typeof r.why==='string',m+' → '+code+' (받음: '+(r&&(r.code||'ok'))+')');
{/* local에 fut 줄(이체) */
 const lo=cp(local);Lux.xfer(lo,2,'s2f',10*U);const j=J(lo);
 fails(LuxMerge.merge(base,lo,server,{Lux}),'fut_local','M-2 local에 선물 이체 줄');T(J(lo)===j,'M-2 입력 그대로(fut_local)');
 /* local에서 선물 진입 */
 const lo2=cp(local);Lux.futOpen(lo2,1,1,{margin:100*U,lev:2,tpPct:0,slPct:0},tk(9000,P0));
 fails(LuxMerge.merge(base,lo2,server,{Lux}),'fut_local','M-2 local에서 선물 진입');
 /* server에 fut 없는 새 줄 */
 const sv=cp(server);Lux.xfer(sv,2,'s2f',10*U);const sj2=J(sv);
 fails(LuxMerge.merge(base,local,sv,{Lux}),'srv_spot','M-2 server에 fut 없는 새 줄');T(J(sv)===sj2,'M-2 입력 그대로(srv_spot)');
 /* 알 수 없는 칸 */
 const lo3=cp(local);lo3.zzz=1;fails(LuxMerge.merge(base,lo3,server,{Lux}),'shape','M-2 local 최상위에 모르는 칸');
 const sv3=cp(server);sv3.ex.qqq=[1];fails(LuxMerge.merge(base,local,sv3,{Lux}),'shape','M-2 server ex에 모르는 칸');
 const b4=cp(base),l4=cp(local),s4=cp(server);b4.zz=1;l4.zz=1;s4.zz=1;const r4=LuxMerge.merge(b4,l4,s4,{Lux});
 T(r4.ok&&r4.S.zz===1,'모르는 칸이라도 셋이 같으면 통과하고 그대로 둠');
 const l5=cp(local);l5.v=2;fails(LuxMerge.merge(base,l5,server,{Lux}),'shape','v가 다르면 shape');
 /* base가 앞부분이 아님 */
 const l6=cp(local);l6.ex.led[3].amt+=1;fails(LuxMerge.merge(base,l6,server,{Lux}),'base','local led 앞부분이 base와 다름');
 fails(LuxMerge.merge(null,local,server,{Lux}),'base','base 없음');
 /* server가 base 포지션을 잃음 */
 const b7=cp(base);Lux.futOpen(b7,1,1,{margin:100*U,lev:2,tpPct:0,slPct:0},tk(1500,P0));const s7=cp(b7);s7.ex.pos=[];
 fails(LuxMerge.merge(b7,cp(b7),s7,{Lux}),'pos_conflict','server pos에 base 포지션이 없음');
 /* check 실패: server 줄 금액을 조작(쌍이 안 맞음) */
 const s8=cp(server);s8.ex.led[s8.ex.led.length-1].amt+=1;const l8j=J(local);
 fails(LuxMerge.merge(base,local,s8,{Lux}),'check','합친 장부가 check를 못 넘음');T(J(local)===l8j,'check 실패 뒤 local 그대로');
}

/* ---- 빈 변경 ---- */
{const r=LuxMerge.merge(base,cp(base),cp(base),{Lux,seq:1,at:'x'});
 T(r.ok&&J({...r.S,audit:r.S.audit.slice(1)})===J(base)&&r.rep.renum.length===0&&r.rep.srvLed===0&&r.rep.audit===0,'셋이 같으면 결과는 local과 같음(합침 한 줄만 더함)');
 const r2=LuxMerge.merge(base,local,cp(base),{Lux,seq:1});
 T(r2.ok&&J({...r2.S,audit:r2.S.audit.slice(1)})===J(local),'server가 base와 같으면 결과는 local(+합침 한 줄)');}

/* ---- 서버 audit만 붙는 경우 ---- */
{const sv=cp(base);Lux.log(sv,'서버 메모');sv.audit[0].at='2099-01-01 00:00';
 const r=LuxMerge.merge(base,cp(base),sv,{Lux,seq:3,at:'2099-01-02 00:00'});
 T(r.ok&&r.rep.audit===1&&r.S.audit[1].what==='서버 메모'&&r.S.audit.length===base.audit.length+2,'서버 audit 한 줄이 붙음');}

/* ---- W: 서버가 장부 전체를 맡던 때(스위치 켬, 12-23~). 서버에서 현물 이체·봇 체결·봇 상태가 바뀌고 로컬은 그대로 ---- */
{const sv=cp(server);Lux.xfer(sv,1,'f2s',100*U);
 for(const [i,px] of[[0,P0],[1,89000*U]]){Lux.botTick(sv,tk(9000+i*15*60000,px))}
 T(Lux.check(sv)&&sv.ex.bt.length===2,'W 준비: 서버에 현물 이체·봇 체결 2건');
 const svj=J(sv),lo=cp(base);lo.saved=12345;const loj=J(lo);
 const r=LuxMerge.merge(base,lo,sv,{Lux,seq:9,at:'2026-12-24 03:00'});
 T(r.ok===true,'W-1 로컬이 base 그대로면 합치기 성공 '+(r.ok?'':r.code+' '+r.why));
 if(r.ok){T(r.rep.whole===true,'W-1 서버 장부 통째로 받음 표시');
  T(J({...r.S,audit:r.S.audit.slice(1)})===J(sv),'W-1 결과 = 서버 장부(합침 한 줄만 더함) — 현물 이체·봇 체결·봇 상태 잃지 않음');
  T(/서버 장부 합침 seq 9/.test(r.S.audit[0].what),'W-1 합침 한 줄');T(Lux.check(r.S),'W-1 check 통과')}
 T(J(sv)===svj&&J(lo)===loj,'W-1 입력 그대로');
 const lo2=cp(local);const r2=LuxMerge.merge(base,lo2,sv,{Lux});
 fails(r2,'srv_spot','W-2 로컬도 바뀌었으면 막음');T(/이 브라우저 장부도/.test(r2.why||''),'W-2 까닭에 로컬도 바뀐 것을 적음');
 const sv3=cp(base);sv3.members[0].name='서버에서 바꾼 이름';const r3=LuxMerge.merge(base,cp(base),sv3,{Lux,seq:2});
 T(r3.ok&&r3.rep.whole===true&&r3.S.members[0].name==='서버에서 바꾼 이름','W-3 서버에서 바뀐 회원 정보도 받음(로컬 그대로일 때)');}

console.log(`merge 시험 ${n}개: `+(bad?`실패 ${bad}건`:'전체 통과'));process.exit(bad?1:0);
