# python3 render.py <vj> <shapes> <출력폴더> [동시작업수] — ../setlist.js 의 팀·곡·BPM으로 본편과 미리보기를 함께 만든다
import sys,subprocess,json,os,re,time
from concurrent.futures import ThreadPoolExecutor
vj,sh,out=sys.argv[1:4];J=int(sys.argv[4])if len(sys.argv)>4 else 4;W,H,FPS=2432,896,30;D=os.path.dirname(os.path.abspath(__file__))
S=json.loads(subprocess.run(['node','-e','globalThis.LED={};require(process.argv[1]);console.log(JSON.stringify(LED.SONGS))',D+'/../setlist.js'],capture_output=True,text=True,check=True).stdout)
KO=dict(eqwall='LED이퀄라이저',tiles='조명타일',dotrays='점조명벽',symbol='글리터오브제',stagedots='공간점조명',bars='빛기둥',flood='플러드라이트',bokeh='보케',squares='사각터널',wavefloor='입자파도',mirror='빛의회랑',bulbs='전구벽',silk='빛의실크',rain='빛비',beams='무빙빔',warp='워프',galaxy='은하',ball='미러볼',city='밤도시',fall='흩날림',corona='일식')
os.makedirs(out+'/full',exist_ok=True);os.makedirs(out+'/pv',exist_ok=True)
def run(l):
    a=l.split();i,j=int(a[0])-1,a[1];s=S[i];k=[q['i']for q in S if q['team']==s['team']].index(i)+1;t=re.sub(r'[^\w]','',s['title']);n=round(16*60/s['bpm']*FPS)
    f=f"{out}/full/{s['team']}_{k:02d}_{t}_{j}_{KO[a[2]]}_{s['bpm']}BPM.mp4";pv=f'{out}/pv/{i+1:02d}-{j}'
    m=dict(song=i,n=int(j),name=KO[a[2]],file=os.path.basename(f),sec=round(n/FPS,1))
    if os.path.exists(f):return m
    p=subprocess.Popen([vj,a[2],f'{sh}/{a[3]}.bin',*a[4:8],'16',str(n),a[8],str(W),str(H)],stdout=subprocess.PIPE)
    c=['-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-pix_fmt','yuv420p','-movflags','+faststart']
    r=subprocess.run(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-filter_complex','[0]split[a][b];[a]scale=out_color_matrix=bt709:out_range=tv[x];[b]scale=608:224:out_color_matrix=bt709:out_range=tv,split[y][z]','-map','[x]','-c:v','libx264','-threads','1','-preset','veryfast','-crf','19','-maxrate','14M','-bufsize','28M',*c,f+'.tmp.mp4','-map','[y]','-c:v','libx264','-threads','1','-preset','veryfast','-crf','29','-maxrate','700k','-bufsize','1400k',*c,pv+'.mp4','-map','[z]','-frames:v','1','-q:v','5',pv+'.jpg'],stdin=p.stdout)
    p.stdout.close()
    if p.wait()or r.returncode:raise RuntimeError(l)
    os.rename(f+'.tmp.mp4',f);print(os.path.basename(f),round(os.path.getsize(f)/1e6,1),'MB',flush=True);return m
P=subprocess.run(['python3',D+'/plan.py'],capture_output=True,text=True,check=True).stdout.strip().split('\n')
json.dump(list(ThreadPoolExecutor(J).map(run,P)),open(out+'/manifest.json','w'),ensure_ascii=False)
