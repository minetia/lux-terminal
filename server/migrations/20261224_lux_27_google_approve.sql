-- lux_27 — 구글 로그인 승인 대기 (계획서 docs/plan-google-approve.md §3·§3-2·§4). lux_14·lux_24b·lux_28~30 뒤. 묶음 시간에만(총괄).
--   지금 사정(12-24): 스위치 lux.srv_mode.on = true → 서버 장부 lux.ledger id 1 이 진짜 장부. 화면은 lux_s_get 으로 id 1 을 읽는다.
--   그래서 (가) 새 번호 승인의 핵심은 id 1 members 에 한 줄 덧붙이기. id 2(얼어 있는 옛 섀도)는 있으면 같이 덧붙인다.
--
--   1) lux.join_req  — 연결 안 된 구글 사용자 한 사람에 한 줄(PK user_id, wait/ok/no). 메일은 가린 꼴(hint)만 저장
--   2) lux.join_log  — 처리 기록(ask/reask/ok_new/ok_link/no). 지우지 않음
--   3) lux.mail_hint(text)  — 'lo…@gmail.com' 꼴
--      lux.member_no(jsonb, int) — 보이는 회원 번호: gno 가 규칙(L01~L99, id = 1000+nn)에 맞으면 gno, 아니면 code
--   4) public.lux_join()               — 본인(auth.uid())만: 대기 줄 만들기/내 상태. 새 줄이면 [럭스] 텔레그램 한 줄(24시간 10건)
--   5) public.lux_adm_join_list(bool)  — 구글 관리자만: 대기 목록(메일 원문은 이 답에만), 연결된 회원(메일·gno·no), next_gno, 처리 기록
--   6) public.lux_adm_join_ok(uuid,int,bool,text) — 구글 관리자만:
--        (가) p_new=true : p_member = 두 자리 번호 nn(1~99). 장부 id = 1000+nn, code = 'L'||(1000+nn) (엔진 'L'+pad3 → L1001),
--             gno = 'L'||lpad(nn,2) (L01). 99 넘으면 no_full. 같은 id·gno 가 장부 1·2 나 member_link 에 있으면 id_used
--        (나) p_new=false: p_member = 기존 장부 id(옛 L001~ 또는 1001~1099). 장부는 바꾸지 않음
--   7) public.lux_adm_join_no(uuid)    — 구글 관리자만: 거절
--   8) public.lux_me() 다시 만듦       — 지금 정의(lux_14 와 같음, 12-24 pg_get_functiondef 로 확인) 그대로 + member 에 'no' 한 칸
--
--   겹침 막기: pg_advisory_xact_lock(hashtext('lux.join')) + join_req … for update + ledger … for update.
--     러너는 id 1 을 매분 'where ver = 읽은 ver' 로 쓴다(db_pg.ts 215~219·269~273줄). 승인은 줄을 잠그고 ver+1·updated_at=now() 로 쓰므로
--     그 분의 러너 쓰기는 0줄(ver 어긋남)로 비껴가고 다음 분에 새 장부로 다시 한다. s 의 members 말고 다른 칸은 건드리지 않는다
--     (z·z_ver 는 lux_19 트리거가 비운다 — 러너가 s 를 다시 읽게 하는 정상 동작. eng 칸은 손대지 않음).
--   권한: 표는 RLS 켜짐·정책 0·anon/authenticated 권한 없음. public 함수는 authenticated(+service_role)만, anon 은 실행 못 함.
--   지키는 것: 장부는 members 에 한 줄 더하기만. 지우기·덮기 없음. 토큰·메일 원문은 저장·텔레그램에 안 씀.
--   승인 전·거절 계정: member_link 가 없으므로 lux_s_get·lux_hist_get·lux_cmd_put·lux_view2·lux_rows 가 모두 'member' 로 거부(이 파일은 그 함수들을 고치지 않음).
--
-- 되돌리기: 20261224_lux_27_rollback.sql (함수 drop + 표 rename + lux_me 원래 정의 복원).
--   ※ 승인으로 생긴 lux.member_link 줄과 장부 members 줄은 되돌리기에서 지우지 않는다(회원 자료).
--   ※ tg_outbox 의 'join' 줄은 7일 뒤 기존 tg_send 정리가 지운다.

begin;

-- ───────────── 1) 표
create table if not exists lux.join_req (
  user_id   uuid primary key references auth.users(id) on delete cascade,   -- 같은 계정은 한 줄뿐
  st        text not null default 'wait' check (st in ('wait', 'ok', 'no')),
  hint      text not null,                       -- 가린 메일만
  asked_at  timestamptz not null default now(),
  seen_at   timestamptz not null default now(),  -- 마지막으로 다시 들어온 때(1분에 한 번만 고침)
  tries     integer not null default 1,
  member_id integer check (member_id > 0),       -- 승인된 장부 id (새 번호면 1000+nn)
  how       text check (how in ('new', 'link')),
  done_at   timestamptz,
  done_by   text
);
create index if not exists join_req_wait on lux.join_req (asked_at) where st = 'wait';
alter table lux.join_req enable row level security;
revoke all on lux.join_req from public, anon, authenticated;
grant select, insert, update, delete on lux.join_req to service_role;

create table if not exists lux.join_log (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  user_id   uuid,                                -- FK 없음: 구글 사용자가 지워져도 기록은 남김
  act       text not null check (act in ('ask', 'reask', 'ok_new', 'ok_link', 'no')),
  member_id integer,
  hint      text,
  by        text
);
alter table lux.join_log enable row level security;
revoke all on lux.join_log from public, anon, authenticated;
grant select, insert on lux.join_log to service_role;
revoke all on sequence lux.join_log_id_seq from public, anon, authenticated;

-- ───────────── 2) 도움 함수 (lux 스키마 — 바깥에서 직접 못 부름)
create or replace function lux.mail_hint(p text)
returns text
language sql immutable set search_path = '' as $$
  select case when p is null or position('@' in p) < 2 then '—'
              else left(split_part(p, '@', 1), 2) || '…@' || split_part(p, '@', 2) end
$$;

-- 보이는 번호: 구글 승인 회원은 gno(L+두 자리, id = 1000+nn 일 때만), 나머지는 장부 code 그대로 (lux_srv.js no() 와 같은 규칙)
create or replace function lux.member_no(m jsonb, p_id integer)
returns text
language sql immutable set search_path = '' as $$
  select case when m->>'gno' ~ '^L(0[1-9]|[1-9][0-9])$'     -- 규칙에 맞을 때만 숫자로 읽음(case 로 차례 고정)
              then case when p_id = 1000 + substr(m->>'gno', 2)::int then m->>'gno' else m->>'code' end
              else m->>'code' end
$$;

-- 엔진 addr(id) = hex('LUXT-'+id) 를 그대로 옮김(lux_engine.js 13~14줄). 32비트 곱은 numeric 으로 아래 32비트만
create or replace function lux.imul32(a bigint, b bigint)
returns bigint
language sql immutable set search_path = '' as $$
  select ((a::numeric * b::numeric) % 4294967296)::bigint
$$;
create or replace function lux.luxt_addr(p_id integer)
returns text
language plpgsql immutable set search_path = '' as $$
declare s text := 'LUXT-' || p_id::text; o text := ''; k int; i int; h bigint;
begin
  for k in 0..4 loop
    h := 2166136261 # lux.imul32(k + 1, 2654435769);              -- 0x811c9dc5 ^ imul(k+1, 0x9e3779b9)
    for i in 1..length(s) loop
      h := lux.imul32(h # ascii(substr(s, i, 1)), 16777619);
    end loop;
    h := h # (h >> 16); h := lux.imul32(h, 2246822507);            -- 0x85ebca6b
    h := h # (h >> 13); h := lux.imul32(h, 3266489909);            -- 0xc2b2ae35
    h := h # (h >> 16);
    o := o || lpad(to_hex(h), 8, '0');
  end loop;
  return '0x' || o;
end $$;

revoke all on function lux.mail_hint(text) from public, anon, authenticated;
revoke all on function lux.member_no(jsonb, integer) from public, anon, authenticated;
revoke all on function lux.imul32(bigint, bigint) from public, anon, authenticated;
revoke all on function lux.luxt_addr(integer) from public, anon, authenticated;
grant execute on function lux.mail_hint(text) to service_role;
grant execute on function lux.member_no(jsonb, integer) to service_role;
grant execute on function lux.luxt_addr(integer) to service_role;

-- ───────────── 3) 본인: 대기 줄 만들기 / 내 상태
create or replace function public.lux_join()
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ur record; r record; lk record; h text; n int; made uuid;
begin
  if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    return jsonb_build_object('ok', false, 'err', 'auth');
  end if;
  select l.member_id, l.off into lk from lux.member_link l where l.user_id = uid;
  if found then
    return jsonb_build_object('ok', true, 'st', case when lk.off then 'off' else 'linked' end);
  end if;
  select u.email, u.raw_app_meta_data->>'provider' as prov, coalesce(u.is_anonymous, false) as anon_
    into ur from auth.users u where u.id = uid;
  if not found or ur.email is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
  if ur.anon_ then return jsonb_build_object('ok', false, 'err', 'auth'); end if;
  if coalesce(ur.prov, '') <> 'google' then return jsonb_build_object('ok', false, 'err', 'provider'); end if;
  h := lux.mail_hint(ur.email);

  select * into r from lux.join_req j where j.user_id = uid for update;
  if found then
    if r.st = 'ok' then            -- 승인 기록은 있는데 연결이 없어짐 → 다시 대기
      update lux.join_req set st = 'wait', asked_at = now(), seen_at = now(), tries = tries + 1,
             member_id = null, how = null, done_at = null, done_by = null where user_id = uid;
      insert into lux.join_log (user_id, act, hint, by) values (uid, 'reask', h, 'self');
      return jsonb_build_object('ok', true, 'st', 'wait', 'at', now(), 'hint', h);
    end if;
    if r.seen_at < now() - interval '1 minute' then
      update lux.join_req set seen_at = now(), tries = least(tries + 1, 100000) where user_id = uid;
    end if;
    return jsonb_build_object('ok', true, 'st', r.st, 'at', r.asked_at, 'hint', r.hint);   -- 'no' 는 알림 없이 그대로
  end if;

  select count(*) into n from lux.join_req j where j.st = 'wait';
  if n >= 200 then return jsonb_build_object('ok', false, 'err', 'full'); end if;
  insert into lux.join_req (user_id, hint) values (uid, h) on conflict (user_id) do nothing returning user_id into made;
  if made is null then           -- 같은 계정이 동시에 두 번: 먼저 들어간 줄만 남기고 알림도 한 번
    select * into r from lux.join_req j where j.user_id = uid;
    return jsonb_build_object('ok', true, 'st', r.st, 'at', r.asked_at, 'hint', r.hint);
  end if;
  insert into lux.join_log (user_id, act, hint, by) values (uid, 'ask', h, 'self');
  select count(*) into n from lux.tg_outbox o where o.kind = 'join' and o.created_at > now() - interval '1 day';
  if n < 10 then                 -- 24시간 10건. tg_put 이 맨 앞을 [럭스] 로 붙이고 1시간 20건 상한도 본다. 글에는 가린 메일만
    perform lux.tg_put('join', format('🔔 구글 로그인 승인 대기: %s (%s) — 관리자 → 회원·지갑에서 처리',
                                      h, to_char(now() at time zone 'Asia/Manila', 'HH24:MI')));
  end if;
  return jsonb_build_object('ok', true, 'st', 'wait', 'at', now(), 'hint', h, 'new', true);
end $$;

-- ───────────── 4) 관리자: 목록
create or replace function public.lux_adm_join_list(p_all boolean default false)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e text;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  return jsonb_build_object('ok', true, 'now', now(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
               'uid', j.user_id, 'st', j.st, 'email', u.email,
               'name', left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''), 40),
               'at', j.asked_at, 'seen', j.seen_at, 'tries', j.tries,
               'member', j.member_id, 'how', j.how, 'done_at', j.done_at, 'done_by', j.done_by)
               order by (j.st = 'wait') desc, j.asked_at desc)
             from (select * from lux.join_req x
                    where x.st = 'wait' or (coalesce(p_all, false) and x.done_at > now() - interval '30 days')
                    order by (x.st = 'wait') desc, x.asked_at desc limit 200) j
             left join auth.users u on u.id = j.user_id), '[]'::jsonb),
    -- 연결된 회원(관리자 줄 포함): 장부 id + 구글 메일(관리자 답에만) + 서버 장부(id 1 먼저, 없으면 2)의 이름·gno·보이는 번호
    'linked', coalesce((select jsonb_agg(jsonb_build_object('id', l.member_id, 'adm', l.adm, 'off', l.off, 'email', u.email,
               'name', q.mm->>'name', 'gno', q.mm->>'gno', 'no', lux.member_no(q.mm, l.member_id))
               order by l.member_id)
             from lux.member_link l
             left join auth.users u on u.id = l.user_id
             left join lateral (select x as mm from lux.ledger g, jsonb_array_elements(coalesce(g.s->'members', '[]'::jsonb)) x
                                 where g.id in (1, 2) and x->>'id' = l.member_id::text order by g.id limit 1) q on true), '[]'::jsonb),
    -- 다음 두 자리 번호: 장부 1·2 의 id 1001~1099·규칙 맞는 gno, member_link 의 1001~1099 중 가장 큰 것 + 1 (100 이면 다 씀)
    'next_gno', (select coalesce(max(t.n), 0) + 1 from (
                   select case when x->>'id' ~ '^10[0-9]{2}$' then (x->>'id')::int - 1000 end as n   -- 1000~1099 만(1000 은 0 → 영향 없음)
                     from lux.ledger g, jsonb_array_elements(coalesce(g.s->'members', '[]'::jsonb)) x
                    where g.id in (1, 2)
                   union all
                   select case when x->>'gno' ~ '^L[0-9]{2}$' then substr(x->>'gno', 2)::int end
                     from lux.ledger g, jsonb_array_elements(coalesce(g.s->'members', '[]'::jsonb)) x
                    where g.id in (1, 2)
                   union all
                   select l.member_id - 1000 from lux.member_link l where l.member_id between 1001 and 1099) t),
    'log', case when coalesce(p_all, false) then
             coalesce((select jsonb_agg(jsonb_build_object('at', y.at, 'act', y.act, 'member', y.member_id, 'hint', y.hint, 'by', y.by)
                       order by y.id desc) from (select * from lux.join_log z order by z.id desc limit 30) y), '[]'::jsonb)
           else '[]'::jsonb end);
end $$;

-- ───────────── 5) 관리자: 승인 (가) p_new=true 새 두 자리 번호 / (나) p_new=false 기존 회원 연결
create or replace function public.lux_adm_join_ok(p_user uuid, p_member integer, p_new boolean, p_name text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; r record; who text; mid integer; gno text; nm text; mobj jsonb;
        s1 jsonb; s2 jsonb; has1 boolean; has2 boolean; m jsonb;
        paid boolean := true; tnow timestamp; a1 jsonb; cb bigint; tid bigint; txo jsonb;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_user is null or p_member is null or p_member <= 0 or p_new is null then
    return jsonb_build_object('ok', false, 'err', 'bad');
  end if;
  if p_new and p_member > 99 then return jsonb_build_object('ok', false, 'err', 'no_full'); end if;
  if not p_new and p_member > 1099 then return jsonb_build_object('ok', false, 'err', 'bad'); end if;

  perform pg_advisory_xact_lock(hashtext('lux.join'));          -- 승인끼리 차례로 → 같은 번호가 두 번 나가지 않음
  who := left('adm L' || lpad(coalesce(lux.me_id()::text, '?'), 3, '0'), 40);
  mid := case when p_new then 1000 + p_member else p_member end;  -- 장부 id

  select * into r from lux.join_req j where j.user_id = p_user for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_req'); end if;
  if r.st = 'ok' then return jsonb_build_object('ok', false, 'err', 'done', 'member', r.member_id); end if;
  if exists (select 1 from lux.member_link l where l.user_id = p_user) then
    return jsonb_build_object('ok', false, 'err', 'linked');
  end if;

  -- 러너 쓰기와 겹치지 않게 줄 잠금(러너는 where ver = 읽은 ver 로 쓰므로 이 뒤 그 분 쓰기는 비껴감)
  select l.s into s1 from lux.ledger l where l.id = 1 for update; has1 := found;
  select l.s into s2 from lux.ledger l where l.id = 2 for update; has2 := found;

  if p_new then
    if not has1 then return jsonb_build_object('ok', false, 'err', 'no_ledger'); end if;   -- 진짜 장부(id 1) 없이 새 번호는 안 줌
    gno := 'L' || lpad(p_member::text, 2, '0');
    if exists (select 1 from lux.ledger g, jsonb_array_elements(coalesce(g.s->'members', '[]'::jsonb)) x
                where g.id in (1, 2) and (x->>'id' = mid::text or x->>'gno' = gno))
       or exists (select 1 from lux.member_link l where l.member_id = mid) then
      return jsonb_build_object('ok', false, 'err', 'id_used');
    end if;
    nm := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]<>]', '', 'g')), 20);
    if nm = '' then nm := gno; end if;                                   -- lux_srv.js memberRow 와 같은 빈 이름 규칙
    -- 엔진 check() 모양: id·code(엔진 규칙 'L'+pad3(id))·name·off·adm. gno·joined 는 엔진이 막지 않는 칸
    mobj := jsonb_build_object('id', mid, 'code', 'L' || mid::text, 'gno', gno, 'name', nm, 'off', false, 'adm', false,
                               'joined', to_char(now() at time zone 'Asia/Manila', 'YYYY-MM-DD'));
    -- 기본 지급 10,000 LUX (주군 12-24: 지금 회원과 같게, 한 번만). 엔진 seed 의 addMember + credit(S,id,10000,'시험용 지급') 과 같은 모양.
    --   한 번만: 이 구글 계정이 전에 새 번호 승인(ok_new)을 받은 적이 있으면 지급하지 않음(연결이 풀려 다시 승인돼도)
    --   회사 지갑 잔액(엔진 corpBal) 이 모자라면 승인 전체를 하지 않음(회원 줄·지급은 같이 되거나 같이 안 됨)
    paid := exists (select 1 from lux.join_log y where y.user_id = p_user and y.act = 'ok_new');
    tnow := now() at time zone 'Asia/Manila';
    a1 := coalesce(s1->'audit', '[]'::jsonb);
    if not paid then
      select 1000000000
             - coalesce(sum((t->>'amt')::bigint) filter (where t->>'st' <> 'no' and (t->'from' = 'null'::jsonb or t->>'from' = '0')), 0)
             + coalesce(sum((t->>'amt')::bigint) filter (where t->>'st' = 'done' and t->>'to' = '0'), 0)
        into cb from jsonb_array_elements(coalesce(s1->'lux'->'tx', '[]'::jsonb)) t;
      if cb < 10000 then return jsonb_build_object('ok', false, 'err', 'corp_low'); end if;
      select coalesce(max((t->>'id')::bigint), 0) + 1 into tid from jsonb_array_elements(coalesce(s1->'lux'->'tx', '[]'::jsonb)) t;
      txo := jsonb_build_object('id', tid, 'day', to_char(tnow, 'YYYY-MM-DD'), 'at', to_char(tnow, 'YYYY-MM-DD HH24:MI'),
                                'kind', 'in', 'from', 0, 'to', mid, 'addr', lux.luxt_addr(mid), 'amt', 10000, 'st', 'done', 'memo', '시험용 지급');
      a1 := jsonb_build_array(jsonb_build_object('at', to_char(tnow, 'YYYY-MM-DD HH24:MI'), 'what', 'LUX 넣기: L' || mid::text || ' ' || nm || '에게 10,000 LUX (시험용 지급)'),
                              jsonb_build_object('at', to_char(tnow, 'YYYY-MM-DD HH24:MI'), 'what', '시험 회원 추가: L' || mid::text || ' ' || nm)) || a1;
    else
      a1 := jsonb_build_array(jsonb_build_object('at', to_char(tnow, 'YYYY-MM-DD HH24:MI'), 'what', '시험 회원 추가: L' || mid::text || ' ' || nm)) || a1;
    end if;
    -- members·lux.tx 에 한 줄씩 덧붙이고 audit 맨 앞에 엔진과 같은 글. 다른 칸(eng 포함)은 그대로. z 는 lux_19 트리거가 비움
    update lux.ledger set s = jsonb_set(jsonb_set(jsonb_set(s, '{members}', coalesce(s->'members', '[]'::jsonb) || jsonb_build_array(mobj)),
                                                  '{lux,tx}', coalesce(s->'lux'->'tx', '[]'::jsonb) || case when paid then '[]'::jsonb else jsonb_build_array(txo) end),
                                        '{audit}', a1),
                          ver = ver + 1, updated_at = now() where id = 1;
    if has2 then
      update lux.ledger set s = jsonb_set(s, '{members}', coalesce(s->'members', '[]'::jsonb) || jsonb_build_array(mobj)),
                            ver = ver + 1, updated_at = now() where id = 2;
    end if;
  else
    if exists (select 1 from lux.member_link l where l.member_id = mid) then
      return jsonb_build_object('ok', false, 'err', 'taken');
    end if;
    -- lux_me 가 읽는 장부(id 1, 없으면 2)에 있는 회원만
    select x into m from lux.ledger g, jsonb_array_elements(coalesce(g.s->'members', '[]'::jsonb)) x
     where g.id = (select min(g2.id) from lux.ledger g2 where g2.id in (1, 2)) and x->>'id' = mid::text limit 1;
    if m is null then return jsonb_build_object('ok', false, 'err', 'no_member'); end if;
    -- 꺼진 회원(off, 12-24 주군: L002~L005)에는 구글을 잇지 않는다. 장부·연결 아무것도 안 바뀜
    if coalesce((m->>'off')::boolean, false) then return jsonb_build_object('ok', false, 'err', 'member_off'); end if;
    if coalesce((m->>'adm')::boolean, mid = 1) then                        -- 엔진 admDef: 칸 없으면 1번만 관리자
      return jsonb_build_object('ok', false, 'err', 'adm_row');
    end if;
    nm := m->>'name';
    gno := lux.member_no(m, mid);
  end if;

  insert into lux.member_link (user_id, member_id, adm, hint, by) values (p_user, mid, false, r.hint, who);
  -- (advisory 잠금 뒤라 겹침은 거의 없음. 유일 위반이 나면 함수 전체가 되돌려진다 → 장부 덧붙임도 취소)
  update lux.join_req set st = 'ok', member_id = mid, how = case when p_new then 'new' else 'link' end,
         done_at = now(), done_by = who where user_id = p_user;
  insert into lux.join_log (user_id, act, member_id, hint, by)
  values (p_user, case when p_new then 'ok_new' else 'ok_link' end, mid, r.hint, who);
  return jsonb_build_object('ok', true, 'member', mid, 'no', gno, 'name', nm,
                            'how', case when p_new then 'new' else 'link' end,
                            'lux', case when p_new and not paid then 10000 else 0 end);
end $$;

-- ───────────── 6) 관리자: 거절 (거절 뒤에도 lux_adm_join_ok 로 다시 승인 가능)
create or replace function public.lux_adm_join_no(p_user uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; r record; who text;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_user is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
  perform pg_advisory_xact_lock(hashtext('lux.join'));          -- 승인과 겹치지 않게
  select * into r from lux.join_req j where j.user_id = p_user for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_req'); end if;
  if r.st = 'ok' then return jsonb_build_object('ok', false, 'err', 'done', 'member', r.member_id); end if;
  if r.st = 'no' then return jsonb_build_object('ok', true, 'same', true); end if;
  who := left('adm L' || lpad(coalesce(lux.me_id()::text, '?'), 3, '0'), 40);
  update lux.join_req set st = 'no', done_at = now(), done_by = who where user_id = p_user;
  insert into lux.join_log (user_id, act, hint, by) values (p_user, 'no', r.hint, who);
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── 7) lux_me — 지금 정의 그대로 + member 에 'no'(보이는 번호) 한 칸. 답 모양·다른 칸은 같음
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
  select l.s into s from lux.ledger l where l.id in (1, 2) order by l.id limit 1;
  select e into m from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) e
   where e->>'id' = lk.member_id::text limit 1;
  return jsonb_build_object('ok', true, 'aal', aal, 'need_aal2', need, 'adm', lk.adm,
    'member', jsonb_build_object('id', lk.member_id, 'code', m->>'code', 'name', m->>'name',
                                 'off', coalesce((m->>'off') = 'true', false),
                                 'no', case when m->>'gno' ~ '^L(0[1-9]|[1-9][0-9])$'
                                            then case when lk.member_id = 1000 + substr(m->>'gno', 2)::int
                                                      then m->>'gno' else m->>'code' end
                                            else m->>'code' end));
end $$;

-- ───────────── 권한: authenticated(+service_role)만. Supabase 기본 anon 권한 때문에 public·anon 둘 다 회수
revoke all on function public.lux_join() from public, anon;
revoke all on function public.lux_adm_join_list(boolean) from public, anon;
revoke all on function public.lux_adm_join_ok(uuid, integer, boolean, text) from public, anon;
revoke all on function public.lux_adm_join_no(uuid) from public, anon;
revoke all on function public.lux_me() from public, anon;
grant execute on function public.lux_join() to authenticated, service_role;
grant execute on function public.lux_adm_join_list(boolean) to authenticated, service_role;
grant execute on function public.lux_adm_join_ok(uuid, integer, boolean, text) to authenticated, service_role;
grant execute on function public.lux_adm_join_no(uuid) to authenticated, service_role;
grant execute on function public.lux_me() to authenticated, service_role;

commit;
