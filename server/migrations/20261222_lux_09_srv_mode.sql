-- lux_09 — 서버 장부 전환 스위치를 서버 한 곳에 둔다 (작업 현황 33 고침, 23시 묶음에 적용)
--   왜: 20727cc 의 스위치는 켠 브라우저(localStorage)에만 있어 휴대폰·다른 PC·다른 탭이 몰랐다.
--       "서버가 판단한다"는 표시는 한 곳이어야 한다 → lux.srv_mode 한 줄.
--   읽기: public.lux_srv_mode_get() — 누구나(공개 키) 읽는다. 켜짐 여부·바꾼 때·누가 + 최근 바꾼 기록 5개.
--   바꾸기: public.lux_srv_mode_set(p_on, p_by, p_gate) — 관리자 비밀값(Vault lux_runner_gate)과 같아야만 바꾼다.
--           10분에 5번 틀리면 잠깐 막는다(lux.login_try 코드 'srvmode'). 바꿀 때마다 lux.srv_mode_log 에 한 줄 남긴다.
--   기본값: 꺼짐. 이 SQL 은 장부(ledger)·fauto·러너를 건드리지 않는다. 러너는 아직 이 값을 읽지 않는다(3단계 계획 md).
-- 되돌리기:
--   drop function if exists public.lux_srv_mode_set(boolean, text, text);
--   drop function if exists public.lux_srv_mode_get();
--   drop table if exists lux.srv_mode_log; drop table if exists lux.srv_mode;

create table if not exists lux.srv_mode (
  id smallint primary key default 1 check (id = 1),
  "on" boolean not null default false,
  at timestamptz not null default now(),
  by text
);
insert into lux.srv_mode (id, "on", by) values (1, false, 'lux_09 기본값') on conflict (id) do nothing;

create table if not exists lux.srv_mode_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  "on" boolean not null,
  by text
);
alter table lux.srv_mode enable row level security;
alter table lux.srv_mode_log enable row level security;
revoke all on lux.srv_mode, lux.srv_mode_log from anon, authenticated;

create or replace function public.lux_srv_mode_get()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true, 'now', now(),
    'on', coalesce((select m."on" from lux.srv_mode m where m.id = 1), false),
    'at', (select m.at from lux.srv_mode m where m.id = 1),
    'by', (select m.by from lux.srv_mode m where m.id = 1),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', q.at, 'on', q."on", 'by', q.by) order by q.id desc), '[]'::jsonb)
              from (select * from lux.srv_mode_log order by id desc limit 5) q));
$$;

create or replace function public.lux_srv_mode_set(p_on boolean, p_by text, p_gate text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare want text; nfail int; who text;
begin
  if p_on is null or p_gate is null or length(p_gate) < 8 or length(p_gate) > 200 then
    return jsonb_build_object('ok', false, 'err', 'bad');
  end if;
  select count(*) into nfail from lux.login_try t
   where t.code = 'srvmode' and t.ok = false and t.at > now() - interval '10 minutes';
  if nfail >= 5 then return jsonb_build_object('ok', false, 'err', 'locked'); end if;
  select decrypted_secret into want from vault.decrypted_secrets where name = 'lux_runner_gate';
  if want is null or want is distinct from p_gate then
    insert into lux.login_try (code, ok) values ('srvmode', false);
    return jsonb_build_object('ok', false, 'err', 'gate');
  end if;
  who := left(coalesce(nullif(trim(p_by), ''), '관리자'), 40);
  update lux.srv_mode set "on" = p_on, at = now(), by = who where id = 1;
  insert into lux.srv_mode_log ("on", by) values (p_on, who);
  return public.lux_srv_mode_get();
end $$;

revoke all on function public.lux_srv_mode_get() from public;
revoke all on function public.lux_srv_mode_set(boolean, text, text) from public;
grant execute on function public.lux_srv_mode_get() to anon, authenticated, service_role;
grant execute on function public.lux_srv_mode_set(boolean, text, text) to anon, authenticated, service_role;
