-- 관리자 [서버] 탭용 읽기 전용 상태: DB 크기 · 자동 정리(lux-cleanup) 마지막 결과 · 러너 최근 동작
-- 숫자와 시각만 돌려준다(표 이름·오류 본문은 내보내지 않음)
-- 되돌리기:
--   drop function if exists public.lux_health();
create or replace function public.lux_health()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'at', now(),
    'db_bytes', pg_catalog.pg_database_size(current_database()),
    'warn_300mb', pg_catalog.pg_database_size(current_database()) > 300 * 1024 * 1024,
    'cleanup', (select jsonb_build_object('at', d.start_time, 'ok', d.status = 'succeeded')
                  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                 where j.jobname = 'lux-cleanup' order by d.start_time desc limit 1),
    'cleanup_sched', (select j.schedule from cron.job j where j.jobname = 'lux-cleanup' and j.active),
    'runner_last', (select max(r.at) from lux.run_log r),
    'runner_1h', (select count(*) from lux.run_log r where r.at > now() - interval '1 hour'),
    'runner_err_1h', (select count(*) from lux.run_log r where r.at > now() - interval '1 hour' and r.err is not null and r.err <> ''),
    'run_log_rows', (select count(*) from lux.run_log)
  )
$$;
revoke all on function public.lux_health() from public;
grant execute on function public.lux_health() to anon, authenticated, service_role;
