-- lux_11 — lux-archive 를 매일 부르기 (현황 34). **lux_10 적용 + lux-archive 배포 + LUX_STORE_KEY 넣기 + 손으로 한 번 불러 확인한 뒤에만** 건다.
--   03:37·03:47·03:57 UTC(마닐라 11:37~11:57) 세 번 — 한 번에 40초·30파일까지 하므로 밀린 것을 나눠 처리한다.
--   겹침은 함수 안 잠금(lux.take_lock('archive',120))이 막는다. 장부 id=1 은 건드리지 않는다.
-- 되돌리기:
--   select cron.unschedule('lux-archive-daily'); drop function if exists lux.archive_tick();

-- 12-23 묶음에서 찾음: lux.take_lock 은 run_lock 에 있는 줄만 갱신한다. 'archive' 줄이 없으면 늘 skip:'locked' 로 아무것도 안 한다.
insert into lux.run_lock (name) values ('archive') on conflict (name) do nothing;

create or replace function lux.archive_tick() returns void language plpgsql set search_path = '' as $$
begin
  perform net.http_post(url := 'https://bkhnpuymukgsdkbhtnlm.supabase.co/functions/v1/lux-archive',
    body := '{"action":"archive"}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','x-lux-gate',(select decrypted_secret from vault.decrypted_secrets where name='lux_runner_gate')),
    timeout_milliseconds := 58000);
end $$;
revoke all on function lux.archive_tick() from public; revoke all on function lux.archive_tick() from anon, authenticated;

select cron.schedule('lux-archive-daily', '37,47,57 3 * * *', $$select lux.archive_tick()$$);
