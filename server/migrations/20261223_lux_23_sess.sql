-- lux_23 — 작업 창 현황(Orca 방식): PC 의 Claude Code 창 상태 + PC 살아 있음 신호. 묶음 시간에만.
--   설계: E:\md\lux\20261223_작업창_현황_전.md
--   1) lux.agent_sess — 창 한 줄씩(k = 세션 번호 sha256 앞 12자). 글·경로·계정 번호 없음
--   2) lux.pc_beat    — PC 가 마지막으로 보낸 시각(서버 now). 5분 넘게 끊기면 화면에 "PC 꺼짐 의심"
--   3) public.lux_sess_put(p_gate, p_rows, p_bad) — gate(Vault lux_runner_gate) 맞을 때만. 30줄까지. 하루 넘게 안 보인 줄은 지움(창 상태 줄뿐)
--   4) public.lux_sess_list() — 공개(anon): {beat, now, bad, rows:[project,name,st,st_at,act_at]}
--
-- 되돌리기:
--   drop function if exists public.lux_sess_list();
--   drop function if exists public.lux_sess_put(text, jsonb, integer);
--   drop table if exists lux.agent_sess; drop table if exists lux.pc_beat;   -- 창 상태 줄뿐(회원 자료 아님)

create table if not exists lux.agent_sess (
  k       text primary key check (k ~ '^[0-9a-f]{12}$'),
  project text not null,
  name    text not null,
  st      text not null check (st in ('work','idle','ask','gone')),
  st_at   bigint,
  act_at  bigint,
  seen_at timestamptz not null default now()
);
alter table lux.agent_sess enable row level security;
revoke all on lux.agent_sess from public, anon, authenticated;
grant select, insert, update, delete on lux.agent_sess to service_role;

create table if not exists lux.pc_beat (
  id  smallint primary key default 1 check (id = 1),
  at  timestamptz,
  bad integer not null default 0
);
insert into lux.pc_beat (id) values (1) on conflict (id) do nothing;
alter table lux.pc_beat enable row level security;
revoke all on lux.pc_beat from public, anon, authenticated;
grant select, insert, update, delete on lux.pc_beat to service_role;

create or replace function public.lux_sess_put(p_gate text, p_rows jsonb, p_bad integer default 0)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g text; x jsonb; n int := 0; skip int := 0; ms_now bigint;
begin
  -- lux.gate_ok 는 lux_18 에서 지워지므로 쓰지 않는다(lux_21 과 같은 확인)
  select decrypted_secret into g from vault.decrypted_secrets where name = 'lux_runner_gate';
  if g is null or p_gate is null or p_gate <> g then return jsonb_build_object('ok', false, 'err', 'gate'); end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 30 then
    return jsonb_build_object('ok', false, 'err', 'bad');
  end if;
  ms_now := (extract(epoch from now()) * 1000)::bigint;
  for x in select v from jsonb_array_elements(p_rows) v loop
    if jsonb_typeof(x) is distinct from 'object' or coalesce(x->>'k', '') !~ '^[0-9a-f]{12}$'
       or coalesce(x->>'st', '') not in ('work','idle','ask','gone') then skip := skip + 1; continue; end if;
    insert into lux.agent_sess (k, project, name, st, st_at, act_at, seen_at)
    values (x->>'k', left(coalesce(nullif(btrim(x->>'project'), ''), '?'), 20), left(coalesce(nullif(btrim(x->>'name'), ''), '?'), 40),
            x->>'st',
            case when (x->>'st_at') ~ '^[0-9]{1,15}$' then least((x->>'st_at')::bigint, ms_now + 600000) end,
            case when (x->>'act_at') ~ '^[0-9]{1,15}$' then least((x->>'act_at')::bigint, ms_now + 600000) end,
            now())
    on conflict (k) do update set project = excluded.project, name = excluded.name, st = excluded.st,
      st_at = excluded.st_at, act_at = excluded.act_at, seen_at = now();
    n := n + 1;
  end loop;
  -- 이번에 안 온 줄: 창이 닫힌 것 → gone. 하루 넘게 안 보이면 지움
  update lux.agent_sess set st = 'gone'
   where st <> 'gone' and k not in (select v->>'k' from jsonb_array_elements(p_rows) v where jsonb_typeof(v) = 'object');
  delete from lux.agent_sess where seen_at < now() - interval '1 day';
  update lux.pc_beat set at = now(), bad = greatest(0, least(coalesce(p_bad, 0), 999)) where id = 1;
  return jsonb_build_object('ok', true, 'n', n, 'skip', skip);
end $$;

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
                        from lux.agent_sess s), '[]'::jsonb))
$$;

revoke all on function public.lux_sess_put(text, jsonb, integer) from public;
revoke all on function public.lux_sess_list() from public;
grant execute on function public.lux_sess_put(text, jsonb, integer) to anon, authenticated, service_role;
grant execute on function public.lux_sess_list() to anon, authenticated, service_role;
