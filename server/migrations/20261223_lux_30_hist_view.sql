-- lux_30: 진짜 장부(id 1) 이력 표 — 러너 v26 LUX_ARC=1 과 함께 (대표 12-23 "나로 지금 제대로 켜라", 막힌 문제 예외로 바로)
-- 1) lux.ledger_hist 에 seq(스위치 차례)를 붙인다. id 1 줄은 넣을 때 lux.srv_mode.seq 를 트리거가 적는다.
--    끄기 → 합치기 → 올리기 → 다시 켜기를 하면 seq 가 늘어, 옛 차례의 이력 줄은 새 장부에 붙이지 않는다(올린 장부에 이미 다 있음).
--    기본 키를 (ledger_id, seq, part, item_id) 로 바꾼다(차례가 바뀌면 같은 번호가 다시 옮겨질 수 있음). 지금 표는 0줄이다.
-- 2) lux.hist_member(rows, mid, bids): 회원 것만 거르기(lux_s_get 과 같은 기준 + plan 의 carry·folded·botArc 도 회원 것만). 순수 함수.
-- 3) public.lux_hist_get(p_seq, p_after): 서버 장부 화면이 이력 줄을 받아 되붙인다(lux_srv.js arcUndoAll). 인증은 lux_s_get 과 같다.
--    p_seq 가 지금 차례와 다르면 처음부터(full:true) 보낸다.
-- 4) public.lux_merge_get: 'hist' 칸(그 차례의 이력 줄 전부)을 더한다. 관리자 화면 합치기가 되붙인 뒤 합친다.
-- 되돌리기: E:\md\lux\backup_20261223\lux_30_rollback.sql
begin;

alter table lux.ledger_hist add column if not exists seq int not null default 0;
alter table lux.ledger_hist drop constraint if exists ledger_hist_pkey;
alter table lux.ledger_hist add constraint ledger_hist_pkey primary key (ledger_id, seq, part, item_id);
drop index if exists lux.ledger_hist_arc;
create index if not exists ledger_hist_arc on lux.ledger_hist (ledger_id, seq, arc);

create or replace function lux.ledger_hist_seq() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ledger_id = 1 then
    new.seq := coalesce((select m.seq from lux.srv_mode m where m.id = 1), 0);
  else
    new.seq := 0;
  end if;
  return new;
end $$;
drop trigger if exists ledger_hist_seq on lux.ledger_hist;
create trigger ledger_hist_seq before insert on lux.ledger_hist
  for each row execute function lux.ledger_hist_seq();

create or replace function lux.hist_member(p_rows jsonb, p_mid int, p_bids jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(
    case when r->>'part' = 'plan' then
      jsonb_build_object('arc', r->'arc', 'part', 'plan', 'item', jsonb_build_object(
        'arc', r->'item'->'arc', 'cut', r->'item'->'cut',
        'carry',  coalesce((select jsonb_agg(e) from jsonb_array_elements(coalesce(r->'item'->'carry', '[]'::jsonb)) e
                             where (e->>'who') = p_mid::text), '[]'::jsonb),
        'folded', coalesce((select jsonb_agg(e) from jsonb_array_elements(coalesce(r->'item'->'folded', '[]'::jsonb)) e
                             where (e->>'who') = p_mid::text), '[]'::jsonb),
        'botArc', coalesce((select jsonb_object_agg(t.k, t.v) from jsonb_each(coalesce(r->'item'->'botArc', '{}'::jsonb)) t(k, v)
                             where t.k ~ '^[0-9]+$' and coalesce(p_bids, '[]'::jsonb) @> jsonb_build_array(t.k::bigint)), '{}'::jsonb)))
    else r end
    order by (r->>'arc')::int, r->>'part', (r->'item'->>'id')::bigint), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
  where r->>'part' = 'plan'
     or (r->>'part' = 'bt' and coalesce(p_bids, '[]'::jsonb) @> jsonb_build_array(r->'item'->'bot'))
     or (r->>'part' in ('led', 'pos', 'conv') and (r->'item'->>'who') = p_mid::text)
$$;
revoke all on function lux.hist_member(jsonb, int, jsonb) from public, anon, authenticated;

create or replace function public.lux_hist_get(p_seq int default null, p_after int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare mid integer; adm_ boolean; on_ boolean; sq int; s jsonb; bids jsonb; rows_ jsonb; full_ boolean; aft int;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'err', 'auth'); end if;
  select l.member_id, l.adm into mid, adm_ from lux.member_link l where l.user_id = auth.uid() and not l.off;
  if mid is null then return jsonb_build_object('ok', false, 'err', 'member'); end if;
  if lux.need_aal2() then return jsonb_build_object('ok', false, 'err', 'aal2'); end if;
  select coalesce(m."on", false), coalesce(m.seq, 0) into on_, sq from lux.srv_mode m where m.id = 1;
  if not coalesce(on_, false) then return jsonb_build_object('ok', false, 'err', 'not_on'); end if;
  full_ := p_seq is distinct from sq;
  aft := case when full_ then 0 else greatest(coalesce(p_after, 0), 0) end;
  select coalesce(jsonb_agg(jsonb_build_object('arc', h.arc, 'part', h.part, 'item', h.item) order by h.arc, h.part, h.item_id), '[]'::jsonb)
    into rows_ from lux.ledger_hist h where h.ledger_id = 1 and h.seq = sq and h.arc > aft;
  if not coalesce(adm_, false) then
    select l.s into s from lux.ledger l where l.id = 1;
    bids := coalesce((select jsonb_agg(b->'id') from jsonb_array_elements(coalesce(s->'ex'->'bots', '[]'::jsonb)) b
                       where (b->>'who')::int = mid), '[]'::jsonb);
    rows_ := lux.hist_member(rows_, mid, bids);
  end if;
  return jsonb_build_object('ok', true, 'seq', sq, 'full', full_, 'rows', rows_);
end $$;
revoke all on function public.lux_hist_get(int, int) from public, anon;
grant execute on function public.lux_hist_get(int, int) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.lux_merge_get()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e text; m record; b record; l1 record; hist_ jsonb;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  select x."on", x.at, x.seq, x.merged_seq into m from lux.srv_mode x where x.id = 1;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_mode'); end if;
  if m."on" then return jsonb_build_object('ok', false, 'err', 'on'); end if;
  if now() < m.at + interval '90 seconds' then
    return jsonb_build_object('ok', false, 'err', 'wait',
                              'left', ceil(extract(epoch from (m.at + interval '90 seconds' - now())) * 1000)::bigint);
  end if;
  if m.merged_seq >= m.seq then return jsonb_build_object('ok', false, 'err', 'none', 'q', m.seq, 'mq', m.merged_seq); end if;
  select x.seq, x.s, x.ver, x.at into b from lux.ledger_base x
   where x.seq <= m.seq and x.seq > m.merged_seq order by x.seq desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_base'); end if;
  select x.s, x.ver into l1 from lux.ledger x where x.id = 1;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
  /* lux_30: 이 차례에 러너가 이력 표로 옮긴 줄. 화면이 되붙인 뒤 합친다 */
  select coalesce(jsonb_agg(jsonb_build_object('arc', h.arc, 'part', h.part, 'item', h.item) order by h.arc, h.part, h.item_id), '[]'::jsonb)
    into hist_ from lux.ledger_hist h where h.ledger_id = 1 and h.seq = m.seq;
  return jsonb_build_object('ok', true, 'seq', m.seq, 'mq', m.merged_seq,
                            'base_seq', b.seq, 'base_ver', b.ver, 'base_at', b.at, 'base', b.s,
                            'server', l1.s, 'srv_ver', l1.ver, 'hist', hist_, 'now', now());
end $function$;

commit;
