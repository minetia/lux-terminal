/* node test/tuner2.test.js — 학습기 저장·이력(lux_tuner.js) 시험. docs/plan-tuner.md 6.2 · 대표 결정 2026-12-19.
   고치기 전 상태(이력이 안 쌓임)는 /tmp/tun4/before.txt 에 남겼다.
   여기서 보는 것: 하루 한 줄 · 같은 입력이면 같은 글자 · 옛 자료 안 깨짐 · 관문 기록이 엔진 값과 같음
                · 표본 수 · 50건 자르기 · "안 돌림" 채우기 · 붙여넣기 · 저장 키 하나 · 시계·난수 없음.
   실제 설정(lux·btc-pon)에는 아무것도 적용하지 않는다 — 기록만 한다. */
'use strict';
const fs=require('fs'),path=require('path');
/* 브라우저 저장소 흉내 — 무슨 키를 건드리는지 세어 둔다 */
const touched=[];
globalThis.localStorage={_:{},
  getItem(k){touched.push(['get',k]);return k in this._?this._[k]:null},
  setItem(k,v){touched.push(['set',k]);this._[k]=String(v)},
  removeItem(k){touched.push(['del',k]);delete this._[k]}};
const L=require('../lux_tuner.js'),T=require('../tools/tuner.js');
let bad=0,n=0;const C=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const J=o=>JSON.stringify(o);
const DAY1='2026-12-18',DAY2='2026-12-19';

/* ===================== 1. KST 날짜 · 마감 (대표 지시 2번) ===================== */
{
  C(L.kstDay(Date.UTC(2026,11,18,15,0,0))===DAY2,'UTC 12-18 15:00 = KST 12-19 00:00');
  C(L.kstDay(Date.UTC(2026,11,18,14,59,59))===DAY1,'1초 앞은 아직 12-18 (KST 날짜 경계)');
  C(L.cutoffOf(DAY2)===Date.UTC(2026,11,18,15,0,0)/1000,'마감 = 그날 0시 KST = 전날 15:00 UTC');
  C(L.kstDay(L.cutoffOf(DAY2)*1000)===DAY2,'마감을 다시 날짜로 돌리면 같은 날');
  C(L.cutoffOf('2026-13-99')===null&&L.cutoffOf('')===null,'날짜 꼴이 아니면 null');
  /* 마감까지 닫힌 봉만 */
  const span=900,cut=L.cutoffOf(DAY2);
  const arr=T.synth(40,cut-30*span,span);
  const keep=T.cutBars(arr,cut,span);
  C(keep.length===30,`마감까지 닫힌 봉만 남긴다 (40봉 → ${keep.length}봉)`);
  C(keep[keep.length-1].time+span===cut,'마지막 봉은 마감에 꼭 닫힌 봉');
  C(T.cutBars(arr,null,span).length===40,'마감이 없으면 그대로');
  /* 그날 언제 열어도 같은 자료 — 봉을 더 붙여도 자른 뒤가 같다 */
  const later=T.synth(60,cut-30*span,span);
  C(J(T.cutBars(later,cut,span))===J(keep),'그날 늦게 열어 봉이 더 쌓여도 마감까지는 같은 봉');
}

/* ===================== 2. 지문 = 마감 + 지금 설정 ===================== */
{
  const cfg=Object.assign({},L.DEMOCFG),cut=L.cutoffOf(DAY2);
  const a=L.fpOf({cutoff:cut,cfg,N:4,M:2,margin:100,base:10000});
  const b=L.fpOf({cutoff:cut,cfg:Object.assign({},cfg),N:4,M:2,margin:100,base:10000});
  C(a===b&&/^[0-9a-f]{16}$/.test(a),`같은 마감·같은 설정이면 같은 지문 (${a})`);
  C(a!==L.fpOf({cutoff:cut,cfg:Object.assign({},cfg,{mb:4}),N:4,M:2,margin:100,base:10000}),'설정이 하나라도 다르면 지문이 다르다');
  C(a!==L.fpOf({cutoff:L.cutoffOf(DAY1),cfg,N:4,M:2,margin:100,base:10000}),'마감이 다르면 지문이 다르다');
  C(a!==L.fpOf({cutoff:cut,cfg,N:14,M:2,margin:100,base:10000}),'창 길이가 다르면 지문이 다르다');
  C(T.canon({b:1,a:[2,{d:1,c:2}]})==='{"a":[2,{"c":2,"d":1}],"b":1}','칸 차례를 고정한 JSON');
}

/* ===================== 3. 한 판 돌리기 — 같은 입력이면 같은 줄 ===================== */
const res1=L.runAll(L.demoInput(DAY2));
const row1=L.rowOf(res1,Object.assign({},L.DEMOMETA,{at:Date.UTC(2026,11,19,1,2,3)}));
{
  const res2=L.runAll(L.demoInput(DAY2));
  const row2=L.rowOf(res2,Object.assign({},L.DEMOMETA,{at:Date.UTC(2026,11,19,1,2,3)}));
  C(L.exportJson(row1)===L.exportJson(row2),'같은 마감·같은 설정이면 이력 한 줄이 글자까지 같다');
  C(row1.day===DAY2&&row1.cutoff===L.cutoffOf(DAY2),'줄의 날짜·마감이 마감 시각에서 나온다');
  C(/^[0-9a-f]{16}$/.test(row1.fp),'줄에 지문이 적힌다');
  C(row1.src==='A','브라우저 계산은 src=A');
  /* 조각내어 돌려도 같은 결과 — 화면 진행 줄 */
  const job=L.plan(L.demoInput(DAY2));const phases=[];
  C(job.result===null&&job.total===null,'일감은 처음에 result 가 비어 있다');
  let guard=0;while(job.result===null&&guard++<500){job.step();phases.push(job.phase)}
  C(job.total>1&&job.done===job.total,`조각마다 돌아온다 (${phases.join(' · ')})`);
  C(J(job.result)===J(res1),'조각내어 돌린 결과 = 한 번에 돌린 결과');
  C(L.exportJson(L.rowOf(job.result,Object.assign({},L.DEMOMETA,{at:Date.UTC(2026,11,19,1,2,3)})))===L.exportJson(row1),
    '조각내어 돌려도 이력 한 줄이 글자까지 같다');
}

/* ===================== 4. 관문 기록이 엔진(tuner.js) 값과 같은지 ===================== */
{
  const dropped=res1.rows.filter(r=>r.gate!==null);
  C(row1.gates.length===dropped.length,`버린 값 수가 같다 (${row1.gates.length}개)`);
  C(row1.gates.every((g,i)=>g.key===dropped[i].key&&g.gate===dropped[i].gate&&g.why===dropped[i].why
    &&g.to===dropped[i].to&&g.score===(dropped[i].score==null?null:dropped[i].score)),
    '버린 값·걸린 관문·까닭·점수가 tuner.js 가 내놓은 그대로');
  C(J(row1.counts)===J(res1.counts),'관문별 수도 그대로');
  C(dropped.length>0,`이 판에서 실제로 걸린 후보가 있다 (${J(res1.counts)})`);
  /* 표본 수 */
  C(row1.n.cur===res1.curStat.n&&row1.stat.cur.n===res1.curStat.n,`표본 수(지금 값 거래 수) ${row1.n.cur}건`);
  C(row1.n.cand===res1.rows.length,'후보 수도 적는다');
  C(row1.n.bars===res1.bars&&res1.bars===780,`쓴 봉 수를 적는다 (${row1.n.bars}봉 — 마감 뒤 20봉은 뺐다)`);
  C(row1.stat.score===res1.curScore.score,'지금 값 점수가 같다');
  C(row1.reco===null||row1.reco.score===res1.reco.score,'추천 점수도 같다');
}

/* ===================== 5. 하루 한 줄 자물쇠 ===================== */
{
  let st=L.empty();
  const a=L.put(st,row1);
  C(a.ok&&a.status==='새 줄'&&a.state.hist.length===1,'첫 줄이 쌓인다');
  const b=L.put(a.state,row1);
  C(b.ok&&b.status==='이미 있음'&&b.state.hist.length===1,'같은 날 두 번 돌려도 한 줄');
  C(L.exportJson(b.state.hist[0])===L.exportJson(row1),'그 한 줄은 처음 줄 그대로');
  /* 같은 날인데 지문이 다르면 — 덮지 않고 무엇이 다른지 */
  const other=L.rowOf(L.runAll(Object.assign(L.demoInput(DAY2),{cur:Object.assign({},L.DEMOCFG,{mb:4})})),
    Object.assign({},L.DEMOMETA,{at:1}));
  C(other.fp!==row1.fp,'설정을 바꾸면 지문이 달라진다');
  const c=L.put(a.state,other);
  C(!c.ok&&c.status==='지문 다름','같은 날 지문이 다르면 받지 않는다');
  C(c.state.hist.length===1&&L.exportJson(c.state.hist[0])===L.exportJson(row1),'덮어쓰지 않는다');
  C(c.diff.some(d=>d.what==='설정 mb'&&d.from===3&&d.to===4),`무엇이 다른지 돌려준다 (${J(c.diff)})`);
  /* 날짜가 다르면 새 줄 */
  const d2=L.rowOf(L.runAll(L.demoInput(DAY1)),Object.assign({},L.DEMOMETA,{at:2}));
  const d=L.put(a.state,d2);
  C(d.ok&&d.state.hist.length===2,'날짜가 다르면 줄이 는다');
  C(d.state.hist[0].day===DAY2&&d.state.hist[1].day===DAY1,'새 날짜가 앞으로 온다');
  C(d.state.day===DAY2&&d.state.fp===row1.fp,'머리 요약은 맨 앞 줄을 가리킨다');
}

/* ===================== 6. "안 돌림" 날과 나중에 채우기 (대표 지시 3번) ===================== */
{
  let st=L.empty();
  const sk=L.skipRow(DAY2,'그날 관리자 화면을 열지 않음');
  C(sk.src==='skip'&&sk.cutoff===L.cutoffOf(DAY2)&&sk.reco===null,'"안 돌림" 줄에도 그 날짜 마감이 적힌다');
  const a=L.put(st,sk);
  C(a.ok&&a.state.hist.length===1&&L.isSkip(a.state.hist[0]),'"안 돌림"으로 남는다');
  const b=L.put(a.state,sk);
  C(b.state.hist.length===1,'"안 돌림"을 두 번 넣어도 한 줄');
  /* 나중에 그 날짜 마감으로 채우기 — A(브라우저)든 B(붙여넣기)든 */
  const f=L.fill(a.state,row1);
  C(f.ok&&f.status==='채움'&&f.state.hist.length===1&&!L.isSkip(f.state.hist[0]),'"안 돌림" 줄을 그 날짜 마감으로 채운다');
  C(f.state.hist[0].cutoff===L.cutoffOf(DAY2),'채운 줄의 마감이 그 날짜 0시(KST)');
  C(L.put(f.state,sk).state.hist[0].src==='A','채운 뒤에는 "안 돌림"이 덮지 못한다');
}

/* ===================== 7. 이력 50건 자르기 ===================== */
{
  let st=L.empty();
  for(let i=0;i<60;i++){
    const day='2026-'+String(1+Math.floor(i/28)).padStart(2,'0')+'-'+String(1+(i%28)).padStart(2,'0');
    const r=L.skipRow(day,'모의');st=L.put(st,r).state;
  }
  C(st.hist.length===L.CAP&&L.CAP===50,`이력은 최근 ${L.CAP}건만 (${st.hist.length})`);
  C(st.hist[0].day>st.hist[49].day,'새 것이 앞');
}

/* ===================== 8. 불러오기 — 옛 자료를 불러와도 안 깨진다 ===================== */
{
  const KEY=L.KEY;
  localStorage._={};
  C(J(L.load())===J(L.empty())&&L.load().bad===null,'① 키가 없으면 빈 상태');
  localStorage._[KEY]='{이건 JSON이 아니다';
  let st=L.load();C(st.hist.length===0&&st.bad==='parse','② 망가진 글자여도 터지지 않는다');
  localStorage._[KEY]=JSON.stringify({v:99,hist:[{day:DAY2}]});
  st=L.load();C(st.hist.length===0&&st.bad==='v','③ v 가 다르면 빈 상태로 시작');
  localStorage._[KEY]=JSON.stringify({v:1});
  st=L.load();C(st.hist.length===0&&st.bad===null&&st.day===null,'④ 칸이 모자라도 빈 상태로 읽는다');
  localStorage._[KEY]=JSON.stringify({v:1,hist:[{day:DAY2,src:'A'},null,7,'x',{nope:1},{day:'엉망'}]});
  st=L.load();C(st.hist.length===1&&st.hist[0].day===DAY2,'⑤ 쓰레기 줄은 버리고 쓸 수 있는 줄만 남긴다');
  C(st.hist[0].gates.length===0&&J(st.hist[0].diff)==='{}','⑥ 모자란 칸은 빈 값으로 채운다');
  localStorage._[KEY]=JSON.stringify({v:1,hist:[]});
  C(L.load().hist.length===0,'⑦ 빈 이력도 그대로');
  /* 저장 → 불러오기 한 바퀴 */
  localStorage._={};
  const put=L.put(L.empty(),row1);
  C(L.save(put.state)===true,'저장된다');
  const back=L.load();
  C(back.hist.length===1&&L.exportJson(back.hist[0])===L.exportJson(row1),'불러온 줄이 글자까지 같다');
  C(back.day===DAY2&&back.fp===row1.fp&&J(back.diff)===J(row1.diff),'머리 요약도 같이 돌아온다');
  C(L.clear()===true&&L.load().hist.length===0,'지우면 빈 상태');
}

/* ===================== 9. B — 붙여넣기 (대표 지시 4번) ===================== */
{
  const text=L.exportJson(row1);
  let st=L.empty();
  /* 맞는 것은 받는다 */
  let r=L.accept(st,text,{day:DAY2});
  C(r.ok&&r.state.hist.length===1&&r.state.hist[0].src==='B','버전·날짜·지문이 맞으면 받는다 (src=B)');
  C(r.state.hist[0].fp===row1.fp,'받은 줄의 지문이 같다');
  /* 거절 — 버전 */
  const vbad=JSON.stringify({kind:'lux_tuner_row',v:2,row:row1});
  C(L.accept(st,vbad).ok===false&&/버전/.test(L.accept(st,vbad).why),'버전이 다르면 거절');
  /* 거절 — 날짜 */
  C(L.accept(st,text,{day:DAY1}).ok===false&&/날짜/.test(L.accept(st,text,{day:DAY1}).why),'날짜가 다르면 거절');
  /* 거절 — 지문 (설정만 몰래 바꾼 것) */
  const tampered=JSON.parse(text);tampered.row.cur.mb=4;
  const t1=L.accept(st,JSON.stringify(tampered),{day:DAY2});
  C(!t1.ok&&/지문/.test(t1.why),`지문이 안 맞으면 거절 (${t1.why})`);
  /* 거절 — 마감이 그 날짜 0시가 아님 */
  const t2o=JSON.parse(text);t2o.row.cutoff=t2o.row.cutoff+60;
  const t2=L.accept(st,JSON.stringify(t2o),{day:DAY2});
  C(!t2.ok&&/마감/.test(t2.why),'마감이 그 날짜 0시(KST)가 아니면 거절');
  /* 거절 — JSON 이 아니거나 남의 글 */
  C(L.accept(st,'그냥 글').ok===false,'JSON 이 아니면 거절');
  C(L.accept(st,'{"v":1}').ok===false,'kind 가 없으면 거절');
  /* 같은 날 A 값이 있고 지문이 다르면 덮지 않고 알린다 */
  const aSt=L.put(L.empty(),row1).state;
  const other=L.rowOf(L.runAll(Object.assign(L.demoInput(DAY2),{cur:Object.assign({},L.DEMOCFG,{mb:4})})),
    Object.assign({},L.DEMOMETA,{at:1,src:'B'}));
  const cl=L.accept(aSt,L.exportJson(other),{day:DAY2});
  C(!cl.ok&&cl.status==='지문 다름','같은 날 A 값과 지문이 다르면 안 덮는다');
  C(cl.diff.some(d=>d.what==='설정 mb'),`무엇이 다른지 돌려준다 (${J(cl.diff.map(d=>d.what))})`);
  C(L.exportJson(cl.state.hist[0])===L.exportJson(row1),'A 값이 그대로 남는다');
  /* 같은 날 같은 지문이면 한 줄 그대로 */
  const same=L.accept(aSt,text,{day:DAY2});
  C(same.ok&&same.status==='이미 있음'&&same.state.hist.length===1,'같은 날 같은 지문이면 한 줄 그대로');
  /* "안 돌림" 날을 붙여넣기로 채우기 */
  const skSt=L.put(L.empty(),L.skipRow(DAY2,'안 돌림')).state;
  const fl=L.accept(skSt,text,{day:DAY2});
  C(fl.ok&&fl.status==='채움'&&fl.state.hist[0].src==='B','"안 돌림" 날은 붙여넣기로 채워진다');
}

/* ===================== 10. 화면이 쓸 숫자 ===================== */
{
  let st=L.empty();
  st=L.put(st,L.skipRow('2026-12-15','안 돌림')).state;
  st=L.put(st,L.rowOf(L.runAll(L.demoInput(DAY1)),Object.assign({},L.DEMOMETA,{at:1}))).state;
  st=L.put(st,row1).state;
  const sh=L.shadow(st,DAY2);
  C(sh.days===5&&sh.from==='2026-12-15'&&sh.rows===3,`섀도 기간 ${sh.days}일째 (12-15 ~ 12-19) · 줄 ${sh.rows}개`);
  C(sh.ran===2,'그 가운데 실제로 돌린 날 2개');
  C(L.shadow(L.empty(),DAY2).days===0,'이력이 없으면 0일째');
  /* trOn=0.3 이 1등이었던 날 수 */
  const fake=L.skipRow('2026-12-10','모의');fake.top={key:'trOn',from:0.4,to:0.3,score:2.1};
  const st2=L.put(st,fake).state;
  C(L.trOnTop(st2)===1,'trOn 0.3 이 1등이었던 날을 센다');
  C(L.trOnTop(st)===0,'1등이 아니면 세지 않는다');
  C(L.recent(st,2).length===2,'최근 몇 줄만 보여 주기');
  C(L.r2(1.2345)===1.23&&L.r2(-1.236)===-1.24&&L.r2(141)===141,'금액·비율은 두 자리');
}

/* ===================== 11. 지키는 것 ===================== */
{
  const src=fs.readFileSync(path.join(__dirname,'..','lux_tuner.js'),'utf8');
  const code=src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
  C(L.KEY==='lux_tuner'&&/^lux_/.test(L.KEY),'저장 키는 lux_tuner');
  const keys=touched.filter(t=>t[1]!=='lux_tuner');
  C(keys.length===0,`시험하는 동안 건드린 키는 lux_tuner 뿐 (${J(keys)})`);
  const lits=(code.match(/'lux_[A-Za-z0-9_]*'/g)||[]).filter((v,i,s)=>s.indexOf(v)===i);
  C(J(lits)===J(["'lux_tuner'","'lux_tuner_row'"]),`코드에 적힌 lux_ 글자는 저장 키 하나와 붙여넣기 이름뿐 (${J(lits)})`);
  const io_=(code.match(/\.(get|set|remove)Item\(([^,)]*)/g)||[]).map(x=>x.replace(/^\./,''));
  C(io_.length===3&&io_.every(x=>/\(KEY$/.test(x)),`저장소는 KEY(=lux_tuner) 로만 드나든다 (${J(io_)})`);
  C(!/localStorage\.clear|sessionStorage\.clear/.test(code),'clear() 는 쓰지 않는다');
  C(!/Date\.now\(/.test(code),'lux_tuner.js 는 Date.now() 를 부르지 않는다 (때는 밖에서 받는다)');
  C(!/Math\.random\(/.test(code),'lux_tuner.js 는 Math.random() 을 부르지 않는다');
  C(!/writeFileSync|appendFileSync/.test(code),'lux_tuner.js 는 파일을 쓰지 않는다');
  C(!/api\.bybit|supabase/i.test(code),'바깥 주소가 없다');
  C(!/tunerAuto|자동 적용/.test(code),'자동 적용 스위치가 없다 (대표 결정 — 기록만)');
  C(!/S\.ex\.cfg|setCfg|lux_sig_preset/.test(code),'실제 설정(엔진·프리셋)에는 손대지 않는다');
  /* 계산은 tools/tuner.js 한 벌 */
  const calcSrc=fs.readFileSync(path.join(__dirname,'..','tools','tuner.js'),'utf8');
  const calcCode=calcSrc.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
  C(!/Date\.now\(|Math\.random\(/.test(calcCode),'tools/tuner.js 도 시계·난수를 부르지 않는다');
  C(!/document\.|window\.|localStorage|fetch\(/.test(calcCode),'tools/tuner.js 는 DOM·저장소를 모른다 (브라우저에서도 그대로)');
  C(/globalThis\.LuxTunerCalc=/.test(calcCode),'tools/tuner.js 는 브라우저 전역 LuxTunerCalc 로도 붙는다');
  C(!/function\s+(scoreOf|gateSeg|deltaTrades)/.test(code),'저장 쪽에는 점수·관문 계산을 베끼지 않았다');
  C(L.calc()===T,'lux_tuner.js 가 쓰는 계산 묶음 = tools/tuner.js 그것 하나');
}

/* ===================== 12. 대표 지시 7번 — node 쪽 고정 글자 ===================== */
{
  const a=L.demo(DAY2),b=L.demo(DAY2);
  C(a===b,'같은 마감·같은 설정이면 node 결과가 글자까지 같다');
  C(a.length>200&&/"kind":"lux_tuner_row"/.test(a),`맞춰 보기 글자 ${a.length}자`);
  C(a!==L.demo(DAY1),'마감이 다르면 글자도 다르다');
  if(process.argv[2]==='--demo'){console.log(a);}
}

/* ===================== 13. 그날 쓴 프리셋 (대표 결정 2026-12-19) ===================== */
/* 실제로 매매에 쓰이는 값은 L001 의 lux_fauto = {프리셋 이름, 증거금, 배율} 이다.
   화면(admin.html)이 읽어 meta.pre 로 넘긴다. 여기서는 그것을 줄에 적고 지문에 넣는 일만 한다.
   dflt=true 는 lux_fauto 가 없거나 망가져 srv 로 놓았다는 표시 — 지문에는 넣지 않는다. */
{
  const PRE={name:'t1h',mg:100,lev:20,dflt:false};
  const mk=p=>L.rowOf(L.runAll(L.demoInput(DAY2)),Object.assign({},L.DEMOMETA,{at:1,pre:p}));
  /* ① 줄에 그대로 남는다 */
  const rp=mk(PRE);
  C(!!rp.pre&&rp.pre.name==='t1h'&&rp.pre.mg===100&&rp.pre.lev===20&&rp.pre.dflt===false,
    `① 그날 쓴 프리셋이 줄에 남는다 (${J(rp.pre)})`);
  /* ② name·mg·lev 가 바뀌면 지문이 달라진다 (셋 각각) */
  const fName=mk({name:'srv',mg:100,lev:20,dflt:false}).fp;
  const fMg  =mk({name:'t1h',mg:200,lev:20,dflt:false}).fp;
  const fLev =mk({name:'t1h',mg:100,lev:10,dflt:false}).fp;
  C(rp.fp!==fName,'② 프리셋 이름이 다르면 지문이 다르다');
  C(rp.fp!==fMg,'② 증거금이 다르면 지문이 다르다');
  C(rp.fp!==fLev,'② 배율이 다르면 지문이 다르다');
  C(new Set([rp.fp,fName,fMg,fLev]).size===4,'② 셋이 서로 다른 입력으로 읽힌다');
  /* ③ dflt 만 다르면 같은 입력 */
  C(mk({name:'srv',mg:100,lev:20,dflt:true}).fp===fName,'③ dflt 만 다르면 지문은 같다 (같은 srv 면 같은 입력)');
  C(mk(PRE).fp===rp.fp,'③ 같은 프리셋이면 지문도 그대로');
  /* ④ meta.pre 없이 들어와도 안 깨진다 — 옛 줄과 글자까지 같다 */
  const rn=L.rowOf(L.runAll(L.demoInput(DAY2)),Object.assign({},L.DEMOMETA,{at:1}));
  C(rn.pre===null,'④ meta.pre 가 없으면 row.pre = null');
  C(rn.fp===row1.fp,'④ pre 가 없으면 지문은 지금까지와 똑같이 셈한다 (옛 줄과 같은 지문)');
  C(rn.fp!==rp.fp,'④ pre 가 붙은 줄과는 다른 입력');
  C(L.skipRow(DAY2,'안 돌림').pre===null,'④ "안 돌림" 줄도 pre = null');
  /* ⑤ pre 칸이 없는 옛 저장 자료를 불러와도 안 깨진다 */
  localStorage._={};
  const old=JSON.parse(L.exportJson(rn)).row;delete old.pre;
  localStorage._[L.KEY]=JSON.stringify({v:1,day:DAY2,hist:[old]});
  let ost=L.load();
  C(ost.hist.length===1&&ost.hist[0].day===DAY2&&ost.hist[0].pre===null,'⑤ pre 칸이 없는 옛 줄도 읽힌다 (pre=null)');
  localStorage._[L.KEY]=JSON.stringify({v:1,hist:[{day:DAY2,src:'A',pre:'망가짐'},{day:DAY1,src:'A',pre:{mg:1}}]});
  ost=L.load();
  C(ost.hist.length===2&&ost.hist[0].pre===null&&ost.hist[1].pre===null,'⑤ pre 가 망가졌으면 null 로 두고 줄은 산다');
  /* 저장 → 불러오기 한 바퀴 (pre 가 그대로) */
  localStorage._={};
  const ps=L.put(L.empty(),rp);L.save(ps.state);
  const back=L.load();
  C(back.hist.length===1&&J(back.hist[0].pre)===J(rp.pre),'⑤ 저장했다 불러와도 프리셋이 그대로');
  C(L.exportJson(back.hist[0])===L.exportJson(rp),'⑤ 한 바퀴 돌아도 글자까지 같다');
  localStorage._={};
  /* ⑥ 붙여넣기 — 프리셋이 다른 줄은 안 받고, 사람 말로 무엇이 다른지 알려 준다 */
  const aSt=L.put(L.empty(),rp).state;
  const want=[['name','srv','프리셋'],['mg',200,'증거금'],['lev',10,'배율']];
  for(const [k,v,word] of want){
    const o=Object.assign({},PRE);o[k]=v;
    const r=L.accept(aSt,L.exportJson(mk(o)),{day:DAY2});
    C(!r.ok&&r.status==='지문 다름',`⑥ ${word}이 다른 줄은 안 받는다`);
    C(r.diff.some(d=>d.what===word),`⑥ 무엇이 다른지 '${word}' 라고 알려 준다 (${J(r.diff.map(d=>d.what))})`);
    C(L.exportJson(r.state.hist[0])===L.exportJson(rp),`⑥ ${word}이 달라도 원래 줄은 그대로 남는다`);
  }
  /* 같은 프리셋이면 그대로 받는다 */
  const ok1=L.accept(aSt,L.exportJson(mk(PRE)),{day:DAY2});
  C(ok1.ok&&ok1.status==='이미 있음','⑥ 같은 프리셋·같은 지문이면 한 줄 그대로');
  C(J(L.whatDiffers(rp,mk(PRE)))==='[]','⑥ 같은 프리셋이면 다른 것이 없다');
  /* dflt 만 다른 줄은 받는다 (같은 입력) */
  const dSt=L.put(L.empty(),mk({name:'srv',mg:100,lev:20,dflt:true})).state;
  const ok2=L.accept(dSt,L.exportJson(mk({name:'srv',mg:100,lev:20,dflt:false})),{day:DAY2});
  C(ok2.ok,'⑥ dflt 만 다른 줄은 같은 입력이라 받는다');
  /* 한쪽에만 pre 가 있을 때도 사람 말로 */
  C(L.whatDiffers(rn,rp).some(d=>d.what==='프리셋'),'⑥ 한쪽에만 프리셋이 있으면 프리셋이 다르다고 한다');
}

/* ===================== 7. 조각 하나가 화면을 오래 붙잡지 않는가 (2026-12-21) =====================
   관리자 화면을 그날 처음 열면 학습기가 돈다. 조각 하나가 오래 돌면 그동안 브라우저 주 가닥이 멈춘다
   — "페이지가 응답하지 않습니다"의 원인이었다(후보 하나가 통째로 한 조각이라 3.5초씩 얼어붙었다).
   3,000봉(실제 화면과 같은 수)으로 plan()을 끝까지 돌리며 **가장 긴 조각**을 잰다.
   문턱은 기계가 느릴 수 있어 넉넉히 80ms. 셈이 바뀌면 안 되므로 결과도 run()과 견준다. */
{
  const arr=T.synth(3000,Date.UTC(2026,10,1)/1000,900);
  /* 후보는 mb 하나(±1칸 = 2개)로 줄여 시험 시간을 아낀다 — 조각 크기는 봉 수가 정하므로 가장 긴 조각은 그대로 드러난다
     (지금 값·고르는 창·장세 구간 3,000봉 전체·확인 기간을 모두 거친다) */
  const inp={arr,cur:Object.assign({},L.DEMOCFG),day:0,N:14,M:5,margin:100,gaps:null,keys:['mb']};
  const job=T.plan(inp);
  let cnt=0,worst=0,tot=0,where='';
  while(job.result===null&&cnt<200000){
    const t0=process.hrtime.bigint();job.step();
    const ms=Number(process.hrtime.bigint()-t0)/1e6;
    tot+=ms;cnt++;if(ms>worst){worst=ms;where=job.phase}
  }
  C(job.result!==null,'3,000봉 일감이 끝까지 돈다');
  C(cnt>=200,`조각이 잘게 나뉜다 (${cnt}조각 · 합계 ${Math.round(tot)}ms)`);
  C(worst<=80,`가장 긴 조각 ${worst.toFixed(1)}ms ≤ 80ms (${where})`);
  C(T.canon(job.result.rows)===T.canon(T.run(inp).rows),'잘게 나눠도 관문 기록이 한 번에 돌린 것과 같다');
}

console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0);
