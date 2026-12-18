# bot.html 의 js·css 주소에 ?v=<파일 내용 해시 8자리> 를 붙이거나 맞춘다. 사용: python3 test/stamp.py [--check]
# 파일 내용이 바뀌면 해시가 바뀌어 브라우저가 옛 파일을 쓰지 못한다. (커밋 번호는 커밋 뒤에야 알 수 있어 내용 해시를 쓴다)
import re,sys,hashlib,os
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));f=os.path.join(root,'bot.html')
s=open(f,encoding='utf-8').read();bad=[]
def h(n):return hashlib.sha1(open(os.path.join(root,n),'rb').read()).hexdigest()[:8]
def fix(m):
    n=m.group(2);v=h(n)
    if m.group(3)!=v:bad.append(n)
    return f'{m.group(1)}{n}?v={v}"'
t=re.sub(r'((?:src|href)=")(lux_[A-Za-z0-9_.]+\.(?:js|css))(?:\?v=([0-9a-f]+))?"',lambda m:fix(m) ,s)
n=len(re.findall(r'(?:src|href)="lux_[A-Za-z0-9_.]+\.(?:js|css)',s))
if '--check' in sys.argv:
    print('주소 %d개, 해시 어긋남 %d개 %s'%(n,len(bad),bad));print('실패 %d → %s'%(len(bad),'전체 통과' if not bad else '있음'));sys.exit(1 if bad else 0)
open(f,'w',encoding='utf-8').write(t);print('주소 %d개에 버전 표시, 바뀐 것 %d개 %s'%(n,len(bad),bad))
