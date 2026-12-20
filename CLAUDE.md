# lux-terminal 작업 규칙

시험용 터미널이다. 실제 거래가 아니다.

## 일 나누기

| 일 | 도우미 | 모델 |
|---|---|---|
| 계획서, 엔진·돈 계산 (`lux_engine.js`, `lux_hist.js`의 정산·선물·수수료) | **planner** | opus |
| 화면 (`*.html`, `lux_ui.css`, `lux_ui.js`, `lux_chart.js`), e2e 시험 | **ui-worker** | sonnet |
| 파일·코드 찾기, grep 검색 | **finder** | haiku |

- 큰 변경은 **planner로 계획부터** 세우고, 계획이 정해진 뒤에 고친다.
- ui-worker는 `lux_engine.js`를 건드리지 않는다. 엔진이 필요하면 planner로 넘긴다.
- finder는 아무것도 고치지 않는다.
- **총괄**(주 세션)은 도우미가 낸 결과를 검토하고, 올리기 전에 **전체 시험을 직접 돌려 통과를 확인**한다.

## 올리기

- `git push`는 주군이 **"올려"라고 할 때만** 한다. 도우미는 올리지 않는다.
- 올리기 전에: `git fetch` → `git status`로 목록을 보여 주고 → 주군이 말한 파일만 담아 **한 커밋** → `git -c push.negotiate=true push origin main` → `git ls-remote origin main`으로 원격 main이 같은지 확인해 알린다.
- 목록에 없는 파일이 있으면 올리지 말고 물어본다. 계획서(`docs/plan-*.md`)는 커밋하지 않는다.

## 계획서가 있는 곳

- 계획서는 **`docs/plan-*.md`**에서 읽고 쓴다. 도우미도 총괄도 여기를 본다.
- 이 파일들은 **커밋하지 않는다.** 대신 **주군 컴퓨터 `E:\md\lux`에 원본을 둔다.**
- **총괄만** 그 폴더에 쓸 수 있다(도우미는 주군 컴퓨터에 닿지 못한다). 그래서 **도우미가 계획서를 고치면 총괄이 `E:\md\lux`로 옮겨 맞춘다.**
- 계획서를 고친 도우미는 **보고에 "계획서 고침"이라고 적는다.** 총괄이 그것을 보고 옮긴다.

## 전체 시험 (올리기 전 총괄이 확인)

```
node test/engine.test.js  store  bridge  exchange  bot  hist
python3 test/e2e.py  e2e2 ~ e2e11  responsive.py
python3 test/stamp.py --check
```

금지어 검사 세 개가 비어 있어야 한다.

```
grep -rnE "localStorage\.clear|sessionStorage\.clear|X-BAPI|api_key|apiKey|order/create|/v5/order|/v5/position|SUPABASE_SERVICE_ROLE_KEY|eyJ[A-Za-z0-9_-]{20,}|sb_secret_|실거래" *.html *.js *.css server/
grep -rn "secret" *.html *.js *.css server/ | grep -vE "vault\.secrets|decrypted_secret|create_secret|update_secret"
grep -n "coingo" *.html *.js | grep -v "^lux_bridge.js"
```

첫 검사는 `server/`(lux 서버 코드와 `server/migrations/`의 SQL)까지 본다. 잡는 것은 **키 값 자체**다 — `eyJ…`(JWT)와 `sb_secret_…`, 그리고 환경값 이름 `SUPABASE_SERVICE_ROLE_KEY`. 서비스 키는 **Edge Function 안에서 환경값으로만** 쓰고 저장소에 적지 않는다. 브라우저에는 공개 키만 간다.

둘째 검사가 낱말 `secret`을 따로 보는 까닭: Vault를 쓰려면 그 이름 넷(`vault.secrets`·`decrypted_secret`·`create_secret`·`update_secret`)이 SQL에 꼭 있어야 해서 예외로 뺐다. **그 예외를 첫 검사에 섞지 않는다** — 섞으면 그 이름이 적힌 줄에 진짜 키를 숨길 수 있다. 키 값 검사는 예외 없이 모든 줄을 본다.

`service_role`이라는 **낱말 자체는 금지어가 아니다.** 그것은 Postgres 역할 이름일 뿐이라 `grant … to service_role` 줄이 마이그레이션 SQL에 꼭 있어야 하고, 적혀 있어도 새는 것이 없다.

시험용 서버는 `(python3 -m http.server 8765 >/dev/null 2>&1 & echo $! > /tmp/http.pid)`로 띄우고 그 pid만 끈다.

## 고칠 때와 보고할 때

1. 주군이 알려 주신 문제는 **고치기 전에 그 상황을 시험으로 먼저 만든다.** 그 시험이 실패하는 것을 확인한 뒤에 고치고, 고친 뒤 통과하는 것을 확인한다.
2. 보고 끝에 두 가지를 나누어 적는다.
   - **모의 자료로 확인한 것** — 시험·모의 시세·만들어 낸 자료로 확인한 것.
   - **실제 화면·시세로는 미확인인 것** — 배포된 화면이나 진짜 시세로는 아직 보지 못한 것.
3. 올린 뒤에는 **주군이 실제 화면에서 확인하실 것 1~2개**를 적는다.
4. btc-pon 실제 거래와 대조하는 표에서는 **청산 사유가 "(오프라인 재생)"인 거래를 처음부터 따로 빼서 표시한다.** 그동안 btc-pon이 꺼져 있었다는 뜻이라 그 뒤의 진입까지 어긋나므로, 섞어 세지 않는다. 수동 진입·수동 청산·반자동 진입도 같이 따로 적는다.
5. **"문제없다"는 말은 실제로 확인한 것에만 쓴다.** 확인하지 않았으면 "미확인"이라고 적는다.

## 바뀌지 않는 규칙

- 브라우저 저장 키는 모두 `lux_`로 시작한다. 남의 키는 읽지도 지우지도 않는다. `localStorage.clear`·`sessionStorage.clear`는 쓰지 않는다.
- 외부 주소는 `api.bybit.com`의 공개 시세(tickers·kline)뿐이다. 새 주소·CDN·websocket은 넣지 않는다.
- 거래소 키·실제 주문·서명은 없다.
- 시험 USDT·BTC는 밖으로 나갈 수 없다.
- 화면에 "시험용 · 실제 자산이 아닙니다"를 적는다(`bot.html`만 주군 지시로 숨김). 화면에 "실거래"라는 낱말을 쓰지 않는다.
- 봇 엔진의 **정산 계산은 그대로** 둔다.
- 손대지 않는 것: `lux_bridge.js`, `admin.html`의 gofoint 칸(`#gfc`, `gfl/gfn/gfr`, `LuxBridge`), `docs/spec.md`(주군 문서), `test/bridge.test.js`, `kind:'out'` 기록 형식.
- btc-pon 저장소와 그 Supabase는 **읽기만** 한다(`git fetch`/`git show`, SELECT만).
- `lux_*.js`나 `lux_ui.css`를 고치면 `python3 test/stamp.py`로 html의 `?v=` 버전 표시를 다시 맞춘다.
- 보고는 **바꾼 곳 / 백업 / 확인 결과 / 되돌리는 방법** 차례로 적는다. 확인하지 않은 것은 "미확인"이라고 적는다.
