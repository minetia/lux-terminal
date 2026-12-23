-- lux_25 — 공개 키로 열려 있던 두 길 좁히기 (lux_18 의 일부만 먼저. 주군 확인 뒤 묶음 시간에만)
--   계획: E:\md\lux\20261223_공개노출_막기.md
--   1) public.lux_cmp_data: 관리자(lux.adm_err() null)만. anon 권한 회수.
--      (lux_18 §2 와 같은 정의. 화면 admin.html 은 먼저 구글 토큰으로 부르도록 바꿔 둔다 — 지금 정의에서도 통함)
--   2) public.lux_shadow_view: PIN 을 한 번도 바꾸지 않은 회원(처음 값 0000)은 보지 못함,
--      관리자 회원(구글 관리자로 연결됨)도 이 옛 길로는 보지 못함(구글 경로만).
--      나머지(돌려주는 모양·10분 5번 잠금)는 lux_08 그대로.
--   지우지 않는 것: 장부·fauto·sig_state·최근 봉·스위치·login_try 기록.
--
-- 되돌리기:
--   1) 20261222_lux_07_cmp_data.sql 다시 실행(공개 키 판 lux_cmp_data)
--   2) 20261222_lux_08_shadow_view.sql 다시 실행(0000 기본값 판 lux_shadow_view)

-- ───────────── 1) lux_cmp_data — 관리자만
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

-- ───────────── 2) lux_shadow_view — 0000 기본값·관리자 회원 거부
create or replace function public.lux_shadow_view(p_member integer, p_hash text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s jsonb; ua timestamptz; v bigint; want text; c text; nfail int; m jsonb;
begin
  if p_member is null or p_member <= 0 or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'err', 'bad');
  end if;
  c := 'L' || lpad(p_member::text, 3, '0');
  select count(*) into nfail from lux.login_try t
   where t.code = 'shadow:' || c and t.ok = false and t.at > now() - interval '10 minutes';
  if nfail >= 5 then return jsonb_build_object('ok', false, 'err', 'locked'); end if;

  -- 구글 관리자로 연결된 회원은 이 옛 길(PIN 확인값)로 보지 않는다
  if exists (select 1 from lux.member_link k where k.member_id = p_member and k.adm and not k.off) then
    return jsonb_build_object('ok', false, 'err', 'google');
  end if;

  select l.s, l.updated_at, l.ver into s, ua, v from lux.ledger l where l.id = 2;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_shadow'); end if;
  select e into m from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) e
   where e->>'id' = p_member::text limit 1;
  want := s->'pin'->>p_member::text;          -- lux_08 의 0000 기본값을 뺐다
  -- 저장된 값이 없거나, 저장돼 있어도 처음 값(0000)의 확인값과 같으면 못 본다(12-23 기준 L002~L005 가 이 경우)
  if m is not null and (want is null
       or want = encode(extensions.digest('lux:' || p_member::text || ':0000', 'sha256'), 'hex')) then
    insert into lux.login_try (code, ok) values ('shadow:' || c, false);
    return jsonb_build_object('ok', false, 'err', 'pin_unset');
  end if;
  if m is null or want is distinct from p_hash then
    insert into lux.login_try (code, ok) values ('shadow:' || c, false);
    return jsonb_build_object('ok', false, 'err', 'pin');
  end if;

  return jsonb_build_object(
    'ok', true, 'at', ua, 'ver', v, 'now', now(),
    'member', jsonb_build_object('id', p_member, 'code', m->>'code', 'name', m->>'name', 'off', m->'off'),
    'fut_on', s->'ex'->'cfg'->'futOn', 'max_lev', s->'ex'->'cfg'->'maxLev',
    'fut_bal', (select coalesce(sum((e->>'amt')::numeric), 0)
                  from jsonb_array_elements(coalesce(s->'ex'->'led', '[]'::jsonb)) e
                 where e->>'who' = p_member::text and e->>'acct' = 'fut' and e->>'asset' = 'tUSDT'),
    'pos', (select coalesce(jsonb_agg(q.p order by (q.p->>'id')::int desc), '[]'::jsonb)
              from (select p from jsonb_array_elements(coalesce(s->'ex'->'pos', '[]'::jsonb)) p
                     where p->>'who' = p_member::text
                     order by (p->>'st' = 'open') desc, (p->>'id')::int desc
                     limit 30) q),
    'fauto', (select jsonb_build_object('preset', f.preset, 'on', f."on", 'mg', f.mg, 'lev', f.lev,
                                        'tp', f.tp, 'sl', f.sl, 'at', f.updated_at)
                from lux.fauto f where f.member_id = p_member::text)
  );
end $$;
revoke all on function public.lux_shadow_view(integer, text) from public;
grant execute on function public.lux_shadow_view(integer, text) to anon, authenticated, service_role;
