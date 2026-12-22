-- lux_13 — 스위치를 켠 뒤 [선물] 화면이 서버 **진짜 장부(id 1)** 를 읽는 길 (작업 현황 47, 12·18·23시 묶음에만 적용)
--   주군 결정 2026-12-23: ① 전환 뒤 서버 장부 = id 1  ③ 갱신 60초·보일 때만·짧은 답, 서버 로그인(token)
--
--   1) lux.srv_session         — 서버 로그인 표(token 은 해시만 둔다, 12시간)
--   2) public.lux_login_srv    — 회원 번호 + 비밀번호 확인값 → token. 10분 5번·하루 20번 틀리면 막음
--   3) public.lux_view         — token 으로 그 회원 몫만. 스위치 켜짐이면 id 1, 꺼짐이면 {off:true}
--                                지난번 sig 와 같으면 {same:true} 짧은 답(전송량 줄이기)
--   4) public.lux_ledger_push  — 관리자(Vault 비밀값)만: 브라우저 장부를 id 1 로 올림. **스위치 꺼짐일 때만**
--                                이미 있으면 p_force=true + p_ver(지금 판) 가 맞아야 덮음. 덮기 전 옛 것을 ledger_snap 에 한 벌
--   5) public.lux_ledger_get   — 관리자만: id 1 판·시각(p_full=true 면 장부 통째) — 끌 때 비교·받아 오기용
--   6) public.lux_srv_mode_set — 다시 만듦: **켤 때 id 1 이 없으면 거절**(아무도 판정하지 않는 빈 시간을 막음)
--
--   지키는 것: 비밀번호 확인값·token 원문·다른 회원 몫은 내보내지 않는다. id 2(섀도)는 건드리지 않는다.
--             lux 스키마는 그대로 바깥에 드러내지 않는다(함수만 공개 키로 부름).
--
-- 되돌리기(이 순서로):
--   drop function if exists public.lux_view(text, text);
--   drop function if exists public.lux_login_srv(integer, text);
--   drop function if exists public.lux_ledger_push(text, jsonb, text, boolean, bigint);
--   drop function if exists public.lux_ledger_get(text, boolean);
--   drop table if exists lux.srv_session;
--   그리고 lux_09 파일의 lux_srv_mode_set 정의를 다시 실행(켤 때 id 1 검사 없는 옛 모양).
--   ※ id 1 장부 행은 회원 데이터라 되돌리기에서 지우지 않는다. 필요하면 주군 확인 뒤 따로.

create table if not exists lux.srv_session (
  tok_hash  text primary key,
  member_id integer not null,
  at        timestamptz not null default now(),
  exp       timestamptz not null
);
create index if not exists srv_session_exp_idx on lux.srv_session (exp);
alter table lux.srv_session enable row level security;
revoke all on lux.srv_session from anon, authenticated;

-- ───────────── 관리자 비밀값 확인 (공통) — 10분 5번 틀리면 막음
create or replace function lux.gate_ok(p_gate text, p_code text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare want text; nfail int;
begin
  if p_gate is null or length(p_gate) < 8 or length(p_gate) > 200 then return 'bad'; end if;
  select count(*) into nfail from lux.login_try t
   where t.code = p_code and t.ok = false and t.at > now() - interval '10 minutes';
  if nfail >= 5 then return 'locked'; end if;
  select decrypted_secret into want from vault.decrypted_secrets where name = 'lux_runner_gate';
  if want is null or want is distinct from p_gate then
    insert into lux.login_try (code, ok) values (p_code, false);
    return 'gate';
  end if;
  return null;
end $$;
revoke all on function lux.gate_ok(text, text) from public, anon, authenticated;

-- ───────────── 2) 서버 로그인
create or replace function public.lux_login_srv(p_member integer, p_hash text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s jsonb; m jsonb; want text; c text; n10 int; nday int; tok text; lid smallint;
begin
  if p_member is null or p_member <= 0 or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'err', 'bad');
  end if;
  c := 'srv:L' || lpad(p_member::text, 3, '0');
  select count(*) filter (where t.at > now() - interval '10 minutes'), count(*) into n10, nday
    from lux.login_try t where t.code = c and t.ok = false and t.at > now() - interval '1 day';
  if n10 >= 5 or nday >= 20 then return jsonb_build_object('ok', false, 'err', 'locked'); end if;

  -- 진짜 장부(id 1)가 있으면 그 비밀번호, 없으면 섀도(id 2) — 둘 다 PC 장부에서 온 사본
  select l.id, l.s into lid, s from lux.ledger l where l.id in (1, 2) order by l.id limit 1;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_ledger'); end if;
  select e into m from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) e
   where e->>'id' = p_member::text limit 1;
  want := coalesce(s->'pin'->>p_member::text,
                   encode(extensions.digest('lux:' || p_member::text || ':0000', 'sha256'), 'hex'));
  if m is null or want is distinct from p_hash or (m->>'off') = 'true' then
    insert into lux.login_try (code, ok) values (c, false);
    return jsonb_build_object('ok', false, 'err', 'pin');
  end if;

  delete from lux.srv_session where exp < now();
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into lux.srv_session (tok_hash, member_id, exp)
  values (encode(extensions.digest(tok, 'sha256'), 'hex'), p_member, now() + interval '12 hours');
  return jsonb_build_object('ok', true, 'tok', tok, 'exp', now() + interval '12 hours', 'led', lid,
                            'member', jsonb_build_object('id', p_member, 'code', m->>'code', 'name', m->>'name'));
end $$;

-- ───────────── 3) 회원 몫 읽기 (스위치 켜짐 → id 1)
create or replace function public.lux_view(p_tok text, p_sig text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare mid integer; s jsonb; ua timestamptz; v bigint; m jsonb; on_ boolean; mat timestamptz;
        body jsonb; sig text; ran timestamptz;
begin
  if p_tok is null or p_tok !~ '^[0-9a-f]{48}$' then return jsonb_build_object('ok', false, 'err', 'tok'); end if;
  select x.member_id into mid from lux.srv_session x
   where x.tok_hash = encode(extensions.digest(p_tok, 'sha256'), 'hex') and x.exp > now();
  if mid is null then return jsonb_build_object('ok', false, 'err', 'tok'); end if;

  select coalesce(sm."on", false), sm.at into on_, mat from lux.srv_mode sm where sm.id = 1;
  if not coalesce(on_, false) then return jsonb_build_object('ok', true, 'off', true, 'now', now()); end if;

  select l.s, l.updated_at, l.ver into s, ua, v from lux.ledger l where l.id = 1;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
  select e into m from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) e
   where e->>'id' = mid::text limit 1;
  if m is null then return jsonb_build_object('ok', false, 'err', 'tok'); end if;
  select max(r.at) into ran from lux.run_log r where r.at > now() - interval '1 hour';

  -- 판마다 바뀌는 칸(tickAt)은 빼고 만든다 → 바뀐 것이 없으면 sig 가 같다
  body := jsonb_build_object(
    'member', jsonb_build_object('id', mid, 'code', m->>'code', 'name', m->>'name'),
    'fut_on', s->'ex'->'cfg'->'futOn', 'max_lev', s->'ex'->'cfg'->'maxLev', 'fee_bp', s->'ex'->'cfg'->'futFeeBp',
    'fut_bal', (select coalesce(sum((e->>'amt')::numeric), 0) from jsonb_array_elements(coalesce(s->'ex'->'led', '[]'::jsonb)) e
                 where e->>'who' = mid::text and e->>'acct' = 'fut' and e->>'asset' = 'tUSDT'),
    'spot_bal', (select coalesce(sum((e->>'amt')::numeric), 0) from jsonb_array_elements(coalesce(s->'ex'->'led', '[]'::jsonb)) e
                 where e->>'who' = mid::text and e->>'acct' = 'spot' and e->>'asset' = 'tUSDT'),
    'pos', (select coalesce(jsonb_agg(q.p order by (q.p->>'id')::int desc), '[]'::jsonb)
              from (select p - 'tickAt' as p from jsonb_array_elements(coalesce(s->'ex'->'pos', '[]'::jsonb)) p
                     where p->>'who' = mid::text
                     order by (p->>'st' = 'open') desc, (p->>'id')::int desc limit 30) q),
    'fauto', (select jsonb_build_object('preset', f.preset, 'on', f."on", 'mg', f.mg, 'lev', f.lev,
                                        'tp', f.tp, 'sl', f.sl, 'at', f.updated_at)
                from lux.fauto f where f.member_id = mid::text),
    'dec', (select coalesce(jsonb_agg(jsonb_build_object('at', d.at, 'bar', d.bar_t, 'tf', d.tf, 'pre', d.preset,
                                        'act', d.act, 'side', d.side, 'src', d.src, 'why', d.why, 'pos', d.pos_id)
                                      order by d.id desc), '[]'::jsonb)
              from (select * from lux.decision d where d.ledger_id = 1 and d.member_id = mid::text
                     order by d.id desc limit 30) d));
  sig := md5(body::text);
  if p_sig is not null and p_sig = sig then
    return jsonb_build_object('ok', true, 'same', true, 'sig', sig, 'now', now(), 'at', ua, 'ver', v, 'ran', ran);
  end if;
  return body || jsonb_build_object('ok', true, 'sig', sig, 'now', now(), 'at', ua, 'ver', v, 'ran', ran,
                                    'mode_at', mat);
end $$;

-- ───────────── 4) 관리자: 브라우저 장부 → id 1
create or replace function public.lux_ledger_push(p_gate text, p_s jsonb, p_by text,
                                                  p_force boolean default false, p_ver bigint default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g text; on_ boolean; cur record; nv bigint;
begin
  g := lux.gate_ok(p_gate, 'ledpush');
  if g is not null then return jsonb_build_object('ok', false, 'err', g); end if;
  if p_s is null or jsonb_typeof(p_s) <> 'object' or (p_s->>'v') is distinct from '1'
     or jsonb_typeof(p_s->'members') <> 'array' or jsonb_typeof(p_s->'ex') <> 'object'
     or jsonb_typeof(p_s->'pin') <> 'object' or jsonb_typeof(p_s->'ex'->'led') <> 'array'
     or jsonb_typeof(p_s->'ex'->'pos') <> 'array' then
    return jsonb_build_object('ok', false, 'err', 'shape');
  end if;
  if octet_length(p_s::text) > 4000000 then return jsonb_build_object('ok', false, 'err', 'big'); end if;
  select coalesce(sm."on", false) into on_ from lux.srv_mode sm where sm.id = 1;
  if coalesce(on_, false) then return jsonb_build_object('ok', false, 'err', 'on'); end if;

  select l.ver, l.updated_at, l.s into cur from lux.ledger l where l.id = 1 for update;
  if not found then
    insert into lux.ledger (id, s, ver, updated_at) values (1, p_s, 1, now());
    nv := 1;
  else
    if not coalesce(p_force, false) or p_ver is distinct from cur.ver then
      return jsonb_build_object('ok', false, 'err', 'exists', 'ver', cur.ver, 'at', cur.updated_at);
    end if;
    insert into lux.ledger_snap (ledger_id, ver, s) values (1, cur.ver, cur.s);   -- 덮기 전 한 벌
    update lux.ledger set s = p_s, ver = ver + 1, updated_at = now() where id = 1 returning ver into nv;
  end if;
  insert into lux.srv_mode_log ("on", by)
  values (false, left('id1 올림 판 ' || nv || ' · ' || coalesce(nullif(trim(p_by), ''), '관리자'), 40));
  return jsonb_build_object('ok', true, 'ver', nv, 'bytes', octet_length(p_s::text));
end $$;

-- ───────────── 5) 관리자: id 1 보기
create or replace function public.lux_ledger_get(p_gate text, p_full boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g text; r record;
begin
  g := lux.gate_ok(p_gate, 'ledget');
  if g is not null then return jsonb_build_object('ok', false, 'err', g); end if;
  select l.ver, l.updated_at, l.s into r from lux.ledger l where l.id = 1;
  if not found then return jsonb_build_object('ok', true, 'none', true); end if;
  return jsonb_build_object('ok', true, 'ver', r.ver, 'at', r.updated_at, 'bytes', octet_length(r.s::text),
                            'saved', r.s->'saved', 'npos', jsonb_array_length(coalesce(r.s->'ex'->'pos', '[]'::jsonb)))
         || case when coalesce(p_full, false) then jsonb_build_object('s', r.s) else '{}'::jsonb end;
end $$;

-- ───────────── 6) 스위치: 켤 때 id 1 이 있어야 한다
create or replace function public.lux_srv_mode_set(p_on boolean, p_by text, p_gate text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g text; who text;
begin
  if p_on is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
  g := lux.gate_ok(p_gate, 'srvmode');
  if g is not null then return jsonb_build_object('ok', false, 'err', g); end if;
  if p_on and not exists (select 1 from lux.ledger l where l.id = 1) then
    return jsonb_build_object('ok', false, 'err', 'no_real');
  end if;
  who := left(coalesce(nullif(trim(p_by), ''), '관리자'), 40);
  update lux.srv_mode set "on" = p_on, at = now(), by = who where id = 1;
  insert into lux.srv_mode_log ("on", by) values (p_on, who);
  return public.lux_srv_mode_get();
end $$;

revoke all on function public.lux_login_srv(integer, text) from public;
revoke all on function public.lux_view(text, text) from public;
revoke all on function public.lux_ledger_push(text, jsonb, text, boolean, bigint) from public;
revoke all on function public.lux_ledger_get(text, boolean) from public;
revoke all on function public.lux_srv_mode_set(boolean, text, text) from public;
grant execute on function public.lux_login_srv(integer, text) to anon, authenticated, service_role;
grant execute on function public.lux_view(text, text) to anon, authenticated, service_role;
grant execute on function public.lux_ledger_push(text, jsonb, text, boolean, bigint) to anon, authenticated, service_role;
grant execute on function public.lux_ledger_get(text, boolean) to anon, authenticated, service_role;
grant execute on function public.lux_srv_mode_set(boolean, text, text) to anon, authenticated, service_role;
