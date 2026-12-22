-- 작업 현황 표: 감독 AI가 SQL로 직접 쓰고, 관리자 화면은 public.work_status_list()로 읽기만 한다
-- lux 스키마는 REST에 공개되지 않으므로 표에는 anon 권한을 주지 않는다
create table if not exists lux.work_status (
  id         bigint generated always as identity primary key,
  project    text not null check (project in ('lux','btc')),
  status     text not null check (status in ('wait','doing','done')),
  title      text not null check (length(title) between 1 and 200),
  note       text not null default '' check (length(note) <= 1000),
  sort       int  not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_status_proj_idx on lux.work_status (project, status, sort, updated_at desc);
alter table lux.work_status enable row level security;
revoke all on lux.work_status from anon, authenticated;
grant all on lux.work_status to service_role;

create or replace function lux.work_status_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists work_status_touch on lux.work_status;
create trigger work_status_touch before update on lux.work_status
  for each row execute function lux.work_status_touch();

-- 읽기 전용 창구: 정해진 칸만, 한 프로젝트씩
create or replace function public.work_status_list(p_project text)
returns table (id bigint, status text, title text, note text, sort int, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select w.id, w.status, w.title, w.note, w.sort, w.updated_at
  from lux.work_status w
  where w.project = p_project
  order by w.sort, w.updated_at desc
  limit 300
$$;
revoke all on function public.work_status_list(text) from public;
grant execute on function public.work_status_list(text) to anon, authenticated, service_role;

-- 되돌리기:
-- drop function if exists public.work_status_list(text);
-- drop table if exists lux.work_status;
-- drop function if exists lux.work_status_touch();
