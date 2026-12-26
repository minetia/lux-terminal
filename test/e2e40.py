# test/e2e40.py — bot.html 차트 아래 기록 표 휴대폰 폭 단축 시험 (표 class mob · data-m · 더 보기 · 설명 접기)
# 실행: python test/e2e40.py   (시험 서버 8822 을 스스로 띄우고 끝에 그것만 끈다. 5005·8005·9005·8765·8768·8792·8794·8799·8801·8811·8816 은 쓰지 않는다)
# 자료: 엔진(lux_engine.js)으로 L002(id 2) 장부를 만든다 — 현물 그리드 봇 1개(체결 156건 · 거래 78줄) + 빈 분할매수 봇 1개,
#       선물 닫힌 포지션 38건, 판단 기록 25줄, 신호로그 14줄. 진짜 Supabase 에는 닿지 않는다(admhelp.no_server). 외부는 api.bybit.com 시세(모의)뿐.
# 구현 전에는 mob 관련 검사가 실패하는 것이 정상이다. 찾지 못한 요소는 예외 대신 실패 줄로 찍는다.
import sys, os, json, re, time, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import admhelp
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass

PORT = int(os.environ.get('LUX_PORT', '8822'))
U = 'http://localhost:%d/' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('LUX_SHOTS', 'E:/md/lux/shots_20261224')
os.makedirs(SHOTS, exist_ok=True)
Q = '?tick=1000&hb=1000&stale=4000'
bad = 0
n = 0
FAILS = []


def ck(c, m):
    global bad, n
    n += 1
    if not c:
        bad += 1
        FAILS.append(m)
    print(('통과: ' if c else '실패: ') + m, flush=True)


def up():
    try:
        s = socket.create_connection(('127.0.0.1', PORT), timeout=0.5)
        s.close()
        return True
    except OSError:
        return False


srv = None
if not up():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        if up():
            break
        time.sleep(0.15)

# ---- 자료 만들기 ----
GEN = r"""
const R = %(root)s;
const L = require(R + '/lux_engine.js'), H = require(R + '/lux_hist.js');
const S = L.seed(); const NOW = Date.now(), T0 = NOW - 6 * 3600e3;
S.ex.cfg.futOn = true; L.botSwitch(S, true);
// L002(id 2): LUX → 시험 USDT 변환
const q = L.quote(S, 2, 'LUX', 'tUSDT', 9000, { btc: 90000000000, now: T0 }); L.convert(S, 2, q, T0);
// 현물 그리드 봇: 40칸, 두 번 오르내림 → 체결 156건 · 거래 78줄. 끝에서 꺼 둔다(화면이 더 체결하지 않게)
const gid = L.botCreate(S, 2, { type: 'grid', name: '시험 그리드', budget: 130000000, low: 80000000000, high: 100000000000, cells: 40, perCell: 3000000 }, T0);
L.botOn(S, 2, gid, T0 + 1000);
let t = T0 + 10000; const tick = px => { L.botTick(S, { now: t, at: t, px }); t += 5000 };
for (let c = 0; c < 2; c++) { tick(100500000000); tick(80010000000) }
tick(100500000000);
L.botOff(S, 2, gid, t + 1000);
// 빈 분할매수 봇(체결 없음) — 빈 목록 시험용
const eid = L.botCreate(S, 2, { type: 'dca', name: '빈 봇', budget: 10000000, intervalMin: 30, perUsdt: 2000000, tpBp: 300 }, T0);
// 선물: 이체 후 닫힌 포지션 38건
L.xfer(S, 2, 's2f', 40000000);
for (let i = 0; i < 38; i++) {
  const tt = NOW - 5 * 3600e3 + i * 400000, px = 90000000000 + (i %% 7) * 50000000;
  L.futOpen(S, 2, i %% 2 ? 1 : -1, { margin: 500000, lev: 5, auto: i %% 3 == 0 ? 1 : 0, tf: i %% 3 == 0 ? '15m' : null }, { px, now: tt, at: tt });
  const cp = Math.round(px * (1 + ((i %% 5) - 2) * 0.003));
  L.futClose(S, 2, ['신호 반전', '수동 청산', 'TP', 'SL', '추적청산'][i %% 5], cp, { px: cp, now: tt + 200000, at: tt + 200000 });
}
if (!L.check(S)) throw new Error('시험 장부 check 실패');
S.saved = Date.now();
const FL = [], SG = [];
const WHY = ['신호가 확정돼 진입합니다', '이미 포지션이 있어 건너뜁니다', '추세가 유지돼 계속 보유합니다', '반대 신호로 청산만 합니다'];
for (let i = 0; i < 25; i++) FL.push({ v: 1, at: NOW - i * 900e3, pre: i %% 2 ? 'srv' : 't15', tf: '15m', bar: Math.floor((NOW - i * 900e3) / 900e3) * 900, src: 'bar', side: i %% 2 ? 1 : -1, act: ['enter', 'skip', 'hold', 'exitOnly'][i %% 4], why: WHY[i %% 4], mg: 100, age: i %% 3, el: 5 + i, blk: null, pos: null, note: i %% 5 == 0 ? '시험' : null });
for (let i = 0; i < 14; i++) SG.push({ v: 2, bar_t: Math.floor((NOW - i * 3600e3 - 86400e3) / 900e3) * 900, tf: '15m', preset: i %% 2 ? 'srv' : 't15', side: i %% 2 ? 1 : -1, px: 90000 + i, mg: 0.4, blk: i %% 4 == 0 ? 'EMA200' : null, ok: i %% 4 != 0, r1: 0.1 * i, r4: -0.05 * i, r12: null, at: NOW - i * 3600e3 });
console.log(JSON.stringify({ S, FL, SG, gid, eid }));
""" % {'root': json.dumps(ROOT.replace('\\', '/'))}
G = json.loads(subprocess.run(['node', '-'], input=GEN, capture_output=True, text=True, encoding='utf-8', check=True).stdout)

# ---- 모의 시세 ----
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
STEP = {'1': 60, '5': 300, '15': 900, '30': 1800, '60': 3600, '240': 14400, 'D': 86400, 'W': 604800}
PRICE = {'v': 90000.5}
HOSTS = set()


def mkbars(iv, end_ms, limit):
    import math
    from datetime import datetime, timezone
    out = []
    end = end_ms // 1000
    if iv == 'M':
        d = datetime.fromtimestamp(end, timezone.utc)
        y, m = d.year, d.month
        for _ in range(limit):
            t = int(datetime(y, m, 1, tzinfo=timezone.utc).timestamp())
            out.append((t, y * 12 + m))
            m -= 1
            if m == 0:
                y, m = y - 1, 12
    else:
        st = STEP.get(iv, 900)
        t = end - end % st if iv != 'W' else ((end - 345600) // 604800) * 604800 + 345600
        for k in range(limit):
            out.append((t - k * st, (t - k * st) // st))
    rows = []
    for t, i in out:
        c = 90000 + 800 * math.sin(i / 9) + (i % 50) * 3
        o = c - 30 * math.cos(i)
        rows.append([str(t * 1000), '%.2f' % o, '%.2f' % (max(o, c) + 40), '%.2f' % (min(o, c) - 40), '%.2f' % c, '%.2f' % (10 + i % 7), '1'])
    return rows


def handler(route):
    rq = route.request
    u = rq.url
    m = re.match(r'https?://([^/]+)', u)
    host = m.group(1) if m else ''
    HOSTS.add(host)
    if host.startswith('localhost:'):
        return route.continue_()
    if rq.method == 'OPTIONS':
        return route.fulfill(status=200, headers=CORS, body='')
    if host == 'api.bybit.com':
        if 'kline' in u:
            iv = re.search(r'interval=(\w+)', u)
            em = re.search(r'end=(\d+)', u)
            end = int(em.group(1)) if em else int(time.time() * 1000)
            return route.fulfill(status=200, content_type='application/json', headers=CORS, body=json.dumps({'retCode': 0, 'result': {'list': mkbars(iv.group(1) if iv else '15', end, 400)}}))
        if 'tickers' in u:
            PRICE['v'] += 1.5   # 부를 때마다 시세가 바뀌어 화면이 다시 그려진다
            return route.fulfill(status=200, content_type='application/json', headers=CORS, body=json.dumps({'retCode': 0, 'result': {'list': [{'symbol': 'BTCUSDT', 'lastPrice': '%.2f' % PRICE['v'], 'price24hPcnt': '0.01', 'highPrice24h': '91000', 'lowPrice24h': '89000'}]}}))
        return route.fulfill(status=200, content_type='application/json', headers=CORS, body=json.dumps({'retCode': 0, 'result': {'list': []}}))
    return route.abort()


def ctx(b, w, h=900, who=2, logs=True):
    cx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, locale='ko-KR')
    js = "if(localStorage.getItem('lux_terminal_v1')===null)localStorage.setItem('lux_terminal_v1',%s);" % json.dumps(json.dumps(G['S']))
    if logs:
        js += "if(localStorage.getItem('lux_fsig')===null)localStorage.setItem('lux_fsig',%s);" % json.dumps(json.dumps({'v': 1, 'rows': G['FL']}))
        js += "if(localStorage.getItem('lux_siglog')===null)localStorage.setItem('lux_siglog',%s);" % json.dumps(json.dumps({'v': 2, 'rows': G['SG']}))
    cx.add_init_script(js)
    cx.route('**/*', handler)
    admhelp.no_server(cx)   # 진짜 Supabase 에는 닿지 않는다(스위치 꺼짐 가짜 답)
    P = cx.new_page()
    P.set_default_timeout(5000)
    P.errs = []
    P.on('pageerror', lambda e: P.errs.append(str(e)[:160]))
    P.on('dialog', lambda d: d.accept())
    P.goto(U + 'login.html')
    for k in range(3):
        try:
            P.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))", who)
            break
        except Exception as e:
            if 'context was destroyed' not in str(e) or k == 2:
                raise
            P.wait_for_load_state('domcontentloaded')
    P.goto(U + 'bot.html' + Q)
    P.wait_for_function("()=>typeof cur!=='undefined'&&!!cur&&document.getElementById('fillbox')", timeout=20000)
    P.wait_for_function("()=>typeof LuxUI!=='undefined'&&LuxUI.price&&LuxUI.price()>0", timeout=20000)
    return cx, P


def pick_bot(P, bid):
    P.evaluate("id=>{sel=id;render()}", bid)
    P.wait_for_timeout(300)


# 표 id → (현물/선물, 차트 아래 탭)
TABLES = {'d-fills': ('spot', 'fills'), 'd-hist': ('spot', 'hist'), 'f-fills': ('fut', 'fills'), 'f-hist': ('fut', 'hist'), 'fd-log': ('fut', 'flog'), 'fd-siglog': ('fut', 'siglog')}
DM = {'d-hist': ['1', None, '4', None, 'r', None, '3'], 'd-fills': ['1', '2', None, '4', None, None, '3', None]}   # 12-26 한 건 한 줄: 시각·방향·종류·가격


def goto_table(P, tid):
    mode, ft = TABLES[tid]
    P.click('#seg [data-seg=%s]' % mode)
    P.wait_for_timeout(250)
    if mode == 'fut':
        P.wait_for_function("()=>!document.querySelector('#ftabs [data-ft=flog]').hidden", timeout=8000)
    P.click('#ftabs [data-ft=%s]' % ft)
    P.wait_for_function("t=>{const e=document.getElementById(t);return !!e&&e.getBoundingClientRect().height>0}", arg=tid, timeout=8000)
    P.wait_for_timeout(250)


ST_JS = """tid=>{const t=document.getElementById(tid);if(!t)return null;const vis=r=>{const c=getComputedStyle(r);return c.display!=='none'&&r.getBoundingClientRect().height>0};
const rs=[...t.tBodies[0].rows].filter(r=>!r.classList.contains('none')&&!r.classList.contains('fx'));const th=t.tHead;
const btn=document.querySelector('button.mobmore[data-t="'+tid+'"]');
return {cls:t.classList.contains('mob'),n:rs.length,vis:rs.filter(vis).length,mh:rs.filter(r=>r.classList.contains('mh')).length,mhHidden:rs.filter(r=>r.classList.contains('mh')&&!vis(r)).length,
xo:rs.filter(r=>r.classList.contains('xo')||r.classList.contains('fxon')).length,thv:th?vis(th):false,btn:!!btn,bv:btn?vis(btn):false,btxt:btn?btn.innerText:'',
none:!!t.querySelector('tr.none'),noneVis:[...t.querySelectorAll('tr.none')].some(vis),noneTxt:(t.querySelector('tr.none')||{innerText:''}).innerText,
maxH:Math.max(0,...rs.filter(vis).map(r=>Math.round(r.getBoundingClientRect().height))),y:Math.round(scrollY),
btnAfter:btn?!!(t.compareDocumentPosition(btn)&Node.DOCUMENT_POSITION_FOLLOWING):false,sameBox:btn?(t.closest('[id^=fp-]')===btn.closest('[id^=fp-]')):false}}"""
CELLS_JS = """tid=>{const t=document.getElementById(tid);const r=[...t.tBodies[0].rows].find(r=>!r.classList.contains('none')&&!r.classList.contains('fx')&&r.getBoundingClientRect().height>0&&getComputedStyle(r).display!=='none');
if(!r)return null;const v=e=>getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;return [...r.cells].map(c=>({m:c.getAttribute('data-m'),v:v(c)}))}"""
HEIGHT_JS = """tid=>{const t=document.getElementById(tid);const a=t.getBoundingClientRect();let b=a.bottom;const btn=document.querySelector('button.mobmore[data-t="'+tid+'"]');
if(btn&&btn.getBoundingClientRect().height>0)b=Math.max(b,btn.getBoundingClientRect().bottom);return Math.round(b-a.top)}"""
EXP_JS = """tid=>{const t=document.getElementById(tid);const p=t&&t.closest('[id^=fp-]');if(!p)return null;const v=e=>!!e&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().height>0;
const w=p.querySelector('.mobexw'),b=p.querySelector('.mobexb'),d=p.querySelector('.mobexd');return {w:!!w,b:!!b,d:!!d,bv:v(b),dv:v(d),bt:b?b.innerText.trim():''}}"""
OVER_JS = "()=>document.documentElement.scrollWidth<=innerWidth+1"


def stt(P, tid):
    try:
        return P.evaluate(ST_JS, tid)
    except Exception as e:
        return None


def first_row_click(P, tid):
    loc = P.locator('#%s tbody tr:not(.none):not(.fx)' % tid).first
    c = loc.locator('td[data-m="1"]').first
    if c.count():
        c.click()
    else:
        loc.locator('td').first.click()
    P.wait_for_timeout(200)


def more_all(P, tid, tot):
    """더 보기를 끝까지 눌러 10개씩 늘어나는지, 다 보이면 단추가 사라지는지 본다. 반환: 누른 횟수"""
    k = 0
    while k < 20:
        s = stt(P, tid)
        if not s or not s['bv']:
            break
        before = s['vis']
        # [더 보기]는 목록 상자 안 끝에 있다(12-24). 마우스로 누르면 상자가 끝까지 내려가 "끝 닿으면 더 붙이기"가 먼저 돌므로, 단추가 하는 일만 보려고 화면을 움직이지 않고 누른다
        P.evaluate("t=>document.querySelector('button.mobmore[data-t=\"'+t+'\"]').click()", tid)
        P.wait_for_timeout(300)
        s2 = stt(P, tid)
        k += 1
        exp = min(before + 10, tot)   # 12-26 더 보기 단위 10건
        ck(s2 is not None and s2['vis'] == exp, '%s 더 보기 %d번째: %d → %d줄 (기대 %d)' % (tid, k, before, s2['vis'] if s2 else -1, exp))
    return k


def mobile_table(P, tid, w):
    """휴대폰 폭에서 한 표의 약속을 모두 검사한다"""
    p = '[%d] %s ' % (w, tid)
    goto_table(P, tid)
    s = stt(P, tid)
    ck(s is not None and s['cls'], p + '표에 class mob')
    if not s:
        return
    tot = s['n']
    ck(tot > 10, p + '줄이 10개를 넘는 자료(%d줄)' % tot)
    ck(not s['thv'], p + 'thead 가 안 보인다')
    # 12-24 대표 "15개까지만 나오게, 나머지는 끌어서": 휴대폰도 처음 30건을 그리고(상자에는 15줄 높이만 보임) 나머지는 [더 보기]·끝까지 내리기
    n0 = min(10, tot)   # 12-26 대표: 처음 최근 10건(MOB_PC=10)
    ck(s['vis'] == n0 and s['mh'] == tot - n0 and s['mhHidden'] == tot - n0, p + '처음엔 %d줄을 그리고 나머지(%d)는 class mh 로 숨는다 (보임 %d · mh %d · 숨음 %d)' % (n0, tot - n0, s['vis'], s['mh'], s['mhHidden']))
    if tot > 10:
        ck(s['bv'] and '더 보기' in s['btxt'] and s['btnAfter'] and s['sameBox'] and P.evaluate("t=>{const b=document.querySelector('button.mobmore[data-t=\"'+t+'\"]');return !!b&&!!b.closest('.tscr')}", tid), p + '표 뒤 목록 상자 안 끝에 button.mobmore "더 보기" (%r)' % s['btxt'])
    else:
        ck(not s['bv'], p + '10건 이하면 [더 보기] 없음')
    ck(s['maxH'] <= 40, p + '한 건이 한 줄: 접힌 줄 높이 ≤ 40px (가장 큰 값 %dpx)' % s['maxH'])
    print('  (높이) %s 폭%d: 접힌 줄 최대 %dpx · 목록 전체(표+더 보기 단추) %dpx · 줄 %d개' % (tid, w, s['maxH'], P.evaluate(HEIGHT_JS, tid), tot), flush=True)
    ck(P.evaluate(OVER_JS), p + '가로로 넘치지 않는다')
    cells = P.evaluate(CELLS_JS, tid) or []
    if tid in DM:
        ck([c['m'] for c in cells] == DM[tid], p + '칸 data-m 순서 %s (기대 %s)' % ([c['m'] for c in cells], DM[tid]))
    ck(len(cells) > 0 and any(c['m'] is None for c in cells) and any(c['m'] == '1' for c in cells), p + 'data-m 없는 칸과 "1" 칸이 있다')
    ck(len(cells) > 0 and all(c['v'] == (c['m'] is not None) for c in cells), p + '접힌 줄: data-m 있는 칸만 보이고 없는 칸은 안 보인다 %s' % [(c['m'], c['v']) for c in cells])
    # 펼치기
    fxm = tid == 'f-hist'
    first_row_click(P, tid)
    cl = 'fxon' if fxm else 'xo'
    on = P.evaluate("t=>{const r=document.querySelector('#'+t+' tbody tr:not(.none):not(.fx)');return r.classList.contains('%s')}" % cl, tid)
    ck(on, p + '줄을 누르면 tr 에 class %s' % cl)
    if fxm:
        ck(P.evaluate("()=>!!document.querySelector('#f-hist tr.fx')"), p + 'f-hist: 그 아래 tr.fx 판단 기록 줄이 생긴다')
    cells2 = P.evaluate(CELLS_JS, tid) or []
    ck(len(cells2) > 0 and all(c['v'] for c in cells2), p + '펼치면 data-m 없는 칸도 보인다')
    first_row_click(P, tid)
    off = P.evaluate("t=>{const r=document.querySelector('#'+t+' tbody tr:not(.none):not(.fx)');return !r.classList.contains('%s')}" % cl, tid)
    cells3 = P.evaluate(CELLS_JS, tid) or []
    ck(off and len(cells3) > 0 and all(c['v'] == (c['m'] is not None) for c in cells3), p + '다시 누르면 접힌다')
    # 설명 접기
    e = P.evaluate(EXP_JS, tid)
    need = tid in ('d-fills', 'd-hist', 'f-fills', 'f-hist')
    if e and (e['w'] or need):
        ck(e['w'] and e['b'] and e['d'], p + '설명이 .mobexw 안에 button.mobexb 와 .mobexd 로 있다 %s' % e)
        ck(e['b'] and '설명' in e['bt'] and e['bv'] and not e['dv'], p + '처음엔 .mobexd 가 안 보이고 "설명" 단추가 보인다')
        if e['b']:
            try:
                P.evaluate("t=>document.getElementById(t).closest('[id^=fp-]').querySelector('.mobexb').click()", tid)
            except Exception:
                pass
            P.wait_for_timeout(200)
            e2 = P.evaluate(EXP_JS, tid)
            ck(e2 and e2['dv'], p + '.mobexb 를 누르면 .mobexd 가 보인다')
    else:
        print('  (건너뜀) %s: 설명 칸 없음(필수 아님)' % tid, flush=True)
    # 더 보기
    goto_table(P, tid)
    s = stt(P, tid)
    k = more_all(P, tid, tot)
    s = stt(P, tid)
    ck(s is not None and s['vis'] == tot and not s['bv'], p + '다 보이면 더 보기 단추가 안 보인다 (보임 %s/%d · 단추 %s)' % (s and s['vis'], tot, s and s['bv']))


def persist(P, tid):
    """펼친 줄과 보던 건수는 화면이 다시 그려져도 그대로다(render() · 시세 갱신)"""
    p = '[360] %s 다시 그려져도 ' % tid
    P.reload()
    P.wait_for_function("()=>typeof cur!=='undefined'&&!!cur&&typeof LuxUI!=='undefined'&&LuxUI.price&&LuxUI.price()>0", timeout=20000)
    pick_bot(P, G['gid'])
    goto_table(P, tid)
    s0 = stt(P, tid)
    if not s0 or not s0['btn']:
        ck(False, p + '그대로 (더 보기 단추 없음 — 시험 못 함)')
        return
    if s0['bv']:
        P.evaluate("t=>document.querySelector('button.mobmore[data-t=\"'+t+'\"]').click()", tid)
        P.wait_for_timeout(200)
    first_row_click(P, tid)
    P.evaluate("t=>document.getElementById(t).scrollIntoView()", tid)
    P.wait_for_timeout(200)
    a = stt(P, tid)
    P.evaluate("()=>render()")
    P.wait_for_timeout(500)
    b = stt(P, tid)
    ck(bool(a and b and a['xo'] == b['xo'] >= 1 and a['vis'] == b['vis'] and a['vis'] > 10), p + 'render() 뒤에도 펼친 줄 %s→%s · 보이는 줄 %s→%s' % (a and a['xo'], b and b['xo'], a and a['vis'], b and b['vis']))
    ck(a and b and abs(a['y'] - b['y']) <= 50, p + 'render() 뒤 scrollY %s→%s (±50)' % (a and a['y'], b and b['y']))
    P.wait_for_timeout(3500)   # 시세가 바뀌어 다시 그려질 때까지
    c = stt(P, tid)
    ck(a and c and a['xo'] == c['xo'] and a['vis'] == c['vis'], p + '시세 갱신 뒤에도 펼친 줄 %s→%s · 보이는 줄 %s→%s' % (a and a['xo'], c and c['xo'], a and a['vis'], c and c['vis']))
    ck(a and c and abs(a['y'] - c['y']) <= 50, p + '시세 갱신 뒤 scrollY %s→%s (±50)' % (a and a['y'], c and c['y']))


def sect(name, fn):
    try:
        fn()
    except Exception as e:
        ck(False, '구간 예외: %s — %s %s' % (name, type(e).__name__, str(e).replace(chr(10), ' ')[:140]))


TITLES = {}
ALLERR = []


def shot(P, name):
    try:
        P.locator('#fillbox').screenshot(path=os.path.join(SHOTS, name))
    except Exception as e:
        print('  (사진 실패) %s %s' % (name, str(e)[:80]), flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])

    # ---------- 360px ----------
    cx = P = None
    try:
        cx, P = ctx(b, 360)
        pick_bot(P, G['gid'])
        for tid in ('d-hist', 'd-fills'):
            sect('360 ' + tid, lambda tid=tid: mobile_table(P, tid, 360))
        # 제목은 그대로 보이고, 건수·합계가 1280 과 같아야 한다
        def title360():
            goto_table(P, 'd-hist')
            t = P.inner_text('#hist-title')
            TITLES['spot360'] = t
            ck(P.is_visible('#hist-title') and re.search(r'거래 이력 \(\d+건 · 합계', t) is not None, '[360] 건수·합계 제목(#hist-title)은 그대로 보인다: %s' % t)
        sect('360 제목', title360)
        # 사진(현물): 맨 위로
        def shots_spot():
            goto_table(P, 'd-hist')
            P.evaluate("()=>document.getElementById('fillbox').scrollIntoView()")
            shot(P, 'mob_360_spot_hist.png')
            goto_table(P, 'd-fills')
            shot(P, 'mob_360_spot_fills.png')
        sect('360 사진 현물', shots_spot)
        # 참고(검사 아님): mob 을 떼고 숨긴 줄을 모두 보이게 한 "고치기 전에 가까운" 모양의 표 높이
        def old_height():
            for tid in ('d-hist', 'd-fills'):
                goto_table(P, tid)
                h = P.evaluate("t=>{const e=document.getElementById(t);e.classList.remove('mob');e.querySelectorAll('tr.mh').forEach(r=>r.classList.remove('mh'));return Math.round(e.getBoundingClientRect().height)}", tid)
                print('  (참고) mob 을 뗀 옛 모양 %s 폭360: 표 높이 %dpx' % (tid, h), flush=True)
            P.reload()
            P.wait_for_function("()=>typeof cur!=='undefined'&&!!cur&&typeof LuxUI!=='undefined'&&LuxUI.price&&LuxUI.price()>0", timeout=20000)
            pick_bot(P, G['gid'])
        sect('360 참고 옛 높이', old_height)
        # 선물
        for tid in ('f-hist', 'f-fills', 'fd-log', 'fd-siglog'):
            sect('360 ' + tid, lambda tid=tid: mobile_table(P, tid, 360))

        def title360f():
            goto_table(P, 'f-hist')
            t = P.inner_text('#fhist-title')
            TITLES['fut360'] = t
            ck(P.is_visible('#fhist-title') and re.search(r'거래 이력 \(\d+건 · 합계', t) is not None, '[360] 선물 건수·합계 제목(#fhist-title)은 그대로 보인다: %s' % t)
            P.evaluate("()=>document.getElementById('fillbox').scrollIntoView()")
            shot(P, 'mob_360_fut_hist.png')
        sect('360 선물 제목·사진', title360f)

        def tabs360():
            goto_table(P, 'f-hist')
            r = P.evaluate("()=>[...document.querySelectorAll('#ftabs button')].filter(b=>b.getBoundingClientRect().height>0).map(b=>Math.round(b.getBoundingClientRect().top))")
            ck(len(r) == 4 and max(r) - min(r) <= 1, '[360] 선물 탭 4개가 한 줄에 들어간다 (top %s)' % r)
        sect('360 선물 탭', tabs360)
        # 다시 그려져도 그대로
        for tid in ('d-hist', 'd-fills', 'f-hist', 'f-fills', 'fd-log', 'fd-siglog'):
            sect('360 유지 ' + tid, lambda tid=tid: persist(P, tid))
        # 빈 목록(현물)
        def empty_spot():
            pick_bot(P, G['eid'])
            for tid in ('d-fills', 'd-hist'):
                goto_table(P, tid)
                s = stt(P, tid)
                ck(s is not None and s['noneVis'] and '아직' in s['noneTxt'] and not s['bv'], '[360] 빈 목록 %s: tr.none 글 "%s" 보임 · 더 보기 단추 없음 (보이는 단추 %s)' % (tid, s and s['noneTxt'].strip(), s and s['bv']))
        sect('360 빈 현물', empty_spot)
        ALLERR += P.errs
    except Exception as e:
        ck(False, '구간 예외: 360 준비 — %s %s' % (type(e).__name__, str(e).replace(chr(10), ' ')[:140]))
    finally:
        if cx:
            cx.close()

    # ---------- 400px: 줄 높이 · 가로 넘침 ----------
    cx = P = None
    try:
        cx, P = ctx(b, 400)
        pick_bot(P, G['gid'])
        for tid in TABLES:
            def h400(tid=tid):
                goto_table(P, tid)
                s = stt(P, tid)
                print('  (높이) %s 폭400: 접힌 줄 최대 %spx · 목록 전체 %spx · 줄 %s개' % (tid, s and s['maxH'], P.evaluate(HEIGHT_JS, tid), s and s['n']), flush=True)
                ck(s is not None and s['maxH'] <= 40 and s['cls'], '[400] %s 접힌 줄 높이 ≤ 40px (%s) · class mob %s' % (tid, s and s['maxH'], s and s['cls']))
                ck(P.evaluate(OVER_JS), '[400] %s 가로로 넘치지 않는다' % tid)
            sect('400 ' + tid, h400)
        ALLERR += P.errs
    except Exception as e:
        ck(False, '구간 예외: 400 준비 — %s %s' % (type(e).__name__, str(e).replace(chr(10), ' ')[:140]))
    finally:
        if cx:
            cx.close()

    # ---------- 1280px: PC 표 (12-24 게시판 2390: 처음 30건 + [더 보기], 설명은 그대로 보임) ----------
    cx = P = None
    try:
        cx, P = ctx(b, 1280)
        pick_bot(P, G['gid'])
        for tid in TABLES:
            def pc(tid=tid):
                goto_table(P, tid)
                s = stt(P, tid)
                e = P.evaluate(EXP_JS, tid)
                p_ = '[1280] %s ' % tid
                ck(s is not None and s['cls'], p_ + '표에 class mob')
                ck(s is not None and s['vis'] == min(s['n'], 10) and s['n'] > 10, p_ + 'PC 는 처음 10건(적으면 전부)이 보인다 (%s/%s, mh %s)' % (s and s['vis'], s and s['n'], s and s['mh']))
                ck(s is not None and not s['thv'] and s['maxH'] <= 40, p_ + 'PC 도 한 줄 모양: thead 없음 · 줄 높이 ≤ 40px (%s)' % (s and s['maxH']))
                ck(s is not None and s['bv'] == (s['n'] > 10), p_ + 'button.mobmore 는 10건을 넘을 때만 보인다')
                if tid in ('d-fills', 'd-hist', 'f-fills', 'f-hist') or (e and e['w']):
                    ck(e is not None and e['w'] and not e['bv'] and e['dv'], p_ + '.mobexb 는 안 보이고 .mobexd 는 보인다 %s' % e)
            sect('1280 ' + tid, pc)

        def t1280():
            goto_table(P, 'd-hist')
            TITLES['spot1280'] = P.inner_text('#hist-title')
            nrows = P.evaluate("()=>[...document.querySelectorAll('#d-hist tbody tr:not(.none):not(.fx)')].filter(r=>r.getBoundingClientRect().height>0).length")
            m = re.search(r'\((\d+)건', TITLES['spot1280'])
            ck(m is not None and int(m.group(1)) <= 200 and nrows == min(10, int(m.group(1))), '[1280] 현물 거래 이력 tbody 줄 수 %d = 제목 N (%s)' % (nrows, TITLES['spot1280']))
            goto_table(P, 'f-hist')
            TITLES['fut1280'] = P.inner_text('#fhist-title')
            nrows = P.evaluate("()=>[...document.querySelectorAll('#f-hist tbody tr[data-pid]')].filter(r=>r.getBoundingClientRect().height>0).length")
            m = re.search(r'\((\d+)건', TITLES['fut1280'])
            ck(m is not None and nrows == min(10, int(m.group(1))), '[1280] 선물 거래 이력 tbody 줄 수 %d = 제목 N (%s)' % (nrows, TITLES['fut1280']))
        sect('1280 제목', t1280)

        def shot1280():
            goto_table(P, 'd-hist')
            P.evaluate("()=>document.getElementById('fillbox').scrollIntoView()")
            shot(P, 'mob_1280_spot_hist.png')
        sect('1280 사진', shot1280)
        ALLERR += P.errs
    except Exception as e:
        ck(False, '구간 예외: 1280 준비 — %s %s' % (type(e).__name__, str(e).replace(chr(10), ' ')[:140]))
    finally:
        if cx:
            cx.close()

    # ---------- 같은 장부 → 앞뒤 건수·합계가 같다 ----------
    ck(bool(TITLES.get('spot360')) and TITLES.get('spot360') == TITLES.get('spot1280'), '현물 제목 360px = 1280px: %r / %r' % (TITLES.get('spot360'), TITLES.get('spot1280')))
    ck(bool(TITLES.get('fut360')) and TITLES.get('fut360') == TITLES.get('fut1280'), '선물 제목 360px = 1280px: %r / %r' % (TITLES.get('fut360'), TITLES.get('fut1280')))

    # ---------- 빈 목록(선물 · 판단 기록): 자료 없는 회원 L003(id 3), 판단 기록 저장 없음 ----------
    cx = P = None
    try:
        cx, P = ctx(b, 360, who=3, logs=False)
        for tid in ('f-fills', 'f-hist', 'fd-log'):
            def emp(tid=tid):
                goto_table(P, tid)
                s = stt(P, tid)
                ck(s is not None and s['noneVis'] and '아직' in s['noneTxt'] and not s['bv'], '[360] 빈 목록 %s: tr.none 글 "%s" 보임 · 더 보기 단추 없음' % (tid, s and s['noneTxt'].strip()))
            sect('빈 ' + tid, emp)
        ALLERR += P.errs
    except Exception as e:
        ck(False, '구간 예외: 빈 선물 준비 — %s %s' % (type(e).__name__, str(e).replace(chr(10), ' ')[:140]))
    finally:
        if cx:
            cx.close()

    # ---------- 지킴 ----------
    ck(all(h.startswith('localhost:') or h == 'bkhnpuymukgsdkbhtnlm.supabase.co' or h == 'api.bybit.com' for h in HOSTS), '요청 주소는 localhost·supabase(가짜 답)·api.bybit.com 뿐: %s' % sorted(HOSTS))
    ck(not ALLERR, '화면 오류 없음 %s' % ALLERR[:3])
    b.close()

if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
for i, f in enumerate(FAILS, 1):
    print('%2d. %s' % (i, f[:170]))
sys.exit(1 if bad else 0)
