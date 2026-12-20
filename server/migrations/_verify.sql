-- lux 서버 2단계 확인 묶음. 한 토막씩 돌린다. (⑨⑩은 줄을 넣었다 지운다 — 내가 넣은 줄만 지운다)
-- 2026-12-21 Postgres 16.15 로컬에서 ①②④⑤⑦⑧⑨⑩ 모두 이대로 돌려 통과했다.

-- ① 표 13개가 다 있고 RLS 켜짐 · 정책 0개
select c.relname, c.relrowsecurity as rls,
       (select count(*) from pg_policy p where p.polrelid = c.oid) as policies
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'lux' and c.relkind = 'r'
 order by c.relname;
-- 기대: backfill_state, decision, exit_log, fauto, kline_gap, klines, ledger, ledger_snap,
--       login_try, run_lock, run_log, sig_log, sig_state  (13줄, rls=t, policies=0)

-- ② anon·authenticated·PUBLIC 에게 lux 표 권한이 없는가 (0줄이어야 한다)
select grantee, table_name, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'lux' and grantee in ('anon','authenticated','PUBLIC');

-- ③ lux 가 PostgREST 에 드러나 있는가 (lux 가 없어야 공개 키로 404)
select name, setting from pg_settings where name like 'pgrst%';

-- ④ decision 색인 (decision_sig_uk 가 있어야 한다)
select indexname, indexdef from pg_indexes where schemaname='lux' and tablename='decision';

-- ⑤ 크기 보기
select jsonb_pretty(lux.db_size());

-- ⑥ 정리 크론
select jobid, jobname, schedule, command, active, nodename from cron.job where jobname = 'lux-cleanup';

-- ⑦ 정리 손으로 한 번 (오류 0 · 지운 줄 수가 돌아온다)
select lux.cleanup();

-- ⑧ run_lock 겹쳐 잡기
select lux.free_lock('runner');                                   -- 먼저 풀어 두고 시작한다
select lux.take_lock('runner', 70, 'verify-1') as first_take;    -- true
select lux.take_lock('runner', 70, 'verify-2') as second_take;   -- false
update lux.run_lock set lock_until = now() + interval '1 second' where name='runner';
select lux.take_lock('runner', 70, 'verify-3') as third_take;    -- 아직 안 지났으니 false
update lux.run_lock set lock_until = now() - interval '1 second' where name='runner';
select lux.take_lock('runner', 70, 'verify-4') as fourth_take;   -- 지났으니 true
select lux.free_lock('runner');                                   -- 시험 끝 — 풀어 둔다
select name, lock_until, lock_until < now() as expired, holder from lux.run_lock;
-- 기대: runner 의 expired = t (풀렸다). holder 는 지우지 않는다(누가 마지막에 잡았는지 남긴다).

-- ⑨ decision 같은 신호 두 번 넣기 — 둘째는 0줄
insert into lux.decision (member_id, ledger_id, at, bar_t, tf, preset, act, side, src, why)
values ('ZZTEST', 2, (extract(epoch from now())*1000)::bigint, 1766299200, '15m', 'basic', 'skip', 1, 'bar', '색인 시험')
on conflict do nothing returning id;
insert into lux.decision (member_id, ledger_id, at, bar_t, tf, preset, act, side, src, why)
values ('ZZTEST', 2, (extract(epoch from now())*1000)::bigint, 1766299200, '15m', 'basic', 'enter', 1, 'bar', '색인 시험 둘째')
on conflict do nothing returning id;                              -- 0줄
-- ⑩ tf·src 가 null 이어도 막히는가 (nulls not distinct)
insert into lux.decision (member_id, ledger_id, at, bar_t, tf, preset, act, side, src, why)
values ('ZZTEST', 2, (extract(epoch from now())*1000)::bigint, 1766299200, null, 'basic', 'skip', 0, null, '널 시험')
on conflict do nothing returning id;
insert into lux.decision (member_id, ledger_id, at, bar_t, tf, preset, act, side, src, why)
values ('ZZTEST', 2, (extract(epoch from now())*1000)::bigint, 1766299200, null, 'basic', 'none', 0, null, '널 시험 둘째')
on conflict do nothing returning id;                              -- 0줄
-- 다른 회원·다른 src·다른 봉은 들어가야 한다
insert into lux.decision (member_id, ledger_id, at, bar_t, tf, preset, act, side, src, why)
values ('ZZTEST2', 2, (extract(epoch from now())*1000)::bigint, 1766299200, '15m', 'basic', 'skip', 1, 'bar', '다름1'),
       ('ZZTEST',  2, (extract(epoch from now())*1000)::bigint, 1766299200, '15m', 'basic', 'enter', 1, 'ib', '다름2'),
       ('ZZTEST',  2, (extract(epoch from now())*1000)::bigint, 1766300100, '15m', 'basic', 'skip', -1, 'bar', '다름3')
on conflict do nothing returning id;                              -- 3줄
select count(*) from lux.decision where member_id like 'ZZTEST%';  -- 5 여야 한다
-- 시험 줄 치우기 (내가 넣은 줄만)
delete from lux.decision where member_id like 'ZZTEST%';
