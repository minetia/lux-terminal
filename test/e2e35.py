# test/e2e35.py — [작업 현황] 고도화 (주군 17:2xZ 지시)
# 1) 대기(wait) 줄도 단추 숫자에 들어간다 — 단추 숫자 합 = 안 끝난 줄 수
# 2) 멈춤 의심 카드에 "작업 창 마지막 움직임"을 함께 적어, AI 가 멈춘 것인지 현황판 기록만 늦은 것인지 구별
# 3) 제목 "관리자 (시험)" → "관리자", 카드 설명에 "감독 AI" 없음, 명령 결과 "(시험용)" 없음
# 바깥 주소는 모두 막는다. 실행: python test/e2e35.py  (시험 서버가 없으면 8796 을 스스로 띄우고 그것만 끈다. 5005·8005·9005 금지)
import sys, os, re, time, json, subprocess, socket
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get('LUX_PORT', '8796'))
U = 'http://localhost:%d/' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bad = 0
n = 0


def ck(c, m):
    global bad, n
    n += 1
    if not c:
        bad += 1
    print(('통과: ' if c else '실패: ') + m, flush=True)


def src(fn):
    return open(os.path.join(ROOT, fn), encoding='utf-8').read()


def up():
    try:
        s = socket.create_connection(('127.0.0.1', PORT), timeout=0.5)
        s.close()
        return True
    except OSError:
        return False


srv = None
if not up():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        if up():
            break
        time.sleep(0.1)

NOW = 1798050000000  # 고정 시각(ms)
M = 60000
ROWS = [
    {'id': 1, 'project': 'lux', 'status': 'doing', 'title': '일하는 줄', 'owner': 'ai', 'updated_at': NOW - 5 * M},
    {'id': 2, 'project': 'lux', 'status': 'wait', 'title': '대기 줄 하나', 'owner': 'ai', 'updated_at': NOW - 300 * M},
    {'id': 3, 'project': 'lux', 'status': 'wait', 'title': '대기 줄 둘', 'owner': 'ai', 'updated_at': NOW - 600 * M},
    {'id': 4, 'project': 'lux', 'status': 'doing', 'title': '오래 안 적은 줄', 'owner': 'ai', 'updated_at': NOW - 90 * M},
    {'id': 5, 'project': 'btc', 'status': 'doing', 'title': 'btc 멈춘 줄', 'owner': 'ai', 'updated_at': NOW - 600 * M},
    {'id': 6, 'project': 'lux', 'status': 'review', 'title': '주군 확인', 'owner': 'lord', 'updated_at': NOW - 20 * M},
    {'id': 7, 'project': 'lux', 'status': 'wait', 'title': '묶음 SQL', 'owner': 'batch', 'updated_at': NOW - 20 * M},
    {'id': 8, 'project': 'lux', 'status': 'done', 'title': '끝난 줄', 'owner': 'ai', 'updated_at': NOW - 20 * M, 'done_at': NOW - 20 * M},
]
# 작업 창: lux 는 방금(20초 전) 움직임, btc 는 3시간 전
SESS = {'ok': True, 'now': NOW, 'rows': [
    {'project': 'lux', 'st': 'busy', 'act_at': NOW - 20000},
    {'project': 'btc', 'st': 'idle', 'act_at': NOW - 180 * M}]}
HTML = ('<!doctype html><html><head><meta charset="utf-8"></head><body><div id="wbox"><div id="wchips"></div><div id="wpsum"></div><div id="wpf"></div><div id="wst"></div>'
        '<div id="wtop"></div><div id="wsess"></div><div id="wlay"><div id="wgrid"></div><aside id="wdet" hidden></aside></div></div></body></html>')

try:
    print('1. 글자')
    adm = src('admin.html')
    h1 = re.search(r'<h1>([^<]*)</h1>', adm)
    ck(h1 is not None and h1.group(1).strip() == '관리자', '관리자 화면 제목은 "관리자"(시험 없음): ' + (h1.group(1) if h1 else '없음'))
    wb = adm[adm.index('id="wbox"'):adm.index('id="wbox"') + 3000]
    ck('감독 AI' not in wb, '[작업 현황] 카드 설명에 "감독 AI" 없음')
    ck('작업 AI' in wb and '등급' in wb, '[작업 현황] 설명이 "작업 AI 가 적고, 등급은 관리자가 바꿈"을 말함')
    bot = src('bot.html')
    ck('(시험용)' not in re.sub(r"name:'시험용[^']*'|desc:'[^']*'", '', bot), 'bot.html 처리 결과 글에 "(시험용)" 없음')

    print('2. 카드판')
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        cx = br.new_context(viewport={'width': 1280, 'height': 900})
        cx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(U) else r.abort())
        P = cx.new_page()
        P.goto(U + 'lux_ui.css')
        P.set_content(HTML)
        P.add_script_tag(content=src('lux_board.js'))
        P.evaluate("([s])=>{LuxBoard.init({SS:{j:s,off:0}})}", [SESS])
        out = P.evaluate("([rows,now])=>{const o=LuxBoard.render(document,{rows,now,filter:null,pf:'all'});return o.counts}", [ROWS, NOW])
        chips = {c[0]: c[1] for c in P.eval_on_selector_all('#wchips .wchip', 'e=>e.map(x=>[x.dataset.chip,x.innerText.replace(/\\s+/g," ").trim()])')}
        ck(chips.get('etc') == '대기 2', '대기 단추가 있고 숫자 2: ' + json.dumps(chips, ensure_ascii=False))
        ck(chips.get('ai') == '일하는 중 1' and chips.get('stuck') == '멈춤 의심 2' and chips.get('lord') == '주군 차례 1' and chips.get('batch') == '묶음 대기 1', '다른 단추 숫자 그대로: ' + json.dumps(chips, ensure_ascii=False))
        tot = sum(int(re.search(r'(\d+)$', chips[k]).group(1)) for k in ['ai', 'etc', 'lord', 'batch', 'stuck'])
        ck(tot == 7, '단추 숫자 합(끝남 빼고) = 안 끝난 줄 7: %d' % tot)
        P.evaluate("([rows,now])=>LuxBoard.render(document,{rows,now,filter:'etc',pf:'all'})", [ROWS, NOW])
        ids = P.evaluate("()=>[...document.querySelectorAll('#wgrid .wcard')].map(x=>+x.dataset.id)")
        ck(sorted(ids) == [2, 3], '대기 단추 → 대기 줄 둘만: %s' % ids)
        txt = P.inner_text('#wgrid .wcard[data-id="2"]')
        ck('대기' in txt, '대기 카드에 "대기"가 보임: ' + txt.replace('\n', ' / '))
        P.evaluate("([rows,now])=>LuxBoard.render(document,{rows,now,filter:'stuck',pf:'all'})", [ROWS, NOW])
        t4 = P.inner_text('#wgrid .wcard[data-id="4"]')
        t5 = P.inner_text('#wgrid .wcard[data-id="5"]')
        ck('작업 창은 방금 움직였습니다' in t4 and '방금에' not in t4, 'lux 멈춤 의심 카드: 작업 창은 움직임 → 기록만 늦음: ' + t4.replace('\n', ' / '))
        ck('작업 창도 3시간 0분 전부터 조용합니다' in t5, 'btc 멈춤 의심 카드: 작업 창도 조용함: ' + t5.replace('\n', ' / '))
        br.close()
finally:
    if srv:
        srv.terminate()

print('\n전체 %d건 중 실패 %d → %s' % (n, bad, '전체 통과' if not bad else '있음'))
sys.exit(1 if bad else 0)
