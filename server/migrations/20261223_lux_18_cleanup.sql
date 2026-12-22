-- lux_18 — 정리: 비밀값(gate)·PIN 해시 길 지우기, 대조 함수 관리자 전용, 새 표 보관 기한
--   계획서 E:\md\lux\20261223_서버장부_고침.md §11(lux_18)·§12.
--   ⚠ 아직 적용하지 않는다. 스위치를 한 번 켜고 끈 뒤(합치기까지) 주군이 확인한 다음, 23시 이후 묶음에서만.
--
--   1) drop: public.lux_srv_mode_set(boolean,text,text), public.lux_ledger_push(…), public.lux_ledger_get(text,boolean),
--            lux.gate_ok(text,text), public.lux_shadow_view(integer,text)(PIN 해시를 받던 길)
--   2) public.lux_cmp_data — 같은 모양으로 다시 만듦: 관리자(lux.adm_err() null)만. anon 권한 회수
--   3) lux.cleanup() — lux_10 판에 더함: cmd 30일(대기 중 'wait' 줄은 남김), semi_used 30일,
--                      ledger_base 최근 3개만, login_try 1일 → 7일(더 오래 둠)
--      run_log·decision·exit_log·sig_log·ledger_snap 은 lux_10 대로 여기서 지우지 않는다(lux-archive 가 보관 확인 뒤 지움)
--   4) Vault lux_runner_gate 는 cron_tick·archive_tick(서버→러너 호출)만 쓴다. 사람 화면에서는 어디에도 받지 않는다.
--      이 파일 뒤에는 그 이름을 읽는 SQL 함수가 lux.cron_tick·lux.archive_tick 둘뿐이어야 한다(_verify_auth ⑨ 참고).
--
-- 되돌리기:
--   1) 20261223_lux_13_real_view.sql 의 lux.gate_ok · 4) lux_ledger_push · 5) lux_ledger_get · 6) lux_srv_mode_set 정의를 다시 실행하고,
--      바로 이어 20261223_lux_14_auth.sql 의 10) 끝 do 블록(anon·authenticated 권한 회수)을 다시 실행한다.
--      (lux_13 파일 끝의 grant … to anon 줄은 실행하지 않는다)
--   2) 20261222_lux_08_shadow_view.sql 다시 실행(lux_shadow_view)
--   3) 20261222_lux_07_cmp_data.sql 다시 실행(공개 키 판 lux_cmp_data)
--   4) 20261222_lux_10_archive.sql 의 ④ lux.cleanup 정의 다시 실행

-- ───────────── 1) 지우기
drop function if exists public.lux_srv_mode_set(boolean, text, text);
drop function if exists public.lux_ledger_push(text, jsonb, text, boolean, bigint);
drop function if exists public.lux_ledger_get(text, boolean);
drop function if exists public.lux_shadow_view(integer, text);
drop function if exists lux.gate_ok(text, text);

-- ───────────── 2) lux_cmp_data — 관리자만 (돌려주는 모양은 lux_07 과 같음)
create or replace function public.lux_cmp_data(p_since bigint, p_member text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e text;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  return jsonb_build_object(
    'at', now(),
    'dec', coalesce((select jsonb_agg(jsonb_build_object(
              'bar_t', d.bar_t, 'tf', d.tf, 'preset', d.preset, 'src', d.src,
              'act', d.act, 'side', d.side, 'why', d.why, 'at', d.at) order by d.bar_t desc)
            from (select * from lux.decision x
                   where x.ledger_id = 2 and x.member_id = p_member and x.bar_t >= p_since
                   order by x.bar_t desc limit 300) d), '[]'::jsonb),
    'sig', coalesce((select jsonb_agg(jsonb_build_object(
              'bar_t', s.bar_t, 'tf', s.tf, 'preset', s.preset, 'side', s.side,
              'ok', s.ok, 'blk', s.blk) order by s.bar_t desc)
            from (select * from lux.sig_log y where y.bar_t >= p_since
                   order by y.bar_t desc limit 600) s), '[]'::jsonb),
    'runner_last', (select max(r.at) from lux.run_log r));
end $$;
revoke all on function public.lux_cmp_data(bigint, text) from public, anon;
grant execute on function public.lux_cmp_data(bigint, text) to authenticated, service_role;

-- ───────────── 3) cleanup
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

  delete from lux.login_try where at < now() - interval '7 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('login_try', n);

  -- 끝난 명령만 30일 뒤 (대기 중 'wait' 는 러너 expireCmds 가 expired 로 바꾼 뒤에 지워진다)
  delete from lux.cmd where st <> 'wait' and at < now() - interval '30 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('cmd', n);

  delete from lux.semi_used where at < now() - interval '30 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('semi_used', n);

  -- 합치기 기준은 최근 3개만(가장 최근 것이 다음 합치기 기준이다)
  delete from lux.ledger_base where seq < coalesce((select min(b.seq) from (select x.seq from lux.ledger_base x
                                                    order by x.seq desc limit 3) b), 0);
  get diagnostics n = row_count; r := r || jsonb_build_object('ledger_base', n);

  -- run_log·decision·exit_log·sig_log·ledger_snap 은 여기서 지우지 않는다(lux-archive 가 보관 확인 뒤 지움, 현황 34)

  return r || jsonb_build_object(
    'ms', round((extract(epoch from (clock_timestamp() - t0)) * 1000)::numeric, 1),
    'db_bytes', pg_database_size(current_database())
  );
end;
$$;
comment on function lux.cleanup() is '크론 lux-cleanup 이 하루 1번 03:17 UTC 에 부른다. lux_18: cmd·semi_used 30일, ledger_base 3개, login_try 7일.';
revoke all on function lux.cleanup() from public, anon, authenticated;
grant execute on function lux.cleanup() to service_role;
