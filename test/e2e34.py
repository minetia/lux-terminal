# test/e2e34.py — 서버 진짜 장부 켜진 뒤 정리 (대표 17:08Z "보내")
# ① 서버 명령 결과 글에 "(시험용)"을 붙이지 않는다  ② 전환 스위치 칸 문구가 지금 동작(선물·현물 봇 모두 서버 id 1)과 맞는다
# ③ [서버 사본] 화면·메뉴를 없앤다 — main.html 에 타일 없음, shadow.html 은 안내만 하고 처음 화면으로 보낸다(서버를 부르지 않음)
# 바깥 주소는 모두 막는다(진짜 서버에 안 보냄). 실행: python test/e2e34.py  (시험 서버가 없으면 8795 를 스스로 띄우고 그것만 끈다. 5005·8005·9005 금지)
import sys, os, re, time, subprocess, socket
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get('LUX_PORT', '8795'))
U = 'http://localhost:%d/' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('LUX_SHOTS', 'C:/Users/loves/AppData/Local/Temp/claude/3c515764271446d6/2d58b346-e417-57fc-80c5-e37f1989f94f/scratchpad')
os.makedirs(SHOTS, exist_ok=True)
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

try:
    # ---- 1. 글자 검사 ----
    print('1. 글자')
    bot = src('bot.html')
    m = re.search(r'const svResText=[^\n]*', bot)
    ck(m is not None, 'bot.html 에 svResText 가 있음')
    ck(m is not None and '시험용' not in m.group(0), 'bot.html 서버 명령 결과 글에 "(시험용)"을 붙이지 않음')
    adm = src('admin.html')
    r1 = re.search(r'<div id="r1-line"[^>]*>([^<]*)</div>', adm)
    ck(r1 is not None, 'admin.html #r1-line 있음')
    t = r1.group(1) if r1 else ''
    ck('선물만' not in t and '이 브라우저 그대로' not in t, '전환 스위치 칸에 "선물만 판정 / 현물 봇은 이 브라우저 그대로"가 없음: ' + t[:80])
    ck('현물 봇' in t and '5분' in t and 'id 1' in t, '전환 스위치 칸이 "5분 뒤 id 1 · 현물 봇도 서버"를 말함')
    mn = src('main.html')
    ck('shadow.html' not in mn and 't-shadow' not in mn and '서버 사본' not in mn, 'main.html 에 [서버 사본] 타일 없음')
    sh = src('shadow.html')
    ck('lux_shadow_view' not in sh and 'LuxSrv' not in sh and '<form' not in sh, 'shadow.html 은 서버를 부르지 않고 입력 칸도 없음')
    for fn in ['shadow.html', 'main.html', 'admin.html', 'bot.html']:
        ck('실거래' not in src(fn), fn + ': 실거래 낱말 없음')

    # ---- 2. 화면 ----
    print('2. 화면')
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        cx = br.new_context(viewport={'width': 1280, 'height': 900})
        outs = []

        def rt(route):
            u = route.request.url
            if u.startswith(U):
                return route.continue_()
            outs.append(u)
            return route.abort()
        cx.route('**/*', rt)
        P = cx.new_page()
        errs = []
        P.on('pageerror', lambda e: errs.append(str(e)))
        P.goto(U + 'shadow.html')
        ck(P.is_visible('text=서버 사본 화면은 없어졌습니다'), 'shadow.html: 없어졌다는 안내가 보임')
        ck(P.is_visible('a[href="main.html"]'), 'shadow.html: 처음 화면으로 가는 링크')
        P.screenshot(path=os.path.join(SHOTS, 'e34_shadow_pc.png'))
        try:
            P.wait_for_url('**/main.html*', timeout=8000)
            went = True
        except Exception:
            went = False
        ck(went, 'shadow.html: 잠시 뒤 main.html 로 넘어감')
        ck(not any('supabase' in u for u in outs), 'shadow.html 은 서버를 부르지 않음: ' + ','.join(outs[:3]))
        ck(not errs, '스크립트 오류 없음: ' + '; '.join(errs[:2]))
        P.close()
        Q = br.new_context(viewport={'width': 390, 'height': 844}).new_page()
        Q.goto(U + 'shadow.html')
        Q.screenshot(path=os.path.join(SHOTS, 'e34_shadow_phone.png'))
        br.close()
finally:
    if srv:
        srv.terminate()

print('\n전체 %d건 중 실패 %d → %s' % (n, bad, '전체 통과' if not bad else '있음'))
sys.exit(1 if bad else 0)
