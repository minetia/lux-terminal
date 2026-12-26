# python test/board_sync.test.py — tools/board_sync.py 목 시험. 가짜 lux_board_put(같은 규칙)을 이 PC 안에서만 띄운다. 진짜 서버에는 보내지 않는다.
import json, os, sys, tempfile, threading, importlib
from http.server import BaseHTTPRequestHandler, HTTPServer

bad = 0; n = 0
def T(c, m):
    global bad, n
    n += 1
    if not c: bad += 1; print('  [실패]', m)
    else: print('  [통과]', m)

DB = {'rows': {67: {'project': 'btc', 'status': 'doing', 'title': '옛 제목 67', 'note': '옛 메모'},
               5: {'project': 'lux', 'status': 'doing', 'title': 'lux 줄', 'note': 'x'}}, 'next': 100, 'calls': 0, 'gates': []}
GATE = 'g-test-123'

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        DB['calls'] += 1
        body = json.loads(self.rfile.read(int(self.headers['content-length'])))
        DB['gates'].append(body.get('p_gate')); DB['last'] = body.get('p_items')
        if body.get('p_gate') != GATE: out = {'ok': False, 'err': 'gate'}
        else:
            res = []
            for k, it in enumerate(body['p_items'], 1):
                st, ti, ad = it.get('status'), (it.get('title') or ''), (it.get('add') or '')
                if st not in ('doing', 'review', 'wait', 'done'): res.append({'k': k, 'ok': False, 'err': 'status'}); continue
                if it.get('id') is not None:
                    r = DB['rows'].get(int(it['id']))
                    if not r or r['project'] != 'btc': res.append({'k': k, 'ok': False, 'err': 'no_row'}); continue
                    r['status'] = st
                    if ti: r['title'] = ti
                    if ad: r['note'] = (r['note'] + '\n' if r['note'] else '') + ad
                    res.append({'k': k, 'ok': True, 'id': int(it['id'])})
                else:
                    if not ti: res.append({'k': k, 'ok': False, 'err': 'title'}); continue
                    DB['next'] += 1; DB['rows'][DB['next']] = {'project': 'btc', 'status': st, 'title': ti, 'note': ad or None}
                    res.append({'k': k, 'ok': True, 'id': DB['next'], 'new': True})
            out = {'ok': True, 'res': res}
        b = json.dumps(out).encode(); self.send_response(200); self.send_header('content-type', 'application/json'); self.end_headers(); self.wfile.write(b)

srv = HTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
D = tempfile.mkdtemp(prefix='board_')
os.environ.update({'LUX_BOARD_DIR': D, 'LUX_BOARD_URL': 'http://127.0.0.1:%d' % srv.server_port, 'LUX_GATE': GATE})
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
B = importlib.import_module('board_sync')
def write(o):
    with open(os.path.join(D, 'board.json'), 'w', encoding='utf-8') as f: json.dump(o, f, ensure_ascii=False)

# 0. 파일 없음 → 아무것도 안 보냄
T(B.once() and DB['calls'] == 0, '파일이 없으면 보내지 않음')
# 1. 새 일 + 있던 줄 67
write({'v': 1, 'items': [
    {'id': None, 'status': 'doing', 'title': '새 측정 M212', 'log': [{'at': '2026-12-23T12:05:00+08:00', 'msg': '시작'}], 'updated_at': '2026-12-23T12:05:00+08:00'},
    {'id': 67, 'status': 'review', 'title': '파일의 다른 제목', 'log': [{'at': '2026-12-23T12:06:00+08:00', 'msg': '측정 끝, 대표 확인 대기'}]}]})
T(B.once() and DB['calls'] == 1, '첫 동기화 한 번 보냄')
new = [r for r in DB['rows'].values() if r['title'] == '새 측정 M212']
T(len(new) == 1 and new[0]['note'].endswith('시작') and '[btc 12:05]' in new[0]['note'], '새 줄 만들어짐, 소식 "[btc 12:05] 시작" ' + str(new[0]['note'] if new else ''))
r67 = DB['rows'][67]
T(r67['status'] == 'review' and r67['title'] == '옛 제목 67', '있던 67은 상태만 맞추고 제목은 그대로')
T(r67['note'].startswith('옛 메모\n') and r67['note'].endswith('측정 끝, 대표 확인 대기'), '67 메모는 지우지 않고 이어 붙임')
T(DB['rows'][5] == {'project': 'lux', 'status': 'doing', 'title': 'lux 줄', 'note': 'x'}, 'lux 줄은 건드리지 않음')
# 2. 같은 파일 다시 → 안 보냄
c0 = DB['calls']; T(B.once() and DB['calls'] == c0, '바뀐 것 없으면 다시 보내지 않음(두 번 올리지 않음)')
# 3. 소식 하나 더 → 그 하나만 이어 붙임, 새 줄은 받은 번호로
ids = json.load(open(os.path.join(D, 'board_ids.json'), encoding='utf-8')); nid = int(ids['new:새 측정 M212'])
write({'v': 1, 'items': [
    {'id': None, 'status': 'done', 'title': '새 측정 M212', 'log': [{'at': '2026-12-23T12:05:00+08:00', 'msg': '시작'}, {'at': '2026-12-23T12:40:00+08:00', 'msg': '끝: 불통'}]},
    {'id': 67, 'status': 'review', 'title': '파일의 다른 제목', 'log': [{'at': '2026-12-23T12:06:00+08:00', 'msg': '측정 끝, 대표 확인 대기'}]}]})
T(B.once(), '두 번째 동기화 ok')
nr = DB['rows'][nid]
T(nr['status'] == 'done' and nr['note'].count('시작') == 1 and nr['note'].endswith('[btc 12:40] 끝: 불통'), '새 소식 하나만 이어 붙임, 앞 소식 두 번 안 들어감')
T(DB['rows'][67]['note'].count('측정 끝') == 1 and len([r for r in DB['rows'].values() if r['title'] == '새 측정 M212']) == 1, '67 다시 안 붙임, 새 줄 다시 안 만듦')
# 4. 67 제목이 그 뒤 바뀌면 그때만 보냄
write({'v': 1, 'items': [{'id': 67, 'status': 'review', 'title': '67 새 제목', 'log': []}]})
B.once(); T(DB['rows'][67]['title'] == '67 새 제목', '첫 동기화 뒤 제목이 바뀌면 그 제목을 올림')
# 5. 깨진 파일 → 아무것도 안 보냄
c0 = DB['calls']
with open(os.path.join(D, 'board.json'), 'w', encoding='utf-8') as f: f.write('{"v":1,"items":[{"id":67,')
T(not B.once() and DB['calls'] == c0, '깨진 JSON 이면 보내지 않고 기록만')
# 6. 잘못된 status 는 건너뜀
write({'v': 1, 'items': [{'id': 67, 'status': 'now', 'title': 'x', 'log': [{'at': 'a', 'msg': 'b'}]}]})
c0 = DB['calls']; B.once(); T(DB['calls'] == c0 and DB['rows'][67]['status'] == 'review', "status 'now'·모르는 값은 건너뜀")
# 7. gate 틀림 → 실패, 보낸 기록 안 바뀜
os.environ['LUX_GATE'] = 'wrong'
write({'v': 1, 'items': [{'id': 67, 'status': 'done', 'title': '67 새 제목', 'log': [{'at': 'z', 'msg': '틀린 gate 때'}]}]})
s0 = open(os.path.join(D, 'board_sent.json'), encoding='utf-8').read()
T(not B.once() and DB['rows'][67]['status'] == 'review' and open(os.path.join(D, 'board_sent.json'), encoding='utf-8').read() == s0, 'gate 가 틀리면 아무것도 안 바뀜(다음에 다시 보냄)')
os.environ['LUX_GATE'] = GATE
T(B.once() and DB['rows'][67]['note'].endswith('틀린 gate 때'), 'gate 맞으면 그 소식을 다음 번에 올림')
# 8. gate 가 로그·상태 파일에 없음
txt = ''.join(open(os.path.join(D, f), encoding='utf-8').read() for f in os.listdir(D) if f.endswith(('.log', '.json')))
T(GATE not in txt and 'wrong' not in txt, 'gate 값이 로그·파일에 남지 않음')
# 9. btc AI 가 실제로 쓰는 모양: 맨 위 목록, 글자 id, note "소식 | 소식"
write([{'id': 'btc-20261223-005', 'status': 'doing', 'title': '탐색지도 만들기',
        'note': '2026-12-23T04:23 일 받음(wait) | 2026-12-23T04:23 시작(doing)', 'updated_at': '2026-12-23T04:23:00Z'}])
T(B.once(), '목록 모양 board.json 읽음')
m = [k for k, r in DB['rows'].items() if r['title'] == '탐색지도 만들기']
T(len(m) == 1 and DB['rows'][m[0]]['note'] == '[btc] 2026-12-23T04:23 일 받음(wait)\n[btc] 2026-12-23T04:23 시작(doing)', '글자 id 일 → 새 줄, note 조각을 한 줄씩 ' + str(DB['rows'][m[0]]['note'] if m else ''))
write([{'id': 'btc-20261223-005', 'status': 'done', 'title': '탐색지도 만들기(끝)',
        'note': '2026-12-23T04:23 일 받음(wait) | 2026-12-23T04:23 시작(doing) | 04:50 완료(done): 지도.md'}])
T(B.once(), '목록 모양 두 번째')
m2 = [k for k, r in DB['rows'].items() if r['title'].startswith('탐색지도')]
r = DB['rows'][m2[0]] if m2 else {}
T(len(m2) == 1 and r['status'] == 'done' and r['title'] == '탐색지도 만들기(끝)' and r['note'].count('시작(doing)') == 1 and r['note'].endswith('[btc] 04:50 완료(done): 지도.md'),
  '같은 글자 id → 같은 줄(제목 바뀌어도), 새 조각만 이어 붙임')
write([{'id': '67', 'status': 'done', 'title': '아무 제목', 'note': '숫자 글자 id 끝'}])
c67 = DB['rows'][67]['title']; B.once()
T(DB['rows'][67]['status'] == 'done' and DB['rows'][67]['note'].endswith('[btc] 숫자 글자 id 끝'), '숫자 글자 id "67" 은 현황판 67번 줄')
# 10. 글자 id 를 기존 줄에 짝지어 두면(board_ids.json) 새 줄을 만들지 않고 제목도 덮지 않는다
DB['rows'][71] = {'project': 'btc', 'status': 'doing', 'title': '71 원래 제목', 'note': '71 원래 메모'}
ids = json.load(open(os.path.join(D, 'board_ids.json'), encoding='utf-8')); ids['key:btc-x-001'] = '71'
json.dump(ids, open(os.path.join(D, 'board_ids.json'), 'w', encoding='utf-8'))
n0 = len(DB['rows'])
write([{'id': 'btc-x-001', 'status': 'done', 'title': '짧은 제목', 'note': '시작 | 완료'}])
B.once(); r = DB['rows'][71]
T(len(DB['rows']) == n0 and r['status'] == 'done' and r['title'] == '71 원래 제목' and r['note'] == '71 원래 메모\n[btc] 시작\n[btc] 완료', '짝지은 줄: 상태만 맞추고 제목 그대로, 메모 이어 붙임')
# 11. 선택 칸 owner·prio·why·blocks: 있을 때만 보내고, 이 칸만 바뀐 때도 다시 보낸다. 모양이 틀린 칸은 뺀다
write([{'id': '71', 'status': 'done', 'title': '짧은 제목', 'note': '시작 | 완료'}])
DB['last'] = None; B.once()
T(DB['last'] is None, '칸이 없고 바뀐 것도 없으면 보내지 않음(옛 동작)')
DB['rows'][72] = {'project': 'btc', 'status': 'doing', 'title': '72 제목', 'note': ''}
write([{'id': '72', 'status': 'doing', 'title': '72 제목', 'owner': 'lord', 'prio': 'high', 'why': '  보안 구멍  ', 'blocks': 3}])
B.once(); x = (DB['last'] or [{}])[0]
T(x.get('owner') == 'lord' and x.get('prio') == 'high' and x.get('why') == '보안 구멍' and x.get('blocks') == 3, '칸이 있으면 보냄 ' + json.dumps(x, ensure_ascii=False))
DB['last'] = None; B.once()
T(DB['last'] is None, '같은 칸 값이면 다시 보내지 않음')
write([{'id': '72', 'status': 'doing', 'title': '72 제목', 'owner': 'batch', 'prio': 'high', 'why': '보안 구멍', 'blocks': 3}])
B.once(); x = (DB['last'] or [{}])[0]
T(x.get('owner') == 'batch', '소식·상태·제목이 같고 owner 만 바뀌어도 올라감')
write([{'id': '72', 'status': 'doing', 'title': '72 제목', 'owner': 'nobody', 'prio': 'urgent', 'why': '', 'blocks': 100}])
DB['last'] = None; B.once()
T(DB['last'] is None, '모양이 틀린 칸(owner·prio·why·blocks)은 뺀 채 바뀐 것 없음 → 안 보냄')
srv.shutdown()
print(f'board_sync: {n - bad}/{n}', ('실패 %d' % bad) if bad else '전체 통과'); sys.exit(1 if bad else 0)
