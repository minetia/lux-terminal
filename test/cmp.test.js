// lux_cmp.js 시험 — 서버·화면 판단 봉별 대조 (모의 자료)
const C=require('../lux_cmp.js');
let bad=0,n=0;const ok=(c,m)=>{n++;if(!c){bad++;console.log('실패: '+m)}};
const Sig={known:p=>['srv','srv_stk','stk_old'].includes(p),preName:p=>p==='stk_old'?'srv_stk':p};

// 1. 판단기록: 같음 · 이유 다름 · 화면만 · 서버만 · 서버 시작 전 제외
const bDec=[
 {pre:'srv_stk',tf:'15m',bar:1000,src:'bar',side:-1,act:'skip',why:'[배열 필터] 숏 진입 안 함 — 혼조 (새 진입 없음)'},
 {pre:'stk_old',tf:'15m',bar:1900,src:'bar',side:1,act:'enter',why:'진입'},           // 옛 이름 → srv_stk 로 맞춤
 {pre:'srv_stk',tf:'15m',bar:2800,src:'bar',side:1,act:'skip',why:'신호가 너무 묵었어요'}, // 화면만
 {pre:'srv_stk',tf:'15m',bar:100,src:'bar',side:1,act:'enter',why:'서버 전'},          // 서버 시작 전
];
const sDec=[
 {preset:'srv_stk',tf:'15m',bar_t:1000,src:'bar',side:-1,act:'skip',why:'[배열 필터] 숏 진입 안 함 — 혼조 (새 진입 없음)'},
 {preset:'srv_stk',tf:'15m',bar_t:'1900',src:'bar',side:1,act:'skip',why:'심판이 막았어요: K'},  // 문자열 숫자도 받음
 {preset:'srv_stk',tf:'15m',bar_t:3700,src:'bar',side:-1,act:'hold',why:'이미 보유 — 유지'},   // 서버만
];
let r=C.compare({bDec,sDec,Sig});
ok(r.from===1000,'구간 시작 = 서버 첫 봉 '+r.from);
ok(r.dec.same===1&&r.dec.diff===1&&r.dec.onlyB===1&&r.dec.onlyS===1,'판단 건수 '+JSON.stringify(r.dec));
const d=r.rows.find(x=>x.st==='diff');
ok(d&&d.bar===1900&&/판단 다름/.test(d.why)&&/이유 다름/.test(d.why)&&d.pre==='srv_stk','다른 줄과 까닭 '+JSON.stringify(d&&d.why));
ok(!r.rows.some(x=>x.bar===100),'서버 시작 전 봉은 세지 않음');
ok(Math.abs(r.rate-0.5)<1e-9,'일치율 = 같음/(같음+다름) = 0.5');
ok(r.rows[0].bar===3700,'새 봉이 앞');

// 2. 신호로그: 막은 이유 다름(21:15 사례) · ok 다름 · 같음
const bSig=[{bar_t:1000,tf:'15m',preset:'srv',side:1,ok:false,blk:'[배열 필터] 롱 진입 안 함 — 혼조'},
 {bar_t:1900,tf:'15m',preset:'srv',side:-1,ok:true,blk:null},{bar_t:2800,tf:'15m',preset:'srv',side:1,ok:false,blk:'심판 K'}];
const sSig=[{bar_t:1000,tf:'15m',preset:'srv',side:1,ok:false,blk:'K 과매도 고착(추세 약세)'},
 {bar_t:1900,tf:'15m',preset:'srv',side:-1,ok:true,blk:null},{bar_t:2800,tf:'15m',preset:'srv',side:1,ok:true,blk:null}];
r=C.compare({bSig,sSig,Sig});
ok(r.sig.same===1&&r.sig.diff===2,'신호 건수 '+JSON.stringify(r.sig));
ok(r.rows.find(x=>x.bar===1000).why==='막은 이유 다름','21:15 사례: 막은 이유 다름');
ok(/진입 가능 다름/.test(r.rows.find(x=>x.bar===2800).why),'ok 다름');

// 3. 망가진 입력에도 터지지 않음
r=C.compare({bDec:'x',sDec:[null,1,{}],bSig:null,sSig:[{bar_t:'a'}]});
ok(r.n.same===0&&r.n.diff===0&&r.rate===null&&r.from===null,'망가진 입력 → 빈 결과');
r=C.compare();ok(r.rows.length===0,'인자 없음');

// 4. 서버 자료만 있고 화면 자료 없음 → 모두 서버만
r=C.compare({sDec,Sig});ok(r.n.onlyS===3&&r.rate===null,'화면 자료 없음 → 일치율 없음');

console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exitCode=bad?1:0;
