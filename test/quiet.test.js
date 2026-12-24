/* node test/quiet.test.js — 자동매매 틱이 도는 동안 사용자가 누른 단추의 알림(토스트)이 삼켜지지 않는다 (12-24)
   원인: 봇 틱이 LuxUI.silent() 로 돌면 전역 quiet 카운터가 올라가 그동안 화면의 모든 toast 가 사라졌다.
   (e2e13 145줄 '배율 11 > 최대 10' 토스트가 가끔 안 뜨던 까닭)
   고친 뒤: 봇 틱은 자기 저장 알림만 조용히 하고(app.run(...,'',{quiet:true})), 다른 알림은 그대로 뜬다. */
'use strict';
globalThis.localStorage={_:{},getItem(k){return k in this._?this._[k]:null},setItem(k,v){this._[k]=String(v)},removeItem(k){delete this._[k]}};
globalThis.sessionStorage={_:{},getItem(k){return k in this._?this._[k]:null},setItem(k,v){this._[k]=String(v)},removeItem(k){delete this._[k]}};
globalThis.location={search:''};globalThis.window={name:''};globalThis.addEventListener=()=>{};globalThis.BroadcastChannel=undefined;
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}else console.log('ok:',m)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* LuxUI 흉내: 실제 lux_ui.js 와 같은 quiet 규칙 */
let quiet=0;const shown=[];
globalThis.LuxUI={toast:m=>{if(quiet||!m)return;shown.push(m)},silent:async f=>{quiet++;try{return await f()}finally{quiet--}},
  priceInfo:()=>({px:6e10,at:Date.now()})};
globalThis.Lux=require('../lux_engine.js');
const R=require('../lux_bot_run.js'),Store=require('../lux_store.js');
(async()=>{
 /* 1. 봇 틱이 저장하는 동안(느린 저장) 사용자가 누른 단추의 알림이 뜬다 */
 {const S=Lux.seed();S.ex.cfg.botOn=true;S.ex.bots=[{st:'on'}];let runOpt=null,inTick=false;
  const app={S,async run(f,ok,o){runOpt=o||null;inTick=true;await sleep(400);inTick=false;return true}};
  globalThis.Lux.botTick=()=>{};
  R.start(app);const p=R.step();
  for(let i=0;i<40&&!inTick;i++)await sleep(25);
  T(inTick,'봇 틱이 저장 중');
  LuxUI.toast('레버리지는 1~10배로 입력하세요.');                 /* 사용자가 그 사이 누른 단추의 오류 */
  await p;
  T(shown.includes('레버리지는 1~10배로 입력하세요.'),'봇 틱 저장 중에 뜬 사용자 알림이 삼켜지지 않는다 (받은 것: '+JSON.stringify(shown)+')');
  T(runOpt&&runOpt.quiet===true,'봇 틱은 저장 알림만 조용히 하라고 넘긴다 ({quiet:true})')}
 /* 2. 장부 저장(lux_store) — quiet 저장은 자기 알림을 내지 않고, 같은 때 다른 저장의 알림은 그대로 낸다 */
 {const msgs=[];const A=Store.app(()=>{},m=>msgs.push(m));await A.boot();msgs.length=0;
  const q=A.run(s=>Lux.corpSend(s,Lux.addr(1),1,'q'),'',{quiet:true});
  const u=A.run(s=>{throw new Error('배율 11 > 최대 10')});
  const r=await Promise.all([q,u]);
  T(r[0]===true&&r[1]===false,'quiet 저장은 반영, 사용자 오류는 거부');
  T(msgs.includes('배율 11 > 최대 10'),'quiet 저장이 도는 동안 사용자 오류 알림은 뜬다 '+JSON.stringify(msgs));
  T(!msgs.includes('저장했습니다.'),'quiet 저장은 "저장했습니다" 알림을 내지 않는다');
  msgs.length=0;const e=await A.run(s=>{throw new Error('조용한 실패')},'',{quiet:true});
  T(e===false&&msgs.length===0,'quiet 저장의 실패 알림도 내지 않는다 '+JSON.stringify(msgs))}
 console.log(`결과: ${n}건 중 실패 ${bad}`);process.exit(bad?1:0)})();
