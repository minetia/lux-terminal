-- lux_08 — 다른 기기(휴대폰)에서 서버 섀도 사본을 **읽기만** 하는 함수 (작업 현황 32, 묶음 시간에 적용)
--   왜: 설정·장부·포지션이 PC 브라우저(localStorage)에만 있어 휴대폰에서 같은 계정으로 들어가도 안 보인다.
--   무엇: ledger id=2(섀도) 사본에서 **그 회원 것만** 골라 돌려준다. 쓰는 것은 틀린 시도 기록(login_try)뿐.
--   확인: 브라우저와 같은 비밀번호 확인값 sha256('lux:'+id+':'+pin) 을 받아 섀도 장부의 s.pin[id] 와 비교한다.
--         저장된 값이 없으면 기본 비밀번호 0000 의 값과 비교(브라우저 Lux.login 과 같은 규칙).
--         같은 회원 10분 안에 5번 틀리면 잠깐 막는다(4자리 비밀번호 마구 넣기 방지).
--   돌려주는 것: 갱신 시각·판, 회원 코드·이름, 선물 켜짐·최대 배율, 선물 잔고, 포지션(열린 것 + 최근 30개), fauto 설정.
--   비밀번호 확인값·다른 회원·LUX 지갑은 내보내지 않는다.
-- 되돌리기:
--   drop function if exists public.lux_shadow_view(integer, text);
create or replace function public.lux_shadow_view(p_member integer, p_hash text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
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

  select l.s, l.updated_at, l.ver into s, ua, v from lux.ledger l where l.id = 2;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_shadow'); end if;
  select e into m from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) e
   where e->>'id' = p_member::text limit 1;
  want := coalesce(s->'pin'->>p_member::text,
                   encode(extensions.digest('lux:' || p_member::text || ':0000', 'sha256'), 'hex'));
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
