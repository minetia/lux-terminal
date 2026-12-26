-- 작업 현황: "지금 하는 중(now)"과 "확인 대기(review)" 상태를 더한다
-- now  = 지금 손대고 있는 일. 프로젝트(lux·btc)마다 최대 하나.
-- review = 23시 적용·대표 확인만 남은 일.
-- 새 항목을 now로 바꾸면 같은 프로젝트의 이전 now는 자동으로 doing이 된다.

alter table lux.work_status add column if not exists started_at timestamptz;

alter table lux.work_status drop constraint if exists work_status_status_check;
alter table lux.work_status add constraint work_status_status_check
  check (status in ('now','doing','review','wait','done'));

-- now로 들어오는 순간: 시작 시각을 찍고, 같은 프로젝트의 이전 now를 doing으로 내린다
create or replace function lux.work_status_now() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'now' and (tg_op = 'INSERT' or old.status is distinct from 'now') then
    new.started_at := now();
    update lux.work_status set status = 'doing'
      where project = new.project and status = 'now' and id is distinct from new.id;
  end if;
  return new;
end $$;
drop trigger if exists work_status_now on lux.work_status;
create trigger work_status_now before insert or update of status on lux.work_status
  for each row execute function lux.work_status_now();

-- 마지막 방어: 그래도 둘이 되면 거절
create unique index if not exists work_status_one_now
  on lux.work_status (project) where status = 'now';

-- 읽기 창구: started_at을 더한다(돌려주는 칸이 바뀌므로 지우고 다시 만든다)
drop function if exists public.work_status_list(text);
create function public.work_status_list(p_project text)
returns table (id bigint, status text, title text, note text, sort int, updated_at timestamptz, started_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select w.id, w.status, w.title, w.note, w.sort, w.updated_at, w.started_at
  from lux.work_status w
  where w.project = p_project
  order by w.sort, w.updated_at desc
  limit 300
$$;
revoke all on function public.work_status_list(text) from public;
grant execute on function public.work_status_list(text) to anon, authenticated, service_role;

-- 지금 상태 정리(lux만; btc는 감독이 바꾼다). 번호 = id.
update lux.work_status set status = 'review'
  where project = 'lux' and status = 'doing' and id in (31, 32, 33);
update lux.work_status set status = 'now'
  where project = 'lux' and id = 34;

-- 되돌리기(now·review를 doing으로 되돌린 뒤 옛 모양으로):
-- update lux.work_status set status = 'doing' where status in ('now','review');
-- drop index if exists lux.work_status_one_now;
-- drop trigger if exists work_status_now on lux.work_status;
-- drop function if exists lux.work_status_now();
-- alter table lux.work_status drop constraint if exists work_status_status_check;
-- alter table lux.work_status add constraint work_status_status_check check (status in ('wait','doing','done'));
-- drop function if exists public.work_status_list(text);
-- create function public.work_status_list(p_project text)
--   returns table (id bigint, status text, title text, note text, sort int, updated_at timestamptz)
--   language sql stable security definer set search_path = '' as $$
--   select w.id, w.status, w.title, w.note, w.sort, w.updated_at from lux.work_status w
--   where w.project = p_project order by w.sort, w.updated_at desc limit 300 $$;
-- revoke all on function public.work_status_list(text) from public;
-- grant execute on function public.work_status_list(text) to anon, authenticated, service_role;
-- alter table lux.work_status drop column if exists started_at;
