# test/e2e52.py — 주군 12-26: ① 머리줄 한 줄·낮게(모든 화면) ② 체결·거래 이력·판단 기록·신호로그 처음 10건, [더 보기] 10건씩
#   ③ 한 건 = 한 줄 "12-26 13:00 롱 청산 49,019.10"(휴대폰·PC 모두), 나머지는 줄을 누르면 펼침 ④ 건수·합계 제목은 그대로
#   자료·가짜 시세는 e2e40.py 앞부분을 그대로 읽어 쓴다. 서버 8852 를 스스로 띄우고 끝에 그것만 끈다. 5005·8005·9005 금지.
# 실행: python test/e2e52.py   (LUX_SHOTS=폴더 → 사진)
import os, re, sys
os.environ['LUX_PORT'] = '8852'
HERE = os.path.dirname(os.path.abspath(__file__)); E40 = os.path.join(HERE, 'e2e40.py')
src = open(E40, encoding='utf-8').read(); cut = src.index('\nwith sync_playwright() as p:')
ns = {'__name__': 'e2e40_head', '__file__': E40}
exec(compile(src[:cut] + '\n', E40, 'exec'), ns)
ck, ctx, goto_table, pick_bot, G, U, TABLES, SHOTS, OVER, srv = (ns[k] for k in ('ck', 'ctx', 'goto_table', 'pick_bot', 'G', 'U', 'TABLES', 'SHOTS', 'OVER_JS', 'srv'))
TABLES['s-after'] = ('spot', 'siglog')

T = r'\d\d-\d\d \d\d:\d\d'; PX = r'\d{1,3}(,\d{3})*\.\d\d'
WANT = {   # 접힌 줄에 보이는 글(칸 사이는 빈칸 하나로)
    'f-fills': rf'{T} (롱|숏) (진입|청산) {PX}',
    'f-hist': rf'[▸▾] {T} (롱|숏) (\S+( \S+)?) {PX} [+−-]?{PX}',
    'd-fills': rf'{T} (매수|매도) \S.* {PX}',
    'd-hist': rf'{T} \S.* {PX} .+',
    's-after': rf'{T} (매수|매도) {PX} .+',
    'fd-log': rf'{T} \S.*',
    'fd-siglog': rf'{T} (롱|숏) (진입 가능|막힘) .+',
}
ROWS = r"""tid=>{const t=document.getElementById(tid),vis=e=>getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().height>0;
const box=t.closest('.tscr').getBoundingClientRect();
return{thv:!!t.tHead&&vis(t.tHead),rows:[...t.tBodies[0].rows].filter(r=>!r.classList.contains('none')&&!r.classList.contains('fx')&&vis(r)).map(r=>{const cs=[...r.cells].filter(vis),b=cs.map(c=>c.getBoundingClientRect());
 cs.sort((x,y)=>x.getBoundingClientRect().left-y.getBoundingClientRect().left);
 return{h:Math.round(r.getBoundingClientRect().height),one:Math.max(...b.map(x=>x.top))<Math.min(...b.map(x=>x.bottom)),tall:Math.max(...b.map(x=>x.height)),right:Math.round(Math.max(...b.map(x=>x.right))-box.right),t:cs.map(c=>c.innerText.trim().replace(/\s+/g,' ')).join(' '),n:cs.length,all:r.cells.length}})}}"""
CLICK = "t=>document.querySelector('#'+t+' tbody tr:not(.none):not(.fx) td').click()"
MORE = """t=>{const b=document.querySelector('button.mobmore[data-t="'+t+'"]');if(!b||b.getBoundingClientRect().height===0)return null;const x=b.textContent;b.click();return x}"""
errs = []


def table(P, tid, w):
    p = '[%d] %s ' % (w, tid)
    goto_table(P, tid)
    r = P.evaluate(ROWS, tid); R = r['rows']
    ck(len(R) == 10, p + '처음 10건 (%d)' % len(R))
    ck(not r['thv'], p + '제목 줄(thead)이 안 보인다')
    ck(bool(R) and all(x['one'] and x['tall'] <= 26 and x['h'] <= 40 for x in R), p + '한 건이 한 줄 (줄 높이 최대 %s)' % max([x['h'] for x in R] or [0]))
    ck(all(x['right'] <= 1 for x in R) and P.evaluate(OVER), p + '오른쪽으로 넘치지 않는다')
    miss = [x['t'] for x in R if not re.fullmatch(WANT[tid], x['t'])]
    ck(bool(R) and not miss, p + '줄 글 모양: %r%s' % (R[0]['t'] if R else None, ' · 어긋남 %r' % miss[:2] if miss else ''))
    # 펼침: 나머지 칸이 모두 보이고 다시 누르면 접힌다
    P.evaluate(CLICK, tid); P.wait_for_timeout(200)
    a = P.evaluate(ROWS, tid)['rows'][0]
    ck(a['n'] == a['all'] and R[0]['n'] < R[0]['all'], p + '누르면 나머지 칸이 모두 펼쳐진다 (%d → %d / %d칸)' % (R[0]['n'], a['n'], a['all']))
    P.evaluate(CLICK, tid); P.wait_for_timeout(200)
    c = P.evaluate(ROWS, tid)['rows'][0]
    ck(c['t'] == R[0]['t'] and c['h'] == R[0]['h'], p + '다시 누르면 그대로 접힌다')
    tx = P.evaluate(MORE, tid); P.wait_for_timeout(350)
    tot = P.evaluate("t=>[...document.querySelectorAll('#'+t+' tbody tr:not(.none):not(.fx)')].length", tid)
    ck(tx is not None and re.search(r'더 보기 \((10|%d)건 더' % (tot - 10), tx) is not None, p + '[더 보기] 글이 10건 단위: %r' % tx)
    ck(len(P.evaluate(ROWS, tid)['rows']) == min(20, tot), p + '[더 보기] 한 번에 10건 더')


HEAD = """()=>{const h=document.querySelector('header.hd'),s=document.getElementById('subhd'),v=e=>e?e.getBoundingClientRect():null,a=v(h),b=v(s),m=document.querySelector('main'),
 one=e=>{const r=[...e.children].map(x=>x.getBoundingClientRect()).filter(x=>x.height>0);return !r.length||Math.max(...r.map(x=>x.top))<Math.min(...r.map(x=>x.bottom))};
 return{hd:a&&Math.round(a.height),hd1:h?one(h):false,sub:b&&Math.round(b.height),sub1:s?one(s):true,gap:s&&s.nextElementSibling?Math.round(s.nextElementSibling.getBoundingClientRect().top-a.bottom):null,
 fs:s&&s.querySelector('h1')?parseFloat(getComputedStyle(s.querySelector('h1')).fontSize):null,t:s?s.innerText.replace(/\\s+/g,' ').trim():''}}"""

with ns['sync_playwright']() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    for w, h in ((360, 780), (390, 844), (1000, 800), (1280, 900), (1920, 1080)):
        cx, P = ctx(b, w, h); pick_bot(P, G['gid'])
        for tid in WANT:
            try:
                table(P, tid, w)
                if w in (390, 1920):
                    P.locator('#fillbox').screenshot(path=os.path.join(SHOTS, 'one_%d_%s.png' % (w, tid)))
            except Exception as e:
                ck(False, '[%d] %s 예외 %s' % (w, tid, str(e).replace('\n', ' ')[:140]))
        for n in ('main', 'wallet', 'transfer', 'convert', 'history', 'bot'):
            P.goto(U + n + '.html'); P.wait_for_function("()=>document.querySelector('header.hd')&&!document.body.hidden"); P.wait_for_timeout(300)
            m = P.evaluate(HEAD)
            ck(m['hd'] <= 44 and m['hd1'], '[%d] %s 맨 위 줄 한 줄 · 44px 이하 (%s)' % (w, n, m['hd']))
            if n != 'main':
                ck(m['sub'] <= 30 and m['sub1'] and m['fs'] <= 15 and m['gap'] <= 42 and '메인' in m['t'], '[%d] %s 제목 줄 한 줄 · 낮고 작은 글씨 (높이 %s · 글씨 %s · 맨 위 줄에서 본문까지 %s · %r)' % (w, n, m['sub'], m['fs'], m['gap'], m['t']))
            ck(P.evaluate(OVER), '[%d] %s 가로로 넘치지 않는다' % (w, n))
            if w in (390, 1920) and n in ('transfer', 'bot'):
                P.screenshot(path=os.path.join(SHOTS, 'head_%d_%s.png' % (w, n)))
        errs += P.errs; cx.close()
    ck(not errs, '화면 오류 없음 %s' % errs[:3])
    b.close()
if srv:
    srv.terminate()
print('\n결과: %d건 중 실패 %d' % (ns['n'], ns['bad']))
sys.exit(1 if ns['bad'] else 0)
