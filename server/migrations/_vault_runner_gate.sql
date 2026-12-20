-- 러너 헤더 비밀값을 Vault 에 넣는다 (btc-pon runner_gate 와 같은 뜻).
-- 계획서 docs/plan-server.md 5장 1번 · 7장 2단계.
--
-- ※ 마이그레이션이 아니라 execute_sql 로 **한 번만** 돌린다(자료이지 DDL 이 아니다).
-- ※ 값은 서버에서 만든다. 값을 밖으로 내놓지 않는다 — 돌려주는 것은 'ok' 와 이름뿐이다.
--   (저장소에 비밀값을 적으면 CLAUDE.md 금지어 검사에 걸린다.)
-- 이름: lux_runner_gate
--
-- 되돌리기:
--   delete from vault.secrets where name = 'lux_runner_gate';
-- 다시 만들기(값 바꾸기):
--   select vault.update_secret((select id from vault.secrets where name='lux_runner_gate'),
--                              encode(gen_random_bytes(32),'hex'));
--
-- 읽는 법(Edge Function 안에서만):
--   select decrypted_secret from vault.decrypted_secrets where name = 'lux_runner_gate';

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'lux_runner_gate') then
    perform vault.create_secret(
      encode(gen_random_bytes(32), 'hex'),
      'lux_runner_gate',
      'lux-runner Edge Function 헤더 비밀값. 계획서 5장 1번. 2026-12-21 만듦.'
    );
  end if;
end;
$$;

-- 확인: 값은 보지 않고 "들어갔다"만 본다.
select name,
       length(decrypted_secret) as len,
       created_at
  from vault.decrypted_secrets
 where name = 'lux_runner_gate';
