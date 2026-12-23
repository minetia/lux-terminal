import json,sys
from playwright.sync_api import sync_playwright
U='http://localhost:8765/';bad=0
import re
CP={'BTCUSDT':'90000.5','ETHUSDT':'3123.45','SOLUSDT':'142.5','XRPUSDT':'2.3456','ONDOUSDT':'0.912345','SUIUSDT':'3.21'}
def bybit(r):
    s=re.search(r'symbol=(\w+)',r.request.url).group(1);v=CP.get(s)
    r.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'retCode':0,'result':{'list':[{'symbol':s,'lastPrice':v,'price24hPcnt':'0.0123','highPrice24h':'91000.1','lowPrice24h':'88000.2'}] if v else []}}))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,w,h in [('폰360',360,740),('폰390',390,844),('태블릿세로768',768,1024),('태블릿820',820,1180),('태블릿가로1024',1024,768),('데스크탑1280',1280,800),('데스크탑1920',1920,1080)]:
        cx=b.new_context(viewport={'width':w,'height':h});cx.route('https://api.bybit.com/**',bybit)
        P=cx.new_page();P.goto(U+'login.html');P.evaluate("()=>sessionStorage.setItem('lux_login',JSON.stringify({id:1,at:Date.now()}))");P.goto(U+'main.html');P.wait_for_selector('#who:not(:empty)')
        r=[]
        for f in ['main','wallet','convert','transfer','history','bot','login']:
            if f=='login':
                P.evaluate("sessionStorage.removeItem('lux_login')")
            P.goto(U+f+'.html');P.wait_for_function("document.readyState==='complete'&&(!document.getElementById('hd')||!!document.getElementById('who'))")
            sw=P.evaluate("document.documentElement.scrollWidth-window.innerWidth")
            small=P.evaluate("[...document.querySelectorAll('button,a.tile')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height<40).length")
            if sw>1: bad+=1
            r.append(f'{f}:{"가로넘침"+str(sw) if sw>1 else "ok"}')
            if f=='main':P.screenshot(path=f'/tmp/shots/r_{w}.png',full_page=True)
        print(name,' '.join(r))
        cx.close()
    b.close()
print('넘침',bad)
sys.exit(1 if bad else 0)
