-- lux_14 — 구글 로그인(Supabase Auth) 회원 연결 + 관리자 함수 + lux_13 PIN·토큰 길 닫기
--   계획서 E:\md\lux\20261223_서버장부_고침.md §1·§11(lux_14)·§12. lux_13 바로 뒤, 같은 묶음에서만 반영한다.
--   먼저 할 것: 부록 B(Auth 설정). 이 파일만으로는 구글 로그인이 열리지 않는다.
--
--   1) lux.member_link         — auth.users ↔ 장부 회원 번호. RLS 켜짐·정책 0·anon/authenticated 표 권한 없음. 관리자는 하나(유일 색인)
--   2) lux.me_id()             — auth.uid() → member_id (연결 없음·off 면 null)
--      lux.need_aal2()         — verified TOTP 가 있는데 지금 토큰이 aal2 가 아니면 true
--      lux.adm_err()           — null | 'auth' | 'adm' | 'aal2'
--      lux.mode_json()         — srv_mode 한 줄을 {on,at,by,q,mq,push_at,ok_at} 로. lux_17 칸(seq…)이 없어도 0 으로 읽는다
--   3) public.lux_me()         — {ok, member|null, adm, aal, need_aal2}
--   4) public.lux_adm_link     — 관리자만: 메일로 찾은 사용자를 회원 번호에 잇는다(adm 칸은 못 바꿈)
--   5) public.lux_adm_mode     — 이 판: 켜기는 'not_ready'(lux_17 이 다시 만듦), 끄기만 된다
--   6) public.lux_adm_push     — lux_ledger_push 규칙 그대로(비밀값 대신 구글 관리자). push_at 기록은 lux_17 판에서
--   7) public.lux_adm_get      — lux_ledger_get 규칙 그대로 + mode·섀도 판
--   8) public.lux_adm_shadow   — id 2 가 없을 때만 만든다(러너 HTTP shadow_init 대신)
--   9) public.lux_adm_fauto    — lux.fauto upsert(러너 HTTP fauto_sync 대신), updated_at=now()
--  10) lux_13 닫기: lux_login_srv·lux_view(text,text)·lux.srv_session drop,
--      lux_srv_mode_set·lux_ledger_push·lux_ledger_get 은 anon·authenticated 실행 권한 회수(파일 삭제는 lux_18)
--
--   권한: 모든 lux_adm_*·lux_me 는 authenticated(+service_role)만. anon 은 실행 못 함.
--         Supabase 는 public 함수에 anon 기본 권한을 주므로 public 과 anon 둘 다에서 revoke 한다.
--   지키는 것: 회원 장부(ledger)·pin 을 지우거나 덮지 않는다(lux_adm_push 의 덮기는 lux_13 과 같이 force+ver, 덮기 전 ledger_snap 한 벌).
--             토큰·메일 원문은 돌려주지 않는다(hint 만).
--
-- 되돌리기(lux_15~17 을 먼저 되돌린 뒤, 이 순서로):
--   drop function if exists public.lux_adm_fauto(jsonb);
--   drop function if exists public.lux_adm_shadow(jsonb);
--   drop function if exists public.lux_adm_get(boolean);
--   drop function if exists public.lux_adm_push(jsonb, boolean, bigint);
--   drop function if exists public.lux_adm_mode(boolean);
--   drop function if exists public.lux_adm_link(text, integer);
--   drop function if exists public.lux_me();
--   drop function if exists lux.mode_json();
--   drop function if exists lux.adm_err();
--   drop function if exists lux.need_aal2();
--   drop function if exists lux.me_id();
--   alter table if exists lux.member_link rename to member_link_old_20261223;   -- 연결 기록은 보관. drop 은 주군 확인 뒤
--   그리고 20261223_lux_13_real_view.sql 전체를 다시 실행(srv_session·lux_login_srv·lux_view 다시 만들고 anon 권한 되돌림).

-- ───────────── 1) member_link
create table if not exists lux.member_link (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  member_id integer not null unique check (member_id > 0),
  adm       boolean not null default false,
  off       boolean not null default false,
  hint      text,                                     -- 표시용 가린 메일(앞 2글자+도메인)
  at        timestamptz not null default now(),
  by        text
);
create unique index if not exists member_link_one_adm on lux.member_link ((true)) where adm;   -- 관리자는 하나
alter table lux.member_link enable row level security;
revoke all on lux.member_link from public, anon, authenticated;
grant select, insert, update, delete on lux.member_link to service_role;

-- ───────────── 2) 공통 판정 (lux 스키마 — 바깥에서 직접 못 부름)
create or replace function lux.me_id()
returns integer
language sql stable security definer set search_path = '' as $$
  select l.member_id from lux.member_link l
   where l.user_id = auth.uid() and not l.off
$$;

create or replace function lux.need_aal2()
returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and exists (select 1 from auth.mfa_factors f
                  where f.user_id = auth.uid()
                    and f.factor_type::text = 'totp' and f.status::text = 'verified')
     and coalesce(auth.jwt()->>'aal', '') <> 'aal2'
$$;

create or replace function lux.adm_err()
returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'auth'; end if;
  if not exists (select 1 from lux.member_link l
                  where l.user_id = auth.uid() and l.adm and not l.off) then
    return 'adm';
  end if;
  if lux.need_aal2() then return 'aal2'; end if;
  return null;
end $$;

-- srv_mode 칸은 to_jsonb 로 읽는다 → lux_17 의 seq·merged_seq·push_at 이 아직 없어도 0/null 로 돈다
create or replace function lux.mode_json()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object(
              'on', m."on", 'at', m.at, 'by', m.by,
              'q',  coalesce((to_jsonb(m)->>'seq')::bigint, 0),
              'mq', coalesce((to_jsonb(m)->>'merged_seq')::bigint, 0),
              'push_at', to_jsonb(m)->'push_at',
              'ok_at', case when m."on" then null else m.at + interval '90 seconds' end)
       from lux.srv_mode m where m.id = 1),
    jsonb_build_object('on', false, 'at', null, 'q', 0, 'mq', 0))
$$;

revoke all on function lux.me_id() from public, anon, authenticated;
revoke all on function lux.need_aal2() from public, anon, authenticated;
revoke all on function lux.adm_err() from public, anon, authenticated;
revoke all on function lux.mode_json() from public, anon, authenticated;
grant execute on function lux.me_id() to service_role;
grant execute on function lux.need_aal2() to service_role;
grant execute on function lux.adm_err() to service_role;
grant execute on function lux.mode_json() to service_role;

-- ───────────── 3) lux_me
create or replace function public.lux_me()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
  -- 이름·코드는 진짜 장부(id 1)가 있으면 거기서, 없으면 섀도(id 2)에서
  select l.s into s from lux.ledger l where l.id in (1, 2) order by l.id limit 1;
  select e into m from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) e
   where e->>'id' = lk.member_id::text limit 1;
  return jsonb_build_object('ok', true, 'aal', aal, 'need_aal2', need, 'adm', lk.adm,
    'member', jsonb_build_object('id', lk.member_id, 'code', m->>'code', 'name', m->>'name',
                                 'off', coalesce((m->>'off') = 'true', false)));
end $$;

-- ───────────── 4) lux_adm_link — 관리자만. adm 칸은 손대지 않는다(관리자 지정은 SQL 로만, 부록 C)
create or replace function public.lux_adm_link(p_email text, p_member integer)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; uid uuid; em text; n int; cur record; s jsonb; hint_ text; who text;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_email is null or length(trim(p_email)) < 3 or length(p_email) > 320 or position('@' in p_email) < 2
     or p_member is null or p_member <= 0 then
    return jsonb_build_object('ok', false, 'err', 'bad');
  end if;
  select count(*) into n from auth.users u where lower(u.email) = lower(trim(p_email));
  if n = 0 then return jsonb_build_object('ok', false, 'err', 'no_user'); end if;
  if n > 1 then return jsonb_build_object('ok', false, 'err', 'many'); end if;
  select u.id, u.email into uid, em from auth.users u where lower(u.email) = lower(trim(p_email));

  -- 장부에 있는 회원 번호만 (진짜 id 1 이 있으면 거기, 없으면 섀도 id 2)
  select l.s into s from lux.ledger l where l.id in (1, 2) order by l.id limit 1;
  if not exists (select 1 from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) x
                  where x->>'id' = p_member::text) then
    return jsonb_build_object('ok', false, 'err', 'no_member');
  end if;

  hint_ := left(split_part(em, '@', 1), 2) || '…@' || split_part(em, '@', 2);
  who := left('adm L' || lpad(coalesce(lux.me_id()::text, '?'), 3, '0'), 40);

  select l.member_id, l.adm into cur from lux.member_link l where l.user_id = uid;
  if found then
    if cur.adm then return jsonb_build_object('ok', false, 'err', 'adm_row'); end if;       -- 관리자 줄은 못 바꿈
    if cur.member_id = p_member then
      return jsonb_build_object('ok', true, 'same', true, 'member', p_member, 'hint', hint_);
    end if;
    return jsonb_build_object('ok', false, 'err', 'linked', 'member', cur.member_id);      -- 다른 회원에 이미 연결(덮지 않음)
  end if;
  if exists (select 1 from lux.member_link l where l.member_id = p_member) then
    return jsonb_build_object('ok', false, 'err', 'taken');
  end if;
  begin
    insert into lux.member_link (user_id, member_id, adm, hint, by) values (uid, p_member, false, hint_, who);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'err', 'taken');
  end;
  return jsonb_build_object('ok', true, 'member', p_member, 'hint', hint_);
end $$;

-- ───────────── 5) lux_adm_mode — lux_14 판: 끄기만. 켜기는 lux_17 이 규칙(§6)과 함께 다시 만든다
create or replace function public.lux_adm_mode(p_on boolean)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; on_ boolean; who text;
begin
  if p_on is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_on then return jsonb_build_object('ok', false, 'err', 'not_ready') || jsonb_build_object('mode', lux.mode_json()); end if;
  select m."on" into on_ from lux.srv_mode m where m.id = 1 for update;
  if not coalesce(on_, false) then
    return jsonb_build_object('ok', true, 'same', true) || lux.mode_json();
  end if;
  who := left('adm L' || lpad(coalesce(lux.me_id()::text, '?'), 3, '0'), 40);
  update lux.srv_mode set "on" = false, at = now(), by = who where id = 1;
  insert into lux.srv_mode_log ("on", by) values (false, who);
  return jsonb_build_object('ok', true) || lux.mode_json();
end $$;

-- ───────────── 6) lux_adm_push — lux_ledger_push 규칙(스위치 꺼짐일 때만, 있으면 force+ver, 덮기 전 ledger_snap)
create or replace function public.lux_adm_push(p_s jsonb, p_force boolean default false, p_ver bigint default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; on_ boolean; cur record; nv bigint; who text;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_s is null or jsonb_typeof(p_s) <> 'object' or (p_s->>'v') is distinct from '1'
     or jsonb_typeof(p_s->'members') is distinct from 'array' or jsonb_typeof(p_s->'ex') is distinct from 'object'
     or jsonb_typeof(p_s->'pin') is distinct from 'object' or jsonb_typeof(p_s->'ex'->'led') is distinct from 'array'
     or jsonb_typeof(p_s->'ex'->'pos') is distinct from 'array' then
    return jsonb_build_object('ok', false, 'err', 'shape');
  end if;
  if octet_length(p_s::text) > 4000000 then return jsonb_build_object('ok', false, 'err', 'big'); end if;
  select m."on" into on_ from lux.srv_mode m where m.id = 1 for update;      -- 스위치 바꾸기와 겹치지 않게
  if coalesce(on_, false) then return jsonb_build_object('ok', false, 'err', 'on'); end if;

  select l.ver, l.updated_at, l.s into cur from lux.ledger l where l.id = 1 for update;
  if not found then
    insert into lux.ledger (id, s, ver, updated_at) values (1, p_s, 1, now());
    nv := 1;
  else
    if not coalesce(p_force, false) or p_ver is distinct from cur.ver then
      return jsonb_build_object('ok', false, 'err', 'exists', 'ver', cur.ver, 'at', cur.updated_at);
    end if;
    insert into lux.ledger_snap (ledger_id, ver, s) values (1, cur.ver, cur.s);   -- 덮기 전 한 벌
    update lux.ledger set s = p_s, ver = ver + 1, updated_at = now() where id = 1 returning ver into nv;
  end if;
  who := left('adm L' || lpad(coalesce(lux.me_id()::text, '?'), 3, '0'), 20);
  insert into lux.srv_mode_log ("on", by) values (false, left('id1 올림 판 ' || nv || ' · ' || who, 40));
  return jsonb_build_object('ok', true, 'ver', nv, 'bytes', octet_length(p_s::text));
end $$;

-- ───────────── 7) lux_adm_get
create or replace function public.lux_adm_get(p_full boolean default false)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e text; r record; sh record;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  select l.ver, l.updated_at into sh from lux.ledger l where l.id = 2;
  select l.ver, l.updated_at, l.s into r from lux.ledger l where l.id = 1;
  if not found then
    return jsonb_build_object('ok', true, 'none', true, 'mode', lux.mode_json(),
      'shadow', case when sh.ver is null then null else jsonb_build_object('ver', sh.ver, 'at', sh.updated_at) end);
  end if;
  return jsonb_build_object('ok', true, 'ver', r.ver, 'at', r.updated_at, 'bytes', octet_length(r.s::text),
                            'saved', r.s->'saved', 'npos', jsonb_array_length(coalesce(r.s->'ex'->'pos', '[]'::jsonb)),
                            'mode', lux.mode_json(),
                            'shadow', case when sh.ver is null then null else jsonb_build_object('ver', sh.ver, 'at', sh.updated_at) end)
         || case when coalesce(p_full, false) then jsonb_build_object('s', r.s) else '{}'::jsonb end;
end $$;

-- ───────────── 8) lux_adm_shadow — id 2 가 없을 때만(있으면 덮지 않음). 만들면 no_shadow 쉼을 푼다
create or replace function public.lux_adm_shadow(p_s jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; made boolean := false;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_s is null or jsonb_typeof(p_s) <> 'object' or (p_s->>'v') is distinct from '1'
     or jsonb_typeof(p_s->'members') is distinct from 'array' or jsonb_typeof(p_s->'ex') is distinct from 'object' then
    return jsonb_build_object('ok', false, 'err', 'shape');
  end if;
  if octet_length(p_s::text) > 4000000 then return jsonb_build_object('ok', false, 'err', 'big'); end if;
  insert into lux.ledger (id, s, ver, updated_at) values (2, p_s, 1, now())
  on conflict (id) do nothing returning true into made;
  if not coalesce(made, false) then return jsonb_build_object('ok', true, 'already', true, 'created', 0); end if;
  update lux.run_lock set lock_until = now() - interval '1 second' where name = 'no_shadow';
  return jsonb_build_object('ok', true, 'already', false, 'created', 1);
end $$;

-- ───────────── 9) lux_adm_fauto — 러너 fautoRow 규칙: member_id(또는 who) 숫자, preset(또는 p) 빈 글자 아님. 나머지 줄은 건너뜀
create or replace function public.lux_adm_fauto(p_rows jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; x jsonb; id_ text; pre text; n int := 0; bad int := 0;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    return jsonb_build_object('ok', false, 'err', 'bad');
  end if;
  for x in select v from jsonb_array_elements(p_rows) v loop
    if jsonb_typeof(x) is distinct from 'object' then bad := bad + 1; continue; end if;
    id_ := coalesce(x->>'member_id', x->>'who');
    pre := case when jsonb_typeof(coalesce(x->'preset', x->'p')) = 'string' then coalesce(x->>'preset', x->>'p') end;
    if id_ is null or id_ !~ '^[0-9]+$' or pre is null or btrim(pre) = '' then bad := bad + 1; continue; end if;
    insert into lux.fauto (member_id, preset, mg, lev, tp, sl, "on", updated_at)
    values (id_, pre, coalesce(x->>'mg', ''), coalesce(x->>'lev', ''), coalesce(x->>'tp', ''), coalesce(x->>'sl', ''),
            coalesce((x->>'on') = 'true', false), now())
    on conflict (member_id) do update
      set preset = excluded.preset, mg = excluded.mg, lev = excluded.lev, tp = excluded.tp, sl = excluded.sl,
          "on" = excluded."on", updated_at = now();
    n := n + 1;
  end loop;
  if n = 0 then return jsonb_build_object('ok', false, 'err', 'no_fauto', 'skip', bad); end if;
  return jsonb_build_object('ok', true, 'fauto', n, 'skip', bad);
end $$;

-- ───────────── 권한: authenticated(+service_role)만
revoke all on function public.lux_me() from public, anon;
revoke all on function public.lux_adm_link(text, integer) from public, anon;
revoke all on function public.lux_adm_mode(boolean) from public, anon;
revoke all on function public.lux_adm_push(jsonb, boolean, bigint) from public, anon;
revoke all on function public.lux_adm_get(boolean) from public, anon;
revoke all on function public.lux_adm_shadow(jsonb) from public, anon;
revoke all on function public.lux_adm_fauto(jsonb) from public, anon;
grant execute on function public.lux_me() to authenticated, service_role;
grant execute on function public.lux_adm_link(text, integer) to authenticated, service_role;
grant execute on function public.lux_adm_mode(boolean) to authenticated, service_role;
grant execute on function public.lux_adm_push(jsonb, boolean, bigint) to authenticated, service_role;
grant execute on function public.lux_adm_get(boolean) to authenticated, service_role;
grant execute on function public.lux_adm_shadow(jsonb) to authenticated, service_role;
grant execute on function public.lux_adm_fauto(jsonb) to authenticated, service_role;

-- ───────────── 10) lux_13 닫기 (PIN 해시·토큰 길)
drop function if exists public.lux_login_srv(integer, text);
drop function if exists public.lux_view(text, text);
drop table if exists lux.srv_session;      -- 서버 로그인 토큰 해시만 있던 표(회원 장부 아님)
-- 비밀값(gate) 함수는 lux_18 에서 지운다. 그때까지 공개 키·로그인 사용자는 부를 수 없게만 한다.
do $$
begin
  if to_regprocedure('public.lux_srv_mode_set(boolean,text,text)') is not null then
    revoke all on function public.lux_srv_mode_set(boolean, text, text) from public, anon, authenticated;
  end if;
  if to_regprocedure('public.lux_ledger_push(text,jsonb,text,boolean,bigint)') is not null then
    revoke all on function public.lux_ledger_push(text, jsonb, text, boolean, bigint) from public, anon, authenticated;
  end if;
  if to_regprocedure('public.lux_ledger_get(text,boolean)') is not null then
    revoke all on function public.lux_ledger_get(text, boolean) from public, anon, authenticated;
  end if;
end $$;
