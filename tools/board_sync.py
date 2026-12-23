"""board_sync.py — btc-pon 작업 현황 파일(E:\\md\\btc-pon\\board.json)을 lux 작업 현황판(project='btc')에 올린다.
형식: E:\\md\\btc-pon\\board_형식.md
- 서버 길: public.lux_board_put(gate, items) — gate 가 맞을 때만, btc 줄만, note 는 이어 붙이기만(lux_21).
- 덮어쓰기 금지: 이미 올린 소식(at+msg)은 board_sent.json 에 적어 두고 다시 올리지 않는다.
- gate 값은 어디에도 찍지 않는다(로그·화면·파일). 공개 키만 쓴다.
- 쓰는 법: python tools/board_sync.py            (한 번)
           python tools/board_sync.py --loop 300 (5분마다, 작업 스케줄러가 로그온 때 시작)
           python tools/board_sync.py --dry      (서버에 보내지 않고 보낼 것만 보여 줌)
"""
import hashlib, json, os, sys, time, urllib.request, urllib.error
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lux_archive_pull import read_gate  # noqa: E402  (gate 를 읽기만, 찍지 않음)

DIR = os.environ.get('LUX_BOARD_DIR') or r'E:\md\btc-pon'
SRC = os.path.join(DIR, 'board.json')
IDS = os.path.join(DIR, 'board_ids.json')     # 새 일(번호 없음) → 받은 번호
SENT = os.path.join(DIR, 'board_sent.json')   # 줄 번호 → {status, title, sent:[소식 지문]}
LOG = os.path.join(DIR, 'board_sync.log')
RPC = (os.environ.get('LUX_BOARD_URL') or 'https://bkhnpuymukgsdkbhtnlm.supabase.co') + '/rest/v1/rpc/lux_board_put'
PK = 'sb_publishable_mrUsmDx87fKoIe9NyhxZmA_kSwK3Cde'   # 공개 키(화면과 같은 것)
ST = ('doing', 'review', 'wait', 'done')
OWN = ('ai', 'lord', 'batch')
PRI = ('high', 'mid', 'low')


def log(msg):
    line = datetime.now().strftime('%Y-%m-%d %H:%M:%S') + ' ' + msg
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except OSError:
        pass
    print(line)


def jload(p, d):
    try:
        with open(p, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return d


def jsave(p, o):
    tmp = p + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(o, f, ensure_ascii=False, indent=1)
    os.replace(tmp, p)


def fp(e):
    return hashlib.sha256((str(e.get('at', '')) + '|' + str(e.get('msg', ''))).encode()).hexdigest()[:16]


def hhmm(at):
    try:
        return datetime.fromisoformat(str(at).replace('Z', '+00:00')).astimezone().strftime('%H:%M')
    except ValueError:
        return '--:--'


def newkey(it):
    """번호 없는 새 일의 열쇠: 글자 id 가 있으면 그것(제목이 바뀌어도 같은 줄), 없으면 제목(처음 적은 것)"""
    rid = it.get('id')
    if isinstance(rid, str) and rid.strip() and not rid.strip().isdigit():
        return 'key:' + rid.strip()
    return 'new:' + str(it.get('title', '')).strip()


def dbid(it):
    """현황판 줄 번호(숫자 id 또는 숫자 글자)면 int, 아니면 None"""
    rid = it.get('id')
    if isinstance(rid, bool):
        return None
    if isinstance(rid, int):
        return rid
    if isinstance(rid, str) and rid.strip().isdigit():
        return int(rid.strip())
    return None


def entries(it):
    """소식 목록. log:[{at,msg}] 또는 note:"소식 | 소식 | …"(btc AI 가 쓰는 모양) 둘 다 읽는다"""
    lg = it.get('log')
    if isinstance(lg, list):
        return [e for e in lg if isinstance(e, dict) and e.get('msg')]
    nt = it.get('note')
    if isinstance(nt, str):
        return [{'at': '', 'msg': s.strip()} for s in nt.split('|') if s.strip()]
    return []


def normalize(board):
    """맨 위가 목록이면 {items: 목록} 으로 본다. 모양이 틀리면 None"""
    if isinstance(board, list):
        return {'items': board}
    if isinstance(board, dict) and isinstance(board.get('items'), list):
        return board
    return None


def meta(it):
    """선택 칸 owner·prio·why·blocks (lux_26 서버에서 쓰임). 없거나 모양이 틀린 칸은 뺀다 — 옛 서버에는 영향 없음"""
    m = {}
    if it.get('owner') in OWN:
        m['owner'] = it['owner']
    if it.get('prio') in PRI:
        m['prio'] = it['prio']
    w = it.get('why')
    if isinstance(w, str) and w.strip():
        m['why'] = w.strip()[:120]
    b = it.get('blocks')
    if isinstance(b, int) and not isinstance(b, bool) and 0 <= b <= 99:
        m['blocks'] = b
    return m


def plan(board, ids, sent):
    """보낼 것 [(열쇠, 보낼 항목, 새로 올린 소식 지문들)]. 바뀐 것이 없으면 보내지 않는다"""
    out = []
    for it in board.get('items', []):
        if not isinstance(it, dict):
            continue
        st = it.get('status')
        if st not in ST:
            log('건너뜀: status 가 올바르지 않음 %r (%s)' % (st, str(it.get('title', ''))[:40]))
            continue
        rid = dbid(it)
        key = str(rid) if rid is not None else ids.get(newkey(it))
        prev = sent.get(str(key), {}) if key else {}
        done = set(prev.get('sent', []))
        new = [e for e in entries(it) if fp(e) not in done]
        add = '\n'.join(('[btc %s] ' % hhmm(e['at']) if e.get('at') else '[btc] ') + str(e['msg']).strip() for e in new)
        title = str(it.get('title', '')).strip()
        mt = meta(it)
        if key and not new and prev.get('status') == st and prev.get('title') == title and (not mt or prev.get('meta') == mt):
            continue
        # 이미 있던 줄(파일에 번호가 있고 처음 맞추는 때)은 제목을 덮지 않는다 — 상태만 맞추고 소식은 이어 붙인다
        #   (숫자 id 이든, board_ids.json 으로 기존 줄에 짝지은 글자 id 이든 같다. 새 줄만 제목을 보낸다)
        send_title = title if (key is None or (prev.get('title') is not None and prev.get('title') != title)) else ''
        x = {'status': st, 'title': send_title, 'add': add}
        x.update(mt)   # 칸이 있을 때만 보냄
        if key:
            x['id'] = int(key)
        out.append((key or newkey(it), x, [fp(e) for e in new], newkey(it), title))
    return out


def put(gate, items):
    req = urllib.request.Request(RPC, data=json.dumps({'p_gate': gate, 'p_items': items}).encode(), method='POST',
                                 headers={'content-type': 'application/json', 'apikey': PK})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return {'ok': False, 'err': 'http %d' % e.code}
    except (urllib.error.URLError, OSError, ValueError) as e:
        return {'ok': False, 'err': '연결 실패 %s' % type(e).__name__}


def once(dry=False):
    try:
        board = jload(SRC, None)
    except (ValueError, OSError) as e:
        log('board.json 을 읽지 못해 아무것도 올리지 않음: %s' % type(e).__name__)
        return False
    if board is None:
        return True   # 파일이 아직 없음 — 할 일 없음
    board = normalize(board)
    if board is None:
        log('board.json 모양이 올바르지 않아 아무것도 올리지 않음')
        return False
    ids, sent = jload(IDS, {}), jload(SENT, {})
    todo = plan(board, ids, sent)
    if not todo:
        return True
    if dry:
        for k, x, _, _, _ in todo:
            print('보낼 것', k, json.dumps(x, ensure_ascii=False)[:300])
        return True
    gate = read_gate()
    if not gate:
        log('gate 가 없어 올리지 못함(LUX_GATE)')
        return False
    r = put(gate, [x for _, x, _, _, _ in todo][:30])
    if not r.get('ok'):
        log('올리지 못함: %s' % r.get('err'))
        return False
    res = r.get('res') or []
    for i, (k, x, fps, nk, ft) in enumerate(todo[:30]):
        a = res[i] if i < len(res) else {}
        if not a.get('ok'):
            log('줄 %s 실패: %s' % (k, a.get('err')))
            continue
        rid = str(a['id'])
        if a.get('new'):
            ids[nk] = rid
        p = sent.get(rid, {'sent': []})
        p['status'], p['title'] = x['status'], ft   # 파일의 제목을 적어 둔다(다음에 바뀔 때만 보냄)
        mt = {k: x[k] for k in ('owner', 'prio', 'why', 'blocks') if k in x}
        if mt:
            p['meta'] = mt   # 이 칸만 바뀐 때도 다시 보내기 위해
        p['sent'] = list(dict.fromkeys(p.get('sent', []) + fps))
        sent[rid] = p
    jsave(IDS, ids)
    jsave(SENT, sent)
    log('올림 %d줄' % len(todo[:30]))
    return True


def main():
    a = sys.argv[1:]
    if '--dry' in a:
        once(dry=True)
        return
    if '--loop' in a:
        sec = max(60, int(a[a.index('--loop') + 1]) if len(a) > a.index('--loop') + 1 else 300)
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
