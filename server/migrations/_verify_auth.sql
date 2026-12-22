-- _verify_auth.sql — lux_14~17 확인 묶음 (계획서 §8 S-1, §12). 한 토막씩 돌린다. **읽기만 한다.**
--   쓰기가 필요한 토막(④·⑨)은 begin … rollback 안에서만 쓰고 모두 되돌린다. 회원 장부·연결은 남지 않는다.
--   12시(또는 lux_14 를 반영한) 묶음: ①~④   /   18시 묶음(lux_15·16·17 뒤): ⑤~⑨
--   SQL 편집기(postgres)에서 돌린다. auth.uid() 는 request.jwt.claims 설정에서 읽으므로 set_config(…, true)(트랜잭션 안에서만)로 가짜 토큰 모양을 만든다(서명 없음, 실제 로그인 아님).

-- ① anon 이 lux_adm_*·lux_me 를 실행할 수 없는가 / authenticated 는 되는가 / lux_13 gate 함수는 둘 다 못 부르는가
select p.proname, pg_get_function_identity_arguments(p.oid) as args,
       has_function_privilege('anon', p.oid, 'execute')          as anon_x,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_x,
       p.prosecdef as secdef, p.proconfig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and (p.proname like 'lux\_adm\_%' or p.proname in ('lux_me', 'lux_srv_mode_set', 'lux_ledger_push', 'lux_ledger_get'))
 order by p.proname;
-- 기대: lux_adm_fauto·get·link·mode·push·shadow, lux_me → anon_x=f, auth_x=t, secdef=t, proconfig={search_path=""}
--       lux_srv_mode_set·lux_ledger_push·lux_ledger_get → anon_x=f, auth_x=f  (lux_18 뒤에는 이 세 줄이 없다)

-- ② lux_13 PIN·토큰 길이 사라졌는가 (모두 0 / null 이어야 한다)
select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'lux_login_srv')            as login_srv,
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'lux_view')                 as old_view,
       to_regclass('lux.srv_session')                                           as srv_session;
-- 기대: 0, 0, null

-- ③ member_link: RLS 켜짐 · 정책 0 · anon/authenticated 표 권한 없음 · 관리자 유일 색인
select c.relname, c.relrowsecurity as rls,
       (select count(*) from pg_policy p where p.polrelid = c.oid) as policies,
       (select count(*) from information_schema.role_table_grants g
         where g.table_schema = 'lux' and g.table_name = 'member_link'
           and g.grantee in ('anon', 'authenticated', 'PUBLIC'))       as open_grants,
       (select indexdef from pg_indexes where schemaname = 'lux' and indexname = 'member_link_one_adm') as one_adm
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'lux' and c.relname = 'member_link';
-- 기대: rls=t, policies=0, open_grants=0, one_adm 에 "WHERE adm"

-- ④ 관리자 두 줄 → 유일 위반 (되돌리는 트랜잭션) + adm_err: jwt 없음 'auth' / 연결 없는 가짜 sub 'adm'
--    session_replication_role=replica 로 auth.users 외래 키 검사만 잠깐 끈다(유일 색인은 그대로 검사). auth.users 에는 쓰지 않는다.
begin;
set local session_replication_role = replica;
do $$
declare had int; got int := 0;
begin
  select count(*) into had from lux.member_link where adm;
  begin
    insert into lux.member_link (user_id, member_id, adm, by)
    values ('00000000-0000-4000-8000-00000000a001', 990001, true, 'verify');
    got := got + 1;
  exception when unique_violation then null;
  end;
  begin
    insert into lux.member_link (user_id, member_id, adm, by)
    values ('00000000-0000-4000-8000-00000000a002', 990002, true, 'verify');
    got := got + 1;
  exception when unique_violation then null;
  end;
  if had + got > 1 then raise exception '④ 실패: 관리자 줄이 % 개 들어감', had + got; end if;
  raise notice '④ 통과: 관리자 줄 % 개(기존 %, 넣은 %)', had + got, had, got;
end $$;
select count(*) filter (where adm) as adm_rows from lux.member_link;          -- 기대: 1
set local session_replication_role = origin;
select lux.adm_err() as adm_err_nojwt;                                         -- 기대: 'auth'
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000b001","role":"authenticated","aal":"aal1"}', true);
select lux.adm_err() as adm_err_nolink, public.lux_me() as me_nolink;          -- 기대: 'adm', {ok:true, member:null, adm:false, …}
rollback;

-- ⑤ (lux_15) pulse 한 줄 · lux_pulse 는 anon 가능 · lux_view2·lux_rows 는 anon 불가 · 트리거
select (select count(*) from lux.pulse)                                        as pulse_rows,     -- 1
       public.lux_pulse()                                                      as pulse,          -- {ok,c,s,on,at,q,mq,now}
       has_function_privilege('anon', 'public.lux_pulse()', 'execute')         as pulse_anon,     -- t
       has_function_privilege('anon', 'public.lux_view2(text)', 'execute')     as view2_anon,     -- f
       has_function_privilege('authenticated', 'public.lux_view2(text)', 'execute') as view2_auth, -- t
       has_function_privilege('anon', 'public.lux_rows(text,bigint,integer)', 'execute') as rows_anon; -- f
select tgrelid::regclass as tbl, tgname, tgenabled
  from pg_trigger where tgname like 'pulse\_cv\_%' order by tgname;
-- 기대: lux.cmd pulse_cv_cmd · lux.fauto pulse_cv_fauto · lux.srv_mode pulse_cv_mode (3줄, tgenabled=O)

-- ⑥ (lux_16) cmd·semi_used 표 · lux_cmd_put 권한
select c.relname, c.relrowsecurity as rls,
       (select count(*) from pg_policy p where p.polrelid = c.oid) as policies
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'lux' and c.relname in ('cmd', 'semi_used') order by c.relname;
-- 기대: 2줄, rls=t, policies=0
select has_function_privilege('anon', 'public.lux_cmd_put(uuid,text,jsonb)', 'execute')          as cmd_anon,  -- f
       has_function_privilege('authenticated', 'public.lux_cmd_put(uuid,text,jsonb)', 'execute') as cmd_auth;  -- t
select indexname, indexdef from pg_indexes where schemaname = 'lux' and tablename = 'cmd' order by indexname;
-- 기대: cmd_mem_idx, cmd_pkey, cmd_req_key, cmd_wait_idx(WHERE st = 'wait')

-- ⑦ (lux_17) srv_mode 새 칸 · ledger_base · 합치기 함수 권한
select column_name, data_type, column_default from information_schema.columns
 where table_schema = 'lux' and table_name = 'srv_mode' and column_name in ('seq', 'merged_seq', 'push_at')
 order by column_name;
-- 기대: merged_seq bigint 0 · push_at timestamptz · seq bigint 0
select "on", at, seq, merged_seq, push_at from lux.srv_mode;                   -- 기대: 1줄, 반영 직후 seq=merged_seq=0
select to_regclass('lux.ledger_base') as ledger_base,
       has_function_privilege('anon', 'public.lux_merge_get()', 'execute')              as merge_get_anon,   -- f
       has_function_privilege('anon', 'public.lux_merge_done(bigint,bigint)', 'execute') as merge_done_anon,  -- f
       has_function_privilege('authenticated', 'public.lux_merge_get()', 'execute')     as merge_get_auth;   -- t

-- ⑧ lux 스키마 전체: 모든 표 RLS 켜짐·정책 0·anon/authenticated 권한 0, public lux_* security definer 함수는 search_path 고정
select c.relname, c.relrowsecurity as rls,
       (select count(*) from pg_policy p where p.polrelid = c.oid) as policies
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'lux' and c.relkind = 'r' and (not c.relrowsecurity or exists (select 1 from pg_policy p where p.polrelid = c.oid));
-- 기대: 0줄
select grantee, table_name, privilege_type from information_schema.role_table_grants
 where table_schema = 'lux' and grantee in ('anon', 'authenticated', 'PUBLIC');
-- 기대: 0줄
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.proconfig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('public', 'lux') and p.prosecdef and p.proname like any (array['lux%', 'me_id', 'adm_err', 'need_aal2', 'mode_json', 'pulse_cv'])
   and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'));
-- 기대: 0줄 (lux_02 의 lux.db_size·lux.cleanup 은 search_path=pg_catalog, public 이라 여기 안 나옴)

-- ⑨ 동작(되돌리는 트랜잭션): jwt 없음 → 'auth', 연결 없는 가짜 sub → 'member'/'adm'. 아무 줄도 쓰지 않고 거절돼야 한다
begin;
select public.lux_adm_mode(true)                                      as mode_nojwt,     -- {ok:false, err:'auth'}
       public.lux_merge_get()                                         as merge_nojwt,    -- {ok:false, err:'auth'}
       public.lux_view2(null)                                         as view2_nojwt,    -- {ok:false, err:'auth'}
       public.lux_cmd_put('00000000-0000-4000-8000-00000000c001', 'close', '{}') as cmd_nojwt;   -- {ok:false, err:'auth'}
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000b001","role":"authenticated","aal":"aal1"}', true);
select public.lux_adm_mode(false)                                     as mode_nolink,    -- {ok:false, err:'adm'}
       public.lux_view2(null)                                         as view2_nolink,   -- {ok:false, err:'member'}
       public.lux_rows('dec', 0, 5)                                   as rows_nolink,    -- {ok:false, err:'member'}
       public.lux_cmd_put('00000000-0000-4000-8000-00000000c001', 'close', '{}') as cmd_nolink;  -- {ok:false, err:'member'}
select count(*) as cmd_rows_test from lux.cmd where req = '00000000-0000-4000-8000-00000000c001';   -- 기대: 0
rollback;
-- 덧: lux_18 반영 뒤에는 Vault 이름을 읽는 SQL 함수가 cron_tick·archive_tick 둘뿐인지 본다
select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('public', 'lux') and p.prosrc like '%lux_runner_gate%' order by 1, 2;
-- 기대(lux_18 뒤): lux.archive_tick, lux.cron_tick 두 줄. (lux_18 전에는 lux.gate_ok·lux_srv_mode_set(lux_09 판이면) 도 보인다)
