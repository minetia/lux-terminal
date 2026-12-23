-- lux_24 — 작업 창 알림(텔레그램, btc-pon tg_outbox 방식). lux_23 뒤에. 묶음 시간에만.
--   설계: E:\md\lux\20261223_작업창_알림_전.md   (주군 허락 12-23 06:41Z: lux 에서 api.telegram.org 사용)
--   1) lux.tg_outbox  — 보낼 글 줄(btc-pon 과 같은 모양 + 보낸 결과 칸). 7일 지나면 지움
--   2) lux.sess_alert — 창마다 "마지막으로 알린 상태"(+ '_pc'). 같은 상태로는 다시 알리지 않음
--   3) lux.sess_watch() — 1분마다. 상태가 바뀌고 2분 넘게 그대로일 때만 한 줄:
--        멈춤 의심(일하는 중인데 30분 움직임 없음) · 확인 필요 · 끝남(일하던 창이 쉬게 됨) · PC 꺼짐 의심(5분) · PC 돌아옴
--      처음 보는 창은 기록만(알림 없음). PC 가 꺼진 동안은 창 상태 알림을 하지 않음(옛 상태라서). 1시간 20건 넘으면 멈춤 한 줄
--   4) lux.tg_send() — 1분마다 못 보낸 줄을 pg_net 으로 보냄. 토큰·방 번호는 Vault(lux_tg_token, lux_tg_chat)에서만 읽음
--      둘 중 하나라도 없으면 아무것도 보내지 않음(줄은 쌓였다가 하루 지나면 안 보냄). 5번 실패하면 그 줄은 포기
--   5) public.lux_sess_list() 다시 만듦 — 'tg' 칸 추가(켜짐 여부·마지막 보낸 시각·기다림·실패 수. 토큰·방 번호는 내보내지 않음)
--   6) cron 'lux-sess-alert' 매분. cron 기록·pg_net 응답은 기존 lux.cleanup 이 지움
--
-- 켜기(주군, SQL 편집기에서 — 값은 채팅·md 에 적지 않음):
--   select vault.create_secret('<봇 토큰>', 'lux_tg_token');
--   select vault.create_secret('<방 번호>', 'lux_tg_chat');
-- 잠시 끄기: select cron.unschedule('lux-sess-alert');      다시: 아래 cron.schedule 줄
--
-- 되돌리기:
--   select cron.unschedule('lux-sess-alert');
--   drop function if exists lux.sess_alert_tick(); drop function if exists lux.tg_send();
--   drop function if exists lux.sess_watch(); drop function if exists lux.tg_put(text, text);
--   drop table if exists lux.sess_alert; drop table if exists lux.tg_outbox;     -- 알림 줄뿐(회원 자료 아님)
--   lux_23 의 public.lux_sess_list() 를 다시 실행(tg 칸 없는 원래 모양)
--   (토큰까지 없애려면) delete from vault.secrets where name in ('lux_tg_token', 'lux_tg_chat');

create table if not exists lux.tg_outbox (
  id         bigserial primary key,
  kind       text not null,
  text       text not null check (length(text) <= 1000),
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  tries      smallint not null default 0,
  req_id     bigint,
  req_at     timestamptz,
  err        text
);
create index if not exists tg_outbox_wait on lux.tg_outbox (id) where sent_at is null;
alter table lux.tg_outbox enable row level security;
revoke all on lux.tg_outbox from public, anon, authenticated;
grant select, insert, update, delete on lux.tg_outbox to service_role;
revoke all on sequence lux.tg_outbox_id_seq from public, anon, authenticated;

create table if not exists lux.sess_alert (
  k       text primary key,            -- lux.agent_sess.k 또는 '_pc'
  kind    text not null,               -- 마지막으로 정한 상태: work/stuck/ask/idle/gone, PC 는 on/off/none
  pend    text,                        -- 바뀌려는 상태(2분 지켜봄)
  pend_at timestamptz,
  at      timestamptz not null default now()
);
alter table lux.sess_alert enable row level security;
revoke all on lux.sess_alert from public, anon, authenticated;
grant select, insert, update, delete on lux.sess_alert to service_role;

-- 한 줄 넣기. 1시간 20줄 넘으면 "잠시 멈춤" 한 줄만 넣고 false
create or replace function lux.tg_put(p_kind text, p_text text)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare c int;
begin
  select count(*) into c from lux.tg_outbox o where o.created_at > now() - interval '1 hour';
  if c >= 20 then
    if not exists (select 1 from lux.tg_outbox o where o.kind = 'cap' and o.created_at > now() - interval '1 hour') then
      insert into lux.tg_outbox (kind, text)
      values ('cap', '[lux 작업창] 알림이 1시간에 20건을 넘어 잠시 보내지 않습니다. 화면(관리자 → 작업 현황)에서 보세요.');
    end if;
    return false;
  end if;
  insert into lux.tg_outbox (kind, text) values (p_kind, left(p_text, 1000));
  return true;
end $$;

create or replace function lux.sess_watch()
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_beat timestamptz; v_pc text; p record; s record; v_kind text; v_ms bigint; v_n int := 0;
  v_hm text := to_char(now() at time zone 'Asia/Manila', 'HH24:MI');
  v_tag text; v_min int;
begin
  if not pg_try_advisory_xact_lock(hashtext('lux.sess_watch')) then return jsonb_build_object('ok', false, 'err', 'busy'); end if;
  v_ms := (extract(epoch from now()) * 1000)::bigint;

  -- PC 살아 있음(lux_sess_put 이 1분마다 at 을 새로 씀)
  select b.at into v_beat from lux.pc_beat b where b.id = 1;
  v_pc := case when v_beat is null then 'none' when v_beat < now() - interval '5 minutes' then 'off' else 'on' end;
  select * into p from lux.sess_alert a where a.k = '_pc';
  if not found then
    insert into lux.sess_alert (k, kind) values ('_pc', v_pc);
  elsif p.kind <> v_pc then
    if p.kind = 'on' and v_pc = 'off' then
      if lux.tg_put('pc_off', format('[lux 작업창] 🔴 PC 꺼짐 의심 — 마지막 신호 %s (%s분 전). PC가 돌아올 때까지 창 알림은 쉽니다.',
                     to_char(v_beat at time zone 'Asia/Manila', 'HH24:MI'), floor(extract(epoch from now() - v_beat) / 60)::int)) then v_n := v_n + 1; end if;
    elsif p.kind = 'off' and v_pc = 'on' then
      if lux.tg_put('pc_on', format('[lux 작업창] 🟢 PC 신호 돌아옴 (%s)', v_hm)) then v_n := v_n + 1; end if;
    end if;
    update lux.sess_alert set kind = v_pc, pend = null, pend_at = null, at = now() where k = '_pc';
  end if;
  if v_pc <> 'on' then return jsonb_build_object('ok', true, 'pc', v_pc, 'put', v_n); end if;

  -- 창마다(화면 ssKind 와 같은 판정)
  for s in select a.k, a.project, a.name, a.st, a.st_at, a.act_at from lux.agent_sess a loop
    v_kind := case when s.st = 'work' and s.act_at is not null and s.act_at < v_ms - 1800000 then 'stuck' else s.st end;
    select * into p from lux.sess_alert a where a.k = s.k;
    if not found then
      insert into lux.sess_alert (k, kind) values (s.k, v_kind);              -- 처음 보는 창: 기록만
    elsif p.kind = v_kind then
      if p.pend is not null then update lux.sess_alert set pend = null, pend_at = null where k = s.k; end if;
    elsif p.pend is distinct from v_kind then
      update lux.sess_alert set pend = v_kind, pend_at = now() where k = s.k;  -- 바뀜 시작: 2분 지켜봄
    elsif p.pend_at <= now() - interval '2 minutes' then
      v_tag := case s.project when 'lux' then 'LUX' when 'btc' then 'BTC' else upper(s.project) end;
      v_min := floor((v_ms - coalesce(s.act_at, s.st_at, v_ms)) / 60000.0)::int;
      if v_kind = 'stuck' then
        if lux.tg_put('stuck', format('[lux 작업창] 🟠 %s %s — 멈춤 의심: %s분째 움직임 없음 (%s)', v_tag, s.name, v_min, v_hm)) then v_n := v_n + 1; end if;
      elsif v_kind = 'ask' then
        if lux.tg_put('ask', format('[lux 작업창] 🟡 %s %s — 확인 필요: 답을 기다리는 중 (%s)', v_tag, s.name, v_hm)) then v_n := v_n + 1; end if;
      elsif v_kind = 'idle' and p.kind in ('work', 'stuck') then
        if lux.tg_put('idle', format('[lux 작업창] ✅ %s %s — 끝남: 일을 마치고 다음 지시를 기다림 (%s)', v_tag, s.name, v_hm)) then v_n := v_n + 1; end if;
      end if;
      update lux.sess_alert set kind = v_kind, pend = null, pend_at = null, at = now() where k = s.k;
    end if;
  end loop;
  delete from lux.sess_alert x where x.k <> '_pc' and not exists (select 1 from lux.agent_sess a where a.k = x.k);
  return jsonb_build_object('ok', true, 'pc', v_pc, 'put', v_n);
end $$;

create or replace function lux.tg_send()
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_tok text; v_chat text; r record; v_code int; v_rid bigint; v_n int := 0; v_ok int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('lux.tg_send')) then return jsonb_build_object('ok', false, 'err', 'busy'); end if;
  -- 1) 지난번에 보낸 것의 답 확인(응답 내용·오류 글은 옮기지 않고 상태 번호만)
  for r in select o.id, o.req_id, o.req_at from lux.tg_outbox o where o.sent_at is null and o.req_id is not null loop
    v_code := null;
    select h.status_code into v_code from net._http_response h where h.id = r.req_id;
    if found and v_code = 200 then
      update lux.tg_outbox set sent_at = now(), err = null where id = r.id; v_ok := v_ok + 1;
    elsif found then
      update lux.tg_outbox set req_id = null, err = 'http ' || coalesce(v_code::text, 'net') where id = r.id;
    elsif r.req_at < now() - interval '3 minutes' then
      update lux.tg_outbox set req_id = null, err = 'no_answer' where id = r.id;
    end if;
  end loop;
  delete from lux.tg_outbox where created_at < now() - interval '7 days';

  -- 2) 새로 보내기. 토큰·방 번호가 없으면 아무것도 안 함
  select d.decrypted_secret into v_tok from vault.decrypted_secrets d where d.name = 'lux_tg_token';
  select d.decrypted_secret into v_chat from vault.decrypted_secrets d where d.name = 'lux_tg_chat';
  if v_tok is null or v_chat is null or btrim(v_tok) = '' or btrim(v_chat) = '' then
    return jsonb_build_object('ok', false, 'err', 'off', 'done', v_ok);
  end if;
  for r in select o.id, o.text from lux.tg_outbox o
            where o.sent_at is null and o.req_id is null and o.tries < 5 and o.created_at > now() - interval '1 day'
            order by o.id limit 10 loop
    v_rid := net.http_post(url := 'https://api.telegram.org/bot' || btrim(v_tok) || '/sendMessage',
                           body := jsonb_build_object('chat_id', btrim(v_chat), 'text', r.text, 'disable_web_page_preview', true),
                           headers := '{"Content-Type":"application/json"}'::jsonb,
                           timeout_milliseconds := 10000);
    update lux.tg_outbox set req_id = v_rid, req_at = now(), tries = tries + 1 where id = r.id;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'sent', v_n, 'done', v_ok);
end $$;

create or replace function lux.sess_alert_tick()
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare w jsonb; s jsonb;
begin
  w := lux.sess_watch();
  s := lux.tg_send();
  return jsonb_build_object('watch', w, 'send', s);
end $$;

revoke all on function lux.tg_put(text, text) from public, anon, authenticated;
revoke all on function lux.sess_watch() from public, anon, authenticated;
revoke all on function lux.tg_send() from public, anon, authenticated;
revoke all on function lux.sess_alert_tick() from public, anon, authenticated;

-- 화면용 목록에 알림 상태 칸(tg) 추가. 토큰·방 번호·글 내용은 내보내지 않음
create or replace function public.lux_sess_list()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true, 'now', now(),
    'beat', (select b.at from lux.pc_beat b where b.id = 1),
    'bad',  coalesce((select b.bad from lux.pc_beat b where b.id = 1), 0),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('project', s.project, 'name', s.name, 'st', s.st,
                                                          'st_at', s.st_at, 'act_at', s.act_at)
                                       order by s.project, (s.st = 'gone'), s.name)
                        from lux.agent_sess s), '[]'::jsonb),
    'tg', jsonb_build_object(
      'on',   (select count(*) = 2 from vault.secrets v where v.name in ('lux_tg_token', 'lux_tg_chat')),
      'last', (select max(o.sent_at) from lux.tg_outbox o),
      'wait', (select count(*) from lux.tg_outbox o where o.sent_at is null and o.tries < 5 and o.created_at > now() - interval '1 day'),
      'fail', (select count(*) from lux.tg_outbox o where o.sent_at is null and o.req_id is null and o.tries >= 5 and o.created_at > now() - interval '1 day')))
$$;
revoke all on function public.lux_sess_list() from public;
grant execute on function public.lux_sess_list() to anon, authenticated, service_role;

select cron.schedule('lux-sess-alert', '* * * * *', 'select lux.sess_alert_tick()');
