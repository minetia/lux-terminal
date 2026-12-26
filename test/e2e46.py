import sys, os, json, re, time, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import admhelp
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass

PORT = int(os.environ.get('LUX_PORT', '8846'))
U = 'http://localhost:%d/' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('LUX_SHOTS', 'E:/md/lux/shots_list15')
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
for (let i = 0; i < 120; i++) FL.push({ v: 1, at: NOW - i * 900e3, pre: i %% 2 ? 'srv' : 't15', tf: '15m', bar: Math.floor((NOW - i * 900e3) / 900e3) * 900, src: 'bar', side: i %% 2 ? 1 : -1, act: ['enter', 'skip', 'hold', 'exitOnly'][i %% 4], why: WHY[i %% 4], mg: 100, age: i %% 3, el: 5 + i, blk: null, pos: null, note: i %% 5 == 0 ? '시험' : null });
for (let i = 0; i < 120; i++) SG.push({ v: 2, bar_t: Math.floor((NOW - i * 3600e3 - 86400e3) / 900e3) * 900, tf: '15m', preset: i %% 2 ? 'srv' : 't15', side: i %% 2 ? 1 : -1, px: 90000 + i, mg: 0.4, blk: i %% 4 == 0 ? 'EMA200' : null, ok: i %% 4 != 0, r1: 0.1 * i, r4: -0.05 * i, r12: null, at: NOW - i * 3600e3 });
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


def ctx(b, w, h=900, who=2, logs=True, nfl=120, nsg=120, phone=False):
    cx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, locale='ko-KR', is_mobile=phone, has_touch=phone)
    js = "if(localStorage.getItem('lux_terminal_v1')===null)localStorage.setItem('lux_terminal_v1',%s);" % json.dumps(json.dumps(G['S']))
    if logs:
        js += "if(localStorage.getItem('lux_fsig')===null)localStorage.setItem('lux_fsig',%s);" % json.dumps(json.dumps({'v': 1, 'rows': G['FL'][:nfl]}))
        js += "if(localStorage.getItem('lux_siglog')===null)localStorage.setItem('lux_siglog',%s);" % json.dumps(json.dumps({'v': 2, 'rows': G['SG'][:nsg]}))
    cx.add_init_script(js)
    cx.route('**/*', handler)
    admhelp.no_server(cx)   # 진짜 Supabase 에는 닿지 않는다(스위치 꺼짐 가짜 답)
    P = cx.new_page()
    P.set_default_timeout(15000)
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
TABLES = {'d-fills': ('spot', 'fills'), 'd-hist': ('spot', 'hist'), 's-dec': ('spot', 'flog'), 's-after': ('spot', 'siglog'), 'f-fills': ('fut', 'fills'), 'f-hist': ('fut', 'hist'), 'fd-log': ('fut', 'flog'), 'fd-siglog': ('fut', 'siglog')}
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


# ---- 목록 15줄 · 끌기 · 스크롤바 숨김 (12-24 주군: "리스트를 15개까지만 나오게, 나머지는 마우스로 혹은 손으로 아래위로 드래그", "스크롤은 안보이게") ----
# LUX46_SHOT=태그 이면 시험 없이 네 탭 사진만 찍는다(전후 비교용)
BOX_JS = """tid=>{const t=document.getElementById(tid);if(!t)return null;const w=t.closest('.tscr');if(!w)return{tscr:false};
const wr=w.getBoundingClientRect(),cs=getComputedStyle(w);
const rows=[...t.tBodies[0].rows].filter(r=>!r.classList.contains('none')&&!r.classList.contains('fx')&&getComputedStyle(r).display!=='none');
const full=rows.filter(r=>{const b=r.getBoundingClientRect();return b.height>0&&b.top>=wr.top-1&&b.bottom<=wr.bottom+1}).length;
const part=rows.filter(r=>{const b=r.getBoundingClientRect();return b.height>0&&b.bottom>wr.top+1&&b.top<wr.bottom-1}).length;
const th=t.tHead&&getComputedStyle(t.tHead).display!=='none'?t.tHead.getBoundingClientRect().height:0;
const btn=w.querySelector('.mobmore'),nb=document.querySelector('.mobmore[data-t="'+tid+'"]');
return{tscr:true,h:Math.round(wr.height),top:Math.round(wr.top),ih:innerHeight,rows:rows.length,full,part,th:Math.round(th),sbw:w.offsetWidth-w.clientWidth-(parseFloat(cs.borderLeftWidth)||0)-(parseFloat(cs.borderRightWidth)||0),
 sbh:w.offsetHeight-w.clientHeight-(parseFloat(cs.borderTopWidth)||0)-(parseFloat(cs.borderBottomWidth)||0),sw:cs.scrollbarWidth,ov:cs.overflowY,st:w.scrollTop,sh:w.scrollHeight,ch:w.clientHeight,
 btnIn:!!btn,btnOut:!!nb&&!w.contains(nb),btnV:!!nb&&!nb.hidden,ti:w.tabIndex,none:!!t.querySelector('tr.none'),noneTx:(t.querySelector('tr.none')||{}).innerText||''}}"""
WSB_JS = """tid=>{const w=document.getElementById(tid).closest('.tscr');const p=getComputedStyle(w,'::-webkit-scrollbar');return p.display+'|'+p.width}"""


def more_rows(P, tid, want):
    """[더 보기]를 눌러 줄을 want 건까지(또는 끝까지) 늘린다 — 12-26 부터 처음은 10건이라 상자 안 움직임은 늘린 뒤에 본다"""
    for _ in range(12):
        r = P.evaluate("t=>{const b=document.querySelector('.mobmore[data-t=\"'+t+'\"]');return [document.querySelectorAll('#'+t+' tbody tr:not(.mh):not(.none):not(.fx)').length,!!b&&!b.hidden]}", tid)
        if r[0] >= want or not r[1]:
            return r[0]
        P.evaluate("t=>document.querySelector('.mobmore[data-t=\"'+t+'\"]').click()", tid)
        P.wait_for_timeout(300)


def shot_tabs(P, w, tag):
    for tid in ['d-fills', 'd-hist', 's-dec', 's-after', 'f-fills', 'f-hist', 'fd-log', 'fd-siglog']:
        goto_table(P, tid)
        P.evaluate("t=>{const e=document.getElementById(t);(e.closest('.tscr')||e).scrollIntoView({block:'start'});scrollBy(0,-60)}", tid)
        P.wait_for_timeout(150)
        P.screenshot(path='%s/%s_%d_%s.png' % (SHOTS, tag, w, tid))


SHOT = os.environ.get('LUX46_SHOT')
with sync_playwright() as pw:
    b = pw.chromium.launch()
    if SHOT:
        for w, h in ((1920, 1080), (1280, 800), (400, 800)):
            cx, P = ctx(b, w, h, phone=(w == 400))
            pick_bot(P, G['gid'])
            shot_tabs(P, w, SHOT)
            cx.close()
        b.close()
        print('사진: %s/%s_*' % (SHOTS, SHOT))
        sys.exit(0)

    for w, h in ((1920, 1080), (1280, 800), (400, 800)):
        ph = w == 400
        p = '[%d] ' % w
        cx, P = ctx(b, w, h, phone=ph)
        pick_bot(P, G['gid'])
        # 1. 여덟 표 모두: 15줄 높이 상자 · 스크롤바 안 보임 · [더 보기]는 상자 안 끝 · 키보드로 초점
        for tid in TABLES:
            goto_table(P, tid)
            m0 = P.evaluate(BOX_JS, tid)
            ck(m0 and m0['rows'] <= 10 and (m0['rows'] == 10 or not m0['btnV']) and m0['th'] == 0, p + tid + ' 처음은 10건까지 · 제목 줄 없음 (%s건)' % (m0 and m0['rows']))
            more_rows(P, tid, 20)
            P.evaluate("t=>{document.getElementById(t).closest('.tscr').scrollTop=0}", tid)
            m = P.evaluate(BOX_JS, tid)
            ck(m and m['tscr'], p + tid + ' 목록이 상자(.tscr) 안에 있다')
            if not (m and m['tscr']):
                continue
            ck(m['sbw'] == 0 and m['sbh'] == 0 and m['sw'] == 'none', p + tid + ' 스크롤바가 안 보이고 자리도 안 차지한다: 폭 %s 높이 %s (%s)' % (m['sbw'], m['sbh'], m['sw']))
            ck(P.evaluate(WSB_JS, tid).startswith('none'), p + tid + ' Chrome·Edge 스크롤바 숨김(::-webkit-scrollbar)')
            ck(m['ti'] == 0, p + tid + ' 상자에 초점이 간다(키보드 위아래)')
            cap = max(200, m['ih'] - 120)
            if m['rows'] >= 16:
                ck(m['ov'] in ('auto', 'scroll') and m['sh'] > m['ch'] + 20, p + tid + ' 16건 이상: 상자 안에서 움직인다 (%d건)' % m['rows'])
                if m['h'] < cap - 2:
                    ck(m['full'] == 15, p + tid + ' 처음 보이는 줄이 15줄: 통째로 %d줄 (높이 %dpx)' % (m['full'], m['h']))
                else:
                    ck(m['full'] <= 15 and m['h'] <= cap + 2, p + tid + ' 화면이 작아 15줄이 안 들어가면 화면에 맞춰 낮춘다: %d줄 %dpx (한도 %dpx)' % (m['full'], m['h'], cap))
            if m['btnV']:
                ck(m['btnIn'] and not m['btnOut'], p + tid + ' [더 보기]가 목록 상자 안 끝에 있다')
        # 2. 0건 · 1건 · 15건 · 16건 (판단 기록 줄 수를 바꿔 다시 연다)
        for k in (0, 1, 15, 16, 120):
            P.evaluate("([k,rows])=>localStorage.setItem('lux_fsig',JSON.stringify({v:1,rows:rows.slice(0,k)}))", [k, G['FL']])
            P.reload()
            P.wait_for_function("()=>typeof cur!=='undefined'&&!!cur&&document.getElementById('fillbox')", timeout=20000)
            pick_bot(P, G['gid'])
            goto_table(P, 'fd-log')
            if k > 10:
                m = P.evaluate(BOX_JS, 'fd-log')
                ck(m['rows'] == 10 and m['btnV'], p + '%d건: 처음 10건 + [더 보기]' % k)
                more_rows(P, 'fd-log', 20)
                P.evaluate("()=>{document.getElementById('fd-log').closest('.tscr').scrollTop=0}")
            m = P.evaluate(BOX_JS, 'fd-log')
            if k == 0:
                ck(m['none'] and len(m['noneTx']) > 3 and m['h'] > 0, p + '0건: 상자 안에 빈 목록 문구: %r' % m['noneTx'][:40])
            elif k in (1, 15, 16) and m['h'] >= max(200, m['ih'] - 120) - 2:
                ck(m['rows'] == k and m['full'] <= 15 and not m['btnV'], p + '%d건: 화면이 낮아 상자를 화면에 맞춤 (%d줄 보임 · 높이 %dpx) · [더 보기] 없음' % (k, m['full'], m['h']))
            elif k <= 15:
                ck(m['rows'] == k and m['full'] == k and m['sh'] <= m['ch'] + 2 and not m['btnV'], p + '%d건: 다 보이고 움직일 것 없음 · [더 보기] 없음 (%d줄 보임)' % (k, m['full']))
            elif k == 16:
                ck(m['rows'] == 16 and m['full'] == 15 and m['sh'] > m['ch'], p + '16건: 15줄 보이고 1줄은 상자 안에서 움직여 본다 (%d줄 보임)' % m['full'])
            t1 = P.inner_text('#fp-flog h2')
            ck(('%d건' % k) in t1, p + '%d건: 제목에 건수: %s' % (k, t1))
        ck(P.errs == [], p + '건수 바꿔 열기: 화면 오류 없음 %s' % P.errs)
        # 3. 100건 이상(현물 체결 400건): 끝까지 내리면 상자 안에서 다음 줄을 붙인다
        goto_table(P, 'd-fills')
        more_rows(P, 'd-fills', 20)
        n0 = P.evaluate("()=>document.querySelectorAll('#d-fills tbody tr:not(.mh)').length")
        P.evaluate("()=>{const w=document.getElementById('d-fills').closest('.tscr');w.scrollTop=w.scrollHeight}")
        P.wait_for_timeout(400)
        n1 = P.evaluate("()=>document.querySelectorAll('#d-fills tbody tr:not(.mh)').length")
        ck(n1 > n0, p + '100건 이상: 상자 끝까지 내리면 줄이 더 붙는다 %d→%d' % (n0, n1))
        m = P.evaluate(BOX_JS, 'd-fills')
        ck(m['btnIn'], p + '100건 이상: [더 보기]가 상자 안 끝에 있다 (상자 밖 %s)' % m['btnOut'])
        # 4. 줄을 펼쳐도 상자 높이 그대로
        P.evaluate("()=>{const w=document.getElementById('d-fills').closest('.tscr');w.scrollTop=0}")
        h0 = P.evaluate(BOX_JS, 'd-fills')['h']
        P.click('#d-fills tbody tr:nth-child(2) td:first-child')
        P.wait_for_timeout(150)
        xo = P.evaluate("()=>document.querySelector('#d-fills tbody tr:nth-child(2)').classList.contains('xo')")
        h1 = P.evaluate(BOX_JS, 'd-fills')['h']
        ck(xo and abs(h1 - h0) <= 1, p + '줄을 누르면 펼쳐지고 상자 높이는 그대로: %d→%d' % (h0, h1))
        P.click('#d-fills tbody tr:nth-child(2) td:first-child')
        # 5. 새 기록이 들어와도 보던 자리가 튀지 않는다(맨 위에 새 줄 하나가 끼고 다시 그림)
        goto_table(P, 'fd-log')
        more_rows(P, 'fd-log', 25)   # 처음 10건만 그리므로 [더 보기]로 25건을 다 편 뒤(짧은 목록은 끝에서 스크롤이 잘려 자리 복원이 안 됨)
        P.evaluate("()=>{const w=document.getElementById('fd-log').closest('.tscr');w.scrollTop=300}")
        P.wait_for_timeout(600)
        FIRST = """()=>{const w=document.getElementById('fd-log').closest('.tscr'),wt=w.getBoundingClientRect().top;for(const r of w.querySelectorAll('tbody tr')){const b=r.getBoundingClientRect();if(b.height>0&&b.bottom>wt+1)return[r.dataset.k,Math.round(b.top-wt)]}return null}"""
        a = P.evaluate(FIRST)
        P.evaluate("""()=>{const el=document.getElementById('fp-flog'),h=el.dataset.h,i=h.indexOf('<tbody>')+7;
          setHtml(el,h.slice(0,i)+'<tr data-k="new|x"><td data-l="시각" data-m="1">새 줄</td><td>x</td><td>x</td><td data-m="r">x</td><td>x</td><td>x</td></tr>'+h.slice(i));mobApply()}""")
        P.wait_for_timeout(600)
        a2 = P.evaluate(FIRST)
        ck(a and a2 and a[0] == a2[0] and abs(a[1] - a2[1]) <= 2, p + '새 줄이 위에 들어와도 보던 줄 그대로: %s → %s' % (a, a2))
        P.evaluate("()=>{renderFlogTabs();mobApply()}")
        # 6. 키보드: 상자에 초점 두고 아래 키
        P.evaluate("()=>{const w=document.getElementById('fd-log').closest('.tscr');w.scrollTop=0;w.focus()}")
        P.keyboard.press('ArrowDown')
        P.keyboard.press('PageDown')
        P.wait_for_timeout(400)
        ck(P.evaluate("()=>document.getElementById('fd-log').closest('.tscr').scrollTop") > 20, p + '키보드 아래 키로 상자가 움직인다')
        goto_table(P, 'd-hist')
        more_rows(P, 'd-hist', 30)
        P.evaluate("()=>{const w=document.getElementById('d-hist').closest('.tscr');w.scrollIntoView({block:'center'})}")
        P.wait_for_timeout(200)
        box = P.evaluate("()=>{const r=document.getElementById('d-hist').closest('.tscr').getBoundingClientRect();return[r.left,r.top,r.width,r.height]}")
        cx_, cy_ = box[0] + box[2] / 2, box[1] + min(box[3] - 20, 260)
        if not ph:
            # 7. PC: 휠
            P.mouse.move(cx_, cy_)
            P.mouse.wheel(0, 300)
            P.wait_for_timeout(400)
            st = P.evaluate("()=>document.getElementById('d-hist').closest('.tscr').scrollTop")
            ck(st > 50, p + '휠로 상자가 움직인다: %d' % st)
            # 8. PC: 마우스로 잡고 끌기 — 끈 뒤 놓아도 줄이 펼쳐지지 않는다
            P.evaluate("()=>{const w=document.getElementById('d-hist').closest('.tscr');w.scrollTop=0}")
            P.mouse.move(cx_, cy_)
            P.mouse.down()
            for k in range(1, 11):
                P.mouse.move(cx_, cy_ - k * 22)
            P.mouse.up()
            P.wait_for_timeout(150)
            st = P.evaluate("()=>document.getElementById('d-hist').closest('.tscr').scrollTop")
            nx = P.evaluate("()=>document.querySelectorAll('#d-hist tr.xo').length")
            ck(st >= 150, p + '마우스로 끌어 올리면 상자가 아래로 움직인다: %d' % st)
            ck(nx == 0, p + '끈 뒤 놓아도 줄이 펼쳐지지 않는다 (펼친 줄 %d)' % nx)
            sel = P.evaluate("()=>String(getSelection())")
            ck(sel == '', p + '끄는 동안 글자가 선택되지 않는다: %r' % sel[:30])
            # 그냥 누르면 펼쳐진다
            P.mouse.click(cx_, cy_)
            P.wait_for_timeout(150)
            ck(P.evaluate("()=>document.querySelectorAll('#d-hist tr.xo').length") == 1, p + '그냥 누르면 지금처럼 펼쳐진다')
            P.mouse.click(cx_, cy_)
            # 선물 거래 이력: 끌고 놓으면 판단 기록이 안 펼쳐지고, 누르면 펼쳐진다
            goto_table(P, 'f-hist')
            more_rows(P, 'f-hist', 30)
            P.evaluate("()=>{const w=document.getElementById('f-hist').closest('.tscr');w.scrollIntoView({block:'center'})}")
            P.wait_for_timeout(200)
            fb = P.evaluate("()=>{const r=document.getElementById('f-hist').closest('.tscr').getBoundingClientRect();return[r.left,r.top,r.width,r.height]}")
            fx, fy = fb[0] + 60, fb[1] + min(fb[3] - 20, 260)
            P.mouse.move(fx, fy)
            P.mouse.down()
            for k in range(1, 11):
                P.mouse.move(fx, fy - k * 20)
            P.mouse.up()
            P.wait_for_timeout(150)
            ck(P.evaluate("()=>document.querySelectorAll('#f-hist tr.fx').length") == 0, p + '선물 거래 이력: 끈 뒤 놓아도 판단 기록이 펼쳐지지 않는다')
            P.mouse.click(fx, fy)
            P.wait_for_timeout(200)
            ck(P.evaluate("()=>document.querySelectorAll('#f-hist tr.fx').length") == 1, p + '선물 거래 이력: 그냥 누르면 판단 기록이 펼쳐진다')
            m = P.evaluate(BOX_JS, 'f-hist')
            P.mouse.click(fx, fy)
            ck(P.evaluate("()=>getComputedStyle(document.getElementById('f-hist').tHead).display") == 'none', p + '한 줄 모양이라 제목 줄은 없다(12-26)')
        else:
            # 9. 휴대폰: 손가락으로 밀기 → 상자 안이 움직인다
            cdp = cx.new_cdp_session(P)

            def swipe(x, y, d):
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
                for k in range(1, 16):
                    cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y - d * k / 15}]})
                    P.wait_for_timeout(16)
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                P.wait_for_timeout(500)
            BX = "()=>{const r=document.getElementById('d-hist').closest('.tscr').getBoundingClientRect();return[r.left,r.top,r.width,r.height]}"
            ST = "()=>document.getElementById('d-hist').closest('.tscr').scrollTop"
            P.evaluate("()=>{const w=document.getElementById('d-hist').closest('.tscr');w.scrollIntoView({block:'center'});w.scrollTop=0}")
            P.wait_for_timeout(200)
            box = P.evaluate(BX)
            swipe(box[0] + box[2] / 2, box[1] + box[3] / 2, 250)
            st = P.evaluate(ST)
            ck(st > 30, p + '손가락으로 밀면 상자 안이 움직인다: %d' % st)
            nx = P.evaluate("()=>document.querySelectorAll('#d-hist tr.xo').length")
            ck(nx == 0, p + '밀고 뗀 뒤 줄이 펼쳐지지 않는다 (펼친 줄 %d)' % nx)
            # 상자 끝에 닿은 뒤 더 밀면 페이지가 이어서 움직인다
            for _ in range(20):   # 끝까지 내려 남은 줄을 모두 붙인다(끝에 닿으면 다음 줄이 붙어 다시 끝이 아니게 된다)
                P.evaluate("()=>{const w=document.getElementById('d-hist').closest('.tscr');w.scrollTop=w.scrollHeight}")
                P.wait_for_timeout(500)
                if P.evaluate("()=>{const b=document.querySelector('.mobmore[data-t=d-hist]');return !b||b.hidden}"):
                    break
            P.evaluate("()=>{const w=document.getElementById('d-hist').closest('.tscr');w.scrollTop=w.scrollHeight}")
            P.wait_for_timeout(500)
            y1 = P.evaluate("scrollY")
            box = P.evaluate(BX)
            swipe(box[0] + box[2] / 2, box[1] + box[3] / 2, 250)
            swipe(box[0] + box[2] / 2, box[1] + box[3] / 2, 250)
            y2 = P.evaluate("scrollY")
            ck(y2 > y1 + 20, p + '상자 끝에 닿은 뒤 밀면 페이지가 이어서 움직인다: %d→%d' % (y1, y2))
            # 누르기(탭)는 펼친다
            P.evaluate("()=>{const w=document.getElementById('d-hist').closest('.tscr');w.scrollTop=0;w.scrollIntoView({block:'center'})}")
            P.wait_for_timeout(800)
            x0 = P.evaluate("()=>document.querySelectorAll('#d-hist tr.xo').length")
            r = P.evaluate("()=>{const b=document.querySelector('#d-hist tbody tr td').getBoundingClientRect();return[b.left+8,b.top+b.height/2]}")
            # 세게 민 바로 뒤의 첫 톡은 브라우저가 "멈추기"로 쓰고 click 을 안 보낼 때가 있다(12-26, 고치기 전 판도 같음) → click 이 온 톡만 센다
            P.evaluate("()=>{window.__CK=0;addEventListener('click',()=>{__CK++},true)}")
            for _ in range(5):
                P.touchscreen.tap(r[0], r[1])
                P.wait_for_timeout(1000)
                if P.evaluate("__CK"):
                    break
            ck(P.evaluate("__CK") == 1, p + '톡이 누름(click) 한 번으로 들어온다')
            x1 = P.evaluate("()=>document.querySelectorAll('#d-hist tr.xo').length")
            ck(x0 == 0 and x1 == 1, p + '손가락으로 톡 누르면 펼쳐진다 (펼친 줄 %d→%d)' % (x0, x1))
        ck(P.errs == [], p + '화면 오류 없음 %s' % P.errs)
        cx.close()
    b.close()
if srv:
    srv.terminate()
print('\n%d건 중 실패 %d' % (n, bad))
for f in FAILS:
    print(' - ' + f)
sys.exit(1 if bad else 0)
