# test/e2e41.py — 현물 차트 아래 탭 넷([체결 내역][거래 이력][판단 기록][체결 뒤 가격]) 시험 (12-24, 현황판 2385 B)
# 실행: python test/e2e41.py (시험 서버 8823 을 스스로 띄우고 끝에 그것만 끈다). 자료 만들기는 e2e40 과 같다.
# 현물 봇은 신호를 보지 않는다(차트 ▲▼는 체결) → 현물 [신호로그] 자리는 [체결 뒤 가격]: 체결마다 1·4·12봉 뒤 종가(브라우저 계산, 저장 없음).
import sys, os, json, re, time, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import admhelp
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass

PORT = int(os.environ.get('LUX_PORT', '8823'))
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



TABS_JS = "()=>[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden&&getComputedStyle(b).display!=='none').map(b=>b.innerText.trim()).join()"
ROW1_JS = "()=>[...document.querySelectorAll('#ftabs [data-ft]')].filter(b=>!b.hidden).map(b=>Math.round(b.getBoundingClientRect().top))"
ERRS = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    for w in (360, 1280):
        cx = None
        try:
            cx, P = ctx(b, w)
            pick_bot(P, G['gid'])
            P.click('#seg [data-seg=spot]'); P.wait_for_timeout(300)
            t = P.evaluate(TABS_JS)
            ck(t == '체결 내역,거래 이력,판단 기록,체결 뒤', '[%d] 현물 탭 넷: %s' % (w, t))
            if w == 360:
                tops = P.evaluate(ROW1_JS)
                ck(len(set(tops)) == 1 and P.evaluate("()=>document.documentElement.scrollWidth<=innerWidth+1"), '[360] 현물 탭 넷이 한 줄, 가로 넘침 없음 %s' % tops)
            # 체결 뒤 가격
            P.click('#ftabs [data-ft=siglog]'); P.wait_for_timeout(400)
            ck(P.is_visible('#fp-safter') and not P.is_visible('#fp-fills') and not P.is_visible('#fp-siglog'), '[%d] [체결 뒤 가격] 칸만 보임' % w)
            n_rows = P.evaluate("()=>document.querySelectorAll('#s-after tbody tr:not(.none)').length")
            n_fill = P.evaluate("()=>Math.min(60,(cur[0].ex.bt||[]).filter(f=>f.bot===sel).length)")
            ck(n_rows == n_fill and n_rows > 0, '[%d] 체결 뒤 가격 줄 수 = 체결 수(최근 60) %d/%d' % (w, n_rows, n_fill))
            vals = P.evaluate("()=>[...document.querySelectorAll('#s-after tbody tr:not(.none) td')].map(td=>td.textContent).filter(x=>/%$/.test(x)).map(x=>parseFloat(x.replace('+','')))")
            ck(all(abs(v) < 50 for v in vals), '[%d] 표의 변화율이 말이 되는 범위(±50%%, 단위 맞춤): %s' % (w, vals[:6]))
            ck(P.evaluate("()=>document.getElementById('s-after').classList.contains('mob')"), '[%d] 체결 뒤 가격 표도 휴대폰 목록 모양(class mob)' % w)
            tx = P.evaluate("()=>document.getElementById('fp-safter').textContent")   # 휴대폰에선 [설명] 안에 접혀 있어 글자 내용으로 본다
            ck('현물 봇은 신호를 보지 않' in tx and '▲▼' in tx, '[%d] "현물 봇은 신호를 보지 않습니다 · ▲▼는 체결" 안내' % w)
            if w == 360:
                ck(P.evaluate("()=>{const r=document.querySelectorAll('#s-after tbody tr:not(.none)');return r.length>30&&getComputedStyle(r[30]).display==='none'&&getComputedStyle(r[29]).display!=='none'&&!!document.querySelector('button.mobmore[data-t=s-after]:not([hidden])')}"), '[360] 체결 뒤 가격도 처음 30건(상자에 15줄 높이) + 더 보기')
                # [더 보기]는 "다음 20건 달라" 함수 한 곳(mobMore)을 거친다 — 2번(서버 나눠 받기)에서 MOB_SRC 로 서버를 부르게 바꿀 자리
                P.evaluate("()=>{window.__MW=[];MOB_SRC['s-after']=async(want,id)=>{__MW.push([want,id]);await new Promise(r=>setTimeout(r,200))}}")
                P.click("button.mobmore[data-t=s-after]")
                P.wait_for_timeout(500)
                mw = P.evaluate("()=>__MW")
                vis = P.evaluate("()=>[...document.querySelectorAll('#s-after tbody tr:not(.none)')].filter(r=>getComputedStyle(r).display!=='none').length")
                ck(mw == [[50, 's-after']] and vis == min(50, n_rows), '[360] [더 보기] → mobMore 가 MOB_SRC(50, 표 id) 한 번 부른 뒤 50건 보임 %s / %d' % (mw, vis))
                P.evaluate("()=>{delete MOB_SRC['s-after']}")
            # 계산 함수: 가짜 봉으로 맞는지 (봉 15분, 체결은 봉 i 안)
            r = P.evaluate("""()=>{const C=[];for(let i=0;i<30;i++)C.push({time:1e6+i*900,close:100+i});
              const f={tickAt:(1e6+5*900+100)*1000,px:105.5e6,side:'buy'};const a=spotAfter(f,C,900);
              const g={tickAt:(1e6+25*900+10)*1000,px:125e6,side:'sell'};const z=spotAfter(g,C,900);
              const h={tickAt:(1e6-5000)*1000,px:1e6,side:'buy'};const o=spotAfter(h,C,900);return {a,z,o}}""")
            a = r['a']
            ck(a['p1'] == 106 and a['p4'] == 109 and a['p12'] == 117, '[%d] 1·4·12봉 뒤 종가 = 체결 봉 다음 1·4·12번째 봉 종가 %s' % (w, a))
            ck(abs(a['r1'] - (106 / 105.5 - 1) * 100) < 1e-9, '[%d] 1봉 뒤 %% = 체결가 대비 변화 %s' % (w, a['r1']))
            ck(r['z']['p1'] is not None and r['z']['p4'] is None and r['z']['p12'] is None, '[%d] 아직 안 닫힌 봉 뒤는 대기(null), 마지막 봉(진행 중)은 쓰지 않음 %s' % (w, r['z']))
            ck(r['o']['p1'] is None and r['o'].get('out') is True, '[%d] 받은 봉보다 오래된 체결은 계산 안 함(out) %s' % (w, r['o']))
            # 판단 기록(현물): 서버 기록이 없으면 까닭을 적는다
            P.click('#ftabs [data-ft=flog]'); P.wait_for_timeout(400)
            ck(P.is_visible('#fp-sdec') and not P.is_visible('#fp-flog'), '[%d] 현물 [판단 기록] 칸 보임(선물 판단 기록 칸은 숨김)' % w)
            ck('서버' in P.inner_text('#fp-sdec'), '[%d] 현물 판단 기록: 서버 기록 안내 "%s"' % (w, P.inner_text('#fp-sdec')[:80].replace(chr(10), ' ')))
            # 서버가 현물 봇을 돌릴 때: lux_rows('spot') 줄을 이 봇 것만 보여 준다 (가짜 LuxSrv.rows·로그인)
            P.evaluate("""bid=>{window.__SPQ=[];const T0=Date.now()-3600e3;
              window.__SPR=[{id:1,bot:bid,at:T0,last:T0,act:'buy',why:'grid_buy',msg:'그리드 매수 · 89,000 · 100 USDT',n:1,px:89000e6,usdt:100e6,sat:112247,cell:3,fill:7},
               {id:2,bot:bid,at:T0+60e3,last:T0+600e3,act:'skip',why:'grid_out_low',msg:'하한 아래라 사지 않음 (하한 86,000 · 지금 85,000)',n:10,px:85000e6,lo:85000e6,hi:85200e6},
               {id:3,bot:bid+999,at:T0,last:T0,act:'sell',why:'grid_sell',msg:'다른 봇 줄',n:1,px:90000e6},
               {id:4,bot:bid,at:T0+700e3,last:T0+700e3,act:'state',why:'st_off',msg:'봇을 멈췄습니다',n:1,px:86000e6}];
              LuxSrv.spotOn=()=>true;LuxSrv.rows=async(k,s)=>{__SPQ.push([k,s]);if(k!=='spot')return{rows:[],next:s};return{rows:__SPR.map(r=>Object.assign({},r)),next:T0+700e3}};
              window.LuxAuth=window.LuxAuth||{};LuxAuth.session=()=>({u:1});SD.at=0;render()}""", G['gid'])
            P.wait_for_timeout(600)
            q = P.evaluate("()=>__SPQ.filter(x=>x[0]==='spot')")
            ck(len(q) >= 1 and q[0][1] == 0, '[%d] 서버 현물이면 lux_rows(spot, 0) 을 부른다 %s' % (w, q[:2]))
            rows = P.evaluate("()=>[...document.querySelectorAll('#s-dec tbody tr:not(.none)')].map(tr=>tr.textContent)")
            ck(len(rows) == 3 and not any('다른 봇 줄' in r for r in rows), '[%d] 이 봇 줄 3개만(다른 봇 줄 빠짐) %d' % (w, len(rows)))
            ck('멈춤' in rows[0] or '상태' in rows[0], '[%d] 맨 위가 최신(상태 줄): %s' % (w, rows[0][:60] if rows else ''))
            ck(any('건너뜀' in r and '10' in r and '하한 아래' in r for r in rows), '[%d] 건너뜀 묶음 줄: 까닭 글·횟수 10' % w)
            ck(any('매수' in r and '그리드 매수' in r for r in rows), '[%d] 매수 줄' % w)
            ck(P.evaluate("()=>document.getElementById('s-dec').classList.contains('mob')"), '[%d] 현물 판단 기록 표도 휴대폰 목록 모양' % w)
            if w == 360:
                try:
                    os.makedirs(SHOTS, exist_ok=True); P.locator('#fillbox').screenshot(path=os.path.join(SHOTS, 'spot_dec_360.png'))
                except Exception as e:
                    print('사진 못 찍음', e)
            # 다시 읽으면 같은 id 는 덮어쓴다(묶인 줄의 n·last 가 늘어남), 줄 수는 그대로
            P.evaluate("()=>{__SPR[1].n=25;__SPR[1].last+=300e3;SD.at=0;render()}")
            P.wait_for_timeout(600)
            q = P.evaluate("()=>__SPQ.filter(x=>x[0]==='spot')")
            rows = P.evaluate("()=>[...document.querySelectorAll('#s-dec tbody tr:not(.none)')].map(tr=>tr.textContent)")
            ck(q[-1][1] > 0 and len(rows) == 3 and any('25' in r and '하한 아래' in r for r in rows), '[%d] 두 번째 읽기는 since=next, id 로 덮어써 줄 수 그대로·횟수 25 (%s, %d줄)' % (w, q[-1], len(rows)))
            P.evaluate("()=>{const n=__SPQ.length;render();render();window.__SPN=n}")
            P.wait_for_timeout(300)
            ck(P.evaluate("()=>__SPQ.length-__SPN") == 0, '[%d] 그리기마다 서버를 부르지 않는다(15초 간격)' % w)
            # 서버 함수 아직 없음(SQL 적용 전) → 안내
            P.evaluate("()=>{SD.rows.clear();SD.next=0;LuxSrv.rows=async()=>{const e=new Error('x');e.code='bad';throw e};SD.at=0;render()}")
            P.wait_for_timeout(600)
            ck('불러오지 못했' in P.inner_text('#fp-sdec'), '[%d] 서버 기록을 못 읽으면 안내 "%s"' % (w, P.inner_text('#fp-sdec')[:60].replace(chr(10), ' ')))
            # 선물은 그대로
            P.click('#seg [data-seg=fut]'); P.wait_for_timeout(500)
            t = P.evaluate(TABS_JS)
            ck(t == '체결 이력,거래 이력,판단 기록,신호로그', '[%d] 선물 탭은 그대로: %s' % (w, t))
            P.click('#ftabs [data-ft=flog]'); P.wait_for_timeout(300)
            ck(P.is_visible('#fp-flog') and not P.is_visible('#fp-sdec') and not P.is_visible('#fp-safter'), '[%d] 선물 [판단 기록]은 선물 칸' % w)
            if w == 360:
                P.click('#seg [data-seg=spot]'); P.wait_for_timeout(300); P.click('#ftabs [data-ft=siglog]'); P.wait_for_timeout(300)
                try:
                    os.makedirs(SHOTS, exist_ok=True); P.locator('#fillbox').screenshot(path=os.path.join(SHOTS, 'spot_after_360.png'))
                except Exception as e:
                    print('사진 못 찍음', e)
            ERRS += P.errs
        except Exception as e:
            ck(False, '구간 예외 [%d]: %s %s' % (w, type(e).__name__, str(e).replace(chr(10), ' ')[:160]))
        finally:
            if cx:
                cx.close()
    ck(all(h.startswith('localhost:') or h == 'bkhnpuymukgsdkbhtnlm.supabase.co' or h == 'api.bybit.com' for h in HOSTS), '요청 주소는 localhost·supabase(가짜 답)·api.bybit.com 뿐')
    ck(not ERRS, '화면 오류 없음 %s' % ERRS[:3])
    b.close()
if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (n, bad))
for i, f in enumerate(FAILS, 1):
    print('%2d. %s' % (i, f[:170]))
sys.exit(1 if bad else 0)
