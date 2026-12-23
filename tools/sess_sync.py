"""sess_sync.py — PC 의 Claude Code 작업 창 상태를 lux 작업 현황판(작업 창 칸)에 올린다. 설계: E:\\md\\lux\\20261223_작업창_현황_전.md
- 읽는 것: ~/.claude/sessions/*.json 만(.key 등 다른 파일은 열지 않음). 움직임은 projects/<폴더>/<세션>/ 과 memory/ 파일의 시각(열지 않음)
  + 창 프로세스의 CPU 사용 시간으로 본다(세션 파일 시각은 일이 시작·끝날 때만 바뀌어, 긴 일이 "멈춤 의심"으로 잘못 보이지 않게).
- 올리는 것: 프로젝트·창 이름·상태·시각뿐. 세션 번호는 sha256 앞 12자. 경로·pid·계정 번호·대화 글은 올리지 않는다.
- 서버 길: public.lux_sess_put(gate, rows) — 60초마다(바뀐 것 없어도: PC 살아 있음 신호).
- gate 값은 어디에도 찍지 않는다. 공개 키만 쓴다.
- 쓰는 법: python tools/sess_sync.py            (한 번)
           python tools/sess_sync.py --loop 60  (작업 스케줄러가 로그온 때 시작)
           python tools/sess_sync.py --dry      (보내지 않고 보낼 것만 보여 줌)
"""
import ctypes, glob, hashlib, json, os, re, sys, time, urllib.request, urllib.error
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lux_archive_pull import read_gate  # noqa: E402  (gate 를 읽기만, 찍지 않음)

HOME = os.environ.get('LUX_CLAUDE_HOME') or os.path.join(os.path.expanduser('~'), '.claude')
LOG = os.environ.get('LUX_SESS_LOG') or r'E:\md\lux\sess_sync.log'
RPC = (os.environ.get('LUX_SESS_URL') or 'https://bkhnpuymukgsdkbhtnlm.supabase.co') + '/rest/v1/rpc/lux_sess_put'
PK = 'sb_publishable_mrUsmDx87fKoIe9NyhxZmA_kSwK3Cde'   # 공개 키(화면과 같은 것)
GONE_MS = 24 * 3600 * 1000                              # 닫힌 지 하루 넘은 창은 안 올림
SECRETISH = re.compile(r'eyJ[A-Za-z0-9_-]{10,}|sb_s[e]cret_|sk-[A-Za-z0-9]{8,}|[0-9a-fA-F]{32,}|(?i:key|token|secret|pass)\s*[=:]')


def log(msg):
    line = datetime.now().strftime('%Y-%m-%d %H:%M:%S') + ' ' + msg
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except OSError:
        pass
    print(line)


def clean(s, n=40):
    s = str(s or '').strip()[:n]
    return '(가림)' if SECRETISH.search(s) else s


def project(cwd):
    c = str(cwd or '').replace('/', '\\').rstrip('\\').lower()
    if c.endswith('\\btc-pon') or '\\btc-pon\\' in c + '\\':
        return 'btc'
    if c in ('e:', 'e:\\lux') or c.endswith('\\lux'):
        return 'lux'
    return clean(c.split('\\')[-1] or c, 20)


def alive(pid):
    """pid 가 지금 도는가(Windows). 다른 OS 는 os.kill(pid, 0)"""
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if os.environ.get('LUX_SESS_ALIVE'):           # 시험용: "1,2,3"
        return str(pid) in os.environ['LUX_SESS_ALIVE'].split(',')
    if os.name != 'nt':
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    k = ctypes.windll.kernel32
    h = k.OpenProcess(0x1000, False, pid)           # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return False
    try:
        code = ctypes.c_ulong()
        return bool(k.GetExitCodeProcess(h, ctypes.byref(code))) and code.value == 259   # STILL_ACTIVE
    finally:
        k.CloseHandle(h)


SCAN_MAX = 3000          # 한 창에서 시각을 볼 파일 수 상한(느려지지 않게)


def last_act(sid, cwd):
    """그 창이 마지막으로 파일을 바꾼 시각(ms). 파일은 열지 않고 시각만 본다. 없으면 0
    - projects/<폴더>/<세션>/ 아래 전부(하위 에이전트·도구 결과 등)
    - projects/<폴더>/<세션>.jsonl, projects/<폴더>/memory/ (같은 폴더의 다른 창과 겹칠 수 있음 → 멈춤을 늦게 잡는 쪽)"""
    if not sid:
        return 0
    slug = re.sub(r'[^A-Za-z0-9]', '-', str(cwd or ''))
    base = os.path.join(HOME, 'projects', slug)
    best, n = 0, 0
    paths = [os.path.join(base, str(sid) + '.jsonl')]
    for d in (os.path.join(base, str(sid)), os.path.join(base, 'memory')):
        for root, _dirs, files in os.walk(d):
            for f in files:
                paths.append(os.path.join(root, f))
                n += 1
                if n >= SCAN_MAX:
                    break
            if n >= SCAN_MAX:
                break
    for p in paths:
        try:
            best = max(best, int(os.path.getmtime(p) * 1000))
        except OSError:
            pass
    return best


CPU_MIN = 0.2            # 1분에 CPU 0.2초 넘게 쓰면 "움직임"(12-23 실측: 쉬는 창 0.11~0.12초, 일하는 창 0.3~0.5초)
_cpu = {}                # pid → (CPU 초, 잰 시각 ms)


def cpu_sec(pid):
    """pid 가 지금까지 쓴 CPU 초(Windows). 못 재면 None"""
    if os.name != 'nt':
        return None
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return None
    k = ctypes.windll.kernel32
    h = k.OpenProcess(0x1000, False, pid)
    if not h:
        return None
    try:
        a, b, c, d = (ctypes.c_ulonglong() for _ in range(4))
        if not k.GetProcessTimes(h, ctypes.byref(a), ctypes.byref(b), ctypes.byref(c), ctypes.byref(d)):
            return None
        return (c.value + d.value) / 1e7
    finally:
        k.CloseHandle(h)


def cpu_act(pid, now_ms):
    """지난번에 잰 뒤로 CPU 를 꽤 썼으면 now_ms, 아니면 0. 처음 잴 때는 0"""
    c = cpu_sec(pid)
    if c is None:
        return 0
    prev = _cpu.get(pid)
    _cpu[pid] = (c, now_ms)
    if not prev or now_ms <= prev[1]:
        return 0
    need = CPU_MIN * max(1.0, (now_ms - prev[1]) / 60000.0)
    return now_ms if c - prev[0] >= need else 0


def collect(now_ms=None):
    """세션 파일 → 올릴 줄들, 못 읽은 수"""
    now_ms = now_ms or int(time.time() * 1000)
    rows, bad = [], 0
    for p in sorted(glob.glob(os.path.join(HOME, 'sessions', '*.json'))):
        if not re.fullmatch(r'\d+\.json', os.path.basename(p)):   # <pid>.json 만. .key 등은 열지 않음
            continue
        try:
            with open(p, encoding='utf-8') as f:
                j = json.load(f)
            st_at = int(j.get('statusUpdatedAt') or j.get('updatedAt') or j.get('startedAt') or 0)
        except (OSError, ValueError, TypeError):
            bad += 1
            continue
        if not isinstance(j, dict):
            bad += 1
            continue
        live = alive(j.get('pid'))
        raw = str(j.get('status') or '').lower()
        st = 'gone' if not live else ('work' if raw == 'busy' else 'idle' if raw == 'idle' else 'ask' if raw else 'idle')
        seen = max(st_at, int(j.get('updatedAt') or 0))
        if not live and now_ms - seen > GONE_MS:
            continue
        sid = j.get('sessionId')
        act = max(st_at, last_act(sid, j.get('cwd')), cpu_act(j.get('pid'), now_ms) if live else 0)
        rows.append({'k': hashlib.sha256(('lux-sess:' + str(sid or p)).encode()).hexdigest()[:12],
                     'project': project(j.get('cwd')), 'name': clean(j.get('name') or 'claude'),
                     'st': st, 'st_at': st_at, 'act_at': act})
    return rows[:30], bad


def put(gate, rows, bad):
    req = urllib.request.Request(RPC, data=json.dumps({'p_gate': gate, 'p_rows': rows, 'p_bad': bad}).encode(), method='POST',
                                 headers={'content-type': 'application/json', 'apikey': PK})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return {'ok': False, 'err': 'http %d' % e.code}
    except (urllib.error.URLError, OSError, ValueError) as e:
        return {'ok': False, 'err': '연결 실패 %s' % type(e).__name__}


_last_err = [None]


def once(dry=False):
    rows, bad = collect()
    if dry:
        print(json.dumps({'rows': rows, 'bad': bad}, ensure_ascii=False, indent=1))
        return True
    gate = read_gate()
    if not gate:
        log('gate 가 없어 올리지 못함(LUX_GATE)')
        return False
    r = put(gate, rows, bad)
    if not r.get('ok'):
        e = str(r.get('err'))
        if e != _last_err[0]:          # 같은 오류는 한 번만 적음(1분마다 로그가 쌓이지 않게)
            log('올리지 못함: %s' % e)
        _last_err[0] = e
        return False
    if _last_err[0] is not None:
        log('다시 올림(%d줄)' % len(rows))
    _last_err[0] = None
    return True


def main():
    a = sys.argv[1:]
    if '--dry' in a:
        once(dry=True)
        return
    if '--loop' in a:
        sec = max(30, int(a[a.index('--loop') + 1]) if len(a) > a.index('--loop') + 1 else 60)
        log('시작(%d초마다)' % sec)
        while True:
            try:
                once()
            except Exception as e:   # 죽지 않고 다음 번에
                log('오류: %s' % type(e).__name__)
            time.sleep(sec)
    else:
        sys.exit(0 if once() else 1)


if __name__ == '__main__':
    main()
