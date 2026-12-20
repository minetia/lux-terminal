/* node test/pre3.test.js — 프리셋 정리 + 판단 기록 + 탭 잠금 (주군 지시 2026-12-20).
   고치기 전 상태는 /tmp/pre3/before.txt 에 남겼다.
   여기서 보는 것
     1. 프리셋이 10개이고 lev·tp·sl·mg 가 없다 · 옛 이름 넷을 바꿔 읽는다
     2. **신호 결과가 정리 전과 글자까지 같다** (정리 전 lux_sig.js 로 떠 둔 지문과 견준다)
     3. 회원 주문값 — 옮겨 담기(한 번만) · 프리셋을 바꿔도 회원 값이 안 바뀜 · 10배 이상 + 손절 없음 경고 판정
     4. 판단 기록 — 진입·건너뜀 둘 다 남고, 같은 신호 되풀이는 안 쌓이고, 200건에서 잘리고,
        첫 판단을 꺼낼 수 있고, 키 없음·망가진 글자에 안 깨진다
     5. 학습기 지문 — 옛 이름 줄과 새 이름 줄이 같은 지문
     6. 탭 잠금 — 잠금을 쥔 쪽과 아닌 쪽이 구별된다                                     */
'use strict';
const crypto=require('crypto');
/* ---- 브라우저 흉내 (lux_bot_run.js·lux_flog.js·lux_tuner.js 가 쓰는 것만) ---- */
const touched=[];
globalThis.localStorage={_:{},
  getItem(k){touched.push(['get',k]);return k in this._?this._[k]:null},
  setItem(k,v){touched.push(['set',k]);this._[k]=String(v)},
  removeItem(k){touched.push(['del',k]);delete this._[k]}};
globalThis.location={search:''};
globalThis.window={name:''};
globalThis.addEventListener=()=>{};
globalThis.BroadcastChannel=undefined;          /* 없으면 lux_bot_run 은 복제 확인을 건너뛴다 */

const G=require('../lux_sig.js'),F=require('../lux_flog.js'),L=require('../lux_tuner.js'),
      Lux=require('../lux_engine.js'),R=require('../lux_bot_run.js');
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const J=o=>JSON.stringify(o);
const h=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,16);

/* ===================== 1. 프리셋 정리 ===================== */
{
  T(Object.keys(G.PRESETS).length===10,`프리셋 10개 (${Object.keys(G.PRESETS).length})`);
  for(const k of Object.keys(G.PRESETS)){const p=G.PRESETS[k];
    T(!('lev' in p)&&!('tp' in p)&&!('sl' in p)&&!('mg' in p),`프리셋 ${k}에 lev·tp·sl·mg 가 없다`)}
  T(!('ma15m' in G.PRESETS)&&!('t1h10' in G.PRESETS)&&!('t1h20' in G.PRESETS)&&!('ma1h' in G.PRESETS),
    '겹치는 넷(ma15m·t1h10·t1h20·ma1h)이 목록에서 사라졌다');
  T(J(G.ALIAS)===J({ma15m:'t15',t1h10:'t1h',t1h20:'t1h',ma1h:'t1h'}),'옛 이름 바꿔 읽기 표');
  for(const [a,b] of [['ma15m','t15'],['t1h10','t1h'],['t1h20','t1h'],['ma1h','t1h']])
    T(G.preName(a)===b&&J(G.preset(a))===J(G.preset(b)),`${a} 는 ${b} 조건으로 읽힌다 (tf ${G.preset(a).tf})`);
  T(G.preset('ma15m').tf==='15m'&&G.preset('t1h20').tf==='1h','바꿔 읽어도 봉(tf)은 그대로 — ma15m 15분 · t1h20 1시간');
}

/* ===================== 2. 같은 캔들에서 신호 결과가 정리 전과 같다 ===================== */
/* 정리 전 lux_sig.js(백업 /tmp/pre3/lux_sig.js)로 떠 둔 값이다. 조건을 건드리면 여기서 걸린다. */
function mkCandles(N){
  let sd=20261219>>>0;const rnd=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
  const arr=[];let p=60000,t=1700000000;
  for(let i=0;i<N;i++){
    const ph=Math.floor(i/150)%4,drift=ph===0?0.0025:ph===1?-0.0025:0;
    const o=p;let cl=o*(1+(rnd()-0.5)*0.012+drift);
    if(rnd()<0.012)cl=o*(1+(rnd()<0.5?1:-1)*(0.02+rnd()*0.03));
    const hi=Math.max(o,cl)*(1+rnd()*0.006),lo=Math.min(o,cl)*(1-rnd()*0.006);
    let v=50+rnd()*100;if(rnd()<0.06)v*=4;
    arr.push({time:t+i*900,open:o,high:hi,low:lo,close:cl,volume:v});p=cl;
  }
  return arr;
}
const CAN=mkCandles(2200);                       /* sig.test.js·fut.test.js 와 같은 캔들 */
{const BEFORE={   /* 프리셋: [tf, 신호 수, 막힘 수, 배열, sig 지문, blk 지문, 신호 상태 줄 지문] */
  srv:        ['15m',314,302,-1,'27e6e98929b0ef00','27cfe4475bc6acfd','48eb700cf8c20389'],
  srv_stk:    ['15m',314,302,-1,'27e6e98929b0ef00','27cfe4475bc6acfd','9d555a3ac7600543'],
  t15:        ['15m',231,  0,-1,'ce96af83f26a0418','4f53cda18c2baa0c','7c441c33d87dc7b1'],
  t15_tr:     ['15m',231,  0,-1,'ce96af83f26a0418','4f53cda18c2baa0c','7c441c33d87dc7b1'],
  t15_stk:    ['15m',446,  0,-1,'baff3d502ea083e1','4f53cda18c2baa0c','336b25069e33106d'],
  t15_stk_xe: ['15m',446,  0,-1,'baff3d502ea083e1','4f53cda18c2baa0c','336b25069e33106d'],
  t1h:        ['1h' ,231,  0,-1,'ce96af83f26a0418','4f53cda18c2baa0c','7c441c33d87dc7b1'],
  t1h_tr:     ['1h' ,231,  0,-1,'ce96af83f26a0418','4f53cda18c2baa0c','7c441c33d87dc7b1'],
  t1h_stk:    ['1h' ,446,  0,-1,'baff3d502ea083e1','4f53cda18c2baa0c','336b25069e33106d'],
  t1h_stk_xe: ['1h' ,446,  0,-1,'baff3d502ea083e1','4f53cda18c2baa0c','336b25069e33106d']};
 T(J(Object.keys(BEFORE))===J(Object.keys(G.PRESETS)),'남은 프리셋 이름·차례가 정리 전 지문표와 같음');
 for(const k of Object.keys(BEFORE)){
  const v=BEFORE[k],cfg=G.preset(k),b=G.build(CAN,cfg);
  const ex=[];for(const s of b.sig)ex.push(G.explain(s.side,b,s.i,cfg).map(x=>x.label+'|'+x.ok).join(';'));
  T(cfg.tf===v[0],`[${k}] 봉 ${v[0]}`);
  T(b.sig.length===v[1]&&b.blk.length===v[2]&&b.stk===v[3],`[${k}] 신호 ${v[1]}건 · 막힘 ${v[2]}건 · 배열 ${v[3]} (${b.sig.length}/${b.blk.length}/${b.stk})`);
  T(h(J(b.sig))===v[4],`[${k}] 신호 목록이 정리 전과 글자까지 같음`);
  T(h(J(b.blk))===v[5],`[${k}] 심판 막힘 목록이 정리 전과 글자까지 같음`);
  T(h(ex.join('\n'))===v[6],`[${k}] 신호 상태 줄 글귀가 정리 전과 글자까지 같음`);
 }
 /* 옛 이름으로 들어와도 같은 신호가 나온다 */
 for(const [a,b2] of [['ma15m','t15'],['t1h10','t1h'],['t1h20','t1h'],['ma1h','t1h']]){
  const x=G.build(CAN,G.preset(a)),y=G.build(CAN,G.preset(b2));
  T(J(x.sig)===J(y.sig)&&J(x.blk)===J(y.blk),`옛 이름 ${a} 로 셈한 신호가 ${b2} 와 같음`);
 }
}

/* ===================== 3. 회원 주문값 — 옮겨 담기 · 경고 판정 ===================== */
{
  /* 옛 자료: lux_fauto 에 tp·sl 이 없다 */
  const old1={who:1,p:'srv',on:true,mg:'100',lev:'10'};
  const r1=G.faFill(old1);
  T(r1.moved===true&&r1.fa.tp==='3'&&r1.fa.sl==='3',`srv 를 쓰던 회원은 익절 3 · 손절 3 으로 옮겨 담긴다 (${r1.fa.tp}/${r1.fa.sl})`);
  const r2=G.faFill({who:1,p:'ma1h',on:true,mg:'100',lev:'5'});
  T(r2.moved===true&&r2.fa.tp==='0'&&r2.fa.sl==='8'&&r2.fa.p==='t1h',`ma1h 를 쓰던 회원은 0 · 8 로 옮겨 담기고 조건은 t1h (${r2.fa.tp}/${r2.fa.sl}/${r2.fa.p})`);
  const r3=G.faFill({who:1,p:'t1h20',on:true,mg:'100',lev:'20'});
  T(r3.moved===true&&r3.fa.tp==='3'&&r3.fa.sl==='3'&&r3.fa.p==='t1h',`t1h20 을 쓰던 회원은 3 · 3 (${r3.fa.tp}/${r3.fa.sl})`);
  const r4=G.faFill({who:1,p:'ma15m',on:false,mg:'100',lev:'5'});
  T(r4.fa.tp==='0'&&r4.fa.sl==='8'&&r4.fa.p==='t15','ma15m 를 쓰던 회원은 0 · 8 이고 조건은 t15');
  const r5=G.faFill({who:1,p:'t15',on:false,mg:'100',lev:'1'});
  T(r5.fa.tp==='0'&&r5.fa.sl==='0','t15 를 쓰던 회원은 0 · 0 (익절·손절 없음)');
  /* 옮겨 담기는 한 번만 — 회원이 0 으로 바꾸거나 비워도 다시 덮이지 않는다 */
  const again=G.faFill(r1.fa);
  T(again.moved===false&&again.fa.tp==='3'&&again.fa.sl==='3','두 번 돌려도 그대로 (옮겨 담기는 한 번만)');
  const zero=G.faFill({who:1,p:'srv',on:true,mg:'100',lev:'10',tp:'0',sl:'0'});
  T(zero.moved===false&&zero.fa.tp==='0'&&zero.fa.sl==='0','회원이 0 으로 바꿔 두었으면 3·3 으로 덮지 않는다');
  const none=G.faFill({who:1,p:'srv',on:true,mg:'100',lev:'10',tp:'',sl:''});
  T(none.moved===false&&none.fa.tp===''&&none.fa.sl===''&&G.pct(none.fa.tp)===0&&G.pct(none.fa.sl)===0,'비운 회원은 "없음"(빈 칸)으로 남고 %는 0');
  /* 프리셋을 바꿔도 회원 tp·sl·lev 는 따라 바뀌지 않는다 */
  const moved={who:1,p:'t15',on:true,mg:'250',lev:'7',tp:'2.5',sl:'1.5'};
  const sw=G.faFill(Object.assign({},moved,{p:'srv'}));
  T(sw.fa.tp==='2.5'&&sw.fa.sl==='1.5'&&sw.fa.lev==='7'&&sw.fa.mg==='250','프리셋을 srv 로 바꿔도 회원 익절·손절·배율·증거금 그대로');
  /* 망가진 자료 */
  T(G.faFill(null).fa.p==='srv'&&G.faFill(null).fa.lev==='20','lux_fauto 가 없으면 기본(srv·20배)');
  T(G.faFill({p:'zzz',mg:'1',lev:'1'}).fa.p==='srv','모르는 프리셋 이름이면 기본으로 읽는다');
  T(G.faFill({who:1,p:'srv',mg:'100',lev:'10'}).fa!==old1&&old1.tp===undefined,'faFill 은 새 객체를 돌려준다 (넘긴 것을 고치지 않는다)');
  /* 10배 이상 + 손절 없음 경고 판정 */
  T(G.slWarn(10,'')===true,'10배 · 손절 없음 → 경고');
  T(G.slWarn(20,'0')===true,'20배 · 손절 0 → 경고');
  T(G.slWarn(10,null)===true,'10배 · 손절 칸 없음 → 경고');
  T(G.slWarn(9,'')===false,'9배 · 손절 없음 → 경고 아님');
  T(G.slWarn(10,'3')===false,'10배 · 손절 3% → 경고 아님');
  T(G.slWarn('10','')===true&&G.slWarn('abc','')===false,'글자로 넘겨도 셈한다 · 숫자가 아니면 경고 아님');
  T(G.pct('3')===3&&G.pct('')===0&&G.pct(null)===0&&G.pct('x')===0&&G.pct('-2')===0,'pct: 빈 칸·숫자 아님·음수는 0(없음)');
}

/* ===================== 4. 판단 기록 ===================== */
const KEYF='lux_fsig';
{
  T(F.KEY===KEYF&&F.CAP===200&&F.V===1,`저장 키 ${F.KEY} · 200건 · v1`);
  /* 키가 없을 때 */
  F.clear();
  T(J(F.load().rows)===J([])&&F.count()===0,'키가 없으면 빈 기록 (안 깨짐)');
  T(F.latest()===null&&F.latestSig()===null&&F.first(1)===null,'빈 기록에서 꺼내도 null');
  /* 망가진 글자 */
  localStorage.setItem(KEYF,'{깨진');
  T(F.load().bad==='parse'&&J(F.load().rows)===J([]),'망가진 글자면 빈 상태로 시작(bad=parse)');
  localStorage.setItem(KEYF,'[1,2,3]');
  T(F.load().bad==='shape','배열이면 bad=shape');
  localStorage.setItem(KEYF,J({v:99,rows:[{bar:1,pre:'srv'}]}));
  T(F.load().bad==='v'&&F.load().rows.length===0,'v 가 다르면 빈 상태');
  localStorage.setItem(KEYF,J({v:1,rows:[{bar:1,pre:'srv',act:'enter',why:'x'},null,7,{pre:'srv'},{bar:2}]}));
  T(F.load().rows.length===1&&F.load().rows[0].bar===1,'쓰레기 줄은 버리고 쓸 수 있는 줄만 산다');
  F.clear();
  /* futSig 결과를 받아 적는다 */
  const arr=[{time:1000},{time:1900},{time:2800}];
  const mk=(o)=>F.rowOf(Object.assign({act:'none',side:0,src:null,why:'',i:null,mg:0,blk:null,age:null,el:null,pos:null},o),
                        {at:5000,pre:'t1h',tf:'1h',arr:arr});
  T(mk({act:'skip',why:'진입 신호가 없어요'})===null,'신호 봉이 없는 판정은 적지 않는다');
  T(mk({act:'skip',why:'이미 처리한 신호예요',i:1,src:'bar'})===null,'"이미 처리한" 되풀이 확인은 적지 않는다');
  const en=mk({act:'enter',side:1,src:'bar',why:'확정 봉 신호 진입',i:1,mg:4.5,age:0,el:12,pos:3});
  T(en&&en.bar===1900&&en.act==='enter'&&en.side===1&&en.pre==='t1h'&&en.tf==='1h'&&en.src==='bar'&&en.pos===3,
    `진입 줄: 봉 ${en&&en.bar} · act ${en&&en.act} · 프리셋 ${en&&en.pre}`);
  const sk=mk({act:'skip',side:-1,src:'bar',why:'심판이 막았어요: 상승 추세 역행',i:1,blk:'상승 추세 역행',age:0,el:20});
  T(sk&&sk.act==='skip'&&sk.blk==='상승 추세 역행','건너뜀 줄도 까닭과 함께 적힌다');
  const ib=mk({act:'enter',side:1,src:'ib',why:'봉 진행 중 진입',i:1,mg:2});
  T(ib&&ib.bar===2800&&ib.src==='ib','봉 진행 중 진입(ib)은 마지막 봉이 신호 봉');
  T(F.keyOf(en)!==F.keyOf(ib),'확정 봉 길과 봉 진행 중 길은 다른 줄로 센다');
  /* 쌓기 — 한 신호에 첫 판단 한 줄 */
  let st=F.empty();
  const a1=F.add(st,en);T(a1.status==='새 줄'&&a1.state.rows.length===1,'진입 줄 쌓기');
  st=a1.state;
  const a2=F.add(st,sk);T(a2.status==='이미 있음'&&a2.state.rows.length===1,'같은 신호의 뒤 판단은 안 쌓인다 (첫 판단만)');
  st=a2.state;
  const a3=F.add(st,ib);T(a3.status==='새 줄'&&a3.state.rows.length===2,'같은 봉이라도 봉 진행 중 길은 따로 쌓인다');
  st=a3.state;
  T(F.first(1900,'t1h',st)===F.rows(null,st).find(r=>r.bar===1900&&r.src==='bar')&&F.first(1900,'t1h',st).act==='enter',
    '그 신호의 첫 판단을 꺼낼 수 있다');
  T(F.add(st,{bar:null,pre:'t1h'}).status==='남기지 않음','모양이 아닌 줄은 남기지 않음');
  /* 되풀이해도 안 쌓인다 — 저장까지 */
  F.clear();
  const res={act:'enter',side:1,src:'bar',why:'확정 봉 신호 진입',i:1,mg:4.5,age:0,el:12,pos:3,blk:null};
  const p1=F.put(res,{at:5000,pre:'t1h',tf:'1h',arr:arr});
  T(p1.status==='새 줄'&&p1.saved===true&&F.count()===1,'put 으로 저장까지 한 번에');
  for(let i=0;i<20;i++)F.put({act:'skip',side:1,src:'bar',why:'이미 처리한 신호예요',i:1},{at:5000+i,pre:'t1h',tf:'1h',arr:arr});
  T(F.count()===1,'같은 신호를 20번 더 봐도 줄이 안 늘어난다');
  for(let i=0;i<20;i++)F.put(res,{at:6000+i,pre:'t1h',tf:'1h',arr:arr});
  T(F.count()===1,'같은 결과를 20번 더 넣어도 한 줄');
  /* 새로고침 뒤에도 남는다 (저장소에서 다시 읽는다) */
  T(F.load().rows.length===1&&F.load().rows[0].why==='확정 봉 신호 진입','저장소에서 다시 읽어도 그대로');
  /* 200건 자르기 */
  F.clear();let st2=F.empty();
  for(let i=0;i<260;i++)st2=F.add(st2,{bar:1000+i*900,pre:'t1h',tf:'1h',src:'bar',side:1,act:'skip',why:'x'+i,at:i}).state;
  T(st2.rows.length===200&&st2.rows[0].bar===1000+259*900&&st2.rows[199].bar===1000+60*900,
    `200건에서 잘리고 새것이 앞 (${st2.rows.length}건)`);
  F.save(st2);T(F.load().rows.length===200,'저장·불러오기도 200건');
  /* 마지막 신호 = 가장 최근 신호 봉의 첫 판단 */
  F.clear();let st3=F.empty();
  st3=F.add(st3,{bar:1000,pre:'t1h',tf:'1h',src:'bar',side:1,act:'skip',why:'첫째',at:1}).state;
  st3=F.add(st3,{bar:1900,pre:'t1h',tf:'1h',src:'bar',side:-1,act:'enter',why:'둘째',at:2}).state;
  st3=F.add(st3,{bar:1900,pre:'t1h',tf:'1h',src:'ib',side:-1,act:'hold',why:'셋째',at:3}).state;
  T(F.latestSig('t1h',st3).why==='둘째','"마지막 신호"는 가장 최근 신호 봉의 **첫** 판단');
  T(F.latest(st3).why==='셋째','latest 는 가장 마지막에 적힌 줄');
  T(F.latestSig('t15',st3)===null,'다른 프리셋으로 물으면 없음');
  /* 꼬리말(탭이 뒤에 있어 늦게 봄) */
  const nt=F.rowOf(res,{at:1,pre:'t1h',tf:'1h',arr:arr,note:'탭이 뒤에 있어 늦게 봄'});
  T(nt.note==='탭이 뒤에 있어 늦게 봄','꼬리말을 같이 적을 수 있다');
  F.clear();
}
/* 남의 키는 건드리지 않는다 */
T(touched.every(t=>t[1]===KEYF||t[1]==='lux_tuner'||t[1]==='lux_bot_lock'),
  `건드린 키는 lux_ 것뿐 (${[...new Set(touched.map(t=>t[1]))].join(', ')})`);

/* ===================== 5. 판단 기록 — 진짜 futSig 결과로 ===================== */
{
  const U=1e6;
  function world(){const S=Lux.seed();Lux.setCfg(S,{dayMaxLux:0});Lux.futSwitch(S,true);
    for(const id of[1]){Lux.credit(S,id,2e6,'시험');const q=Lux.quote(S,id,'LUX','tUSDT',2e6,{btc:null,now:1});Lux.convert(S,id,q,2);
      Lux.xfer(S,id,'s2f',Lux.exBal(S,id,'spot','tUSDT'))}
    return S}
  const cfg=Object.assign({},G.preset('srv'),G.ordOf('srv'),{who:1,arb:false,ib:false});
  /* 갓 확정된 신호 자리를 찾는다 */
  let found=null;
  for(let cut=320;cut<CAN.length&&!found;cut++){const arr=CAN.slice(0,cut),b=G.build(arr,cfg);
    if(!b.sig.length)continue;const i=Math.max(...b.sig.map(x=>x.i));
    if((arr.length-2)-i===0)found={arr,i}}
  T(!!found,'갓 확정된 신호 자리를 찾음');
  if(found){
    const px=Math.round(found.arr[found.arr.length-1].close*U);
    const now=(found.arr[found.i].time+(G.TFSEC[cfg.tf]||0)+60)*1000;
    const S=world(),st={};
    F.clear();
    const r1=Lux.futSig(S,found.arr,cfg,{now,px,at:now},st,now);
    const g1=F.put(r1,{at:now,pre:'srv',tf:cfg.tf,arr:found.arr});
    T(r1.act==='enter'&&g1.status==='새 줄'&&F.count()===1,`진입 판단이 기록에 남는다 (${r1.act} · ${g1.status})`);
    const row=F.latestSig('srv');
    T(row.bar===found.arr[found.i].time&&row.act==='enter'&&row.side===r1.side&&row.why===r1.why&&row.pre==='srv'&&row.tf===cfg.tf,
      `기록 한 줄에 시각·프리셋·신호 봉·act·why 가 다 있다 (봉 ${row.bar} · ${row.act} · ${row.why})`);
    /* 같은 신호를 또 본다 — futSig 는 '이미 처리한'으로 돌아오고 기록은 안 늘어난다 */
    for(let k=0;k<5;k++){const r=Lux.futSig(S,found.arr,cfg,{now:now+k*1000,px,at:now+k*1000},st,now+k*1000);
      T(/^이미 처리한/.test(r.why),'같은 신호를 또 보면 futSig 는 "이미 처리한"');
      F.put(r,{at:now+k*1000,pre:'srv',tf:cfg.tf,arr:found.arr})}
    T(F.count()===1,'되풀이 확인은 기록이 안 늘어난다');
    /* 건너뜀도 남는다 — 같은 신호를 너무 늦게 본 경우 */
    {const S2=world(),st2={},late=(found.arr[found.i].time+(G.TFSEC[cfg.tf]||0)+9999)*1000;
     F.clear();
     const r2=Lux.futSig(S2,found.arr,cfg,{now:late,px,at:late},st2,late);
     const g2=F.put(r2,{at:late,pre:'srv',tf:cfg.tf,arr:found.arr});
     T(r2.act==='skip'&&g2.status==='새 줄'&&F.count()===1,`건너뜀 판단도 기록에 남는다 (${r2.why})`);
     T(F.latest().act==='skip'&&/묵었/.test(F.latest().why),'건너뛴 까닭이 그대로 적힌다');
     /* 묵은 신호는 futSig 가 st.sig 를 안 적어 되풀이되는데, 기록은 한 줄뿐이어야 한다 */
     for(let k=0;k<5;k++)F.put(Lux.futSig(S2,found.arr,cfg,{now:late+k*1000,px,at:late+k*1000},st2,late+k*1000),
       {at:late+k*1000,pre:'srv',tf:cfg.tf,arr:found.arr});
     T(F.count()===1,'묵은 신호를 되풀이 봐도 기록은 한 줄');
     F.clear();}
  }
}

/* ===================== 6. 학습기 지문 — 옛 이름과 새 이름이 같다 ===================== */
{
  const DAY='2026-12-19',cut=L.cutoffOf(DAY);
  const mkIn=nm=>({cutoff:cut,cfg:Object.assign({},L.DEMOCFG),N:14,M:5,margin:100,base:10000,
    keys:['mb','trOn'],pre:{name:nm,mg:100,lev:20,dflt:false}});
  T(L.preCanon('t1h20')==='t1h'&&L.preCanon('ma15m')==='t15','학습기도 옛 이름을 새 이름으로 읽는다');
  T(L.fpOf(mkIn('t1h20'))===L.fpOf(mkIn('t1h')),'t1h20 줄과 t1h 줄의 지문이 같다');
  T(L.fpOf(mkIn('ma1h'))===L.fpOf(mkIn('t1h')),'ma1h 줄과 t1h 줄의 지문이 같다');
  T(L.fpOf(mkIn('ma15m'))===L.fpOf(mkIn('t15')),'ma15m 줄과 t15 줄의 지문이 같다');
  T(L.fpOf(mkIn('t15'))!==L.fpOf(mkIn('t1h')),'조건이 다른 프리셋은 지문도 다르다');
  /* 옛 줄(옛 글자로 셈한 지문)이 이미 쌓여 있어도 "지문 다름"이 안 뜬다 */
  const mkRow=(nm,raw,mg)=>{const r=L.fixRow({day:DAY,at:1,cutoff:cut,src:'A',cur:Object.assign({},L.DEMOCFG),
      N:14,M:5,margin:mg==null?100:mg,base:10000,keys:['mb','trOn'],pre:{name:nm,mg:100,lev:20}});
    r.fp=L.fpOf(L.fpIn(r),raw);return r};
  const oldSt=L.empty();oldSt.hist=[mkRow('t1h20',true)];oldSt.day=DAY;oldSt.fp=oldSt.hist[0].fp;
  const res=L.put(oldSt,mkRow('t1h',false));
  T(res.ok===true&&res.status==='이미 있음',`옛 이름 줄 위에 새 이름 줄을 넣어도 "지문 다름"이 안 뜬다 (${res.status}${res.ok?'':' / '+J(res.diff)})`);
  const res2=L.put(oldSt,mkRow('t1h',false,777));
  T(res2.ok===false&&res2.status==='지문 다름','정말 입력이 다르면 그대로 "지문 다름"');
  T(J(L.whatDiffers(mkRow('t1h20',true),mkRow('t1h',false)))===J([]),'옛 이름과 새 이름은 다른 데가 없다고 본다');
  /* 붙여넣기 — 옛 글자로 셈한 지문도 받는다 */
  const txt=L.exportJson(mkRow('t1h20',true));
  const acc=L.accept(L.empty(),txt,{day:DAY});
  T(acc.ok===true,`옛 이름으로 적힌 줄도 붙여넣을 수 있다 (${acc.why||acc.status})`);
}

/* ===================== 7. 탭 잠금 ===================== */
{
  const LK='lux_bot_lock';
  (async()=>{
    localStorage.removeItem(LK);
    const m1=await R.own();
    T(m1===true&&R.holder===true,'빈 잠금이면 내가 잡는다 (own true)');
    const i1=R.lockInfo();
    T(i1.mine===true&&i1.id===R.me&&i1.stale===false&&i1.age<R.STALE,`잠금이 내 것으로 보인다 (age ${i1.age}ms)`);
    /* 다른 탭이 방금 심장박동을 남긴 경우 */
    localStorage.setItem(LK,J({id:'luxbot-남의탭',at:Date.now()}));
    const m2=await R.own();
    T(m2===false&&R.holder===false,'다른 탭이 쥐고 있으면 내 차례가 아니다 (own false)');
    const i2=R.lockInfo();
    T(i2.mine===false&&i2.id==='luxbot-남의탭'&&i2.me===R.me,'잠금의 임자가 남인 것을 알아본다');
    /* 오래된 잠금은 이어받는다 */
    localStorage.setItem(LK,J({id:'luxbot-죽은탭',at:Date.now()-(R.STALE+5000)}));
    T(R.lockInfo().stale===true,'30초 넘게 갱신이 없으면 stale');
    const m3=await R.own();
    T(m3===true&&R.lockInfo().mine===true,'오래된 잠금은 이어받는다');
    /* 나갈 때 푼다 */
    R.release();
    T(localStorage.getItem(LK)===null&&R.holder===false,'release 하면 잠금이 풀린다');
    /* 망가진 글자 */
    localStorage.setItem(LK,'{깨진');
    T(R.lockInfo().stale===true&&R.lockInfo().mine===false,'망가진 글자면 비어 있는 것으로 본다 (안 깨짐)');
    const m4=await R.own();T(m4===true,'망가진 잠금도 이어받는다');
    R.release();
    done();
  })();
}

function done(){
  console.log(`검사 ${n}개`);
  console.log(bad?`실패 ${bad}개`:'전체 통과');
  if(bad)process.exitCode=1;
}
