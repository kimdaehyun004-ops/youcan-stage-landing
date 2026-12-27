# 110개 루프의 이음새·0.5초 밝기폭 검사: python3 check3d.py <vj> <shapes> <bpm,bpm,...>
import sys,subprocess,numpy as np
from concurrent.futures import ThreadPoolExecutor
vj,sh,bp=sys.argv[1:];bp=[float(x)for x in bp.split(',')];W,H=304,112
def run(l):
    a=l.split();n=round(16*60/bp[int(a[0])-1]*15);c=[vj,a[2],f'{sh}/{a[3]}.bin',*a[4:8],'16',str(n),a[8],str(W),str(H)]
    f=lambda x:np.frombuffer(subprocess.run(x,capture_output=True).stdout,'u1').reshape(-1,H,W,3).astype('f4')
    v=f(c);e=f(c+['1.0'])[0];s=abs(e-v[0]).mean();d=abs(np.diff(v,axis=0)).mean((1,2,3));w=abs(v[-1]-v[0]).mean();L=((v/255)**2.2@np.array([.2126,.7152,.0722],'f4'));m=L.mean((1,2));sw=max(np.ptp(m[i:i+8])for i in range(len(m)-7))
    return a[0]+'-'+a[1],a[2],s,w,d.max(),m.mean(),sw
P=subprocess.run(['python3',__file__.replace('check3d','plan')],capture_output=True,text=True).stdout.strip().split('\n')
R=list(ThreadPoolExecutor(4).map(run,P));print(len(R),'이음새 최대차(0-255)',max(R,key=lambda r:r[2])[:3],'| 0.5초 밝기폭 최대',max(R,key=lambda r:r[6]))
for r in R:
    if r[2]>.5 or r[3]>r[4]*1.3 or r[6]>.1 or r[5]>.45:print('주의',*[x if isinstance(x,str)else round(float(x),3)for x in r])
