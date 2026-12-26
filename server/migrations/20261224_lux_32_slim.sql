-- lux_32 — 서버에서 나눠 받기 1단계(게시판 2389). 설계·측정 E:\md\lux\20261224_서버나눠받기_분석.md, 1단계 기록 E:\md\lux\20261224_서버나눠받기_1단계.md
--   화면이 열 때마다 장부 전체(lux_s_get)와 이력 전체(lux_hist_get)를 받던 것을 둘로 나눈다.
--   1) lux.hist_sum 표 + lux.ledger_hist 넣기 트리거 — 이력 쪽 건수·합계를 넣을 때 미리 더한다(기존 이력으로 처음 채움)
--   2) public.lux_s_head(p_sig) — 잔고(더한 줄)·열린 포지션·봇 상태·최근 몇 건·건수와 합계. 로그인 회원 몫만
--   3) public.lux_s_rows(p_kind, p_bot, p_before, p_after, p_limit, p_since) — 이력을 번호 기준으로 나눠 받기
--        kind: fill·trade·fpos·xfer·conv·tx (wallet 한 목록은 다음 단계)
--   4) [따로] public.lux_s_get 지문에서 열린 선물 포지션 tickAt·ext 를 뺀다(lux_29 의 sig 줄만 바뀜, 아래 5장)
--      러너·끄기 합치기(lux_merge_get)·이력 표 넣기·지우기 막음(lux_20)은 그대로. 장부 크기가 아주 크면(A: 장부 안 체결 5,000) head 도 무겁다 — 이력 옮기기(LUX_ARC) 켬이 전제
--   지키는 것: 회원 번호는 토큰으로만 정한다(인자로 받지 않음). 남의 봇 번호는 err 'bad'. 다른 회원 몫은 내보내지 않는다.
--             장부(lux.ledger)·이력(lux.ledger_hist) 자료는 읽기만 한다. hist_sum 은 계산값이라 지워도 된다.
--   올리는 순서: 이 파일 하나(head·rows·hist_sum 을 함께). 화면은 새 함수가 없으면(404) 지금 길(lux_s_get+lux_hist_get)로 돈다.
--   두 번 넣어도 된다(hist_sum 은 지우고 다시 채움). 되돌리기: 20261224_lux_32_rollback.sql

begin;

-- ───────────── 1) 미리 더한 이력 합계 표
create table if not exists lux.hist_sum (
  ledger_id int     not null,
  seq       int     not null,
  who       text    not null,              -- 회원 번호 글자. bt(체결)는 '' (봇 번호로 회원이 정해짐). '!' + bot -1 = 트리거 실패 표시
  bot       int     not null default 0,    -- bt·돌려받음(ret) 줄은 봇 번호, 나머지 0
  fills     bigint  not null default 0,
  sells     bigint  not null default 0,
  wins      bigint  not null default 0,
  realized  numeric not null default 0,
  fee_u     numeric not null default 0,
  fee_sat   numeric not null default 0,
  ret       numeric not null default 0,
  fut_n     bigint  not null default 0,
  fut_net   numeric not null default 0,
  xfer_n    bigint  not null default 0,
  conv_n    bigint  not null default 0,
  primary key (ledger_id, seq, who, bot)
);
comment on table lux.hist_sum is '이력 표(lux.ledger_hist) 건수·합계를 넣을 때 미리 더한 값(lux_32). 계산값 — 지워도 다시 채울 수 있다.';
-- RLS 켜고 정책은 두지 않는다(lux_01·lux_31 과 같다). service_role 만. head 는 security definer 로 읽는다
alter table lux.hist_sum enable row level security;
revoke all on lux.hist_sum from public, anon, authenticated;
grant select, insert, update, delete on lux.hist_sum to service_role;

-- 이력 한 줄이 더하는 값. 더할 것이 없으면 who = null.
-- 규칙은 엔진(lux_engine.js botView)·화면(bot.html 선물 이력·이체 건수)과 같다. 이월 줄(arc 칸)은 세지 않는다
create or replace function lux.hist_sum_row(p_part text, i jsonb,
  out who text, out bot int, out fills bigint, out sells bigint, out wins bigint, out realized numeric, out fee_u numeric, out fee_sat numeric,
  out ret numeric, out fut_n bigint, out fut_net numeric, out xfer_n bigint, out conv_n bigint)
language plpgsql immutable set search_path = '' as $$
begin
  bot := 0; fills := 0; sells := 0; wins := 0; realized := 0; fee_u := 0; fee_sat := 0; ret := 0; fut_n := 0; fut_net := 0; xfer_n := 0; conv_n := 0;
  if p_part = 'bt' then
    who := ''; bot := (i->>'bot')::int; fills := 1;
    if i->>'side' = 'sell' then
      sells := 1; realized := coalesce((i->>'usdt')::numeric, 0) - coalesce((i->>'cost')::numeric, 0);
      wins := case when realized > 0 then 1 else 0 end;
      if i->>'feeAsset' = 'tUSDT' then fee_u := coalesce((i->>'fee')::numeric, 0); end if;
    else
      fee_sat := coalesce((i->>'fee')::numeric, 0);
    end if;
  elsif p_part = 'pos' then
    who := i->>'who';
    if coalesce(i->>'st', '') <> 'open' then
      fut_n := 1; fut_net := coalesce((i->>'pnl')::numeric, 0) - coalesce((i->>'feeIn')::numeric, 0) - coalesce((i->>'feeOut')::numeric, 0);
    end if;
  elsif p_part = 'led' then
    if i ? 'arc' then who := null; return; end if;
    if i->>'kind' = 'xfer' and (i->>'amt')::numeric < 0 then who := i->>'who'; xfer_n := 1;
    elsif i->>'acct' = 'bot' and i->>'kind' = 'botx' and i->>'asset' = 'tUSDT' and (i->>'amt')::numeric < 0 then
      who := i->>'who'; bot := (i->>'bot')::int; ret := -(i->>'amt')::numeric;
    else who := null; end if;
  elsif p_part = 'conv' then
    who := i->>'who'; conv_n := 1;
  else
    who := null;
  end if;
exception when others then
  -- 모양이 어긋난 줄(봇 번호가 숫자가 아님 등): 세지 않고 '!' 표시만 낸다 → head 가 표시를 보고 sum.exact
  who := '!'; bot := -1; fills := 0; sells := 0; wins := 0; realized := 0; fee_u := 0; fee_sat := 0; ret := 0; fut_n := 0; fut_net := 0; xfer_n := 0; conv_n := 0;
end $$;
revoke all on function lux.hist_sum_row(text, jsonb) from public, anon, authenticated;

-- 넣기 트리거: 단순 더하기만. 어떤 까닭으로든 실패하면 이력 넣기(러너 이력 옮기기)는 막지 않고
-- '!' 표시 줄만 남긴다 → head 가 그 차례는 미리 더한 값을 믿지 않고 이력 표에서 바로 센다(느리지만 맞음).
-- 모양이 어긋난 이력 줄 하나는 어느 길로도 세지 않는다(표시만 남음)
create or replace function lux.hist_sum_add() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  begin
    select * into r from lux.hist_sum_row(new.part, new.item);
    if r.who is null then return null; end if;
    insert into lux.hist_sum as h (ledger_id, seq, who, bot, fills, sells, wins, realized, fee_u, fee_sat, ret, fut_n, fut_net, xfer_n, conv_n)
    values (new.ledger_id, new.seq, r.who, r.bot, r.fills, r.sells, r.wins, r.realized, r.fee_u, r.fee_sat, r.ret, r.fut_n, r.fut_net, r.xfer_n, r.conv_n)
    on conflict (ledger_id, seq, who, bot) do update set
      fills = h.fills + excluded.fills, sells = h.sells + excluded.sells, wins = h.wins + excluded.wins,
      realized = h.realized + excluded.realized, fee_u = h.fee_u + excluded.fee_u, fee_sat = h.fee_sat + excluded.fee_sat,
      ret = h.ret + excluded.ret, fut_n = h.fut_n + excluded.fut_n, fut_net = h.fut_net + excluded.fut_net,
      xfer_n = h.xfer_n + excluded.xfer_n, conv_n = h.conv_n + excluded.conv_n;
  exception when others then
    insert into lux.hist_sum (ledger_id, seq, who, bot) values (new.ledger_id, new.seq, '!', -1) on conflict do nothing;
  end;
  return null;
end $$;
revoke all on function lux.hist_sum_add() from public, anon, authenticated;

-- 트리거를 먼저 걸고(이력 표를 잠금 — 끝날 때까지 러너의 넣기는 기다린다) 지금 있는 이력으로 처음부터 채운다
lock table lux.ledger_hist in share row exclusive mode;
drop trigger if exists hist_sum_add on lux.ledger_hist;
create trigger hist_sum_add after insert on lux.ledger_hist
  for each row execute function lux.hist_sum_add();
delete from lux.hist_sum;
insert into lux.hist_sum (ledger_id, seq, who, bot, fills, sells, wins, realized, fee_u, fee_sat, ret, fut_n, fut_net, xfer_n, conv_n)
select h.ledger_id, h.seq, r.who, r.bot, sum(r.fills), sum(r.sells), sum(r.wins), sum(r.realized), sum(r.fee_u), sum(r.fee_sat),
       sum(r.ret), sum(r.fut_n), sum(r.fut_net), sum(r.xfer_n), sum(r.conv_n)
  from lux.ledger_hist h cross join lateral lux.hist_sum_row(h.part, h.item) r
 where r.who is not null
 group by 1, 2, 3, 4;

-- 색인: 봇별 체결, 회원별 led·pos·conv (식은 글자 — 넣을 때 바꾸기 실패로 러너가 막히지 않게)
create index if not exists ledger_hist_bt_bot on lux.ledger_hist (ledger_id, seq, (item->>'bot'), item_id) where part = 'bt';
create index if not exists ledger_hist_who on lux.ledger_hist (ledger_id, seq, part, (item->>'who')) where part in ('led', 'pos', 'conv');
analyze lux.ledger_hist;   -- 새 식 색인의 통계(이력 줄이 적어 금방 끝남)

-- ───────────── 2) 돕는 함수(모두 lux 안, 공개 실행 없음)
-- 회원 확인(lux_s_get 과 같은 순서). 통과하면 err null
create or replace function lux.sl_who(out mid int, out adm boolean, out sq int, out err text)
language plpgsql stable security definer set search_path = '' as $$
declare on_ boolean;
begin
  if auth.uid() is null then err := 'auth'; return; end if;
  select l.member_id, coalesce(l.adm, false) into mid, adm from lux.member_link l where l.user_id = auth.uid() and not l.off;
  if mid is null then err := 'member'; return; end if;
  if lux.need_aal2() then err := 'aal2'; return; end if;
  select coalesce(m."on", false), coalesce(m.seq, 0)::int into on_, sq from lux.srv_mode m where m.id = 1;
  if not coalesce(on_, false) then err := 'not_on'; end if;
end $$;

-- 봇 체결(장부 ∪ 이력, 같은 번호는 장부 쪽 하나)
create or replace function lux.sl_bt(p_s jsonb, p_sq int, p_bot int) returns setof jsonb
language sql stable set search_path = '' as $$
  select distinct on ((x->>'id')::bigint) x from (
    select t as x, 0 as src from jsonb_array_elements(coalesce(p_s->'ex'->'bt', '[]'::jsonb)) t where t->>'bot' = p_bot::text
    union all
    select h.item, 1 from lux.ledger_hist h where h.ledger_id = 1 and h.seq = p_sq and h.part = 'bt' and h.item->>'bot' = p_bot::text
  ) u order by (x->>'id')::bigint, src
$$;
-- 선물 포지션(장부 ∪ 이력), 그 회원만. tickAt·ext 는 뺀다(화면이 쓰지 않음)
create or replace function lux.sl_pos(p_s jsonb, p_sq int, p_mid int) returns setof jsonb
language sql stable set search_path = '' as $$
  select distinct on ((x->>'id')::bigint) x from (
    select p - 'tickAt' - 'ext' as x, 0 as src from jsonb_array_elements(coalesce(p_s->'ex'->'pos', '[]'::jsonb)) p where p->>'who' = p_mid::text
    union all
    select h.item - 'tickAt' - 'ext', 1 from lux.ledger_hist h where h.ledger_id = 1 and h.seq = p_sq and h.part = 'pos' and h.item->>'who' = p_mid::text
  ) u order by (x->>'id')::bigint, src
$$;
-- 진짜 장부 줄(이월 줄 arc 은 뺌) ∪ 이력 led, 그 회원만
create or replace function lux.sl_led(p_s jsonb, p_sq int, p_mid int) returns setof jsonb
language sql stable set search_path = '' as $$
  select distinct on ((x->>'id')::bigint) x from (
    select e as x, 0 as src from jsonb_array_elements(coalesce(p_s->'ex'->'led', '[]'::jsonb)) e where e->>'who' = p_mid::text and not (e ? 'arc')
    union all
    select h.item, 1 from lux.ledger_hist h where h.ledger_id = 1 and h.seq = p_sq and h.part = 'led' and h.item->>'who' = p_mid::text
  ) u order by (x->>'id')::bigint, src
$$;
-- 현물 변환(장부 ∪ 이력), 그 회원만
create or replace function lux.sl_conv(p_s jsonb, p_sq int, p_mid int) returns setof jsonb
language sql stable set search_path = '' as $$
  select distinct on ((x->>'id')::bigint) x from (
    select c as x, 0 as src from jsonb_array_elements(coalesce(p_s->'ex'->'conv', '[]'::jsonb)) c where c->>'who' = p_mid::text
    union all
    select h.item, 1 from lux.ledger_hist h where h.ledger_id = 1 and h.seq = p_sq and h.part = 'conv' and h.item->>'who' = p_mid::text
  ) u order by (x->>'id')::bigint, src
$$;

-- 거래 이력 묶기(lux_hist.js build 와 같은 규칙): 그리드는 칸별, 분할매수는 봇 전체.
-- 매도 하나가 묶음을 닫는다. 묶음 = 직전 매도 뒤의 매수들(그리드는 그중 마지막 매수만 — 칸 덮어쓰기) + 그 매도. 매수 없는 매도는 버린다.
-- lux_hist.js 규칙이 바뀌면 여기도 같이 바꾼다(시험 test/slim.test 와 scratchpad t32 가 둘을 견준다)
create or replace function lux.sl_trades(p_s jsonb, p_sq int, p_bot int) returns table(last_id bigint, pk text, r jsonb)
language sql stable set search_path = '' as $$
with b as (select coalesce((select bb->>'type' from jsonb_array_elements(coalesce(p_s->'ex'->'bots', '[]'::jsonb)) bb where bb->>'id' = p_bot::text limit 1), 'dca') typ),
w as (select (x->>'id')::bigint id, x->>'side' side, x,
             case when (select typ from b) = 'grid' then coalesce(x->>'cell', '') else '' end pk
        from lux.sl_bt(p_s, p_sq, p_bot) x),
g as (select w.*, coalesce(count(*) filter (where side = 'sell') over (partition by pk order by id rows between unbounded preceding and 1 preceding), 0) gn from w),
grp as (select pk, gn,
               (array_agg(x order by id) filter (where side = 'sell'))[1] sell,
               case when (select typ from b) = 'grid' then (array_agg(x order by id desc) filter (where side = 'buy'))[1:1]
                    else array_agg(x order by id) filter (where side = 'buy') end buys
          from g group by pk, gn)
select coalesce((grp.sell->>'id')::bigint, (grp.buys[cardinality(grp.buys)]->>'id')::bigint), grp.pk,
  jsonb_build_object('key', (grp.buys[1]->>'id')::bigint, 'cell', grp.buys[1]->'cell', 'nBuys', cardinality(grp.buys),
    'entryAt', grp.buys[1]->'tickAt', 'entryAtStr', grp.buys[1]->'at',
    'entryPx', case when a.sat > 0 then div(a.usd * 100000000, a.sat) else (grp.buys[1]->>'px')::numeric end,
    'entryReasons', a.rs, 'feeU', a.fee + coalesce(case when grp.sell->>'feeAsset' = 'tBTC' then div((grp.sell->>'fee')::numeric * (grp.sell->>'px')::numeric, 100000000) else (grp.sell->>'fee')::numeric end, 0),
    'sat', a.sat, 'cost', a.usd, 'lastId', coalesce((grp.sell->>'id')::bigint, (grp.buys[cardinality(grp.buys)]->>'id')::bigint),
    'closed', grp.sell is not null, 'exitAt', grp.sell->'tickAt', 'exitAtStr', grp.sell->'at', 'exitPx', grp.sell->'px', 'exitReason', grp.sell->'reason',
    'net', (grp.sell->>'usdt')::numeric - (grp.sell->>'cost')::numeric)
from grp cross join lateral (
  select sum((e->>'sat')::numeric) sat, sum((e->>'usdt')::numeric) usd, jsonb_agg(e->'reason' order by o) rs,
         sum(case when e->>'feeAsset' = 'tBTC' then div((e->>'fee')::numeric * (e->>'px')::numeric, 100000000) else (e->>'fee')::numeric end) fee
    from unnest(grp.buys) with ordinality u(e, o)) a
where grp.buys is not null and cardinality(grp.buys) > 0
$$;

-- 이력 쪽 합계(그 차례). 보통은 미리 더한 표, 트리거 실패 표시('!')가 있으면 이력 표에서 바로 센다
create or replace function lux.sl_hs(p_sq int) returns jsonb
language plpgsql stable set search_path = '' as $$
declare o jsonb;
begin
  if exists (select 1 from lux.hist_sum z where z.ledger_id = 1 and z.seq = p_sq and z.who = '!') then
    select coalesce(jsonb_object_agg(q.who || '|' || q.bot, to_jsonb(q)), '{}'::jsonb) into o from (
      select r.who, r.bot, sum(r.fills) fills, sum(r.sells) sells, sum(r.wins) wins, sum(r.realized) realized, sum(r.fee_u) fee_u, sum(r.fee_sat) fee_sat,
             sum(r.ret) ret, sum(r.fut_n) fut_n, sum(r.fut_net) fut_net, sum(r.xfer_n) xfer_n, sum(r.conv_n) conv_n
        from lux.ledger_hist h cross join lateral lux.hist_sum_row(h.part, h.item) r
       where h.ledger_id = 1 and h.seq = p_sq and r.who is not null group by 1, 2) q;
    o := o || jsonb_build_object('!|-1', jsonb_build_object('who', '!'));   -- 이렇게 셌다는 표시(sum.exact)
  else
    select coalesce(jsonb_object_agg(z.who || '|' || z.bot, to_jsonb(z) - 'ledger_id' - 'seq'), '{}'::jsonb) into o
      from lux.hist_sum z where z.ledger_id = 1 and z.seq = p_sq;
  end if;
  return o;
end $$;

-- 건수·합계: 장부 줄(이력 표에 같은 번호가 있으면 빼고 — 두 번 세지 않게) + 이력 쪽 합계
create or replace function lux.sl_sum(p_s jsonb, p_sq int, p_mid int, p_adm boolean, p_bots jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare hs jsonb; sb jsonb := '{}'::jsonb; bid int; st jsonb; hb jsonb; lx jsonb; m text := p_mid::text; dbt bigint[]; dled bigint[]; dpos bigint[]; dconv bigint[];
begin
  hs := lux.sl_hs(p_sq);
  -- 장부와 이력 표에 함께 있는 번호(보통 0개). 갈래마다 한 번만 결합한다(통계가 있으면 기본 키로 찾고,
  -- 통계가 없어도 그 갈래 이력을 한 번 훑는 hash 결합 — 줄마다 다시 찾지 않게)
  dbt := array(select h.item_id from lux.ledger_hist h join (select (x->>'id')::bigint i from jsonb_array_elements(coalesce(p_s->'ex'->'bt', '[]'::jsonb)) x) a
                    on a.i = h.item_id where h.ledger_id = 1 and h.seq = p_sq and h.part = 'bt');
  dled := array(select h.item_id from lux.ledger_hist h join (select (x->>'id')::bigint i from jsonb_array_elements(coalesce(p_s->'ex'->'led', '[]'::jsonb)) x) a
                    on a.i = h.item_id where h.ledger_id = 1 and h.seq = p_sq and h.part = 'led');
  dpos := array(select h.item_id from lux.ledger_hist h join (select (x->>'id')::bigint i from jsonb_array_elements(coalesce(p_s->'ex'->'pos', '[]'::jsonb)) x) a
                    on a.i = h.item_id where h.ledger_id = 1 and h.seq = p_sq and h.part = 'pos');
  dconv := array(select h.item_id from lux.ledger_hist h join (select (x->>'id')::bigint i from jsonb_array_elements(coalesce(p_s->'ex'->'conv', '[]'::jsonb)) x) a
                    on a.i = h.item_id where h.ledger_id = 1 and h.seq = p_sq and h.part = 'conv');
  for bid in select (b->>'id')::int from jsonb_array_elements(p_bots) b loop
    hb := coalesce(hs->('|' || bid), '{}'::jsonb);
    select jsonb_build_object(
             'fills', count(*) + coalesce((hb->>'fills')::bigint, 0),
             'sells', count(*) filter (where x->>'side' = 'sell') + coalesce((hb->>'sells')::bigint, 0),
             'wins', count(*) filter (where x->>'side' = 'sell' and (x->>'usdt')::numeric > (x->>'cost')::numeric) + coalesce((hb->>'wins')::bigint, 0),
             'realized', coalesce(sum((x->>'usdt')::numeric - (x->>'cost')::numeric) filter (where x->>'side' = 'sell'), 0) + coalesce((hb->>'realized')::numeric, 0),
             'feeU', coalesce(sum((x->>'fee')::numeric) filter (where x->>'side' = 'sell' and x->>'feeAsset' = 'tUSDT'), 0) + coalesce((hb->>'fee_u')::numeric, 0),
             'feeSat', coalesce(sum((x->>'fee')::numeric) filter (where x->>'side' <> 'sell'), 0) + coalesce((hb->>'fee_sat')::numeric, 0))
      into st from jsonb_array_elements(coalesce(p_s->'ex'->'bt', '[]'::jsonb)) x
     where x->>'bot' = bid::text
       and not ((x->>'id')::bigint = any(dbt));
    -- 마지막 체결(끝난 때): 장부와 이력 가운데 번호가 큰 것
    select y into lx from (
      (select x y from jsonb_array_elements(coalesce(p_s->'ex'->'bt', '[]'::jsonb)) x where x->>'bot' = bid::text order by (x->>'id')::bigint desc limit 1)
      union all
      (select h.item from lux.ledger_hist h where h.ledger_id = 1 and h.seq = p_sq and h.part = 'bt' and h.item->>'bot' = bid::text order by h.item_id desc limit 1)
    ) z order by (y->>'id')::bigint desc limit 1;
    st := st || jsonb_build_object('lastPx', lx->'px', 'lastAt', lx->'at', 'lastTickAt', lx->'tickAt',
      'ret', coalesce((select -sum((e->>'amt')::numeric) from jsonb_array_elements(coalesce(p_s->'ex'->'led', '[]'::jsonb)) e
                        where e->>'acct' = 'bot' and e->>'bot' = bid::text and e->>'kind' = 'botx' and e->>'asset' = 'tUSDT'
                          and (e->>'amt')::numeric < 0 and not (e ? 'arc')
                          and not ((e->>'id')::bigint = any(dled))), 0)
           + coalesce((select sum((v->>'ret')::numeric) from jsonb_each(hs) t(k, v) where (v->>'bot')::int = bid), 0));
    sb := sb || jsonb_build_object(bid::text, st);
  end loop;
  return jsonb_build_object('bots', sb,
    'fut', (select jsonb_build_object(
              'closed', count(*) filter (where p->>'st' <> 'open') + coalesce((select sum((v->>'fut_n')::bigint) from jsonb_each(hs) t(k, v) where v->>'who' = m), 0),
              'open', count(*) filter (where p->>'st' = 'open'),
              'total', coalesce(sum((p->>'pnl')::numeric - coalesce((p->>'feeIn')::numeric, 0) - coalesce((p->>'feeOut')::numeric, 0)) filter (where p->>'st' <> 'open'), 0)
                       + coalesce((select sum((v->>'fut_net')::numeric) from jsonb_each(hs) t(k, v) where v->>'who' = m), 0))
              from jsonb_array_elements(coalesce(p_s->'ex'->'pos', '[]'::jsonb)) p
             where p->>'who' = m
               and not ((p->>'id')::bigint = any(dpos))),
    'xfer', (select count(*) from jsonb_array_elements(coalesce(p_s->'ex'->'led', '[]'::jsonb)) e
              where e->>'who' = m and e->>'kind' = 'xfer' and (e->>'amt')::numeric < 0 and not (e ? 'arc')
                and not ((e->>'id')::bigint = any(dled)))
            + coalesce((select sum((v->>'xfer_n')::bigint) from jsonb_each(hs) t(k, v) where v->>'who' = m), 0),
    'conv', (select count(*) from jsonb_array_elements(coalesce(p_s->'ex'->'conv', '[]'::jsonb)) c
              where c->>'who' = m
                and not ((c->>'id')::bigint = any(dconv)))
            + coalesce((select sum((v->>'conv_n')::bigint) from jsonb_each(hs) t(k, v) where v->>'who' = m), 0),
    'tx', (select count(*) from jsonb_array_elements(coalesce(p_s->'lux'->'tx', '[]'::jsonb)) t where t->>'from' = m or t->>'to' = m),
    -- 화면 자산 내역이 보이는 LUX 줄 수(변환에 딸린 swap 줄은 목록에서 빼므로 건수에서도 뺀다)
    'txv', (select count(*) from jsonb_array_elements(coalesce(p_s->'lux'->'tx', '[]'::jsonb)) t
             where (t->>'from' = m or t->>'to' = m) and coalesce(t->>'kind', '') <> 'swap'),
    'botsOn', case when p_adm then (select count(*) from jsonb_array_elements(coalesce(p_s->'ex'->'bots', '[]'::jsonb)) b where b->>'st' = 'on') end,
    'exact', hs ? '!|-1');
end $$;

revoke all on function lux.sl_who() from public, anon, authenticated;
revoke all on function lux.sl_bt(jsonb, int, int) from public, anon, authenticated;
revoke all on function lux.sl_pos(jsonb, int, int) from public, anon, authenticated;
revoke all on function lux.sl_led(jsonb, int, int) from public, anon, authenticated;
revoke all on function lux.sl_conv(jsonb, int, int) from public, anon, authenticated;
revoke all on function lux.sl_trades(jsonb, int, int) from public, anon, authenticated;
revoke all on function lux.sl_hs(int) from public, anon, authenticated;
revoke all on function lux.sl_sum(jsonb, int, int, boolean, jsonb) from public, anon, authenticated;

-- ───────────── 3) public.lux_s_head — 화면 열 때. 늘 로그인 회원 몫(관리자도 회원 화면에서는 자기 몫, members 만 전체)
--   s.ex.led = (회원·계정·자산·봇·돌려받음 여부)로 더한 줄(id 음수) — 엔진 exBal·botBal 이 그대로 같은 값
--   s.ex.pos = 열린 것 전부 + 최근 닫힌 10건, s.ex.conv = 최근 2일(하루 한도), s.ex.bt = 봇마다 최근 10건
--   지문 = md5(몸통 − 열린 포지션 tickAt·ext) | seq | 이력 마지막 묶음. 합계는 지문이 다를 때만 센다
create or replace function public.lux_s_head(p_sig text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w record; s jsonb; v bigint; ua timestamptz; bots jsonb; bids jsonb; o jsonb; sig text; m text;
begin
  select * into w from lux.sl_who();
  if w.err is not null then return jsonb_build_object('ok', false, 'err', w.err); end if;
  select l.s, l.ver, l.updated_at into s, v, ua from lux.ledger l where l.id = 1;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
  m := w.mid::text;
  bots := coalesce((select jsonb_agg(b) from jsonb_array_elements(coalesce(s->'ex'->'bots', '[]'::jsonb)) b where b->>'who' = m), '[]'::jsonb);
  bids := coalesce((select jsonb_agg(b->'id') from jsonb_array_elements(bots) b), '[]'::jsonb);
  o := jsonb_build_object('v', s->'v',
    'members', case when w.adm then coalesce(s->'members', '[]'::jsonb)
                    else coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(s->'members', '[]'::jsonb)) x where x->>'id' = m), '[]'::jsonb) end,
    'pin', case when (s->'pin') ? m then jsonb_build_object(m, true) else '{}'::jsonb end,
    'audit', '[]'::jsonb,
    'lux', coalesce(s->'lux', '{}'::jsonb) || jsonb_build_object('tx', coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'lux'->'tx', '[]'::jsonb)) t
             where t->>'from' = m or t->>'to' = m), '[]'::jsonb)),
    'ex', jsonb_build_object('cfg', s->'ex'->'cfg',
      'bots', coalesce((select jsonb_agg(b - 'lastTick') from jsonb_array_elements(bots) b), '[]'::jsonb),
      'led', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', -q.rn, 'who', w.mid, 'acct', q.acct, 'asset', q.asset, 'bot', q.bot,
                 'amt', q.amt, 'kind', q.k, 'at', '', 'day', '')) order by q.rn) from (
               select row_number() over (order by z.acct, z.asset, z.bot, z.k) rn, z.* from (
                 select e->>'acct' acct, e->>'asset' asset, (e->>'bot')::int bot,
                        case when e->>'kind' = 'botx' and (e->>'amt')::numeric < 0 then 'botx' else 'srv' end k, sum((e->>'amt')::numeric) amt
                   from jsonb_array_elements(coalesce(s->'ex'->'led', '[]'::jsonb)) e where e->>'who' = m
                  group by 1, 2, 3, 4 having sum((e->>'amt')::numeric) <> 0) z) q), '[]'::jsonb),
      'pos', coalesce((select jsonb_agg(y.p order by (y.p->>'id')::bigint) from (
               select p from jsonb_array_elements(coalesce(s->'ex'->'pos', '[]'::jsonb)) p where p->>'who' = m and p->>'st' = 'open'
               union all
               select z.p from (select p - 'tickAt' - 'ext' p from jsonb_array_elements(coalesce(s->'ex'->'pos', '[]'::jsonb)) p
                                 where p->>'who' = m and p->>'st' <> 'open' order by (p->>'id')::bigint desc limit 10) z) y), '[]'::jsonb),
      'conv', coalesce((select jsonb_agg(c) from jsonb_array_elements(coalesce(s->'ex'->'conv', '[]'::jsonb)) c
               where c->>'who' = m and c->>'day' >= to_char(now() - interval '2 days', 'YYYY-MM-DD')), '[]'::jsonb),
      'bt', coalesce((select jsonb_agg(z.t order by (z.t->>'id')::bigint) from (
               select t, row_number() over (partition by t->>'bot' order by (t->>'id')::bigint desc) k
                 from jsonb_array_elements(coalesce(s->'ex'->'bt', '[]'::jsonb)) t where bids @> jsonb_build_array(t->'bot')) z where z.k <= 10), '[]'::jsonb)));
  sig := md5(jsonb_set(o, '{ex,pos}', coalesce((select jsonb_agg(p - 'tickAt' - 'ext') from jsonb_array_elements(o->'ex'->'pos') p), '[]'::jsonb))::text
             || '|' || w.sq || '|' || coalesce((select max(h.arc) from lux.ledger_hist h where h.ledger_id = 1 and h.seq = w.sq), 0));
  if p_sig is not null and p_sig = sig then return jsonb_build_object('ok', true, 'same', true, 'sig', sig, 'ver', v, 'at', ua); end if;
  return jsonb_build_object('ok', true, 'same', false, 'slim', true, 'seq', w.sq, 'sig', sig, 'ver', v, 'at', ua, 'member', w.mid, 'adm', w.adm,
                            's', o, 'sum', lux.sl_sum(s, w.sq, w.mid, w.adm, bots));
end $$;
revoke all on function public.lux_s_head(text) from public, anon;
grant execute on function public.lux_s_head(text) to authenticated, service_role;

-- ───────────── 4) public.lux_s_rows — 이력 나눠 받기. 늘 큰 번호 → 작은 번호
--   p_before: 이 번호보다 옛 줄, p_after: 이 번호보다 새 줄(새 거래만), 둘 다 없으면 최신부터. 한 쪽 기본 10 · 최대 50
--   p_since(ms, fill·fpos 만): 차트용. fill 은 tickAt ≥ since, fpos 는 열린 것 + 진입·청산 시각 ≥ since. 최대 1,000
--   kind: fill(봇 체결)·trade(거래 묶음, 키 lastId)·fpos(선물)·xfer(이체 보낸 줄)·conv(변환)·tx(LUX 이동)
--   답 {ok, seq, kind, rows, more(더 옛 줄 있음), next(다음 p_before), top(지금 가장 큰 번호), sum(trade 첫 쪽만 {n,closed,open,total})}
create or replace function public.lux_s_rows(p_kind text, p_bot int default null, p_before bigint default null, p_after bigint default null,
                                             p_limit int default 10, p_since bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w record; s jsonb; lim int; rws jsonb; mn bigint; tp bigint; more_ boolean; sm jsonb; m text;
begin
  select * into w from lux.sl_who();
  if w.err is not null then return jsonb_build_object('ok', false, 'err', w.err); end if;
  if p_kind is null or p_kind not in ('fill', 'trade', 'fpos', 'xfer', 'conv', 'tx') then
    return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'kind'); end if;
  lim := case when p_since is not null and p_kind in ('fill', 'fpos') then least(greatest(coalesce(p_limit, 1000), 1), 1000)
              else least(greatest(coalesce(p_limit, 10), 1), 50) end;
  select l.s into s from lux.ledger l where l.id = 1;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
  m := w.mid::text;
  if p_kind in ('fill', 'trade') then
    -- 남의 봇 번호면 거절(다른 회원 자료가 나가지 않게)
    if p_bot is null or not exists (select 1 from jsonb_array_elements(coalesce(s->'ex'->'bots', '[]'::jsonb)) b where b->>'id' = p_bot::text and b->>'who' = m) then
      return jsonb_build_object('ok', false, 'err', 'bad', 'field', 'bot'); end if;
  end if;
  with src as materialized (
    select (x->>'id')::bigint k, x r from lux.sl_bt(s, w.sq, p_bot) x
     where p_kind = 'fill' and (p_since is null or coalesce((x->>'tickAt')::numeric, 0) >= p_since)
    union all
    select t.last_id, t.r || jsonb_build_object('pk', t.pk) from lux.sl_trades(s, w.sq, p_bot) t where p_kind = 'trade'
    union all
    select (x->>'id')::bigint, x from lux.sl_pos(s, w.sq, w.mid) x
     where p_kind = 'fpos' and (p_since is null or x->>'st' = 'open'
           or greatest(coalesce((x->>'atMs')::numeric, 0), coalesce((x->>'closedAt')::numeric, 0)) >= p_since)
    union all
    select (x->>'id')::bigint, x from lux.sl_led(s, w.sq, w.mid) x where p_kind = 'xfer' and x->>'kind' = 'xfer' and (x->>'amt')::numeric < 0
    union all
    select (x->>'id')::bigint, x from lux.sl_conv(s, w.sq, w.mid) x where p_kind = 'conv'
    union all
    select (t->>'id')::bigint, t from jsonb_array_elements(coalesce(s->'lux'->'tx', '[]'::jsonb)) t
     where p_kind = 'tx' and (t->>'from' = m or t->>'to' = m)),
  pg as (select k, r from src where (p_before is null or k < p_before) and (p_after is null or k > p_after) order by k desc limit lim)
  select (select max(k) from src), (select coalesce(jsonb_agg(r order by k desc), '[]'::jsonb) from pg), (select min(k) from pg),
         p_after is null and exists (select 1 from src where k < (select min(k) from pg)),
         case when p_kind = 'trade' and p_before is null and p_after is null then
           (select jsonb_build_object('n', count(*), 'closed', count(*) filter (where (src.r->>'closed')::boolean),
                    'open', count(*) filter (where not (src.r->>'closed')::boolean),
                    'total', coalesce(sum((src.r->>'net')::numeric) filter (where (src.r->>'closed')::boolean), 0)) from src) end
    into tp, rws, mn, more_, sm;
  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'seq', w.sq, 'kind', p_kind, 'rows', rws, 'more', more_, 'next', mn, 'top', tp, 'sum', sm));
end $$;
revoke all on function public.lux_s_rows(text, int, bigint, bigint, int, bigint) from public, anon;
grant execute on function public.lux_s_rows(text, int, bigint, bigint, int, bigint) to authenticated, service_role;

-- ═════════════ 5) [따로 — 지문 고침] public.lux_s_get
--   lux_29 정의를 글자 그대로 옮기고 sig 식 하나만 바꾼다: 열린 선물 포지션의 tickAt·ext 를 뺀다.
--   까닭: 러너가 매분 열린 포지션 tickAt 을 고쳐, 창을 다시 볼 때(focus·visibility)마다 지문이 달라 장부 전체를 다시 보냈다.
--   화면은 포지션 tickAt·ext 를 쓰지 않는다. 고친 직후 한 번은 모든 화면 지문이 달라져 한 번씩 다시 받는다.
--   되돌리기: 20261224_lux_32_rollback.sql (lux_29 정의 그대로)
CREATE OR REPLACE FUNCTION public.lux_s_get(p_sig text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare mid integer; adm_ boolean; on_ boolean; s jsonb; v bigint; ua timestamptz; o jsonb; sig text; bots jsonb; bid jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'err', 'auth'); end if;
  select l.member_id, l.adm into mid, adm_ from lux.member_link l where l.user_id = auth.uid() and not l.off;
  if mid is null then return jsonb_build_object('ok', false, 'err', 'member'); end if;
  if lux.need_aal2() then return jsonb_build_object('ok', false, 'err', 'aal2'); end if;
  select coalesce(m."on", false) into on_ from lux.srv_mode m where m.id = 1;
  if not coalesce(on_, false) then return jsonb_build_object('ok', false, 'err', 'not_on'); end if;
  select l.s, l.ver, l.updated_at into s, v, ua from lux.ledger l where l.id = 1;
  if s is null then return jsonb_build_object('ok', false, 'err', 'no_real'); end if;
  o := s - 'pin' || jsonb_build_object('pin',
         coalesce((select jsonb_object_agg(k, true) from jsonb_object_keys(coalesce(s->'pin', '{}'::jsonb)) k), '{}'::jsonb));
  if not coalesce(adm_, false) then
    bots := coalesce((select jsonb_agg(b) from jsonb_array_elements(coalesce(s->'ex'->'bots', '[]')) b
                       where (b->>'who')::int = mid), '[]'::jsonb);
    bid  := coalesce((select jsonb_agg(b->'id') from jsonb_array_elements(bots) b), '[]'::jsonb);
    o := o
      || jsonb_build_object('members', coalesce((select jsonb_agg(m) from jsonb_array_elements(coalesce(s->'members','[]')) m
                                                   where (m->>'id')::int = mid), '[]'::jsonb))
      || jsonb_build_object('pin', case when (s->'pin') ? mid::text then jsonb_build_object(mid::text, true) else '{}'::jsonb end)
      || jsonb_build_object('audit', '[]'::jsonb)
      || jsonb_build_object('lux', coalesce(s->'lux', '{}'::jsonb) || jsonb_build_object('tx',
           coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'lux'->'tx','[]')) t
                      where (t->>'from') = mid::text or (t->>'to') = mid::text), '[]'::jsonb)))
      || jsonb_build_object('ex', coalesce(s->'ex', '{}'::jsonb)
           || jsonb_build_object('bots', bots)
           || jsonb_build_object('bt',   coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'ex'->'bt','[]')) t
                                                    where bid @> jsonb_build_array(t->'bot')), '[]'::jsonb))
           || jsonb_build_object('led',  coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'ex'->'led','[]')) t
                                                    where (t->>'who') = mid::text), '[]'::jsonb))
           || jsonb_build_object('pos',  coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'ex'->'pos','[]')) t
                                                    where (t->>'who') = mid::text), '[]'::jsonb))
           || jsonb_build_object('conv', coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(s->'ex'->'conv','[]')) t
                                                    where (t->>'who') = mid::text), '[]'::jsonb)));
  end if;
  /* 봇 lastTick 은 지문에서 뺀다(lux_29). 열린 선물 포지션 tickAt·ext 도 뺀다(lux_32) */
  sig := md5(jsonb_set(jsonb_set((o - 'saved') #- '{ex,botRunAt}', '{ex,bots}',
           coalesce((select jsonb_agg(b - 'lastTick') from jsonb_array_elements(coalesce(o->'ex'->'bots', '[]'::jsonb)) b), '[]'::jsonb)), '{ex,pos}',
           coalesce((select jsonb_agg(case when p->>'st' = 'open' then p - 'tickAt' - 'ext' else p end) from jsonb_array_elements(coalesce(o->'ex'->'pos', '[]'::jsonb)) p), '[]'::jsonb))::text);
  if p_sig is not null and p_sig = sig then
    return jsonb_build_object('ok', true, 'same', true, 'sig', sig, 'ver', v, 'at', ua);
  end if;
  return jsonb_build_object('ok', true, 'same', false, 'sig', sig, 'ver', v, 'at', ua,
                            'member', mid, 'adm', coalesce(adm_, false), 's', o);
end $function$;

commit;
