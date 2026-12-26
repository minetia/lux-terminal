"""lux_archive_pull.py — 대표 PC 쪽: 서버 저장소(lux-archive)에 쌓인 지난 기록을 받아 PC 에 저장한다 (현황 34).

흐름: 목록(list) → 파일마다 받을 주소(url) → 내려받기 → sha256·줄 수 확인 → PC 폴더에 저장 → 디스크에서 다시 읽어 확인 → 확인(ack)
      ack 를 받은 서버만 저장소에서 그 파일을 지운다. 확인이 하나라도 틀리면 ack 하지 않는다(저장소에 그대로 남음).
      PC 가 며칠 꺼져 있었으면 켜졌을 때 쌓인 것을 한꺼번에 받는다. 이미 받은 파일(같은 sha256)은 다시 내려받지 않고 ack 만 한다.

쓰는 법 (Windows):
    set LUX_GATE=...            (관리자 비밀값. 화면·기록에 찍지 않는다. 사용자 환경값으로 한 번 넣어 두면 된다 —
                                 실행 때마다 HKCU\\Environment 를 직접 읽으므로 로그아웃하지 않아도 바로 쓰인다)
    python E:\\lux\\tools\\lux_archive_pull.py
저장 위치: E:\\md\\lux\\archive\\<표>\\[<무리>\\]<날짜>.ndjson.gz   (LUX_ARCHIVE_DIR 로 바꿀 수 있음)
표준 라이브러리만 쓴다. 바깥 주소는 lux-archive 함수와 그 함수가 준 저장소 주소(같은 프로젝트 주소)뿐이다.
"""
import gzip, hashlib, json, os, sys, time, urllib.request, urllib.error

PROJECT = 'https://bkhnpuymukgsdkbhtnlm.supabase.co'
FUNC = os.environ.get('LUX_ARCHIVE_URL') or PROJECT + '/functions/v1/lux-archive'
ROOT = os.environ.get('LUX_ARCHIVE_DIR') or r'E:\md\lux\archive'
ALLOW = os.environ.get('LUX_ARCHIVE_ALLOW') or PROJECT   # 내려받기는 이 주소로 시작할 때만


def call(gate, body, timeout=60):
    req = urllib.request.Request(FUNC, data=json.dumps(body).encode(), method='POST',
                                 headers={'content-type': 'application/json', 'x-lux-gate': gate})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return {'ok': False, 'err': 'http %d' % e.code}
    except (urllib.error.URLError, OSError, ValueError) as e:   # 로그온 직후 인터넷 안 붙음 등: 죽지 않고 다음 번에
        return {'ok': False, 'err': '연결 실패 %s' % type(e).__name__}


def user_env(name):
    """Windows 사용자 변수(HKCU\\Environment)를 직접 읽는다 — 새로 넣은 값을 로그아웃 없이 바로 쓰려고.
    값은 돌려주기만 하고 어디에도 찍지 않는다. Windows 가 아니거나 없으면 빈 글자."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, 'Environment') as k:
            v, _ = winreg.QueryValueEx(k, name)
        return v if isinstance(v, str) else ''
    except Exception:
        return ''


def read_gate():
    """프로세스 환경값 먼저, 없으면 사용자 변수 저장소"""
    return (os.environ.get('LUX_GATE') or '').strip() or (user_env('LUX_GATE') or '').strip()


def safe_path(p):
    """서버가 준 이름을 PC 폴더 안으로만 둔다(.. · 절대경로 · 드라이브 금지)"""
    parts = [x for x in str(p).split('/') if x]
    if not parts or any(x in ('.', '..') or ':' in x or '\\' in x for x in parts):
        raise ValueError('이상한 파일 이름: %r' % p)
    if not parts[-1].endswith('.ndjson.gz'):
        raise ValueError('ndjson.gz 가 아님: %r' % p)
    return os.path.join(ROOT, *parts)


def check(data, f):
    """sha256 과 줄 수가 목록과 같은가"""
    if hashlib.sha256(data).hexdigest() != f['sha256']:
        return 'sha256 다름'
    try:
        n = sum(1 for l in gzip.decompress(data).decode('utf-8').split('\n') if l)
    except Exception as e:  # 망가진 압축
        return '압축 풀기 실패 %s' % e
    return None if n == int(f['rows']) else '줄 수 다름 %d != %s' % (n, f['rows'])


def log(msg):
    os.makedirs(ROOT, exist_ok=True)
    with open(os.path.join(ROOT, 'pull_log.txt'), 'a', encoding='utf-8') as fp:
        fp.write(time.strftime('%Y-%m-%d %H:%M:%S') + ' ' + msg + '\n')


def pull_one(gate, f):
    dst = safe_path(f['path'])
    if os.path.exists(dst):
        with open(dst, 'rb') as fp:
            old = fp.read()
        if check(old, f) is None:      # 이미 받아 둔 같은 파일 → 내려받지 않고 확인만
            r = call(gate, {'action': 'ack', 'path': f['path'], 'rows': f['rows'], 'sha256': f['sha256']})
            return ('있음·확인' if r.get('ok') else '확인 실패 ' + str(r.get('err'))), r.get('ok')
        k = 1                          # 같은 이름의 다른 파일(DB 지우기 전에 끊겼다 다시 넣은 경우) → 지우지 않고 새 이름
        while os.path.exists(dst[:-10] + '.dup%d.ndjson.gz' % k):
            k += 1
        dst = dst[:-10] + '.dup%d.ndjson.gz' % k
    u = call(gate, {'action': 'url', 'path': f['path']})
    if not u.get('ok') or not str(u.get('url', '')).startswith(ALLOW):
        return '주소 못 받음 ' + str(u.get('err')), False
    with urllib.request.urlopen(u['url'], timeout=120) as r:
        data = r.read()
    bad = check(data, f)
    if bad:
        return '받은 파일 확인 실패: ' + bad, False
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + '.part'
    with open(tmp, 'wb') as fp:
        fp.write(data)
        fp.flush()
        os.fsync(fp.fileno())
    os.replace(tmp, dst)
    with open(dst, 'rb') as fp:       # 디스크에서 다시 읽어 확인한 뒤에만 ack
        bad = check(fp.read(), f)
    if bad:
        return '디스크 확인 실패: ' + bad, False
    r = call(gate, {'action': 'ack', 'path': f['path'], 'rows': f['rows'], 'sha256': f['sha256']})
    return ('받음 %d줄 %d바이트' % (int(f['rows']), len(data)) if r.get('ok') else '받았지만 확인(ack) 실패 ' + str(r.get('err'))), bool(r.get('ok'))


def main():
    try:
        sys.stdout.reconfigure(errors='replace')   # Windows 콘솔 글자 문제로 멈추지 않게
    except Exception:
        pass
    gate = read_gate()
    if not gate:
        print('LUX_GATE 환경값이 없습니다. 관리자 비밀값을 사용자 환경값 LUX_GATE 로 넣어 주세요.')
        log('LUX_GATE 없음 — 사용자 환경값을 넣어야 받기 시작')
        return 2
    total = ok = 0
    for _ in range(20):                # 한 번에 최대 100개씩, 20번까지
        L = call(gate, {'action': 'list'})
        if not L.get('ok'):
            print('목록 실패:', L.get('err'))
            log('목록 실패 %s' % L.get('err'))
            return 1
        files = L.get('files') or []
        if not files:
            break
        got = 0
        for f in files:
            total += 1
            try:
                msg, good = pull_one(gate, f)
            except Exception as e:
                msg, good = '오류 %s' % e, False
            ok += 1 if good else 0
            got += 1 if good else 0
            print(f['path'], msg)
            log('%s %s' % (f['path'], msg))
        if got == 0:                    # 하나도 못 받으면 같은 목록을 되풀이하지 않는다
            break
    print('끝: %d개 중 %d개 받음·확인' % (total, ok))
    log('끝 %d/%d' % (ok, total))
    return 0 if ok == total else 1


if __name__ == '__main__':
    sys.exit(main())
