-- _verify_join.sql — lux_27(구글 승인 대기) 넣은 뒤 확인. 총괄이 돌린다(도우미는 돌리지 않음). 계획서 §3-1 + 12-24 지시 6)·7).
--
-- 돌리는 법
--   · SQL 편집기(postgres): 파일 전체를 그대로. 마지막 select 한 줄(verify)이 결과 jsonb 하나. 끝은 rollback.
--   · execute_sql(마지막 문장 결과만 돌려줌): 맨 끝 'rollback;' 줄 때문에 결과가 비어 보이면, 'begin;' 과 'rollback;' 두 줄을 빼고 보낸다.
--     그래도 흔적은 남지 않는다 — 시험 쓰기는 모두 pg_temp.lux_vj() 안의 예외 블록(begin … exception) 안에서 하고,
--     끝에서 일부러 예외를 던져 그 블록 전체를 되돌린다(= 그 블록만의 rollback). 남는 것은 그 연결의 임시 함수(pg_temp)뿐, 연결이 끝나면 사라진다.
--     되돌린 뒤 '9_undo' 칸이 시험 줄이 0 인지 다시 센다.
--   · 시험 중 lux.ledger id 1·2 줄을 잠깐(수 ms) 잠근다 → 그동안 러너의 그 분 쓰기는 기다렸다가 ver 그대로 쓴다(값은 되돌려지므로 ver 변화 없음).
--   · 시험 사용자는 auth.users 에 예외 블록 안에서만 넣는다(가짜 메일 vj-?@example.invalid, 진짜 메일 아님). 관리자 시험은 지금 관리자 줄의
--     user_id 로 request.jwt.claims 를 흉내 낸다(서명 없음, 실제 로그인 아님. uid 는 출력하지 않음).
--   · 출력에는 메일 원문·토큰·텔레그램 글 내용을 넣지 않는다(개수·참거짓·오류 코드만).
--
-- 기대값(요약 — 'pass' 칸이 전부 true 여야 한다)
--   1_fn     : lux_join·lux_adm_join_list/ok/no·lux_me → anon=f, auth=t, secdef=t, cfg={search_path=""}
--   1_lux_fn : lux.mail_hint·lux.member_no → anon=f, auth=f
--   1_tbl    : join_req·join_log → rls=t, policies=0, open_grants=0 (anon/authenticated/PUBLIC)
--   2_nojwt  : 네 함수 모두 err 'auth'
--   3_ghost  : (auth.users 에 없는 uuid) lux_join 'bad', 관리자 함수 셋 'adm', 읽기·명령 함수 5개 'member', lux_me.member = null
--   4_A      : 같은 사용자 lux_join 두 번 → 둘 다 st 'wait', 첫째만 new=true, join_req 1줄, join_log ask 1줄
--              승인 전(wait) 사용자: 읽기·명령 함수 5개 'member', 관리자 함수 셋 'adm', lux_me.member = null
--   4_C      : provider 가 google 아님 → err 'provider', join_req 0줄
--   4_tg     : 이번 시험으로 tg_outbox 'join' 줄이 2 늘어남(24시간 안에 이미 9건 이상이면 상한 때문에 덜 늘 수 있음)
--   5_adm    : 관리자 목록 ok, 시험 두 줄 보임, email 칸 있음 / 승인(가) nn=next_gno → ok, member 1000+nn, no 'L'||lpad(nn,2)
--              장부 id 1: ver +1, members 끝에 한 줄만 더해짐(앞 줄 그대로), eng 같음 (id 2 있으면 members 만 같게)
--   5_grant  : (12-24 대표) 기본 지급 10,000 LUX — lux.tx 끝에 한 줄만(회사 0 → 1000+nn, addr=lux.luxt_addr, st done, 시험용 지급),
--              audit 맨 앞 두 줄("LUX 넣기 …", "시험 회원 추가 …") 뒤는 그대로, members·lux.tx·audit 말고 다른 칸 같음, 답 lux=10000
--              다른 사용자 같은 nn 승인 → 'id_used' / nn=100 → 'no_full' / 이미 승인된 A 다시 → 'done'
--              B 거절 → ok / 거절 뒤 B 의 lux_join → st 'no' / 거절 사용자: 읽기·명령 함수 5개 'member', lux_me.member = null
--              승인된 A: lux_join st 'linked', lux_me.member.no = 'L'||lpad(nn,2), code = 'L'||(1000+nn), lux_s_get ok + members 1줄(자기)
--   9_undo   : 되돌린 뒤 시험 사용자·join_req·member_link 줄 0, 장부 id 1 에 시험 회원 없음

begin;

-- 읽기·명령 함수(회원 몫 장부를 읽거나 cmd 에 넣는 것)를 지금 jwt 흉내로 불러 err 만 모은다. 시험 req uuid 는 아무 줄도 남지 않아야 한다
create or replace function pg_temp.lux_vj_deny()
returns jsonb language plpgsql as $d$
begin
  return jsonb_build_object(
    's_get', public.lux_s_get(null)->>'err',
    'hist',  public.lux_hist_get(null, 0)->>'err',
    'cmd',   public.lux_cmd_put('00000000-0000-4000-8000-00000000d0c1'::uuid, 'close', '{}'::jsonb)->>'err',
    'view2', public.lux_view2(null)->>'err',
    'rows',  public.lux_rows('dec', 0, 5)->>'err',
    'me_member_null', (public.lux_me()->'member') = 'null'::jsonb);
end $d$;

create or replace function pg_temp.lux_vj_claims(p_sub uuid, p_aal text)
returns void language plpgsql as $c$
begin
  perform set_config('request.jwt.claims',
    case when p_sub is null then '' else jsonb_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal)::text end, true);
end $c$;

create or replace function pg_temp.lux_vj()
returns jsonb language plpgsql as $vj$
declare
  gh  constant uuid := '00000000-0000-4000-8000-00000000d000';   -- auth.users 에 없는 uuid
  ua  constant uuid := '00000000-0000-4000-8000-00000000d001';   -- 시험 구글 사용자 A
  ub  constant uuid := '00000000-0000-4000-8000-00000000d002';   -- 시험 구글 사용자 B
  uc  constant uuid := '00000000-0000-4000-8000-00000000d003';   -- 시험 메일 가입 사용자 C(google 아님)
  ok_deny constant jsonb := '{"s_get":"member","hist":"member","cmd":"member","view2":"member","rows":"member","me_member_null":true}';
  res jsonb := '{}'; pass jsonb := '{}'; x jsonb; y jsonb; d jsonb;
  adm_uid uuid; nn int; tg0 int; tg1 int; bq boolean;
  v1 bigint; s1 jsonb; e1 jsonb; v2 bigint; s2 jsonb; e2 jsonb; has2 boolean;
  a1 record; a2 record;
begin
  -- ───── 1) 권한·표 (읽기만)
  select jsonb_object_agg(p.proname, jsonb_build_object(
           'anon', has_function_privilege('anon', p.oid, 'execute'),
           'auth', has_function_privilege('authenticated', p.oid, 'execute'),
           'secdef', p.prosecdef, 'cfg', p.proconfig)),
         count(*) = 5 and bool_and(not has_function_privilege('anon', p.oid, 'execute')
                                   and has_function_privilege('authenticated', p.oid, 'execute')
                                   and p.prosecdef and p.proconfig = array['search_path=""'])
    into x, bq
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('lux_join', 'lux_adm_join_list', 'lux_adm_join_ok', 'lux_adm_join_no', 'lux_me');
  res := res || jsonb_build_object('1_fn', x);
  pass := pass || jsonb_build_object('1_fn', coalesce(bq, false));

  select jsonb_object_agg(p.proname, jsonb_build_object(
           'anon', has_function_privilege('anon', p.oid, 'execute'),
           'auth', has_function_privilege('authenticated', p.oid, 'execute'))),
         count(*) = 2 and bool_and(not has_function_privilege('anon', p.oid, 'execute')
                                   and not has_function_privilege('authenticated', p.oid, 'execute'))
    into x, bq
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'lux' and p.proname in ('mail_hint', 'member_no');
  res := res || jsonb_build_object('1_lux_fn', x);
  pass := pass || jsonb_build_object('1_lux_fn', coalesce(bq, false));

  select jsonb_object_agg(c.relname, jsonb_build_object(
           'rls', c.relrowsecurity,
           'policies', (select count(*) from pg_policy p where p.polrelid = c.oid),
           'open_grants', (select count(*) from information_schema.role_table_grants g
                            where g.table_schema = 'lux' and g.table_name = c.relname
                              and g.grantee in ('anon', 'authenticated', 'PUBLIC')))),
         count(*) = 2 and bool_and(c.relrowsecurity
                                   and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
                                   and not exists (select 1 from information_schema.role_table_grants g
                                                    where g.table_schema = 'lux' and g.table_name = c.relname
                                                      and g.grantee in ('anon', 'authenticated', 'PUBLIC')))
    into x, bq
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'lux' and c.relname in ('join_req', 'join_log');
  res := res || jsonb_build_object('1_tbl', x);
  pass := pass || jsonb_build_object('1_tbl', coalesce(bq, false));

  -- ───── 2~5) 동작 — 이 블록 안의 쓰기는 끝에서 예외로 모두 되돌린다
  begin
    select l.user_id into adm_uid from lux.member_link l where l.adm and not l.off;
    -- 장부 줄을 먼저 잠가 시험 중 러너 쓰기와 섞이지 않게(비교가 정확해지도록)
    select l.ver, l.s, to_jsonb(l.eng) into v1, s1, e1 from lux.ledger l where l.id = 1 for update;
    select l.ver, l.s, to_jsonb(l.eng) into v2, s2, e2 from lux.ledger l where l.id = 2 for update; has2 := found;
    select count(*) into tg0 from lux.tg_outbox o where o.kind = 'join' and o.created_at > now() - interval '1 day';

    -- 2) jwt 없음
    perform pg_temp.lux_vj_claims(null, null);
    x := jsonb_build_object('join', public.lux_join()->>'err', 'list', public.lux_adm_join_list(true)->>'err',
                            'ok', public.lux_adm_join_ok(gh, 1, true, 'x')->>'err', 'no', public.lux_adm_join_no(gh)->>'err');
    res := res || jsonb_build_object('2_nojwt', x);
    pass := pass || jsonb_build_object('2_nojwt', x = '{"join":"auth","list":"auth","ok":"auth","no":"auth"}'::jsonb);

    -- 3) auth.users 에 없는 uuid
    perform pg_temp.lux_vj_claims(gh, 'aal1');
    x := jsonb_build_object('join', public.lux_join()->>'err', 'list', public.lux_adm_join_list(true)->>'err',
                            'ok', public.lux_adm_join_ok(gh, 1, true, 'x')->>'err', 'no', public.lux_adm_join_no(gh)->>'err');
    d := pg_temp.lux_vj_deny();
    res := res || jsonb_build_object('3_ghost', x || jsonb_build_object('deny', d));
    pass := pass || jsonb_build_object('3_ghost', x = '{"join":"bad","list":"adm","ok":"adm","no":"adm"}'::jsonb and d = ok_deny);

    -- 4) 시험 사용자 (이 블록 안에서만 존재)
    insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
      (ua, 'authenticated', 'authenticated', 'vj-a@example.invalid', '{"provider":"google","providers":["google"]}', '{"full_name":"검증 A"}', now(), now()),
      (ub, 'authenticated', 'authenticated', 'vj-b@example.invalid', '{"provider":"google","providers":["google"]}', '{"full_name":"검증 B"}', now(), now()),
      (uc, 'authenticated', 'authenticated', 'vj-c@example.invalid', '{"provider":"email","providers":["email"]}',  '{}', now(), now());

    -- 4_A: 같은 사용자 두 번 신청 → 한 줄
    perform pg_temp.lux_vj_claims(ua, 'aal1');
    x := public.lux_join();
    y := public.lux_join();
    d := pg_temp.lux_vj_deny();
    res := res || jsonb_build_object('4_A', jsonb_build_object(
      'j1_st', x->>'st', 'j1_new', x->'new', 'j1_hint_masked', position('…@' in coalesce(x->>'hint', '')) > 0,
      'j2_st', y->>'st', 'j2_new', y->'new',
      'req_rows', (select count(*) from lux.join_req j where j.user_id = ua),
      'log_ask',  (select count(*) from lux.join_log g where g.user_id = ua and g.act = 'ask'),
      'adm_list', public.lux_adm_join_list(true)->>'err', 'adm_ok', public.lux_adm_join_ok(ua, 1, true, 'x')->>'err',
      'adm_no', public.lux_adm_join_no(ua)->>'err', 'deny', d));
    pass := pass || jsonb_build_object('4_A',
      x->>'st' = 'wait' and (x->>'new')::boolean and y->>'st' = 'wait' and y->'new' is null
      and (res->'4_A'->>'req_rows')::int = 1 and (res->'4_A'->>'log_ask')::int = 1
      and (res->'4_A'->>'j1_hint_masked')::boolean
      and res->'4_A'->>'adm_list' = 'adm' and res->'4_A'->>'adm_ok' = 'adm' and res->'4_A'->>'adm_no' = 'adm'
      and d = ok_deny);

    -- 4_C: google 아님
    perform pg_temp.lux_vj_claims(uc, 'aal1');
    x := public.lux_join();
    res := res || jsonb_build_object('4_C', jsonb_build_object('err', x->>'err',
             'req_rows', (select count(*) from lux.join_req j where j.user_id = uc)));
    pass := pass || jsonb_build_object('4_C', x->>'err' = 'provider'
             and not exists (select 1 from lux.join_req j where j.user_id = uc));

    -- B 신청
    perform pg_temp.lux_vj_claims(ub, 'aal1');
    x := public.lux_join();
    select count(*) into tg1 from lux.tg_outbox o where o.kind = 'join' and o.created_at > now() - interval '1 day';
    res := res || jsonb_build_object('4_B_st', x->>'st', '4_tg', jsonb_build_object('before', tg0, 'added', tg1 - tg0));
    pass := pass || jsonb_build_object('4_B', x->>'st' = 'wait',
                                       '4_tg', tg1 - tg0 = least(2, greatest(10 - tg0, 0)));

    -- 5) 관리자
    if adm_uid is null then
      res := res || jsonb_build_object('5_adm', 'skip: 관리자 줄 없음');
      pass := pass || jsonb_build_object('5_adm', false);
    else
      perform pg_temp.lux_vj_claims(adm_uid, 'aal2');
      x := public.lux_adm_join_list(true);
      nn := (x->>'next_gno')::int;
      res := res || jsonb_build_object('5_list', jsonb_build_object(
        'ok', x->'ok', 'next_gno', nn,
        'test_rows', (select count(*) from jsonb_array_elements(coalesce(x->'rows', '[]')) r where r->>'uid' in (ua::text, ub::text)),
        'email_col', (select bool_and(r ? 'email') from jsonb_array_elements(coalesce(x->'rows', '[]')) r),
        'linked_n', jsonb_array_length(coalesce(x->'linked', '[]'))));
      pass := pass || jsonb_build_object('5_list', (x->>'ok')::boolean and nn between 1 and 99
        and (res->'5_list'->>'test_rows')::int = 2 and coalesce((res->'5_list'->>'email_col')::boolean, false));

      if nn between 1 and 99 then
        -- 승인 (가) A → 새 번호 nn
        y := public.lux_adm_join_ok(ua, nn, true, '검증A');
        select l.ver, l.s, to_jsonb(l.eng) as eng into a1 from lux.ledger l where l.id = 1;
        res := res || jsonb_build_object('5_ok_new', jsonb_build_object('ok', y->'ok', 'err', y->'err', 'member', y->'member', 'no', y->'no', 'how', y->'how'),
          '5_led1', jsonb_build_object(
            'ver_plus1', a1.ver = v1 + 1,
            'others_same', (a1.s - 'members' - 'lux' - 'audit') = (s1 - 'members' - 'lux' - 'audit')
                           and (a1.s->'lux') - 'tx' = (s1->'lux') - 'tx',
            'eng_same', a1.eng is not distinct from e1,
            'append_only', (a1.s->'members') = (coalesce(s1->'members', '[]') || jsonb_build_array(a1.s->'members'->-1)),
            'new_row', (a1.s->'members'->-1) - 'joined' - 'name',
            'grant_tx', (a1.s->'lux'->'tx'->-1) - 'day' - 'at' - 'id',
            'tx_append', (a1.s->'lux'->'tx') = (coalesce(s1->'lux'->'tx', '[]') || jsonb_build_array(a1.s->'lux'->'tx'->-1)),
            'audit2', jsonb_build_array(a1.s->'audit'->0->>'what', a1.s->'audit'->1->>'what'),
            'audit_rest', (a1.s->'audit') = jsonb_build_array(a1.s->'audit'->0, a1.s->'audit'->1) || coalesce(s1->'audit', '[]'),
            'lux_ret', y->'lux'));
        pass := pass || jsonb_build_object('5_ok_new',
          (y->>'ok')::boolean and (y->>'member')::int = 1000 + nn and y->>'no' = 'L' || lpad(nn::text, 2, '0') and y->>'lux' = '10000',
          '5_grant', (a1.s->'lux'->'tx') = (coalesce(s1->'lux'->'tx', '[]') || jsonb_build_array(a1.s->'lux'->'tx'->-1))
            and (a1.s->'lux'->'tx'->-1) - 'day' - 'at' - 'id'
                = jsonb_build_object('kind', 'in', 'from', 0, 'to', 1000 + nn, 'addr', lux.luxt_addr(1000 + nn), 'amt', 10000, 'st', 'done', 'memo', '시험용 지급')
            and (a1.s->'audit') = jsonb_build_array(a1.s->'audit'->0, a1.s->'audit'->1) || coalesce(s1->'audit', '[]')
            and a1.s->'audit'->0->>'what' like 'LUX 넣기: L' || (1000 + nn)::text || ' % 10,000 LUX (시험용 지급)'
            and a1.s->'audit'->1->>'what' like '시험 회원 추가: L' || (1000 + nn)::text || ' %',
          '5_led1', a1.ver = v1 + 1 and (a1.s - 'members' - 'lux' - 'audit') = (s1 - 'members' - 'lux' - 'audit')
            and (a1.s->'lux') - 'tx' = (s1->'lux') - 'tx' and a1.eng is not distinct from e1
            and (a1.s->'members') = (coalesce(s1->'members', '[]') || jsonb_build_array(a1.s->'members'->-1))
            and (a1.s->'members'->-1) - 'joined' - 'name'
                = jsonb_build_object('id', 1000 + nn, 'code', 'L' || (1000 + nn)::text, 'gno', 'L' || lpad(nn::text, 2, '0'),
                                     'off', false, 'adm', false));
        if has2 then
          select l.ver, l.s, to_jsonb(l.eng) as eng into a2 from lux.ledger l where l.id = 2;
          pass := pass || jsonb_build_object('5_led2', a2.ver = v2 + 1 and (a2.s - 'members') = (s2 - 'members')
            and a2.eng is not distinct from e2
            and (a2.s->'members') = (coalesce(s2->'members', '[]') || jsonb_build_array(a1.s->'members'->-1)));
        end if;

        -- 다른 사용자 같은 nn → id_used / 100 → no_full / 이미 승인된 A → done
        x := jsonb_build_object('same_nn', public.lux_adm_join_ok(ub, nn, true, '검증B')->>'err',
                                'nn100',   public.lux_adm_join_ok(ub, 100, true, 'x')->>'err',
                                'again_A', public.lux_adm_join_ok(ua, least(nn + 1, 99), true, 'x')->>'err');
        res := res || jsonb_build_object('5_guard', x);
        pass := pass || jsonb_build_object('5_guard', x = '{"same_nn":"id_used","nn100":"no_full","again_A":"done"}'::jsonb);

        -- 거절 B → B 다시 신청하면 st 'no', 그리고 여전히 장부 못 읽음
        y := public.lux_adm_join_no(ub);
        perform pg_temp.lux_vj_claims(ub, 'aal1');
        x := public.lux_join();
        d := pg_temp.lux_vj_deny();
        res := res || jsonb_build_object('5_no', jsonb_build_object('no_ok', y->'ok', 'rejoin_st', x->>'st', 'deny', d,
          'req_rows', (select count(*) from lux.join_req j where j.user_id = ub)));
        pass := pass || jsonb_build_object('5_no', (y->>'ok')::boolean and x->>'st' = 'no' and d = ok_deny
          and (res->'5_no'->>'req_rows')::int = 1);

        -- 승인된 A: linked, lux_me.no, lux_s_get 은 자기 줄 하나만
        perform pg_temp.lux_vj_claims(ua, 'aal1');
        x := public.lux_join();
        y := public.lux_me();
        d := public.lux_s_get(null);
        res := res || jsonb_build_object('5_A_after', jsonb_build_object(
          'join_st', x->>'st', 'me_no', y->'member'->>'no', 'me_code', y->'member'->>'code',
          's_get_ok', d->'ok', 's_get_err', d->'err',
          's_get_members', (select jsonb_agg(m->'id') from jsonb_array_elements(coalesce(d->'s'->'members', '[]')) m)));
        pass := pass || jsonb_build_object('5_A_after', x->>'st' = 'linked'
          and y->'member'->>'no' = 'L' || lpad(nn::text, 2, '0') and y->'member'->>'code' = 'L' || (1000 + nn)::text
          and (d->>'ok')::boolean and (d->'s'->'members') = jsonb_build_array(a1.s->'members'->-1));
      else
        pass := pass || jsonb_build_object('5_ok_new', false);
      end if;
    end if;

    raise exception using errcode = 'P0001', message = 'lux_vj_undo';
  exception when others then
    if sqlerrm <> 'lux_vj_undo' then
      res := res || jsonb_build_object('ERROR', sqlerrm, 'sqlstate', sqlstate);
      pass := pass || jsonb_build_object('no_error', false);
    end if;
  end;

  -- ───── 9) 되돌림 확인
  perform pg_temp.lux_vj_claims(null, null);
  x := jsonb_build_object(
    'users',   (select count(*) from auth.users u where u.id in (ua, ub, uc)),
    'req',     (select count(*) from lux.join_req j where j.user_id in (ua, ub, uc, gh)),
    'link',    (select count(*) from lux.member_link l where l.user_id in (ua, ub, uc, gh)),
    'cmd',     (select count(*) from lux.cmd c where c.req = '00000000-0000-4000-8000-00000000d0c1'::uuid),
    'led_test',(select count(*) from lux.ledger g, jsonb_array_elements(coalesce(g.s->'members', '[]')) m
                 where g.id in (1, 2) and m->>'name' in ('검증A', '검증B')));
  res := res || jsonb_build_object('9_undo', x);
  pass := pass || jsonb_build_object('9_undo', x = '{"users":0,"req":0,"link":0,"cmd":0,"led_test":0}'::jsonb);

  return jsonb_build_object('pass', pass,
                            'all_pass', not exists (select 1 from jsonb_each(pass) e where e.value is distinct from 'true'::jsonb),
                            'detail', res);
end $vj$;

select pg_temp.lux_vj() as verify;   -- ← 결과는 이 한 줄(jsonb). all_pass = true 여야 한다

rollback;
