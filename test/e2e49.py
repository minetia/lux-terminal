# test/e2e49.py — 메뉴별 불러오기(대표 12-25 "해당 메뉴를 클릭 했을때 나오게", "전송량이 최우선이다").
#   ① 접속 때 체결·거래 이력·판단 기록·신호로그 목록은 받지 않는다(그 탭이 열려 있을 때만). 차트 ▲▼용 since 받기는 허용.
#   ② 탭을 누르면 그때 1번 받고(처음 10건·p_limit 10), [더 보기]는 다음 10건(p_before), 다시 누르면 받아 둔 것(0번).
#   ③ 건수·합계 글은 서버 요약(전체) — 받은 10줄로 세지 않는다. 지금 길(?srvfull=1)과 같다.
#   ④ 받기 실패 → "목록을 받지 못했습니다" + [다시 시도] → 다시 받음.
#   ⑤ 선물 서버 줄(lux_rows): [신호로그] 탭일 때만 sig, [체결 이력]·[거래 이력]일 때만 pos. 같은 서버 판이면 다시 안 받음.
#   ⑥ 메뉴 글(차트 아래 탭·메인 메뉴 타일)은 1920·600·390 폭에서 모두 한 줄, 같은 묶음은 같은 높이.
#   가짜 서버·자료는 e2e43.py 앞부분(자료 만들기·route 가짜·page·open_bot)을 그대로 읽어 쓴다. 포트 8841(e2e43 과 같으니 같이 돌리지 않는다). 5005·8005·9005 금지.
# 실행: python test/e2e49.py   (LUX_SHOTS=폴더 → 탭 사진)
import sys, os, json, time
from datetime import datetime, timezone
HERE = os.path.dirname(os.path.abspath(__file__)); E43 = os.path.join(HERE, 'e2e43.py')
src = open(E43, encoding='utf-8').read(); cut = src.index('\nwith sync_playwright() as p:')
ns = {'__name__': 'e2e43_fake', '__file__': E43}
exec(compile(src[:cut] + '\n', E43, 'exec'), ns)
from playwright.sync_api import sync_playwright
ck, CALLS, fn_calls, page, open_bot, GID, U, ST, ROWN, G = (ns[k] for k in ('ck', 'CALLS', 'fn_calls', 'page', 'open_bot', 'GID', 'U', 'ST', 'ROWN', 'G'))
SHOTS = os.environ.get('LUX_SHOTS', '')
if SHOTS:
    os.makedirs(SHOTS, exist_ok=True)

# 선물 서버 보기(lux_view2)·서버 줄(lux_rows)은 e2e43 가짜에 없다(404) → 여기서 작은 가짜를 앞에 끼운다. 나머지는 e2e43 handler 그대로
BAR = int(time.time()) // 900 * 900
now_iso = lambda: datetime.now(timezone.utc).isoformat()
h0 = ns['handler']
def handler(route):
    rq = route.request; u = rq.url
    if '.supabase.co' in u and rq.method == 'POST':
        fn = u.split('?')[0].rsplit('/', 1)[-1]
        if fn in ('lux_view2', 'lux_rows'):
            try:
                body = json.loads(rq.post_data or '{}')
            except ValueError:
                body = {}
            CALLS.append((fn, body))
            J = lambda o: route.fulfill(status=200, content_type='application/json', headers=ns['CORS'], body=json.dumps(o))
            if fn == 'lux_view2':
                return J({'ok': True, 'same': False, 'sig': 'v1', 'ver': 3, 's': 1, 'c': 1, 'ran': now_iso(), 'now': now_iso(), 'at': now_iso(), 'member': {'id': 2, 'code': 'L002', 'name': '시험 회원 2'},
                          'fut_bal': 1000000, 'spot_bal': 0, 'fut_on': True, 'max_lev': 20, 'fee_bp': 55, 'pos': [], 'dec': [], 'cmds': [], 'fauto': None})
            k = body.get('p_kind')
            if k == 'sig':
                return J({'ok': True, 'kind': 'sig', 'rows': [{'id': 1, 'bar_t': BAR, 'tf': '15m', 'preset': 'srv', 'side': 1, 'px': 90000, 'mg': 0.4, 'blk': None, 'ok': True, 'r15': 0.1, 'r60': None, 'r240': None, 'mfe': 0, 'mae': 0}], 'next': BAR})
            return J({'ok': True, 'kind': k, 'rows': [], 'next': body.get('p_since') or 0})
    return h0(route)
ns['handler'] = handler   # page() 는 ns 의 handler 를 쓴다

def srows(kind=None, since=None):
    return [b for b in fn_calls('lux_s_rows') if (kind is None or b.get('p_kind') == kind) and (since is None or (b.get('p_since') is not None) == since)]
def lrows(kind):
    return [b for b in fn_calls('lux_rows') if b.get('p_kind') == kind]
def tab(P, ft, ms=1500):
    P.click('#ftabs button[data-ft="%s"]' % ft); P.wait_for_timeout(ms)
def shot(P, name):
    if SHOTS:
        try:
            P.screenshot(path=os.path.join(SHOTS, name + '.png'))
        except Exception:
            pass
LINES = r"""sel=>[...document.querySelectorAll(sel)].filter(e=>e.getClientRects().length).map(e=>{const r=document.createRange();r.selectNodeContents(e);const t=new Set([...r.getClientRects()].filter(x=>x.width>0).map(x=>Math.round(x.top)));return{t:(e.textContent||'').trim().slice(0,10),lines:t.size,h:Math.round(e.getBoundingClientRect().height)}})"""
TOTAL = len(G['T1'][str(GID)])   # 거래 이력 전체 줄 수(가짜 서버 요약 n 과 같음)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    # ---- 기준: 지금 길(?srvfull=1) 제목 글 ----
    cx, P = page(b, 1366, 768, 'spot', 'hist'); open_bot(P, '?srvfull=1', GID, '#d-hist'); P.wait_for_timeout(800)
    F_ht = P.evaluate("()=>document.getElementById('hist-title').textContent"); F_ft = P.inner_text('#fp-fills h2')
    cx.close()
    for (w, h, tag) in ((1366, 768, 'PC'), (390, 844, '휴대폰')):
        # ---- ① 접속([판단 기록] 탭이 열린 채) : 체결·거래 이력은 안 받음 ----
        del CALLS[:]
        cx, P = page(b, w, h, 'spot', 'flog'); open_bot(P, '', GID, '#ftabs'); P.wait_for_timeout(2500)
        calls = [f for f, _ in CALLS]
        ck('lux_s_head' in calls and 'lux_s_get' not in calls and 'lux_hist_get' not in calls, '[%s] 접속: lux_s_head 만, lux_s_get·lux_hist_get 0번' % tag)
        ck(P.evaluate("()=>!document.getElementById('fp-sdec').hidden"), '[%s] 접속 때 열린 탭은 [판단 기록]' % tag)
        ck(len(srows('fill', False)) == 0 and len(srows('trade')) == 0, '[%s] 접속: 체결·거래 이력 lux_s_rows 0번 (부른 것: %s)' % (tag, [(x.get('p_kind'), 'since' if x.get('p_since') is not None else '') for x in fn_calls('lux_s_rows')]))
        ck(len(lrows('spot')) >= 1, '[%s] 열린 [판단 기록] 탭의 서버 기록(lux_rows spot)은 받음 %d번' % (tag, len(lrows('spot'))))
        shot(P, 'e2e49_%s_flog' % tag)
        # ---- ② [거래 이력] 누름 → 1번·10건, 제목 건수는 전체 ----
        tab(P, 'hist')
        tr = srows('trade')
        ck(len(tr) == 1 and tr[0].get('p_limit') == 10 and tr[0].get('p_before') is None, '[%s] [거래 이력] 누름 → lux_s_rows trade 1번 · p_limit 10 (%s)' % (tag, tr[:1]))
        nh = P.evaluate(ROWN, 'd-hist')
        ck(nh == min(10, TOTAL) and P.evaluate("()=>!document.getElementById('fp-hist').hidden"), '[%s] 거래 이력 %d줄(처음 10건, 전체 %d)' % (tag, nh, TOTAL))
        ht = P.evaluate("()=>document.getElementById('hist-title').textContent")
        ck(('%d건' % TOTAL) in ht and ht == F_ht, '[%s] 거래 이력 제목 = 서버 요약 전체 %d건, 지금 길과 같음 [%s]' % (tag, TOTAL, ht))
        shot(P, 'e2e49_%s_hist' % tag)
        # ---- [체결 내역] 누름 → 1번·10건 → [더 보기] 10건 ----
        tab(P, 'fills')
        fl = srows('fill', False)
        ck(len(fl) == 1 and fl[0].get('p_limit') == 10, '[%s] [체결 내역] 누름 → lux_s_rows fill 1번 · p_limit 10' % tag)
        ck(P.evaluate(ROWN, 'd-fills') == 10, '[%s] 체결 10줄' % tag)
        ft = P.inner_text('#fp-fills h2')
        ck(('전체 %d건' % G['nf1']) in ft, '[%s] 체결 제목 = 서버 요약 전체 %d건(받은 줄 10보다 많음; 지금 길은 "%s") [%s]' % (tag, G['nf1'], F_ft.split('(')[-1].rstrip(')'), ft))
        P.evaluate("()=>mobMore('d-fills')"); P.wait_for_timeout(1500)
        fl = srows('fill', False)
        ck(len(fl) == 2 and fl[1].get('p_before') is not None and fl[1].get('p_limit') == 10 and P.evaluate(ROWN, 'd-fills') == 20, '[%s] [더 보기] → 다음 10건(p_before) → 20줄 (%d줄)' % (tag, P.evaluate(ROWN, 'd-fills')))
        n0 = len(fn_calls('lux_s_rows'))
        tab(P, 'hist'); tab(P, 'fills'); tab(P, 'siglog'); tab(P, 'hist'); P.wait_for_timeout(2000)
        ck(len(fn_calls('lux_s_rows')) == n0, '[%s] 탭을 다시 눌러도 받아 둔 것 — 서버 0번 (추가 %d)' % (tag, len(fn_calls('lux_s_rows')) - n0))
        ck(not P.errs, '[%s] 페이지 오류 0 %s' % (tag, P.errs[:2]))
        cx.close()
    # ---- ④ 받기 실패 → 표시 + [다시 시도] ----
    del CALLS[:]
    cx, P = page(b, 1366, 768, 'spot', 'flog'); open_bot(P, '', GID, '#ftabs'); P.wait_for_timeout(2000)
    ST['rows_fail'] = 1
    tab(P, 'hist', 2000)
    err = P.evaluate("()=>{const t=document.getElementById('d-hist');return t?t.innerText:''}")
    ck('받지 못했습니다' in err and P.query_selector('#fp-hist .slre') is not None, '[실패] 받기 실패 글 + [다시 시도] 단추 (%s)' % err.strip()[:40])
    P.click('#fp-hist .slre'); P.wait_for_timeout(1500)
    ck(P.evaluate(ROWN, 'd-hist') == min(10, TOTAL) and len(srows('trade')) == 2, '[실패] [다시 시도] → 다시 받아 %d줄' % P.evaluate(ROWN, 'd-hist'))
    ST['rows_fail'] = 0
    cx.close()
    # ---- ⑤ 선물: lux_rows(sig·pos) 도 탭별 ----
    del CALLS[:]
    cx, P = page(b, 1366, 768, 'fut', 'flog'); open_bot(P, '?tseg=fut', None, '#ftabs'); P.wait_for_timeout(3000)
    ck(len(fn_calls('lux_view2')) >= 1, '[선물] 서버 보기(lux_view2)는 접속 때 받음 %d번' % len(fn_calls('lux_view2')))
    ck(len(lrows('sig')) == 0 and len(lrows('pos')) == 0 and len(srows('fpos', False)) == 0, '[선물] 접속([판단 기록] 탭): 신호(sig)·옛 포지션(pos)·선물 이력(fpos) 0번 (부른 것 %s)' % sorted(set(f for f, _ in CALLS)))
    tab(P, 'siglog', 2000)
    sg = lrows('sig')
    ck(len(sg) == 1 and sg[0].get('p_since') == -1, '[선물] [신호로그] 누름 → lux_rows sig 1번(p_since -1) %s' % sg[:1])
    ck(P.evaluate("()=>document.querySelectorAll('#fd-siglog tbody tr:not(.none)').length") == 1, '[선물] 신호로그 1줄 보임')
    tab(P, 'fills', 2000)
    ck(len(lrows('pos')) == 1 and len(srows('fpos', False)) == 1 and srows('fpos', False)[0].get('p_limit') == 10, '[선물] [체결 이력] 누름 → lux_rows pos 1번 + lux_s_rows fpos 1번(p_limit 10)')
    tab(P, 'hist', 1500); tab(P, 'siglog', 1500); tab(P, 'fills', 1500)
    ck(len(lrows('pos')) == 1 and len(lrows('sig')) == 1 and len(srows('fpos', False)) == 1, '[선물] 같은 서버 판에서는 탭을 오가도 다시 안 받음 (pos %d · sig %d · fpos %d)' % (len(lrows('pos')), len(lrows('sig')), len(srows('fpos', False))))
    ck(not P.errs, '[선물] 페이지 오류 0 %s' % P.errs[:2])
    shot(P, 'e2e49_fut_fills')
    cx.close()
    # ---- ⑥ 메뉴 글 한 줄·같은 높이 ----
    for (w, h) in ((1920, 1080), (600, 900), (390, 844)):
        for seg in ('spot', 'fut'):
            cx, P = page(b, w, h, seg, 'hist')
            if seg == 'spot':
                open_bot(P, '', GID, '#ftabs')
            else:
                open_bot(P, '?tseg=fut', None, '#ftabs')
            P.wait_for_timeout(1200)
            r = P.evaluate(LINES, '#ftabs button')
            ck(len(r) == 4 and all(x['lines'] == 1 for x in r) and len(set(x['h'] for x in r)) == 1, '[%dpx %s] 차트 아래 탭 4개 한 줄·같은 높이 %s' % (w, seg, [(x['t'], x['lines'], x['h']) for x in r]))
            shot(P, 'e2e49_tabs_%s_%d' % (seg, w))
            if seg == 'spot':
                P.goto(U + 'main.html'); P.wait_for_timeout(1500)
                t = P.evaluate(LINES, '.tile b')
                ck(len(t) == 4 and all(x['lines'] == 1 for x in t) and len(set(x['h'] for x in t)) == 1, '[%dpx] 메인 메뉴 타일 제목 4개 한 줄·같은 높이 %s' % (w, [(x['t'], x['lines'], x['h']) for x in t]))
                shot(P, 'e2e49_main_%d' % w)
            cx.close()
    b.close()
if ns.get('srv'):
    ns['srv'].terminate()
print('\n결과: %d건 중 실패 %d' % (ns['n'], ns['bad']))
for f in ns['FAILS']:
    print(' - ' + f)
sys.exit(1 if ns['bad'] else 0)
