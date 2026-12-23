# 시험 보조: 관리자 화면은 이제 관리자 로그인이 있어야 열린다. 시험 준비용으로 L001 로그인 표시를 넣고 들어간다.
# 비밀번호가 0000이면 바꾸게 하므로 7777로 바꿔 들어간 뒤, 다른 시험이 쓰도록 L001을 0000으로 되돌린다.
def enter(P,U,who=1):
    P.goto(U+'login.html')
    # 가짜 구글 세션이면 로그인 화면이 곧바로 다른 주소로 넘어가 evaluate 가 끊길 수 있다(시간 경쟁). 넘어간 뒤 같은 주소(origin)에서 한 번 더
    for k in range(3):
        try:
            P.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",who)
            break
        except Exception as e:
            if 'context was destroyed' not in str(e) or k==2:
                raise
            P.wait_for_load_state('domcontentloaded')
    P.goto(U+'admin.html')
    P.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden")
    if not P.is_visible('#pg'):
        return
    P.fill('#pgp','7777');P.click('#pgf button');P.wait_for_selector('#ml tr')
    P.evaluate("async id=>{const h=await Lux.hashPin(id,'0000');await app.run(s=>Lux.setPin(s,id,h),'')}",who)

def reload(P,U,who=1):
    P.reload()
    P.wait_for_function("document.querySelector('#ml tr')||!document.getElementById('pg').hidden||location.pathname.endsWith('login.html')")
    if P.is_visible('#pg'):
        P.fill('#pgp','7777');P.click('#pgf button');P.wait_for_selector('#ml tr')
        P.evaluate("async id=>{const h=await Lux.hashPin(id,'0000');await app.run(s=>Lux.setPin(s,id,h),'')}",who)

# 화면에 단추가 없는 저장(옛 시각으로 연 포지션, 신호 틱 등)용. 관리자 화면의 runK와 같은 규칙:
# 다른 탭이 먼저 저장해 거절되면(장부가 새로 불러와짐) 새 장부에 한 번 더 적용한다.
RUNK_JS="window.runK=window.runK||(async(f,ok)=>{const s0=app.S;const r=await app.run(f,ok);if(!r&&app.S!==s0)return app.run(f,ok);return r})"
def runk_def(P):
    P.evaluate(RUNK_JS)

def xfer_s2f(cx,M,U,usdt):
    # 이체 화면의 단추로 현물→선물 이체. 회원 탭(M)은 다시 불러오지 않고, 같은 로그인으로 새 탭을 잠깐 연다.
    lg=M.evaluate("sessionStorage.getItem('lux_login')")
    N=cx.new_page()
    try:
        N.goto(U+'login.html');N.evaluate("v=>sessionStorage.setItem('lux_login',v)",lg)
        N.goto(U+'transfer.html');N.wait_for_selector('#xf');N.select_option('#xd','s2f');N.fill('#xa',str(usdt));N.click('#xf button.full')
        N.wait_for_function("Lux.futBal(app.S,1)>0",timeout=15000)
    finally:
        N.close()
