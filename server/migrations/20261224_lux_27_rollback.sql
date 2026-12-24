-- lux_27 되돌리기 — 20261224_lux_27_google_approve.sql 을 거꾸로. 총괄이 묶음 시간에만.
--   1) public.lux_me() 를 lux_27 전 정의로 복원 (2026-12-24 pg_get_functiondef('public.lux_me()'::regprocedure) 로 읽은 글자 그대로.
--      lux_14 111~132줄과 같다. 권한 줄은 lux_14 304·311줄과 같게)
--   2) lux_27 함수 drop
--   3) 표는 지우지 않고 이름만 바꿈(기록 보관. drop 은 주군 확인 뒤)
--   ※ 승인으로 생긴 lux.member_link 줄과 서버 장부(lux.ledger id 1·2) members 의 새 회원 줄(id 1001~1099, gno L01~)은
--     지우지 않는다(회원 자료). 필요하면 주군 확인 뒤 따로. 그 회원은 lux_me 의 'no' 칸이 없어질 뿐 code(L10nn)로 그대로 들어간다.
--   ※ tg_outbox 의 'join' 줄은 7일 뒤 기존 tg_send 정리가 지운다.

begin;

-- ───────────── 1) lux_me 원래 정의 (글자 그대로)
CREATE OR REPLACE FUNCTION public.lux_me()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare lk record; s jsonb; m jsonb; aal text; need boolean;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'err', 'auth', 'member', null, 'adm', false, 'aal', null, 'need_aal2', false);
  end if;
  aal := auth.jwt()->>'aal';
  need := lux.need_aal2();
  select l.member_id, l.adm into lk from lux.member_link l where l.user_id = auth.uid() and not l.off;
  if not found then
    return jsonb_build_object('ok', true, 'member', null, 'adm', false, 'aal', aal, 'need_aal2', need);
  end if;
  select l.s into s from lux.ledger l where l.id in (1, 2) order by l.id limit 1;
  select e into m from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) e
   where e->>'id' = lk.member_id::text limit 1;
  return jsonb_build_object('ok', true, 'aal', aal, 'need_aal2', need, 'adm', lk.adm,
    'member', jsonb_build_object('id', lk.member_id, 'code', m->>'code', 'name', m->>'name',
                                 'off', coalesce((m->>'off') = 'true', false)));
end $function$;
revoke all on function public.lux_me() from public, anon;
grant execute on function public.lux_me() to authenticated, service_role;

-- ───────────── 2) lux_27 함수
drop function if exists public.lux_adm_join_no(uuid);
drop function if exists public.lux_adm_join_ok(uuid, integer, boolean, text);
drop function if exists public.lux_adm_join_list(boolean);
drop function if exists public.lux_join();
drop function if exists lux.member_no(jsonb, integer);
drop function if exists lux.mail_hint(text);
drop function if exists lux.luxt_addr(integer);
drop function if exists lux.imul32(bigint, bigint);
-- ※ 승인 때 넣은 기본 지급(lux.tx '시험용 지급' 줄)도 회원 자료라 되돌리기에서 지우지 않는다(주군 확인 뒤 따로)

-- ───────────── 3) 표: 이름만 바꿈(지우지 않음). 색인 이름도 같이 비켜 둠(다시 넣을 때 겹치지 않게)
alter index if exists lux.join_req_wait rename to join_req_wait_old_20261224;
alter table if exists lux.join_req rename to join_req_old_20261224;
alter table if exists lux.join_log rename to join_log_old_20261224;

commit;

-- 확인(읽기만):
--   select to_regprocedure('public.lux_join()'), to_regclass('lux.join_req'), to_regclass('lux.join_req_old_20261224');   -- null, null, 있음
--   select position('''no''' in pg_get_functiondef('public.lux_me()'::regprocedure)) = 0 as me_restored;                   -- t
