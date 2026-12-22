-- lux_17 — 스위치 틈 막기(seq·merged_seq·push_at) + 합치기 기준(ledger_base) + 합치기 함수
--   계획서 E:\md\lux\20261223_서버장부_고침.md §6·§7·§11(lux_17)·§12. lux_16 뒤, 18시 묶음.
--   스위치 켜기는 이 파일과 러너 v20 이 함께 올라가고 e2e·실제 화면 확인 뒤 주군이 직접 한다.
--
--   1) lux.srv_mode 에 seq·merged_seq·push_at 칸
--   2) lux.ledger_base(seq) — 켤 때 id 1 한 벌(합치기 기준 base)
--   3) public.lux_adm_mode(p_on) — 다시 만듦(§6)
--        켜기: merged_seq=seq(합치기 끝) · id 1 있음 · push_at>at(마지막 끔 뒤에 올림) 셋 다 지켜야 함
--              켜면 seq+1, at=now, 그 순간 id 1 을 ledger_base(새 seq)에 한 벌
--        끄기: seq+1, on=false, at=now → ok_at = at+90초(러너 잠금 70초+여유). ok_at 은 lux.mode_json 이 계산
--        켜기 직후 판정을 막는 GRACE(5분)는 러너(pickLedger)와 lux_cmd_put 쪽에 있다
--   4) public.lux_adm_push — 다시 만듦: lux_14 규칙 + push_at=now() 기록 + 합치기 전(mq<q)이면 'merge' 로 거절
--   5) public.lux_merge_get()  — 관리자, 꺼짐·ok_at 지남·mq<q 일 때 {seq, base, server, srv_ver}
--   6) public.lux_merge_done(p_seq, p_srv_ver) — id 1 ver 가 같아야 merged_seq=seq
--
-- 되돌리기(이 순서로):
--   drop function if exists public.lux_merge_done(bigint, bigint);
--   drop function if exists public.lux_merge_get();
--   20261223_lux_14_auth.sql 의 5) lux_adm_mode · 6) lux_adm_push 정의와 그 grant/revoke 줄을 다시 실행(켜기 'not_ready' 판).
--   alter table if exists lux.ledger_base rename to ledger_base_old_20261223;   -- 장부 사본: 지우지 않고 보관. drop 은 주군 확인 뒤
--   srv_mode 의 seq·merged_seq·push_at 칸은 남겨 두어도 된다(lux.mode_json·lux_pulse 는 to_jsonb 로 읽어 칸이 있든 없든 돈다).
--     꼭 지우려면: alter table lux.srv_mode drop column if exists push_at, drop column if exists merged_seq, drop column if exists seq;

-- ───────────── 1) srv_mode 칸
alter table lux.srv_mode
  add column if not exists seq bigint not null default 0,
  add column if not exists merged_seq bigint not null default 0,
  add column if not exists push_at timestamptz;

-- ───────────── 2) ledger_base
create table if not exists lux.ledger_base (
  seq bigint primary key,
  s   jsonb not null,
  ver bigint not null,
  at  timestamptz default now()
);
alter table lux.ledger_base enable row level security;
revoke all on lux.ledger_base from public, anon, authenticated;
grant select, insert, update, delete on lux.ledger_base to service_role;

-- ───────────── 3) lux_adm_mode
create or replace function public.lux_adm_mode(p_on boolean)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; m record; l1 record; nq bigint; who text;
begin
  if p_on is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  select x."on", x.at, x.seq, x.merged_seq, x.push_at into m from lux.srv_mode x where x.id = 1 for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_mode'); end if;
  if m."on" = p_on then return jsonb_build_object('ok', true, 'same', true) || lux.mode_json(); end if;   -- 같은 상태: seq 안 올림
  who := left('adm L' || lpad(coalesce(lux.me_id()::text, '?'), 3, '0'), 40);

  if p_on then
    if m.merged_seq <> m.seq then
      return jsonb_build_object('ok', false, 'err', 'merge', 'q', m.seq, 'mq', m.merged_seq);
    end if;
    select x.s, x.ver into l1 from lux.ledger x where x.id = 1 for share;
    if not found then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
    if m.push_at is null or m.push_at <= m.at then
      return jsonb_build_object('ok', false, 'err', 'no_push', 'push_at', m.push_at, 'at', m.at);
    end if;
    update lux.srv_mode set "on" = true, at = now(), by = who, seq = seq + 1 where id = 1 returning seq into nq;
    insert into lux.ledger_base (seq, s, ver) values (nq, l1.s, l1.ver);   -- 합치기 기준 한 벌(같은 seq 가 있으면 오류로 통째 취소)
  else
    update lux.srv_mode set "on" = false, at = now(), by = who, seq = seq + 1 where id = 1;
  end if;
  insert into lux.srv_mode_log ("on", by) values (p_on, who);
  return jsonb_build_object('ok', true) || lux.mode_json();
end $$;

-- ───────────── 4) lux_adm_push (lux_14 판 + push_at + 합치기 전 거절)
create or replace function public.lux_adm_push(p_s jsonb, p_force boolean default false, p_ver bigint default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; m record; cur record; nv bigint; who text;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_s is null or jsonb_typeof(p_s) <> 'object' or (p_s->>'v') is distinct from '1'
     or jsonb_typeof(p_s->'members') is distinct from 'array' or jsonb_typeof(p_s->'ex') is distinct from 'object'
     or jsonb_typeof(p_s->'pin') is distinct from 'object' or jsonb_typeof(p_s->'ex'->'led') is distinct from 'array'
     or jsonb_typeof(p_s->'ex'->'pos') is distinct from 'array' then
    return jsonb_build_object('ok', false, 'err', 'shape');
  end if;
  if octet_length(p_s::text) > 4000000 then return jsonb_build_object('ok', false, 'err', 'big'); end if;
  select x."on", x.seq, x.merged_seq into m from lux.srv_mode x where x.id = 1 for update;
  if coalesce(m."on", false) then return jsonb_build_object('ok', false, 'err', 'on'); end if;
  -- 켜져 있던 동안 서버가 바꾼 id 1 을 합치기 전에 덮으면 그 몫이 사라진다 → 합치기 먼저
  if coalesce(m.merged_seq, 0) < coalesce(m.seq, 0) then
    return jsonb_build_object('ok', false, 'err', 'merge', 'q', m.seq, 'mq', m.merged_seq);
  end if;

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
  update lux.srv_mode set push_at = now() where id = 1;
  who := left('adm L' || lpad(coalesce(lux.me_id()::text, '?'), 3, '0'), 20);
  insert into lux.srv_mode_log ("on", by) values (false, left('id1 올림 판 ' || nv || ' · ' || who, 40));
  return jsonb_build_object('ok', true, 'ver', nv, 'bytes', octet_length(p_s::text), 'push_at', now());
end $$;

-- ───────────── 5) lux_merge_get
create or replace function public.lux_merge_get()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e text; m record; b record; l1 record;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  select x."on", x.at, x.seq, x.merged_seq into m from lux.srv_mode x where x.id = 1;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_mode'); end if;
  if m."on" then return jsonb_build_object('ok', false, 'err', 'on'); end if;
  if now() < m.at + interval '90 seconds' then
    return jsonb_build_object('ok', false, 'err', 'wait',
                              'left', ceil(extract(epoch from (m.at + interval '90 seconds' - now())) * 1000)::bigint);
  end if;
  if m.merged_seq >= m.seq then return jsonb_build_object('ok', false, 'err', 'none', 'q', m.seq, 'mq', m.merged_seq); end if;
  -- 기준: 마지막 합치기 뒤에 켜면서 둔 한 벌
  select x.seq, x.s, x.ver, x.at into b from lux.ledger_base x
   where x.seq <= m.seq and x.seq > m.merged_seq order by x.seq desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_base'); end if;
  select x.s, x.ver into l1 from lux.ledger x where x.id = 1;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
  return jsonb_build_object('ok', true, 'seq', m.seq, 'mq', m.merged_seq,
                            'base_seq', b.seq, 'base_ver', b.ver, 'base_at', b.at, 'base', b.s,
                            'server', l1.s, 'srv_ver', l1.ver, 'now', now());
end $$;

-- ───────────── 6) lux_merge_done
create or replace function public.lux_merge_done(p_seq bigint, p_srv_ver bigint)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e text; m record; v bigint; who text;
begin
  e := lux.adm_err();
  if e is not null then return jsonb_build_object('ok', false, 'err', e); end if;
  if p_seq is null or p_srv_ver is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
  select x."on", x.at, x.seq, x.merged_seq into m from lux.srv_mode x where x.id = 1 for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'no_mode'); end if;
  if m."on" then return jsonb_build_object('ok', false, 'err', 'on'); end if;
  if now() < m.at + interval '90 seconds' then return jsonb_build_object('ok', false, 'err', 'wait'); end if;
  if p_seq <> m.seq then return jsonb_build_object('ok', false, 'err', 'seq', 'q', m.seq); end if;
  if m.merged_seq >= m.seq then return jsonb_build_object('ok', true, 'same', true) || lux.mode_json(); end if;
  select x.ver into v from lux.ledger x where x.id = 1 for share;
  if v is distinct from p_srv_ver then return jsonb_build_object('ok', false, 'err', 'ver', 'ver', v); end if;
  update lux.srv_mode set merged_seq = seq where id = 1;
  who := left('adm L' || lpad(coalesce(lux.me_id()::text, '?'), 3, '0'), 20);
  insert into lux.srv_mode_log ("on", by) values (false, left('합침 seq ' || m.seq || ' · ' || who, 40));
  return jsonb_build_object('ok', true) || lux.mode_json();
end $$;

revoke all on function public.lux_adm_mode(boolean) from public, anon;
revoke all on function public.lux_adm_push(jsonb, boolean, bigint) from public, anon;
revoke all on function public.lux_merge_get() from public, anon;
revoke all on function public.lux_merge_done(bigint, bigint) from public, anon;
grant execute on function public.lux_adm_mode(boolean) to authenticated, service_role;
grant execute on function public.lux_adm_push(jsonb, boolean, bigint) to authenticated, service_role;
grant execute on function public.lux_merge_get() to authenticated, service_role;
grant execute on function public.lux_merge_done(bigint, bigint) to authenticated, service_role;
