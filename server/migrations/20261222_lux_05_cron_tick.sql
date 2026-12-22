-- 20261222_lux_05_cron_tick.sql — Supabase 무료 한도(전송량·로그) 줄이기. 2026-12-22.
--
-- 왜:
--   1) cron.log_statement 가 켜져 있어 매분 http_post 명령문 전체(약 400바이트)가 Postgres 로그에 남았다.
--      → 명령을 `select lux.cron_tick()` 한 줄로 줄인다.
--   2) 섀도 장부가 없을 때(no_shadow 쉼)나 Bybit 403 쉼(bybit403) 중에도 함수가 매분 깨어나
--      함수 로그·게이트웨이 로그를 남겼다. 러너는 그때 아무 일도 하지 않고 skip 만 돌려준다.
--      → 쉼이 걸려 있으면 cron 이 함수를 아예 부르지 않는다. 쉼이 풀리면 바로 다음 분부터 예전처럼 매분 부른다.
--   섀도가 돌고 있을 때는 예전과 똑같이 매분 부른다(봇 판단 속도·값 그대로).
--
-- 되돌리기: 맨 아래 주석의 "되돌리기" 문을 실행한다.

create or replace function lux.cron_tick()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from lux.run_lock
              where name in ('no_shadow', 'bybit403') and lock_until > now()) then
    return;
  end if;
  perform net.http_post(
    url := 'https://bkhnpuymukgsdkbhtnlm.supabase.co/functions/v1/lux-runner',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-lux-gate', (select decrypted_secret from vault.decrypted_secrets where name = 'lux_runner_gate')
    ),
    body := '{}'::jsonb
  );
end $$;

revoke all on function lux.cron_tick() from public;
revoke all on function lux.cron_tick() from anon, authenticated;

select cron.alter_job(
  job_id := (select jobid from cron.job where jobname = 'lux-runner-1min'),
  command := 'select lux.cron_tick()'
);

-- 되돌리기:
-- select cron.alter_job(
--   job_id := (select jobid from cron.job where jobname = 'lux-runner-1min'),
--   command := $c$
--   select net.http_post(
--     url := 'https://bkhnpuymukgsdkbhtnlm.supabase.co/functions/v1/lux-runner',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-lux-gate', (select decrypted_secret from vault.decrypted_secrets where name = 'lux_runner_gate')
--     ),
--     body := '{}'::jsonb
--   )
--   $c$);
-- drop function if exists lux.cron_tick();
