-- lux_06 — 23시(마닐라) 묶음. 작업 현황 29 + 로그 줄이기 2번 + fauto 잘못 들어간 줄 정리
--
-- ① cron_tick: pg_net 호출 대기 5초(기본값) → 58초.
--    러너는 한 번에 약 45초(예산 50초) 돈다. 5초만 기다리면 net._http_response 에
--    매분 timed_out=true 가 남는다(러너 일 자체는 끝까지 한다).
--    겹침: 다음 분 호출이 와도 러너 안의 잠금(lux.take_lock('runner',70))이 막는다 → skip:'lock'.
-- ② lux.cleanup: cron.job_run_details 보관 3일 → 1일 (http_response 는 이미 1일). 시각은 그대로 03:17 UTC.
-- ③ lux.fauto: 회원 번호가 숫자가 아니거나 프리셋이 빈 줄 삭제
--    (v16 이하 shadow_init 이 lux_fauto 의 who·p 이름을 못 읽어 member_id='undefined', preset='' 로 넣은 줄).
--    이 줄은 러너가 "모르는 프리셋"으로 건너뛰어 아무 일도 하지 않으므로 지워도 동작이 바뀌지 않는다.
--    올바른 줄은 러너 v17 배포 뒤 관리자 [자동매매 설정 서버로 보내기]로 다시 넣는다.

-- ① ───────────────────────────────
create or replace function lux.cron_tick() returns void language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from lux.run_lock where name in ('no_shadow','bybit403') and lock_until > now()) then return; end if;
  perform net.http_post(url := 'https://bkhnpuymukgsdkbhtnlm.supabase.co/functions/v1/lux-runner',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','x-lux-gate',(select decrypted_secret from vault.decrypted_secrets where name='lux_runner_gate')),
    timeout_milliseconds := 58000);
end $$;
revoke all on function lux.cron_tick() from public; revoke all on function lux.cron_tick() from anon, authenticated;

-- ② ───────────────────────────────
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

  delete from lux.run_log where at < now() - interval '3 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('run_log', n);

  delete from lux.login_try where at < now() - interval '1 day';
  get diagnostics n = row_count; r := r || jsonb_build_object('login_try', n);

  delete from lux.decision
   where at < (extract(epoch from (now() - interval '30 days')) * 1000)::bigint;
  get diagnostics n = row_count; r := r || jsonb_build_object('decision', n);

  delete from lux.exit_log
   where at < (extract(epoch from (now() - interval '30 days')) * 1000)::bigint;
  get diagnostics n = row_count; r := r || jsonb_build_object('exit_log', n);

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
comment on function lux.cleanup() is '계획서 3장 2번. 크론 lux-cleanup 이 하루 1번 03:17 UTC 에 부른다. lux_06: job_run_details 1일.';
revoke all on function lux.cleanup() from public;
grant execute on function lux.cleanup() to service_role;

-- ③ ───────────────────────────────
delete from lux.fauto where member_id !~ '^[0-9]+$' or coalesce(preset, '') = '';

-- 되돌리기 ─────────────────────────
--   ① 20261222_lux_05_cron_tick.sql 의 cron_tick 본문을 다시 실행(timeout_milliseconds 없는 판).
--   ② 20261221_lux_02_cleanup.sql 의 lux.cleanup 본문을 다시 실행(job_run_details 3일).
--   ③ 지운 줄은 동작하지 않던 줄이라 되돌릴 것이 없다. 필요하면 관리자 [자동매매 설정 서버로 보내기].
