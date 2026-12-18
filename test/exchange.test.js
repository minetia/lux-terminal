/* node test/exchange.test.js — 2단계: 변환·이체·시험 자산 채우기 엔진 시험 (외부 라이브러리 없음) */
const Lux=require('../lux_engine.js');
let sd=777;const rnd=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296},ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=a=>a[ri(0,a.length-1)];
let bad=0,n=0;const T=(c,m)=>{n++;if(!c){bad++;console.log('실패:',m)}};
const BTC=9e10; // 90,000 USDT (마이크로 USDT)
let clock=1e12;const NOW=()=>clock+=60000;
const throws=(f,re)=>{try{f();return false}catch(e){return re?re.test(e.message):true}};
const conv=(S,who,from,to,amt,btc=BTC,at)=>{const t=at??NOW(),q=Lux.quote(S,who,from,to,amt,{btc,now:t});return Lux.convert(S,who,q,t+1000)};
const same=(S,f)=>{const b=JSON.stringify(S);let e=false;try{f()}catch{e=true}return e&&JSON.stringify(S)===b};

/* 1. 가격과 예시 숫자 */
{const S=Lux.seed();T(Lux.luxPx(S.ex.cfg)===21428,'환율 1,400원 → 21,428');Lux.setCfg(S,{krwPerUsdt:1300});T(Lux.luxPx(S.ex.cfg)===23076,'환율 1,300원 → 23,076');
 Lux.setCfg(S,{krwPerUsdt:1400});const q=Lux.quote(S,1,'LUX','tUSDT',1000,{btc:BTC,now:5});
 T(q.gross===21428571&&Lux.fmt('tUSDT',q.gross)==='21.428571','1,000 LUX × 30원 ÷ 1,400원 = 수수료 전 21.428571 USDT (총액을 먼저 계산, 마지막에 한 번 내림)');T(q.fee===64286&&q.outAmt===21364285,`수수료 ${q.fee}, 받을 양 ${q.outAmt}`);T(q.krw===30000,'원화 30,000원');T(q.expAt-q.quotedAt===15000,'견적 15초');
 const b0=Lux.bal(S,1),c0=Lux.corpBal(S),u0=Lux.exBal(S,0,'spot','tUSDT');conv(S,1,'LUX','tUSDT',1000);
 T(Lux.bal(S,1)===b0-1000&&Lux.corpBal(S)===c0+1000,'회원 LUX −1,000, 회사 +1,000');T(Lux.exBal(S,1,'spot','tUSDT')===21364285,'회원 tUSDT 21,364,285');T(Lux.exBal(S,0,'spot','tUSDT')===u0-21364285,'회사 tUSDT는 회원이 받은 만큼만 줄고 수수료는 회사에 남음');
 T(Lux.check(S),'변환 뒤 check');T(S.lux.tx.at(-1).kind==='swap'&&S.lux.tx.at(-1).from===1&&S.lux.tx.at(-1).to===0,'swap 기록');
 T(Lux.fmt('tUSDT',21364285)==='21.364285'&&Lux.fmt('tUSDT',5000000)==='5.00'&&Lux.fmt('tBTC',1)==='0.00000001','화면 숫자');
 T(Lux.parse('tUSDT','12.5')===12500000&&throws(()=>Lux.parse('tUSDT','1.1234567'))&&throws(()=>Lux.parse('LUX','1.5'))&&throws(()=>Lux.parse('tBTC','abc')),'숫자 입력 검사')}

/* 2. 경계: 모두 거부, 자료는 한 글자도 안 바뀜 */
{const S=Lux.seed(),q0=t=>Lux.quote(S,1,'LUX','tUSDT',1000,{btc:BTC,now:t});
 T(same(S,()=>conv(S,1,'LUX','tUSDT',99)),'최소 100 LUX 미만 거부');
 Lux.setCfg(S,{dayMaxLux:1500});conv(S,1,'LUX','tUSDT',1000);T(same(S,()=>conv(S,1,'LUX','tUSDT',600)),'하루 한도 초과 거부');conv(S,1,'LUX','tUSDT',500);Lux.setCfg(S,{dayMaxLux:1000000});
 T(same(S,()=>conv(S,2,'LUX','tUSDT',10001)),'잔액 초과 거부');
 {const q=q0(1000);T(same(S,()=>Lux.convert(S,1,q,1000+15001)),'만료된 견적 거부');T(!throws(()=>Lux.convert(S,1,q,1000+15000)),'만료 직전 확정은 통과');T(same(S,()=>Lux.convert(S,1,q,1000+100)),'같은 견적 두 번 거부')}
 {const q=q0(2000);q.outAmt+=1;T(same(S,()=>Lux.convert(S,1,q,2100)),'고친 견적 거부');const q2=q0(3000);q2.px.luxKrw=99999;T(same(S,()=>Lux.convert(S,1,q2,3100)),'가격을 고친 견적 거부');const q3=q0(4000);q3.expAt+=999999;T(same(S,()=>Lux.convert(S,1,q3,4100)),'만료를 늘린 견적 거부');const q4=q0(5000);T(same(S,()=>Lux.convert(S,2,q4,5100)),'남의 견적 거부')}
 Lux.setOff(S,3,true);T(same(S,()=>conv(S,3,'LUX','tUSDT',1000)),'정지 회원 변환 거부');T(same(S,()=>Lux.xfer(S,3,'s2f',1)),'정지 회원 이체 거부');
 T(same(S,()=>Lux.quote(S,1,'LUX','tBTC',1000,{btc:null,now:1})),'BTC 시세 없으면 BTC 쌍 거부');T(!throws(()=>Lux.quote(S,1,'LUX','tUSDT',1000,{btc:null,now:1})),'BTC 시세 없어도 USDT 쌍은 됨');
 T(same(S,()=>conv(S,1,'LUX','LUX',1000)),'같은 자산 거부');T(same(S,()=>conv(S,1,'tUSDT','LUX',1)),'잔액 없는 tUSDT 거부');
 /* 회사 보유분 부족 */
 const V=Lux.seed();V.ex.led.length=0;V.ex.led.push({id:1,at:'x',day:Lux.today(),acct:'spot',who:0,asset:'tUSDT',amt:1000,kind:'seed',ref:null},{id:2,at:'x',day:Lux.today(),acct:'spot',who:0,asset:'tBTC',amt:0,kind:'seed',ref:null});
 T(Lux.check(V),'작은 보유분 자료도 check 통과');T(same(V,()=>conv(V,1,'LUX','tUSDT',1000)),'회사 tUSDT 보유분 부족 거부');
 const mid=Lux.seed();Lux.setCfg(mid,{minLux:1});conv(mid,1,'LUX','tUSDT',5000);Lux.corpSend(mid,Lux.hex('EXT'),Lux.corpBal(mid)-100);T(Lux.check(mid)&&Lux.corpBal(mid)===100,'회사 LUX를 거의 다 내보낸 상태도 check 통과');
 T(same(mid,()=>conv(mid,1,'tUSDT','LUX',Lux.exBal(mid,1,'spot','tUSDT'))),'회사 LUX 모자라면 tUSDT→LUX 거부');
 T(same(S,()=>Lux.fund(S,'tETH',5)),'모르는 자산 채우기 거부');T(same(S,()=>Lux.setCfg(S,{feeBp:5000})),'범위 밖 설정 거부');T(same(S,()=>Lux.setCfg(S,{foo:1})),'모르는 설정 거부');T(same(S,()=>Lux.setCfg(S,{luxKrw:1,krwPerUsdt:5e6})),'LUX 가격이 0이 되는 환율 거부')}

/* 2-2. 한도 설정: 기본값 그대로, 0 = 하루 한도 없음, 최소 금액도 설정으로 */
{const S=Lux.seed();T(S.ex.cfg.minLux===100&&S.ex.cfg.dayMaxLux===1000000,'기본값 그대로: 최소 100, 하루 1,000,000');
 Lux.setCfg(S,{dayMaxLux:1500});conv(S,1,'LUX','tUSDT',1000);T(same(S,()=>conv(S,1,'LUX','tUSDT',600)),'하루 1,500 한도: 초과 거부');
 Lux.setCfg(S,{dayMaxLux:0});T(S.ex.cfg.dayMaxLux===0&&Lux.check(S),'0 저장되고 check 통과');conv(S,1,'LUX','tUSDT',600);conv(S,1,'LUX','tUSDT',2000);conv(S,1,'LUX','tUSDT',3000);T(S.ex.conv.length===4&&Lux.check(S),'0이면 하루 한도 없이 계속 변환');
 T(same(S,()=>Lux.setCfg(S,{dayMaxLux:-1})),'음수 거부');T(same(S,()=>Lux.setCfg(S,{dayMaxLux:1.5})),'소수 거부');T(same(S,()=>Lux.setCfg(S,{dayMaxLux:1e9+1})),'너무 큰 값 거부');
 T(same(S,()=>conv(S,1,'LUX','tUSDT',99)),'최소 100 미만 거부(기본)');Lux.setCfg(S,{minLux:10});conv(S,2,'LUX','tUSDT',50);T(S.ex.conv.length===5,'최소를 10으로 낮추면 50 LUX도 됨');
 Lux.setCfg(S,{minLux:500});T(same(S,()=>conv(S,2,'LUX','tUSDT',400)),'최소를 500으로 올리면 400 거부');T(same(S,()=>Lux.setCfg(S,{minLux:0})),'최소 0 거부');
 const q=Lux.quote(S,3,'LUX','tUSDT',500,{btc:BTC,now:1});T(q.eqLux===500,'최소 경계 500은 통과');Lux.setCfg(S,{dayMaxLux:1e6,minLux:100});T(S.ex.cfg.dayMaxLux===1000000&&S.ex.cfg.minLux===100,'기본값으로 되돌림')}

/* 3. 반올림: 극단값에서 받는 양 ≤ 이론값, 차이 < 1 최소 단위 (독립 계산) */
{const M=1000000n,E=100000000n,rat={'LUX>tUSDT':(a,l,K)=>[a*l*M,K],'LUX>tBTC':(a,l,K,X)=>[a*l*M*E,K*X],'tUSDT>LUX':(a,l,K)=>[a*K,l*M],'tBTC>LUX':(a,l,K,X)=>[a*X*K,E*l*M],'tUSDT>tBTC':(a,l,K,X)=>[a*E,X],'tBTC>tUSDT':(a,l,K,X)=>[a*X,E]};
 const cases=[];for(const k of Object.keys(rat))for(const a of[1,2,3,100,12345,999999,10**7])for(const lk of[1,30,31,1000])for(const K of[7,1300,1400,1403,999999,1000000])for(const X of[1,7,BTC,123456789012])for(const bp of[0,1,30,999,1000])cases.push([k,a,lk,K,X,bp]);
 let cnt=0,exact=0;for(const[k,a,lk,K,X,bp]of cases){const[f,t]=k.split('>'),[N,D]=rat[k](BigInt(a),BigInt(lk),BigInt(K),BigInt(X));
  const S=Lux.seed();S.ex.cfg.feeBp=bp;S.ex.cfg.minLux=1;S.ex.cfg.dayMaxLux=1e9;S.ex.cfg.luxKrw=lk;S.ex.cfg.krwPerUsdt=K;
  if(Lux.luxPx(S.ex.cfg)<1)continue;
  /* 시험 자료에 필요한 만큼 보유분과 잔액을 장부 줄로 직접 넣는다 */
  const L=S.ex.led,add=(who,as,amt)=>L.push({id:L.length+1,at:'x',day:Lux.today(),acct:'spot',who,asset:as,amt,kind:'seed',ref:null});
  add(0,'tUSDT',9e14);add(0,'tBTC',1e12);add(1,'tUSDT',2e13);add(1,'tBTC',1e11);
  let q;try{q=Lux.quote(S,1,f,t,a,{btc:X,now:1})}catch(e){continue}
  const num=N*(10000n-BigInt(bp)),den=D*10000n,out=BigInt(q.outAmt);
  const ok=out*den<=num&&num-out*den<den&&BigInt(q.gross)===N/D&&BigInt(q.fee)===N/D-out;T(ok,`반올림 ${k} a=${a} 원가격=${lk} 환율=${K} X=${X} bp=${bp}: out=${out}`);cnt++;if(!ok)break}
 T(cnt>3000,`반올림 경우의 수 ${cnt}건 검사`)}

/* 3-2. 총액 먼저 계산: 1 LUX 가격을 6자리로 먼저 자르면 달라지는 경우에서 새 계산이 맞다 */
{const S=Lux.seed();Lux.setCfg(S,{krwPerUsdt:1400});const q=Lux.quote(S,1,'LUX','tUSDT',10000,{btc:BTC,now:1}),old=10000*Lux.luxPx(S.ex.cfg);
 T(q.gross===214285714&&old===214280000&&q.gross>old,`10,000 LUX: 총액 먼저 ${q.gross} (가격을 먼저 자르면 ${old})`);
 const r=Lux.quote(S,1,'LUX','tBTC',1000,{btc:BTC,now:1});T(r.gross===Math.floor(1000*30*1e6*1e8/1400/BTC),'LUX→tBTC도 총액 먼저: '+r.gross)}

/* 4. 무작위 5,000번: 매번 check, 총량, 음수, 실패하면 자료가 안 바뀜 */
{const S=Lux.seed();let ok=0,rej=0,kinds={};const seedSum=a=>S.ex.led.filter(e=>e.kind==='seed'&&e.asset===a).reduce((s,e)=>s+e.amt,0),total=a=>S.ex.led.filter(e=>e.asset===a).reduce((s,e)=>s+e.amt,0);
 const ext=()=>Lux.hex('EXT-'+ri(1,40));Lux.setCfg(S,{minLux:1});
 for(let i=0;i<5000&&bad<6;i++){const ids=S.members.map(m=>m.id),mem=()=>pick(ids),r=rnd();let name,fn;
  if(r<.5){name='conv';const w=mem(),pairs=[['LUX','tUSDT'],['LUX','tBTC'],['tUSDT','LUX'],['tBTC','LUX'],['tUSDT','tBTC'],['tBTC','tUSDT']],[f,t]=pick(pairs),have=f==='LUX'?Lux.bal(S,w):Lux.exBal(S,w,'spot',f),amt=rnd()<.85&&have>0?(rnd()<.2?have:ri(1,Math.max(1,Math.min(have,f==='LUX'?3000:f==='tUSDT'?8e9:3e8)))):pick([0,-1,1,have+1,1.5]),btc=rnd()<.9?pick([BTC,ri(1e9,2e11)]):pick([null,0]),late=rnd()<.1;
   fn=s=>{const t0=NOW(),q=Lux.quote(s,w,f,t,amt,{btc,now:t0});return Lux.convert(s,w,q,t0+(late?16000:1000))}}
  else if(r<.62){name='xfer';const w=mem(),d=pick(['s2f','f2s','x']),b=Lux.exBal(S,w,d==='f2s'?'fut':'spot','tUSDT'),amt=rnd()<.8&&b>0?ri(1,b):pick([0,b+1,-3]);fn=s=>Lux.xfer(s,w,d,amt)}
  else if(r<.68){name='fund';const a=pick(['tUSDT','tBTC','x']),amt=a==='tBTC'?ri(1,5e9):ri(1,5e11);fn=s=>Lux.fund(s,a,rnd()<.9?amt:-1)}
  else if(r<.73){name='cfg';const p=pick([{krwPerUsdt:ri(900,2500)},{feeBp:ri(0,60)},{dayMaxLux:pick([0,500,5000,1e6])},{minLux:pick([1,50,100])},{krwPerUsdt:0},{feeBp:-1}]);fn=s=>Lux.setCfg(s,p)}
  else if(r<.83){name='send';const f=mem(),b=Lux.bal(S,f);fn=s=>Lux.send(s,f,pick([Lux.addr(mem()),Lux.corpAddr,ext()]),rnd()<.8&&b>0?ri(1,b):b+1,'t')}
  else if(r<.88){name='corpSend';fn=s=>Lux.corpSend(s,pick([Lux.addr(mem()),ext()]),ri(1,3000),'c')}
  else if(r<.95){name='decide';const w=S.lux.tx.filter(t=>t.kind==='out'&&t.st==='wait'),id=w.length?pick(w).id:99999,y=rnd()<.5;fn=s=>Lux.decide(s,id,y)}
  else if(r<.98){name='off';const id=mem(),o=rnd()<.3;fn=s=>Lux.setOff(s,id,o)}
  else{name='add';fn=s=>Lux.addMember(s,'시험 회원 '+i)}
  const before=JSON.stringify(S);let e=false;try{fn(S);ok++;kinds[name]=(kinds[name]||0)+1}catch(x){e=true;rej++;T(JSON.stringify(S)===before,`실패한 ${name}이 자료를 바꿈 (${i}번째)`)}
  T(Lux.check(S),`${i}번째(${name}) 뒤 check`);
  T(total('tUSDT')===seedSum('tUSDT')&&total('tBTC')===seedSum('tBTC'),`${i}번째 시험 자산 총량`);
  if(i%50===0||e===false){const neg=S.ex.led.reduce((m,x)=>{const k=x.who+x.acct+x.asset;m[k]=(m[k]||0)+x.amt;return m},{});T(Object.values(neg).every(v=>v>=0),`${i}번째 음수 잔액`)}}
 const L=Lux.stats(S);console.log(`무작위 5,000번: 성공 ${ok}, 거부 ${rej} | 성공한 종류 ${JSON.stringify(kinds)} | 변환 ${L.conv}건 ${JSON.stringify(L.convByPair)}`);
 T(Object.keys(L.convByPair).length===6,'여섯 가지 변환 쌍이 모두 한 번 이상 성공');T(kinds.xfer>50&&kinds.fund>20,'이체·채우기도 충분히 성공')}

/* 5. 시험 USDT·BTC는 밖으로 나갈 길이 없다 */
{const names=Object.keys(Lux);T(!names.some(k=>/^(send|corpSend)Asset|withdraw|sendT|exSend/i.test(k)),'엔진에 시험 자산 출금 함수 없음');
 const S=Lux.seed();S.ex.led.push({id:99,at:'x',day:Lux.today(),acct:'spot',who:1,asset:'tUSDT',amt:5,kind:'conv',ref:123});T(!Lux.check(S),'변환 기록 없이 시험 자산이 생긴 자료를 check가 거름');
 const U=Lux.seed();U.ex.led.push({id:99,at:'x',day:Lux.today(),acct:'spot',who:1,asset:'tUSDT',amt:5,kind:'seed',ref:null});T(Lux.check(U),'seed 줄은 총량 기준이 같이 늘어 통과(채우기와 같은 형식)');
 const V=Lux.seed();V.lux.tx.push({id:9,day:Lux.today(),at:'x',kind:'out',from:1,to:null,addr:Lux.hex('E'),amt:1,st:'done',memo:'',asset:'tUSDT'});T(Lux.check(V),'LUX 외부 출금 기록 형식은 그대로(asset 같은 여분 필드는 무시)')}

/* 6. 외부 출금 기록 형식이 그대로인지 (gofoint 다리가 읽는 형식) */
{const S=Lux.seed();const id=Lux.send(S,1,Lux.hex('EXT-1'),100,'m');Lux.decide(S,id,true);const t=S.lux.tx.find(x=>x.id===id);
 T(JSON.stringify(Object.keys(t).sort())===JSON.stringify(['addr','amt','at','day','done','from','id','kind','memo','st','to'].sort())&&t.kind==='out'&&t.st==='done'&&t.to===null&&t.from===1&&t.amt===100&&Lux.isAddr(t.addr),'외부 출금 기록 필드: '+Object.keys(t).join(','))}

console.log(bad?`실패 ${bad}건 (검사 ${n}개)`:`전체 통과 (검사 ${n}개)`);process.exit(bad?1:0);
