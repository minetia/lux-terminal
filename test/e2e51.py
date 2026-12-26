# test/e2e51.py — 관리자 화면을 보이게 두고 입력이 없으면 lux_pulse 요청이 30초·60초 간격으로 준다. 가짜 시계로 30분을 돌린다.
# 실행: python test/e2e51.py   (시험 서버는 스스로 띄우고 스스로 끈다. 5005·8005·9005 금지). supabase·bybit 는 모두 가짜.
import os,sys,time,json,subprocess,socket
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import admhelp
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
PORT=int(os.environ.get('LUX_PORT','8851'));ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bad=0
def ck(c,m):
    global bad;bad+=0 if c else 1;print(('통과: ' if c else '실패: ')+m,flush=True)
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'--directory',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try:socket.create_connection(('127.0.0.1',PORT),timeout=.5).close();break
        except OSError:time.sleep(.1)
    cnt=[0];errs=[];fail=[False];on=[False]
    def route(r):
        u=r.request.url
        if u.startswith('http://localhost:%d/'%PORT):return r.continue_()
        if u.endswith('/rpc/lux_pulse'):
            cnt[0]+=1
            if fail[0]:return r.abort()
            return r.fulfill(status=200,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'},content_type='application/json',body=json.dumps({'ok':True,'c':1,'s':1,'on':on[0],'at':'2026-12-23T00:59:30Z','q':0,'mq':0,'now':'2026-12-23T01:00:00Z'}))
        return r.abort()
    with sync_playwright() as p:
        b=p.chromium.launch();cx=b.new_context(viewport={'width':1280,'height':900});cx._lux_sb=True;pg=cx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.route('**/*',route);pg.clock.install();admhelp.enter(pg,'http://localhost:%d/'%PORT);time.sleep(.5)
        def run(sec):
            cnt[0]=0
            for _ in range(sec//5):pg.clock.run_for(5000);time.sleep(.03)
            time.sleep(.1);return cnt[0]
        ck(cnt[0]>=1,'열면 바로 읽음 (%d번)'%cnt[0])
        n=run(110);ck(9<=n<=12,'처음 110초: 10초마다 (%d번)'%n)
        n=run(490);ck(14<=n<=19,'2~10분: 30초마다 (%d번)'%n)
        n=run(1200);ck(19<=n<=21,'그 뒤 20분: 60초마다 (%d번, 고치기 전 120번)'%n)
        # 마지막 읽기에서 9초 넘게 지난 때를 골라 누른다(9초 안이면 방금 읽은 값을 그대로 쓰는 것이 맞다)
        for _ in range(12):
            age=pg.evaluate('Date.now()-LuxSrv.mode().chk')
            if 12000<=age<=40000:break
            pg.clock.run_for(5000);time.sleep(.05)
        ck(12000<=age<=40000,'누르기 전 마지막 읽기 %d초 전'%(age//1000))
        on[0]=True;cnt[0]=0;pg.mouse.move(5,5);pg.mouse.down();pg.mouse.up();time.sleep(.3)
        ck(cnt[0]==1,'오래 쉰 뒤 누르면 바로 한 번 (%d번)'%cnt[0])
        ck(pg.evaluate('LuxSrv.mode().on')is True and '0분 전' in pg.locator('#sw-line').text_content(),'그 값이 스위치 칸에 바로 보임')
        fail[0]=True;run(20);ck('닿지 못해' in pg.locator('#sw-line').text_content(),'서버가 끊기면 안내 문구')
        fail[0]=False;run(20);ck('닿지 못해' not in pg.locator('#sw-line').text_content(),'돌아오면 문구 사라짐')
        ck(not errs,'페이지 오류 없음 %s'%errs[:3]);b.close()
finally:srv.terminate()
print('실패 %d'%bad);sys.exit(1 if bad else 0)
