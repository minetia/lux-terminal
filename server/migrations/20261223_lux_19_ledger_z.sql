-- lux_19 — 장부 압축 글 칸(z·z_ver) + 지킴 트리거. 2026-12-23
--   설계: E:\md\lux\20261223_압축글칸_전.md
--   ⚠ 18:00(또는 그 뒤) 묶음에서만 적용한다. 12:00 묶음 목록(lux_11·13·14·15·16·17)과는 따로.
--
--   z     : 러너(v22)가 장부를 쓸 때 같은 글에서 만든 gzip 의 base64. 새 일꾼은 s(약 95KB) 대신 이것(어림 약 18KB)을 받는다.
--   z_ver : z 를 만든 장부 판 번호. 읽을 때 z_ver = ver 일 때만 z 를 쓴다.
--   트리거: 이번 쓰기가 z 를 새로 넣지 않았는데 s 가 바뀌었으면 z·z_ver 를 비운다.
--           → 관리자 올리기·합치기·섀도 시작(s 만 쓰는 SQL 함수)이나 옛 러너(v20·v21)가 써도 낡은 z 가 남지 않는다.
--   칸을 더하기만 한다. 있는 줄·장부 값은 바꾸지 않는다(새 칸은 null 로 시작).
--   적용해도 v22 전(v20·v21)에는 아무도 z 를 쓰지 않으므로 지금과 똑같이 돈다.
--
-- 되돌리기(필요할 때만):
--   drop trigger if exists ledger_z_guard on lux.ledger;
--   drop function if exists lux.ledger_z_guard();
--   alter table lux.ledger drop column if exists z, drop column if exists z_ver;
--   (러너 v22 가 돌고 있으면 먼저 LUX_ZCOL=off 또는 runner_v21 로 되돌린 뒤에)

alter table lux.ledger add column if not exists z text;
alter table lux.ledger add column if not exists z_ver bigint;

create or replace function lux.ledger_z_guard() returns trigger
language plpgsql
set search_path = lux, pg_catalog
as $$
begin
  if tg_op = 'UPDATE' then
    if new.z is not distinct from old.z and new.s is distinct from old.s then
      new.z := null;
      new.z_ver := null;
    end if;
  end if;
  if new.z is null then
    new.z_ver := null;
  end if;
  return new;
end
$$;

drop trigger if exists ledger_z_guard on lux.ledger;
create trigger ledger_z_guard before insert or update on lux.ledger
  for each row execute function lux.ledger_z_guard();

-- 확인(읽기만):
--   select column_name, data_type from information_schema.columns where table_schema = 'lux' and table_name = 'ledger' order by ordinal_position;
--   select tgname from pg_trigger where tgrelid = 'lux.ledger'::regclass and not tgisinternal;
--   select id, ver, z_ver, octet_length(z) z_bytes, octet_length(s::text) s_bytes from lux.ledger;   -- v22 가 쓴 뒤 z_bytes 가 차야 한다
