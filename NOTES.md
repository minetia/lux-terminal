---
## 2026-12-22 · lux-runner 버전 9 — 97바이트 오류 수정 (loadEngine 파일 없음)

### 원인 분석
| 항목 | 내용 |
|---|---|
| 오류 형태 | POST 500, clen=97바이트 (버전 8 이후) |
| 이전 오류 (clen=45) | gate() SCRAM 인증 실패 (LUX_DB_URL 비밀번호 불일치 — 대표가 수정 완료) |
| 97바이트 오류 원인 | loadEngine()이 `_shared/lux_sig.js`·`_shared/lux_engine.js`를 찾지 못함 |
| 오류 메시지 | lux_sig.js·lux_engine.js를 찾지 못했습니다: No such file or directory (os error 2): open |
| 바이트 계산 | 80자 slice → UTF-8 97바이트 (정확히 일치) |
| 근거 | lux_load.ts CANDIDATES=['./','../../../'] — './'가 _shared/ 이므로 거기 없으면 실패 |

### 수정 내용 (버전 9 배포)
| 파일 | 변경 |
|---|---|
| `_shared/lux_sig.js` | 신규 추가 (E:\lux\lux_sig.js 273줄 그대로) |
| `_shared/lux_engine.js` | 신규 추가 (E:\lux\lux_engine.js 499줄 그대로) |
| index.ts·runner.ts·bybit.ts·db_pg.ts·_shared/step.ts·_shared/lux_load.ts | 버전 8과 동일 |

### 배포 결과
- 버전 9 ACTIVE (project bkhnpuymukgsdkbhtnlm, 2026-12-22)
- 배포 후 크론 주기 대기 중 — 돌면 run_log에 행 쌓이는지 확인 필요

### 되돌리기
- Supabase 대시보드에서 lux-runner 이전 버전으로 롤백 가능
- 기능 변경 없음 (파일 추가만)


---
## 2026-12-21 · lux-runner 엣지 함수 배포 및 실행 점검

### 사전 확인
| 항목 | 결과 |
|---|---|
| gate 누출 여부 (admin.html #srv-start) | 없음 — gate는 함수 스코프 로컬, x-lux-gate 헤더로만 전송, localStorage·sessionStorage·console·URL·run_log 어디에도 남지 않음 |
| ledger id=1 decision 기준값 | 0건 |
| ledger id=1 exit_log 기준값 | 0건 |

### 배포 이력
| 차수 | 버전 | 내용 |
|---|---|---|
| 4차 | v3 ACTIVE | _shared/step.ts 임포트 경로 수정 ./_shared/step.ts |
| 5차 | v4 ACTIVE | _shared/lux_engine.js 추가 |

### 실행 결과 (5차 배포 후)
| 항목 | 결과 |
|---|---|
| cron lux-runner-1min | 매분 정상 발화 (postgres_logs: cron job 2 completed: 1 row) |
| 엣지 함수 응답 | 500 오류 (EDGE_FUNCTION_ERROR) — 매회 |
| 오류 원인 | password authentication failed for user "postgres" (supavisor_logs) |
| DB 연결 성공 여부 | 실패 |
| run_log 기록 | 0건 (DB 연결 전에 실패) |
| run_lock no_shadow | 미생성 (DB 연결 실패) |
| ledger id=1 기록 건수 | decision=0건, exit_log=0건 — 기준값 불변 |

### 원인 및 조치 필요
- LUX_DB_URL에 등록한 비밀번호가 Supabase postgres 사용자 비밀번호와 불일치
- Supabase 대시보드 -> Edge Functions -> Secrets 에서 LUX_DB_URL 값을 올바른 비밀번호로 다시 등록
- 올바른 URL: Settings > Database > Connection Pooling > Transaction mode (포트 6543) 에서 복사
- 비밀값 수정 후 엣지 함수 재배포 필요 (MCP deploy_edge_function 한 번 더 호출)

### Supabase 사용량 (5.45/5 GB 초과 건)
- MCP로 각 프로젝트별 세부 전송량 직접 조회 불가 — 미확인
- 1분 러너 하루 추정: 요청 1회당 약 1-2 KB x 1440회/일 = 약 2.9 MB/일 (DB 쿼리 포함 10 MB 이하 예상)
- 현재 500 오류 상태이므로 실제 DB 트래픽은 연결 실패 직전 TLS handshake 수준만

### 되돌리기
- 엣지 함수 v4는 v3 대비 _shared/lux_engine.js 추가만 — 기능 차이 없음
- Supabase 대시보드에서 이전 버전으로 롤백 가능
---
## 2026-12-21 · 4단계 (나) push 완료

### 전·중·후 확인
| 단계 | 결과 |
|---|---|
| 전: 원격 main 해시 | 8eaa72e ✔ |
| 중: push 후 원격 main | 09b3391 ✔ |
| 후: 실사이트 ?v= 해시 일치 | admin.html ✔ bot.html ✔ (GitHub Pages 반영 완료) |

### e2e21.py 결과
- 셀렉터 버그 수정: `[data-sec="ex"]` → `.msec[data-sec="ex"]` (nav 단추도 매칭되는 문제)
- **전체 통과** (로컬 서버 대상, 실사이트 admhelp 로그인 불가로 로컬만)

### 미확인
- 휴대폰 390px 화면 넘침: **미확인**
- 봇 도는 채로 메뉴 전환: **미확인**
- 자동매매 끄기 확인창 동작: **미확인**

### 되돌리기
```
git revert 09b3391
git push origin main
```

---


---
## 2026-12-21 · 로그인 불가 문제 수정 (치킨-에그 PIN 잠금)

### 원인
| 항목 | 내용 |
|---|---|
| 커밋 | 122e9b3 (관리자 화면 막기) |
| 증상 | L001 "회원 코드 또는 비밀번호가 맞지 않습니다" — 로그인 불가 |
| 원인 | admin.html이 PIN 0000 강제 변경 + 0000으로 되돌리기 차단 (`if(p==='0000') return`) → PIN 변경 후 망각 시 완전 잠금 |
| 치킨-에그 | 로그인 불가 → admin.html 접근 불가 → PIN 변경 불가 → 로그인 불가 |
| 최근 커밋 영향 | 09b3391·a2afcf6·ffad81e 는 login.html의 ?v= 해시만 변경 — 로그인 로직 무관 |
| NOTES·WORKLOG | 이전 발생 기록 없음 (사용자 발언 "또 안들어가지네" 로 과거 발생 추정) |

### 고친 내용
| 파일 | 변경 |
|---|---|
| login.html | `<details id="rst">` 비밀번호 초기화 섹션 추가 (회원 코드 입력 → confirm → pin[id] 삭제 → 0000 복귀) |
| test/e2e_login.py | 로그인 e2e 신규 (처음 상태 0000 / 저장 PIN 7777 / 초기화 단추 8항목) |

### 보안 주의사항
- 초기화 단추는 회원 코드만 알면 누구든 PIN을 0000으로 초기화 가능 (시험용 화면 특성상 허용)
- 장부·잔액 등 다른 자료는 삭제하지 않음 (pin[id] 항목만 제거)

### 테스트 결과
| 테스트 | 결과 |
|---|---|
| node test/engine.test.js (전 suite) | 전체 통과 |
| python3 test/stamp.py --check | 전체 통과 |
| python3 test/e2e_login.py (신규 8항목) | **전체 통과** |
| python3 test/e2e.py (기존 82개) | 미실행 (Linux 환경 필요: /usr/bin/google-chrome) |

### 되돌리기
```
git revert <커밋 번호>
git push origin main
```

### 지금 화면에서 들어갈 수 있는 방법 (코드 배포 전)
DevTools(F12) → Application → Local Storage → `lux_terminal_v1` → JSON 편집 → `pin` 객체에서 키 `1` 삭제 → IndexedDB(`lux_terminal` → `lux_s` → 키 `lux_terminal_v1`)도 같은 편집 → 새로고침 → L001 + 0000

---

---
## 2026-12-21 · 6차 배포 (LUX_DB_URL 갱신 후 재배포) 결과

### 배포
- 버전: v7 ACTIVE (2026-12-21 14:32 UTC)
- 변경 없음 — 소스 동일, LUX_DB_URL 비밀값 갱신 후 재배포

### 실행 결과
| 항목 | 결과 |
|---|---|
| 엣지 함수 버전 | v7 (배포 성공) |
| cron 발화 | 1분마다 정상 (14:22~14:37 UTC 연속 확인) |
| 엣지 함수 응답 | 여전히 500 (EDGE_FUNCTION_ERROR, 97 bytes) |
| DB 연결 | 실패 — run_log 0건 |
| ledger id=1 | decision=0건, exit_log=0건 — 기준값 불변 |
| run_lock runner | lock_until 2026-12-20 19:14 UTC (만료) — 정상 |

### 원인 추정
- 500 응답 97바이트 → {"ok":false,"err":"gate"} 추정
- gate()가 DB 접속 자체에서 실패하고 있음
- LUX_DB_URL이 아직 올바르지 않을 가능성

### 대표 확인 필요
1. Supabase 대시보드 → Logs → Edge Functions → 최신 항목 에러 메시지 직접 확인
2. Settings → Database → Connection Pooling → Transaction mode (포트 6543) URL과 LUX_DB_URL 비교
3. URL 재등록 후 비밀값 저장 → 이후 "재배포해"라고 말씀해 주시면 한 번 더 올림



---
## 2026-12-21 · PIN 초기화 보안 재구현 (cb23649 위에 고침)

### 작업 배경
cb23649(login.html 공개 초기화 칸)가 로그아웃 상태에서 회원 코드만 알면 누구나 남의 PIN을 0000으로 초기화할 수 있는 보안 취약점이었다.
대표 지시: "안전하게 고쳐" — 공개 초기화 칸 제거, 관리자 전용 PIN 초기화, 관리자 복구 코드 발급.

### 바뀐 파일
| 파일 | 변경 내용 |
|---|---|
| login.html | `#rst` (공개 초기화 칸) 제거 → `#rcv` (복구 코드 UI) 추가 |
| admin.html | sha256Hex/genRecCode/showRecCode 함수 추가, pgf onsubmit 복구 플래그 처리+복구 코드 발급, pf onsubmit 관리자 본인이면 복구 코드 발급, #prinitb (회원 PIN 초기화 버튼) 추가 |
| test/e2e_login.py | 보안 항목 3개 추가: 공개 초기화 칸 없음, admin #prinitb 초기화, 복구 코드 복구(틀린 코드 거부/맞는 코드 성공/재사용 불가) |

### 복구 코드 시스템
- PIN 변경 성공 시: 8자 무작위 복구 코드 생성 (대문자+숫자, 모호한 문자 제외)
- 화면에 한 번만 표시 → 사용자가 메모
- sha256(코드) 해시를 localStorage의 lux_rc_{memberId}에 저장 (코드 자체는 버림)
- login.html #rcv: 회원 코드 + 복구 코드 → sha256 비교 → 일치시 pin 삭제, lux_rc_ok_{id} 플래그
- admin.html #pgf: lux_rc_ok_{id} 있으면 0000 허용 (복구 직후 한 번만)
- 복구 코드는 한 번 쓰면 무효화

### 확인 결과
| 항목 | 결과 |
|---|---|
| stamp.py --check | 전체 통과 (해시 어긋남 0개) |
| engine.test.js | 전체 통과 |
| e2e_login.py | Linux 환경 필요 (미확인) |
| 금지어 검사 | 없음 |

### 되돌리는 방법
git show cb23649:login.html > login.html  (공개 초기화 칸으로 되돌리기)
admin.html: sha256Hex/genRecCode/showRecCode 함수 제거, pgf onsubmit 원래대로 복원, prinitb 버튼 제거

### 커밋 대상 (대표가 "올려"라고 할 때)
login.html, admin.html, test/e2e_login.py

