-- lux_27b — L002~L005 사용 끄기 (대표 12-24: 관리자는 L001 하나, 나머지는 구글로. L002~L005 는 지우지 않고 off 만)
--   서버 장부를 SQL 로 직접 고치지 않는다. 러너가 엔진 setOff(S,id,true) 로 처리하도록 관리자 명령(act setOff) 4줄을 넣는다
--   (cmd.ts ACT_ADMIN.setOff — 엔진이 off 칸을 바꾸고 감사 기록 "시험 회원 정지: L002 …" 을 남김, check 를 거침).
--   잔고·lux.tx·ex.led 는 그대로. 그 회원의 봇은 엔진 botTick 이 멈춤(지금 0개).
--   묶음 시간에만. 스위치가 켜져 있어야 러너가 처리한다(꺼져 있으면 명령이 기다림).
--   넣은 뒤 확인: select id, st, res from lux.cmd where arg->>'fn'='setOff' order by id;  → 1분 안에 st 'ok' 4줄
--               select x->>'id', x->>'off' from lux.ledger g, jsonb_array_elements(g.s->'members') x where g.id=1;
--
-- 되돌리기(다시 켜기): 아래 insert 에서 true 를 false 로 바꿔 한 번 더 넣는다(러너가 setOff(id,false)).

begin;
insert into lux.cmd (req, member_id, user_id, kind, arg, adm)
select gen_random_uuid(), l.member_id, l.user_id, 'act', jsonb_build_object('fn', 'setOff', 'a', jsonb_build_array(v.id, true)), true
  from (values (2), (3), (4), (5)) v(id)
  cross join (select member_id, user_id from lux.member_link where adm and not off and member_id = 1) l
 where exists (select 1 from lux.ledger g, jsonb_array_elements(g.s->'members') x
                where g.id = 1 and (x->>'id')::int = v.id and not coalesce((x->>'off')::boolean, false))
   and not exists (select 1 from lux.member_link k where k.member_id = v.id);      -- 구글로 연결된 회원이면 끄지 않음
commit;
