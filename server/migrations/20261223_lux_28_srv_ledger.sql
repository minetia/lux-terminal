-- lux_28 — 서버가 진짜 장부: 화면의 모든 쓰기를 명령으로, 화면은 서버 장부를 읽는다
--   설계 E:\md\lux\20261223_서버진짜장부_분석.md (현황판 590). lux_16·lux_15 뒤. 러너 v24 배포 뒤에 적용한다.
--
--   1) lux.cmd: kind 에 'act' 추가, adm 칸(관리자 명령인지 — 넣을 때 member_link 에서 정함)
--   2) lux_cmd_put 다시 정의: 'act' {fn, a[]} — fn 은 허용 목록만(일반: send·xfer·convert·bot*, 관리자: 설정·지급 등)
--   3) lux_s_get(p_sig) — 로그인 회원의 서버 장부(id=1, 꺼져 있으면 not_on). 일반 회원은 자기 몫만 거름, 관리자는 전체.
--        PIN 확인값(pin)은 누구에게도 보내지 않는다(키만 true). sig 가 같으면 {same:true} 만.
--   4) lux_pulse 에 sp(서버가 현물·지갑까지 맡음 = 스위치 켜짐) 추가
--
-- 되돌리기: lux_16 의 lux_cmd_put·lux_15 의 lux_pulse 를 다시 실행, drop function public.lux_s_get(text);
--   (cmd 의 adm 칸·act 줄은 기록이라 지우지 않는다. 제약은 lux_16 목록으로 되돌리기 전에 act 줄을 확인)

-- ───────────── 1) cmd 칸·제약
alter table lux.cmd add column if not exists adm boolean not null default false;
do $d$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'lux.cmd'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%kind%' loop
    execute format('alter table lux.cmd drop constraint %I', c);
  end loop;
end $d$;
alter table lux.cmd add constraint cmd_kind_check check (kind in ('open','close','semi','fauto','act'));

-- ───────────── 2) lux_cmd_put
create or replace function public.lux_cmd_put(p_req uuid, p_kind text, p_arg jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare mid integer; adm_ boolean := false; acts text[] := array['send','xfer','convert','botCreate','botOn','botOff','botHide','botClose']; acts_adm text[] := array['corpSend','decide','addMember','setOff','fund','setCfg','botSwitch','botForceOff','futSwitch']; old record; on_ boolean; mat timestamptz; nwait int; n10 int; a jsonb; nid bigint; nat timestamptz;
  -- 숫자 칸인가 / 글자·숫자 칸인가 / ±1 인가
  bad text;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'err', 'auth'); end if;
  mid := lux.me_id();
  if mid is null then return jsonb_build_object('ok', false, 'err', 'member'); end if;
  if lux.need_aal2() then return jsonb_build_object('ok', false, 'err', 'aal2'); end if;
  if p_req is null then return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'req'); end if;

  -- 같은 req → 그 줄 그대로(다른 사용자의 req 면 거절)
  select c.id, c.user_id, c.kind, c.st, c.res, c.at into old from lux.cmd c where c.req = p_req;
  if found then
    if old.user_id is distinct from auth.uid() then return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'req'); end if;
    return jsonb_build_object('ok', true, 'dup', true, 'id', old.id, 'req', p_req, 'kind', old.kind,
                              'st', old.st, 'res', old.res, 'at', old.at);
  end if;

  -- 모양 검사(값은 고치지 않는다)
  if p_kind is null or p_kind not in ('open','close','semi','fauto','act') then
    return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'kind');
  end if;
  a := coalesce(p_arg, '{}'::jsonb);
  if jsonb_typeof(a) <> 'object' or octet_length(a::text) > 2000 then
    return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'arg');
  end if;
  if p_kind in ('open','semi') then
    if (a->>'side') is null or (a->>'side') not in ('1','-1') or jsonb_typeof(a->'side') <> 'number' then bad := 'side';
    elsif jsonb_typeof(a->'margin') is distinct from 'number' then bad := 'margin';
    elsif jsonb_typeof(a->'lev') is distinct from 'number' then bad := 'lev';
    elsif coalesce(jsonb_typeof(a->'tpPct'), 'x') not in ('number','string','null') then bad := 'tpPct';
    elsif coalesce(jsonb_typeof(a->'slPct'), 'x') not in ('number','string','null') then bad := 'slPct';
    end if;
    if bad is null and p_kind = 'open' and a ? 'feeBp' and jsonb_typeof(a->'feeBp') not in ('number','null') then
      bad := 'feeBp';
    end if;
    if bad is null and p_kind = 'semi'
       and (jsonb_typeof(a->'key') is distinct from 'string' or (a->>'key') !~ '^[^|]{1,40}\|[^|]{1,10}\|[0-9]{1,13}$') then
      bad := 'key';
    end if;
  elsif p_kind = 'fauto' then
    if jsonb_typeof(a->'preset') is distinct from 'string' or btrim(a->>'preset') = '' then bad := 'preset';
    elsif jsonb_typeof(a->'on') is distinct from 'boolean' then bad := 'on';
    elsif coalesce(jsonb_typeof(a->'mg'), 'x')  not in ('number','string') then bad := 'mg';
    elsif coalesce(jsonb_typeof(a->'lev'), 'x') not in ('number','string') then bad := 'lev';
    elsif coalesce(jsonb_typeof(a->'tp'), 'x')  not in ('number','string') then bad := 'tp';
    elsif coalesce(jsonb_typeof(a->'sl'), 'x')  not in ('number','string') then bad := 'sl';
    end if;
  elsif p_kind = 'act' then
    -- 화면 쓰기 한 건 = 엔진 함수 하나. 회원 번호는 인자로 받지 않는다(러너가 cmd.member_id 를 쓴다)
    select coalesce(l.adm, false) into adm_ from lux.member_link l where l.user_id = auth.uid() and not l.off;
    if jsonb_typeof(a->'fn') is distinct from 'string' then bad := 'fn';
    elsif not ((a->>'fn') = any(acts) or (coalesce(adm_, false) and (a->>'fn') = any(acts_adm))) then bad := 'fn';
    elsif jsonb_typeof(a->'a') is distinct from 'array' or jsonb_array_length(a->'a') > 4 then bad := 'a';
    end if;
  end if;   -- close: 인자 없음({} 그대로)
  if bad is not null then return jsonb_build_object('ok', false, 'err', 'bad', 'field', bad); end if;

  -- 스위치 켜짐 + 유예 5분(러너 GRACE_MS 300000) 지남
  select coalesce(m."on", false), m.at into on_, mat from lux.srv_mode m where m.id = 1;
  if not coalesce(on_, false) then return jsonb_build_object('ok', false, 'err', 'not_on'); end if;
  if now() < mat + interval '300 seconds' then
    return jsonb_build_object('ok', false, 'err', 'grace',
                              'left', ceil(extract(epoch from (mat + interval '300 seconds' - now())) * 1000)::bigint);
  end if;

  -- 같은 회원 동시 요청은 차례로(한도 세기가 겹치지 않게). 트랜잭션 끝에 풀린다
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('lux_cmd_put'), mid);
  select c.id, c.user_id, c.kind, c.st, c.res, c.at into old from lux.cmd c where c.req = p_req;
  if found then
    if old.user_id is distinct from auth.uid() then return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'req'); end if;
    return jsonb_build_object('ok', true, 'dup', true, 'id', old.id, 'req', p_req, 'kind', old.kind,
                              'st', old.st, 'res', old.res, 'at', old.at);
  end if;
  select count(*) filter (where c.st = 'wait'), count(*) filter (where c.at > now() - interval '10 minutes')
    into nwait, n10
    from lux.cmd c where c.member_id = mid and (c.st = 'wait' or c.at > now() - interval '10 minutes');
  if nwait >= 3 then return jsonb_build_object('ok', false, 'err', 'limit', 'why', 'wait3'); end if;
  if n10 >= 20 then return jsonb_build_object('ok', false, 'err', 'limit', 'why', 'min10'); end if;

  insert into lux.cmd (req, member_id, user_id, kind, arg, adm)
  values (p_req, mid, auth.uid(), p_kind, a, coalesce(adm_, false))
  on conflict (req) do nothing
  returning id, at into nid, nat;
  if nid is null then   -- 다른 사용자가 같은 req 를 먼저 넣은 아주 드문 경우
    select c.id, c.user_id, c.kind, c.st, c.res, c.at into old from lux.cmd c where c.req = p_req;
    if old.user_id is distinct from auth.uid() then return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'req'); end if;
    return jsonb_build_object('ok', true, 'dup', true, 'id', old.id, 'req', p_req, 'kind', old.kind,
                              'st', old.st, 'res', old.res, 'at', old.at);
  end if;
  return jsonb_build_object('ok', true, 'dup', false, 'id', nid, 'req', p_req, 'kind', p_kind, 'st', 'wait', 'at', nat);
end $$;

revoke all on function public.lux_cmd_put(uuid, text, jsonb) from public, anon;
grant execute on function public.lux_cmd_put(uuid, text, jsonb) to authenticated, service_role;

-- ───────────── 3) lux_s_get
create or replace function public.lux_s_get(p_sig text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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

  -- PIN 확인값은 보내지 않는다: {회원번호: true}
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
  -- 매 판 바뀌는 칸(saved·botRunAt)은 sig 에서 뺀다 → 거래·설정이 바뀔 때만 다시 받는다
  sig := md5(((o - 'saved') #- '{ex,botRunAt}')::text);
  if p_sig is not null and p_sig = sig then
    return jsonb_build_object('ok', true, 'same', true, 'sig', sig, 'ver', v, 'at', ua);
  end if;
  return jsonb_build_object('ok', true, 'same', false, 'sig', sig, 'ver', v, 'at', ua,
                            'member', mid, 'adm', coalesce(adm_, false), 's', o);
end $$;
revoke all on function public.lux_s_get(text) from public, anon;
grant execute on function public.lux_s_get(text) to authenticated, service_role;

-- ───────────── 4) lux_pulse: sp 추가
create or replace function public.lux_pulse()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true,
    'c', coalesce((select p.cv from lux.pulse p where p.id = 1), 0),
    's', coalesce((select p.sv from lux.pulse p where p.id = 1), 0),
    'on', coalesce((select m."on" from lux.srv_mode m where m.id = 1), false),
    'sp', coalesce((select m."on" from lux.srv_mode m where m.id = 1), false),
    'at', (select m.at from lux.srv_mode m where m.id = 1),
    'q',  coalesce((select (to_jsonb(m)->>'seq')::bigint from lux.srv_mode m where m.id = 1), 0),
    'mq', coalesce((select (to_jsonb(m)->>'merged_seq')::bigint from lux.srv_mode m where m.id = 1), 0),
    'now', now())
$$;
revoke all on function public.lux_pulse() from public;
grant execute on function public.lux_pulse() to anon, authenticated, service_role;
