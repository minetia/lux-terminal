-- lux_20: 2단계 서버 이력 표 (설계 E:\md\lux\20261223_서버이력_2단계_설계.md)
-- 장부(lux.ledger.s)에서 빼낸 오래된 기록(led 줄·bt 체결·닫힌 pos·현물 변환 conv)과 그 묶음의 plan 을 남긴다.
-- 덮어쓰기·지우기 금지: update·delete 는 트리거가 막는다. anon·authenticated 권한 없음(러너는 DB 직접 연결).
-- 정해진 묶음(18시·23시)에만 반영한다. 러너 v23 의 LUX_ARC 가 'off'(기본)면 이 표를 쓰지 않는다.
--
-- 되돌리기(이력 줄이 없을 때만. 있으면 먼저 장부를 되돌리는 SQL(설계 §6)을 쓴 뒤 표는 남겨 둔다):
--   drop trigger if exists ledger_hist_ro on lux.ledger_hist;
--   drop trigger if exists ledger_hist_ro_t on lux.ledger_hist;
--   drop function if exists lux.ledger_hist_ro();
--   drop table if exists lux.ledger_hist;
begin;

create table if not exists lux.ledger_hist (
  ledger_id int not null,
  arc       int not null check (arc >= 1),
  part      text not null check (part in ('led', 'bt', 'pos', 'conv', 'plan')),
  item_id   bigint not null,
  item      jsonb not null,
  at        timestamptz not null default now(),
  primary key (ledger_id, part, item_id)
);
create index if not exists ledger_hist_arc on lux.ledger_hist (ledger_id, arc);

create or replace function lux.ledger_hist_ro() returns trigger
language plpgsql as $$
begin
  raise exception 'lux.ledger_hist 는 고치거나 지울 수 없습니다(이력 보존)';
end $$;

drop trigger if exists ledger_hist_ro on lux.ledger_hist;
create trigger ledger_hist_ro before update or delete on lux.ledger_hist
  for each row execute function lux.ledger_hist_ro();
drop trigger if exists ledger_hist_ro_t on lux.ledger_hist;
create trigger ledger_hist_ro_t before truncate on lux.ledger_hist
  for each statement execute function lux.ledger_hist_ro();

revoke all on lux.ledger_hist from public, anon, authenticated;
grant select, insert on lux.ledger_hist to service_role;

commit;
