-- lux_24b: lux 가 보내는 모든 텔레그램 알림 맨 앞에 [럭스] (대표 10:38Z "럭스로 보내")
-- 같은 봇을 BTC터미널도 쓰므로 누가 보냈는지 구분하려는 것. tg_put 한 곳에서만 붙인다
-- (sess_watch 등 다른 함수가 '[lux 작업창]' 으로 시작해도 여기서 '[럭스]' 로 바뀜).
-- 되돌리기: 20261223_lux_24_sess_alert.sql 의 lux.tg_put 정의를 다시 실행.
create or replace function lux.tg_put(p_kind text, p_text text)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare c int; t text;
begin
  t := regexp_replace(coalesce(p_text, ''), '^\s*(\[lux 작업창\]\s*|\[럭스\]\s*)', '');
  t := '[럭스] ' || t;
  select count(*) into c from lux.tg_outbox o where o.created_at > now() - interval '1 hour';
  if c >= 20 then
    if not exists (select 1 from lux.tg_outbox o where o.kind = 'cap' and o.created_at > now() - interval '1 hour') then
      insert into lux.tg_outbox (kind, text)
      values ('cap', '[럭스] 알림이 1시간에 20건을 넘어 잠시 보내지 않습니다. 화면(관리자 → 작업 현황)에서 보세요.');
    end if;
    return false;
  end if;
  insert into lux.tg_outbox (kind, text) values (p_kind, left(t, 1000));
  return true;
end $$;
revoke all on function lux.tg_put(text, text) from public, anon, authenticated;
