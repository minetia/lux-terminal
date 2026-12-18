# lux-terminal: LUX 받기·변환(현물)·선물 계정 시험 터미널 작업 지시서 (2026-12-18, 독립 터미널판)

> 이 문서를 처음부터 끝까지 읽은 뒤 13장의 0단계부터 순서대로 진행한다. 단계마다 "확인" 항목을 모두 통과해야 다음 단계로 간다.
> **순수 시험용이다. 실거래가 아니다.** 실제 거래소 주문, 실제 블록체인, 실제 출금은 어디에도 만들지 않는다.
> **지금 돌아가는 시스템(btc-pon 저장소의 기존 파일, gofoint)은 한 글자도 바꾸지 않는다.** 새 터미널 `lux-terminal`을 따로 만든다(주군 결정, 12-18).

## 주군이 먼저 할 일 (작업 AI에게 넘기기 전에, 5분)

1. GitHub에서 새 저장소 `lux-terminal`을 만든다(minetia 계정, 오른쪽 위 + → New repository). README 추가에 체크한다. 무료 요금제에서는 Public이어야 2번이 된다.
2. 저장소의 Settings → Pages에서 Source를 "Deploy from a branch", 브랜치를 `main`, 폴더를 `/ (root)`로 두고 Save를 누른다.
3. 몇 분 뒤 `https://minetia.github.io/lux-terminal/`이 열리면 준비 끝이다. 이 지시서를 작업 AI에게 넘긴다.

## 0. 먼저 읽을 것

- **왜 따로 만드는가**: 지금 돌아가는 시스템에 지갑·변환을 얹으면 고칠 때마다 기존 화면과 자료가 꼬일 수 있다. 그래서 이름이 다른 독립 터미널 `lux-terminal`을 새로 만든다. 시험이 망가져도 기존 시스템은 그대로다.
- **누가 시험하나**: 먼저 관리자(주군) 혼자 한 컴퓨터에서 시험한다. 그래서 저장은 브라우저(localStorage·IndexedDB)에 두고 서버(Supabase)는 만들지 않는다. 회원들이 각자 기기에서 쓰는 일은 다음 단계에서 따로 한다.
- **정해진 값**: LUX 1개 = 30원(주군 결정). 선물은 현물↔선물 계정 이체만 먼저 만든다. 로그인 후 메인 페이지 메뉴에서 내 지갑·현물 변환·선물로 들어간다.

## 1. 목표 (주군 요청 요약)

- LUX 코인을 받고, 받은 LUX를 시험 USDT·시험 BTC로 바꿔 쓰면서 시험한다.
- 로그인 후 메인 페이지를 따로 만들고, 메인 페이지 메뉴를 눌러 **현물 변환**과 **선물** 작업으로 들어간다.
- 실거래가 아닌 순수 테스트다.

## 2. 어디에 만드는가

**정함(주군, 12-18): 새 저장소 `minetia/lux-terminal`.** 주소는 `https://minetia.github.io/lux-terminal/`. 아래 표는 왜 그렇게 정했는지 남겨 둔 것이다.

| | 새 저장소 `minetia/lux-terminal` (정함) | 같은 저장소 새 폴더 `btc-pon/lux-terminal/` |
|---|---|---|
| 기존 시스템과 분리 | 커밋·배포·기록이 완전히 따로. 실수로 기존 파일을 고칠 길이 없다 | 같은 저장소에 커밋하므로 실수로 다른 파일을 건드릴 수 있고, 올릴 때마다 btc-pon 사이트 전체가 다시 배포된다 |
| 주소 | `https://minetia.github.io/lux-terminal/` | `https://minetia.github.io/btc-pon/lux-terminal/` |
| 설정 | 저장소 만들기 + GitHub Pages 켜기가 한 번 필요(무료 요금제에서는 공개 저장소여야 Pages가 된다) | 추가 설정 없음 |
| 나중에 서버(Supabase)로 옮길 때 | 이 저장소만 고치면 된다 | 기존 btc-pon 설정과 섞이지 않게 따로 신경 써야 한다 |

- **정함: 새 저장소 `minetia/lux-terminal`.** 주군이 걱정한 "꼬임"을 가장 확실히 막는다.
- **주의: 어느 쪽이든 브라우저 저장 공간은 같이 쓴다.** GitHub Pages의 `minetia.github.io` 아래 주소는 저장소가 달라도 같은 사이트로 취급되어 localStorage·IndexedDB·sessionStorage를 같이 쓴다. 그래서 3장의 `lux_` 머리말 규칙이 꼭 필요하다.
- 저장소는 주군이 맨 앞 "주군이 먼저 할 일"대로 만든다. 저장소가 없거나 Pages가 꺼져 있으면 작업 AI는 직접 만들지 말고 멈춰서 주군에게 알린다. 기존 저장소 설정은 바꾸지 않는다.

## 3. 건드리지 않는 것과 저장 이름 규칙

- **건드리지 않는 것**: btc-pon 저장소의 모든 파일(`index.html`, `btc-semi*.html`, `gate.html`, `elliott.html`, `coin_sim.html`, `gofoint/` 전부), btc-pon의 Supabase 표·함수·크론, 기존 브라우저 저장 자료(`coingo-plan-v1`, IndexedDB `coingo` 등).
- **저장 이름은 모두 `lux_` 로 시작한다.**
  - localStorage: `lux_terminal_v1` (백업 사본은 `lux_terminal_v1_before_vN`)
  - IndexedDB: 데이터베이스 이름 `lux_terminal`, 저장소 이름 `lux_s`
  - sessionStorage: `lux_login`
  - 그 밖에 새로 만드는 키, 쿠키, BroadcastChannel 이름도 모두 `lux_` 로 시작
- **남의 키를 읽거나 지우지 않는다.** `localStorage.clear()`, `indexedDB.deleteDatabase`(`lux_` 아닌 것), 키 전체를 도는 코드를 쓰지 않는다. 초기화는 `lux_` 키만 지운다.
- 확인 grep(결과 0줄이어야 함): `grep -nE "coingo|localStorage\.clear|sessionStorage\.clear" *.html *.js`
- 예외: lux_bridge.js만 gofoint 자료를 읽기 전용으로 읽는다. coingo grep 확인에서 이 파일은 제외한다.

## 4. gofoint에서 가져오는 방법: 복사해서 쓰고 원본은 그대로

판단: **복사해서 새 엔진으로 정리한다.** gofoint 파일을 불러와 쓰면(같은 `<script src>`) gofoint를 고칠 때 lux-terminal이 함께 바뀌거나 깨진다. 독립 터미널의 목적에 맞지 않는다. 지갑 부분은 짧고 검증된 코드라 복사해도 부담이 작다.

- **원본**: `minetia/btc-pon` 저장소 `gofoint/coingo.html`의 `<script id="engine">` (커밋 36fea1c 기준). 원본은 읽기만 한다.
- **복사할 것**: `hex`, `isAddr`, `owner`, `bal`, `corpBal`, `credit`, `send`, `corpSend`, `decide`, `txOf`, `whole`, `fail`, `log`, `now`, `today`, `next`, 화면 쪽 `run()`·`store()`·`stale()`·`newest()` 저장 방식(복사본에 적용 → 성공할 때만 교체, 다른 창이 더 새로 저장했으면 덮어쓰지 않음).
- **복사하면서 바꿀 것**:
  - 주소 씨앗: 회원 `hex('LUXT-'+id)`, 회사 `hex('LUXT-COMPANY')`. gofoint 주소와 겹치지 않게 한다.
  - 회원 목록: gofoint의 `S.agents`(조직도) 대신 단순한 `S.members`(8장).
  - 저장 키: 3장 규칙.
  - 기록 종류에 `swap`(변환) 추가, `check()`도 같이 고친다.
- **복사하지 않을 것**: 수당·플랜·GO포인트·조직도·상품·주문(`gain/who/split/addOrder/refund/plans/products/orders`). lux-terminal에는 필요 없다.
- 새 엔진 파일 첫 줄에 "gofoint coingo.html engine(36fea1c)의 LUX 지갑 부분을 복사해 고침" 출처 주석을 단다.

## 5. 용어 (화면과 코드에 이 말만 쓴다)

| 용어 | 뜻 |
|---|---|
| LUX | 시험용 가상 LUX |
| 시험 USDT, 시험 BTC | 변환으로만 생기는 가상 자산. 코드 자산 이름은 `tUSDT`, `tBTC`. 화면에는 항상 "시험"을 붙인다 |
| 현물 계정 | 회원의 LUX·시험 USDT·시험 BTC 보관 장부 |
| 선물 계정 | 모의 선물 증거금용 시험 USDT 장부. 현물 계정과 따로 |
| 회사 지갑 | LUX를 받고 시험 USDT·BTC를 내주는 지갑. 회사 번호 `CORP=0` |
| 변환 | 회사 지갑과 회원 사이의 교환. 회원 LUX는 회사 지갑으로, 회사 시험 보유분에서 시험 USDT/BTC가 회원에게 간다(반대도 같음) |
| 실거래 | 실제 거래소로 실제 주문이 나간 것. **이 터미널에는 없다. 이 말을 화면에 쓰지 않는다** |

## 6. 정한 설계 (작업 AI는 바꾸지 말 것. 바꿀 필요가 있으면 멈추고 보고)

### 6.1 지갑과 시험 회원
- **회사 지갑(받는 지갑)**: LUX 발행량 `SUPPLY=1e9`를 처음에 모두 가진다. 시험 USDT·시험 BTC 보유분도 회사가 가진다(처음 1,000,000 tUSDT, 20 tBTC).
- **시험 회원 지갑(보내는 지갑)**: 처음 자료에 시험 회원 5명 `L001`~`L005`(이름 "시험 회원 1"~"5")을 만들고, 회사 지갑에서 각 10,000 LUX를 `kind:'in'`, `memo:'시험용 지급'`으로 넣어 둔다. 관리자 화면에서 시험 회원을 더 만들 수 있다(이름만 입력, 코드는 자동).
- 금액은 정수 LUX. 기록은 `S.lux.tx`에만 쌓고 잔액은 기록으로 계산한다.

### 6.2 LUX를 "받는" 방법
- 회원 → 회사 지갑, 회원 → 회원 보내기는 즉시 완료(`kind:'move'`). 회사 → 회원 보내기는 `kind:'in'`.
- 외부 주소로 보내기는 `kind:'out'`, 관리자 승인(`wait → done|no`). gofoint와 같다.
- 외부에서 들어오는 입금은 블록체인이 없으므로 **관리자 "외부 입금(시험)"** 버튼으로 흉내 낸다. `kind:'in'`, `from:null`, `memo:'외부 입금(시험)'`. `corpBal`이 `from:null`도 회사 유통분에서 빼므로 전체 LUX는 1e9를 넘지 않는다. 이 성질을 유지한다.

### 6.3 가격
- **LUX 가격**: 1 LUX = **30원** 고정(주군 결정, `S.ex.cfg.luxKrw=30`). 장부는 시험 USDT 기준이므로 관리자가 정하는 원/USDT 환율(`S.ex.cfg.krwPerUsdt`)로 바꾼다: `luxPx(µUSDT) = floor(luxKrw × 1e6 / krwPerUsdt)`. 환율 기본값 1,400원은 예시일 뿐이니 관리자 화면에서 현재 환율로 바꿔 넣게 한다(자동 시세를 가져오지 않는다). 예: 1,400원이면 1 LUX = 21,428 µUSDT(약 0.021428 USDT). 모든 변환 화면에 원화 값(LUX 수량 × 30원)도 보여 준다. 환율을 바꾸면 그 뒤의 견적부터 새 가격을 쓰고, 지난 변환 기록은 그때의 `luxPx`와 `krwPerUsdt`를 그대로 남긴다.
- **BTC 가격**: Bybit 공개 시세 `GET https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT`의 `lastPrice`. 실패하면 관리자가 정한 수동가(`cfg.btcManual`)를 쓰고, 수동가가 비어 있으면 BTC가 들어간 변환은 막고 "BTC 시세를 받지 못했습니다"를 보여 준다.
- LUX↔BTC는 USDT를 거쳐 계산한다: LUX → USDT → BTC.

### 6.4 단위 (소수 오차를 막기 위해 모두 정수)
| 자산 | 저장 단위 | 화면 |
|---|---|---|
| LUX | 1 LUX | 정수 |
| tUSDT | 1e-6 USDT (마이크로) | 소수 2자리 |
| tBTC | 1e-8 BTC (사토시) | 소수 8자리 |
| 가격 | 1 단위 자산당 마이크로 USDT (`luxPx`, `btcPx`). LUX는 `luxKrw`(원)와 `krwPerUsdt`(원/USDT, 정수)에서 계산 | |

- 곱셈은 `BigInt`로 한다(LUX 1e9 × 가격 1e6 × 1e4 bp가 2^53을 넘는다).
- 회원이 받는 금액은 내림, 수수료는 올림. 남는 끝자리는 회사 몫.

### 6.5 변환 규칙
- 쌍: LUX→tUSDT, LUX→tBTC, tUSDT→LUX, tBTC→LUX, tUSDT↔tBTC. 모두 **현물 계정**에서만.
- 수수료: `cfg.feeBp`(기본 30 = 0.3%), 받는 자산으로 뗀다. 수수료는 회사 보유분에 남는다.
- 견적: "견적 받기"를 누르면 그 순간 가격으로 받을 양·수수료·환율을 보여 주고 **15초**(`cfg.quoteSec`) 동안만 유효. 만료되면 확정 버튼이 막히고 "다시 견적"이 나온다. 확정할 때 견적 숫자를 그대로 쓴다.
- 한도: 1회 최소 `cfg.minLux`(기본 100 LUX 상당), 회원당 하루 최대 `cfg.dayMaxLux`(기본 1,000,000 LUX 상당). 시험 USDT/BTC로 바꿀 때도 LUX 환산으로 잰다.
- 회사 보유분이 모자라면 변환을 거부한다. 회사 지갑 LUX가 모자라면 tUSDT/tBTC→LUX 변환을 거부한다.
- 활동 정지 회원(`off`)은 변환·이체 불가.

### 6.6 원자성 (가장 중요)
변환 한 건 = 엔진 함수 `Lux.convert(S, who, q)` 한 번. 이 함수는
1. 모든 검사(잔액, 한도, 보유분, 견적 만료, 정지 여부)를 **먼저** 끝내고,
2. 통과하면 한 번에 다음을 넣는다:
   - LUX가 움직이면 `S.lux.tx`에 `kind:'swap'` 한 줄(회원→회사: `from:who,to:CORP` / 회사→회원: `from:CORP,to:who`), `st:'done'`, `memo:'변환 C#{id}'`.
   - `S.ex.led`에 회원 쪽 줄과 회사 쪽 줄(나가는 자산 −, 들어오는 자산 +, 수수료 줄 따로).
   - `S.ex.conv`에 변환 기록 1건.
3. 중간에 실패하면 아무것도 바꾸지 않은 채 `fail()`로 끝낸다. 화면은 반드시 `run()`으로 부른다.

### 6.7 선물 계정
- **1차(이번에 만든다)**: 현물 계정 ↔ 선물 계정 **시험 USDT 이체**만. `Lux.xfer(S, who, dir, amt)`, `dir`은 `'s2f'`/`'f2s'`.
- **2차(스위치 `cfg.futOn`, 기본 꺼짐, 주군이 켜라고 할 때만)**: BTCUSDT 모의 선물 매매. 규칙:
  - 격리 증거금, 시장가만, 레버리지 1~20배, 수수료 한쪽 0.055%.
  - 가격은 Bybit `category=linear&symbol=BTCUSDT`의 `markPrice`, 5초마다 갱신.
  - 청산가 = 진입가 × (1 ∓ 1/레버리지 + 유지증거금 0.5%). 서버가 없으므로 화면이 열려 있을 때만 판정하고, 페이지를 열 때 마지막 가격으로 먼저 판정한다. 이 한계를 화면에 한 줄로 적는다.
  - 기록: `S.ex.pos`(열린 포지션), 손익은 선물 계정 장부에 `kind:'pnl'`.

### 6.8 로그인과 메인 페이지
- 실제 로그인은 만들지 않는다(서버가 없다).
- `login.html`: 회원 코드(L001 형식)와 **시험용 비밀번호 4자리**(관리자가 회원별로 정함, 기본 `0000`)로 들어간다. 위에 "시험용 로그인: 보안이 없습니다"를 크게 적는다. 비밀번호는 `S.pin[id]`에 SHA-256(`crypto.subtle`) 값으로만 저장한다.
- 로그인 상태는 sessionStorage `lux_login` = `{id, at}`. 창을 닫으면 풀린다.
- `main.html`(로그인 후 메인): 로그인 안 했으면 `login.html`로 보낸다.
  - 위: "시험용 · 실제 자산이 아닙니다" 빨간 띠, 회원 이름, 로그아웃.
  - 잔액 요약 카드: LUX(원화 환산 함께), 시험 USDT(현물/선물), 시험 BTC, 시험 USDT 환산 합계.
  - 메뉴(큰 버튼): **내 지갑**(받기·보내기·내역) · **현물 변환** · **선물** · **내역**(변환·이체 전체).
  - 메뉴는 같은 페이지 안의 탭으로 만든다.
  - gofoint의 "구매·수당" 메뉴는 넣지 않는다. lux-terminal은 gofoint와 자료를 나누지 않으므로 연결해도 다른 회원 자료가 보인다.
- `index.html`은 `login.html`로 넘긴다.

### 6.9 파일 구성 (새 저장소 기준)
```
lux-terminal/
  index.html        → login.html로 넘김
  login.html        회원 시험 로그인
  main.html         로그인 후 메인(내 지갑·현물 변환·선물·내역 탭)
  admin.html        관리자(회사 지갑, 시험 회원, 변환 설정, 승인, 내역)
  lux_engine.js     지갑 엔진(gofoint에서 복사해 정리) + 변환·선물 엔진, 전역 이름 Lux
  lux_store.js      저장(lux_ 키), run/store/stale/newest
  test/engine.test.js
  README.md
```
- 각 html은 `<script src="lux_engine.js"></script><script src="lux_store.js"></script>`로 불러온다. 엔진 끝에 `if(typeof module!=='undefined')module.exports=Lux` (노드 시험용).

## 7. 주군이 정한 것과 남은 것

1. LUX 가격: **정함** — 1 LUX = 30원. 원/USDT 환율 값만 관리자 화면에서 넣는다(기본 1,400원은 예시).
2. 선물 범위: **이체만 먼저**(기본). 모의 선물 매매는 주군이 켜라고 할 때 6.7의 2차 규칙으로.
3. 로그인과 저장: **정함** — 관리자 혼자 시험, 시험용 코드+4자리 비밀번호, 브라우저 저장.
4. 만드는 곳: **정함** — 독립 터미널 `lux-terminal`, 새 저장소 `minetia/lux-terminal`(주군, 12-18).

## 8. 자료 구조 (S.v = 1)

```js
S = {
  v: 1, saved /*저장 시각*/,
  members: [ { id /*1부터*/, code /*'L001'*/, name, off:false, joined } ],
  pin:  { },                       // 회원 id → SHA-256 hex
  lux:  { tx: [ { id, day, at, kind:'in'|'move'|'out'|'swap', from /*회원 id, CORP=0, 외부 입금은 null*/,
                  to, addr, amt /*정수 LUX*/, st:'done'|'wait'|'no', memo, done } ] },
  ex: {
    cfg: { luxKrw:30 /*원, 주군 결정*/, krwPerUsdt:1400 /*원/USDT, 예시·관리자가 현재 환율로 수정*/,
           /* luxPx(µUSDT) = floor(luxKrw*1e6/krwPerUsdt), 저장하지 않고 계산 */
           feeBp:30, quoteSec:15, minLux:100, dayMaxLux:1000000,
           btcSrc:'bybit'|'manual', btcManual:0 /*µUSDT*/,
           reserve:{ tUSDT:1000000000000 /*1,000,000*/, tBTC:2000000000 /*20*/ },
           futOn:false, maxLev:20 },
    led:  [ { id, at, day, who /*회원 id, 회사=0*/, acct:'spot'|'fut', asset:'tUSDT'|'tBTC',
              amt /*부호 있는 정수*/, kind:'conv'|'fee'|'xfer'|'pnl'|'margin'|'seed', ref } ],
    conv: [ { id, at, day, who, from:'LUX'|'tUSDT'|'tBTC', to, inAmt, outAmt, fee, feeAsset,
              px:{ lux, btc, krwPerUsdt }, quotedAt, luxTx /*lux.tx id 또는 null*/ } ],
    pos:  []                       // 2차 선물용, 1차에서는 빈 배열
  },
  audit: [ { at, what } ]
}
```
- 회사 보유분은 처음 자료를 만들 때 `led`에 `who:0, kind:'seed'`로 넣는다. 잔액은 언제나 장부 합계로 계산한다. 따로 잔액 값을 저장하지 않는다.
- 기록은 지우거나 고치지 않는다(초기화 기능만 예외). 되돌릴 일은 반대 기록으로 남긴다.
- `Lux.check(S)` 검사:
  - `lux.tx`의 `kind`는 `in/move/out/swap`만. `swap`은 `st:'done'`, `from`/`to` 중 하나는 `CORP`, 다른 하나는 있는 회원.
  - 회원·회사의 (계정, 자산)별 `led` 합계 ≥ 0, 회원 LUX 잔액 ≥ 0.
  - 모든 `conv`에 대응하는 `led` 줄이 있고, LUX가 들어간 `conv`는 `luxTx`가 가리키는 `swap`이 있으며 금액이 같다.
  - tUSDT 전체 합 = `seed` 합, tBTC도 같다.
  - LUX: 회원 합 + 회사 지갑 + 승인된 외부 출금 + 대기 중 출금 = 1e9.

## 9. 엔진 함수 (lux_engine.js, 전역 이름 `Lux`)

| 함수 | 하는 일 |
|---|---|
| `seed()` | 처음 자료: 회사 지갑, 시험 회원 L001~L005와 각 10,000 LUX, 회사 보유분 seed |
| `addMember(S,name)` / `setOff(S,id,off)` | 시험 회원 추가·정지 |
| `addr(id)` / `corpAddr` / `owner(S,a)` / `bal(S,id)` / `corpBal(S)` | LUX 주소와 잔액(gofoint에서 복사, 씨앗만 바꿈) |
| `credit` / `send` / `corpSend` / `decide` | LUX 넣기·보내기·회사 보내기·외부 출금 승인(gofoint에서 복사) |
| `deposit(S,who,amt)` | 관리자 외부 입금(시험). `kind:'in', from:null` |
| `exBal(S,who,acct,asset)` | 시험 USDT·BTC 장부 합계 |
| `quote(S,who,from,to,amt,px)` | 저장하지 않고 받을 양·수수료·환율·만료 시각 계산 |
| `convert(S,who,q)` | 견적대로 확정. 6.6의 원자성 규칙 |
| `xfer(S,who,dir,amt)` | 현물↔선물 tUSDT 이체 |
| `fund(S,asset,amt)` | 관리자 "시험 자산 채우기": 회사 현물 계정에 tUSDT·tBTC를 `kind:'seed'`로 더한다 |
| `setCfg(S,patch)` | 관리자 설정. 범위 검사, 감사 기록 |
| `setPin(S,who,pin)` / `login(S,code,pin)` | 시험용 로그인 |
| `resetTest(S)` | 관리자 "시험 장부 초기화": `seed()` 상태로 되돌린다. 실행 전 백업 파일을 먼저 받게 한다 |
| `check(S)` / `stats(S)` | 자료 검사, 관리자 요약 |

가격 부르기(`fetch`)는 엔진 밖 화면 코드에 둔다. 엔진은 가격을 인자로만 받는다(노드에서 시험할 수 있게).

## 10. 화면

### 회원: main.html
- **내 지갑**: 받기 주소·복사, 보내기(주소, LUX, 메모), 내역. 내역에 `swap`은 "변환"으로 보인다.
- **현물 변환**: 위에 보유 LUX/tUSDT/tBTC. 보내는 자산·받는 자산 선택, 금액, "최대", 견적 받기 → 견적 칸(받을 양, 수수료, 적용 가격, 원화 값, 남은 초) → 변환하기 → 확인 창 → 완료 알림. 아래에 내 변환 내역.
- **선물**: 현물 tUSDT / 선물 tUSDT 잔액, 이체 폼(방향, 금액). `futOn`이 꺼져 있으면 "모의 선물 매매는 아직 꺼져 있습니다" 한 줄.
- **내역**: 변환·이체·LUX 이동을 한 표에.
- 숫자는 단위와 "시험"을 붙여 보여 준다(예: `12.50 시험 USDT`).

### 관리자: admin.html
- **회사 지갑**: 주소·복사, 보유 LUX·tUSDT·tBTC, 회원에게 LUX 보내기, **시험 자산 채우기**(자산 고르기 + 양).
- **시험 회원**: 목록(코드, 이름, 주소, LUX, 시험 USDT·BTC), 추가, 정지, 시험 비밀번호 정하기, 외부 입금(시험).
- **외부 출금 승인**: 대기 목록, 승인·거절.
- **변환 설정**: LUX 원화 가격(30원)과 원/USDT 환율, 수수료, 견적 유효 초, 최소·하루 최대, BTC 시세 출처(Bybit/수동)와 수동가, 선물 스위치, 최대 레버리지.
- **내역**: 전체 LUX 이동, 변환, 이체(검색·쪽 나누기).
- **백업·초기화**: 백업 파일 받기·불러오기, 시험 장부 초기화(백업 받기 → 확인 문구 입력 → 실행).
- 관리자 화면은 시험 단계라 비밀번호 없이 연다. 맨 위에 "관리자 시험 화면 · 주소를 남에게 알리지 마세요"를 적는다.

## 11. 시험 전용 장치 (빠지면 안 됨)

1. 모든 화면 맨 위에 "시험용 · 실제 자산이 아닙니다" 띠.
2. tUSDT·tBTC를 밖으로 보내는 함수는 **만들지 않는다**. 나갈 길은 LUX로 되돌리기와 현물↔선물 이체뿐.
3. 외부로 부르는 주소는 `https://api.bybit.com/v5/market/tickers` (GET, 공개) 하나만. API 키 입력 칸, 서명, 주문 주소를 넣지 않는다. 다음 grep 결과가 0줄이어야 한다:
   `grep -nE "X-BAPI|api_key|apiKey|order/create|/v5/order|/v5/position|secret" *.html *.js`
4. 화면 어디에도 "실거래", "입금 주소(실제)" 같은 말을 쓰지 않는다.
5. README에 "실제 서비스로 쓰려면 거래소·가상자산 관련 인가와 법률 검토가 필요하다"를 적는다.

## 12. 관리자 시험 순서 (한 브라우저, 탭 두 개)

1. 탭 A에서 `admin.html`을 연다. 백업 파일을 먼저 받는다. "변환 설정"에서 원/USDT 환율을 현재 값으로 넣고, 회사 지갑의 LUX·tUSDT·tBTC 잔고를 적어 둔다.
2. 탭 A "회사 지갑"에서 L001에게 LUX 1,000을 보낸다. L001 잔고가 1,000 늘었는지 본다.
3. 탭 B에서 `login.html` → L001과 시험 비밀번호(기본 `0000`)로 들어간다 → 메인 → **내 지갑**에서 LUX 잔고를 확인한다.
4. **현물 변환**에서 LUX 1,000 → tUSDT. 견적에 원화 30,000원, 받을 tUSDT, 수수료가 보이는지 확인하고 확정한다.
5. 탭 A를 새로 고친다. 회사 지갑 LUX +1,000, 회사 tUSDT는 회원이 받은 양만큼 줄었는지(수수료는 회사에 남음), 변환 내역 1건이 보이는지 본다.
6. 탭 B에서 tUSDT → tBTC, tBTC → tUSDT, tUSDT → LUX를 한 번씩 하고, 매번 탭 A에서 회사 쪽 잔고가 반대로 움직였는지 본다.
7. 탭 B **선물**에서 현물 → 선물 → 현물 이체를 한 번 한다.
8. 탭 B **내 지갑**에서 회사 지갑 주소로 LUX를 그냥 보내 본다. 변환이 아니라 단순 입금으로 기록되고 tUSDT가 생기지 않아야 한다.
9. 기존 시스템이 그대로인지 본다: 같은 브라우저에서 gofoint 관리자 페이지를 열어 자료가 전과 같은지(회원 수, 회사 지갑 LUX) 확인한다.
10. 끝나면 "시험 장부 초기화"나 1번에서 받은 백업 불러오기로 되돌린다.

## 13. 작업 순서와 확인

각 단계 끝에 커밋 하나. 단계마다 PC에 저장하고 주군에게 보여 준 뒤 GitHub에 올린다.

**0단계: 준비**
- 새 저장소 `minetia/lux-terminal`이 있고 GitHub Pages 주소 `https://minetia.github.io/lux-terminal/`이 열리는지 본다. 아니면 여기서 멈추고 주군에게 알린다(맨 앞 "주군이 먼저 할 일").
- 이 지시서를 `docs/spec.md`로 저장.
- gofoint 원본 엔진을 읽기만 해서 복사할 함수(4장)를 뽑는다. btc-pon 저장소에는 커밋하지 않는다.
- 확인: btc-pon 저장소 `git status`가 깨끗함(바뀐 파일 0개).

**1단계: 엔진과 저장**
- `lux_engine.js`(지갑 부분 복사 + `seed/addMember/check`), `lux_store.js`(lux_ 키).
- 노드 시험 `test/engine.test.js` (`node test/engine.test.js`, 외부 라이브러리 없이): 보내기·회사 보내기·외부 출금 요청/승인/거절을 무작위 2,000번 돌린 뒤 매번 `Lux.check(S)===true`, LUX 총량 = 1e9.
- 확인: 3장 grep 0줄. 브라우저에서 저장 후 개발자 도구로 보면 새 키가 모두 `lux_`로 시작하고 `coingo-plan-v1`은 바뀌지 않음.

**2단계: 변환·선물 엔진**
- `exBal/quote/convert/xfer/fund/setCfg/deposit/resetTest/stats`.
- 노드 시험 추가:
  - 무작위 연산 5,000번(변환 각 쌍, 이체, 입금, 내부 보내기, 외부 출금, 시험 자산 채우기) 뒤 매번 `check` 통과.
  - tUSDT, tBTC 총량 = `seed` 합. 잔액 음수 0건. 실패한 연산은 `S`가 한 글자도 안 바뀜(`JSON.stringify` 비교).
  - 경계: 최소 미만, 하루 한도 초과, 보유분 부족, 만료 견적, 정지 회원 → 모두 거부.
  - 반올림: 1 LUX, 최대 금액, 가격 1µUSDT 같은 극단값에서 회원 수령 ≤ 이론값, 차이 < 1 최소 단위.
  - 가격: 환율 1,400원이면 `luxPx`=21,428, 1,300원이면 23,076.
- 확인: 시험 결과 전체 통과 출력을 보고에 붙인다.

**3단계: 로그인·메인·내 지갑**
- `index.html`, `login.html`, `main.html`(내 지갑 탭까지), `admin.html`(회사 지갑·시험 회원·승인·백업).
- 확인: 틀린 비밀번호 거부, 로그인 없이 메인 주소로 오면 로그인으로 감, 로그아웃 후 뒤로 가기로 못 들어감, 두 탭 동시 저장 시 "다른 창에서 바뀐 더 새로운 내용" 알림.

**4단계: 현물 변환**
- 회원 현물 변환 탭, 관리자 변환 설정.
- 확인: 1,000 LUX → tUSDT 후 회원 LUX −1,000, 회사 지갑 +1,000, 환율 1,400원 기준 회원 tUSDT = floor(1,000×21,428) − 수수료 ceil(21,428,000×0.003) = 21,428,000 − 64,284 = 21,363,716 µUSDT(약 21.36 tUSDT), 화면 원화 30,000원. 환율을 1,300원으로 바꾸면 새 견적의 1 LUX = 23,076 µUSDT. 견적 15초 지나면 확정 막힘. Bybit 막힘을 흉내(주소를 틀리게) → BTC 쌍 막힘, 수동가 넣으면 풀림.

**5단계: 선물 계정 이체와 관리자 시험**
- 선물 탭 이체.
- 확인: 현물→선물→현물 왕복 후 합계 같음, 선물 잔액보다 많이 못 뺌. 이어서 12장 관리자 시험 순서 1~10번을 그대로 따라 하고 번호마다 잔고 숫자나 화면 캡처를 보고에 붙인다.

**6단계(주군이 켜라고 할 때만): 모의 선물 매매** — 6.7의 2차 규칙.

**7단계: 문서와 배포**
- README(무엇인지, 시험 전용, 저장 키 목록, 기존 시스템과 분리 이유, 법적 한 줄), 11장 grep 0줄 확인.
- GitHub Pages 주소에서 12장 순서를 한 번 더.

## 14. 하지 말 것

- btc-pon 저장소의 어떤 파일도 고치지 않는다(gofoint 포함). gofoint 엔진은 읽기만 한다.
- `lux_`로 시작하지 않는 브라우저 저장 키를 만들거나 읽거나 지우지 않는다.
- Supabase를 건드리지 않는다.
- 실제 거래소 API 키, 서명 요청, 주문·포지션 API를 넣지 않는다.
- `lux.tx`, `ex.led`, `ex.conv` 기록을 고치거나 지우는 코드를 만들지 않는다(초기화 기능만 예외, 관리자 확인 후).

## 15. 보고 형식

단계마다:
1. 한 일과 바뀐 파일, 커밋 해시.
2. 확인 항목별 통과/실패와 증거(시험 출력, 화면 캡처, 콘솔 오류 수).
3. 기본값으로 진행한 것과 주군이 정할 것.
4. 못 한 것과 이유.
