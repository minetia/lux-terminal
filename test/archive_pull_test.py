"""python test/archive_pull_test.py — PC 받기 프로그램(tools/lux_archive_pull.py) 시험. 가짜 서버(이 PC 안, 127.0.0.1)만 쓴다.
보는 것: 받아 저장·확인 뒤에만 ack · 망가진 파일은 ack 안 함 · 이미 받은 파일은 다시 안 받음 · 이름이 같고 내용이 다르면 지우지 않고 .dup ·
         틀린 비밀값 · 폴더 밖 이름 거절 · 비밀값이 기록에 안 남음"""
import gzip, hashlib, http.server, json, os, shutil, sys, tempfile, threading, importlib.util

bad = n = 0
def T(c, m):
    global bad, n
    n += 1
    if not c:
        bad += 1
        print('실패:', m)

GATE = 'g' * 64
FILES = {}      # path -> bytes (저장소)
MAN = {}        # path -> {rows, sha256, pulled}
HITS = {'dl': 0, 'ack': 0}
CORRUPT = set()

def add(path, lines):
    b = gzip.compress(('\n'.join(json.dumps(x, ensure_ascii=False) for x in lines) + '\n').encode())
    FILES[path] = b
    MAN[path] = {'path': path, 'rows': len(lines), 'sha256': hashlib.sha256(b).hexdigest(), 'bytes': len(b), 'pulled': False}

class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _j(self, o, st=200):
        b = json.dumps(o).encode(); self.send_response(st); self.send_header('content-type', 'application/json'); self.end_headers(); self.wfile.write(b)
    def do_GET(self):  # 저장소 받기
        p = self.path.split('/dl/', 1)[1]
        HITS['dl'] += 1
        b = FILES.get(p)
        if b is None: self.send_response(404); self.end_headers(); return
        if p in CORRUPT: b = b[:-3] + b'xxx'
        self.send_response(200); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        if self.headers.get('x-lux-gate') != GATE: return self._j({'ok': False}, 401)
        q = json.loads(self.rfile.read(int(self.headers['content-length'])))
        a = q.get('action')
        if a == 'list': return self._j({'ok': True, 'files': [{k: v for k, v in f.items() if k != 'pulled'} for f in MAN.values() if not f['pulled']][:100]})
        if a == 'url':
            f = MAN.get(q.get('path'))
            return self._j({'ok': True, 'url': BASE + '/dl/' + f['path']} if f and not f['pulled'] else {'ok': False, 'err': 'unknown'})
        if a == 'ack':
            f = MAN.get(q.get('path')); HITS['ack'] += 1
            if not f or f['pulled']: return self._j({'ok': False, 'err': 'unknown'})
            if f['rows'] != q.get('rows') or f['sha256'] != q.get('sha256'): return self._j({'ok': False, 'err': 'mismatch'})
            f['pulled'] = True; FILES.pop(f['path'], None); return self._j({'ok': True})
        self._j({'ok': False}, 400)

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
BASE = 'http://127.0.0.1:%d' % srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
TMP = tempfile.mkdtemp(prefix='luxpull_')
os.environ.update({'LUX_ARCHIVE_URL': BASE + '/fn', 'LUX_ARCHIVE_DIR': TMP, 'LUX_ARCHIVE_ALLOW': BASE, 'LUX_GATE': GATE})
spec = importlib.util.spec_from_file_location('pull', os.path.join(os.path.dirname(__file__), '..', 'tools', 'lux_archive_pull.py'))
P = importlib.util.module_from_spec(spec); spec.loader.exec_module(P)
# 시험은 이 PC 의 진짜 사용자 변수(레지스트리)를 읽지 않는다 — 가짜로 바꿔 끼운다
REG = {'LUX_GATE': ''}
REAL_USER_ENV = getattr(P, 'user_env', lambda name: None)
P.user_env = lambda name: REG.get(name, '')

try:
    # 1. 평소: 3개 받아 저장 → ack → 저장소 비움
    add('klines/spot_15m/2026-11-12.ndjson.gz', [{'cat': 'spot', 'tf': '15m', 't': 1 + i, 'c': 9.5} for i in range(96)])
    add('decision/2026-11-22.ndjson.gz', [{'id': '1', 'why': '혼조 "따옴표"\n줄바꿈'}])
    add('run_log/2026-12-12.ndjson.gz', [{'id': i} for i in range(24)])
    rc = P.main()
    T(rc == 0, '종료코드 0')
    T(not FILES and all(f['pulled'] for f in MAN.values()), '저장소 비움(모두 ack)')
    p1 = os.path.join(TMP, 'klines', 'spot_15m', '2026-11-12.ndjson.gz')
    T(os.path.exists(p1) and len(gzip.decompress(open(p1, 'rb').read()).decode().split('\n')) == 97, 'PC 폴더에 96줄 저장')
    T(json.loads(gzip.decompress(open(os.path.join(TMP, 'decision', '2026-11-22.ndjson.gz'), 'rb').read()).decode().split('\n')[0])['why'].endswith('줄바꿈'), '글 그대로')
    T(not any(x.endswith('.part') for _, _, fs in os.walk(TMP) for x in fs), '임시 파일 안 남음')

    # 2. 망가진 파일: ack 안 함, 저장소에 그대로, PC 에 안 씀
    add('sig_log/2026-12-01.ndjson.gz', [{'id': 5}]); CORRUPT.add('sig_log/2026-12-01.ndjson.gz')
    a0 = HITS['ack']; rc = P.main()
    T(rc == 1 and HITS['ack'] == a0 and 'sig_log/2026-12-01.ndjson.gz' in FILES, '망가진 파일은 ack 안 하고 저장소에 남김')
    T(not os.path.exists(os.path.join(TMP, 'sig_log', '2026-12-01.ndjson.gz')), '망가진 파일은 PC 에 안 씀')
    CORRUPT.clear(); MAN.pop('sig_log/2026-12-01.ndjson.gz'); FILES.pop('sig_log/2026-12-01.ndjson.gz')

    # 3. ack 전에 끊긴 경우: PC 에 이미 같은 파일 → 다시 안 받고 ack 만
    add('exit_log/2026-11-30.ndjson.gz', [{'id': 7}])
    dst = os.path.join(TMP, 'exit_log', '2026-11-30.ndjson.gz'); os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, 'wb').write(FILES['exit_log/2026-11-30.ndjson.gz'])
    d0 = HITS['dl']; rc = P.main()
    T(rc == 0 and HITS['dl'] == d0 and MAN['exit_log/2026-11-30.ndjson.gz']['pulled'], '이미 받은 파일은 내려받지 않고 ack')

    # 4. 같은 이름, 다른 내용(서버가 다시 넣은 경우) → PC 의 옛 파일 안 지우고 .dup1 로 저장
    MAN['run_log/2026-12-12.ndjson.gz']['pulled'] = False
    add('run_log/2026-12-12.ndjson.gz', [{'id': 100}, {'id': 101}])
    rc = P.main()
    T(rc == 0 and os.path.exists(os.path.join(TMP, 'run_log', '2026-12-12.dup1.ndjson.gz')), '다른 내용은 .dup1 로')
    T(len(gzip.decompress(open(os.path.join(TMP, 'run_log', '2026-12-12.ndjson.gz'), 'rb').read()).decode().split('\n')) == 25, '옛 파일 그대로')

    # 5. 폴더 밖 이름 거절
    for bad_name in ['../x.ndjson.gz', 'a/../../x.ndjson.gz', 'C:/x.ndjson.gz', 'a\\b.ndjson.gz', 'a/b.txt']:
        try: P.safe_path(bad_name); T(False, '거절해야 함 ' + bad_name)
        except ValueError: T(True, '')

    # 6. 다른 주소로 받으라 하면 거절
    add('klines/spot_15m/2026-11-13.ndjson.gz', [{'t': 1}])
    P.ALLOW = 'https://only-this.example'; rc = P.main(); P.ALLOW = BASE
    T(rc == 1 and 'klines/spot_15m/2026-11-13.ndjson.gz' in FILES, '허용 주소 아니면 안 받음')
    P.main()

    # 7. 틀린 비밀값
    P_GATE = os.environ['LUX_GATE']; os.environ['LUX_GATE'] = 'wrong'
    T(P.main() == 1, '틀린 비밀값 → 실패'); os.environ['LUX_GATE'] = P_GATE
    os.environ['LUX_GATE'] = ''; T(P.main() == 2, '비밀값 없음 → 2'); os.environ['LUX_GATE'] = P_GATE

    # 7-1. 로그아웃 없이: 프로세스 환경값엔 없고 Windows 사용자 변수(HKCU\Environment)에만 있으면 거기서 읽는다
    add('run_log/2026-12-13.ndjson.gz', [{'id': 1}])
    os.environ['LUX_GATE'] = ''; REG['LUX_GATE'] = GATE
    rc = P.main(); REG['LUX_GATE'] = ''; os.environ['LUX_GATE'] = P_GATE
    T(rc == 0 and MAN['run_log/2026-12-13.ndjson.gz']['pulled'], '사용자 변수에서 읽어 받음')
    os.environ['LUX_GATE'] = ''; REG['LUX_GATE'] = '  '; T(P.main() == 2, '사용자 변수도 비면 2'); REG['LUX_GATE'] = ''; os.environ['LUX_GATE'] = P_GATE
    T(GATE not in open(os.path.join(TMP, 'pull_log.txt'), encoding='utf-8').read(), '사용자 변수에서 읽어도 기록에 비밀값 없음')
    # 진짜 user_env 는 레지스트리 읽기 실패에도 죽지 않고 글자를 돌려준다(값은 찍지 않음)
    T(isinstance(REAL_USER_ENV('LUX_NO_SUCH_NAME_X'), str), '진짜 user_env: 없는 이름 → 빈 글자')

    # 7-2. 작업 스케줄러로 혼자 돌 때: 비밀값 없음도 기록에 남는다
    os.environ['LUX_GATE'] = ''; P.main(); os.environ['LUX_GATE'] = P_GATE
    T('LUX_GATE 없음' in open(os.path.join(TMP, 'pull_log.txt'), encoding='utf-8').read(), '비밀값 없음 → 기록에 남김')
    # 7-3. 로그온 직후 인터넷 안 붙음: 오류로 죽지 않고 1 + 기록
    F0 = P.FUNC; P.FUNC = 'http://127.0.0.1:9/none'
    try: rc = P.main()
    except Exception as e: rc = 'raise %s' % e
    P.FUNC = F0
    T(rc == 1 and '연결 실패' in open(os.path.join(TMP, 'pull_log.txt'), encoding='utf-8').read(), '서버에 못 닿음 → 1, 기록에 연결 실패')

    # 8. 기록에 비밀값 없음
    T(GATE not in open(os.path.join(TMP, 'pull_log.txt'), encoding='utf-8').read(), '기록에 비밀값 없음')
finally:
    srv.shutdown(); shutil.rmtree(TMP, ignore_errors=True)

print('archive_pull: %d/%d 실패' % (bad, n) if bad else 'archive_pull: %d개 모두 통과' % n)
sys.exit(1 if bad else 0)
