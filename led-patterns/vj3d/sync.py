# 음원 → 프레임별 타임라인·주파수: python3 sync.py <cue.json> <음원.wav> <출력접두사>
import sys,json,numpy as np,librosa,scipy.signal as ss,bisect
cue=json.load(open(sys.argv[1]));y,sr=librosa.load(sys.argv[2],sr=22050);out=sys.argv[3];FPS=30;T=60/cue['bpm'];b0=cue['beat0'];dur=len(y)/sr;N=int(np.ceil(dur*FPS));t=np.arange(N)/FPS
def env(a,b):
    q=ss.sosfiltfilt(ss.butter(4,[a,b],'band',fs=sr,output='sos'),y);return np.sqrt(np.convolve(q*q,np.ones(220)/220,'same'))
E=env(35,120)
at=lambda e,a,b:e[max(0,int(a*sr)):max(1,int(b*sr))].max(initial=0)
# 킥: 박자 격자 위에서 실제 저역 에너지가 있을 때만
k0=int(np.floor(-b0/T));beats=[b0+k*T for k in range(k0,int((dur-b0)/T)+1)if b0+k*T>=0]
ref=np.percentile([at(E,b,b+.12)for b in beats],70);p=np.zeros(N)
for b in beats:
    if b<cue.get('kick_from',0):continue
    a=min(1,at(E,b,b+.12)/ref);a=0 if a<.45 else a;q=t-b;i=(q>=-.017)&(q<T);p[i]=np.maximum(p[i],a*np.exp(-3.2*np.maximum(q[i],0)/T))
time=lambda v:b0+float(v[1:])*4*T if isinstance(v,str)else float(v)   # "b41.5" = 41.5마디
f=np.zeros(N);g=np.ones(N);z=np.ones(N)
for h in cue['hits']:
    a,s=time(h[0]),h[1];q=t-a;i=q>=-.017;q=np.maximum(q[i],0);f[i]=np.maximum(f[i],s*np.exp(-q/.13));z[i]=np.maximum(z[i],1+.09*s*np.exp(-q/.18))
G=[(time(a),v)for a,v in cue['gain']];g=np.interp(t,[a for a,_ in G],[v for _,v in G])
C=[(time(c[0]),*c[1:])for c in cue['scenes']];st=[c[0]for c in C];L=[]
def lay(k,x):
    a,sc,sh,sd,sp,_=C[k];return f'{sc} {sh} {sd} {((x-b0)/T/16*sp)%1:.6f}'
for n in range(N):
    k=max(0,bisect.bisect_right(st,t[n]+.017)-1);fd=C[k][5];w=min(1,(t[n]-C[k][0]+.017)/fd)if fd and k else 1;j=max(0,k-1)
    L.append(f'{lay(k,t[n])} {np.sin(w*np.pi/2):.4f} {lay(j,t[n])} {np.cos(w*np.pi/2)if w<1 else 0:.4f} {p[n]:.4f} {g[n]*(1+.9*f[n]):.4f} {.16*f[n]*min(1,g[n]):.4f} {z[n]:.4f}')
open(out+'.txt','w').write('\n'.join(L)+'\n')
S=np.abs(librosa.stft(y,n_fft=4096,hop_length=735//1))[:, :N];fq=librosa.fft_frequencies(sr=sr,n_fft=4096);ed=np.geomspace(40,9000,49);Q=np.array([S[(fq>=a)&(fq<max(b,a+6))].max(0)for a,b in zip(ed,ed[1:])]);Q=np.pad(Q,((0,0),(0,max(0,N-Q.shape[1]))));Q=librosa.amplitude_to_db(Q,ref=1)
hi=np.percentile(Q,97,axis=1,keepdims=True);Q=np.clip((Q-hi+26)/28,0,1)**1.6
for n in range(1,N):Q[:,n]=np.maximum(Q[:,n],Q[:,n-1]*.80)
Q.T.astype('f4').tofile(out+'.eq');np.savez(out+'.npz',p=p,g=g,f=f);print(N,'프레임, 킥',int((np.diff((p>.3).astype(int))>0).sum()))
