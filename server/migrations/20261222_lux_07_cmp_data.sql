-- lux_07 — 관리자 [서버] "서버·화면 대조" 칸이 읽는 **읽기 전용** 함수 (묶음 시간에 적용)
--   서버 섀도(ledger 2)의 판단기록·신호로그 최근 몫만 돌려준다. 쓰는 것 없음.
--   공개 키로 부른다(lux_health 와 같은 방식). 모의 기록이라 감출 값이 없고, 장부·비밀값은 내보내지 않는다.
--   크기: 관리자가 [대조하기]를 누를 때만 부른다(자동 반복 없음). 판단 300줄·신호 600줄 한도.
-- 되돌리기:
--   drop function if exists public.lux_cmp_data(bigint, text);
create or replace function public.lux_cmp_data(p_since bigint, p_member text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'at', now(),
    'dec', coalesce((select jsonb_agg(jsonb_build_object(
              'bar_t', d.bar_t, 'tf', d.tf, 'preset', d.preset, 'src', d.src,
              'act', d.act, 'side', d.side, 'why', d.why, 'at', d.at) order by d.bar_t desc)
            from (select * from lux.decision
                   where ledger_id = 2 and member_id = p_member and bar_t >= p_since
                   order by bar_t desc limit 300) d), '[]'::jsonb),
    'sig', coalesce((select jsonb_agg(jsonb_build_object(
              'bar_t', s.bar_t, 'tf', s.tf, 'preset', s.preset, 'side', s.side,
              'ok', s.ok, 'blk', s.blk) order by s.bar_t desc)
            from (select * from lux.sig_log where bar_t >= p_since
                   order by bar_t desc limit 600) s), '[]'::jsonb),
    'runner_last', (select max(r.at) from lux.run_log r)
  )
$$;
revoke all on function public.lux_cmp_data(bigint, text) from public;
grant execute on function public.lux_cmp_data(bigint, text) to anon, authenticated, service_role;
