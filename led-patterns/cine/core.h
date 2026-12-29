// 시네마틱 렌더러 공통부: HDR 버퍼, 실사형 꽃잎/가지/선/미세입자, 노이즈, 블룸, 필름 톤매핑
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <cstring>
#include <vector>
#include <string>
#include <algorithm>
#include <functional>
using namespace std;typedef float F;const F PI=3.14159265f,T2=2*PI;
struct V{F x,y,z;};typedef V C;
static inline V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};}static inline V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};}static inline V operator*(V a,F s){return{a.x*s,a.y*s,a.z*s};}static inline V operator*(V a,V b){return{a.x*b.x,a.y*b.y,a.z*b.z};}
static inline F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}static inline V cross(V a,V b){return{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static inline F len(V a){return sqrtf(dot(a,a));}static inline V nrm(V a){return a*(1/(len(a)+1e-9f));}
static inline F fr(F x){return x-floorf(x);}static inline F cl(F x,F a=0,F b=1){return x<a?a:x>b?b:x;}static inline F ss(F a,F b,F x){x=cl((x-a)/(b-a));return x*x*(3-2*x);}static inline F mx(F a,F b,F t){return a+(b-a)*t;}static inline V mx(V a,V b,F t){return a+(b-a)*t;}
static inline F h(int n){unsigned x=(unsigned)n*374761393u+668265263u;x=(x^(x>>13))*1274126177u;x^=x>>16;x*=2246822519u;x^=x>>13;return(x&0xffffff)/16777216.f;}
static V rotY(V p,F a){F c=cosf(a),s=sinf(a);return{c*p.x+s*p.z,p.y,-s*p.x+c*p.z};}static V rotX(V p,F a){F c=cosf(a),s=sinf(a);return{p.x,c*p.y-s*p.z,s*p.y+c*p.z};}static V rotZ(V p,F a){F c=cosf(a),s=sinf(a);return{c*p.x-s*p.y,s*p.x+c*p.y,p.z};}
static int W,H;static vector<F>B;static F tm;
// ── 노이즈 ──
static const int NT=1024;static vector<F>N2;
static F g2(int x,int y,int s,F dx,F dy){F a=h(x*7919+y*104729+s*31)*T2;return cosf(a)*dx+sinf(a)*dy;}
static F perl(F x,F y,int p,int s){int i=floorf(x),j=floorf(y);F u=x-i,v=y-j,a=u*u*u*(u*(u*6-15)+10),b=v*v*v*(v*(v*6-15)+10);auto w=[&](int k){return((k%p)+p)%p;};return mx(mx(g2(w(i),w(j),s,u,v),g2(w(i+1),w(j),s,u-1,v),a),mx(g2(w(i),w(j+1),s,u,v-1),g2(w(i+1),w(j+1),s,u-1,v-1),a),b);}
static F tx(F u,F v){u=fr(u)*NT;v=fr(v)*NT;int i=u,j=v;F a=u-i,b=v-j;i&=NT-1;j&=NT-1;int I=(i+1)&(NT-1),J=(j+1)&(NT-1);return mx(mx(N2[j*NT+i],N2[j*NT+I],a),mx(N2[J*NT+i],N2[J*NT+I],a),b);}
static const int CG=48;static vector<V>CU;
static F g3(int x,int y,int z,int s,F a,F b,F c){int n=x*7919+y*104729+z*1299709+s*911;F u=h(n)*2-1,p=h(n+77)*T2,q=sqrtf(1-u*u);return a*q*cosf(p)+b*q*sinf(p)+c*u;}
static F perl3(F x,F y,F z,int p,int s){int i=x,j=y,k=z;F u=x-i,v=y-j,w=z-k;auto f=[](F t){return t*t*t*(t*(t*6-15)+10);};F r=0;for(int q=0;q<8;q++){int a=q&1,b=q>>1&1,c=q>>2&1;r+=(a?f(u):1-f(u))*(b?f(v):1-f(v))*(c?f(w):1-f(w))*g3((i+a)%p,(j+b)%p,(k+c)%p,s,u-a,v-b,w-c);}return r;}
static V cu(V p){p={fr(p.x)*CG,fr(p.y)*CG,fr(p.z)*CG};int i=p.x,j=p.y,k=p.z;F a=p.x-i,b=p.y-j,c=p.z-k;i%=CG;j%=CG;k%=CG;int I=(i+1)%CG,J=(j+1)%CG,K=(k+1)%CG;auto g=[&](int x,int y,int z){return CU[(z*CG+y)*CG+x];};return mx(mx(mx(g(i,j,k),g(I,j,k),a),mx(g(i,J,k),g(I,J,k),a),b),mx(mx(g(i,j,K),g(I,j,K),a),mx(g(i,J,K),g(I,J,K),a),b),c);}
static F WT[3][257];
static void initc(){N2.resize(NT*NT);for(int j=0;j<NT;j++)for(int i=0;i<NT;i++){F s=0,a=.5f;int p=4;for(int o=0;o<7;o++,p*=2,a*=.52f)s+=a*perl(i*p/(F)NT,j*p/(F)NT,p,o);N2[j*NT+i]=cl(.5f+s*1.05f);}
 vector<V>P(CG*CG*CG);auto id=[&](int x,int y,int z){return(((z+CG)%CG)*CG+(y+CG)%CG)*CG+(x+CG)%CG;};for(int k=0;k<CG;k++)for(int j=0;j<CG;j++)for(int i=0;i<CG;i++){F v[3];for(int s=0;s<3;s++)v[s]=perl3(i*4.f/CG,j*4.f/CG,k*4.f/CG,4,s)+.4f*perl3(i*8.f/CG,j*8.f/CG,k*8.f/CG,8,s+5);P[id(i,j,k)]={v[0],v[1],v[2]};}
 CU.resize(P.size());F m=0;for(int k=0;k<CG;k++)for(int j=0;j<CG;j++)for(int i=0;i<CG;i++){V dx=P[id(i+1,j,k)]-P[id(i-1,j,k)],dy=P[id(i,j+1,k)]-P[id(i,j-1,k)],dz=P[id(i,j,k+1)]-P[id(i,j,k-1)];V c={dy.z-dz.y,dz.x-dx.z,dx.y-dy.x};CU[id(i,j,k)]=c;m+=dot(c,c);}m=1/sqrtf(m/CU.size());for(auto&c:CU)c=c*m;
 for(int i=0;i<=256;i++){F q=i/256.f;WT[0][i]=.80f*powf(max(0.f,sinf(PI*powf(q,.80f))),.62f)*(.35f+.65f*ss(0,.45f,q));WT[1][i]=.98f*powf(max(0.f,sinf(PI*powf(q,1.25f))),.55f)*(.22f+.78f*ss(0,.6f,q));WT[2][i]=.9f*sinf(PI*q);}}
// ── 카메라 ──
static V eye;static F yaw,pit,foc;struct Pj{F x,y,z,s;};
static V vw(V p){p=p-eye;p=rotY(p,-yaw);return rotX(p,pit);}static Pj pj(V p){V q=vw(p);F z=max(q.z,1e-3f),s=foc*H/z;return{W*.5f+q.x*s,H*.5f-q.y*s,q.z,s};}
// ── 그리기 ──
static inline void add(F x,F y,C c){x-=.5f;y-=.5f;int i=floorf(x),j=floorf(y);if(i<0||j<0||i>=W-1||j>=H-1)return;F a=x-i,b=y-j;F*o=&B[(j*W+i)*3],*q=o+W*3;F w0=(1-a)*(1-b),w1=a*(1-b),w2=(1-a)*b,w3=a*b;o[0]+=c.x*w0;o[1]+=c.y*w0;o[2]+=c.z*w0;o[3]+=c.x*w1;o[4]+=c.y*w1;o[5]+=c.z*w1;q[0]+=c.x*w2;q[1]+=c.y*w2;q[2]+=c.z*w2;q[3]+=c.x*w3;q[4]+=c.y*w3;q[5]+=c.z*w3;}
static inline void ov(F*o,C c,F a){o[0]+=(c.x-o[0])*a;o[1]+=(c.y-o[1])*a;o[2]+=(c.z-o[2])*a;}
static void glow(F x,F y,F r,C c,F pw=2){int x0=max(0,(int)(x-r)),x1=min(W-1,(int)(x+r)+1),y0=max(0,(int)(y-r)),y1=min(H-1,(int)(y+r)+1);F k=1/(r*r);for(int j=y0;j<=y1;j++){F*o=&B[(j*W+x0)*3];for(int i=x0;i<=x1;i++,o+=3){F q=1-((i+.5f-x)*(i+.5f-x)+(j+.5f-y)*(j+.5f-y))*k;if(q<=0)continue;F e=q*q;if(pw>2)e*=e*q;o[0]+=c.x*e;o[1]+=c.y*e;o[2]+=c.z*e;}}}
static void spark(F x,F y,F r,C c){if(r<1.1f){add(x,y,c*(r*r*2.2f+.15f));return;}glow(x,y,r*2.2f,c);}
// 굵기가 변하는 선. a>=0 이면 덮어그리기(불투명), 음영은 원기둥처럼
static void limb(F x0,F y0,F r0,F x1,F y1,F r1,C c0,C c1,F al,F lx=0,F ly=0,C rim={0,0,0}){F R=max(r0,r1)+1;int a=max(0,(int)(min(x0,x1)-R)),b=min(W-1,(int)(max(x0,x1)+R)+1),e=max(0,(int)(min(y0,y1)-R)),f=min(H-1,(int)(max(y0,y1)+R)+1);F dx=x1-x0,dy=y1-y0,L2=dx*dx+dy*dy+1e-6f,il=1/L2,L=sqrtf(L2),nx=-dy/L,ny=dx/L;for(int j=e;j<=f;j++){int A=a,Z=b;if(fabsf(dy)>.5f){F q0=cl((j+.5f-R-y0)/dy),q1=cl((j+.5f+R-y0)/dy);F X0=x0+dx*min(q0,q1),X1=x0+dx*max(q0,q1);F g=R*sqrtf(1+dx*dx/(dy*dy));g=min(g,L+R);A=max(a,(int)(min(X0,X1)-g));Z=min(b,(int)(max(X0,X1)+g)+1);}F*o=&B[(j*W+A)*3];for(int i=A;i<=Z;i++,o+=3){F px=i+.5f-x0,py=j+.5f-y0,t=cl((px*dx+py*dy)*il),X=px-t*dx,Y=py-t*dy,r=r0+(r1-r0)*t,d=sqrtf(X*X+Y*Y);F rr=max(r,.5f),cv=cl(rr-d+.5f)*min(1.f,r*2);if(cv<=0)continue;C c=mx(c0,c1,t);if(rim.x+rim.y+rim.z>0){F s=(X*nx+Y*ny)/rr,k=s*(nx*lx+ny*ly);c=c*(.55f+.45f*sqrtf(max(0.f,1-s*s)))+rim*(max(0.f,k)*max(0.f,k));}if(al<0){o[0]+=c.x*cv;o[1]+=c.y*cv;o[2]+=c.z*cv;}else ov(o,c,cv*al);}}}
// 실제 곡면처럼 빛을 받는 꽃잎: 앞면 반사 + 뒷면 투과광 + 잎맥
static V Ld={-.5f,.7f,.5f};static C Lc={1,1,1},Am={.2f,.2f,.2f};
static void petal(V c,V ax,V ay,C base,C tip,int ty,F curl,F soft=1,F al=1,F lum=1){V q=vw(c);if(q.z<.25f)return;Pj p=pj(c),px=pj(c+ax),py=pj(c+ay);F ux=px.x-p.x,uy=px.y-p.y,vx=py.x-p.x,vy=py.y-p.y,lu=hypotf(ux,uy),lv=hypotf(vx,vy);if(lu+lv<.3f)return;F ex=fabsf(ux)+fabsf(vx)+soft,ey=fabsf(uy)+fabsf(vy)+soft;if(p.x+ex<0||p.x-ex>W||p.y+ey<0||p.y-ey>H)return;V n=nrm(cross(ax,ay)),a1=nrm(ax),a2=nrm(ay);F d0=dot(n,Ld),d1=dot(a1,Ld)*curl,d2=dot(a2,Ld)*curl*.7f;
 auto lit=[&](F d){return d>0?d:-d*.8f;};F det=ux*vy-uy*vx;if(lu<1.6f&&lv<1.6f){F ar=min(1.f,(fabsf(det)*2.1f+.12f))*al;C k=mx(base,tip,.6f)*(Am+Lc*lit(d0))*lum;int i=p.x,j=p.y;if(i>=0&&j>=0&&i<W-1&&j<H-1){F a=fr(p.x),b=fr(p.y);ov(&B[(j*W+i)*3],k,ar*(1-a)*(1-b));ov(&B[(j*W+i+1)*3],k,ar*a*(1-b));ov(&B[((j+1)*W+i)*3],k,ar*(1-a)*b);ov(&B[((j+1)*W+i+1)*3],k,ar*a*b);}return;}
 F mn=.9f*max(1.f,max(lu,lv))*.9f;if(fabsf(det)<mn){// 옆에서 본 얇은 꽃잎
  if(lu<lv){F k=mn/max(lv,1e-3f);F sg=det<0?-1:1;ux=vy/lv*k*sg;uy=-vx/lv*k*sg;}else{F k=mn/max(lu,1e-3f);F sg=det<0?-1:1;vx=-uy/lu*k*sg;vy=ux/lu*k*sg;}det=ux*vy-uy*vx;lu=hypotf(ux,uy);if(fabsf(det)<1e-3f)return;}
 F id=1/det;int x0=max(0,(int)(p.x-ex)),x1=min(W-1,(int)(p.x+ex)+1),y0=max(0,(int)(p.y-ey)),y1=min(H-1,(int)(p.y+ey)+1);F ew=max(.6f,fabsf(det)/max(lv,1e-3f))/soft;const F*w=WT[ty];
 for(int j=y0;j<=y1;j++){F*o=&B[(j*W+x0)*3];F Y=j+.5f-p.y;for(int i=x0;i<=x1;i++,o+=3){F X=i+.5f-p.x,s=(X*vy-Y*vx)*id,t=(Y*ux-X*uy)*id;if(s<-1.1f||s>1.1f||t<-1||t>1)continue;F q=(t+1)*.5f,qn=ty==0?q+.11f*max(0.f,1-s*s*26):ty==1?q+.035f*(1-cosf(s*17))*q*q:q;if(qn>=1)continue;F a=(w[(int)(qn*256)]-fabsf(s))*ew+.5f;if(a<=0)continue;a=min(a,1.f)*al;F d=d0+s*d1+t*d2,L=lit(d);F sv=s/(.35f+q),vn=1-.10f*powf(.5f+.5f*cosf(sv*34),4)*(1-q*.6f)-(ty==0?.10f*max(0.f,1-fabsf(s)*22):0);C k=mx(base,tip,cl(q*1.5f-.12f));F ao=(.62f+.38f*cl(q*1.8f))*vn*lum;ov(o,{k.x*(Am.x+Lc.x*L)*ao,k.y*(Am.y+Lc.y*L)*ao,k.z*(Am.z+Lc.z*L)*ao},a);}}}
// 1/4 해상도로 계산해 부드럽게 늘리는 배경
static void bg(function<C(F,F)>f){int w=W/6+2,hh=H/6+2;static vector<C>g;g.resize(w*hh);for(int j=0;j<hh;j++)for(int i=0;i<w;i++)g[j*w+i]=f(i*6.f/W,j*6.f/H);for(int j=0;j<H;j++){int J=j/6;F b=(j%6)/6.f;F*o=&B[j*W*3];for(int i=0;i<W;i++,o+=3){int I=i/6;F a=(i%6)/6.f;C c=mx(mx(g[J*w+I],g[J*w+I+1],a),mx(g[J*w+w+I],g[J*w+w+I+1],a),b);o[0]+=c.x;o[1]+=c.y;o[2]+=c.z;}}}
static void defocus(int rad){static vector<F>t;t.resize(B.size());int n=2*rad+1;F k=1.f/n;for(int ps=0;ps<2;ps++){for(int j=0;j<H;j++){F*a=&B[j*W*3],*o=&t[j*W*3];for(int q=0;q<3;q++){F v=a[q]*(rad+1);for(int i=1;i<=rad;i++)v+=a[min(i,W-1)*3+q];for(int i=0;i<W;i++){o[i*3+q]=v*k;v+=a[min(i+rad+1,W-1)*3+q]-a[max(i-rad,0)*3+q];}}}
 static vector<F>v;v.assign(W*3,0);for(int j=-rad;j<=rad;j++){F*a=&t[cl(j,0,H-1)*W*3];for(int i=0;i<W*3;i++)v[i]+=a[i];}for(int j=0;j<H;j++){F*o=&B[j*W*3],*a=&t[min(j+rad+1,H-1)*W*3],*b=&t[max(j-rad,0)*W*3];for(int i=0;i<W*3;i++){o[i]=v[i]*k;v[i]+=a[i]-b[i];}}}}
static F MIST=.20f,SAT=.88f;
// ── 후처리 ──
static vector<unsigned char>OUT;
static void post(F gain,F bloom=1){static vector<F>lv[7];static int w[7],hh[7];const vector<F>*s=&B;int sw=W,sh=H;for(int l=0;l<6;l++){w[l]=(sw+1)/2;hh[l]=(sh+1)/2;lv[l].resize(w[l]*hh[l]*3);for(int j=0;j<hh[l];j++){int y0=min(2*j,sh-1),y1=min(2*j+1,sh-1);for(int i=0;i<w[l];i++){int x0=min(2*i,sw-1),x1=min(2*i+1,sw-1);for(int q=0;q<3;q++){F v=.25f*((*s)[(y0*sw+x0)*3+q]+(*s)[(y0*sw+x1)*3+q]+(*s)[(y1*sw+x0)*3+q]+(*s)[(y1*sw+x1)*3+q]);lv[l][(j*w[l]+i)*3+q]=l?v:min(v,6.f);}}}
  vector<F>t(lv[l].size());int ww=w[l],q3=ww*3;for(int j=0;j<hh[l];j++)for(int i=0;i<q3;i++){int a=max(i-3,i%3),b=min(i+3,q3-3+i%3),A=max(i-6,i%3),Bb=min(i+6,q3-3+i%3);F*r=&lv[l][j*q3];t[j*q3+i]=.375f*r[i]+.25f*(r[a]+r[b])+.0625f*(r[A]+r[Bb]);}for(int j=0;j<hh[l];j++){int a=max(j-1,0),b=min(j+1,hh[l]-1),A=max(j-2,0),Bb=min(j+2,hh[l]-1);for(int i=0;i<q3;i++)lv[l][j*q3+i]=.375f*t[j*q3+i]+.25f*(t[a*q3+i]+t[b*q3+i])+.0625f*(t[A*q3+i]+t[Bb*q3+i]);}s=&lv[l];sw=ww;sh=hh[l];}
 auto up=[&](const vector<F>&a,int aw,int ah,F*d,int dw,int dh,F k,F keep){for(int j=0;j<dh;j++){F y=max(0.f,(j+.5f)*.5f-.5f);int Y=min((int)y,ah-1),Y1=min(Y+1,ah-1);F b=y-Y;for(int i=0;i<dw;i++){F x=max(0.f,(i+.5f)*.5f-.5f);int X=min((int)x,aw-1),X1=min(X+1,aw-1);F c=x-X;for(int q=0;q<3;q++){F v=(a[(Y*aw+X)*3+q]*(1-c)+a[(Y*aw+X1)*3+q]*c)*(1-b)+(a[(Y1*aw+X)*3+q]*(1-c)+a[(Y1*aw+X1)*3+q]*c)*b;F&o=d[(j*dw+i)*3+q];o=o*keep+v*k;}}}};
 static vector<F>l0;l0=lv[0];for(int l=4;l>=0;l--)up(lv[l+1],w[l+1],hh[l+1],lv[l].data(),w[l],hh[l],.85f,.8f);up(lv[0],w[0],hh[0],B.data(),W,H,.062f*bloom,1);up(l0,w[0],hh[0],B.data(),W,H,MIST,1-MIST);for(int i=0;i<W*H*3;i+=3){F g=.2126f*B[i]+.7152f*B[i+1]+.0722f*B[i+2];for(int q=0;q<3;q++)B[i+q]=g+(B[i+q]-g)*SAT;}
 static vector<unsigned char>lut;if(lut.empty()){lut.resize(16385);}static vector<F>g;if(g.empty()){g.resize(16385);for(int i=0;i<=16384;i++){F x=i/16384.f*16;x=x*x/16;F y=(x*(2.51f*x+.03f))/(x*(2.43f*x+.59f)+.14f);g[i]=powf(cl(y),1/2.2f)*255;}}
 OUT.resize(W*H*3);static int sd=0;unsigned r=1234567u+(sd++)*7919;for(int j=0;j<H;j++){F dy=(j/(F)H-.5f);for(int i=0;i<W;i++){F dx=(i/(F)W-.5f),v=(1-.55f*(dx*dx+dy*dy))*gain;F*o=&B[(j*W+i)*3];r^=r<<13;r^=r>>17;r^=r<<5;F n=((r&1023)-511.5f)*(1/900.f);for(int q=0;q<3;q++){F x=max(0.f,o[q]*v);x=x*(x+.004f)/(x+.034f);x=sqrtf(x/16);F y=g[(int)min(16384.f,x*16384)]+n;OUT[(j*W+i)*3+q]=(unsigned char)cl(y+.5f,0,255);}}}}
// ── 음악 특징 ──
struct Ev{F t,s,p;};static vector<Ev>EV;static vector<F>FE;static F ft(int k,F t){int n=FE.size()/4;F x=cl(t*60,0,n-1.01f);int i=x;return mx(FE[i*4+k],FE[i*4+4+k],x-i);}// 0 에너지 1 빠른음량 2 타격 3 에너지적분
static void load(const char*b){F v[4];string s=b;FILE*g=fopen((s+".feat").c_str(),"rb");while(fread(v,4,4,g)==4)for(F x:v)FE.push_back(x);fclose(g);F o=0;for(size_t i=2;i<FE.size();i+=4){o+=(FE[i]-o)*(FE[i]>o?.28f:1.f);FE[i]=o;}g=fopen((s+".ev").c_str(),"r");Ev e;while(fscanf(g,"%f %f %f",&e.t,&e.s,&e.p)==3)EV.push_back(e);fclose(g);}
