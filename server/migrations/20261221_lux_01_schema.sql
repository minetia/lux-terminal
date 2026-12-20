-- lux 서버 2단계 (1/2): 스키마 · 표 · 색인 · 잠금
-- 계획서 docs/plan-server.md 2장(서버 표) · 5장 2번(run_lock) · 6장 1번(RLS)
-- 만드는 곳: Supabase 프로젝트 lux-terminal = bkhnpuymukgsdkbhtnlm (서울, Postgres 17)
-- btc-pon(aryigdvtecpuzpchjzue)에는 절대 돌리지 않는다.
--
-- 되돌리기: drop schema lux cascade;
--
-- 시각 칸 규칙 (주군 결정 2026-12-21, TZ=Asia/Manila)
--   * DB 칸이 timestamptz 인 것은 UTC 로 저장한다. 사람이 보는 날짜는 화면에서 Asia/Manila 로 바꾼다.
--   * 엔진이 만드는 글자 at·day 는 장부 S(jsonb) 안에 그대로 들어간다. 그래서 러너·api 함수는
--     TZ=Asia/Manila 로 돌려야 브라우저가 쓴 줄과 날짜가 섞이지 않는다(1단계 확인 결과 1번).
--   * decision.at · exit_log.at 는 엔진이 주는 **ms**(Date.now()), bar_t · klines.t 는 **초**다(step.ts normBars).

create schema if not exists lux;

-- 공개 키(anon)·로그인 사용자가 lux 에 닿지 못하게 한다. 쓰는 쪽은 Edge Function(service_role)뿐이다.
revoke all on schema lux from public;
grant usage on schema lux to postgres, service_role;

-- ───────────────────────── 1. ledger — 장부 S 통째 (1=진짜, 2=섀도)
create table if not exists lux.ledger (
  id          smallint primary key check (id in (1,2)),
  s           jsonb       not null,
  ver         bigint      not null default 0,
  eng         text,
  updated_at  timestamptz not null default now()
);
comment on table lux.ledger is '장부 S 통째. 쓸 때 where ver = 읽은 ver (낙관적 잠금). id 1=진짜, 2=섀도.';

-- ───────────────────────── 2. ledger_snap — 하루 1번 + 전환 직전 (7일)
create table if not exists lux.ledger_snap (
  id         bigserial primary key,
  ledger_id  smallint    not null,
  ver        bigint      not null,
  s          jsonb       not null,
  at         timestamptz not null default now()
);
create index if not exists ledger_snap_at_idx on lux.ledger_snap (at);

-- ───────────────────────── 3. fauto — 선물 자동매매 설정 (lux_fauto 칸 그대로)
--   lux_fauto = {who,p,on,mg,lev,tp,sl} → member_id=who, preset=p. mg·lev·tp·sl 은 **글자**다.
--   "on" 은 Postgres 예약어라 큰따옴표로 적는다(이름은 계획서대로 둔다).
create table if not exists lux.fauto (
  member_id   text primary key,
  preset      text,
  mg          text,
  lev         text,
  tp          text,
  sl          text,
  "on"        boolean     not null default false,
  updated_at  timestamptz not null default now()
);

-- ───────────────────────── 4. sig_state — 신호 상태 fst
create table if not exists lux.sig_state (
  member_id   text not null,
  tf          text not null,
  st          jsonb,
  updated_at  timestamptz not null default now(),
  primary key (member_id, tf)
);

-- ───────────────────────── 5. decision — 판단 기록 (30일)
--   칸을 lux_flog.js 의 fixRow 와 똑같이 맞췄다. closed jsonb·px 는 없고 note 가 있다.
create table if not exists lux.decision (
  id         bigserial primary key,
  member_id  text     not null,
  ledger_id  smallint not null,                 -- 0=브라우저가 보낸 것, 1=진짜, 2=섀도
  at         bigint   not null,                 -- ms (lux_flog at)
  bar_t      bigint,                            -- 신호 봉 time (초)
  tf         text,
  preset     text     not null,
  act        text     not null check (act in ('enter','skip','hold','exitOnly','none')),
  side       smallint not null default 0 check (side in (-1,0,1)),
  src        text              check (src in ('bar','ib')),
  why        text,
  age        numeric,
  el         numeric,
  mg         numeric,
  blk        text,
  pos_id     integer,
  note       text,
  eng        text
);
-- 같은 신호를 두 번 넣지 못하게. lux_flog 의 열쇠 pre|tf|bar|src 앞에 회원을 더한 것.
-- tf·src 가 null 일 수 있어 Postgres 15+ 의 nulls not distinct 를 쓴다(이 프로젝트는 17).
create unique index if not exists decision_sig_uk
  on lux.decision (member_id, preset, tf, bar_t, src) nulls not distinct;
create index if not exists decision_at_idx on lux.decision (at);

-- ───────────────────────── 6. exit_log — 선물 청산 한 줄씩 (30일)
--   칸은 lux_engine.js futClose() 가 돌려주는 {id,who,why,px,pnl,fee,side,ep,qty,margin} 와
--   step.ts 가 붙이는 src('tick'=감시 / 'bar'=봉 / 'sig'=신호 반전) 그대로다.
create table if not exists lux.exit_log (
  id         bigserial primary key,
  ledger_id  smallint not null,
  member_id  text     not null,
  pos_id     integer  not null,
  src        text              check (src in ('tick','bar','sig')),
  why        text,                              -- 강제청산·손절·익절·추적·배열변경·EMA교차 …
  px         bigint,                            -- 체결가 µUSDT
  pnl        bigint,
  fee        bigint,
  side       smallint          check (side in (-1,1)),
  ep         bigint,
  qty        bigint,
  margin     bigint,
  at         bigint   not null,                 -- ms
  eng        text
);
create index if not exists exit_log_at_idx on lux.exit_log (at);

-- ───────────────────────── 7. sig_log — 신호로그 (90일)
create table if not exists lux.sig_log (
  id      bigserial primary key,
  bar_t   bigint not null,                      -- 봉 시작 초
  tf      text,
  preset  text,
  side    smallint check (side in (-1,0,1)),
  px      double precision,
  mg      numeric,
  blk     text,
  ok      boolean,
  r15     double precision,
  r60     double precision,
  r240    double precision,
  mfe     double precision,
  mae     double precision
);
create unique index if not exists sig_log_uk on lux.sig_log (bar_t, tf, preset) nulls not distinct;

-- ───────────────────────── 8. klines — 확정 봉 (지우지 않음). 2-2단계까지 비워 둔다.
create table if not exists lux.klines (
  cat  text   not null check (cat in ('spot','linear')),
  tf   text   not null,
  t    bigint not null,                         -- 봉 시작 초
  o    double precision not null,
  h    double precision not null,
  l    double precision not null,
  c    double precision not null,
  v    double precision,
  "to" double precision,                        -- 거래대금. TO 도 예약어라 따옴표를 쓴다.
  primary key (cat, tf, t)
);

-- ───────────────────────── 9. kline_gap — 빈 구간
create table if not exists lux.kline_gap (
  id         bigserial primary key,
  cat        text not null,
  tf         text not null,
  from_t     bigint not null,
  to_t       bigint not null,
  missing    integer,
  checked_at timestamptz not null default now(),
  note       text
);

-- ───────────────────────── 10. backfill_state — 어디까지 받았나
create table if not exists lux.backfill_state (
  cat        text not null,
  tf         text not null,
  cursor_t   bigint,
  first_t    bigint,
  done       boolean not null default false,
  calls      integer not null default 0,
  err        text,
  updated_at timestamptz not null default now(),
  primary key (cat, tf)
);

-- ───────────────────────── 11. run_log — 러너 실행 기록 (3일)
create table if not exists lux.run_log (
  id           bigserial primary key,
  at           timestamptz not null default now(),
  ms           integer,
  ticks        integer,
  bybit_calls  integer,
  bybit_err    integer,
  bot_fills    integer,
  fut_acts     integer,
  wrote        integer,
  err          text
);
create index if not exists run_log_at_idx on lux.run_log (at);

-- ───────────────────────── 12. login_try — 임시 로그인 시도 (1일)
create table if not exists lux.login_try (
  id   bigserial primary key,
  code text,
  at   timestamptz not null default now(),
  ok   boolean
);
create index if not exists login_try_code_at_idx on lux.login_try (code, at);

-- ───────────────────────── 13. run_lock — 겹쳐 돌지 않게 (5장 2번)
create table if not exists lux.run_lock (
  name       text primary key,
  lock_until timestamptz not null default now() - interval '1 second',
  holder     text,
  taken_at   timestamptz
);
insert into lux.run_lock (name) values ('runner'), ('backfill'), ('cleanup')
  on conflict (name) do nothing;

-- lock_until < now() 일 때만 잡는다. 못 잡으면 false — 러너는 바로 끝낸다.
create or replace function lux.take_lock(p_name text, p_sec integer default 70, p_holder text default null)
returns boolean
language plpgsql
as $$
begin
  update lux.run_lock
     set lock_until = now() + make_interval(secs => greatest(p_sec, 1)),
         holder     = p_holder,
         taken_at   = now()
   where name = p_name
     and lock_until < now();
  return found;
end;
$$;

create or replace function lux.free_lock(p_name text)
returns boolean
language plpgsql
as $$
begin
  update lux.run_lock set lock_until = now() - interval '1 second' where name = p_name;
  return found;
end;
$$;

-- ───────────────────────── RLS: 모든 표에 켜고 정책은 두지 않는다 (6장 1번)
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'lux' loop
    execute format('alter table lux.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- 표 권한도 service_role 에게만 준다(공개 키에는 아무것도 주지 않는다).
grant select, insert, update, delete on all tables in schema lux to service_role;
grant usage, select on all sequences in schema lux to service_role;
revoke all on all functions in schema lux from public;
grant execute on all functions in schema lux to service_role;
alter default privileges in schema lux grant select, insert, update, delete on tables to service_role;
alter default privileges in schema lux grant usage, select on sequences to service_role;
