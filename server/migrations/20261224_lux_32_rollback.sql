-- lux_32 되돌리기 — 20261224_lux_32_slim.sql 을 거꾸로. 총괄이 묶음 시간에만.
--   1) public.lux_s_get 을 lux_29 정의(20261223_lux_29_sget_sig.sql 6~55줄) 글자 그대로 복원 — 지문에 열린 포지션 tickAt·ext 가 다시 들어간다
--   2) public.lux_s_head·lux_s_rows, lux.sl_* 돕는 함수 지움 → 화면은 404 를 받고 지금 길(lux_s_get + lux_hist_get)로 저절로 돈다
--   3) 이력 표 트리거 hist_sum_add·함수 지움, 색인 둘 지움, 표 lux.hist_sum 지움 — 미리 더한 계산값뿐(이력 줄 lux.ledger_hist 는 그대로)
--   장부(lux.ledger)·이력(lux.ledger_hist) 자료는 건드리지 않는다. 두 번 돌려도 된다.

begin;

CREATE OR REPLACE FUNCTION public.lux_s_get(p_sig text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare mid integer; adm_ boolean; on_ boolean; s jsonb; v bigint; ua timestamptz; o jsonb; sig text; bots jsonb; bid jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'err', 'auth'); end if;
  select l.member_id, l.adm into mid, adm_ from lux.member_link l where l.user_id = auth.uid() and not l.off;
  if mid is null then return jsonb_build_object('ok', false, 'err', 'member'); end if;
  if lux.need_aal2() then return jsonb_build_object('ok', false, 'err', 'aal2'); end if;
  select coalesce(m."on", false) into on_ from lux.srv_mode m where m.id = 1;
  if not coalesce(on_, false) then return jsonb_build_object('ok', false, 'err', 'not_on'); end if;
  select l.s, l.ver, l.updated_at into s, v, ua from lux.ledger l where l.id = 1;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
  o := s - 'pin' || jsonb_build_object('pin',
         coalesce((select jsonb_object_agg(k, true) from jsonb_object_keys(coalesce(s->'pin', '{}'::jsonb)) k), '{}'::jsonb));
  if not coalesce(adm_, false) then
    bots := coalesce((select jsonb_agg(b) from jsonb_array_elements(coalesce(s->'ex'->'bots', '[]')) b
                       where (b->>'who')::int = mid), '[]'::jsonb);
    bid  := coalesce((select jsonb_agg(b->'id') from jsonb_array_elements(bots) b), '[]'::jsonb);
    o := o
      || jsonb_build_object('members', coalesce((select jsonb_agg(m) from jsonb_array_elements(coalesce(s->'members','[]')) m
                                                   where (m->>'id')::int = mid), '[]'::jsonb))
      || jsonb_build_object('pin', case when (s->'pin') ? mid::text then jsonb_build_object(mid::text, true) else '{}'::jsonb end)
      || jsonb_build_object('audit', '[]'::jsonb)
      || jsonb_build_object('lux', coalesce(s->'lux', '{}'::jsonb) || jsonb_build_object('tx',
           coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'lux'->'tx','[]')) t
                      where (t->>'from') = mid::text or (t->>'to') = mid::text), '[]'::jsonb)))
      || jsonb_build_object('ex', coalesce(s->'ex', '{}'::jsonb)
           || jsonb_build_object('bots', bots)
           || jsonb_build_object('bt',   coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'ex'->'bt','[]')) t
                                                    where bid @> jsonb_build_array(t->'bot')), '[]'::jsonb))
           || jsonb_build_object('led',  coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'ex'->'led','[]')) t
                                                    where (t->>'who') = mid::text), '[]'::jsonb))
           || jsonb_build_object('pos',  coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'ex'->'pos','[]')) t
                                                    where (t->>'who') = mid::text), '[]'::jsonb))
           || jsonb_build_object('conv', coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'ex'->'conv','[]')) t
                                                    where (t->>'who') = mid::text), '[]'::jsonb)));
  end if;
  /* 봇 lastTick 은 지문에서 뺀다(lux_29) */
  sig := md5(jsonb_set((o - 'saved') #- '{ex,botRunAt}', '{ex,bots}',
           coalesce((select jsonb_agg(b - 'lastTick') from jsonb_array_elements(coalesce(o->'ex'->'bots', '[]'::jsonb)) b), '[]'::jsonb))::text);
  if p_sig is not null and p_sig = sig then
    return jsonb_build_object('ok', true, 'same', true, 'sig', sig, 'ver', v, 'at', ua);
  end if;
  return jsonb_build_object('ok', true, 'same', false, 'sig', sig, 'ver', v, 'at', ua,
                            'member', mid, 'adm', coalesce(adm_, false), 's', o);
end $function$;

drop function if exists public.lux_s_head(text);
drop function if exists public.lux_s_rows(text, int, bigint, bigint, int, bigint);
drop function if exists lux.sl_sum(jsonb, int, int, boolean, jsonb);
drop function if exists lux.sl_hs(int);
drop function if exists lux.sl_trades(jsonb, int, int);
drop function if exists lux.sl_conv(jsonb, int, int);
drop function if exists lux.sl_led(jsonb, int, int);
drop function if exists lux.sl_pos(jsonb, int, int);
drop function if exists lux.sl_bt(jsonb, int, int);
drop function if exists lux.sl_who();
drop trigger if exists hist_sum_add on lux.ledger_hist;
drop function if exists lux.hist_sum_add();
drop function if exists lux.hist_sum_row(text, jsonb);
drop index if exists lux.ledger_hist_bt_bot;
drop index if exists lux.ledger_hist_who;
drop table if exists lux.hist_sum;

commit;
