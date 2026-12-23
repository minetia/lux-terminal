# python test/sess_alert.test.py — lux_23 + lux_24(작업 창 알림) 목 시험.
# 이 PC 의 PostgreSQL 17 로 임시 DB(임시 폴더, 127.0.0.1:55432)를 띄워 시험하고 끈다. 실제 서버에는 닿지 않는다.
# pg_net·Vault·cron 은 가짜(net.http_post 는 표에 적기만 함 — 밖으로 아무것도 안 나감).
import os, shutil, subprocess, sys, tempfile, time, json

BIN = os.environ.get('LUX_PG_BIN') or r'C:\Program Files\PostgreSQL\17\bin'
PORT = '55432'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIG = os.path.join(ROOT, 'server', 'migrations')
if not os.path.exists(os.path.join(BIN, 'initdb.exe' if os.name == 'nt' else 'initdb')):
    print('sess_alert: PostgreSQL 이 없어 건너뜀'); sys.exit(0)

bad = 0; n = 0
def T(c, m):
    global bad, n
    n += 1
    if not c: bad += 1; print('  [실패]', m)
    else: print('  [통과]', m)

D = tempfile.mkdtemp(prefix='luxpg_'); DATA = os.path.join(D, 'data')
env = dict(os.environ, PGCLIENTENCODING='UTF8', PGUSER='postgres', PGHOST='127.0.0.1', PGPORT=PORT, PGDATABASE='postgres')
def run(exe, *a, check=True):
    r = subprocess.run([os.path.join(BIN, exe)] + list(a), env=env, capture_output=True)
    if check and r.returncode: raise SystemExit('%s 실패: %s' % (exe, r.stderr.decode('utf-8', 'replace')[:800]))
    return r
def q(sql):
    """한 문장(한 거래) 실행 → 첫 칸 글자"""
    r = run('psql.exe' if os.name == 'nt' else 'psql', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-c', sql, check=False)
    if r.returncode: raise RuntimeError(r.stderr.decode('utf-8', 'replace')[:800])
    return r.stdout.decode('utf-8').strip()
def qf(path):
    r = run('psql.exe' if os.name == 'nt' else 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', path, check=False)
    if r.returncode: raise RuntimeError(path + ': ' + r.stderr.decode('utf-8', 'replace')[:800])

STUB = r"""
create role anon; create role authenticated; create role service_role;
create schema lux;
create schema vault; create table vault.secrets(name text primary key, secret text);
create view vault.decrypted_secrets as select name, secret as decrypted_secret from vault.secrets;
create schema net;
create table net._http_response(id bigint primary key, status_code int, content text, error_msg text, created timestamptz default now());
create table net.calls(id bigserial primary key, url text, body jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.calls(url, body) values (url, body) returning id $$;
create schema cron; create table cron.job(jobname text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint $$;
insert into vault.secrets values ('lux_runner_gate', 'G-test');
"""
TOK = 'TESTTOKEN-123:abc'
started = False
try:
    run('initdb.exe' if os.name == 'nt' else 'initdb', '-D', DATA, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale')
    # 출력 통로를 잡지 않음(잡으면 뜬 postgres 가 통로를 물고 있어 Windows 에서 끝나지 않음)
    rc = subprocess.run([os.path.join(BIN, 'pg_ctl.exe' if os.name == 'nt' else 'pg_ctl'), '-D', DATA, '-l', os.path.join(D, 'pg.log'),
                         '-o', '-p %s -c listen_addresses=127.0.0.1' % PORT, '-w', 'start'],
                        env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60).returncode
    started = True
    if rc: raise SystemExit('pg_ctl start 실패 — ' + os.path.join(D, 'pg.log'))
    with open(os.path.join(D, 'stub.sql'), 'w', encoding='utf-8') as f: f.write(STUB)
    qf(os.path.join(D, 'stub.sql'))
    qf(os.path.join(MIG, '20261223_lux_23_sess.sql'))
    qf(os.path.join(MIG, '20261223_lux_24_sess_alert.sql'))

    def ms(minago=0): return "(extract(epoch from now())*1000)::bigint - %d" % (minago * 60000)
    def put(rows):
        """rows: [(k, project, name, st, act 분 전)] → lux_sess_put(실제 PC 가 부르는 길)"""
        arr = ','.join("jsonb_build_object('k','%s','project','%s','name','%s','st','%s','st_at',%s,'act_at',%s)" % (k, p, nm, st, ms(a), ms(a)) for k, p, nm, st, a in rows)
        return json.loads(q("select public.lux_sess_put('G-test', jsonb_build_array(%s), 0)" % arr))
    tick = lambda: json.loads(q('select lux.sess_alert_tick()'))
    nout = lambda: int(q('select count(*) from lux.tg_outbox'))
    last = lambda: q('select kind || \'|\' || text from lux.tg_outbox order by id desc limit 1')
    age = lambda: q("update lux.sess_alert set pend_at = pend_at - interval '3 minutes' where pend is not null")   # 3분 지난 것으로
    K1, K2, K3 = 'a' * 12, 'b' * 12, 'c' * 12
    S = {K1: ['lux', 'claude-33', 'work', 0], K2: ['btc', 'btc-pon-a9', 'work', 0], K3: ['lux', 'old%s', 'idle', 90]}
    def push(): return put([(k,) + tuple(v) for k, v in S.items()])

    T(q("select count(*) from cron.job where jobname = 'lux-sess-alert' and schedule = '* * * * *'") == '1', 'cron lux-sess-alert 매분 등록')
    T(push()['ok'], 'PC 가 창 3개 올림(lux_sess_put)')
    tick()
    T(nout() == 0 and q('select count(*) from lux.sess_alert') == '4', '처음 보는 창은 기록만(알림 0), PC 칸 포함 4줄')

    S[K2][2] = 'idle'; push(); tick()
    T(nout() == 0, '바뀌자마자는 안 보냄(2분 지켜봄)')
    age(); tick()
    T(nout() == 1 and last().startswith('idle|') and 'BTC btc-pon-a9' in last() and '끝남' in last(), '2분 넘게 그대로면 "끝남" 한 줄: ' + last())
    tick(); age(); tick()
    T(nout() == 1, '같은 상태로는 다시 안 보냄')

    S[K1][2] = 'idle'; push(); tick()
    S[K1][2] = 'work'; push(); tick(); age(); tick()
    T(nout() == 1, '잠깐 쉬었다 다시 일함(2분 안) → 안 보냄')

    S[K1][3] = 40; push(); tick(); age(); tick()
    T(nout() == 2 and last().startswith('stuck|') and 'LUX claude-33' in last() and '40분째' in last(), '일하는 중 40분 움직임 없음 → "멈춤 의심": ' + last())
    S[K1][3] = 0; push(); tick(); age(); tick()
    T(nout() == 2, '다시 움직이면 알림 없음(일하는 중으로 돌아감)')

    S[K3][2] = 'ask'; push(); tick(); age(); tick()
    T(nout() == 3 and last().startswith('ask|') and 'old%s' in last() and '확인 필요' in last(), '"확인 필요" 한 줄(이름의 %s 도 그대로): ' + last())
    S[K3][2] = 'idle'; push(); tick(); age(); tick()
    T(nout() == 3, '확인 필요 → 쉼은 "끝남" 안 보냄(일하던 창만)')

    q("update lux.pc_beat set at = now() - interval '6 minutes'"); tick()
    T(nout() == 4 and last().startswith('pc_off|') and 'PC 꺼짐 의심' in last() and '6분 전' in last(), 'PC 신호 6분 끊김 → "PC 꺼짐 의심": ' + last())
    q("update lux.agent_sess set st = 'ask' where k = '%s'" % K1); tick(); age(); tick(); tick()
    T(nout() == 4, 'PC 꺼진 동안은 창 상태 알림 없음, 꺼짐도 한 번만')
    S[K1][2] = 'work'; push(); tick()
    T(nout() == 5 and last().startswith('pc_on|') and '돌아옴' in last(), 'PC 신호 돌아오면 한 줄: ' + last())

    S.pop(K3); push(); tick()
    T(q("select count(*) from lux.sess_alert where k = '%s'" % K3) == '1', '닫힌 창은 gone 으로 남음(알림 없음)')
    T(nout() == 5, '창이 닫힐 때는 알림 없음')

    # 보내기: 토큰 없을 때
    r = json.loads(q('select lux.tg_send()'))
    T(r.get('err') == 'off' and q('select count(*) from net.calls') == '0', '토큰·방 번호 없으면 아무것도 안 보냄')
    T(json.loads(q('select public.lux_sess_list()'))['tg']['on'] is False, '화면 목록: 알림 꺼짐 표시')
    q("insert into vault.secrets values ('lux_tg_token', '%s'), ('lux_tg_chat', '-100777')" % TOK)
    r = json.loads(q('select lux.tg_send()'))
    calls = json.loads(q("select coalesce(jsonb_agg(jsonb_build_object('u', url, 'b', body) order by id), '[]') from net.calls"))
    T(r['sent'] == 5 and len(calls) == 5, '쌓인 5줄을 보냄 %s' % r)
    T(all(c['u'] == 'https://api.telegram.org/bot%s/sendMessage' % TOK and c['b']['chat_id'] == '-100777' for c in calls), '주소는 api.telegram.org 뿐, 방 번호는 Vault 값')
    T(q('select count(*) from lux.tg_outbox where req_id is not null and tries = 1') == '5', '보낸 줄은 요청 번호·1번째 시도로 표시')
    ids = q('select string_agg(req_id::text, \',\' order by id) from lux.tg_outbox').split(',')
    q("insert into net._http_response(id, status_code, error_msg) values (%s, 200, null), (%s, 400, 'url https://api.telegram.org/bot%s')" % (ids[0], ids[1], TOK))
    q("update lux.tg_outbox set req_at = now() - interval '4 minutes' where req_id = %s" % ids[2])
    r = json.loads(q('select lux.tg_send()'))
    T(q('select count(*) from lux.tg_outbox where sent_at is not null') == '1', '200 답 → 보냄 완료')
    T(q("select err || ':' || tries from lux.tg_outbox where id = (select min(id) + 1 from lux.tg_outbox)") == 'http 400:2', '400 답 → 오류 번호만 적고 다시 보냄(2번째)')
    T(q("select err from lux.tg_outbox where id = (select min(id) + 2 from lux.tg_outbox)") == 'no_answer', '3분 넘게 답 없음 → 다시 보냄')
    T(TOK not in q("select coalesce(string_agg(coalesce(err,'') || text, '|'), '') from lux.tg_outbox"), '토큰이 알림 줄·오류 칸에 남지 않음(오류 글은 옮기지 않음)')
    q('update lux.tg_outbox set tries = 5, req_id = null where id = (select min(id) + 3 from lux.tg_outbox)')
    before = q('select count(*) from net.calls'); q('select lux.tg_send()')
    T(q('select count(*) from net.calls where body->>\'text\' = (select text from lux.tg_outbox where id = (select min(id) + 3 from lux.tg_outbox))') == '1', '5번 실패한 줄은 더 안 보냄')
    L = json.loads(q('select public.lux_sess_list()'))
    T(L['tg']['on'] is True and L['tg']['fail'] == 1 and L['tg']['last'] and TOK not in json.dumps(L) and '-100777' not in json.dumps(L),
      '화면 목록 tg: 켜짐·실패 1·마지막 보낸 시각, 토큰·방 번호 없음 %s' % {k: L['tg'][k] for k in ('on', 'wait', 'fail')})

    # 1시간 20줄 상한
    q('delete from lux.tg_outbox')
    for i in range(20): q("select lux.tg_put('t', 'x%d')" % i)
    T(q("select lux.tg_put('t', 'x20')") == 'f' and q("select lux.tg_put('t', 'x21')") == 'f', '1시간 20줄 넘으면 안 넣음')
    T(q("select count(*) from lux.tg_outbox where kind = 'cap'") == '1' and nout() == 21, '"잠시 멈춤" 한 줄만')

    # 권한
    for f in ('lux.tg_put(text,text)', 'lux.sess_watch()', 'lux.tg_send()', 'lux.sess_alert_tick()'):
        T(q("select has_function_privilege('anon', '%s', 'execute') or has_function_privilege('authenticated', '%s', 'execute')" % (f, f)) == 'f', '공개 키로는 못 부름: ' + f)
    T(q("select has_function_privilege('anon', 'public.lux_sess_list()', 'execute')") == 't', '화면 목록(lux_sess_list)은 공개')
    T(q("select has_table_privilege('anon', 'lux.tg_outbox', 'select') or has_table_privilege('authenticated', 'lux.sess_alert', 'select')") == 'f', '알림 표는 공개 키로 못 읽음')
    T(q("select bool_and(relrowsecurity) from pg_class where oid in ('lux.tg_outbox'::regclass, 'lux.sess_alert'::regclass)") == 't', 'RLS 켜짐')
finally:
    if started: run('pg_ctl.exe' if os.name == 'nt' else 'pg_ctl', '-D', DATA, '-m', 'fast', '-w', 'stop', check=False)
    shutil.rmtree(D, ignore_errors=True)
print(f'sess_alert: {n - bad}/{n}', ('실패 %d' % bad) if bad else '전체 통과'); sys.exit(1 if bad else 0)
