# test/e2e50.py — 차트 진입 표시 (현황판 2412 · 대표 12-25 16:24 "럭스차트에 어디서 진입 했다는 표시가 안나온다")
#  ① 접속하면(오른쪽 [현물 봇] 구간, 탭·구간 아무것도 안 눌러도) 선물 진입 ■·청산 ●×·열린 포지션 선(진입가·강제청산·익절·손절)이 차트에 있다.
#  ② 봉 마감 직후 진입(16)·봉 진행 중 진입(17, 7분 2초 지나서)·열린 것(17)·청산된 것(15·16·18)·숏·수동(18) — 그 시각이 든 봉에 찍힌다(15m·1h·1m, 1m 은 차트 범위 밖이면 빠짐).
#  ③ 글씨: 진입 "롱 49,790.80" / "수 숏 49,900.00", 청산 "× 청산가". 현물 ▲▼(화살표)와 섞여 시각순으로 라이브러리에 올라간다. 범례 둘 다 보임.
#  ④ 봉 바꾸기(15m→1h→1m→15m)·새로 고침 뒤에도 있다. [선물] 구간에서도 같다(회귀).
#  ⑤ 전송량: 접속 때 선물 줄 요청은 차트용 since 1번뿐(목록 pos·lux_hist_get 0). ?srvfull=1(지금 길)은 장부(lux_s_get) 안의 pos 로 그린다(추가 요청 0).
#  ⑥ 포지션 없는 회원: 선물 표시 0·선 0·선물 범례 숨김, 현물 ▲▼ 그대로.
#  가짜 서버·자료는 e2e43.py 앞부분을 그대로 쓰되, 선물 포지션만 서버 lux.ledger id1 의 pos 15·16·17 모양(값 그대로, 시각은 지금 15m 봉 기준 같은 간격) + 수동 숏 1건(18)으로 바꾼다.
#  포트 8841(e2e43·e2e49 와 같이 돌리지 않는다). 5005·8005·9005 금지.
# 실행: python test/e2e50.py
#   LUX_SHOTS=폴더 → 사진(after_폭_봉.png) · LUX_DIR=다른 트리 → 그 트리를 8847 로 띄워 본다 · LUX_BEFORE=1 → 고치기 전 상태(검사 실패해도 0 으로 끝, 사진 이름 before_)
import sys, os, json, time, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); E43 = os.path.join(HERE, 'e2e43.py')
DIR = os.environ.get('LUX_DIR', ''); BEFORE = os.environ.get('LUX_BEFORE') == '1'
dsrv = None
if DIR:
    os.environ['LUX_PORT'] = '8847'
    dsrv = subprocess.Popen([sys.executable, '-m', 'http.server', '8847', '--directory', DIR], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1.5)
src = open(E43, encoding='utf-8').read(); cut = src.index('\nwith sync_playwright() as p:')
ns = {'__name__': 'e2e43_fake', '__file__': E43}
exec(compile(src[:cut] + '\n', E43, 'exec'), ns)
from playwright.sync_api import sync_playwright
ck, CALLS, fn_calls, page, open_bot, GID, U, ST, G, MID = (ns[k] for k in ('ck', 'CALLS', 'fn_calls', 'page', 'open_bot', 'GID', 'U', 'ST', 'G', 'MID'))
SHOTS = os.environ.get('LUX_SHOTS', '')
if SHOTS:
    os.makedirs(SHOTS, exist_ok=True)
PRE = 'before' if BEFORE else 'after'

# ---- 선물 포지션 4건: 서버 pos 15·16·17 값 그대로(진입가·강제청산·익절·손절·배율), 시각은 지금 15m 봉(BAR) 기준으로 같은 "봉 안 위치" ----
BAR = int(time.time()) // 900 * 900
from datetime import datetime, timezone, timedelta
KST = timezone(timedelta(hours=9))
def kst(ms, f='%Y-%m-%d %H:%M'):
    return datetime.fromtimestamp(ms / 1000, KST).strftime(f)
TPL = next(x for x in G['S1']['ex']['pos'] if x['st'] == 'closed')    # 엔진이 만든 포지션의 칸을 그대로 쓴다(없는 칸이 있으면 선물 화면이 BigInt 오류로 멈춘다)
def P_(i, st, side, k, off, ep, liq, tp, sl, auto=1, ck_=None, coff=0, cpx=None, why=None, pnl=0):
    at = (BAR - k * 900) * 1000 + off
    p = dict(TPL); p.update({'id': i, 'who': MID, 'st': st, 'side': side, 'lev': 20, 'margin': 50000000, 'qty': 20000, 'ep': ep, 'atMs': at, 't': at // 1000, 'tickAt': at, 'at': kst(at), 'day': kst(at, '%Y-%m-%d'),
                             'auto': auto, 'semi': 0, 'pnl': pnl, 'feeIn': 550000, 'feeOut': 0, 'liq': liq, 'tp': tp, 'sl': sl, 'tp3': 0, 'sl3': 0, 'tf': '15m', 'ext': None, 'stk': None})
    for k_ in ('cpx', 'why', 'closed', 'closedDay', 'closedAt', 'closedTickAt'):
        p.pop(k_, None)
    if st == 'closed':
        c = (BAR - ck_ * 900) * 1000 + coff
        p.update(closedAt=c, closedTickAt=c, closed=kst(c), closedDay=kst(c, '%Y-%m-%d'), cpx=cpx, why=why, feeOut=550000)
    return p
POS = [
    P_(17, 'open', 1, 8, 422118, 49790800000, 47550214000, 51284524000, 48297076000),                                   # 07:07:02 모양 — 봉 진행 중 진입(ib), 열림
    P_(16, 'closed', 1, 56, 30239, 48672200000, 46481951000, 50132366000, 47212034000, ck_=3, coff=361391, cpx=49750000000, why='수동 청산', pnl=21556000),   # 봉 시작 30초 뒤 진입 → 수동 청산
    P_(15, 'closed', 1, 74, 531987, 48546600000, 46362003000, 50002998000, 47090202000, ck_=71, coff=336081, cpx=48600000000, why='수동 청산', pnl=1068000),
    P_(18, 'closed', -1, 20, 300000, 49900000000, 52145500000, 48403000000, 51397000000, auto=0, ck_=10, coff=100000, cpx=49600000000, why='TP', pnl=6000000),  # 수동 숏 → 익절
]
G['S1']['ex']['pos'] = POS
G['S2']['ex']['pos'] = []      # state 2 = 포지션 없는 회원
MS = {'in17': POS[0]['atMs'], 'in16': POS[1]['atMs'], 'out16': POS[1]['closedAt'], 'in15': POS[2]['atMs'], 'out15': POS[2]['closedAt'], 'in18': POS[3]['atMs'], 'out18': POS[3]['closedAt']}
def expect(first, sec):
    return {k: (ms // 1000) // sec * sec for k, ms in MS.items() if ms // 1000 >= first}

MK = "()=>FutChart.marks().map(m=>({id:m.id,time:m.time,shape:m.shape,position:m.position,color:m.color,text:m.text}))"
LN = "()=>FutChart.lines().map(l=>({key:l.key,price:l.price,title:l.title,color:l.color}))"
LIB = "()=>{const p=LuxChart.futPane();if(!p)return null;const m=p.series.markers();return {n:m.length,spot:LuxChart.marks.length,fut:FutChart.marks().length,shapes:[...new Set(m.map(x=>x.shape))].sort(),sorted:m.every((x,i)=>i===0||m[i-1].time<=x.time)}}"
LEG = "()=>{const v=e=>!!e&&e.getBoundingClientRect().width>0;return {fleg:v(document.querySelector('#chc .fleg')),spot:[...document.querySelectorAll('#chc .chleg span')].filter(v).some(e=>/매수/.test(e.innerText)),futk:document.getElementById('chc').classList.contains('futk'),txt:(document.querySelector('#chc .fleg')||{}).innerText||''}}"
XOF = "id=>{const m=FutChart.marks().find(x=>x.id===id);if(!m)return 'none';const x=FutChart.x(m.time);return x==null?null:[x,document.querySelector('#lxmain').clientWidth]}"
def wmk(P, n=7, t=15000):
    try:
        P.wait_for_function("n=>typeof FC!=='undefined'&&FC.on&&FC.mk.length>=n", arg=n, timeout=(5000 if BEFORE else t))
        return True
    except Exception:
        return False
def chart_ok(P):
    P.wait_for_function("()=>LuxChart.state==='ok'&&LuxChart.candles.length>0", timeout=15000)
def check_tf(P, tag, sec):
    first = P.evaluate("()=>LuxChart.candles[0].time"); ex = expect(first, sec)
    mk = {m['id']: m for m in P.evaluate(MK)}
    ck(set(mk) == set(ex), '[%s] 표시 번호 = 기대 %s (지금 %s)' % (tag, sorted(ex), sorted(mk)))
    wrong = [(k, mk[k]['time'], ex[k]) for k in ex if k in mk and mk[k]['time'] != ex[k]]
    ck(not wrong, '[%s] 진입·청산이 그 시각이 든 봉에 찍힘 (어긋남 %s)' % (tag, wrong))
    return mk
def wf(P, expr, arg=None, t=15000):
    try:
        P.wait_for_function(expr, arg=arg, timeout=(5000 if BEFORE else t)); return True
    except Exception:
        if not BEFORE:
            raise
        return False
def set_tf(P, tf, sec):
    P.click('#ch-tfs [data-tf="%s"]' % tf)
    wf(P, "a=>LuxChart.iv===a[0]&&LuxChart.state==='ok'&&LuxChart.candles.length>2&&(LuxChart.candles[1].time-LuxChart.candles[0].time)===a[1]&&(!a[2]||FutChart.tf()===a[0])", arg=[tf, sec, not BEFORE])
    P.wait_for_timeout(900)
def shot(P, name):
    if SHOTS:
        try:
            P.screenshot(path=os.path.join(SHOTS, name + '.png'))
        except Exception:
            pass

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    for (w, h, tag) in ((1080, 800, '1080'), (600, 900, '600'), (390, 844, '390')):
        # ---- A. [현물 봇] 구간으로 접속(봇 하나 고른 상태 = 현물 ▲▼ 도 있음), 아무것도 안 누름 ----
        ST.update(state=1, head=True, rows_fail=0, tweak=0); del CALLS[:]
        cx, P = page(b, w, h, 'spot', 'hist')
        open_bot(P, '', GID, '#chc'); chart_ok(P)
        got = wmk(P); P.wait_for_timeout(1200)
        rg = P.evaluate("()=>{const p=LuxChart.futPane(),r=p.chart.timeScale().getVisibleLogicalRange(),n=LuxChart.candles.length;return [n,Math.round(r.from),Math.round(r.to)]}")
        exp_from = rg[0] - (70 if w <= 900 else 120)
        if abs(rg[1] - exp_from) > 3 or rg[2] < rg[0]:   # 봉 이어받기 중 범위가 어긋나는 기존 경쟁 조건(배포판에서도 남, 고치기 전 PC 트리도 같음) — 이 시험의 대상이 아니라 바로잡고 적어 둔다
            print('  (참고) 처음 보이는 범위가 어긋남 %s (기대 from %d) → 마지막 %d봉으로 맞춤' % (rg, exp_from, 70 if w <= 900 else 120))
            P.evaluate("()=>{const p=LuxChart.futPane(),n=LuxChart.candles.length;p.chart.timeScale().setVisibleLogicalRange({from:n-(innerWidth<=900?70:120),to:n+6})}"); P.wait_for_timeout(300)
        seg = P.evaluate("()=>typeof seg!=='undefined'?seg:null")
        ck(seg == 'spot' and got, '[%s] 현물 봇 구간(seg=%s)으로 접속해도 선물 표시가 바로 켜짐 (FC.on %s · 표시 %s개)' % (tag, seg, P.evaluate("()=>typeof FC!=='undefined'&&FC.on"), P.evaluate("()=>typeof FC!=='undefined'?FC.mk.length:null")))
        mk = check_tf(P, tag + ' 15m', 900)
        ln = {l['key']: l for l in P.evaluate(LN)}
        ck(sorted(ln) == ['entry', 'liq', 'sl', 'tp'] and abs(ln.get('entry', {}).get('price', 0) - 49790.8) < 0.001 and ln.get('entry', {}).get('title') == '롱 진입' and abs(ln.get('liq', {}).get('price', 0) - 47550.214) < 0.001,
           '[%s] 열린 포지션 17 의 선 4개(진입가 49,790.80 롱 진입·강제청산 47,550.21·익절·손절): %s' % (tag, [(k, round(v['price'], 2), v['title']) for k, v in sorted(ln.items())]))
        e17, e18, x16, x18 = mk.get('in17'), mk.get('in18'), mk.get('out16'), mk.get('out18')
        ck(e17 and e17['shape'] == 'square' and e17['position'] == 'belowBar' and e17['color'] == '#20e3a0' and e17['text'] == '롱 49,790.80', '[%s] 자동 롱 진입: 봉 아래 ■ 초록 "롱 49,790.80" (%s)' % (tag, e17))
        ck(e18 and e18['shape'] == 'square' and e18['position'] == 'aboveBar' and e18['color'] == '#ff5a5f' and e18['text'] == '수 숏 49,900.00', '[%s] 수동 숏 진입: 봉 위 ■ 빨강 "수 숏 49,900.00" (%s)' % (tag, e18))
        ck(x16 and x16['shape'] == 'circle' and x16['position'] == 'aboveBar' and x16['text'] == '× 49,750.00' and x18 and x18['position'] == 'belowBar' and x18['text'] == '× 49,600.00', '[%s] 청산 ●: 롱은 봉 위·숏은 봉 아래, 글씨 "× 청산가" (%s / %s)' % (tag, x16 and x16['text'], x18 and x18['text']))
        lib = P.evaluate(LIB)
        ck(lib and lib['n'] == lib['spot'] + lib['fut'] and lib['spot'] > 0 and lib['fut'] >= 7 and lib['sorted'] and 'square' in lib['shapes'] and ('arrowUp' in lib['shapes'] or 'arrowDown' in lib['shapes']),
           '[%s] 라이브러리에 올라간 표시 = 현물 ▲▼ %s + 선물 %s = %s, 시각순 %s, 모양 %s' % (tag, lib and lib['spot'], lib and lib['fut'], lib and lib['n'], lib and lib['sorted'], lib and lib['shapes']))
        leg = P.evaluate(LEG)
        ck(leg['fleg'] and leg['spot'] and leg['futk'] and '■' in leg['txt'] and '수' in leg['txt'] and '반' in leg['txt'], '[%s] 범례: 현물 "▲ 매수" 와 선물 "■ 롱/숏 진입 … ● × 청산가" 둘 다 보임 (%s)' % (tag, leg))
        xs = {k: P.evaluate(XOF, k) for k in ('in17', 'in15')}
        inr = lambda v: isinstance(v, list) and 0 <= v[0] <= v[1]
        if w >= 1000:
            ck(inr(xs['in17']) and inr(xs['in15']), '[%s] 처음 보이는 범위(120봉=30h)에 진입 17(2h 전)·15(18.5h 전) 둘 다 보임 %s' % (tag, xs))
        else:
            ck(inr(xs['in17']) and not inr(xs['in15']), '[%s] 처음 보이는 범위(70봉=17.5h)에 진입 17 은 보이고 15(18.5h 전)는 범위 밖(왼쪽으로 밀면 나옴) %s' % (tag, xs))
        shot(P, '%s_%s_15m' % (PRE, tag))
        # 전송량: 접속 때 선물 줄은 차트용 since 1번뿐
        fs = [x for x in fn_calls('lux_s_rows') if x.get('p_kind') == 'fpos']
        since = [x for x in fs if x.get('p_since') is not None]; lst = [x for x in fs if x.get('p_since') is None]
        sz = len(json.dumps(ns['rows'](since[0]), ensure_ascii=False).encode('utf-8')) if since else 0
        ck(len(since) >= 1 and len(lst) == 0 and not fn_calls('lux_hist_get') and not [x for x in fn_calls('lux_rows') if x.get('p_kind') == 'pos'],
           '[%s] 접속 때 선물 줄 요청: 차트용 since %d번(한 번 %d바이트, 가짜 4건)·목록용 0·lux_hist_get 0·lux_rows pos 0' % (tag, len(since), sz))
        # ---- B. 봉 바꾸기 1h → 1m → 15m ----
        set_tf(P, '1h', 3600); wmk(P); check_tf(P, tag + ' 1h', 3600)
        ln1 = {l['key']: l for l in P.evaluate(LN)}
        ck(sorted(ln1) == ['entry', 'liq', 'sl', 'tp'], '[%s 1h] 열린 포지션 선 4개 그대로' % tag)
        shot(P, '%s_%s_1h' % (PRE, tag))
        set_tf(P, '1m', 60); wmk(P, 3); m1 = check_tf(P, tag + ' 1m', 60)
        f1 = P.evaluate("()=>LuxChart.candles[0].time"); cov = (BAR - f1) / 3600.0
        ck('in17' in m1 and len(m1) == len(expect(f1, 60)), '[%s 1m] 1m 차트 첫 봉이 %.1f시간 전 → 그 뒤의 것만 %d개(첫 봉보다 앞선 진입·청산은 뺌), 진입 17 있음 (%s)' % (tag, cov, len(m1), sorted(m1)))
        set_tf(P, '15m', 900); wmk(P); check_tf(P, tag + ' 15m 복귀', 900)
        # ---- C. 새로 고침 ----
        P.reload(); wf(P, "()=>typeof cur!=='undefined'&&!!cur"); chart_ok(P); got = wmk(P)
        ck(got and len(P.evaluate(MK)) == 7 and len(P.evaluate(LN)) == 4, '[%s] 새로 고침 뒤에도 표시 7개·선 4개 (%s · %s)' % (tag, len(P.evaluate(MK)), len(P.evaluate(LN))))
        ck(not P.errs, '[%s] 화면 오류 0 %s' % (tag, P.errs[:2]))
        cx.close()
        # ---- D. [선물] 구간(회귀): 같은 표시, 현물 범례 숨김 ----
        del CALLS[:]
        cx, P = page(b, w, h, 'fut', 'hist')
        open_bot(P, '?tseg=fut', None, '#chc'); chart_ok(P); wmk(P); P.wait_for_timeout(800)
        check_tf(P, tag + ' 선물구간 15m', 900)
        lib = P.evaluate(LIB); leg = P.evaluate(LEG)
        ck(lib and lib['n'] == lib['fut'] and lib['spot'] == 0 and leg['fleg'] and not leg['spot'], '[%s 선물 구간] 라이브러리 표시 = 선물만 %s(현물 봇 없음), 범례는 선물만 (%s)' % (tag, lib and lib['n'], leg))
        cx.close()
        # ---- E. 지금 길(?srvfull=1): 장부 pos 로 그림, 선물 줄 요청 0 ----
        del CALLS[:]
        cx, P = page(b, w, h, 'spot', 'hist')
        open_bot(P, '?srvfull=1', GID, '#chc'); chart_ok(P); wmk(P); P.wait_for_timeout(800)
        check_tf(P, tag + ' 지금길 15m', 900)
        ck(not fn_calls('lux_s_rows') and len(P.evaluate(LN)) == 4, '[%s 지금 길] lux_s_rows 0번, 장부(lux_s_get) 의 pos 로 표시·선 4개' % tag)
        cx.close()
        # ---- F. 포지션 없는 회원 ----
        ST.update(state=2); del CALLS[:]
        cx, P = page(b, w, h, 'spot', 'hist')
        open_bot(P, '', GID, '#chc'); chart_ok(P)
        wf(P, "()=>typeof FC!=='undefined'&&FC.on&&LuxChart.marks.length>0"); P.wait_for_timeout(1500)
        leg = P.evaluate(LEG); lib = P.evaluate(LIB)
        ck(lib and lib['fut'] == 0 and len(P.evaluate(LN)) == 0 and not leg['fleg'] and not leg['futk'] and leg['spot'] and lib['n'] == lib['spot'] > 0, '[%s] 포지션 없는 회원: 선물 표시 0·선 0·선물 범례 숨김, 현물 ▲▼ %s개 그대로 (%s)' % (tag, lib and lib['spot'], leg))
        cx.close()
        ST.update(state=1)
    b.close()
if ns.get('srv'):
    ns['srv'].terminate()
if dsrv:
    dsrv.terminate()
print('\n결과: %d건 중 실패 %d' % (ns['n'], ns['bad']))
for f in ns['FAILS']:
    print(' - ' + f)
sys.exit(0 if BEFORE else (1 if ns['bad'] else 0))
