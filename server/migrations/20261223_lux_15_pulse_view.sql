-- lux_15 — 판 번호(pulse) + 구글 회원용 서버 장부 보기(lux_view2) + 증분 줄(lux_rows)
--   계획서 E:\md\lux\20261223_서버장부_고침.md §3·§5·§11(lux_15)·§12. lux_14 뒤, 18시 묶음.
--
--   1) lux.pulse 한 줄 {cv, sv, vis}
--        cv: 트리거 lux.pulse_cv() 가 올린다 — lux.srv_mode·lux.fauto 바뀔 때(여기서), lux.cmd 바뀔 때(lux_16 에서 붙임)
--        sv: 러너가 올린다(writeLedgerTx 안에서 vis 가 다를 때, 신호로그를 넣거나 고칠 때 bumpSv)
--   2) public.lux_pulse()       — {ok,c,s,on,at,q,mq,now}. anon·authenticated(민감값 없음, 약 0.1KB)
--   3) public.lux_view2(p_sig)  — lux_13 lux_view 몸통 + auth(auth.uid()→lux.me_id()) + pos 에서 tickAt·ext 뺌
--                                  + cmds(최근 10: req,kind,st,res,at) + c,s. authenticated 만
--   4) public.lux_rows(kind, since, limit) — dec/exit: id>since, pos: ms>=since(open 포함), sig: since<0 이면 최근. authenticated 만
--
--   지키는 것: 다른 회원 몫·pin·토큰은 내보내지 않는다. 장부는 읽기만 한다.
--
-- 되돌리기(lux_16·17 을 먼저 되돌린 뒤):
--   drop function if exists public.lux_rows(text, bigint, integer);
--   drop function if exists public.lux_view2(text);
--   drop function if exists public.lux_pulse();
--   drop trigger if exists pulse_cv_mode on lux.srv_mode;
--   drop trigger if exists pulse_cv_fauto on lux.fauto;
--   drop function if exists lux.pulse_cv();
--   drop table if exists lux.pulse;          -- 판 번호 한 줄뿐(회원 기록 아님)

-- ───────────── 1) pulse
create table if not exists lux.pulse (
  id smallint primary key default 1 check (id = 1),
  cv bigint not null default 0,
  sv bigint not null default 0,
  vis text,
  at timestamptz default now()
);
insert into lux.pulse (id) values (1) on conflict (id) do nothing;
alter table lux.pulse enable row level security;
revoke all on lux.pulse from public, anon, authenticated;
grant select, insert, update, delete on lux.pulse to service_role;

-- 문장마다 한 번(for each statement) — 러너가 여러 줄을 한 문장으로 바꿔도 cv 는 1 만 오른다
create or replace function lux.pulse_cv()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update lux.pulse set cv = cv + 1, at = now() where id = 1;
  return null;
end $$;
revoke all on function lux.pulse_cv() from public, anon, authenticated;

drop trigger if exists pulse_cv_mode on lux.srv_mode;
create trigger pulse_cv_mode after insert or update on lux.srv_mode
  for each statement execute function lux.pulse_cv();
drop trigger if exists pulse_cv_fauto on lux.fauto;
create trigger pulse_cv_fauto after insert or update on lux.fauto
  for each statement execute function lux.pulse_cv();
-- lux.cmd 트리거는 lux_16 에서 붙인다(표가 아직 없다)

-- ───────────── 2) lux_pulse — q·mq 는 lux_17 칸(seq·merged_seq). 없으면 0 (to_jsonb 로 읽어 lux_17 전후 모두 돈다)
create or replace function public.lux_pulse()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true,
    'c', coalesce((select p.cv from lux.pulse p where p.id = 1), 0),
    's', coalesce((select p.sv from lux.pulse p where p.id = 1), 0),
    'on', coalesce((select m."on" from lux.srv_mode m where m.id = 1), false),
    'at', (select m.at from lux.srv_mode m where m.id = 1),
    'q',  coalesce((select (to_jsonb(m)->>'seq')::bigint from lux.srv_mode m where m.id = 1), 0),
    'mq', coalesce((select (to_jsonb(m)->>'merged_seq')::bigint from lux.srv_mode m where m.id = 1), 0),
    'now', now())
$$;

-- ───────────── 3) lux_view2 — 그 회원 몫만. 스위치 켜짐이면 id 1, 꺼짐이면 {off:true}
--   sig 는 판마다 바뀌는 칸(pos.tickAt·pos.ext)을 뺀 몸통의 md5. 같으면 {same:true} 짧은 답
create or replace function public.lux_view2(p_sig text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare mid integer; s jsonb; ua timestamptz; v bigint; m jsonb; on_ boolean; mat timestamptz;
        body jsonb; sig text; ran timestamptz; cv_ bigint; sv_ bigint; cmds jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'err', 'auth'); end if;
  mid := lux.me_id();
  if mid is null then return jsonb_build_object('ok', false, 'err', 'member'); end if;
  if lux.need_aal2() then return jsonb_build_object('ok', false, 'err', 'aal2'); end if;

  select p.cv, p.sv into cv_, sv_ from lux.pulse p where p.id = 1;
  select coalesce(sm."on", false), sm.at into on_, mat from lux.srv_mode sm where sm.id = 1;
  if not coalesce(on_, false) then
    return jsonb_build_object('ok', true, 'off', true, 'now', now(), 'mode_at', mat, 'c', cv_, 's', sv_);
  end if;

  select l.s, l.updated_at, l.ver into s, ua, v from lux.ledger l where l.id = 1;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
  select e into m from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) e
   where e->>'id' = mid::text limit 1;
  if m is null then return jsonb_build_object('ok', false, 'err', 'member'); end if;
  select max(r.at) into ran from lux.run_log r where r.at > now() - interval '1 hour';

  -- 명령 결과(lux_16 의 lux.cmd). 표가 아직 없으면 빈 목록
  if to_regclass('lux.cmd') is not null then
    select coalesce(jsonb_agg(jsonb_build_object('req', c.req, 'kind', c.kind, 'st', c.st, 'res', c.res, 'at', c.at)
                              order by c.id desc), '[]'::jsonb)
      into cmds
      from (select x.id, x.req, x.kind, x.st, x.res, x.at from lux.cmd x
             where x.member_id = mid order by x.id desc limit 10) c;
  end if;

  body := jsonb_build_object(
    'member', jsonb_build_object('id', mid, 'code', m->>'code', 'name', m->>'name'),
    'fut_on', s->'ex'->'cfg'->'futOn', 'max_lev', s->'ex'->'cfg'->'maxLev', 'fee_bp', s->'ex'->'cfg'->'futFeeBp',
    'fut_bal', (select coalesce(sum((e->>'amt')::numeric), 0) from jsonb_array_elements(coalesce(s->'ex'->'led', '[]'::jsonb)) e
                 where e->>'who' = mid::text and e->>'acct' = 'fut' and e->>'asset' = 'tUSDT'),
    'spot_bal', (select coalesce(sum((e->>'amt')::numeric), 0) from jsonb_array_elements(coalesce(s->'ex'->'led', '[]'::jsonb)) e
                 where e->>'who' = mid::text and e->>'acct' = 'spot' and e->>'asset' = 'tUSDT'),
    'pos', (select coalesce(jsonb_agg(q.p order by (q.p->>'id')::int desc), '[]'::jsonb)
              from (select p - 'tickAt' - 'ext' as p from jsonb_array_elements(coalesce(s->'ex'->'pos', '[]'::jsonb)) p
                     where p->>'who' = mid::text
                     order by (p->>'st' = 'open') desc, (p->>'id')::int desc limit 30) q),
    'fauto', (select jsonb_build_object('preset', f.preset, 'on', f."on", 'mg', f.mg, 'lev', f.lev,
                                        'tp', f.tp, 'sl', f.sl, 'at', f.updated_at)
                from lux.fauto f where f.member_id = mid::text),
    'dec', (select coalesce(jsonb_agg(jsonb_build_object('at', d.at, 'bar', d.bar_t, 'tf', d.tf, 'pre', d.preset,
                                        'act', d.act, 'side', d.side, 'src', d.src, 'why', d.why, 'pos', d.pos_id)
                                      order by d.id desc), '[]'::jsonb)
              from (select * from lux.decision d where d.ledger_id = 1 and d.member_id = mid::text
                     order by d.id desc limit 30) d),
    'cmds', cmds);
  sig := md5(body::text);
  if p_sig is not null and p_sig = sig then
    return jsonb_build_object('ok', true, 'same', true, 'sig', sig, 'now', now(), 'at', ua, 'ver', v, 'ran', ran,
                              'c', cv_, 's', sv_);
  end if;
  return body || jsonb_build_object('ok', true, 'sig', sig, 'now', now(), 'at', ua, 'ver', v, 'ran', ran,
                                    'mode_at', mat, 'c', cv_, 's', sv_);
end $$;

-- ───────────── 4) lux_rows — 증분 줄. since<=0(sig 는 <0)이면 최근 limit 개. 돌려주는 줄은 오름차순, next 는 다음 since
create or replace function public.lux_rows(p_kind text, p_since bigint, p_limit integer default 200)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare mid integer; lim integer; since bigint; r jsonb; nx bigint; s jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'err', 'auth'); end if;
  mid := lux.me_id();
  if mid is null then return jsonb_build_object('ok', false, 'err', 'member'); end if;
  if lux.need_aal2() then return jsonb_build_object('ok', false, 'err', 'aal2'); end if;
  lim := least(greatest(coalesce(p_limit, 200), 1), 200);
  since := coalesce(p_since, 0);

  if p_kind = 'dec' then
    select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'at', d.at, 'bar', d.bar_t, 'tf', d.tf, 'pre', d.preset,
             'act', d.act, 'side', d.side, 'src', d.src, 'why', d.why, 'age', d.age, 'el', d.el, 'mg', d.mg,
             'blk', d.blk, 'pos', d.pos_id, 'note', d.note) order by d.id), '[]'::jsonb), max(d.id)
      into r, nx
      from (select * from lux.decision x
             where x.ledger_id = 1 and x.member_id = mid::text and (since <= 0 or x.id > since)
             order by case when since <= 0 then -x.id else x.id end limit lim) d;

  elsif p_kind = 'exit' then
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'pos', x.pos_id, 'src', x.src, 'why', x.why, 'px', x.px,
             'pnl', x.pnl, 'fee', x.fee, 'side', x.side, 'ep', x.ep, 'qty', x.qty, 'margin', x.margin, 'at', x.at)
             order by x.id), '[]'::jsonb), max(x.id)
      into r, nx
      from (select * from lux.exit_log y
             where y.ledger_id = 1 and y.member_id = mid::text and (since <= 0 or y.id > since)
             order by case when since <= 0 then -y.id else y.id end limit lim) x;

  elsif p_kind = 'pos' then
    -- ms = 진입 atMs 와 청산 closedAt 가운데 큰 값. 열린 포지션은 since 와 상관없이 늘 넣는다
    select l.s into s from lux.ledger l where l.id = 1;
    if s is null then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
    select coalesce(jsonb_agg(q.p order by q.ms, (q.p->>'id')::int), '[]'::jsonb), max(q.ms)
      into r, nx
      from (select w.p, w.ms from (
              select p - 'tickAt' - 'ext' as p,
                     greatest(coalesce((p->>'atMs')::numeric, 0), coalesce((p->>'closedAt')::numeric, 0))::bigint as ms
                from jsonb_array_elements(coalesce(s->'ex'->'pos', '[]'::jsonb)) p
               where p->>'who' = mid::text) w
             where w.p->>'st' = 'open' or since <= 0 or w.ms >= since
             order by (w.p->>'st' = 'open') desc, case when since <= 0 then -w.ms else w.ms end
             limit lim) q;

  elsif p_kind = 'sig' then
    -- 신호로그는 회원 구분이 없는 공용 표. since<0 이면 최근, 아니면 bar_t>=since(나중에 채워지는 r15·r60·r240 을 다시 받으려고 >=)
    lim := least(lim, 100);
    select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'bar_t', g.bar_t, 'tf', g.tf, 'preset', g.preset,
             'side', g.side, 'px', g.px, 'mg', g.mg, 'blk', g.blk, 'ok', g.ok,
             'r15', g.r15, 'r60', g.r60, 'r240', g.r240, 'mfe', g.mfe, 'mae', g.mae)
             order by g.bar_t, g.id), '[]'::jsonb), max(g.bar_t)
      into r, nx
      from (select * from lux.sig_log z
             where since < 0 or z.bar_t >= since
             order by case when since < 0 then -z.bar_t else z.bar_t end, z.id limit lim) g;

  else
    return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'kind');
  end if;

  return jsonb_build_object('ok', true, 'kind', p_kind, 'rows', r, 'next', coalesce(nx, since), 'now', now());
end $$;

revoke all on function public.lux_pulse() from public;
revoke all on function public.lux_view2(text) from public, anon;
revoke all on function public.lux_rows(text, bigint, integer) from public, anon;
grant execute on function public.lux_pulse() to anon, authenticated, service_role;
grant execute on function public.lux_view2(text) to authenticated, service_role;
grant execute on function public.lux_rows(text, bigint, integer) to authenticated, service_role;
