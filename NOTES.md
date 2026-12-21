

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
