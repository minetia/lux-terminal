# test/e2e29.py — 관리자 [작업 현황] 카드 현황판 + 왼쪽 세로 메뉴 (계획서 docs/plan-orca-board.md §6)
# 실행: python test/e2e29.py   (시험 서버 http://localhost:8792/ 를 먼저 띄운다: python -m http.server 8792. 5005·8005·9005 금지)
# 서버 응답은 route 로 가짜 자료를 준다(진짜 서버에 안 보냄). PC 1280×900 · 휴대폰 iPhone 13 두 번 돈다.
# 스크린샷: E:/lux/shots_20261223/orca_*.png (LUX_SHOTS 로 바꿀 수 있음)
import sys, os, json, re
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright

U = os.environ.get('LUX_U', 'http://localhost:8792/')
SHOTS = os.environ.get('LUX_SHOTS', 'E:/lux/shots_20261223')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(SHOTS, exist_ok=True)
bad = 0
n = 0
FAILS = []


def ck(c, m):
    global bad, n
    n += 1
    if not c:
        bad += 1
        FAILS.append(m)
        print('  [실패]', m, flush=True)
    else:
        print('  [통과]', m, flush=True)


def guard(name, fn):
    """한 덩어리가 예외로 끊겨도 다음 덩어리를 계속 본다(실패 목록을 끝까지 얻기 위해)"""
    try:
        fn()
    except Exception as e:
        ck(False, '%s: 예외 %s %s' % (name, type(e).__name__, str(e).replace('\n', ' ')[:110]))


CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
# e2e28 과 같은 가짜 구글 로그인(관리자 함수 호출용 머리글)
AUTH_JS = """const LuxAuth=(()=>{const g=()=>true;
return{SB:'https://bkhnpuymukgsdkbhtnlm.supabase.co',session:()=>({uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}),headers:async()=>({apikey:'k',authorization:'Bearer FAKE'}),
me:async()=>({ok:true,member:{id:1,code:'L001',name:'x'},adm:true,aal:'aal1',needAal2:false}),safeNext:x=>x||null,start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{}}})();"""

now0 = datetime.now(timezone.utc)


def iso(m):
    return (datetime.now(timezone.utc) - timedelta(minutes=m)).isoformat()


def ms(m):
    return int((datetime.now(timezone.utc) - timedelta(minutes=m)).timestamp() * 1000)


def R(id, project, status, title, owner, up, ow=None, prio=None, why=None, blocks=0, started=None, done=None, worker=None):
    return {'id': id, 'project': project, 'status': status, 'title': title, 'owner': owner, 'owner_at': iso(ow if ow is not None else up),
            'prio': prio, 'prio_by': 'ai' if prio else 'auto', 'prio_why': why, 'blocks': blocks, 'worker': worker,
            'started_at': iso(started) if started is not None else None, 'updated_at': iso(up), 'done_at': iso(done) if done is not None else None, 'note_n': 40}


def board_rows(variant='normal'):
    if variant == 'top':   # 지금 하는 중 두 칸 시험: lux 는 45분 넘게 안 움직인 now 줄, btc 는 일 없음
        return [R(14, 'lux', 'now', '12시 묶음 적용', 'ai', 50, prio='mid', started=70),
                R(7, 'btc', 'done', '옛 끝난 일', 'ai', 4000, done=4000)]
    return [
        R(1, 'lux', 'doing', '화면 정리 일', 'ai', 5, ow=5, prio='low'),
        R(2, 'lux', 'doing', '멈춘 듯한 일', 'ai', 45, ow=90, prio='high', why='다른 일이 기다림'),
        R(3, 'lux', 'review', '주군 확인 일(5시간)', 'lord', 300, ow=300, prio='mid'),
        R(4, 'lux', 'review', '주군 확인 일(7시간)', 'lord', 420, ow=420, prio='mid'),
        R(5, 'lux', 'review', '묶음 SQL 대기', 'batch', 120, ow=120, prio='low'),
        R(6, 'lux', 'done', '오늘 끝난 일', 'ai', 1, prio='low', done=1),
        R(7, 'lux', 'done', '옛날 끝난 일', 'ai', 4300, prio='low', done=4300),
        R(8, 'lux', 'review', '주군 확인 일(하 등급, 오래됨)', 'lord', 400, ow=400, prio='low'),
        R(9, 'lux', 'doing', '보안 구멍 확인', 'ai', 3, ow=3),
        R(10, 'lux', 'doing', '신호 연구', 'ai', 4, ow=4),
        R(11, 'lux', 'doing', '글자 고치기', 'ai', 6, ow=6),
        R(12, 'btc', 'now', 'btc 지금 일', 'ai', 10, ow=10, prio='high', started=25),
        R(13, 'btc', 'doing', '탐색 지도', 'ai', 80, ow=80),
        R(14, 'lux', 'now', '12시 묶음 적용', 'ai', 2, ow=20, prio='mid', started=20),
    ]


EXPECT_ORDER = [4, 2, 12, 3, 14, 10, 9, 8, 5, 13, 11, 1, 6, 7]   # 13:21Z 주군 승인: 제목 낱말은 중까지(9번 보안 구멍 → 중)
NOTE_MARK = '기록-둘째-MARK'


def old_rows(p):
    """옛 work_status_list 모양(owner·prio 칸 없음) — 서버 준비 전 대체 길"""
    if p == 'lux':
        return [{'id': 21, 'status': 'doing', 'title': '옛 doing 일', 'note': '첫\n둘째', 'sort': 1, 'updated_at': iso(5), 'started_at': None},
                {'id': 22, 'status': 'review', 'title': '옛 확인 대기 일', 'note': '', 'sort': 2, 'updated_at': iso(300), 'started_at': None}]
    return [{'id': 23, 'status': 'doing', 'title': '옛 btc 일', 'note': '', 'sort': 3, 'updated_at': iso(80), 'started_at': None}]


SESS = lambda: {'ok': True, 'now': iso(0), 'beat': iso(1), 'bad': 0, 'rows': [
    {'project': 'btc', 'name': 'btc-pon-a9', 'st': 'work', 'st_at': ms(75), 'act_at': ms(45)},
    {'project': 'btc', 'name': 'btc-pon-1c', 'st': 'idle', 'st_at': ms(600), 'act_at': ms(600)},
    {'project': 'lux', 'name': 'claude-33', 'st': 'work', 'st_at': ms(20), 'act_at': ms(2)},
    {'project': 'lux', 'name': 'claude-40', 'st': 'ask', 'st_at': ms(3), 'act_at': ms(3)},
    {'project': 'lux', 'name': 'claude-21', 'st': 'gone', 'st_at': ms(900), 'act_at': ms(900)}]}

MODE = {'board': 'ok', 'prio': 'ok'}
CALLS = []

SIDEVIS = "()=>{const s=document.getElementById('side');if(!s)return false;const c=getComputedStyle(s);if(c.display==='none'||c.visibility==='hidden')return false;const r=s.getBoundingClientRect();return r.width>0&&r.right>2&&r.left<innerWidth-2}"
MAINW = "()=>{const m=document.getElementById('main');return m?m.getBoundingClientRect().width:-1}"
SECVIS = "()=>[...document.querySelectorAll('.msec')].filter(x=>!x.hidden&&getComputedStyle(x).display!=='none').map(x=>x.dataset.sec)"
CLICKMENU = "s=>{const b=document.querySelector('#admenu button[data-sec=\"'+s+'\"]');b.click()}"
IDS = "()=>[...document.querySelectorAll('#wgrid .wcard')].map(x=>+x.dataset.id)"
REP = {'member': '#gfc', 'lux': '#hl', 'ex': '#exc', 'bot': '#botc', 'fut': '#futc', 'tuner': '#tn', 'backup': '#bk', 'server': '#gac2', 'work': '#wgrid'}
WIDTHS = [375, 390, 768, 1280, 1920]
BANNED1 = 'local' + 'Storage.' + 'clear'
BANNED2 = '실' + '거래'


def make_handler(hosts):
    def h(route):
        rq = route.request
        u = rq.url
        m = re.match(r'https?://([^/]+)', u)
        host = m.group(1) if m else ''
        if host.startswith('localhost:'):
            if u.split('?')[0].endswith('/lux_auth.js') and 'admin.html' in (rq.frame.url if rq.frame else ''):
                return route.fulfill(status=200, content_type='application/javascript', body=AUTH_JS)
            return route.continue_()
        hosts.append(host)
        if rq.method == 'OPTIONS':
            return route.fulfill(status=200, headers=CORS, body='')
        fn = u.split('?')[0].rsplit('/', 1)[-1]
        body = {}
        try:
            body = json.loads(rq.post_data or '{}')
        except ValueError:
            pass
        J = lambda o, s=200: route.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o))
        if '/rpc/' in u:
            CALLS.append((fn, body))
        if fn == 'work_board_list':
            if MODE['board'] == '404':
                return J({'message': 'not found'}, 404)
            rows = board_rows('top' if MODE['board'] == 'top' else 'normal')
            return J({'ok': True, 'now': iso(0), 'done_total': 2, 'done_today': 1, 'rows': rows})
        if fn == 'work_status_get':
            return J({'ok': True, 'id': body.get('p_id'), 'note': '[AI] 기록-첫째\n[btc] ' + NOTE_MARK, 'updated_at': iso(5)})
        if fn == 'work_status_list':
            return J(old_rows(body.get('p_project', 'lux')))
        if fn == 'lux_work_prio_set':
            return J({'ok': True, 'id': body.get('p_id'), 'prio': body.get('p_prio')} if MODE['prio'] == 'ok' else {'ok': False, 'err': 'adm'})
        if fn == 'lux_sess_list':
            return J(SESS())
        if host == 'api.bybit.com':
            if 'tickers' in u:
                return J({'retCode': 0, 'result': {'list': [{'symbol': 'BTCUSDT', 'lastPrice': '90000', 'price24hPcnt': '0.01', 'highPrice24h': '1', 'lowPrice24h': '1'}]}})
            return J({'retCode': 0, 'result': {'list': []}})
        if host.endswith('.supabase.co'):
            return J({'message': 'fake'}, 404)
        return route.abort()
    return h


def enter(P, hash_='', stored=None):
    """로그인 표시를 넣고 관리자 화면으로. stored 가 있으면 lux_admin_side 에 그 값을(없으면 키를 지움)"""
    P.goto(U + 'login.html')
    P.wait_for_function('typeof Lux!=="undefined"')
    P.evaluate("st=>{const S=Lux.seed();S.saved=Date.now();localStorage.setItem('lux_terminal_v1',JSON.stringify(S));sessionStorage.setItem('lux_login',JSON.stringify({id:S.members[0].id,at:Date.now()}));if(st===null)localStorage.removeItem('lux_admin_side');else localStorage.setItem('lux_admin_side',st)}", stored)
    P.goto(U + 'admin.html' + hash_)
    P.wait_for_timeout(1500)
    pin(P)


def pin(P):
    if P.is_visible('#pg'):
        P.fill('#pgp', '7777')
        P.click('#pgf button')
        P.wait_for_timeout(2500)


def side_vis(P):
    return P.evaluate(SIDEVIS)


def set_menu(P, want):
    if side_vis(P) != want:
        P.evaluate("document.getElementById('sbtn').click()")
        P.wait_for_timeout(300)


def open_sec(P, sec):
    P.evaluate(CLICKMENU, sec)
    P.wait_for_timeout(150)


def shot(P, name):
    P.screenshot(path=os.path.join(SHOTS, 'orca_' + name + '.png'))


def to_work(P):
    open_sec(P, 'work')
    P.wait_for_function("document.querySelectorAll('#wgrid .wcard').length>0", timeout=8000)


def scroll_to(P, sel, off=10):
    P.evaluate("a=>{const e=document.querySelector(a[0]);if(e)window.scrollTo(0,e.getBoundingClientRect().top+scrollY-a[1])}", [sel, off])
    P.wait_for_timeout(200)


# ---------------------------------------------------------------- 왼쪽 메뉴 (PC)
def menu_pc(P):
    tag = 'pc'
    ck(side_vis(P), f'{tag}: 처음(저장값 없음)에는 왼쪽 메뉴가 펼쳐져 있음')
    ck(P.evaluate("!!document.querySelector('#shell > #side')&&!!document.querySelector('#shell > .main')&&document.querySelectorAll('#shell > .main > .msec').length===9"), f'{tag}: 틀 모양 #shell > #side · #shell > .main > .msec 9개')
    w_open = P.evaluate(MAINW)
    P.evaluate("document.getElementById('sbtn').click()")
    P.wait_for_timeout(300)
    ck(not side_vis(P), f'{tag}: ☰ 누르면 메뉴가 접힘')
    w_closed = P.evaluate(MAINW)
    ck(w_closed > w_open + 100, f'{tag}: 접으면 내용 폭이 넓어짐 {w_open:.0f} → {w_closed:.0f}')
    ck(P.evaluate("localStorage.getItem('lux_admin_side')") == 'c', f'{tag}: 접힘 기억 lux_admin_side=c')
    ck(P.get_attribute('#sbtn', 'aria-expanded') == 'false', f'{tag}: 접힘일 때 aria-expanded=false')
    shot(P, 'pc_closed_menu')
    P.reload()
    P.wait_for_timeout(1500)
    pin(P)
    ck(not side_vis(P), f'{tag}: 새로 고침 뒤에도 접힌 채')
    P.evaluate("document.getElementById('sbtn').click()")
    P.wait_for_timeout(300)
    ck(side_vis(P) and P.evaluate("localStorage.getItem('lux_admin_side')") == 'o', f'{tag}: 다시 펼침 + lux_admin_side=o')
    ck(P.get_attribute('#sbtn', 'aria-expanded') == 'true', f'{tag}: 펼침일 때 aria-expanded=true')
    keys = P.evaluate("()=>Object.keys(localStorage).concat(Object.keys(sessionStorage))")
    ck(all(k.startswith('lux_') for k in keys), f'{tag}: 저장 키가 모두 lux_ 로 시작 {[k for k in keys if not k.startswith("lux_")]}')
    for fn in ('admin.html', 'lux_board.js'):
        t = open(os.path.join(ROOT, fn), encoding='utf-8').read()
        ck(BANNED1 not in t and 'sessionStorage.' + 'clear' not in t, f'{tag}: {fn} 에 저장소 전체 지우기 호출 없음')


# ---------------------------------------------------------------- 휴대폰 서랍
def drawer_phone(P):
    tag = 'phone'
    ck(not side_vis(P), f'{tag}: 저장값이 o 여도 서랍은 닫힌 채 시작')
    ck(P.evaluate("getComputedStyle(document.getElementById('sback')).display==='none'||document.getElementById('sback').hidden"), f'{tag}: 닫혀 있을 땐 뒤 막이 없음')
    shot(P, 'phone_closed_work_menu')
    P.click('#sbtn')
    P.wait_for_timeout(350)
    ck(side_vis(P), f'{tag}: ☰ 누르면 서랍이 열림')
    ck(P.is_visible('#sback'), f'{tag}: 열리면 뒤 막이 보임')
    shot(P, 'phone_drawer_open')
    P.click('#admenu button[data-sec="ex"]')   # 서랍이 열려 있으면 직접 눌러도 눌린다
    P.wait_for_timeout(350)
    ck(P.evaluate(SECVIS) == ['ex'], f'{tag}: 서랍에서 메뉴를 누르면 그 구역으로 감 {P.evaluate(SECVIS)}')
    ck(not side_vis(P) and not P.is_visible('#sback'), f'{tag}: 메뉴를 고르면 서랍이 닫힘')
    P.click('#sbtn')
    P.wait_for_timeout(350)
    P.mouse.click(382, 400)   # 서랍(폭 80%) 밖 어두운 막
    P.wait_for_timeout(350)
    ck(not side_vis(P), f'{tag}: 막을 누르면 닫힘')
    P.click('#sbtn')
    P.wait_for_timeout(350)
    P.keyboard.press('Escape')
    P.wait_for_timeout(350)
    ck(not side_vis(P), f'{tag}: Esc 로 닫힘')
    ck(P.evaluate("localStorage.getItem('lux_admin_side')") in ('o', 'c', None), f'{tag}: 저장값은 o/c 뿐 {P.evaluate("localStorage.getItem(\'lux_admin_side\')")}')


# ---------------------------------------------------------------- 모든 메뉴 연결
def all_menus(P, tag):
    secs = P.eval_on_selector_all('#admenu button[data-sec]', 'e=>e.map(x=>x.dataset.sec)')
    msecs = P.eval_on_selector_all('.msec[data-sec]', 'e=>e.map(x=>x.dataset.sec)')
    ck(len(secs) >= 9 and sorted(secs) == sorted(msecs), f'{tag}: 메뉴 단추 집합 == 구역 집합 ({len(secs)}개) 차이 {sorted(set(secs) ^ set(msecs))}')
    for sec in secs:
        open_sec(P, sec)
        if sec == 'work':
            P.wait_for_timeout(300)
        vis = P.evaluate(SECVIS)
        act = P.eval_on_selector_all('#admenu button.act', 'e=>e.map(x=>x.dataset.sec)')
        cur = P.eval_on_selector_all('#admenu button[aria-current="page"]', 'e=>e.map(x=>x.dataset.sec)')
        hs = P.evaluate('location.hash')
        card = P.evaluate("s=>{const e=document.querySelector('.msec[data-sec=\"'+s+'\"] .card');if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0}", sec)
        inside = P.evaluate("a=>{const e=document.querySelector(a[1]);return !!e&&!!e.closest('.msec')&&e.closest('.msec').dataset.sec===a[0]}", [sec, REP.get(sec, 'body')])
        ck(vis == [sec] and act == [sec] and cur == [sec] and hs == '#' + sec and card and inside,
           f'{tag}: 메뉴 {sec} → 구역 {vis} · act {act} · aria-current {cur} · 해시 {hs} · 대표 {REP.get(sec)} {"있음" if inside else "없음"}')
    for sec in ('server', 'work'):
        P.evaluate("s=>{location.hash=s}", 'member')
        P.evaluate("s=>{location.hash=s}", sec)
        P.wait_for_timeout(200)
        ck(P.evaluate(SECVIS) == [sec], f'{tag}: 해시를 #{sec} 로 바꾸면 그 구역 {P.evaluate(SECVIS)}')


def fresh_hash(P, tag):
    for sec in ('server', 'work'):
        P.goto(U + 'admin.html#' + sec)
        P.wait_for_timeout(1500)
        pin(P)
        P.wait_for_timeout(300)
        act = P.eval_on_selector_all('#admenu button.act', 'e=>e.map(x=>x.dataset.sec)')
        ck(P.evaluate(SECVIS) == [sec] and act == [sec], f'{tag}: 주소에 #{sec} 로 바로 들어가도 그 구역 {P.evaluate(SECVIS)} act {act}')


# ---------------------------------------------------------------- 작업 현황
def work_checks(P, tag):
    phone = tag == 'phone'
    to_work(P)
    P.wait_for_function("document.querySelectorAll('#wchips .wchip').length>0", timeout=8000)
    # 1) 상태 칸
    chips = P.eval_on_selector_all('#wchips .wchip', 'e=>e.map(x=>[x.dataset.chip,x.innerText.replace(/\\s+/g," ").trim(),x.getAttribute("aria-pressed")])')
    d = {c[0]: c[1] for c in chips}
    ck(d.get('ai') == '일하는 중 6' and d.get('lord') == '주군 차례 3' and d.get('batch') == '묶음 대기 1' and d.get('stuck') == '멈춤 의심 2'
       and re.search(r'끝남\s*오늘\s*1\D+전체\s*2', d.get('done', '')) is not None and '전체' in d.get('all', ''), f'{tag}: 상태 칸 숫자 {chips}')
    ck(P.evaluate(IDS) == EXPECT_ORDER, f'{tag}: 전체 카드 14장 순서(상→중→하, 같은 등급은 오래 기다린 줄 위, 끝남은 맨 아래) {P.evaluate(IDS)}')
    scroll_to(P, '#wchips', 80)
    if not phone:
        shot(P, 'pc_open_work' if side_vis(P) else 'pc_closed_work')
    # 칩 걸러보기
    P.click('#wchips [data-chip="lord"]')
    P.wait_for_timeout(200)
    ck(P.evaluate(IDS) == [4, 3, 8] and P.get_attribute('#wchips [data-chip="lord"]', 'aria-pressed') == 'true', f'{tag}: 주군 차례 칸 → 해당 카드만 {P.evaluate(IDS)}')
    P.click('#wchips [data-chip="lord"]')
    P.wait_for_timeout(200)
    ck(len(P.evaluate(IDS)) == 14 and P.get_attribute('#wchips [data-chip="lord"]', 'aria-pressed') == 'false', f'{tag}: 같은 칸 다시 누르면 해제')
    P.click('#wchips [data-chip="batch"]')
    P.wait_for_timeout(200)
    ck(P.evaluate(IDS) == [5], f'{tag}: 묶음 대기 칸 → 5번 하나 {P.evaluate(IDS)}')
    P.click('#wchips [data-chip="ai"]')
    P.wait_for_timeout(200)
    ck(sorted(P.evaluate(IDS)) == [1, 9, 10, 11, 12, 14], f'{tag}: 일하는 중 칸 → 멈춤 의심 줄은 빠짐 {P.evaluate(IDS)}')
    P.click('#wchips [data-chip="done"]')
    P.wait_for_timeout(200)
    ck(P.evaluate(IDS) == [6, 7], f'{tag}: 끝남 칸 → 끝난 줄 둘(오늘 것이 위) {P.evaluate(IDS)}')
    # 2) 주군 차례는 멈춤 의심 아님
    P.click('#wchips [data-chip="stuck"]')
    P.wait_for_timeout(200)
    ids = P.evaluate(IDS)
    ck(sorted(ids) == [2, 13], f'{tag}: 멈춤 의심 칸 → 45분·80분 안 움직인 작업 AI 줄만(주군 차례 5시간 줄 3번 없음) {ids}')
    if not phone:
        scroll_to(P, '#wchips', 80)
        shot(P, 'pc_open_chips_filter' if side_vis(P) else 'pc_closed_chips_filter')
    P.click('#wchips [data-chip="stuck"]')
    P.wait_for_timeout(200)
    bg = P.evaluate("()=>{const q=(i)=>{const e=document.querySelector('#wgrid .wcard[data-id=\"'+i+'\"]');return e?getComputedStyle(e).backgroundColor:null};return [q(2),q(3),q(13)]}")
    cls3 = P.evaluate("()=>{const e=document.querySelector('#wgrid .wcard[data-id=\"3\"]');return e?e.className:''}")
    ck('stuck' not in cls3 and bg[1] != 'rgb(255, 241, 242)' and bg[0] == 'rgb(255, 241, 242)' and bg[2] == 'rgb(255, 241, 242)', f'{tag}: 멈춤 의심 카드만 빨간 바탕, 주군 차례 카드는 아님 {bg}')
    t3 = P.inner_text('#wgrid .wcard[data-id="3"]') if P.query_selector('#wgrid .wcard[data-id="3"]') else ''
    ck('멈춤 의심' not in t3 and '주군' in t3, f'{tag}: 주군 차례 카드 글에 "멈춤 의심" 없음 · "주군" 있음')
    # 3) 등급
    ps = P.evaluate("()=>{const c={high:0,mid:0,low:0};document.querySelectorAll('#wgrid .wcard:not([data-id=\"6\"]):not([data-id=\"7\"])').forEach(e=>{const m=e.className.match(/p-(high|mid|low)/);if(m)c[m[1]]++});return c}")
    sm = P.inner_text('#wpsum').replace('\n', ' ') if P.query_selector('#wpsum') else ''
    ck(ps == {'high': 3, 'mid': 4, 'low': 5} and re.search(r'상\s*3\D+중\s*4\D+하\s*5', sm) is not None, f'{tag}: 위쪽 "상 n · 중 n · 하 n" == 카드에서 센 값 {sm!r} / {ps}')
    cols = P.evaluate("()=>{const o={};['high','mid','low'].forEach(k=>{const e=document.querySelector('#wgrid .wcard.p-'+k);o[k]=e?getComputedStyle(e).borderLeftColor:null});const g={};['high','mid','low'].forEach(k=>{const e=document.querySelector('#wgrid .wpri.'+k);g[k]=e?[getComputedStyle(e).color,e.textContent.trim().slice(0,1)]:null});return [o,g]}")
    ck(cols[0] == {'high': 'rgb(246, 70, 93)', 'mid': 'rgb(224, 161, 0)', 'low': 'rgb(138, 147, 166)'}, f'{tag}: 등급 색 띠 상 빨강/중 노랑/하 회색 {cols[0]}')
    ck(cols[1]['high'] and cols[1]['high'][1] == '상' and cols[1]['mid'][1] == '중' and cols[1]['low'][1] == '하' and cols[1]['high'][0] == 'rgb(246, 70, 93)', f'{tag}: 등급 점에 글자 상/중/하가 같이 있음 {cols[1]}')
    # 4) 6시간 올림
    c4 = P.inner_text('#wgrid .wcard[data-id="4"]')
    c3 = P.inner_text('#wgrid .wcard[data-id="3"]')
    c8 = P.inner_text('#wgrid .wcard[data-id="8"]')
    cl4 = P.get_attribute('#wgrid .wcard[data-id="4"]', 'class')
    ck('상' in c4 and 'p-high' in cl4 and '6시간' in c4, f'{tag}: 주군 차례로 7시간 넘은 중 → 상으로 올려 보임 + 까닭에 6시간 {c4!r}')
    ck('중' in c3 and '6시간' not in c3, f'{tag}: 5시간이면 올리지 않음')
    ck('하' in c8 and '→ 상' not in c8 and 'p-low' in P.get_attribute('#wgrid .wcard[data-id="8"]', 'class'), f'{tag}: 하 등급은 6시간 넘어도 올리지 않음')
    ck(P.evaluate("LuxBoard.state.last.rows.find(r=>r.id===4).prio") == 'mid', f'{tag}: 서버에서 받은 저장값은 그대로 mid(화면에서만 올림)')
    # 5) 자동 기준
    auto = {}
    for i, want in ((9, '중'), (10, '중'), (11, '하'), (13, '하')):
        t = P.inner_text(f'#wgrid .wcard[data-id="{i}"]')
        auto[i] = ('자동' in t) and (want in t) and (re.search(r'p-(high|mid|low)', P.get_attribute(f'#wgrid .wcard[data-id="{i}"]', 'class')).group(1) == {'상': 'high', '중': 'mid', '하': 'low'}[want])
    ck(all(auto.values()), f'{tag}: 등급이 비어 있으면 자동 기준(보안 구멍→중(낱말은 중까지), 신호 연구→중, 그 밖→하) + "자동" 까닭 {auto}')
    # 6) 지금 하는 중 두 칸
    tops = P.eval_on_selector_all('#wtop .wtopc', 'e=>e.map(x=>x.innerText.replace(/\\s+/g," "))')
    ck(len(tops) == 2 and 'LUX' in tops[0] and '12시 묶음 적용' in tops[0] and '언제부터' in tops[0] and '마지막 움직임' in tops[0] and 'BTC' in tops[1] and 'btc 지금 일' in tops[1] and '멈춤 의심' not in ''.join(tops), f'{tag}: LUX·BTC 지금 하는 작업 두 칸 {tops}')
    MODE['board'] = 'top'
    P.click('#wre')
    P.wait_for_function("document.querySelector('#wtop').innerText.includes('지금 하는 일 없음')", timeout=8000)
    tops = P.eval_on_selector_all('#wtop .wtopc', 'e=>e.map(x=>x.innerText.replace(/\\s+/g," "))')
    stk = P.evaluate("()=>{const e=document.querySelector('#wtop .wstk');return e?getComputedStyle(e).color:null}")
    ck(len(tops) == 2 and '12시 묶음 적용' in tops[0] and '멈춤 의심' in tops[0] and stk == 'rgb(246, 70, 93)' and '지금 하는 일 없음' in tops[1], f'{tag}: 50분 안 움직인 지금 일은 빨간 멈춤 의심, 일 없는 쪽은 "지금 하는 일 없음" {tops} {stk}')
    MODE['board'] = 'ok'
    P.click('#wre')
    P.wait_for_function("document.querySelector('#wtop').innerText.includes('btc 지금 일')", timeout=8000)
    # 7) 카드엔 긴 기록 없음
    gt = P.inner_text('#wgrid')
    ck(NOTE_MARK not in gt and all('note' not in r for r in board_rows()), f'{tag}: 카드 글에 긴 기록이 없음(목록 자료에 note 없음)')
    # 8) 카드 펼침
    CALLS.clear()
    P.click('#wgrid .wcard[data-id="3"]')
    P.wait_for_function("document.querySelector('#wdet')&&!document.getElementById('wdet').hidden&&document.getElementById('wdet').innerText.includes('" + NOTE_MARK + "')", timeout=8000)
    gets = [c for c in CALLS if c[0] == 'work_status_get']
    ck(len(gets) == 1 and gets[0][1].get('p_id') == 3, f'{tag}: 카드를 누르면 work_status_get 이 그 번호로 한 번 {gets}')
    # 주군 "수정"(11:43Z): 상세는 카드 격자를 밀지 않는 떠 있는 칸 — PC 오른쪽 칸, 휴대폰 전체 화면 (자세한 폭 검사는 e2e31)
    box = P.evaluate("()=>{const b=document.getElementById('wdet').getBoundingClientRect(),g=document.getElementById('wgrid');return {d:[b.left,b.top,b.right,b.bottom],iw:innerWidth,ih:innerHeight,inGrid:g.contains(document.getElementById('wdet'))}}")
    if phone:
        ck((not box['inGrid']) and box['d'][0] <= 1 and box['d'][1] <= 1 and box['d'][2] >= box['iw'] - 1 and box['d'][3] >= box['ih'] - 1, f'{tag}: 휴대폰 상세는 전체 화면 {box}')
        shot(P, 'phone_detail_full')
    else:
        ck((not box['inGrid']) and box['d'][2] >= box['iw'] - 1 and box['d'][0] >= box['iw'] * 0.45 and box['d'][3] > box['d'][1], f'{tag}: PC 는 화면 오른쪽 칸에 상세가 보임 {box}')
        scroll_to(P, '#wchips', 80)
        shot(P, 'pc_open_detail' if side_vis(P) else 'pc_closed_detail')
    dt = P.inner_text('#wdet')
    ck('주군 확인 일(5시간)' in dt and '기록-첫째' in dt and NOTE_MARK in dt and '등급' in dt, f'{tag}: 상세에 제목·등급·지시/보고 기록 줄')
    if phone:
        P.click('#wdet [data-close]')
    else:
        P.evaluate("document.querySelector('#wgrid .wcard[data-id=\"3\"]').click()")
    P.wait_for_timeout(250)
    ck(P.evaluate("document.getElementById('wdet').hidden||getComputedStyle(document.getElementById('wdet')).display==='none'"), f'{tag}: {"닫기" if phone else "같은 카드를 다시 누르면"} 상세가 닫힘')
    # 9) 격자 칸 수
    cn = P.evaluate("()=>getComputedStyle(document.getElementById('wgrid')).gridTemplateColumns.split(' ').length")
    if phone:
        ck(cn == 1, f'{tag}: 카드 열 수 1 (실제 {cn})')
    else:
        ck(3 <= cn <= 4, f'{tag}: 메뉴 {"펼침" if side_vis(P) else "접힘"} 1280 에서 카드 열 수 3~4 (실제 {cn})')
    # 10) 등급 바꾸기
    P.click('#wgrid .wcard[data-id="3"]')
    P.wait_for_selector('#wpsel', timeout=6000)
    CALLS.clear()
    MODE['prio'] = 'ok'
    P.select_option('#wpsel', 'high')
    P.wait_for_timeout(800)
    pr = [c for c in CALLS if c[0] == 'lux_work_prio_set']
    ck(len(pr) == 1 and pr[0][1].get('p_id') == 3 and pr[0][1].get('p_prio') == 'high', f'{tag}: 등급을 바꾸면 lux_work_prio_set {{p_id:3,p_prio:high}} 한 번 {pr}')
    ck(len([c for c in CALLS if c[0] == 'work_board_list']) >= 1, f'{tag}: 성공하면 목록을 다시 불러옴')
    MODE['prio'] = 'adm'
    if not P.query_selector('#wpsel'):
        P.click('#wgrid .wcard[data-id="3"]')
        P.wait_for_selector('#wpsel', timeout=6000)
    old = P.evaluate("document.getElementById('toast').textContent")
    P.select_option('#wpsel', 'low')
    try:
        P.wait_for_function("o=>document.getElementById('toast').textContent!==o&&!document.getElementById('toast').hidden", arg=old, timeout=3000)
    except Exception:
        pass
    tt = P.evaluate("()=>{const t=document.getElementById('toast');return t.hidden?'':t.textContent}")
    ws = P.evaluate("document.getElementById('wst').textContent")
    ck('관리자' in tt, f'{tag}: 관리자 아님 답이면 한국어 토스트(#toast) {tt!r} (상태줄 #wst: {ws!r})')
    c3 = P.inner_text('#wgrid .wcard[data-id="3"]')
    ck('중' in c3, f'{tag}: 거절되면 카드 등급 그대로(중)')
    MODE['prio'] = 'ok'
    if P.query_selector('#wdet [data-close]') and P.is_visible('#wdet'):
        P.click('#wdet [data-close]')
    # 12) 작업 창 보존
    P.wait_for_function("document.querySelectorAll('#wsess .srow').length>0", timeout=8000)
    box4 = P.eval_on_selector_all('#wsess .sbox', 'e=>e.map(x=>x.innerText.replace(/\\s+/g," "))')
    ck(box4 == ['1 일하는 중', '1 멈춤 의심', '1 확인 필요', '1 끝남'], f'{tag}: 작업 창 숫자 칸 그대로 {box4}')
    ck(P.eval_on_selector_all('#wsess .srow', 'e=>e.length') == 5, f'{tag}: 작업 창 줄 5개 그대로')
    # 17) gofoint 칸
    bk = open('E:/md/lux/backup_20261223/admin.html.5c5c841', encoding='utf-8').read().split('\n')
    cur = open(os.path.join(ROOT, 'admin.html'), encoding='utf-8').read().split('\n')
    line = [l for l in bk if 'id="gfc"' in l]
    ck(len(line) == 1 and line[0] in cur and P.evaluate("()=>{const e=document.getElementById('gfc');return !!e&&e.closest('.msec').dataset.sec==='member'&&typeof LuxBridge==='object'&&!!document.getElementById('gfr')}"), f'{tag}: gofoint 칸(#gfc 줄·gfr·LuxBridge)이 옛 그대로, 회원 구역 안')


def overflow_matrix(P, widths, tag):
    secs = P.eval_on_selector_all('#admenu button[data-sec]', 'e=>e.map(x=>x.dataset.sec)')
    failed = []
    total = 0
    for w in widths:
        P.set_viewport_size({'width': w, 'height': 900})
        P.wait_for_timeout(300)
        for want in (True, False):
            set_menu(P, want)
            for sec in secs:
                open_sec(P, sec)
                if sec == 'work':
                    P.wait_for_timeout(200)
                r = P.evaluate("()=>{const m=document.getElementById('main');return [document.documentElement.scrollWidth<=innerWidth+1,!!m&&m.scrollWidth<=m.clientWidth+1,document.documentElement.scrollWidth,innerWidth]}")
                total += 1
                if not (r[0] and r[1]):
                    failed.append((w, '펼침' if want else '접힘', sec, r))
    ck(not failed, f'{tag}: 가로 넘침 없음 — 구역 {len(secs)} × 폭 {widths} × 메뉴 [펼침·접힘] = {total}곳, 넘친 곳 {failed[:4]}{"…" if len(failed) > 4 else ""} ({len(failed)}곳)')
    set_menu(P, False)


def fallback_check(P, tag):
    MODE['board'] = '404'
    open_sec(P, 'work')
    P.click('#wre')
    P.wait_for_function("document.getElementById('wtop').innerText.includes('서버 준비 전')", timeout=8000)
    P.wait_for_timeout(300)
    ids = P.evaluate(IDS)
    ck(sorted(ids) == [21, 22, 23], f'{tag}: work_board_list 404 → 옛 work_status_list 로 카드가 그려짐 {ids}')
    chips = {c[0]: c[1] for c in P.eval_on_selector_all('#wchips .wchip', 'e=>e.map(x=>[x.dataset.chip,x.innerText.replace(/\\s+/g," ").trim()])')}
    ck(chips.get('stuck') == '멈춤 의심 1' and chips.get('lord') == '주군 차례 1' and chips.get('ai') == '일하는 중 1', f'{tag}: 추정 차례 — 확인 대기(review) 줄은 주군 차례, 멈춤 의심에 안 셈 {chips}')
    stuck_ids = P.evaluate("()=>[...document.querySelectorAll('#wgrid .wcard.stuck')].map(x=>+x.dataset.id)")
    ck(stuck_ids == [23], f'{tag}: 빨간 카드는 btc 80분 줄 하나 {stuck_ids}')
    if tag == 'pc':
        scroll_to(P, '#wtop', 80)
        shot(P, 'pc_fallback')
    MODE['board'] = 'ok'
    P.click('#wre')
    P.wait_for_function("!document.getElementById('wtop').innerText.includes('서버 준비 전')", timeout=8000)


def finish_common(P, errs, hosts, tag):
    ck(not errs, f'{tag}: 페이지 오류 0 {errs[:2]}')
    ck(all(x in ('api.bybit.com', 'bkhnpuymukgsdkbhtnlm.supabase.co') for x in hosts), f'{tag}: 나간 주소 {sorted(set(hosts))}')
    body = P.inner_text('body')
    ck(BANNED2 not in body, f'{tag}: 화면에 금지 낱말 없음')
    keys = P.evaluate("()=>Object.keys(localStorage).concat(Object.keys(sessionStorage))")
    ck(all(k.startswith('lux_') for k in keys), f'{tag}: lux_ 아닌 저장 키 없음 {[k for k in keys if not k.startswith("lux_")]}')


def run():
    with sync_playwright() as pw:
        # ================= PC =================
        br = pw.chromium.launch()
        cx = br.new_context(viewport={'width': 1280, 'height': 900}, device_scale_factor=1, locale='ko-KR')
        cx.set_default_timeout(5000)
        hosts = []
        cx.route('**/*', make_handler(hosts))
        P = cx.new_page()
        errs = []
        P.on('pageerror', lambda e: errs.append(str(e)))
        print('== PC 1280×900')
        enter(P, '', None)
        guard('pc 메뉴', lambda: menu_pc(P))
        guard('pc 모든 메뉴', lambda: all_menus(P, 'pc'))
        guard('pc 주소 해시', lambda: fresh_hash(P, 'pc'))
        enter(P, '', 'o')
        guard('pc 작업 현황(메뉴 펼침)', lambda: work_checks(P, 'pc'))
        guard('pc 1920 접힘 사진', lambda: (set_menu(P, False), P.set_viewport_size({'width': 1920, 'height': 1000}), P.wait_for_timeout(300), to_work(P), scroll_to(P, '#wchips', 80), shot(P, 'pc_1920_closed'),
                                          ck(3 <= P.evaluate("getComputedStyle(document.getElementById('wgrid')).gridTemplateColumns.split(' ').length") <= 4, 'pc: 1920 폭·메뉴 접힘에서 카드 열 수 3~4 (실제 %s)' % P.evaluate("getComputedStyle(document.getElementById('wgrid')).gridTemplateColumns.split(' ').length")),
                                          P.set_viewport_size({'width': 1280, 'height': 900}), P.wait_for_timeout(300)))
        guard('pc 메뉴 접힘 작업 현황', lambda: (enter(P, '', 'c'), ck(not side_vis(P), 'pc: 저장값 c 로 시작하면 접힌 채'), work_checks(P, 'pc')))
        guard('pc 다른 구역 사진', lambda: (set_menu(P, True), open_sec(P, 'member'), P.wait_for_timeout(500), shot(P, 'pc_member')))
        guard('pc 가로 넘침', lambda: overflow_matrix(P, WIDTHS, 'pc'))
        P.set_viewport_size({'width': 1280, 'height': 900})
        P.wait_for_timeout(300)
        guard('pc 대체 길', lambda: fallback_check(P, 'pc'))
        guard('pc 공통', lambda: finish_common(P, errs, hosts, 'pc'))
        br.close()
        # ================= 휴대폰 =================
        br = pw.chromium.launch()
        cx = br.new_context(**dict(pw.devices['iPhone 13']))
        cx.set_default_timeout(5000)
        hosts = []
        cx.route('**/*', make_handler(hosts))
        P = cx.new_page()
        errs = []
        P.on('pageerror', lambda e: errs.append(str(e)))
        print('== 휴대폰 iPhone 13')
        enter(P, '', 'o')
        guard('phone 서랍', lambda: drawer_phone(P))
        guard('phone 모든 메뉴', lambda: all_menus(P, 'phone'))
        guard('phone 작업 현황', lambda: work_checks(P, 'phone'))
        guard('phone 닫힌 작업 현황 사진', lambda: (to_work(P), scroll_to(P, '#wchips', 80), shot(P, 'phone_closed_work')))
        guard('phone 서버 사진', lambda: (open_sec(P, 'server'), P.wait_for_timeout(500), shot(P, 'phone_server')))
        guard('phone 가로 넘침', lambda: overflow_matrix(P, [390], 'phone'))
        guard('phone 대체 길', lambda: fallback_check(P, 'phone'))
        guard('phone 공통', lambda: finish_common(P, errs, hosts, 'phone'))
        br.close()
    print('e29: %d/%d' % (n - bad, n), ('실패 %d' % bad) if bad else '전체 통과')
    if FAILS:
        print('--- 실패 목록 ---')
        for i, f in enumerate(FAILS, 1):
            print('%2d. %s' % (i, f[:170]))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    run()
