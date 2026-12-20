# 루트의 모든 html 이 읽는 js·css 주소에 ?v=<파일 내용 해시 8자리> 를 붙이거나 맞춘다. 사용: python3 test/stamp.py [--check]
# 파일 내용이 바뀌면 해시가 바뀌어 브라우저가 옛 파일을 쓰지 못한다. (커밋 번호는 커밋 뒤에야 알 수 있어 내용 해시를 쓴다)
import re,sys,hashlib,os,glob
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));bad=[];n=0;chg=[]
def h(n):return hashlib.sha1(open(os.path.join(root,n),'rb').read()).hexdigest()[:8]
def fix(m):
    n=m.group(2);v=h(n)
    if m.group(3)!=v:bad.append(n)
    return f'{m.group(1)}{n}?v={v}"'
# lux_*.js·lux_*.css 와 tools/ 밑 js 를 모두 다룬다.
# tools/ 를 넣은 까닭: admin.html 의 학습기가 tools/tuner.js·replay.js·ab_trail.js 를 읽는데
# ?v= 가 없으면 고쳐 올려도 브라우저가 캐시의 옛 파일을 그대로 쓴다.
PAT=r'((?:src|href)=")((?:lux_[A-Za-z0-9_.]+|tools/[A-Za-z0-9_.]+)\.(?:js|css))(?:\?v=([0-9a-f]+))?"'
for f in sorted(glob.glob(os.path.join(root,'*.html'))):
    s=open(f,encoding='utf-8').read();b0=len(bad)
    t=re.sub(PAT,fix,s);n+=len(re.findall(PAT,s))
    if len(bad)>b0:chg.append((os.path.basename(f),t,f))
    elif t!=s:chg.append((os.path.basename(f),t,f))
if '--check' in sys.argv:
    print('주소 %d개, 해시 어긋남 %d개 %s'%(n,len(bad),bad));print('실패 %d → %s'%(len(bad),'전체 통과' if not bad else '있음'));sys.exit(1 if bad else 0)
for name,t,f in chg:open(f,'w',encoding='utf-8').write(t)
print('주소 %d개에 버전 표시, 바뀐 것 %d개 %s, 고친 html %s'%(n,len(bad),bad,[c[0] for c in chg]))
