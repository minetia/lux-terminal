-- lux_22 — pulse.cv 를 "실제로 바뀐 줄이 있을 때만" 올린다 (18시 묶음)
--   12-23 v20 배포 뒤 찾음: lux_15·16 의 트리거가 for each statement 라 0줄을 바꾸는 문장에도 불려
--   cv 가 아무 변화 없이 1분마다 1씩 올랐다(04:39 cv=2 → 04:41 cv=4, fauto·srv_mode 시각은 그대로). 화면이 c 가 바뀔 때마다 다시 받으므로 "바뀐 것만"이 깨진다.
--   고침: 줄마다(for each row) — insert 는 늘, update 는 내용이 다를 때만(old is distinct from new). 한 문장에서 여러 줄이면 cv 가 여러 번 오르지만 "바뀌었다"는 뜻은 같다.
--
-- 되돌리기(lux_15·16 모양으로):
--   drop trigger if exists pulse_cv_mode_i on lux.srv_mode; drop trigger if exists pulse_cv_mode_u on lux.srv_mode;
--   drop trigger if exists pulse_cv_fauto_i on lux.fauto;   drop trigger if exists pulse_cv_fauto_u on lux.fauto;
--   drop trigger if exists pulse_cv_cmd_i on lux.cmd;       drop trigger if exists pulse_cv_cmd_u on lux.cmd;
--   drop function if exists lux.pulse_cv_row();
--   create trigger pulse_cv_mode  after insert or update on lux.srv_mode for each statement execute function lux.pulse_cv();
--   create trigger pulse_cv_fauto after insert or update on lux.fauto    for each statement execute function lux.pulse_cv();
--   create trigger pulse_cv_cmd   after insert or update on lux.cmd      for each statement execute function lux.pulse_cv();

create or replace function lux.pulse_cv_row()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update lux.pulse set cv = cv + 1, at = now() where id = 1;
  return null;
end $$;
revoke all on function lux.pulse_cv_row() from public, anon, authenticated;

drop trigger if exists pulse_cv_mode on lux.srv_mode;
drop trigger if exists pulse_cv_fauto on lux.fauto;
drop trigger if exists pulse_cv_cmd on lux.cmd;

drop trigger if exists pulse_cv_mode_i on lux.srv_mode;
create trigger pulse_cv_mode_i after insert on lux.srv_mode for each row execute function lux.pulse_cv_row();
drop trigger if exists pulse_cv_mode_u on lux.srv_mode;
create trigger pulse_cv_mode_u after update on lux.srv_mode for each row when (old.* is distinct from new.*) execute function lux.pulse_cv_row();

drop trigger if exists pulse_cv_fauto_i on lux.fauto;
create trigger pulse_cv_fauto_i after insert on lux.fauto for each row execute function lux.pulse_cv_row();
drop trigger if exists pulse_cv_fauto_u on lux.fauto;
create trigger pulse_cv_fauto_u after update on lux.fauto for each row when (old.* is distinct from new.*) execute function lux.pulse_cv_row();

drop trigger if exists pulse_cv_cmd_i on lux.cmd;
create trigger pulse_cv_cmd_i after insert on lux.cmd for each row execute function lux.pulse_cv_row();
drop trigger if exists pulse_cv_cmd_u on lux.cmd;
create trigger pulse_cv_cmd_u after update on lux.cmd for each row when (old.* is distinct from new.*) execute function lux.pulse_cv_row();
