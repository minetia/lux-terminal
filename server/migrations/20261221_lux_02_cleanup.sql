-- lux 서버 2단계 (2/2): 자동 정리 크론 · 크기 보기
-- 계획서 docs/plan-server.md 3장 2번(lux-cleanup, 하루 1번 03:17 UTC) · 3번(db_size)
-- 만드는 곳: bkhnpuymukgsdkbhtnlm 뿐이다.
--
-- 되돌리기:
--   select cron.unschedule('lux-cleanup');
--   drop function if exists lux.cleanup();
--   drop function if exists lux.db_size();

-- ───────────────────────── lux.db_size() — DB 전체와 표별 상위 10개
create or replace function lux.db_size()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with t as (
    select (n.nspname || '.' || c.relname) as tbl,
           pg_total_relation_size(c.oid)   as bytes
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r','p','m')
       and n.nspname not in ('pg_catalog','information_schema')
     order by pg_total_relation_size(c.oid) desc
     limit 10
  )
  select jsonb_build_object(
    'at',        to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'db_bytes',  pg_database_size(current_database()),
    'db_pretty', pg_size_pretty(pg_database_size(current_database())),
    'warn_300mb', pg_database_size(current_database()) > 300 * 1024 * 1024,
    'top', (
      select coalesce(jsonb_agg(jsonb_build_object(
               't', tbl, 'bytes', bytes, 'pretty', pg_size_pretty(bytes)
             ) order by bytes desc), '[]'::jsonb)
        from t
    )
  );
$$;
comment on function lux.db_size() is '계획서 3장 3번. 관리자 화면 [서버] 메뉴가 읽는다. 300MB 넘으면 warn_300mb=true.';

-- ───────────────────────── lux.cleanup() — 지난 것 지우기
--   cron.job_run_details 3일 · net._http_response 1일 · run_log 3일 · login_try 1일
--   decision 30일 · exit_log 30일 · sig_log 90일 · ledger_snap 7일
--   klines·kline_gap·backfill_state 는 **지우지 않는다**(3-1장).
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
  delete from cron.job_run_details where start_time < now() - interval '3 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('job_run_details', n);

  delete from net._http_response where created < now() - interval '1 day';
  get diagnostics n = row_count; r := r || jsonb_build_object('http_response', n);

  delete from lux.run_log where at < now() - interval '3 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('run_log', n);

  delete from lux.login_try where at < now() - interval '1 day';
  get diagnostics n = row_count; r := r || jsonb_build_object('login_try', n);

  -- decision.at · exit_log.at 는 엔진이 주는 ms 다.
  delete from lux.decision
   where at < (extract(epoch from (now() - interval '30 days')) * 1000)::bigint;
  get diagnostics n = row_count; r := r || jsonb_build_object('decision', n);

  delete from lux.exit_log
   where at < (extract(epoch from (now() - interval '30 days')) * 1000)::bigint;
  get diagnostics n = row_count; r := r || jsonb_build_object('exit_log', n);

  -- sig_log.bar_t 는 봉 시작 **초**다.
  delete from lux.sig_log
   where bar_t < (extract(epoch from (now() - interval '90 days')))::bigint;
  get diagnostics n = row_count; r := r || jsonb_build_object('sig_log', n);

  delete from lux.ledger_snap where at < now() - interval '7 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('ledger_snap', n);

  return r || jsonb_build_object(
    'ms', round((extract(epoch from (clock_timestamp() - t0)) * 1000)::numeric, 1),
    'db_bytes', pg_database_size(current_database())
  );
end;
$$;
comment on function lux.cleanup() is '계획서 3장 2번. 크론 lux-cleanup 이 하루 1번 03:17 UTC 에 부른다.';

revoke all on function lux.db_size() from public;
revoke all on function lux.cleanup() from public;
grant execute on function lux.db_size() to service_role;
grant execute on function lux.cleanup() to service_role;

-- ───────────────────────── 크론 lux-cleanup (하루 1번 03:17 UTC)
--   pg_cron 의 일정은 늘 UTC 로 센다. 03:17 UTC = 11:17 Asia/Manila.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'lux-cleanup') then
    perform cron.unschedule('lux-cleanup');
  end if;
end;
$$;
select cron.schedule('lux-cleanup', '17 3 * * *', $cron$select lux.cleanup()$cron$);
