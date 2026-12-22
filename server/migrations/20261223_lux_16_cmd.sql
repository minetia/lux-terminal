-- lux_16 — 화면 명령 줄(lux.cmd)과 반자동 한 번만(lux.semi_used)
--   계획서 E:\md\lux\20261223_서버장부_고침.md §4·§11(lux_16)·§12. lux_15 뒤, 18시 묶음.
--
--   1) lux.cmd        — 화면이 보낸 명령. 러너 v20 이 판마다 읽어(takeCmds) 처리하고 결과(st·res·ver·done_at)를 장부와 한 트랜잭션으로 쓴다
--   2) lux.semi_used  — (member_id, key) 유일 → 같은 신호로 반자동 진입은 한 번만(러너가 넣는다)
--   3) 트리거 pulse_cv_cmd — lux.cmd 가 바뀌면 lux.pulse.cv+1 (lux_15 의 lux.pulse_cv)
--   4) public.lux_cmd_put(p_req, p_kind, p_arg) — authenticated 만
--        막는 것: 구글 로그인 회원만(연결·aal2), 스위치 켜짐 + 유예(GRACE 5분) 지남, 회원당 대기 3개, 10분 20개, 인자 모양
--        같은 req 가 다시 오면 기존 줄을 그대로 돌려준다(dup:true) — 두 번 누르기·두 기기 동시 누르기
--        값은 화면 입력 그대로 둔다(고치지 않음). 숫자 범위·잔고 같은 판정은 러너가 엔진으로 하고 엔진 오류 글을 res 에 적는다
--
-- 되돌리기(lux_17 을 먼저 되돌린 뒤):
--   drop trigger if exists pulse_cv_cmd on lux.cmd;
--   drop function if exists public.lux_cmd_put(uuid, text, jsonb);
--   alter table if exists lux.cmd rename to cmd_old_20261223;              -- 회원 명령 기록: 지우지 않고 보관
--   alter table if exists lux.semi_used rename to semi_used_old_20261223;  -- drop 은 주군 확인 뒤
--   (lux_view2 는 to_regclass('lux.cmd') 로 확인하므로 표 이름을 바꿔도 빈 cmds 로 돈다)

-- ───────────── 1) cmd
create table if not exists lux.cmd (
  id        bigserial primary key,
  req       uuid not null unique,
  member_id integer not null,
  user_id   uuid not null,
  kind      text not null check (kind in ('open','close','semi','fauto')),
  arg       jsonb not null default '{}',
  st        text not null default 'wait' check (st in ('wait','ok','fail','expired')),
  at        timestamptz not null default now(),
  done_at   timestamptz,
  ver       bigint,
  res       jsonb
);
create index if not exists cmd_wait_idx on lux.cmd (id) where st = 'wait';
create index if not exists cmd_mem_idx on lux.cmd (member_id, id desc);
alter table lux.cmd enable row level security;
revoke all on lux.cmd from public, anon, authenticated;
grant select, insert, update, delete on lux.cmd to service_role;
grant usage, select on sequence lux.cmd_id_seq to service_role;

-- ───────────── 2) semi_used
create table if not exists lux.semi_used (
  member_id integer,
  key       text,
  at        timestamptz default now(),
  primary key (member_id, key)
);
alter table lux.semi_used enable row level security;
revoke all on lux.semi_used from public, anon, authenticated;
grant select, insert, update, delete on lux.semi_used to service_role;

-- ───────────── 3) pulse cv 트리거 (lux_15 에서 미뤄 둔 것)
drop trigger if exists pulse_cv_cmd on lux.cmd;
create trigger pulse_cv_cmd after insert or update on lux.cmd
  for each statement execute function lux.pulse_cv();

-- ───────────── 4) lux_cmd_put
create or replace function public.lux_cmd_put(p_req uuid, p_kind text, p_arg jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare mid integer; old record; on_ boolean; mat timestamptz; nwait int; n10 int; a jsonb; nid bigint; nat timestamptz;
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
  if p_kind is null or p_kind not in ('open','close','semi','fauto') then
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

  insert into lux.cmd (req, member_id, user_id, kind, arg)
  values (p_req, mid, auth.uid(), p_kind, a)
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
