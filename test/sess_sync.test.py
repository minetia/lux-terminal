# python test/sess_sync.test.py — tools/sess_sync.py 목 시험. 가짜 ~/.claude 폴더와 가짜 lux_sess_put(이 PC 안)만 쓴다.
import builtins, json, os, sys, tempfile, threading, importlib, time
from http.server import BaseHTTPRequestHandler, HTTPServer

bad = 0; n = 0
def T(c, m):
    global bad, n
    n += 1
    if not c: bad += 1; print('  [실패]', m)
    else: print('  [통과]', m)

GATE = 'g-sess-456'; GOT = []
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['content-length']))); GOT.append(body)
        out = {'ok': True, 'n': len(body['p_rows'])} if body.get('p_gate') == GATE else {'ok': False, 'err': 'gate'}
        b = json.dumps(out).encode(); self.send_response(200); self.send_header('content-type', 'application/json'); self.end_headers(); self.wfile.write(b)
srv = HTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()

D = tempfile.mkdtemp(prefix='claude_'); S = os.path.join(D, 'sessions'); os.makedirs(S)
now = int(time.time() * 1000)
def sess(pid, **k):
    with open(os.path.join(S, '%d.json' % pid), 'w', encoding='utf-8') as f: json.dump(dict(pid=pid, **k), f)
sess(11, sessionId='aaa', cwd='E:\\', name='claude-33', status='busy', statusUpdatedAt=now - 5 * 60000)
sess(22, sessionId='bbb', cwd='E:\\md\\btc-pon', name='btc-pon-a9', status='idle', statusUpdatedAt=now - 60000)
sess(33, sessionId='ccc', cwd='E:\\lux', name='old', status='idle', statusUpdatedAt=now - 3600000)          # 닫힘(1시간 전)
sess(44, sessionId='ddd', cwd='E:\\', name='ancient', status='idle', statusUpdatedAt=now - 3 * 86400000)   # 닫힘(3일 전) → 안 올림
sess(55, sessionId='eee', cwd='F:\\coinbey', name='key=abcdef123', status='waiting', statusUpdatedAt=now)
with open(os.path.join(S, '11.deadbeef.key'), 'w') as f: f.write('SECRET-VALUE-DO-NOT-READ')
with open(os.path.join(S, '66.json'), 'w') as f: f.write('{깨짐')
# 하위 에이전트 흔적 → 마지막 움직임
A = os.path.join(D, 'projects', 'E--', 'aaa', 'subagents'); os.makedirs(A)
open(os.path.join(A, 'agent-x.meta.json'), 'w').close(); t = time.time() - 60; os.utime(os.path.join(A, 'agent-x.meta.json'), (t, t))
# 프로젝트 메모리 파일을 고친 흔적(btc 창) → 마지막 움직임. 내용은 열지 않아야 함
M = os.path.join(D, 'projects', 'E--md-btc-pon', 'memory'); os.makedirs(M)
with open(os.path.join(M, 'MEMORY.md'), 'w') as f: f.write('MEMO-BODY')
t2 = time.time() - 20; os.utime(os.path.join(M, 'MEMORY.md'), (t2, t2))

os.environ.update({'LUX_CLAUDE_HOME': D, 'LUX_SESS_URL': 'http://127.0.0.1:%d' % srv.server_port, 'LUX_GATE': GATE,
                   'LUX_SESS_ALIVE': '11,22,55', 'LUX_SESS_LOG': os.path.join(D, 'sess.log')})
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
opened = []; _open = builtins.open
def spy(p, *a, **k):
    opened.append(str(p)); return _open(p, *a, **k)
builtins.open = spy
S2 = importlib.import_module('sess_sync')
FAKE = {11: 10.0, 22: 5.0, 55: 1.0}                     # 가짜 CPU 초(진짜 pid 를 재지 않게)
S2.cpu_sec = lambda pid: FAKE.get(int(pid))

rows, nbad = S2.collect()
byname = {r['name']: r for r in rows}
T(not any(p.endswith('.key') for p in opened), '.key 파일은 열지 않음')
T(nbad == 1, '깨진 세션 파일 1개는 건너뛰고 셈 %d' % nbad)
T(set(byname) == {'claude-33', 'btc-pon-a9', 'old', '(가림)'}, '하루 넘게 닫힌 창은 안 올림 ' + str(sorted(byname)))
T(byname['claude-33']['st'] == 'work' and byname['claude-33']['project'] == 'lux', 'busy·살아 있음 → 일하는 중, E:\\ → lux')
T(byname['btc-pon-a9']['st'] == 'idle' and byname['btc-pon-a9']['project'] == 'btc', 'idle → 끝남, E:\\md\\btc-pon → btc')
T(byname['old']['st'] == 'gone' and byname['old']['project'] == 'lux', 'pid 없음 → 닫힘, E:\\lux → lux')
T(byname['(가림)']['st'] == 'ask' and byname['(가림)']['project'] == 'coinbey', '모르는 상태 → 확인 필요, 비밀값 모양 이름은 가림')
T(byname['claude-33']['act_at'] > byname['claude-33']['st_at'], '하위 에이전트 흔적이 더 최근이면 마지막 움직임으로')
T(byname['btc-pon-a9']['act_at'] >= int(t2 * 1000) - 5 and not any(p.endswith('MEMORY.md') for p in opened), '메모리 파일 시각도 움직임으로(열지는 않음)')
T(byname['claude-33']['act_at'] < now, '처음 잴 때는 CPU 로 움직임을 정하지 않음')
FAKE.update({11: 10.5, 22: 5.1})                         # 1분 뒤: 33 은 0.5초(일함), btc 는 0.1초(쉬는 정도)
r2 = {r['name']: r for r in S2.collect(now + 60000)[0]}
T(r2['claude-33']['act_at'] == now + 60000, 'CPU 를 1분에 0.2초 넘게 쓰면 지금 움직인 것으로')
T(r2['btc-pon-a9']['act_at'] < now, '쉬는 정도 CPU(0.1초)는 움직임 아님')
txt = json.dumps(rows)
T('E:\\\\' not in txt and 'aaa' not in txt and '"pid"' not in txt and all(len(r['k']) == 12 for r in rows), '경로·세션 번호 원문·pid 를 올리지 않음')
T(S2.once() and len(GOT) == 1 and GOT[0]['p_bad'] == 1 and len(GOT[0]['p_rows']) == 4, '한 번에 한 요청으로 올림')
os.environ['LUX_GATE'] = 'wrong'
T(not S2.once() and not S2.once(), 'gate 틀리면 실패')
lg = _open(os.path.join(D, 'sess.log'), encoding='utf-8').read()
T(lg.count('올리지 못함') == 1, '같은 오류는 로그에 한 번만')
os.environ['LUX_GATE'] = GATE
T(S2.once() and '다시 올림' in _open(os.path.join(D, 'sess.log'), encoding='utf-8').read(), '다시 되면 "다시 올림" 한 줄')
T(GATE not in lg and 'wrong' not in lg and 'SECRET-VALUE' not in json.dumps(GOT), 'gate·비밀 파일 내용이 로그·보낸 것에 없음')
builtins.open = _open; srv.shutdown()
print(f'sess_sync: {n - bad}/{n}', ('실패 %d' % bad) if bad else '전체 통과'); sys.exit(1 if bad else 0)
