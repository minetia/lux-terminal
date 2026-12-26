# test/e2e31.py — [작업 현황] 상세를 펼쳐도 카드 줄이 망가지지 않기 (대표 "수정" 2026-12-23 11:43Z)
# 실행: python test/e2e31.py  (시험 서버 http://localhost:8792/ 먼저: python -m http.server 8792. 5005·8005·9005 금지)
# e2e29 의 가짜 서버·입장 도우미를 그대로 쓴다(진짜 서버에 안 보냄).
# 확인: PC 1024·1280·1366·1920(메뉴 펼침) 상세 펼침 때 카드 폭 ≥ 260 · 열 수 그대로 · 상세가 화면 안
#       휴대폰 상세 = 전체 화면 · 닫기/Esc · 빈 값("시작 시각 기록 없음") 안 보임 · 끝난 줄 등급 표시 없음
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import e2e29 as T
from playwright.sync_api import sync_playwright

R = T.R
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
    try:
        fn()
    except Exception as e:
        ck(False, '%s: 예외 %s %s' % (name, type(e).__name__, str(e).replace('\n', ' ')[:120]))


LONG = '서버·화면 판단 대조표 + 관리자 대조 칸 + 서버 장부 전환 계획 — 남은 것: 러너 배포'


def rows(variant='normal'):
    return [
        R(31, 'lux', 'review', LONG, 'lord', 300, ow=300),                       # 시작 시각 없음, 제목 길다
        R(32, 'lux', 'done', '장부 정리 옛 일(끝남)', 'ai', 1200, done=1200),        # 제목에 '장부' — 끝났으니 등급 없음
        R(33, 'lux', 'done', '오늘 끝난 일', 'ai', 2, prio='high', done=2),         # 서버 등급이 있어도 끝나면 표시 없음
        R(34, 'lux', 'doing', '화면 고치기', 'ai', 3, ow=3, prio='low', started=30),
        R(35, 'btc', 'now', 'btc 지금 일(시작 시각 빈 줄)', 'ai', 2, ow=2, prio='mid'),
        R(36, 'lux', 'now', 'lux 지금 일', 'ai', 2, ow=2, prio='mid', started=20),
        R(37, 'lux', 'wait', '2단계 서버 이력(장부 오래된 기록)', 'ai', 115, ow=115),   # 등급 칸 비어 있음 → 자동
        R(38, 'lux', 'doing', '멈춘 lux 일', 'ai', 90, ow=90, prio='low'),      # 멈춤 의심
        R(39, 'btc', 'doing', '멈춘 btc 일', 'ai', 75, ow=75, prio='low'),      # 멈춤 의심

    ] + [R(40 + i, 'lux', 'doing', '카드 채우기 %d 번째 일 제목 조금 길게' % i, 'ai', 5 + i, ow=5 + i, prio='low') for i in range(8)]


T.board_rows = rows
# 대표가 보낸 사진(13:40Z)과 같은 모양: 창은 끝남인데 그 프로젝트 줄은 멈춤 의심
T.SESS = lambda: {'ok': True, 'now': T.iso(0), 'beat': T.iso(1), 'bad': 0, 'rows': [
    {'project': 'btc', 'name': 'btc-pon-1c', 'st': 'idle', 'st_at': T.ms(2880), 'act_at': T.ms(44)},
    {'project': 'btc', 'name': 'btc-pon-a9', 'st': 'work', 'st_at': T.ms(175), 'act_at': T.ms(0)},
    {'project': 'lux', 'name': 'claude-21', 'st': 'idle', 'st_at': T.ms(900), 'act_at': T.ms(600)},
    {'project': 'lux', 'name': 'claude-33', 'st': 'idle', 'st_at': T.ms(60), 'act_at': T.ms(3)}]}

CARDW = "()=>[...document.querySelectorAll('#wgrid .wcard')].map(e=>Math.round(e.getBoundingClientRect().width))"
COLS = "()=>getComputedStyle(document.getElementById('wgrid')).gridTemplateColumns.split(' ').length"
DET = "()=>{const d=document.getElementById('wdet');if(!d||d.hidden)return null;const b=d.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height,iw:innerWidth,ih:innerHeight,disp:getComputedStyle(d).display}}"
OPEN = "()=>{const d=document.getElementById('wdet');return !!d&&!d.hidden&&getComputedStyle(d).display!=='none'}"


def open_card(P, i):
    P.evaluate("i=>document.querySelector('#wgrid .wcard[data-id=\"'+i+'\"]').click()", i)
    P.wait_for_function(OPEN, timeout=6000)
    P.wait_for_function("document.getElementById('wdet').innerText.includes('" + T.NOTE_MARK + "')", timeout=8000)
    P.wait_for_timeout(250)


def close_det(P):
    if P.evaluate(OPEN):
        P.evaluate("document.querySelector('#wdet [data-close]').click()")
        P.wait_for_timeout(200)


def pc_width(P, w, h):
    P.set_viewport_size({'width': w, 'height': h})
    P.wait_for_timeout(300)
    T.set_menu(P, True)
    T.to_work(P)
    close_det(P)
    P.wait_for_timeout(200)
    c0 = P.evaluate(COLS)
    w0 = P.evaluate(CARDW)
    open_card(P, 31)
    c1 = P.evaluate(COLS)
    w1 = P.evaluate(CARDW)
    d = P.evaluate(DET)
    tag = 'pc %d (메뉴 펼침)' % w
    ck(min(w1) >= 260, f'{tag}: 상세를 펼쳐도 카드 폭이 모두 260 이상 (가장 좁은 {min(w1)})')
    ck(c1 == c0 and abs(min(w1) - min(w0)) <= 2, f'{tag}: 상세를 펼쳐도 카드 열 수·폭 그대로 {c0}→{c1}, {min(w0)}→{min(w1)}')
    ck(d and d['r'] <= d['iw'] + 1 and d['l'] >= 0 and d['t'] >= -1 and d['b'] <= d['ih'] + 1 and d['w'] >= 320, f'{tag}: 상세가 화면 안 오른쪽 칸으로 보임 {d}')
    ck(d and d['l'] >= d['iw'] * 0.45, f'{tag}: 상세는 오른쪽에 붙음 (왼쪽 {d and round(d["l"])} / 폭 {w})')
    tw = P.evaluate("()=>Math.round(document.querySelector('#wgrid .wcard[data-id=\"31\"] .wct').getBoundingClientRect().width)")
    ck(tw >= 180, f'{tag}: 긴 제목 칸 폭 180 이상이라 두세 글자마다 끊기지 않음 (제목 폭 {tw})')
    T.scroll_to(P, '#wchips', 80)
    P.screenshot(path=os.path.join(T.SHOTS, 'fix_detail_pc_%d.png' % w))
    close_det(P)
    ck(not P.evaluate(OPEN), f'{tag}: 닫기 누르면 상세 닫힘')


def pc(P):
    for w, h in ((1024, 768), (1280, 900), (1366, 768), (1920, 1000)):
        guard('pc %d' % w, lambda: pc_width(P, w, h))
    P.set_viewport_size({'width': 1280, 'height': 900})
    P.wait_for_timeout(300)
    common(P, 'pc')
    guard('pc 작업 창', lambda: sess(P, 'pc'))


def common(P, tag):
    T.to_work(P)
    close_det(P)
    # 빈 값 숨김

    open_card(P, 31)
    dt = P.inner_text('#wdet')
    ck('시작 시각 기록 없음' not in dt and '\n시작 ' not in dt, f'{tag}: 상세에 빈 시작 칸이 안 보임')
    ck(LONG in dt and T.NOTE_MARK in dt, f'{tag}: 상세에 제목·기록은 보임')
    # Esc 로 닫기
    P.keyboard.press('Escape')
    P.wait_for_timeout(250)
    ck(not P.evaluate(OPEN), f'{tag}: Esc 로 상세 닫힘')
    # 끝난 줄 등급 없음
    for i in (32, 33):
        q = '#wgrid .wcard[data-id="%d"]' % i
        info = P.evaluate("q=>{const e=document.querySelector(q);return e?{pri:!!e.querySelector('.wpri'),cls:e.className,txt:e.innerText}:null}", q)
        ck(info and not info['pri'] and 'p-high' not in info['cls'] and 'p-mid' not in info['cls'] and '자동' not in info['txt'] and '끝남' in info['txt'],
           f'{tag}: 끝난 줄 {i} 카드에 등급 점·까닭 없음 {info}')
    # 대표 승인(13:21Z): 제목 낱말만으로는 '중'까지. '상'은 직접 정함·다른 일 2개 이상 기다림·대표 차례 6시간 넘음 때만
    k = P.evaluate("()=>{const c=document.querySelector('#wgrid .wcard[data-id=\"37\"]');return c?{cls:c.className,txt:c.innerText}:null}")
    ck(k and 'p-mid' in k['cls'] and '중' in k['txt'] and '장부' in k['txt'], f"{tag}: 제목에 '장부'가 있는 작업 AI 줄은 '중' {k}")
    ap = P.evaluate("()=>[LuxBoard.autoPrio({title:'장부 보안 러너'}).prio,LuxBoard.autoPrio({title:'신호 연구'}).prio,LuxBoard.autoPrio({title:'글자'}).prio,LuxBoard.autoPrio({title:'x',blocks:2}).prio,LuxBoard.effPrio({title:'x',prio:'high',status:'doing'},Date.now()).prio]")
    ck(ap == ['mid', 'mid', 'low', 'high', 'high'], f'{tag}: 자동 등급 규칙(낱말 상→중, 기다림 2개→상, 직접 정한 상 그대로) {ap}')
    open_card(P, 32)
    dt = P.inner_text('#wdet')
    ck('등급' not in dt and not P.query_selector('#wpsel'), f'{tag}: 끝난 줄 상세에 등급 줄·등급 바꾸기 없음')
    close_det(P)


def sess(P, tag):
    """대표 14:04Z: 단추 줄 하나만. 작업 창 카드·숫자 칸·지금 하는 작업 칸 없음, 작업 창 상태는 한 줄 글자로. 숫자는 단추로만"""
    T.to_work(P)
    close_det(P)
    P.wait_for_function("document.getElementById('wsess').innerText.includes('PC')", timeout=8000)
    P.wait_for_timeout(300)
    n = P.evaluate("()=>({srow:document.querySelectorAll('#wsess .srow').length,sbox:document.querySelectorAll('#wsess .sbox,#wsess .sboxes').length,topc:document.querySelectorAll('#wtop .wtopc').length})")
    ck(n == {'srow': 0, 'sbox': 0, 'topc': 0}, f'{tag}: 작업 창 카드·숫자 칸·지금 하는 작업 칸 모두 없음 {n}')
    line = P.inner_text('#wsess').replace('\n', ' ')
    ck('PC 켜짐' in line and 'LUX 3분 전' in line and 'BTC 방금' in line and line.count('PC') == 1, f'{tag}: 작업 창 상태는 한 줄 글자 {line!r}')
    hs = P.evaluate("()=>Math.round(document.getElementById('wsess').getBoundingClientRect().height)")
    ck(hs <= 60, f'{tag}: 상태 글 줄 높이 작음 ({hs}px)')
    chip = P.eval_on_selector('#wchips [data-chip="stuck"] b', 'e=>+e.textContent')
    cards = P.eval_on_selector_all('#wgrid .wcard.stuck', 'e=>e.length')
    ck(chip == cards == 2, f'{tag}: 멈춤 의심은 단추 숫자 {chip} = 빨간 카드 {cards}')
    body = P.inner_text('#wbox')
    ck(body.count('멈춤 의심') == 1 + cards, f'{tag}: "멈춤 의심" 글자는 단추 1 + 해당 카드에만 (전체 {body.count("멈춤 의심")})')
    ys = P.evaluate("()=>['wchips','wpf','wre','wsess','wgrid'].map(i=>Math.round(document.getElementById(i).getBoundingClientRect().top))")
    ck(ys[0] < ys[3] and ys[1] < ys[3] and ys[2] <= ys[3] and ys[3] < ys[4], f'{tag}: 단추 줄 → 상태 한 줄 → 카드 차례 {ys}')
    hy = P.evaluate("()=>{const h=document.querySelector('#wbox h2').getBoundingClientRect().bottom,c=document.getElementById('wchips').getBoundingClientRect().top;return c-h}")
    ck(0 <= hy < 40, f'{tag}: 단추 줄이 "작업 현황" 제목 바로 밑 (간격 {hy:.0f})')
    # 단추로 걸러보기: 멈춤 의심 + LUX → 멈춘 lux 일 하나
    P.evaluate("document.querySelector('#wchips [data-chip=\"stuck\"]').click()")
    P.evaluate("document.querySelector('#wpf [data-pf=\"lux\"]').click()")
    P.wait_for_timeout(250)
    ids = P.evaluate(T.IDS)
    ck(ids == [38], f'{tag}: [멈춤 의심]+[LUX] → 그 줄만 {ids}')
    T.scroll_to(P, '#wbox', 10)
    P.screenshot(path=os.path.join(T.SHOTS, 'fix_one_row_%s.png' % tag))
    P.evaluate("document.querySelector('#wchips [data-chip=\"all\"]').click()")
    P.evaluate("document.querySelector('#wpf [data-pf=\"all\"]').click()")
    P.wait_for_timeout(200)

def phone(P):
    guard('phone 작업 창', lambda: sess(P, 'phone'))
    T.to_work(P)
    open_card(P, 31)
    d = P.evaluate(DET)
    ck(d and d['l'] <= 1 and d['t'] <= 1 and d['w'] >= d['iw'] - 2 and d['h'] >= d['ih'] - 2, f'phone: 상세가 전체 화면으로 뜸 {d}')
    cl = P.evaluate("()=>{const b=document.querySelector('#wdet [data-close]');if(!b)return null;const r=b.getBoundingClientRect();return [r.top,r.bottom,innerHeight]}")
    ck(cl and cl[0] >= 0 and cl[1] <= cl[2], f'phone: 닫기 단추가 처음 화면 안에 보임 {cl}')
    P.screenshot(path=os.path.join(T.SHOTS, 'fix_detail_phone.png'))
    P.evaluate("document.querySelector('#wdet [data-close]').click()")
    P.wait_for_timeout(250)
    ck(not P.evaluate(OPEN), 'phone: 닫기 누르면 카드 목록으로 돌아옴')
    w = P.evaluate(CARDW)
    ck(min(w) >= 300, f'phone: 카드 폭 한 줄 가득 (가장 좁은 {min(w)})')
    T.scroll_to(P, '#wchips', 80)
    P.screenshot(path=os.path.join(T.SHOTS, 'fix_cards_phone.png'))
    common(P, 'phone')


def run():
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        cx = br.new_context(viewport={'width': 1280, 'height': 900}, device_scale_factor=1, locale='ko-KR')
        cx.set_default_timeout(6000)
        hosts = []
        cx.route('**/*', T.make_handler(hosts))
        P = cx.new_page()
        errs = []
        P.on('pageerror', lambda e: errs.append(str(e)))
        print('== PC')
        T.enter(P, '', 'o')
        guard('pc', lambda: pc(P))
        ck(not errs, f'pc: 페이지 오류 0 {errs[:2]}')
        br.close()
        br = pw.chromium.launch()
        cx = br.new_context(**dict(pw.devices['iPhone 13']))
        cx.set_default_timeout(6000)
        hosts = []
        cx.route('**/*', T.make_handler(hosts))
        P = cx.new_page()
        errs = []
        P.on('pageerror', lambda e: errs.append(str(e)))
        print('== 휴대폰 iPhone 13')
        T.enter(P, '', 'o')
        guard('phone', lambda: phone(P))
        ck(not errs, f'phone: 페이지 오류 0 {errs[:2]}')
        br.close()
    print('e31: %d/%d' % (n - bad, n), ('실패 %d' % bad) if bad else '전체 통과')
    for i, f in enumerate(FAILS, 1):
        print('%2d. %s' % (i, f[:170]))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    run()
