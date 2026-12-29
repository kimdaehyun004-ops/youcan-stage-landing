# 음원 → 60fps 음악 특징(.feat)과 음/타격 이벤트(.ev): python3 feat.py 음원.wav 출력접두사 [kick]
import sys,numpy as np,librosa,scipy.signal as ss
y,sr=librosa.load(sys.argv[1],sr=22050);out=sys.argv[2];N=int(np.ceil(len(y)/sr*60));t=np.arange(N)/60
r=librosa.feature.rms(y=y,frame_length=2048,hop_length=256)[0];rt=np.arange(len(r))*256/sr;R=np.interp(t,rt,r)
o=librosa.onset.onset_strength(y=y,sr=sr,hop_length=256);ref=np.percentile(R,97);R=np.clip(R/ref,0,1.2)
def fol(x,a,b):
    z=np.zeros(len(x));v=0
    for i,q in enumerate(x):v+=(q-v)*(a if q>v else b);z[i]=v
    return z
E=np.clip(ss.savgol_filter(fol(R,.03,.010),61,2),0,1)
src=o
if len(sys.argv)>3:
    q=ss.sosfiltfilt(ss.butter(4,[35,130],'band',fs=sr,output='sos'),y);k=librosa.feature.rms(y=q,frame_length=1024,hop_length=256)[0];src=np.maximum(0,np.diff(k,prepend=0,n=1))[:len(o)]
pk=ss.find_peaks(src,height=np.percentile(src[src>0],99 if len(sys.argv)>3 else 90),distance=int((.35 if len(sys.argv)>3 else .12)*sr/256))[0]
C=np.abs(librosa.cqt(y,sr=sr,hop_length=256,fmin=librosa.note_to_hz('C2'),n_bins=72));ev=[]
for i in pk:
    c=C[:,min(i+3,C.shape[1]-1)]**2;ev.append((i*256/sr,min(1,src[i]/np.percentile(src[pk],90)),float((c*np.arange(72)).sum()/(c.sum()+1e-9)/71)))
p=np.array([e[2]for e in ev]);lo,hi=np.percentile(p,[5,95]);ev=[(a,b,float(np.clip((c-lo)/(hi-lo),0,1)))for a,b,c in ev]
O=np.zeros(N)
for a,b,_ in ev:
    i=int(round(a*60));n=np.arange(max(0,N-i));O[i:]=np.maximum(O[i:],b*np.exp(-n/14))
np.stack([E,R,O,np.cumsum(E)/60],1).astype('f4').tofile(out+'.feat');open(out+'.ev','w').write(''.join('%.4f %.3f %.3f\n'%e for e in ev));print(out,N,len(ev),'이벤트')
