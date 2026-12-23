-- lux_29: 서버 장부 화면 바뀜 판정(lux_s_get 지문)에서 현물 봇 lastTick 을 뺀다.
-- 까닭: 켜진 현물 봇의 lastTick 이 러너가 돌 때마다(매분) 바뀌어, 열어 둔 서버 장부 화면이 매분 장부 전체를 다시 받았다.
-- 화면은 lastTick 을 보여 주지 않는다. 체결·상태(state)·잔고가 바뀌면 지문이 바뀌어 그대로 다시 받는다.
-- 주군 12-23 18:1xZ "둘 다 하세요 ... 막힌 문제 예외로 바로" 에 따라 묶음 시각 밖에서 바로 반영.
-- 되돌리기: E:\md\lux\backup_20261223\lux_29_rollback.sql (sig 줄만 옛 판).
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
