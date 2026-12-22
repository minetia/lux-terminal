-- lux_10 — 서버 용량 관리 (현황 34, 주군 2026-12-22 "보내"). 23시(또는 그 뒤) 묶음에 적용. 아직 적용 안 함.
--   흐름: DB → Supabase 저장소 `lux-archive`(임시) → 주군 PC. 단계마다 줄 수·sha256 확인 뒤에만 앞 단계를 지운다.
--   ① 저장소 바구니 `lux-archive` (비공개. 공개 정책 없음 → 서버 전용 키로만 읽고 씀)
--   ② lux.archive_file — 저장소에 넣은 파일 목록(줄 수·크기·sha256·만든 때·PC가 받은 때)
--   ③ public.lux_store_stat() — 관리자 [서버] 칸용(누구나 읽기): DB 크기, 표 크기, 저장소 대기 파일 수·크기, 마지막 PC 수령
--   ④ lux.cleanup 고침: 보관하는 표(run_log·decision·exit_log·sig_log·ledger_snap)는 **그냥 지우지 않는다**.
--      그 표들은 lux-archive 함수가 파일로 넣고 다시 읽어 확인한 뒤에만 지운다. 시스템 기록(job_run_details·http_response·login_try)은 지금처럼.
--      klines 는 원래부터 cleanup 이 지우지 않았다(그대로).
--   매일 부르기(cron)는 함수 배포·확인 뒤에 lux_11 로 따로 건다.
--   지우지 않는 것: ledger(장부·열린 포지션), fauto, srv_mode, sig_state, run_lock, work_status, kline_gap, backfill_state, archive_file.
-- 되돌리기:
--   select cron.unschedule('lux-archive-daily');   -- lux_11 을 걸었다면
--   lux.cleanup 은 lux_06 판으로 다시 만든다(E:\lux\server\migrations\20261222_lux_06_timeout_cleanup.sql ② 블록).
--   drop function if exists public.lux_store_stat(); drop table if exists lux.archive_file;
--   바구니는 비어 있을 때만: delete from storage.buckets where id = 'lux-archive';

-- ① ───────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('lux-archive', 'lux-archive', false, 52428800)
on conflict (id) do nothing;

-- ② ───────────────────────────────
create table if not exists lux.archive_file (
  id        bigserial primary key,
  path      text not null unique,           -- 예: klines/spot_15m/2026-11-12.ndjson.gz
  tbl       text not null,
  grp       text not null default '',
  day       date not null,
  rows      integer not null,
  bytes     integer not null,
  sha256    text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  made_at   timestamptz not null default now(),
  pulled_at timestamptz                      -- PC 가 받아 확인하고 저장소에서 지운 때
);
alter table lux.archive_file enable row level security;
revoke all on lux.archive_file from anon, authenticated;

-- ③ ───────────────────────────────
create or replace function public.lux_store_stat()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true, 'now', now(),
    'db_bytes', pg_database_size(current_database()),
    'tables', (select coalesce(jsonb_object_agg(c.relname, pg_total_relation_size(c.oid)), '{}'::jsonb)
                 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'lux' and c.relkind = 'r'),
    'wait_files', (select count(*) from lux.archive_file where pulled_at is null),
    'wait_bytes', (select coalesce(sum(bytes), 0) from lux.archive_file where pulled_at is null),
    'store_bytes', (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o where o.bucket_id = 'lux-archive'),
    'last_made', (select max(made_at) from lux.archive_file),
    'last_pulled', (select max(pulled_at) from lux.archive_file),
    'pulled_files', (select count(*) from lux.archive_file where pulled_at is not null));
$$;
revoke all on function public.lux_store_stat() from public;
grant execute on function public.lux_store_stat() to anon, authenticated, service_role;

-- ④ ───────────────────────────────
create or replace function lux.cleanup()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r jsonb := '{}'::jsonb;
  n bigint;
  t0 timestamptz := clock_timestamp();
begin
  delete from cron.job_run_details where start_time < now() - interval '1 day';
  get diagnostics n = row_count; r := r || jsonb_build_object('job_run_details', n);

  delete from net._http_response where created < now() - interval '1 day';
  get diagnostics n = row_count; r := r || jsonb_build_object('http_response', n);

  delete from lux.login_try where at < now() - interval '1 day';
  get diagnostics n = row_count; r := r || jsonb_build_object('login_try', n);

  -- run_log·decision·exit_log·sig_log·ledger_snap 은 여기서 지우지 않는다(lux-archive 가 보관 확인 뒤 지움, 현황 34)

  return r || jsonb_build_object(
    'ms', round((extract(epoch from (clock_timestamp() - t0)) * 1000)::numeric, 1),
    'db_bytes', pg_database_size(current_database())
  );
end;
$$;
