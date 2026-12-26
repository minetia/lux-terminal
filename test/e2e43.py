# test/e2e43.py — 서버에서 나눠 받기 2단계(게시판 2389, lux_32): bot.html·lux_chart.js 가 나눠 받은 줄로 그리는지.
# supabase 는 route 가짜(lux_s_head·lux_s_rows 를 장부 전체에서 SQL 과 같은 규칙으로 만든다), 시세 모의, 구글 로그인 가짜.
#   F : 지금 길(?srvfull=1 → lux_s_get; 12-25부터 스위치 기본 켬)                       — 기준
#   SL: 새 길(?srvslim=1 → lux_s_head + lux_s_rows)              — 건수·합계·카드 글이 F 와 같고, 목록은 10 → 20 → 새 줄만
#   N4: ?srvslim=1 인데 서버에 lux_s_head 없음(404)              — F 와 글자까지 같음
# 실행: python test/e2e43.py  (시험 서버 8841 을 스스로 띄우고 끝에 그것만 끈다. 5005·8005·9005 금지)
import sys, os, json, re, time, subprocess, socket, hashlib
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass

PORT = int(os.environ.get('LUX_PORT', '8841'))
U = 'http://localhost:%d/' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('LUX_SHOTS', 'E:/md/lux/shots_20261224')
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

# ---- 자료: 엔진으로 장부(S1), 체결 몇 건 더한 장부(S2). 회원 2 몫만 ----
GEN = r"""
const R = %(root)s;
const L = require(R + '/lux_engine.js'), H = require(R + '/lux_hist.js');
const S = L.seed(); const NOW = Date.now(), T0 = NOW - 6 * 3600e3;
S.ex.cfg.futOn = true; L.botSwitch(S, true);
const q = L.quote(S, 2, 'LUX', 'tUSDT', 9000, { btc: 90000000000, now: T0 }); L.convert(S, 2, q, T0);
const gid = L.botCreate(S, 2, { type: 'grid', name: '시험 그리드', budget: 130000000, low: 80000000000, high: 100000000000, cells: 40, perCell: 3000000 }, T0);
L.botOn(S, 2, gid, T0 + 1000);
let t = T0 + 10000; const tick = px => { L.botTick(S, { now: t, at: t, px }); t += 5000 };
for (let c = 0; c < 2; c++) { tick(100500000000); tick(80010000000) }
tick(100500000000);
L.botOff(S, 2, gid, t + 1000);
// 오래된 진행 중 칸: 내려가 산 아래 칸은 남고 위 칸만 여러 번 오르내림 → 열린 거래 5줄이 첫 10건 밖(가장 오래된 쪽)에 있음
const oid = L.botCreate(S, 2, { type: 'grid', name: '오래된 칸', budget: 20000000, low: 80000000000, high: 100000000000, cells: 20, perCell: 1000000 }, T0);
L.botOn(S, 2, oid, T0 + 1000);
for (const p of [100500, 96500, 80500, 95200, 80500, 95200, 80500, 95200, 80500, 95200, 80500, 95200, 80500, 95200, 80500, 95200, 80500, 95200, 95200]) tick(p * 1e6);
L.botOff(S, 2, oid, t + 1000);
const eid = L.botCreate(S, 2, { type: 'dca', name: '빈 봇', budget: 10000000, intervalMin: 30, perUsdt: 2000000, tpBp: 300 }, T0);
L.xfer(S, 2, 's2f', 30000000);
for (let i = 0; i < 38; i++) {
  const tt = NOW - 5 * 3600e3 + i * 400000, px = 90000000000 + (i %% 7) * 50000000;
  L.futOpen(S, 2, i %% 2 ? 1 : -1, { margin: 500000, lev: 5, auto: i %% 3 == 0 ? 1 : 0, tf: i %% 3 == 0 ? '15m' : null }, { px, now: tt, at: tt });
  const cp = Math.round(px * (1 + ((i %% 5) - 2) * 0.003));
  L.futClose(S, 2, ['신호 반전', '수동 청산', 'TP', 'SL', '추적청산'][i %% 5], cp, { px: cp, now: tt + 200000, at: tt + 200000 });
}
if (!L.check(S)) throw new Error('시험 장부 check 실패');
const cp = x => JSON.parse(JSON.stringify(x));
const filt = (S0, mid) => { const o = cp(S0), bots = (S0.ex.bots || []).filter(b => b.who === mid), bid = bots.map(b => b.id);
  o.pin = { [mid]: true }; o.members = S0.members.filter(m => m.id === mid); o.audit = []; o.lux.tx = S0.lux.tx.filter(x => x.from === mid || x.to === mid);
  o.ex.bots = bots; o.ex.bt = (S0.ex.bt || []).filter(x => bid.includes(x.bot)); o.ex.led = S0.ex.led.filter(e => e.who === mid);
  o.ex.pos = (S0.ex.pos || []).filter(p => p.who === mid); o.ex.conv = (S0.ex.conv || []).filter(x => x.who === mid); return o };
const trades = S0 => { const o = {}; for (const b of S0.ex.bots) { const h = H.build(S0, b, null);
  o[b.id] = h.rows.map(r => { const x = Object.assign({}, r, { pk: b.type === 'grid' ? String(r.cell) : '' }); delete x.unreal; return x }) } return o };
const S1 = filt(S, 2), T1 = trades(S1);
// S2: 그리드를 켜고 한 번 내려가 체결 몇 건 → 끔
L.botOn(S, 2, gid, t + 2000); t += 5000; tick(100400000000); tick(90010000000); L.botOff(S, 2, gid, t + 1000);
if (!L.check(S)) throw new Error('S2 check 실패');
const S2 = filt(S, 2), T2 = trades(S2);
console.log(JSON.stringify({ S1, T1, S2, T2, gid, oid, eid, nf1: S1.ex.bt.filter(f => f.bot === gid).length, nf2: S2.ex.bt.filter(f => f.bot === gid).length }));
""" % {'root': json.dumps(ROOT.replace('\\', '/'))}
G = json.loads(subprocess.run(['node', '-'], input=GEN, capture_output=True, text=True, encoding='utf-8', check=True).stdout)
GID, EID, OID = G['gid'], G['eid'], G['oid']
ck(G['nf1'] > 60 and G['nf2'] > G['nf1'], '(자료) 그리드 체결 %d건 → 새 체결 뒤 %d건 · 선물 닫힌 포지션 %d' % (G['nf1'], G['nf2'], len(G['S1']['ex']['pos'])))

# ---- 가짜 lux_s_head · lux_s_rows (server/migrations/20261224_lux_32_slim.sql 과 같은 규칙, 회원 2) ----
MID = 2
ST = {'state': 1, 'head': True, 'rows_fail': 0, 'tweak': 0}
CALLS = []


def cur_S():
    return G['S1'] if ST['state'] == 1 else G['S2']


def cur_T():
    return G['T1'] if ST['state'] == 1 else G['T2']


def head_s(S):
    m = str(MID)
    ex = S['ex']
    grp = {}
    for e in ex['led']:
        if e.get('who') != MID:
            continue
        k = 'botx' if e.get('kind') == 'botx' and e['amt'] < 0 else 'srv'
        key = (e.get('acct'), e.get('asset'), e.get('bot'), k)
        grp[key] = grp.get(key, 0) + e['amt']
    keys = sorted([k for k in grp if grp[k] != 0], key=lambda k: (k[0] or '', k[1] or '', -1 if k[2] is None else k[2], k[3]))
    led = []
    for i, k in enumerate(keys):
        o = {'id': -(i + 1), 'who': MID, 'acct': k[0], 'asset': k[1], 'amt': grp[k], 'kind': k[3], 'at': '', 'day': ''}
        if k[2] is not None:
            o['bot'] = k[2]
        led.append(o)
    pos = [p for p in ex['pos'] if p['who'] == MID]
    op = [p for p in pos if p['st'] == 'open']
    cl = sorted([p for p in pos if p['st'] != 'open'], key=lambda p: -p['id'])[:10]
    cl = [{k: v for k, v in p.items() if k not in ('tickAt', 'ext')} for p in cl]
    day = (datetime.now(timezone.utc) - timedelta(days=2)).strftime('%Y-%m-%d')
    bt = []
    for b in ex['bots']:
        bt += sorted([f for f in ex['bt'] if f['bot'] == b['id']], key=lambda f: -f['id'])[:10]
    return {'v': S['v'], 'members': [x for x in S['members'] if x['id'] == MID], 'pin': {m: True}, 'audit': [],
            'lux': dict(S['lux'], tx=[t for t in S['lux']['tx'] if t.get('from') == MID or t.get('to') == MID]),
            'ex': {'cfg': ex['cfg'], 'bots': [{k: v for k, v in b.items() if k != 'lastTick'} for b in ex['bots'] if b['who'] == MID],
                   'led': led, 'pos': sorted(op + cl, key=lambda p: p['id']),
                   'conv': [c for c in ex['conv'] if c['who'] == MID and c.get('day', '') >= day],
                   'bt': sorted(bt, key=lambda f: f['id'])}}


def head_sum(S):
    ex = S['ex']
    bots = {}
    for b in ex['bots']:
        if b['who'] != MID:
            continue
        F = [f for f in ex['bt'] if f['bot'] == b['id']]
        sells = [f for f in F if f['side'] == 'sell']
        st = {'fills': len(F), 'sells': len(sells), 'wins': len([f for f in sells if f['usdt'] > f['cost']]),
              'realized': sum(f['usdt'] - f['cost'] for f in sells) + ST['tweak'],
              'feeU': sum(f['fee'] for f in sells if f.get('feeAsset') == 'tUSDT'),
              'feeSat': sum(f['fee'] for f in F if f['side'] != 'sell')}
        lx = max(F, key=lambda f: f['id']) if F else None
        if lx:
            st.update(lastPx=lx['px'], lastAt=lx['at'], lastTickAt=lx.get('tickAt'))
        st['ret'] = -sum(e['amt'] for e in ex['led'] if e.get('acct') == 'bot' and e.get('bot') == b['id'] and e.get('kind') == 'botx' and e.get('asset') == 'tUSDT' and e['amt'] < 0 and 'arc' not in e)
        bots[str(b['id'])] = st
    pos = [p for p in ex['pos'] if p['who'] == MID]
    cl = [p for p in pos if p['st'] != 'open']
    return {'bots': bots, 'fut': {'closed': len(cl), 'open': len(pos) - len(cl), 'total': sum(p['pnl'] - (p.get('feeIn') or 0) - (p.get('feeOut') or 0) for p in cl)},
            'xfer': len([e for e in ex['led'] if e.get('who') == MID and e.get('kind') == 'xfer' and e['amt'] < 0]),
            'conv': len([c for c in ex['conv'] if c['who'] == MID]), 'tx': len(S['lux']['tx']), 'exact': False}


def head(body):
    S = cur_S()
    s = head_s(S)
    sig = hashlib.md5((json.dumps(s, sort_keys=True, ensure_ascii=False) + '|1|%d' % ST['tweak']).encode()).hexdigest()
    if body.get('p_sig') == sig:
        return {'ok': True, 'same': True, 'sig': sig, 'ver': 3, 'at': now_iso()}
    return {'ok': True, 'same': False, 'slim': True, 'seq': 1, 'sig': sig, 'ver': 3, 'at': now_iso(), 'member': MID, 'adm': False, 's': s, 'sum': head_sum(S)}


def rows(body):
    S = cur_S()
    kind, bot, bf, af, lim, since = body.get('p_kind'), body.get('p_bot'), body.get('p_before'), body.get('p_after'), body.get('p_limit'), body.get('p_since')
    if kind in ('fill', 'trade') and not any(b['id'] == bot and b['who'] == MID for b in S['ex']['bots']):
        return {'ok': False, 'err': 'bad', 'field': 'bot'}
    if since is not None and kind in ('fill', 'fpos'):
        lim = min(max(lim or 1000, 1), 1000)
    else:
        lim = min(max(lim or 10, 1), 50)
    if kind == 'fill':
        src = [(f['id'], f) for f in S['ex']['bt'] if f['bot'] == bot and (since is None or (f.get('tickAt') or 0) >= since)]
    elif kind == 'trade':
        src = [(r['lastId'], r) for r in cur_T()[str(bot)]]
    elif kind == 'fpos':
        src = [(p['id'], p) for p in S['ex']['pos'] if p['who'] == MID and (since is None or p['st'] == 'open' or max(p.get('atMs') or 0, p.get('closedAt') or 0) >= since)]
    else:
        src = []
    src.sort(key=lambda x: -x[0])
    pg = [x for x in src if (bf is None or x[0] < bf) and (af is None or x[0] > af)][:lim]
    o = {'ok': True, 'seq': 1, 'kind': kind, 'rows': [x[1] for x in pg]}
    if src:
        o['top'] = src[0][0]
    if pg:
        o['next'] = pg[-1][0]
    o['more'] = af is None and bool(pg) and any(x[0] < pg[-1][0] for x in src)
    if kind == 'trade' and bf is None and af is None:
        rs = [x[1] for x in src]
        o['sum'] = {'n': len(rs), 'closed': len([r for r in rs if r['closed']]), 'open': len([r for r in rs if not r['closed']]), 'total': sum(r['net'] for r in rs if r['closed'])}
    return o


CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
AUTH_JS = """const LuxAuth=(()=>({session:()=>({uid:'u1',exp:Date.now()+3600e3,aal:'aal1'}),headers:async()=>({apikey:'k',authorization:'Bearer FAKE'}),
me:async()=>({ok:true,member:{id:2,code:'L002',name:'시험 회원 2'},adm:false,aal:'aal1',needAal2:false}),safeNext:x=>x||'main.html',start:async()=>{},finish:async()=>({ok:false,code:'no_code'}),signOut:async()=>{}}))();"""


def now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def mkbars(iv, end_ms, limit):
    import math
    st = {'1': 60, '5': 300, '15': 900, '30': 1800, '60': 3600, '240': 14400, 'D': 86400}.get(iv, 900)
    end = end_ms // 1000
    t = end - end % st
    out = []
    for k in range(limit):
        tt = t - k * st
        i = tt // st
        c = 90000 + 800 * math.sin(i / 9) + (i % 50) * 3
        o = c - 30 * math.cos(i)
        out.append([str(tt * 1000), '%.2f' % o, '%.2f' % (max(o, c) + 40), '%.2f' % (min(o, c) - 40), '%.2f' % c, '%.2f' % (10 + i % 7), '1'])
    return out


def handler(route):
    rq = route.request
    u = rq.url
    m = re.match(r'https?://([^/]+)', u)
    host = m.group(1) if m else ''
    if host.startswith('localhost:'):
        if u.split('?')[0].endswith('/lux_auth.js'):
            return route.fulfill(status=200, content_type='application/javascript', body=AUTH_JS)
        return route.continue_()
    if rq.method == 'OPTIONS':
        return route.fulfill(status=200, headers=CORS, body='')
    J = lambda o, s=200: route.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o, ensure_ascii=False))
    if host == 'api.bybit.com':
        if 'kline' in u:
            iv = re.search(r'interval=(\w+)', u)
            em = re.search(r'end=(\d+)', u)
            return J({'retCode': 0, 'result': {'list': mkbars(iv.group(1) if iv else '15', int(em.group(1)) if em else int(time.time() * 1000), 400)}})
        if 'tickers' in u:
            return J({'retCode': 0, 'result': {'list': [{'symbol': 'BTCUSDT', 'lastPrice': '90000', 'price24hPcnt': '0.01', 'highPrice24h': '91000', 'lowPrice24h': '89000'}]}})
        return J({'retCode': 0, 'result': {'list': []}})
    if not host.endswith('.supabase.co'):
        return route.abort()
    fn = u.split('?')[0].rsplit('/', 1)[-1]
    try:
        body = json.loads(rq.post_data or '{}')
    except ValueError:
        body = {}
    CALLS.append((fn, body))
    if fn == 'lux_pulse':
        return J({'ok': True, 'c': 1, 's': 1, 'on': True, 'sp': True, 'at': now_iso(), 'q': 1, 'mq': 0, 'now': now_iso()})
    if fn == 'lux_s_get':
        S = cur_S()
        sig = 'g%d' % ST['state']
        if body.get('p_sig') == sig:
            return J({'ok': True, 'same': True, 'sig': sig, 'ver': 3, 'at': now_iso()})
        return J({'ok': True, 'same': False, 'sig': sig, 'ver': 3, 'at': now_iso(), 'member': MID, 'adm': False, 's': S})
    if fn == 'lux_s_head' and ST['head']:
        return J(head(body))
    if fn == 'lux_s_rows' and ST['head']:
        if ST['rows_fail'] > 0 and body.get('p_since') is None:   # 차트 ▲▼용 since 요청이 실패를 먹지 않게(목록 요청만 실패)
            ST['rows_fail'] -= 1
            return J({'message': 'fake fail'}, 500)
        return J(rows(body))
    if fn == 'lux_me':
        return J({'ok': True, 'member': {'id': MID, 'code': 'L002', 'name': '시험 회원 2'}, 'adm': False, 'aal': 'aal1'})
    return J({'message': 'fake'}, 404)


MODE = json.dumps(json.dumps({'v': 3, 'on': True, 'sp': True, 'at': None, 'q': 1, 'mq': 0, 'c': 1, 's': 1, 'okAt': 0, 'chk': int(time.time() * 1000)}))


def page(b, w, h, seg='spot', ft='fills'):
    cx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, locale='ko-KR')
    cx.add_init_script("localStorage.setItem('lux_srv_mode',%s);if(!sessionStorage.getItem('t43')){sessionStorage.setItem('t43','1');localStorage.setItem('lux_fills_tab','%s')}localStorage.setItem('lux_right_seg',/tseg=fut/.test(location.search)?'fut':'%s')" % (MODE, ft, seg))
    cx.route('**/*', handler)
    P = cx.new_page()
    P.set_default_timeout(8000)
    P.errs = []
    P.on('pageerror', lambda e: P.errs.append(str(e)[:200]))
    return cx, P


def fn_calls(name):
    return [b for f, b in CALLS if f == name]


def open_bot(P, q, bot=None, sel='#d-fills'):
    P.goto(U + 'bot.html' + q + ('#b%d' % bot if bot else ''))
    P.wait_for_function("()=>typeof cur!=='undefined'&&!!cur", timeout=15000)
    P.wait_for_selector(sel, timeout=15000)
    P.wait_for_timeout(700)


ROWN = "id=>document.querySelectorAll('#'+id+' tbody tr:not(.none):not(.fx)').length"
VIS = "id=>[...document.querySelectorAll('#'+id+' tbody tr:not(.none):not(.fx)')].filter(r=>r.offsetParent!==null).length"
IDS = "()=>[...document.querySelectorAll('#d-fills tbody tr[data-k]')].map(r=>+r.dataset.k)"
# [더 보기]는 목록 상자 안 끝에 있다(12-24 목록 15줄 · 10750db). 없으면 옛 자리(상자 다음)
MORE = "id=>{const t=document.getElementById(id);const h=t.closest('.tscr')||t;const b=h.querySelector(':scope>.mobmore')||h.nextElementSibling;return b&&b.classList.contains('mobmore')?{hid:b.hidden,tx:b.textContent,dis:b.disabled}:null}"
END = "id=>{const t=document.getElementById(id);const h=t.closest('.tscr')||t;const e=h.parentNode.querySelector('.slimend[data-t=\"'+id+'\"]');return e&&!e.hidden?e.textContent:''}"


def texts(P):
    # 메뉴별 불러오기(12-25): 거래 이력은 탭을 눌러야 받으므로 잠깐 눌렀다가 돌아온다
    P.click('#ftabs [data-ft=hist]'); P.wait_for_timeout(1500); P.click('#ftabs [data-ft=fills]'); P.wait_for_timeout(400)
    return {'card': P.inner_text('#bot-%d' % GID) if P.query_selector('#bot-%d' % GID) else '',
            'closed': P.evaluate("()=>document.getElementById('closed-list').textContent"),
            'detail': P.inner_text('#detail'), 'ftitle': P.inner_text('#fp-fills h2'), 'htitle': P.evaluate("()=>document.getElementById('hist-title').textContent"),
            'hdesc': P.evaluate("()=>document.querySelector('#fp-hist .mobexd').textContent"), 'bar': P.inner_text('#radm'), 'fills': P.inner_text('#fp-fills')}


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    for (w, h, tag) in ((1366, 768, 'pc'), (390, 844, 'phone')):
        # ---- F: 지금 길 ----
        ST.update(state=1, head=True, rows_fail=0, tweak=0)
        del CALLS[:]
        cx, P = page(b, w, h)
        open_bot(P, '?srvfull=1', GID)   # 12-25 스위치 기본 켬 → 지금 길은 ?srvfull=1 로 강제
        TF = texts(P)
        P.evaluate("()=>{setFt('hist',false)}")
        F_hist_rows = P.evaluate(ROWN, 'd-hist')
        cF = [f for f, _ in CALLS]
        ck('lux_s_get' in cF and 'lux_s_head' not in cF and 'lux_s_rows' not in cF, '[%s] ?srvfull=1: 지금 길(lux_s_get), head·rows 안 부름' % tag)
        ck(not P.errs, '[%s] F 화면 오류 0 %s' % (tag, P.errs))
        # 선물 기준
        P.goto(U + 'bot.html?tseg=fut')
        P.wait_for_selector('#f-hist', state='attached', timeout=15000)
        P.wait_for_timeout(500)
        TFf = P.evaluate("()=>document.getElementById('fhist-title').textContent+'|'+document.querySelector('#fp-ffills h2').textContent+'|'+document.querySelector('#fp-fhist .mobexd').textContent")
        cx.close()

        # ---- SL: 새 길 ----
        del CALLS[:]
        cx, P = page(b, w, h)
        open_bot(P, '?srvslim=1', GID)
        P.wait_for_function("()=>document.querySelectorAll('#d-fills tbody tr[data-k]').length>0", timeout=10000)
        P.wait_for_timeout(500)
        cS = [f for f, _ in CALLS]
        ck(P.evaluate("()=>app.slim===true"), '[%s] ?srvslim=1: app.slim 켜짐' % tag)
        ck(cS.count('lux_s_head') >= 1 and 'lux_s_rows' in cS and 'lux_s_get' not in cS and 'lux_hist_get' not in cS,
           '[%s] slim: head + rows 만, lux_s_get·lux_hist_get 안 부름 (head %d · rows %d)' % (tag, cS.count('lux_s_head'), cS.count('lux_s_rows')))
        TS = texts(P)
        for k in ('card', 'closed', 'detail', 'bar'):
            ck(TS[k] == TF[k], '[%s] slim %s 글 = 지금 길 (%s)' % (tag, k, TS[k].replace('\n', ' ')[:90]))
        nf1 = G['nf1']
        ck(('전체 %d건' % nf1) in TS['ftitle'], '[%s] 체결 내역 제목 건수 = 서버 요약(전체 %d건): %s' % (tag, nf1, TS['ftitle']))
        ck(TS['htitle'] == TF['htitle'], '[%s] 거래 이력 제목(건수·합계) = 지금 길: %s' % (tag, TS['htitle']))
        r0 = P.evaluate(ROWN, 'd-fills')
        ck(r0 == 10, '[%s] 체결 내역 첫 쪽 10건(주군 12-26: 처음 최근 10건) (%d)' % (tag, r0))
        rq = fn_calls('lux_s_rows')
        f1 = [x for x in rq if x['p_kind'] == 'fill' and x.get('p_since') is None]
        ck(f1 and f1[0]['p_limit'] == 10 and f1[0]['p_bot'] == GID and f1[0]['p_before'] is None, '[%s] 첫 rows 요청 fill p_limit 10 · bot %d' % (tag, GID))
        mo = P.evaluate(MORE, 'd-fills')
        ck(mo and not mo['hid'] and '더 보기' in mo['tx'], '[%s] [더 보기] 보임: %s' % (tag, mo))
        # 받기 실패 → 다시 시도
        ST['rows_fail'] = 1
        P.evaluate("()=>mobMore('d-fills')")   # 단추가 부르는 함수를 바로(클릭의 스크롤이 상자 끝 자동 불러오기를 먼저 건드리지 않게, 12-25)
        P.wait_for_timeout(600)
        mo = P.evaluate(MORE, 'd-fills')
        ck(mo and not mo['hid'] and '받지 못했습니다' in mo['tx'] and P.evaluate(ROWN, 'd-fills') == 10, '[%s] 받기 실패 표시(가진 10건은 그대로): %s' % (tag, mo and mo['tx']))
        n0 = len(fn_calls('lux_s_rows'))
        P.evaluate("()=>mobMore('d-fills')")
        P.wait_for_timeout(700)
        rq = fn_calls('lux_s_rows')
        last = rq[-1]
        ck(P.evaluate(ROWN, 'd-fills') == 20 and last['p_limit'] == 10 and last['p_before'] is not None, '[%s] 다시 시도 → 10건 더(20건, before=%s limit=%s)' % (tag, last['p_before'], last['p_limit']))
        vis = P.evaluate(VIS, 'd-fills')
        ck(vis == 20, '[%s] 받은 20건이 다 보임 (%d)' % (tag, vis))
        # 끝까지
        for _ in range(30):   # 156건 ÷ 10건
            mo = P.evaluate(MORE, 'd-fills')
            if not mo or mo['hid']:
                break
            P.click('#fp-fills .mobmore')
            P.wait_for_timeout(450)
        ids = P.evaluate(IDS)
        want = sorted([f['id'] for f in G['S1']['ex']['bt'] if f['bot'] == GID], reverse=True)
        ck(ids == want, '[%s] 끝까지 받은 줄 = 장부 체결 %d건 (빠진 줄 %d · 겹친 줄 %d)' % (tag, len(want), len(set(want) - set(ids)), len(ids) - len(set(ids))))
        ck('더 없음' in P.evaluate(END, 'd-fills'), '[%s] 더 없음 표시: %s' % (tag, P.evaluate(END, 'd-fills')))
        # 새 체결 → 새 줄만
        ST['state'] = 2
        n0 = len(fn_calls('lux_s_rows'))
        P.evaluate("()=>app.refresh(true)")
        P.wait_for_timeout(1200)
        rq = fn_calls('lux_s_rows')[n0:]
        rf = [x for x in rq if x['p_kind'] == 'fill' and x.get('p_since') is None]
        ck(rf and all(x['p_after'] == want[0] and x['p_before'] is None for x in rf), '[%s] 새 체결 뒤 fill 요청은 p_after=%d 만 %s' % (tag, want[0], [(x['p_after'], x['p_before']) for x in rf]))
        ids2 = P.evaluate(IDS)
        want2 = sorted([f['id'] for f in G['S2']['ex']['bt'] if f['bot'] == GID], reverse=True)
        ck(ids2 == want2, '[%s] 새 줄이 위에 붙음: %d → %d건, 빠짐·겹침 0' % (tag, len(ids), len(ids2)))
        ck(('전체 %d건' % G['nf2']) in P.inner_text('#fp-fills h2'), '[%s] 제목 건수도 새 요약값 %d' % (tag, G['nf2']))
        # 거래 이력 탭
        P.click('#ftabs [data-ft=hist]')
        P.wait_for_timeout(1500)   # 메뉴별 불러오기: 탭을 누른 뒤에 받는다
        ck(P.evaluate(ROWN, 'd-hist') >= 10 and P.evaluate(ROWN, 'd-hist') < F_hist_rows, '[%s] 거래 이력은 받은 줄만 (%d < 전체 %d)' % (tag, P.evaluate(ROWN, 'd-hist'), F_hist_rows))
        if tag == 'pc':
            P.click('#ftabs [data-ft=fills]')
            P.wait_for_timeout(300)
        P.screenshot(path=os.path.join(SHOTS, 'slim2_bot_%s_spot.png' % tag), full_page=False)
        P.locator('#fillbox').screenshot(path=os.path.join(SHOTS, 'slim2_bot_%s_fills.png' % tag))
        # 차트 ▲▼ 는 since 로 받은 줄
        sc = [x for x in fn_calls('lux_s_rows') if x['p_kind'] == 'fill' and x.get('p_since') is not None]
        ck(len(sc) >= 1, '[%s] 차트 현물 ▲▼: rows(fill,{since}) 요청 %d번' % (tag, len(sc)))
        mk = P.evaluate("()=>LuxChart.marks.length")
        ck(mk > 20, '[%s] 차트 ▲▼ 가 받아 둔 최근 20건보다 많음 (%d)' % (tag, mk))
        ck(not P.errs, '[%s] slim 화면 오류 0 %s' % (tag, P.errs))
        # 선물
        ST['state'] = 1
        del CALLS[:]
        P.goto(U + 'bot.html?srvslim=1&tseg=fut')
        P.wait_for_selector('#f-hist', state='attached', timeout=15000)
        P.wait_for_function("()=>document.querySelectorAll('#f-hist tbody tr[data-pid]').length>0", timeout=10000)
        P.wait_for_timeout(600)
        TSf = P.evaluate("()=>document.getElementById('fhist-title').textContent+'|'+document.querySelector('#fp-ffills h2').textContent+'|'+document.querySelector('#fp-fhist .mobexd').textContent")
        a_, b_ = TSf.split('|'), TFf.split('|')
        cnt = re.search(r'청산 \d+건 · 보유 중 \d+건', b_[2]).group(0)
        ck(a_[0] == b_[0] and a_[1] == b_[1] and cnt in a_[2], '[%s] 선물 거래 이력·체결 이력 제목(건수·합계)·청산/보유 건수 = 지금 길: %s · %s · %s' % (tag, a_[0], a_[1], cnt))
        ck(P.evaluate(ROWN, 'f-hist') == 10 and 'lux_s_get' not in [f for f, _ in CALLS], '[%s] 선물 거래 이력 첫 쪽 10건 (%d)' % (tag, P.evaluate(ROWN, 'f-hist')))
        try:
            P.wait_for_function("()=>FutChart.marks().length>20", timeout=8000)
        except Exception:
            pass
        fs = [x for x in fn_calls('lux_s_rows') if x['p_kind'] == 'fpos' and x.get('p_since') is not None]
        print('  (선물 since 요청 %d번, 차트 상태 %s)' % (len(fs), P.evaluate("()=>[LuxChart.state,LuxChart.candles.length,FC.on]")))
        ck(len(fs) >= 1 and P.evaluate("()=>FutChart.marks().length") > 20, '[%s] 차트 선물 ▲▼: rows(fpos,{since}) 로 %d개' % (tag, P.evaluate("()=>FutChart.marks().length")))
        P.screenshot(path=os.path.join(SHOTS, 'slim2_bot_%s_fut.png' % tag), full_page=False)
        ck(not P.errs, '[%s] slim 선물 화면 오류 0 %s' % (tag, P.errs))
        cx.close()

        # ---- 합계는 요약값: 요약 realized 를 1 USDT 올리면 화면 확정손익도 1 USDT 오름(받은 줄 합과 다름) ----
        ST.update(state=1, tweak=1000000)
        cx, P = page(b, w, h)
        open_bot(P, '?srvslim=1', GID)
        P.wait_for_timeout(500)
        rl = P.evaluate("()=>document.getElementById('d-real').textContent")
        rf_ = P.evaluate("()=>{const F=(cur[0].ex.bt||[]).filter(f=>f.bot===%d&&f.side==='sell');return F.reduce((a,f)=>a+f.usdt-f.cost,0)}" % GID)
        full_real = sum(f['usdt'] - f['cost'] for f in G['S1']['ex']['bt'] if f['bot'] == GID and f['side'] == 'sell')
        shown = P.evaluate("t=>Lux.parse('tUSDT',t.replace(/[+−]/g,'').replace(/,/g,''))*(t.startsWith('−')?-1:1)", rl)
        ck(shown == full_real + 1000000 and shown != rf_, '[%s] 확정손익 = 서버 요약값(%s) · 받은 줄 합(%d)과 다름' % (tag, rl, rf_))
        cx.close()
        ST['tweak'] = 0

        # ---- 오래된 진행 중 거래가 첫 10건 밖에 있어도 새 길에서 맨 위(지금 길과 같은 줄 순서) ----
        ST.update(state=1, tweak=0)
        OP = "()=>[...document.querySelectorAll('#d-hist tbody tr.op')].map(r=>r.dataset.k)"
        TOP = "n=>[...document.querySelectorAll('#d-hist tbody tr:not(.none)')].slice(0,n).map(r=>r.className+'|'+r.textContent)"
        cx, P = page(b, w, h, ft='hist')
        open_bot(P, '?srvfull=1', OID, sel='#d-hist')   # 지금 길(12-25 스위치 기본 켬)
        oF, tF, hF = P.evaluate(OP), P.evaluate(TOP, 8), P.evaluate("()=>document.getElementById('hist-title').textContent")
        cx.close()
        cx, P = page(b, w, h, ft='hist')
        open_bot(P, '?srvslim=1', OID, sel='#d-hist')
        try:
            P.wait_for_function("n=>document.querySelectorAll('#d-hist tbody tr.op').length>=n", arg=len(oF), timeout=8000)
        except Exception:
            pass
        oS, tS, hS = P.evaluate(OP), P.evaluate(TOP, 8), P.evaluate("()=>document.getElementById('hist-title').textContent")
        ck(len(oF) >= 5 and oS == oF and tS == tF and hS == hF, '[%s] 오래된 진행 중 거래 %d줄이 첫 10건 밖이어도 맨 위 · 위 8줄 글 = 지금 길 (새 길 진행 중 %d줄)' % (tag, len(oF), len(oS)))
        ck(not P.errs, '[%s] 진행 중 줄 화면 오류 0 %s' % (tag, P.errs))
        cx.close()

        # ---- N4: ?srvslim=1 인데 lux_s_head 없음(404) → 지금 화면과 글자까지 같음 ----
        ST.update(state=1, head=False)
        del CALLS[:]
        cx, P = page(b, w, h)
        open_bot(P, '?srvslim=1', GID)
        TN = texts(P)
        cN = [f for f, _ in CALLS]
        ck(P.evaluate("()=>app.slim===false") and 'lux_s_get' in cN, '[%s] head 404 → 지금 길로 (lux_s_get)' % tag)
        same = all(TN[k] == TF[k] for k in TF)
        ck(same, '[%s] head 404 화면 글 = 지금 길 (%s)' % (tag, [k for k in TF if TN[k] != TF[k]]))
        ck(not P.errs, '[%s] 404 화면 오류 0 %s' % (tag, P.errs))
        cx.close()
        ST['head'] = True
    b.close()

if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
for f in FAILS:
    print(' - ' + f)
sys.exit(1 if bad else 0)
