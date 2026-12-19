# 시험 보조: 관리자 화면은 이제 관리자 로그인이 있어야 열린다. 시험 준비용으로 L001 로그인 표시를 넣고 들어간다.
# 비밀번호가 0000이면 바꾸게 하므로 7777로 바꿔 들어간 뒤, 다른 시험이 쓰도록 L001을 0000으로 되돌린다.
def enter(P,U,who=1):
    P.goto(U+'login.html')
    P.evaluate("id=>sessionStorage.setItem('lux_login',JSON.stringify({id,at:Date.now()}))",who)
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
