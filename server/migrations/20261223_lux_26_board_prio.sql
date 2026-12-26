-- lux_26 — 작업 현황 카드판: 누구 차례(owner)·우선순위(prio)·까닭.
-- 2026-12-23 17:3xZ 대표 지시 "바로 적용"(등급 바꾸기가 막힌 원인)으로 묶음 시각 밖에서 넣음. 원안: docs/plan-orca-board.md §2-2.
-- 되돌리기는 맨 아래.
begin;

-- 1) 칸 추가 (기존 줄은 그대로)
alter table lux.work_status
  add column if not exists owner    text check (owner in ('ai','lord','batch')),
  add column if not exists owner_at timestamptz,
  add column if not exists prio     text check (prio in ('high','mid','low')),
  add column if not exists prio_by  text not null default 'auto' check (prio_by in ('auto','ai','adm')),
  add column if not exists prio_why text check (length(prio_why) <= 120),
  add column if not exists blocks   smallint not null default 0 check (blocks between 0 and 99),
  add column if not exists done_at  timestamptz,
  add column if not exists worker   text check (worker ~ '^[a-z0-9-]{2,24}$');

-- 2) 옛 줄 채우기. 갱신 시각(updated_at)이 바뀌면 "멈춤 의심" 시계가 0 으로 돌아가므로 트리거를 잠시 끈다
alter table lux.work_status disable trigger user;
update lux.work_status
   set owner    = case status when 'review' then 'lord' else 'ai' end,   -- review 중 묶음 SQL 대기는 감독 AI 가 batch 로 바로잡는다
       owner_at = updated_at,
       done_at  = case when status = 'done' then updated_at end
 where owner is null;
alter table lux.work_status enable trigger user;

-- 3) 트리거: 이름 순서대로 meta → now → touch 로 돈다
create or replace function lux.work_status_meta() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.owner    := coalesce(new.owner, case new.status when 'review' then 'lord' else 'ai' end);
    new.owner_at := coalesce(new.owner_at, now());
    if new.status = 'done' then new.done_at := coalesce(new.done_at, now()); end if;
  else
    if new.owner is distinct from old.owner then new.owner_at := now(); end if;
    if new.status = 'done' and old.status is distinct from 'done' then new.done_at := now();
    elsif new.status <> 'done' then new.done_at := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists work_status_meta on lux.work_status;
create trigger work_status_meta before insert or update on lux.work_status
  for each row execute function lux.work_status_meta();

-- 등급·까닭만 바뀐 때는 "마지막 움직임"(updated_at)을 올리지 않는다(대표가 등급을 바꿨다고 멈춤 시계가 풀리면 안 됨)
create or replace function lux.work_status_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - 'prio' - 'prio_by' - 'prio_why' - 'updated_at')
     = (to_jsonb(old) - 'prio' - 'prio_by' - 'prio_why' - 'updated_at') then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end $$;   -- 트리거 work_status_touch 자체는 lux_03 것을 그대로 쓴다

-- 4) 읽기 창구(새): 두 프로젝트를 한 번에, note(긴 기록) 없이 — 전송량 줄이기 방침. 옛 work_status_list 는 건드리지 않는다
create or replace function public.work_board_list()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true, 'now', now(),
    'done_total', (select count(*) from lux.work_status w where w.status = 'done'),
    'done_today', (select count(*) from lux.work_status w
                    where w.status = 'done'
                      and (w.done_at at time zone 'Asia/Manila')::date = (now() at time zone 'Asia/Manila')::date),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'project', s.project, 'status', s.status, 'title', s.title,
               'owner', s.owner, 'owner_at', s.owner_at, 'prio', s.prio, 'prio_by', s.prio_by,
               'prio_why', s.prio_why, 'blocks', s.blocks, 'worker', s.worker,
               'started_at', s.started_at, 'updated_at', s.updated_at, 'done_at', s.done_at,
               'note_n', length(s.note))
             order by s.sort, s.updated_at desc)
        from (
          (select * from lux.work_status w where w.status <> 'done' order by w.sort, w.updated_at desc limit 150)
          union all
          (select * from lux.work_status w where w.status = 'done' order by w.done_at desc nulls last, w.id desc limit 40)
        ) s), '[]'::jsonb))
$$;

-- 눌렀을 때만 긴 기록 한 줄(지금도 공개된 값 그대로)
create or replace function public.work_status_get(p_id bigint)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('ok', true, 'id', w.id, 'note', w.note, 'updated_at', w.updated_at)
                     from lux.work_status w where w.id = p_id),
                  jsonb_build_object('ok', false, 'err', 'no_row'))
$$;

-- 5) 관리자만 등급 바꾸기 (구글 관리자 + 필요하면 aal2). 'auto' 는 자동 기준으로 되돌림
create or replace function public.lux_work_prio_set(p_id bigint, p_prio text, p_why text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; n int;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_prio is null or p_prio not in ('high','mid','low','auto') then
    return jsonb_build_object('ok', false, 'err', 'bad');
  end if;
  if p_prio = 'auto' then
    update lux.work_status set prio = null, prio_by = 'auto' where id = p_id;
  else
    update lux.work_status
       set prio = p_prio, prio_by = 'adm',
           prio_why = case when nullif(btrim(p_why), '') is not null then left(btrim(p_why), 120) else prio_why end
     where id = p_id;
  end if;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'err', 'no_row'); end if;
  return jsonb_build_object('ok', true, 'id', p_id, 'prio', p_prio);
end $$;

-- 6) btc 동기화가 owner·prio·why·blocks 를 받게 (lux_21 판을 같은 서명으로 다시 만듦)
--    규칙: owner 는 보낸 값으로 맞춤 / prio·why 는 대표(adm)가 정한 줄에는 쓰지 않음 / now 는 여전히 못 받음
create or replace function public.lux_board_put(p_gate text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g text; it jsonb; out jsonb := '[]'::jsonb; nid bigint; st text; ti text; ad text; k int := 0;
  ow text; pr text; wy text; bl int;
begin
  select decrypted_secret into g from vault.decrypted_secrets where name = 'lux_runner_gate';
  if g is null or p_gate is null or p_gate <> g then return jsonb_build_object('ok', false, 'err', 'gate'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 30 then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    k := k + 1;
    st := it->>'status'; ti := left(coalesce(it->>'title', ''), 300); ad := left(coalesce(it->>'add', ''), 4000);
    ow := nullif(it->>'owner', ''); pr := nullif(it->>'prio', ''); wy := left(nullif(btrim(coalesce(it->>'why', '')), ''), 120);
    bl := case when (it->>'blocks') ~ '^[0-9]{1,2}$' then (it->>'blocks')::int end;
    if st is null or st not in ('doing', 'review', 'wait', 'done') then
      out := out || jsonb_build_object('k', k, 'ok', false, 'err', 'status'); continue;
    end if;
    if ow is not null and ow not in ('ai','lord','batch') then ow := null; end if;   -- 모르는 값은 무시(줄 전체를 막지 않음)
    if pr is not null and pr not in ('high','mid','low') then pr := null; end if;
    if (it->>'id') is not null then
      update lux.work_status w
         set status = st,
             title = case when ti <> '' then ti else w.title end,
             note = case when ad <> '' then coalesce(w.note || E'\n', '') || ad else w.note end,
             owner = coalesce(ow, w.owner),
             blocks = coalesce(bl, w.blocks),
             prio = case when w.prio_by = 'adm' then w.prio else coalesce(pr, w.prio) end,
             prio_why = case when w.prio_by = 'adm' then w.prio_why else coalesce(wy, w.prio_why) end,
             prio_by = case when w.prio_by <> 'adm' and pr is not null then 'ai' else w.prio_by end,
             updated_at = now()
       where w.id = (it->>'id')::bigint and w.project = 'btc'
       returning w.id into nid;
      if nid is null then out := out || jsonb_build_object('k', k, 'ok', false, 'err', 'no_row');
      else out := out || jsonb_build_object('k', k, 'ok', true, 'id', nid); end if;
      nid := null;
    else
      if ti = '' then out := out || jsonb_build_object('k', k, 'ok', false, 'err', 'title'); continue; end if;
      insert into lux.work_status(project, status, title, note, sort, owner, prio, prio_by, prio_why, blocks)
      values ('btc', st, ti, nullif(ad, ''), (select coalesce(max(sort), 100) + 1 from lux.work_status),
              ow, pr, case when pr is null then 'auto' else 'ai' end, wy, coalesce(bl, 0))
      returning id into nid;
      out := out || jsonb_build_object('k', k, 'ok', true, 'id', nid, 'new', true);
      nid := null;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'res', out);
end $$;

-- 7) 권한
revoke all on function public.work_board_list() from public;
revoke all on function public.work_status_get(bigint) from public;
revoke all on function public.lux_work_prio_set(bigint, text, text) from public, anon;
revoke all on function public.lux_board_put(text, jsonb) from public;
grant execute on function public.work_board_list() to anon, authenticated, service_role;
grant execute on function public.work_status_get(bigint) to anon, authenticated, service_role;
grant execute on function public.lux_work_prio_set(bigint, text, text) to authenticated, service_role;
grant execute on function public.lux_board_put(text, jsonb) to anon, authenticated, service_role;

commit;

-- 되돌리기 (순서대로):
--   drop function if exists public.lux_work_prio_set(bigint, text, text);
--   drop function if exists public.work_status_get(bigint);
--   drop function if exists public.work_board_list();
--   20261223_lux_21_board_put.sql 를 다시 실행(옛 lux_board_put 판)
--   drop trigger if exists work_status_meta on lux.work_status; drop function if exists lux.work_status_meta();
--   20261222_lux_03_work_status.sql 의 work_status_touch 함수 정의만 다시 실행(옛 판)
--   alter table lux.work_status drop column if exists owner, drop column if exists owner_at, drop column if exists prio,
--     drop column if exists prio_by, drop column if exists prio_why, drop column if exists blocks,
--     drop column if exists done_at, drop column if exists worker;
