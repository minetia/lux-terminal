import sys, os, json, re, time, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import admhelp
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass

PORT = int(os.environ.get('LUX_PORT', '8824'))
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
// 현물 그리드 봇: 40칸, 두 번 오르내림 → 체결 400건 · 거래 211줄(진행 중 12줄이 닫힌 줄 사이). 끝에서 꺼 둔다(화면이 더 체결하지 않게)
const gid = L.botCreate(S, 2, { type: 'grid', name: '시험 그리드', budget: 130000000, low: 80000000000, high: 100000000000, cells: 40, perCell: 3000000 }, T0);
L.botOn(S, 2, gid, T0 + 1000);
let t = T0 + 10000; const tick = px => { L.botTick(S, { now: t, at: t, px }); t += 5000 };
for (let c = 0; c < 5; c++) { tick(100500123456); tick(80010654321) }
tick(100500123456); tick(92000987654); tick(94000333333);
L.botOff(S, 2, gid, t + 1000);
// 빈 분할매수 봇(체결 없음) — 빈 목록 시험용
const eid = L.botCreate(S, 2, { type: 'dca', name: '빈 봇', budget: 10000000, intervalMin: 30, perUsdt: 2000000, tpBp: 300 }, T0);
// 선물: 이체 후 닫힌 포지션 38건
L.xfer(S, 2, 's2f', 40000000);
for (let i = 0; i < 120; i++) {
  const tt = NOW - 5 * 3600e3 + i * 140000, px = 90000123456 + (i %% 7) * 50000000;
  L.futOpen(S, 2, i %% 2 ? 1 : -1, { margin: 500000, lev: 5, auto: i %% 3 == 0 ? 1 : 0, tf: i %% 3 == 0 ? '15m' : null }, { px, now: tt, at: tt });
  const cp = Math.round(px * (1 + ((i %% 5) - 2) * 0.003));
  L.futClose(S, 2, ['신호 반전', '수동 청산', 'TP', 'SL', '추적청산'][i %% 5], cp, { px: cp, now: tt + 100000, at: tt + 100000 });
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
DM = {'d-hist': ['1', '2', '2', None, 'r', None, '2'], 'd-fills': ['1', '1', '2', '2', 'r', None, '2', None]}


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

def sect(name, fn):
    try:
        fn()
    except Exception as e:
        ck(False, '구간 예외: %s — %s %s' % (name, type(e).__name__, str(e).replace(chr(10), ' ')[:140]))


TAG = os.environ.get('LUX_TAG', 'pc')
ALLERR = []
NUMS = []   # 앞뒤 비교용 숫자


def shot(P, name, full=False):
    try:
        if full:
            P.screenshot(path=os.path.join(SHOTS, name))
        else:
            P.locator('#fillbox').screenshot(path=os.path.join(SHOTS, name))
    except Exception as e:
        print('  (사진 실패) %s %s' % (name, str(e)[:80]), flush=True)


# 목록 칸(.tscr 이 있으면 그것, 없으면 표) 재기 — 첫 화면(스크롤 0)에서 통째로 보이는 거래 줄 수
M_JS = """tid=>{const t=document.getElementById(tid);if(!t)return null;const w=t.closest('.tscr'),host=w||t,hr=host.getBoundingClientRect(),H=innerHeight;
const th=t.tHead&&t.tHead.getBoundingClientRect().height>0?t.tHead.getBoundingClientRect():null;const top=Math.max(0,hr.top+(th?th.height:0));
const rs=[...t.tBodies[0].rows].filter(r=>!r.classList.contains('none')&&!r.classList.contains('fx')&&getComputedStyle(r).display!=='none'&&r.getBoundingClientRect().height>0);
const vis=rs.filter(r=>{const q=r.getBoundingClientRect();return q.top>=top-1&&q.bottom<=Math.min(H,hr.bottom)+1}).length;
const cont=w||t.parentElement;
return {tscr:!!w,listH:Math.round(hr.height),listTop:Math.round(hr.top+scrollY),vis,rows:rs.length,sw:t.scrollWidth,cw:cont.clientWidth,tw:Math.round(t.getBoundingClientRect().width),
doc:document.documentElement.scrollWidth,iw:innerWidth,maxH:Math.max(0,...rs.map(r=>Math.round(r.getBoundingClientRect().height))),
mh:[...t.tBodies[0].rows].filter(r=>r.classList.contains('mh')).length,
more:(()=>{const b=document.querySelector('button.mobmore[data-t="'+tid+'"]');return b&&b.getBoundingClientRect().height>0?b.innerText:''})(),
thv:t.tHead?getComputedStyle(t.tHead).display!=='none':false}}"""
STICKY_JS = """tid=>{const t=document.getElementById(tid),w=t.closest('.tscr');if(!w||!t.tHead)return null;const th=t.tHead.rows[0].cells[0];
w.scrollTop=300;const a=w.getBoundingClientRect().top,b=th.getBoundingClientRect().top;const st=w.scrollTop,pos=getComputedStyle(th).position;w.scrollTop=0;return {st,pos,d:Math.round(b-a),can:w.scrollHeight>w.clientHeight+5}}"""
PC_TABLES = ['d-hist', 'd-fills', 'f-hist', 'f-fills', 'fd-log', 'fd-siglog']


def meas(P, tid):
    try:
        return P.evaluate(M_JS, tid)
    except Exception:
        return None


def pc_view(P, w, h, need):
    """한 화면 크기에서 여섯 표를 모두 잰다. need = 첫 화면에 보여야 할 거래 줄 수"""
    for tid in PC_TABLES:
        p = '[%dx%d] %s ' % (w, h, tid)
        goto_table(P, tid)
        P.evaluate("()=>window.scrollTo(0,0)")
        P.wait_for_timeout(150)
        m = meas(P, tid)
        if not m:
            ck(False, p + '표를 못 찾음')
            continue
        NUMS.append((w, h, tid, m['listH'], m['listTop'], m['vis'], m['rows']))
        print('  (숫자) %s 목록 칸 높이 %dpx · 시작 y %dpx · 첫 화면에 보이는 줄 %d · 줄 %d' % (p, m['listH'], m['listTop'], m['vis'], m['rows']), flush=True)
        ck(m['tscr'] and 240 <= m['listH'] <= 760, p + '목록 칸(.tscr)이 있고 높이가 고정 범위(240~760px) 안: %dpx' % m['listH'])
        if tid != 'fd-siglog':   # 신호로그는 위에 요약표·고르개가 있어 첫 화면 대상이 아니다
            ck(m['vis'] >= min(need, m['rows']), p + '첫 화면(스크롤 0)에 거래 %d줄 이상 보임: %d줄' % (need, m['vis']))
        ck(m['doc'] <= m['iw'] + 1 and m['sw'] <= m['cw'] + 1, p + '가로로 넘치지 않는다 (표 %d / 칸 %d · 문서 %d / 창 %d)' % (m['sw'], m['cw'], m['doc'], m['iw']))
        s = P.evaluate(STICKY_JS, tid)
        ck(bool(s) and s['pos'] == 'sticky' and abs(s['d']) <= 2 and (s['st'] > 0 or not s['can']), p + '표 제목 줄이 위에 붙고 칸 안에서 스크롤된다 %s' % s)
    # 30건 + 더 보기 + 스크롤 끝
    p = '[%dx%d] d-hist ' % (w, h)
    goto_table(P, 'd-hist')
    m = meas(P, 'd-hist')
    ck(m and m['rows'] == 30 and m['mh'] > 100 and '더 보기' in m['more'], p + '처음 30건 + [더 보기] (줄 %s · 숨김 %s · 단추 %r)' % (m and m['rows'], m and m['mh'], m and m['more']))
    P.evaluate("()=>{const w=document.getElementById('d-hist').closest('.tscr');w.scrollTop=w.scrollHeight}")
    P.wait_for_timeout(500)
    m2 = meas(P, 'd-hist')
    ck(m2 and m2['rows'] == 50, p + '칸 끝까지 스크롤하면 mobMore 가 불려 20건 더 (30 → %s)' % (m2 and m2['rows']))
    P.click('button.mobmore[data-t="d-hist"]')
    P.wait_for_timeout(250)
    m3 = meas(P, 'd-hist')
    ck(m3 and m3['rows'] == 70, p + '[더 보기] 단추도 같은 길 (50 → %s)' % (m3 and m3['rows']))
    # 진행 중 맨 위
    st = P.evaluate("()=>{const r=[...document.querySelectorAll('#d-hist tbody tr:not(.none)')];const k=r.map(x=>x.classList.contains('op')?'O':'c').join('');return {k:k.slice(0,40),n:r.length,lastOp:k.lastIndexOf('O'),firstCl:k.indexOf('c'),ops:(k.match(/O/g)||[]).length}}")
    ck(st['ops'] == 12 and st['lastOp'] < st['firstCl'], p + '진행 중(12건)이 닫힌 거래보다 모두 위 %s' % st)


def text_checks(P, w, h):
    p = '[%dx%d] ' % (w, h)
    goto_table(P, 'd-fills')
    c = P.evaluate("()=>{const r=document.querySelector('#d-fills tbody tr');return [r.cells[0].innerText.trim(),r.cells[3].innerText.trim()]}")
    ck(re.match(r'^[▸▾]?\s*\d\d-\d\d \d\d:\d\d$', c[0]) is not None, p + '현물 체결 내역 시각 월-일 시:분 (연도 없음): %r' % c[0])
    ck(re.match(r'^[\d,]+\.\d\d$', c[1]) is not None, p + '현물 체결 내역 체결가 소수점 2자리: %r' % c[1])
    P.click('#d-fills tbody tr:first-child td:nth-child(3)')
    P.wait_for_timeout(200)
    c2 = P.evaluate("()=>{const r=document.querySelector('#d-fills tbody tr');return [r.classList.contains('xo'),r.cells[0].innerText.trim(),r.cells[3].innerText.trim()]}")
    ck(c2[0] and re.search(r'20\d\d-\d\d-\d\d \d\d:\d\d', c2[1]) is not None and re.match(r'^[\d,]+\.\d{6}$', c2[2]) is not None, p + '줄을 누르면 전체 값(연도 · 소수점 6자리): %r' % c2[1:])
    P.click('#d-fills tbody tr:first-child td:nth-child(3)')
    P.wait_for_timeout(150)
    c3 = P.evaluate("()=>{const r=document.querySelector('#d-fills tbody tr');return [r.classList.contains('xo'),r.cells[3].innerText.trim()]}")
    ck((not c3[0]) and re.match(r'^[\d,]+\.\d\d$', c3[1]) is not None, p + '다시 누르면 접힘 %r' % c3)
    goto_table(P, 'd-hist')
    c = P.evaluate("()=>{const r=[...document.querySelectorAll('#d-hist tbody tr.cl')][0];return [r.cells[0].innerText.trim(),r.cells[1].innerText.trim(),r.cells[2].innerText.trim()]}")
    ck(re.match(r'^[▸▾]?\s*\d\d-\d\d \d\d:\d\d → (\d\d-\d\d )?\d\d:\d\d$', c[0]) is not None, p + '현물 거래 이력 시각 월-일 시:분 → 시:분, 연도 없음: %r' % c[0])
    ck(re.match(r'^[\d,]+\.\d\d\b', c[1]) is not None and re.match(r'^[\d,]+\.\d\d$', c[2]) is not None, p + '현물 거래 이력 진입가·청산가 소수점 2자리: %r %r' % (c[1][:24], c[2]))
    n20 = P.evaluate("()=>[...document.querySelectorAll('#d-hist tbody tr:not(.mh)')].filter(r=>/20\\d\\d/.test(r.cells[0].innerText)).length")
    ck(n20 == 0, p + '현물 거래 이력 시각에 연도가 한 줄도 없다 (연도 든 줄 %d)' % n20)
    P.locator('#d-hist tbody tr.cl').first.locator('td').nth(4).click()
    P.wait_for_timeout(200)
    c2 = P.evaluate("()=>{const r=document.querySelector('#d-hist tbody tr.cl');return [r.classList.contains('xo'),r.cells[0].innerText.trim(),r.cells[2].innerText.trim()]}")
    ck(c2[0] and re.search(r'20\d\d-\d\d-\d\d \d\d:\d\d.*→.*20\d\d-\d\d-\d\d \d\d:\d\d', c2[1]) is not None and re.match(r'^[\d,]+\.\d{6}$', c2[2]) is not None, p + '거래 이력도 누르면 전체(연도 포함 · 6자리): %r %r' % (c2[1], c2[2]))
    P.locator('#d-hist tbody tr.cl').first.locator('td').nth(4).click()
    # 선물
    goto_table(P, 'f-hist')
    c = P.evaluate("()=>{const r=document.querySelector('#f-hist tbody tr[data-pid]');return [r.cells[0].innerText.trim(),r.cells[4].innerText.trim(),r.cells[5].innerText.trim()]}")
    ck(re.match(r'^[▸▾]?\s*\d\d-\d\d \d\d:\d\d → (\d\d-\d\d )?\d\d:\d\d$', c[0]) is not None, p + '선물 거래 이력 시각 월-일 시:분 → 시:분: %r' % c[0])
    ck(re.match(r'^[\d,]+\.\d\d$', c[1]) is not None and re.match(r'^[\d,]+\.\d\d$', c[2]) is not None, p + '선물 거래 이력 진입가·청산가 소수점 2자리: %r %r' % (c[1], c[2]))
    P.locator('#f-hist tbody tr[data-pid]').first.locator('td').nth(2).click()
    P.wait_for_timeout(250)
    c2 = P.evaluate("()=>{const r=document.querySelector('#f-hist tbody tr[data-pid]');return [r.classList.contains('fxon'),r.cells[0].innerText.trim(),r.cells[4].innerText.trim(),!!document.querySelector('#f-hist tr.fx')]}")
    ck(c2[0] and c2[3] and re.search(r'20\d\d-\d\d-\d\d', c2[1]) is not None and re.match(r'^[\d,]+\.\d{6}$', c2[2]) is not None, p + '선물 거래 이력 줄을 누르면 전체 값 + 판단 기록: %r %r' % (c2[1], c2[2]))
    P.locator('#f-hist tbody tr[data-pid]').first.locator('td').nth(2).click()
    P.wait_for_timeout(200)
    goto_table(P, 'f-fills')
    c = P.evaluate("()=>{const r=document.querySelector('#f-fills tbody tr');return [r.cells[0].innerText.trim(),r.cells[3].innerText.trim()]}")
    ck(re.match(r'^[▸▾]?\s*\d\d-\d\d \d\d:\d\d$', c[0]) is not None and re.match(r'^[\d,]+\.\d\d$', c[1]) is not None, p + '선물 체결 이력 시각·가격 짧게 %r' % c)
    # 해가 다른 시각은 연도 표시
    y = P.evaluate("()=>[tzp(Date.UTC(2020,5,3,1,2),'UTC'),tzp(Date.now(),'UTC'),tzpe(Date.UTC(2020,5,3,1,2),Date.UTC(2020,5,3,9,30),'UTC'),tzpe(Date.UTC(2020,5,3,1,2),Date.UTC(2020,5,4,9,30),'UTC')]")
    ck(y[0] == '2020-06-03 01:02' and re.match(r'^\d\d-\d\d \d\d:\d\d$', y[1]) is not None and y[2] == '09:30' and y[3] == '2020-06-04 09:30', p + '해가 다르면 연도 표시 · 같은 날 청산은 시각만 %s' % y)


def narrow_view(P, w, h):
    """901~1100px: 휴대폰과 같은 두 줄 모양"""
    for tid in ('d-hist', 'd-fills', 'f-hist', 'f-fills'):
        p = '[%dx%d] %s ' % (w, h, tid)
        goto_table(P, tid)
        m = meas(P, tid)
        cells = P.evaluate(CELLS_JS, tid) or []
        NUMS.append((w, h, tid, m['listH'], m['listTop'], m['vis'], m['rows']))
        print('  (숫자) %s 목록 칸 높이 %dpx · 첫 화면에 보이는 줄 %d · 접힌 줄 최대 %dpx · 표 %d / 칸 %d' % (p, m['listH'], m['vis'], m['maxH'], m['sw'], m['cw']), flush=True)
        ck(not m['thv'], p + '두 줄 모양: thead 가 안 보인다')
        ck(m['maxH'] <= 62, p + '거래 한 건이 두 줄 이내: 접힌 줄 높이 %dpx' % m['maxH'])
        ck(m['sw'] <= m['cw'] + 1 and m['doc'] <= m['iw'] + 1, p + '가로로 넘치지 않는다 (표 %d / 칸 %d · 문서 %d / 창 %d)' % (m['sw'], m['cw'], m['doc'], m['iw']))
        ck(len(cells) > 0 and all(c['v'] == (c['m'] is not None) for c in cells), p + '접힌 줄은 data-m 있는 칸만 보인다 %s' % [(c['m'], c['v']) for c in cells])
        ck(m['tscr'] and m['listH'] <= 760, p + '목록 칸 높이 고정 %dpx' % m['listH'])
        if w >= 1000:   # 901px 은 위 띠·차트 머리가 줄바꿈돼 첫 화면에 못 들어온다(스크롤로 본다)
            ck(m['vis'] >= 1, p + '첫 화면에 거래 1줄 이상 보임: %d' % m['vis'])
    goto_table(P, 'd-hist')
    P.locator('#d-hist tbody tr:not(.mh):not(.none)').first.locator('td[data-m="1"]').first.click()
    P.wait_for_timeout(200)
    on = P.evaluate("()=>document.querySelector('#d-hist tbody tr:not(.mh):not(.none)').classList.contains('xo')")
    ck(on, '[%dx%d] 두 줄 모양에서도 줄을 누르면 펼침' % (w, h))


def phone_view(P):
    goto_table(P, 'd-hist')
    m = meas(P, 'd-hist')
    cs = P.evaluate("()=>{const w=document.getElementById('d-hist').closest('.tscr');const c=getComputedStyle(w);return [c.maxHeight,c.overflowY]}")
    # 12-24 주군 "15개까지만 나오게, 나머지는 손으로 아래위로": 휴대폰도 목록 상자 높이를 두고 그 안에서 민다
    ck(cs[0] != 'none' and cs[1] == 'auto', '[360] 휴대폰도 목록 상자 높이를 둔다 (max-height %s · overflow-y %s)' % tuple(cs))
    h10 = P.evaluate("()=>Math.max(...[...document.querySelectorAll('#d-hist tbody tr:not(.mh):not(.none)')].slice(0,10).map(r=>r.getBoundingClientRect().height))")
    ck(m['rows'] == 30 and '더 보기' in m['more'] and h10 <= 60 and not m['thv'] and m['doc'] <= m['iw'] + 1, '[360] 휴대폰 목록: 30줄 그림 + 상자 안 더 보기 · 첫 10줄 접힌 높이 ≤ 60px (%dpx) · 가로 넘침 없음' % h10)
    t = P.evaluate("()=>{const r=document.querySelector('#d-hist tbody tr:not(.mh)');return [r.cells[0].innerText.trim(),r.cells[1].innerText.trim()]}")
    ck(re.match(r'^[▸▾]?\s*\d\d-\d\d \d\d:\d\d → 진행 중$', t[0]) is not None and re.search(r'\.\d{6}', t[1]) is not None, '[360] 휴대폰 시각·가격 모양 그대로(전체 값): %r %r' % (t[0], t[1][:24]))


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    for (w, h, need) in [(1366, 768, 2), (1920, 1080, 6), (1280, 800, 2)]:
        cx = P = None
        try:
            cx, P = ctx(b, w, h)
            pick_bot(P, G['gid'])
            sect('%dx%d 표' % (w, h), lambda: pc_view(P, w, h, need))
            if w == 1366:
                sect('글자 모양', lambda: text_checks(P, w, h))
            def pic():
                goto_table(P, 'd-hist')
                P.evaluate("()=>window.scrollTo(0,0)")
                shot(P, '%s_%dx%d_first.png' % (TAG, w, h), True)
                P.evaluate("()=>document.getElementById('fillbox').scrollIntoView()")
                shot(P, '%s_%dx%d_scrolled.png' % (TAG, w, h), True)
            sect('%dx%d 사진' % (w, h), pic)
            ALLERR += P.errs
        except Exception as e:
            ck(False, '구간 예외: %dx%d — %s %s' % (w, h, type(e).__name__, str(e).replace(chr(10), ' ')[:140]))
        finally:
            if cx:
                cx.close()
    # 넓은 목록의 가로 넘침 (선물 거래 이력 열 열 개) — 1101 은 PC 모양의 가장 좁은 곳
    for (w, h) in [(1101, 800)]:
        cx = P = None
        try:
            cx, P = ctx(b, w, h)
            pick_bot(P, G['gid'])
            sect('%d 표' % w, lambda: pc_view(P, w, h, 1))
            ALLERR += P.errs
        except Exception as e:
            ck(False, '구간 예외: %d — %s %s' % (w, type(e).__name__, str(e).replace(chr(10), ' ')[:140]))
        finally:
            if cx:
                cx.close()
    # 좁은 창 1000 · 901
    for (w, h) in [(1000, 800), (901, 800), (1100, 800)]:
        cx = P = None
        try:
            cx, P = ctx(b, w, h)
            pick_bot(P, G['gid'])
            sect('%d 좁은 창' % w, lambda: narrow_view(P, w, h))
            if w == 1000:
                def pic():
                    goto_table(P, 'd-hist')
                    P.evaluate("()=>window.scrollTo(0,0)")
                    shot(P, '%s_%dx%d_first.png' % (TAG, w, h), True)
                    P.evaluate("()=>document.getElementById('fillbox').scrollIntoView()")
                    shot(P, '%s_%dx%d_scrolled.png' % (TAG, w, h), True)
                sect('1000 사진', pic)
            ALLERR += P.errs
        except Exception as e:
            ck(False, '구간 예외: %d — %s %s' % (w, type(e).__name__, str(e).replace(chr(10), ' ')[:140]))
        finally:
            if cx:
                cx.close()
    # 휴대폰
    cx = P = None
    try:
        cx, P = ctx(b, 360, 800)
        pick_bot(P, G['gid'])
        sect('360', lambda: phone_view(P))
        def pic():
            goto_table(P, 'd-hist')
            P.evaluate("()=>document.getElementById('fillbox').scrollIntoView()")
            shot(P, '%s_360x800_scrolled.png' % TAG, True)
        sect('360 사진', pic)
        ALLERR += P.errs
    except Exception as e:
        ck(False, '구간 예외: 360 — %s %s' % (type(e).__name__, str(e).replace(chr(10), ' ')[:140]))
    finally:
        if cx:
            cx.close()
    ck(all(h.startswith('localhost:') or h == 'bkhnpuymukgsdkbhtnlm.supabase.co' or h == 'api.bybit.com' for h in HOSTS), '요청 주소는 localhost·supabase(가짜 답)·api.bybit.com 뿐: %s' % sorted(HOSTS))
    ck(not ALLERR, '화면 오류 없음 %s' % ALLERR[:3])
    b.close()

if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
for i, f in enumerate(FAILS, 1):
    print('%2d. %s' % (i, f[:200]))
sys.exit(1 if bad else 0)
