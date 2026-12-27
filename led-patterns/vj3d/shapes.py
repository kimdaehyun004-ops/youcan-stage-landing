# 상징 모양을 점 좌표(float32 x,y)로 만든다: python3 shapes.py <출력폴더>
import sys,os,math,numpy as np
from PIL import Image,ImageDraw
out=sys.argv[1];os.makedirs(out,exist_ok=True);N=800
def P(f):return[((x+1.1)/2.2*N,(1.1-y)/2.2*N)for x,y in f]
def mk(fn):
    im=Image.new('L',(N,N));d=ImageDraw.Draw(im);fn(d);return np.array(im)>127
def box(d,x,y,r,f=255):a=P([(x-r,y+r),(x+r,y-r)]);d.ellipse([*a[0],*a[1]],fill=f)
def pol(d,p,f=255):d.polygon(P(p),fill=f)
def ln(d,p,w,f=255):
    d.line(P(p),fill=f,width=int(w*N/2.2),joint='curve')
    for q in(p[0],p[-1]):box(d,*q,w/2,f)
A=[i/200*2*math.pi for i in range(201)]
def heart(d):pol(d,[(16*math.sin(t)**3/17,(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t)+2)/17)for t in A])
def star(d,n=5,r=.42):pol(d,[((r if i%2 else 1)*math.sin(i*math.pi/n),(r if i%2 else 1)*math.cos(i*math.pi/n))for i in range(2*n)])
def note(d):
    box(d,-.6,-.68,.27);box(d,.5,-.5,.27);ln(d,[(-.37,-.66),(-.37,.62)],.08);ln(d,[(.73,-.48),(.73,.8)],.08);pol(d,[(-.41,.68),(.77,.88),(.77,.6),(-.41,.4)])
def clef(d):
    c=[(.05,-.95),(-.12,-.95),(-.2,-.82),(-.08,-.72)];ln(d,c,.09);ln(d,[(.05,-.95),(.14,-.8),(.0,.35),(-.02,.7),(.1,.98),(.22,.72),(.12,.45),(-.32,.08),(-.44,-.22),(-.3,-.5),(.02,-.6),(.34,-.48),(.42,-.2),(.26,.04),(.02,.06),(-.14,-.1),(-.1,-.3),(.02,-.36)],.085)
def snow(d):
    for k in range(6):
        a=k*math.pi/3;R=lambda x,y:(x*math.cos(a)-y*math.sin(a),x*math.sin(a)+y*math.cos(a));ln(d,[R(0,0),R(1,0)],.07)
        for x,l in((.42,.3),(.7,.24)):
            for s in(-1,1):ln(d,[R(x,0),R(x+l*.6,s*l*.8)],.06)
def petal(d):pol(d,[(.62*math.sin(t)*(1-.25*math.cos(t)),.95*math.cos(t)-(.18 if abs(t%(2*math.pi))<.12 else 0))for t in A])
def leaf(d):pol(d,[(.03,-1),(.06,-.55),(.55,-.62),(.46,-.42),(.95,-.05),(.78,.05),(.88,.36),(.55,.3),(.48,.45),(.2,.18),(.32,.75),(.15,.66),(0,1)]+[(-x,y)for x,y in[(0,1),(.15,.66),(.32,.75),(.2,.18),(.48,.45),(.55,.3),(.88,.36),(.78,.05),(.95,-.05),(.46,-.42),(.55,-.62),(.06,-.55),(.03,-1)]])
def rose(d):
    for i,r in enumerate([1,.8,.6,.4,.22]):
        pol(d,[((r+.07*r*math.sin(5*t+i*1.3))*math.cos(t),(r+.07*r*math.sin(5*t+i*1.3))*math.sin(t))for t in A]);
        q=r-.075;pol(d,[((q+.07*r*math.sin(5*t+i*1.3))*math.cos(t),(q+.07*r*math.sin(5*t+i*1.3))*math.sin(t))for t in A],0)
def door(d):
    pol(d,[(-.6,-1),(-.6,.4)]+[(.6*math.cos(t),.4+.6*math.sin(t))for t in[math.pi*(1-i/40)for i in range(41)]]+[(.6,-1)]);pol(d,[(-.48,-.9),(-.48,.4)]+[(.48*math.cos(t),.4+.48*math.sin(t))for t in[math.pi*(1-i/40)for i in range(41)]]+[(.48,-.9)],0);ln(d,[(0,-.95),(0,.85)],.05)
    for s in(-1,1):box(d,s*.1,-.15,.055)
def crown(d):
    pol(d,[(-.85,-.55),(-1,.45),(-.48,.0),(0,.8),(.48,.0),(1,.45),(.85,-.55)]);[box(d,x,y,.11)for x,y in((-1,.5),(0,.86),(1,.5))];pol(d,[(-.85,-.32),(.85,-.32),(.85,-.38),(-.85,-.38)],0)
def moon(d):box(d,0,0,.95);box(d,.42,.18,.78,0)
def drop(d):pol(d,[(.62*math.sin(t)*math.sin(t/2)**1.5,.98*math.cos(t))for t in A])
def lamp(d):
    pol(d,[(-.5,-.72),(-.62,.3),(.62,.3),(.5,-.72)]);pol(d,[(-.36,-.6),(-.46,.2),(.46,.2),(.36,-.6)],0);pol(d,[(-.7,.3),(0,.8),(.7,.3)]);pol(d,[(-.6,-.72),(.6,-.72),(.6,-.88),(-.6,-.88)]);box(d,0,-.28,.17);pol(d,[(-.15,-.2),(0,.12),(.15,-.2)]);ln(d,[(0,.8),(0,.95)],.08)
def bang(d):star(d,11,.62);pol(d,[(-.16,.52),(.16,.52),(.09,-.12),(-.09,-.12)],0);box(d,0,-.33,.12,0)
def apt(d):
    pol(d,[(-.95,-1),(-.95,.5),(-.35,.5),(-.35,.95),(.35,.95),(.35,.2),(.95,.2),(.95,-1)])
    for i in range(6):
        for j in range(6):
            x,y=-.84+i*.3,-.86+j*.3
            pol(d,[(x,y),(x+.17,y),(x+.17,y+.17),(x,y+.17)],0)
def bolt(d):pol(d,[(.2,1),(-.62,-.12),(-.08,-.12),(-.25,-1),(.62,.2),(.06,.2),(.42,1)])
def broken(d):heart(d);ln(d,[(.02,.9),(-.14,.42),(.16,.16),(-.12,-.14),(.1,-.42),(0,-1)],.1,0)
def arrow(d):
    for x in(-.75,-.1,.55):pol(d,[(x-.25,.9),(x+.05,.9),(x+.5,0),(x+.05,-.9),(x-.25,-.9),(x+.2,0)])
def circle(d):box(d,0,0,1);box(d,0,0,.8,0);box(d,0,0,.35)
def diamond(d):
    pol(d,[(-.95,.3),(-.55,.75),(.55,.75),(.95,.3),(0,-.9)]);[ln(d,l,.045,0)for l in([(-.95,.3),(.95,.3)],[(-.4,.3),(0,-.9)],[(.4,.3),(0,-.9)],[(-.55,.75),(-.4,.3),(0,.75),(.4,.3),(.55,.75)])]
def tree(d):[pol(d,[(0,1-i*.42),(.42+i*.17,.3-i*.42),(-.42-i*.17,.3-i*.42)])for i in range(3)];pol(d,[(-.1,-.5),(.1,-.5),(.1,-1),(-.1,-1)])
def flower(d):
    for k in range(5):
        a=k*2*math.pi/5+math.pi/2;box(d,.55*math.cos(a),.55*math.sin(a),.4)
    box(d,0,0,.2,0);box(d,0,0,.12)
rng=np.random.default_rng(3)
for k,f in list(globals().items()):
    if callable(f)and k in'heart star note clef snow petal leaf rose door crown moon drop lamp bang apt bolt broken arrow circle diamond tree flower'.split():
        m=mk(f);e=m&~(np.roll(m,9,0)&np.roll(m,-9,0)&np.roll(m,9,1)&np.roll(m,-9,1))
        ys,xs=np.nonzero(e);i=rng.integers(0,len(xs),5200);ys2,xs2=np.nonzero(m);j=rng.integers(0,len(xs2),2800)
        if k in('petal','leaf'):i,j=i[:900],rng.integers(0,len(xs2),7100)
        X=np.r_[xs[i],xs2[j]]+rng.random(len(i)+len(j));Y=np.r_[ys[i],ys2[j]]+rng.random(len(i)+len(j));q=np.c_[X/N*2.2-1.1,1.1-Y/N*2.2].astype('f4');rng.shuffle(q);q.tofile(f'{out}/{k}.bin')
