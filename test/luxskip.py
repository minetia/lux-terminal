# test/luxskip.py — 시험이 실패를 숨기지 않게 하는 도우미 (검사 내용은 건드리지 않는다)
#   blocked(m) : 그 실패가 "Bybit 공개 시세가 막혀서 난 것"인지만 좁게 가린다.
#   finish(bad,skip) : 건너뛴 건수를 알리고 실패가 하나라도 있으면 종료코드 1.
# 건너뜀은 통과로도 실패로도 세지 않는다. 건너뜀만 있고 진짜 실패가 없으면 종료코드 0.
import re,sys

# 이 작업공간 프록시가 api.bybit.com 을 막을 때만 나오는 표시
_BLOCK=re.compile(r'ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_CONNECTION_FAILED|ERR_SOCKS_CONNECTION_FAILED')
_B403=re.compile(r'(?is)(api\.bybit\.com.{0,120}\b403\b|\b403\b.{0,120}api\.bybit\.com)')
# 진짜 코드 문제를 네트워크 탓으로 넘기지 않으려고, 아래 낱말이 하나라도 섞이면 그냥 실패로 센다
_REAL=re.compile(r'Uncaught|TypeError|ReferenceError|SyntaxError|RangeError|Assertion'
                 r'|is not a function|is not defined|is not iterable|Cannot read|Cannot access'
                 r'|localhost|127\.0\.0\.1|8765|\b404\b|\b500\b')

def _hit(s): return bool(_BLOCK.search(s) or _B403.search(s))

def blocked(m):
    """Bybit 이 막혀서 난 실패일 때만 True. 조금이라도 아리송하면 False(=진짜 실패)."""
    m=str(m)
    if not _hit(m): return False
    if _REAL.search(m): return False
    g=re.search(r'(\d+)\s*건',m)
    if g:
        rest=m.split('건',1)[1]
        shown=[s for s in re.split(r';\s*',rest) if s.strip()]
        # 센 수보다 보여 준 것이 적으면(잘려서 숨은 오류가 있을 수 있으니) 실패로 센다
        if not shown or int(g.group(1))>len(shown): return False
        # 보여 준 오류가 하나라도 네트워크 막힘이 아니면 실패로 센다
        if not all(_hit(s) for s in shown): return False
    return True

def finish(bad,skip=0):
    tail=' · 건너뜀(Bybit 막힘) %d건 — 통과로도 실패로도 세지 않음'%skip if skip else ''
    print('실패 %d → %s%s'%(bad,'전체 통과' if bad==0 else '있음',tail),flush=True)
    sys.exit(1 if bad else 0)
