# test/e2e21.py — 관리자 메뉴(nav.admenu) 동작 확인
# luxskip 틀 사용. 메뉴 이동 · 섹션 전환 · 서버 단추 toast 확인.
import sys,os
sys.path.insert(0,os.path.dirname(__file__))
import luxskip,admhelp
from playwright.sync_api import sync_playwright

U='http://localhost:8765/'
bad=skip=0

def run():
    global bad,skip
    with sync_playwright() as pw:
        br=pw.chromium.launch()
        cx=br.new_context()
        P=cx.new_page()
        errs=[]
        P.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
        try:
            admhelp.enter(P,U)

            # 1. 메뉴 nav 존재 확인
            assert P.is_visible('#admenu'),'admenu nav가 없습니다'

            # 2. 기본 섹션 = member (회원·지갑)
            assert P.is_visible('.msec[data-sec="member"]'),'member 섹션이 보이지 않습니다'
            assert not P.is_visible('.msec[data-sec="ex"]'),'ex 섹션이 기본에 보여선 안 됩니다'
            assert P.query_selector('#admenu button[data-sec="member"].act'),'member 단추가 act가 아닙니다'

            # 3. gofoint 카드가 member 섹션 안에 있는지
            member=P.query_selector('.msec[data-sec="member"]')
            assert member.query_selector('#gfc'),'gfc 카드가 member 섹션에 없습니다'

            # 4. 외부 출금 승인(wl) 카드가 member 섹션 안에 있는지
            assert member.query_selector('#wl'),'wl 테이블이 member 섹션에 없습니다'

            # 5. 변환 메뉴 클릭 → ex 섹션 표시
            P.click('#admenu button[data-sec="ex"]')
            P.wait_for_selector('.msec[data-sec="ex"]:not([hidden])',timeout=3000)
            assert P.is_visible('#exc'),'exc 카드가 ex 섹션에 없습니다'
            assert not P.is_visible('.msec[data-sec="member"]'),'member 섹션이 ex로 이동 후 숨겨져야 합니다'

            # 6. 서버 메뉴 클릭 → server 섹션 표시 · 서버 섀도 시작 단추
            P.click('#admenu button[data-sec="server"]')
            P.wait_for_selector('.msec[data-sec="server"]:not([hidden])',timeout=3000)
            assert P.is_visible('#srv-start'),'srv-start 단추가 없습니다'

            # 7. [서버 섀도 시작] 클릭 → toast
            P.click('#srv-start')
            toast=P.wait_for_selector('#toast:not([hidden])',timeout=3000)
            txt=toast.text_content()
            assert '아직 배포되지 않았습니다' in txt,f'toast 내용이 맞지 않습니다: {txt}'

            # 8. 뒤로(hashchange) → member로 돌아가는지
            P.evaluate("location.hash='#member'")
            P.wait_for_function("document.querySelector('.msec[data-sec=\"member\"]:not([hidden])')",timeout=3000)
            assert P.is_visible('.msec[data-sec="member"]'),'hash 변경으로 member 섹션이 돌아와야 합니다'

            # JS 오류 없는지 확인
            js_errs=[e for e in errs if 'favicon' not in e.lower()]
            if js_errs:
                raise AssertionError('JS 콘솔 오류: '+'; '.join(js_errs[:3]))

            print('전체 통과')
        except Exception as ex:
            m=str(ex)
            if luxskip.blocked(m): skip+=1;print('건너뜀(Bybit):',m[:120])
            else: bad+=1;print('실패:',m[:200])
        finally:
            P.close();cx.close();br.close()

run()
luxskip.finish(bad,skip)
