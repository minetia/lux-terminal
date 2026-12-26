# 시험 보조: 관리자 탭과 회원 탭을 한 브라우저에 함께 띄워 두고 번갈아 저장하는 옛 시험용(import 만 하면 됨).
# 12-26부터 한 브라우저에서는 lux 탭 하나만 저장한다(대표 "하나로만 안전하게", lux_store.js LuxTab). 그 규칙 자체는 e2e53.py 가 시험한다.
# 여기서는 안내용 잠금 'lux_tab' 의 이름만 탭마다 다르게 해 두 탭이 모두 주인이 되게 한다. 저장 차례 잠금 'lux_store' 는 진짜 그대로다.
# 화면 파일에는 이 규칙을 끄는 장치가 없다(시험 브라우저에만 끼워 넣는다).
from playwright.sync_api import Browser
JS="if(navigator.locks){const L=navigator.locks,r=L.request.bind(L),my='lux_tab_'+Math.random();L.request=(n,...a)=>r(n==='lux_tab'?my:n,...a)}"
if not getattr(Browser,'_lux_onetab_off',False):
    _new=Browser.new_context
    def new_context(self,*a,**k):
        cx=_new(self,*a,**k);cx.add_init_script(JS);return cx
    Browser.new_context=new_context;Browser._lux_onetab_off=True
