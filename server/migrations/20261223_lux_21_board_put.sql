-- lux_21: btc-pon 작업 현황 동기화 길 (E:\md\btc-pon\board_형식.md)
-- PC 의 tools/board_sync.py 가 E:\md\btc-pon\board.json 을 읽어 이 함수로 올린다.
-- - gate(Vault lux_runner_gate)가 맞을 때만. project='btc' 줄만 만든다·고친다(lux 줄은 건드리지 않음).
-- - 덮어쓰기 금지: note 는 이어 붙이기만(p_add), 지우지 않는다. status·title 만 맞춘다. 'now' 는 받지 않는다.
-- - 한 번에 30개까지, 글 길이 제한.
-- 되돌리기: drop function if exists public.lux_board_put(text, jsonb);
begin;

create or replace function public.lux_board_put(p_gate text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g text; it jsonb; out jsonb := '[]'::jsonb; nid bigint; st text; ti text; ad text; k int := 0;
begin
  select decrypted_secret into g from vault.decrypted_secrets where name = 'lux_runner_gate';
  if g is null or p_gate is null or p_gate <> g then return jsonb_build_object('ok', false, 'err', 'gate'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 30 then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    k := k + 1;
    st := it->>'status'; ti := left(coalesce(it->>'title', ''), 300); ad := left(coalesce(it->>'add', ''), 4000);
    if st is null or st not in ('doing', 'review', 'wait', 'done') then
      out := out || jsonb_build_object('k', k, 'ok', false, 'err', 'status'); continue;
    end if;
    if (it->>'id') is not null then
      update lux.work_status w
         set status = st,
             title = case when ti <> '' then ti else w.title end,
             note = case when ad <> '' then coalesce(w.note || E'\n', '') || ad else w.note end,
             updated_at = now()
       where w.id = (it->>'id')::bigint and w.project = 'btc'
       returning w.id into nid;
      if nid is null then out := out || jsonb_build_object('k', k, 'ok', false, 'err', 'no_row');
      else out := out || jsonb_build_object('k', k, 'ok', true, 'id', nid); end if;
      nid := null;
    else
      if ti = '' then out := out || jsonb_build_object('k', k, 'ok', false, 'err', 'title'); continue; end if;
      insert into lux.work_status(project, status, title, note, sort)
      values ('btc', st, ti, nullif(ad, ''), (select coalesce(max(sort), 100) + 1 from lux.work_status))
      returning id into nid;
      out := out || jsonb_build_object('k', k, 'ok', true, 'id', nid, 'new', true);
      nid := null;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'res', out);
end $$;

revoke all on function public.lux_board_put(text, jsonb) from public;
grant execute on function public.lux_board_put(text, jsonb) to anon, authenticated, service_role;

commit;
