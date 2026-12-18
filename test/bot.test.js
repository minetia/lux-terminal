/* node test/bot.test.js — 3-1단계: 모의 자동매매 엔진(분할매수·그리드) 시험 (외부 라이브러리 없음) */
const Lux=require('../lux_engine.js');
let sd=4242;const rnd=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296},ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=a=>a[ri(0,a.length-1)];
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const throws=(f,re)=>{try{f();return false}catch(e){return re?re.test(e.message):true}};
const same=(S,f)=>{const b=JSON.stringify(S);let e=false;try{f()}catch{e=true}return e&&JSON.stringify(S)===b};
const MIN=60000,U=1e6,BI=BigInt;
const tk=(now,px,at=now)=>({now,px,at});
/* 시험 회원들에게 시험 USDT를 넉넉히 만들어 준다(변환으로) */
function world(){const S=Lux.seed();Lux.setCfg(S,{dayMaxLux:0});Lux.botSwitch(S,true);
 for(const id of[1,2,3]){Lux.credit(S,id,2e6,'시험');const t=Date.now(),q=Lux.quote(S,id,'LUX','tUSDT',2e6,{btc:null,now:t});Lux.convert(S,id,q,t+1)}
 return S}
const spotU=(S,id)=>Lux.exBal(S,id,'spot','tUSDT');
let nc=0;const dca=(o={})=>({type:'dca',name:'적립'+(++nc),budget:1000*U,intervalMin:15,perUsdt:100*U,tpBp:0,firstNow:true,...o});
const grid=(o={})=>({type:'grid',name:'그리드'+(++nc),budget:1000*U,low:80000*U,high:100000*U,cells:4,perCell:100*U,stopPx:0,...o});
const sumAll=S=>{const t={tUSDT:0,tBTC:0};for(const e of S.ex.led)t[e.asset]+=e.amt;return t};
const seedSum=S=>{const t={tUSDT:0,tBTC:0};for(const e of S.ex.led)if(e.kind==='seed')t[e.asset]+=e.amt;return t};

/* 1. 기본값과 켜짐/꺼짐 */
{const S=Lux.seed();T(S.ex.cfg.botFeeBp===10&&S.ex.cfg.botMax===5&&S.ex.cfg.botMinMin===15&&S.ex.cfg.botOn===false,'기본값: 봇 수수료 0.1%(10bp)·최대 5개·최소 15분·전체 스위치 꺼짐');
 T(same(S,()=>Lux.botCreate(S,1,dca(),1)),'전체 스위치가 꺼져 있으면 봇을 못 만듦');
 Lux.botSwitch(S,true);T(S.ex.cfg.botOn===true&&Lux.check(S),'스위치 켬');
 Lux.setCfg(S,{botFeeBp:0});T(S.ex.cfg.botFeeBp===0,'봇 수수료 0 설정');Lux.setCfg(S,{botFeeBp:30});T(S.ex.cfg.botFeeBp===30,'봇 수수료 30 설정');
 T(throws(()=>Lux.setCfg(S,{botFeeBp:1001}))&&throws(()=>Lux.setCfg(S,{botMax:0}))&&throws(()=>Lux.setCfg(S,{botMinMin:0})),'봇 설정 범위 밖 거부');}

/* 2. 옛 자료(봇 항목 없음)가 그대로 열린다 */
{const S=Lux.seed();delete S.ex.cfg.botOn;delete S.ex.cfg.botFeeBp;delete S.ex.cfg.botMax;delete S.ex.cfg.botMinMin;delete S.ex.cfg.botMinDropBp;delete S.ex.bots;delete S.ex.bt;
 T(Lux.check(S),'봇 항목이 없는 옛 자료도 check 통과');const j=JSON.stringify(S);Lux.botTick(S,tk(1,9e10));T(Lux.check(S),'옛 자료에 botTick을 해도 통과');
 const S2=JSON.parse(j);Lux.botSwitch(S2,true);Lux.credit(S2,1,1e6,'시험');const t=1;Lux.convert(S2,1,Lux.quote(S2,1,'LUX','tUSDT',1e6,{btc:null,now:t}),t+1);
 T(Lux.botCreate(S2,1,dca(),5)===1&&Lux.check(S2),'옛 자료에서도 봇 만들기 가능, 기본 수수료는 0.1%');}

/* 3. 만들기: 검사와 예산 이동, 실패하면 한 글자도 안 바뀜 */
{const S=world(),b0=spotU(S,1),t0=sumAll(S);
 const id=Lux.botCreate(S,1,dca(),1000);T(id===1,'봇 번호 1');T(spotU(S,1)===b0-1000*U&&Lux.botBal(S,id,'tUSDT')===1000*U,'예산이 현물 → 봇 계정으로 이동');
 T(S.ex.bots[0].st==='off','만든 직후는 꺼짐');T(Lux.check(S)&&sumAll(S).tUSDT===t0.tUSDT&&sumAll(S).tBTC===t0.tBTC,'만든 뒤 check·총량 불변');
 T(same(S,()=>Lux.botCreate(S,1,dca({intervalMin:14}),1)),'분할매수 간격 15분 미만 거부');
 T(same(S,()=>Lux.botCreate(S,1,dca({perUsdt:2000*U}),1)),'1회 금액이 예산보다 크면 거부');
 T(same(S,()=>Lux.botCreate(S,1,dca({budget:spotU(S,1)+1}),1)),'현물 잔액보다 큰 예산 거부');
 T(same(S,()=>Lux.botCreate(S,1,dca({budget:0.5*U,perUsdt:0.5*U}),1)),'1 시험 USDT 미만 거부');
 T(same(S,()=>Lux.botCreate(S,1,{type:'x',budget:100*U},1))&&same(S,()=>Lux.botCreate(S,1,dca({budget:1.5}),1)),'없는 전략·소수 예산 거부');
 T(same(S,()=>Lux.botCreate(S,1,grid({high:80000*U}),1))&&same(S,()=>Lux.botCreate(S,1,grid({cells:1}),1))&&same(S,()=>Lux.botCreate(S,1,grid({cells:51}),1))&&same(S,()=>Lux.botCreate(S,1,grid({stopPx:81000*U}),1))&&same(S,()=>Lux.botCreate(S,1,grid({high:80003,low:80000*U-0,cells:4}),1)),'그리드 범위·칸 수·손절가 검사');
 T(same(S,()=>Lux.botCreate(S,99,dca(),1)),'없는 회원 거부');
 for(let i=0;i<4;i++)Lux.botCreate(S,1,dca({budget:10*U,perUsdt:5*U}),1);T(S.ex.bots.length===5,'봇 5개까지 만들어짐');
 T(same(S,()=>Lux.botCreate(S,1,dca({budget:10*U,perUsdt:5*U}),1)),'6번째 봇 거부(회원당 최대 5개)');
 T(Lux.botCreate(S,2,dca({budget:10*U,perUsdt:5*U}),1)===6,'다른 회원은 따로 셈');
 Lux.botClose(S,1,5,null);T(Lux.botCreate(S,1,dca({budget:10*U,perUsdt:5*U}),1)===7,'정산한 봇은 자리를 비움');
 Lux.setOff(S,3,true);T(same(S,()=>Lux.botCreate(S,3,dca(),1)),'정지된 회원은 봇을 못 만듦');T(Lux.check(S),'check')}

/* 4. 분할매수(DCA): 간격·횟수·예산 소진·정확한 금액 */
{const S=world();Lux.setCfg(S,{botFeeBp:10});let t=1e12;const id=Lux.botCreate(S,1,dca({budget:300*U,perUsdt:100*U,intervalMin:15}),t);
 T(same(S,()=>Lux.botOn(S,2,id,t)),'남의 봇은 못 켬');Lux.botOn(S,1,id,t);
 T(Lux.botTick(S,tk(t,9e10)).fills===0,'같은 시각의 가격은 아직 체결 안 함(켠 뒤 들어온 가격부터)');
 t+=5000;let r=Lux.botTick(S,tk(t,9e10));T(r.fills===1,'켜고 첫 가격에서 첫 매수(켠 즉시)');
 const f=S.ex.bt[0];const gs=BI(100*U)*100000000n/BI(9e10),net=BI(100*U)*100000000n*9990n/(BI(9e10)*10000n);
 T(f.side==='buy'&&f.usdt===100*U&&f.sat===Number(net)&&f.fee===Number(gs-net)&&f.feeAsset==='tBTC'&&f.px===9e10,`첫 매수 금액·수수료(0.1%)가 독립 계산과 같음 sat=${f.sat}`);
 T(Lux.botBal(S,id,'tBTC')===f.sat&&Lux.botBal(S,id,'tUSDT')===200*U,'봇 계정 잔액');
 T(Lux.botTick(S,tk(t,9e10)).fills===0,'같은 가격 시각을 다시 넣어도 두 번 체결 안 됨');
 for(let k=0;k<170;k++){t+=5000;Lux.botTick(S,tk(t,9e10))}T(S.ex.bt.length===1,'14분 동안은 추가 매수 없음');
 t+=60000;Lux.botTick(S,tk(t,9e10));T(S.ex.bt.length===2,'15분 지나 두 번째 매수');
 /* 끄면 진행 안 됨 */
 Lux.botOff(S,1,id,t);const off=t;t+=40*MIN;T(Lux.botTick(S,tk(t,9e10)).fills===0&&S.ex.bt.length===2,'꺼진 동안은 체결 안 됨');
 Lux.botOn(S,1,id,t);t+=5000;Lux.botTick(S,tk(t,9e10));T(S.ex.bt.length===2&&S.ex.bots[0].missed===0,'꺼져 있던 시간은 놓침으로 세지 않고, 간격이 이어짐');
 t+=15*MIN;Lux.botTick(S,tk(t,9e10));T(S.ex.bt.length===3,'다시 켠 뒤 남은 간격이 지나 세 번째 매수');
 T(S.ex.bots[0].st==='fin'&&/예산/.test(S.ex.bots[0].why),'예산을 다 쓰면 끝남(정산 대기)');T(same(S,()=>Lux.botOn(S,1,id,t)),'끝난 봇은 다시 켤 수 없음');
 const hv=Lux.botView(S,id,9e10);T(hv.cash===0&&hv.held>0&&hv.total===hv.realized+hv.unreal&&hv.realized===0,'끝난 뒤 손익 뼈대');
 T(Lux.check(S),'check')}

/* 5. DCA: 놓침 세기, 익절, 정산 */
{const S=world();let t=2e12;const id=Lux.botCreate(S,1,dca({budget:500*U,perUsdt:100*U,intervalMin:15,firstNow:false,tpBp:500}),t);Lux.botOn(S,1,id,t);
 t+=3*15*MIN+7*MIN;Lux.botTick(S,tk(t,9e10));T(S.ex.bt.length===1&&S.ex.bots[0].missed===2,'탭이 닫혀 있다가 3.5칸 뒤에 열림: 한 번만 사고 놓침 2회로 기록(채우지 않음) → '+S.ex.bots[0].missed);
 const held=Lux.botBal(S,id,'tBTC'),b0=spotU(S,1);
 t+=5000;Lux.botTick(S,tk(t,9e10*1.04));T(S.ex.bots[0].st==='on','평균단가 +4% 에서는 익절 안 함');
 t+=5000;const r=Lux.botTick(S,tk(t,9e10*1.06));T(r.closed.includes(id)&&S.ex.bots[0].st==='closed','+6% 도달: 전량 매도 후 종료');
 T(Lux.botBal(S,id,'tBTC')===0&&Lux.botBal(S,id,'tUSDT')===0&&spotU(S,1)>b0,'봇 계정은 비고 시험 USDT가 현물로 돌아옴');
 const v=Lux.botView(S,id,9e10*1.06);T(v.value===v.cash+v.returned+v.heldVal&&v.total>0&&v.realized===v.total&&v.unreal===0,'정산 뒤: 총 손익 = 확정손익 (평가손익 0)');
 const sf=S.ex.bt.at(-1);T(sf.side==='sell'&&sf.reason==='익절'&&sf.cost===100*U,'매도 체결에 취득원가·사유 기록');T(Lux.check(S),'check')}

/* 6. 그리드: 칸, 처음 보유 안 함, 건너뛰기, 범위 이탈 */
{const S=world();let t=3e12;const id=Lux.botCreate(S,1,grid({budget:1000*U,perCell:100*U}),t);const lv=Lux.gridLv(S.ex.bots[0].cfg);
 T(JSON.stringify(lv)===JSON.stringify([80000,85000,90000,95000,100000].map(x=>x*U)),'칸 경계 80k·85k·90k·95k·100k');
 Lux.botOn(S,1,id,t);const tick=px=>{t+=5000;return Lux.botTick(S,tk(t,px*U))};const nb=()=>S.ex.bt.length,last=()=>S.ex.bt.at(-1);
 T(tick(92000).fills===0&&Lux.botBal(S,id,'tBTC')===0,'켠 뒤 첫 가격은 기준만 잡고 BTC를 미리 사지 않음(현재가 위쪽 칸 포함)');
 T(tick(91000).fills===0,'91k: 위쪽 95k 칸은 가격이 위에 있던 적이 없어 사지 않음');
 tick(89000);T(nb()===1&&last().cell===2&&last().gridPx===90000*U&&last().px===89000*U&&last().slip===-1000*U,'90k 경계 아래로 내려오면 칸2 매수, 체결가는 받은 가격(89k), 칸 가격 대비 −1,000');
 tick(88000);T(nb()===1,'같은 칸은 한 번만 삼');
 tick(84000);T(nb()===2&&last().cell===1&&last().side==='buy','85k 아래로 내려오면 칸1 매수');
 tick(79000);T(nb()===2,'하한 아래에서는 새 매수 없음(보유분은 그대로)');
 tick(86000);T(nb()===2,'86k: 칸1의 위 경계(90k) 아래라 안 팖');
 tick(91000);T(nb()===3&&last().side==='sell'&&last().cell===1&&last().gridPx===90000*U&&last().slip===1000*U&&last().cost===100*U,'91k: 칸1 매도, 매수 금액이 취득원가로 기록됨');
 tick(96000);T(nb()===4&&last().side==='sell'&&last().cell===2,'96k: 칸2 매도(위 경계 95k)');
 tick(94000);T(nb()===5&&last().side==='buy'&&last().cell===3,'위로 올라갔다 내려오면 칸3 매수 (95k 아래)');
 tick(81000);T(nb()===7&&S.ex.bt.slice(5).every(f=>f.side==='buy'&&f.px===81000*U)&&JSON.stringify(S.ex.bt.slice(5).map(f=>f.cell))==='[2,1]','한 번에 여러 칸 건너뛰면 받은 가격 하나로 모두 체결, 칸마다 차이 기록');
 const v=Lux.botView(S,id,81000*U);T(v.total===v.realized+v.unreal&&v.sells===2&&v.fills===7&&v.wins===2,'손익 합계 일치');
 const sellsU=S.ex.bt.filter(f=>f.side==='sell').reduce((a,f)=>a+f.usdt-f.cost,0);T(v.realized===sellsU,'확정손익 = 판 체결의 (받은 USDT − 취득원가)');
 tick(110000);T(S.ex.bt.slice(7).every(f=>f.side==='sell')&&nb()>7,'상한 위로 가면 매도만 일어남');T(Lux.check(S),'check')}
/* 그리드: 손절·예산·꺼짐 */
{const S=world();let t=4e12;const tick=px=>{t+=5000;return Lux.botTick(S,tk(t,px*U))};
 const id=Lux.botCreate(S,1,grid({budget:200*U,perCell:100*U,stopPx:70000*U}),t);Lux.botOn(S,1,id,t);tick(99000);tick(89000);tick(84000);tick(79000);
 T(S.ex.bt.length===2,'예산 200이면 100씩 2칸까지만 삼');tick(60000+9000);
 T(S.ex.bots[0].st==='closed'&&/손절/.test(S.ex.bots[0].why)&&Lux.botBal(S,id,'tBTC')===0,'손절가 도달: 전량 매도 후 종료');
 const v=Lux.botView(S,id,69000*U);T(v.total<0&&v.total===v.realized&&v.unreal===0,'손절 뒤 손실이 확정손익으로 잡힘: '+v.total/U);T(Lux.check(S),'check');
 const id2=Lux.botCreate(S,1,grid({budget:500*U,perCell:100*U}),t);Lux.botOn(S,1,id2,t);tick(99000);Lux.botOff(S,1,id2,t);const n0=S.ex.bt.length;tick(89000);tick(84000);
 T(S.ex.bt.length===n0,'꺼진 그리드는 가격이 움직여도 체결 안 함');Lux.botOn(S,1,id2,t);tick(70000);T(S.ex.bt.length===n0,'다시 켠 뒤 첫 가격은 기준만 잡음(꺼진 사이 건너뛴 칸을 채우지 않음)')}

/* 7. 전체 스위치·회원 정지·가격 없음 */
{const S=world();let t=5e12;const id=Lux.botCreate(S,1,dca({firstNow:true}),t);Lux.botOn(S,1,id,t);
 Lux.botSwitch(S,false);t+=5000;T(Lux.botTick(S,tk(t,9e10)).fills===0&&S.ex.bots[0].st==='on','관리자가 스위치를 끄면 체결 멈춤(상태는 켜짐 그대로)');
 t+=30*MIN;Lux.botSwitch(S,true);t+=5000;Lux.botTick(S,tk(t,9e10));t+=5000;const r=Lux.botTick(S,tk(t,9e10));
 T(S.ex.bt.length===1&&S.ex.bots[0].missed===0,'스위치를 다시 켜면 멈춘 시간은 놓침으로 세지 않고 이어감');
 Lux.setOff(S,1,true);t+=5000;Lux.botTick(S,tk(t,9e10));T(S.ex.bots[0].st==='off'&&/정지/.test(S.ex.bots[0].why),'회원이 정지되면 봇도 멈춤');Lux.setOff(S,1,false);
 Lux.botOn(S,1,id,t);t+=5000;T(Lux.botTick(S,{now:t,px:9e10,at:t-61000}).fills===0&&S.ex.bots[0].st==='noprice','가격을 60초 넘게 못 받으면 "가격 없음"으로 멈춤');
 T(Lux.botTick(S,{now:t+1000,px:null,at:null}).fills===0,'가격이 없는 tick도 안전');T(same(S,()=>Lux.botOff(S,1,id,t)),'가격 없음 상태는 끌 수 없음(이미 멈춤)');
 Lux.botOn(S,1,id,t);T(S.ex.bots[0].st==='on','사용자가 직접 다시 켬');
 Lux.botForceOff(S,id,t);T(S.ex.bots[0].st==='off'&&/관리자/.test(S.ex.bots[0].why),'관리자 강제 끄기');T(Lux.check(S),'check')}

/* 7-2. 탭이 닫혀 있던 뒤 열리면 그리드는 기준만 다시 잡고, 2초 안의 두 번째 호출은 건너뜀 */
{const S=world();let t=5.5e12;const id=Lux.botCreate(S,1,grid({budget:500*U,perCell:100*U}),t);Lux.botOn(S,1,id,t);t+=5000;Lux.botTick(S,tk(t,92000*U));t+=5000;Lux.botTick(S,tk(t,96000*U));
 t+=10*MIN;Lux.botTick(S,tk(t,84000*U));T(S.ex.bt.length===0&&S.ex.bots[0].state.base===true,'오래 닫혔다 열린 첫 가격은 칸을 건너뛰어 사지 않고 기준만 다시 잡음');
 t+=5000;Lux.botTick(S,tk(t,79500*U));t+=5000;Lux.botTick(S,tk(t,86000*U));T(S.ex.bt.length===0,'이후 정상 진행');
 const S2=world();let u=6e12;const d2=Lux.botCreate(S2,1,dca({firstNow:true,budget:500*U,perUsdt:100*U,intervalMin:15}),u);Lux.botOn(S2,1,d2,u);u+=5000;Lux.botTick(S2,tk(u,9e10));const a=JSON.stringify(S2);
 Lux.botTick(S2,tk(u+1000,9e10,u+1000));T(JSON.stringify(S2)===a,'탭 두 개가 2초 안에 연달아 불러도 두 번째는 아무것도 안 바꿈');T(Lux.check(S2),'check')}

/* 8. 종료·정산 */
{const S=world();let t=6e12;const id=Lux.botCreate(S,1,dca({budget:500*U,perUsdt:100*U}),t);Lux.botOn(S,1,id,t);t+=5000;Lux.botTick(S,tk(t,9e10));
 const sp0=spotU(S,1);T(same(S,()=>Lux.botClose(S,1,id,null)),'시세 없이는 보유 BTC를 정산할 수 없음(수동가로 대신하지 않음)');
 T(same(S,()=>Lux.botClose(S,2,id,tk(t,9e10))),'남의 봇은 정산 못 함');
 Lux.botClose(S,1,id,tk(t+1000,9e10));const b=S.ex.bots[0];T(b.st==='closed'&&Lux.botBal(S,id,'tUSDT')===0&&Lux.botBal(S,id,'tBTC')===0,'정산: 봇 계정이 빔');
 const lost=500*U-(spotU(S,1)-sp0);const fee=S.ex.bt.reduce((a,f)=>a+(f.feeAsset==='tUSDT'?f.fee:0),0);T(lost>0&&lost<=Math.ceil(100*U*0.0021),'정산 뒤 손실은 수수료(왕복 약 0.2%) 안쪽: '+lost);
 T(S.ex.bt.at(-1).reason==='종료 정산','정산 체결에 사유 기록');T(same(S,()=>Lux.botClose(S,1,id,tk(t+2000,9e10))),'이미 정산한 봇은 다시 정산 못 함');
 const id2=Lux.botCreate(S,1,dca(),t);Lux.botClose(S,1,id2,null);T(S.ex.bots[1].st==='closed'&&spotU(S,1)===sp0+500*U-lost,'보유가 없으면 시세 없이도 정산(예산 그대로 돌아옴)');T(Lux.check(S),'check')}

/* 9. 수수료 0·0.1·0.3% 각각, 손익 항등식 */
for(const bp of[0,10,30]){const S=world();Lux.setCfg(S,{botFeeBp:bp});let t=7e12;const id=Lux.botCreate(S,1,dca({budget:300*U,perUsdt:100*U,tpBp:0}),t);Lux.botOn(S,1,id,t);
 for(const px of[9e10,8.5e10,9.3e10]){t+=5000;Lux.botTick(S,tk(t,px));t+=15*MIN}
 const bt=S.ex.bt;let ok=bt.length===3;for(const f of bt){const gs=BI(100*U)*100000000n/BI(f.px),net=BI(100*U)*100000000n*BI(10000-bp)/(BI(f.px)*10000n);ok=ok&&f.sat===Number(net)&&f.fee===Number(gs-net)}
 T(ok,`수수료 ${bp}bp: 체결 3건이 독립 BigInt 계산과 같음`);
 const px=9.5e10,v=Lux.botView(S,id,px),held=bt.reduce((a,f)=>a+f.sat,0);T(v.held===held&&v.heldVal===Number(BI(held)*BI(px)/100000000n)&&v.total===v.cash+v.heldVal-300*U&&v.total===v.realized+v.unreal&&v.fees>=0,`수수료 ${bp}bp: 평가액·총 손익 항등식`);
 if(bp===0)T(bt.every(f=>f.fee===0),'수수료 0이면 수수료 기록 0');
 Lux.botClose(S,1,id,tk(t+1000,px));const v2=Lux.botView(S,id,px);T(v2.total===v2.realized&&v2.unreal===0&&Lux.check(S),`수수료 ${bp}bp: 정산 뒤 총=확정`)}

/* 10. 회사 보유분이 모자라면 체결하지 않고 이유를 남긴다 */
{const S=world();let t=8e12;const id=Lux.botCreate(S,1,dca({budget:500*U,perUsdt:100*U}),t);
 for(const e of S.ex.led.filter(e=>e.who===0&&e.asset==='tBTC'&&e.kind==='seed'))e.amt=1;Lux.botOn(S,1,id,t);
 const j=JSON.stringify(S.ex.led);t+=5000;Lux.botTick(S,tk(t,9e10));T(S.ex.bt.length===0&&JSON.stringify(S.ex.led)===j&&/회사/.test(S.ex.bots[0].note),'회사 BTC가 없으면 체결 안 함, 장부 그대로, 이유 기록');
 /* 이 시험은 총량 불변 검사가 깨지므로 check는 하지 않는다 */}

/* 11. 무작위 5,000번: 켜기·끄기·정산·가격·스위치·정지·변환이 섞여도 매번 check 통과, 실패한 연산은 자료를 안 바꿈 */
{const S=world();let t=9e12,px=9e10,kinds={},ops=0,fails=0;const ids=()=>(S.ex.bots||[]).map(b=>b.id),idsIn=st=>(S.ex.bots||[]).filter(b=>st.includes(b.st)).map(b=>b.id);
 const bump=k=>kinds[k]=(kinds[k]||0)+1;
 for(let i=0;i<5000;i++){const r=rnd(),before=JSON.stringify(S);let k,f;
  try{
   if(r<0.34){k='tick';t+=pick([5000,5000,20000,70000,5*MIN,5*MIN,16*MIN,40*MIN]);const m=rnd();px=Math.max(1e9,Math.round(px*(m<0.02?(rnd()<.5?0.7:1.4):1+(rnd()-0.5)*0.03)));
    const q=rnd();const x=q<0.05?{now:t,px:null,at:null}:q<0.1?{now:t,px,at:t-ri(61000,200000)}:tk(t,px);Lux.botTick(S,x)}
   else if(r<0.46){k='create';t+=1000;const w=ri(1,3);Lux.botCreate(S,w,rnd()<.5?dca({budget:ri(2,300)*U,perUsdt:ri(1,5)*U,intervalMin:ri(15,60),tpBp:rnd()<.4?ri(10,800):0,firstNow:rnd()<.5,...(rnd()<.5?{trig:pick(['time','drop','either']),dropBp:ri(40,400),dropMult:ri(1,3)}:{})}):grid({budget:ri(2,500)*U,perCell:ri(1,20)*U,low:px*0.8|0,high:px*1.2|0,cells:ri(2,12),stopPx:rnd()<.3?px*0.6|0:0,...(rnd()<.5?{mode:pick(['amt','pct'])}:{})}),t)}
   else if(r<0.60){k='on';t+=1000;const c=idsIn(['off','noprice']);const id=rnd()<.9&&c.length?pick(c):99;const b=(S.ex.bots||[]).find(x=>x.id===id);Lux.botOn(S,b?b.who:1,id,t)}
   else if(r<0.64){k='off';t+=1000;const c=idsIn(['on']);const id=c.length?pick(c):99;const b=(S.ex.bots||[]).find(x=>x.id===id);Lux.botOff(S,b?b.who:1,id,t)}
   else if(r<0.68){k='close';t+=1000;const id=pick(ids().concat([99])),b=(S.ex.bots||[]).find(x=>x.id===id);Lux.botClose(S,b?b.who:1,id,rnd()<.8?tk(t,px):null)}
   else if(r<0.71){k='switch';Lux.botSwitch(S,rnd()<.85)}
   else if(r<0.75){k='member';Lux.setOff(S,ri(1,3),rnd()<.2)}
   else if(r<0.78){k='force';Lux.botForceOff(S,pick(ids().concat([99])),t)}
   else if(r<0.84){k='conv';t+=1000;const w=ri(1,3),q=Lux.quote(S,w,'LUX','tUSDT',ri(100,2000),{btc:null,now:t});Lux.convert(S,w,q,t+1)}
   else if(r<0.90){k='xfer';Lux.xfer(S,ri(1,3),pick(['s2f','f2s']),ri(1,50)*U)}
   else if(r<0.95){k='cfg';Lux.setCfg(S,{botFeeBp:pick([0,10,30,ri(0,100)])})}
   else{k='send';Lux.send(S,ri(1,3),Lux.addr(ri(1,3)),ri(1,500),'')}
   ops++;bump(k)}catch(e){fails++;if(JSON.stringify(S)!==before){T(false,`실패한 ${k}가 자료를 바꿈: ${e.message}`);break}}
  if(!Lux.check(S)){T(false,`${i}번째 ${k} 뒤 check 실패`);break}
  if(i%250===0){const sa=sumAll(S),sd2=seedSum(S);T(sa.tUSDT===sd2.tUSDT&&sa.tBTC===sd2.tBTC,'시험 USDT·BTC 총량 = seed 합');}}
 console.log('무작위 5,000번: 성공',ops,'거부',fails,JSON.stringify(kinds),'| 봇',S.ex.bots.length,'체결',S.ex.bt.length);
 T(S.ex.bt.length>150&&S.ex.bots.some(b=>b.st==='closed'),'충분히 체결·정산이 일어남');
 const sa=sumAll(S),sd2=seedSum(S);T(sa.tUSDT===sd2.tUSDT&&sa.tBTC===sd2.tBTC,'끝난 뒤 시험 자산 총량 = seed 합');
 const neg=Object.values(S.ex.led.reduce((o,e)=>(o[e.who+'|'+e.acct+'|'+e.asset]=(o[e.who+'|'+e.acct+'|'+e.asset]||0)+e.amt,o),{})).some(v=>v<0);T(!neg,'음수 잔액 없음');
 for(const b of S.ex.bots){const px2=9e10,v=Lux.botView(S,b.id,px2);if(!(v.total===v.realized+v.unreal&&v.value===v.cash+v.returned+v.heldVal))T(false,'손익 항등식 B'+b.id)}}
/* 12. 금지: 시험 USDT·BTC를 밖으로 내보내는 함수는 없다 */
{const names=Object.keys(Lux);T(!names.some(k=>/withdraw|out.*(usdt|btc)|sendUsdt|sendBtc/i.test(k)),'시험 USDT·BTC 출금 함수 없음')}
/* 13. 분할매수 새 조건: 하락률·둘 중 먼저·하락 매수 배수·예산 초과 */
{const P=100000*U,fillsOf=(S,id)=>S.ex.bt.filter(f=>f.bot===id);
 {const S=Lux.seed();T(S.ex.cfg.botMinDropBp===50&&Lux.check(S),'관리자 설정 기본값: 최소 하락률 0.5%(50bp)');
  Lux.setCfg(S,{botMinDropBp:100});T(S.ex.cfg.botMinDropBp===100,'최소 하락률 설정 변경');T(throws(()=>Lux.setCfg(S,{botMinDropBp:0}))&&throws(()=>Lux.setCfg(S,{botMinDropBp:5001})),'최소 하락률 범위 밖 거부')}
 {const S=world();
  T(throws(()=>Lux.botCreate(S,1,dca({trig:'drop',dropBp:49}),1),/0\.50%/),'하락률이 최소(0.5%)보다 작으면 거부, 이유에 최소값 안내');
  T(throws(()=>Lux.botCreate(S,1,dca({trig:'bad',dropBp:100}),1)),'알 수 없는 매수 조건 거부');
  T(throws(()=>Lux.botCreate(S,1,dca({trig:'drop',dropBp:100,dropMult:4}),1))&&throws(()=>Lux.botCreate(S,1,dca({trig:'drop',dropBp:100,dropMult:0}),1))&&throws(()=>Lux.botCreate(S,1,dca({trig:'drop',dropBp:100,dropMult:1.5}),1)),'배수는 1·2·3만 (4배·0배·1.5배 거부)');
  T(throws(()=>Lux.botCreate(S,1,dca({trig:'drop',dropBp:100,dropMult:3,budget:250*U}),1),/예산/),'1회 금액×배수가 예산보다 크면 만들 때 거부');
  Lux.setCfg(S,{botMinDropBp:100});T(throws(()=>Lux.botCreate(S,1,dca({trig:'either',dropBp:50}),1)),'관리자가 최소를 1%로 올리면 0.5%는 거부');Lux.setCfg(S,{botMinDropBp:50});
  const id=Lux.botCreate(S,1,dca({trig:'drop',dropBp:50}),1);T(S.ex.bots[0].cfg.trig==='drop'&&S.ex.bots[0].cfg.dropMult===1&&S.ex.bots[0].state.lastPx===null&&Lux.check(S),'하락 조건 봇 만들어짐(배수 기본 1배)')}
 /* 하락률만: 첫 매수는 켠 즉시, 그 뒤 직전 매수가 대비 0.5% 하락할 때마다 1배 */
 {const S=world(),id=Lux.botCreate(S,1,dca({trig:'drop',dropBp:50,budget:1000*U}),1);Lux.botOn(S,1,id,1000);let t=1000;const tick=px=>{t+=10000;Lux.botTick(S,tk(t,px))};
  tick(P);T(fillsOf(S,id).length===1&&fillsOf(S,id)[0].reason==='첫 매수'&&S.ex.bots[0].state.lastPx===P,'하락 조건 봇: 켠 즉시 첫 매수, 기준가 기록');
  tick(P*0.996);T(fillsOf(S,id).length===1,'0.4% 하락은 사지 않음');
  tick(P*0.995);const f2=fillsOf(S,id);T(f2.length===2&&/하락 매수/.test(f2[1].reason)&&f2[1].usdt===100*U&&S.ex.bots[0].state.lastPx===P*0.995,'0.5% 하락에서 1배 매수, 기준가가 새 매수가로 바뀜: '+(f2[1]&&f2[1].reason));
  tick(P*0.995*0.9951);T(fillsOf(S,id).length===2,'새 기준가 대비 0.49% 하락은 사지 않음');tick(P*0.995*0.995);T(fillsOf(S,id).length===3,'새 기준가 대비 0.5% 하락에서 또 매수');
  tick(P*2);T(fillsOf(S,id).length===3,'가격이 올라도 시간 조건이 없어 사지 않음');T(Lux.check(S),'장부 점검 통과')}
 /* 하락 매수 배수 */
 {const S=world(),id=Lux.botCreate(S,1,dca({trig:'drop',dropBp:100,dropMult:2,budget:1000*U}),1);Lux.botOn(S,1,id,1000);let t=1000;const tick=px=>{t+=10000;Lux.botTick(S,tk(t,px))};
  tick(P);tick(P*0.99);const F=fillsOf(S,id);T(F.length===2&&F[0].usdt===100*U&&F[1].usdt===200*U&&/2배/.test(F[1].reason),'하락 매수는 1회 금액×2배(첫 매수는 1배): '+F.map(f=>f.usdt/U))}
 /* 예산을 넘으면 사지 않고 이유를 남긴다 */
 {const S=world(),id=Lux.botCreate(S,1,dca({trig:'drop',dropBp:50,dropMult:3,budget:350*U}),1);Lux.botOn(S,1,id,1000);let t=1000;const tick=px=>{t+=10000;Lux.botTick(S,tk(t,px))};
  tick(P);const cash0=Lux.botBal(S,id,'tUSDT');tick(P*0.99);const b=S.ex.bots[0];
  T(fillsOf(S,id).length===1&&Lux.botBal(S,id,'tUSDT')===cash0&&b.st==='on'&&/예산이 모자라 사지 않았습니다/.test(b.note),'하락 매수 300이 남은 예산 250을 넘으면 사지 않고 이유를 남김: '+b.note);
  const L=S.audit.length;tick(P*0.98);T(S.audit.length===L,'같은 이유는 기록을 반복해서 쌓지 않음');T(S.audit.some(a=>/예산이 모자라/.test(a.what)),'이유가 기록(감사 로그)에도 남음');T(Lux.check(S),'장부 점검 통과')}
 /* 켠 뒤 첫 가격을 기준가로 (첫 매수 즉시가 아닐 때) */
 {const S=world(),id=Lux.botCreate(S,1,dca({trig:'drop',dropBp:50,firstNow:false}),1);Lux.botOn(S,1,id,1000);let t=1000;const tick=px=>{t+=10000;Lux.botTick(S,tk(t,px))};
  tick(P);T(fillsOf(S,id).length===0&&S.ex.bots[0].state.lastPx===P&&/기준가/.test(S.ex.bots[0].note),'첫 매수 즉시가 아니면 켠 뒤 처음 받은 가격이 기준가(사지 않음)');tick(P*0.995);T(fillsOf(S,id).length===1,'기준가 대비 0.5% 하락에서 첫 매수')}
 /* 둘 중 먼저: 시간이 먼저 오면 시간 매수, 하락이 먼저 오면 하락 매수(시간 타이머 다시 시작) */
 {const S=world(),id=Lux.botCreate(S,1,dca({trig:'either',dropBp:50,intervalMin:15,firstNow:true,dropMult:2,budget:2000*U}),1);Lux.botOn(S,1,id,0);let t=0;const at=(ms,px)=>{t=ms;Lux.botTick(S,tk(t,px))};
  at(10000,P);T(fillsOf(S,id).length===1&&fillsOf(S,id)[0].reason==='첫 매수','둘 중 먼저: 첫 매수');
  at(20000,P*0.996);T(fillsOf(S,id).length===1,'0.4% 하락(0.5% 미만)이면 사지 않음');
  at(30000,P*0.99);T(fillsOf(S,id).length===2&&/하락 매수/.test(fillsOf(S,id)[1].reason)&&fillsOf(S,id)[1].usdt===200*U,'하락이 먼저 오면 하락 매수(2배)');
  const nx=S.ex.bots[0].state.nextAt;T(nx===30000+15*MIN,'하락 매수 뒤 시간 타이머가 다시 시작됨');
  at(nx-10000,P*0.99);T(fillsOf(S,id).length===2,'시간이 아직 안 됐고 하락도 없으면 사지 않음');
  at(nx+10000,P*0.99);const F=fillsOf(S,id);T(F.length===3&&F[2].reason==='정기 매수'&&F[2].usdt===100*U,'시간이 먼저 오면 정기 매수(1배)');T(Lux.check(S),'장부 점검 통과')}
 /* 기존 봇: trig 없이 만들면 예전과 똑같이 동작하고 저장 모양도 늘지 않는다 */
 {const S=world(),id=Lux.botCreate(S,1,dca(),1),b=S.ex.bots[0];T(b.cfg.trig===undefined&&b.cfg.dropBp===undefined&&b.state.lastPx===undefined,'기본 봇 설정에는 새 항목이 없음');
  Lux.botOn(S,1,id,1000);Lux.botTick(S,tk(11000,P));Lux.botTick(S,tk(11000+15*MIN,P*0.9));T(fillsOf(S,id).length===2&&fillsOf(S,id)[1].reason==='정기 매수'&&b.state.lastPx===undefined&&Lux.check(S),'시간 간격 봇은 하락과 상관없이 정기 매수만 하고 기준가를 따로 저장하지 않음')}}
/* 14. 그리드 칸 방식: 같은 금액 간격(기본) / 같은 % 간격 */
{const S=world();T(throws(()=>Lux.botCreate(S,1,grid({mode:'x'}),1)),'알 수 없는 칸 방식 거부');
 const a=Lux.botCreate(S,1,grid({low:80000*U,high:100000*U,cells:4}),1),A=S.ex.bots.find(b=>b.id===a);T(A.cfg.mode===undefined,'방식을 고르지 않으면 설정에 새 항목이 없음(예전 방식)');
 const la=Lux.gridLv(A.cfg);T(JSON.stringify(la)===JSON.stringify([80000*U,85000*U,90000*U,95000*U,100000*U]),'같은 금액 간격: 5000 USDT씩');
 const p=Lux.botCreate(S,1,grid({low:80000*U,high:100000*U,cells:4,mode:'pct'}),1),Pb=S.ex.bots.find(b=>b.id===p),lp=Lux.gridLv(Pb.cfg);
 const r=[];for(let i=1;i<lp.length;i++)r.push(lp[i]/lp[i-1]);T(lp[0]===80000*U&&lp[4]===100000*U&&Math.max(...r)-Math.min(...r)<1e-6&&lp.every((v,i)=>i===0||v>lp[i-1]),'같은 % 간격: 칸마다 같은 비율('+r.map(x=>((x-1)*100).toFixed(3)+'%').join(' ')+'), 처음·끝은 하한·상한');
 T(la[1]-la[0]===la[2]-la[1]&&lp[1]-lp[0]!==lp[2]-lp[1],'금액 간격은 일정하고 % 간격은 금액이 점점 커짐');
 T(throws(()=>Lux.botCreate(S,1,grid({low:100,high:105,cells:50,mode:'pct',budget:1000*U}),1)),'칸이 너무 좁아 같은 % 로 못 나누면 거부');
 /* % 그리드도 같은 규칙으로 사고판다 */
 Lux.botOn(S,1,p,1000);let t=1000;const tick=px=>{t+=10000;Lux.botTick(S,tk(t,px))};tick(95000*U);const n0=S.ex.bt.filter(f=>f.bot===p).length;tick(lp[3]-U);const F=S.ex.bt.filter(f=>f.bot===p);
 T(F.length===n0+1&&F[F.length-1].side==='buy'&&F[F.length-1].gridPx===lp[3],'% 그리드: 칸 경계 아래로 내려가면 그 칸 경계 가격 기준으로 매수');tick(lp[4]+U);T(S.ex.bt.filter(f=>f.bot===p).slice(-1)[0].side==='sell'&&Lux.check(S),'% 그리드: 위 경계에 닿으면 매도, 장부 점검 통과');
 T(Lux.botView(S,p,9e10)&&JSON.stringify(S).length>0,'손익 보기 동작')}
/* 15. 이름 규칙·종료 시각·목록에서 지우기 */
{const S=world(),P=90000*U;
 const a=Lux.botCreate(S,1,dca({name:'적립 봇'}),1);
 T(throws(()=>Lux.botCreate(S,1,dca({name:'적립 봇'}),2),/같은 이름/)&&throws(()=>Lux.botCreate(S,1,dca({name:' 적립 봇 '}),2))&&throws(()=>Lux.botCreate(S,1,grid({name:'적립 봇'}),2)),'운영 중인 봇끼리 같은 이름 거부(공백 무시, 이유 안내)');
 T(Lux.botCreate(S,2,dca({name:'적립 봇'}),2)>a,'다른 회원은 같은 이름 가능');
 const x=Lux.botCreate(S,1,{...dca(),name:''},3),y=Lux.botCreate(S,1,{...dca(),name:''},4);T(S.ex.bots.find(b=>b.id===x).name==='분할매수 봇'&&S.ex.bots.find(b=>b.id===y).name==='분할매수 봇 2','이름을 비우면 겹치지 않게 자동으로 붙임: '+S.ex.bots.find(b=>b.id===y).name);
 Lux.botOn(S,1,a,1000);Lux.botTick(S,tk(11000,P));
 T(throws(()=>Lux.botHide(S,1,a),/종료/),'운영 중인 봇은 목록에서 못 뺌');
 Lux.botClose(S,1,a,{px:P,at:20000,now:20000});const A=S.ex.bots.find(b=>b.id===a);
 T(A.st==='closed'&&A.closedAt===20000&&Lux.check(S),'정산하면 종료 시각이 기록됨');
 T(Lux.botCreate(S,1,dca({name:'적립 봇'}),5)>0,'종료된 봇과는 같은 이름 가능');
 const bt0=S.ex.bt.length,led0=S.ex.led.length,v0=JSON.stringify(Lux.botView(S,a,P));
 T(throws(()=>Lux.botHide(S,2,a),/내 봇/),'남의 봇은 못 뺌');
 Lux.botHide(S,1,a);T(A.hidden===true&&S.ex.bt.length===bt0&&S.ex.led.length===led0&&JSON.stringify(Lux.botView(S,a,P))===v0&&Lux.check(S),'목록에서 빼도 체결·장부·손익은 그대로(표시만 숨김)');
 /* 옛 자료: closedAt·hidden 이 없는 종료 봇도 점검 통과 */
 const S2=world(),b2=Lux.botCreate(S2,1,dca(),1);Lux.botClose(S2,1,b2,null);const B2=S2.ex.bots[0];delete B2.closedAt;delete B2.hidden;T(Lux.check(S2)&&B2.st==='closed','옛 종료 봇(종료 시각·숨김 항목 없음)도 그대로 읽힘')}
console.log(`검사 ${n}개`);console.log(bad?`실패 ${bad}건`:'전체 통과');process.exit(bad?1:0);
