# 곡 번호순 (색 3개, 장면 5개). python3 plan.py → 한 줄에 작업 하나
P="""1c49ff ffd34d 6fb0ff|beams symbol:star eqwall stagedots flood
f0122d ffd400 ff4f9a|bulbs symbol:bang tiles warp flood
ff2f6e ff86b8 ffd070|city mirror eqwall tiles squares
3a62ff f3c890 9a78ff|silk bokeh wavefloor symbol:heart bars
ffb81f ff2f7e 8f3bff|dotrays squares ball beams bulbs
5a2bd0 ff7a4a ff7ac0|city bars dotrays mirror symbol:moon
2f7fff ff7fb0 ffd9a0|symbol:door mirror fall:snow silk bokeh
12a5e8 ffc93c ff3fa0|dotrays symbol:flower fall:petal wavefloor tiles
8f3bff ff4fc8 9cc4ff|ball stagedots flood beams symbol:crown
ff6fa8 5fd06a ff7a2a|fall:leaf symbol:tree galaxy bars wavefloor
e8183a ffb03a ff5a2a|bulbs beams squares warp symbol:star
ff8f3d ffd890 1fa0b0|symbol:lamp bokeh galaxy stagedots silk
f0406a ffb89a ff8fae|symbol:clef fall:petal silk bokeh bars
2a62c8 ffb060 7fa8f0|rain city stagedots wavefloor symbol:heart
ff1238 ff5a3a b0083a|symbol:broken warp eqwall beams mirror
5f86ff ffd890 ff6a80|fall:snow symbol:tree bulbs bokeh symbol:snow
4a50f0 ffe8a0 9a80ff|warp galaxy symbol:moon city dotrays
ff1f6b b8ff1a ff5ac8|symbol:arrow warp beams eqwall squares
12a09c ffd890 4fe0d4|corona galaxy silk bars wavefloor
ff5a1f 00c0ae ffc83f|mirror tiles dotrays flood symbol:broken
1668ff a8dcff 2ac4ff|rain symbol:drop eqwall stagedots beams
6a2bff ffe020 ff2e93|squares bulbs tiles flood symbol:diamond"""
for i,l in enumerate(P.split('\n')):
    c,s=l.split('|');c=c.split()
    r=int(c[0],16);bg='%02x%02x%02x'%tuple(int((r>>k&255)*.13)for k in(16,8,0))
    for j,x in enumerate(s.split()):
        a,_,b=x.partition(':');print(i+1,j+1,a,b or 'star',*c,bg,(i+1)*31+j*7)
