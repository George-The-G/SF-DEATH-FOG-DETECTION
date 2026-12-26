import json,urllib.request,urllib.parse,sys,math
import numpy as np
exec(open('/tmp/sp/wid.py').read().replace("sys.argv[1]","0.01").replace("print(","(lambda *a,**k:None)("))
import math
_p=math.radians(37.77);KX=111412.84*math.cos(_p)-93.5*math.cos(3*_p);KZ=111132.92-559.82*math.cos(2*_p)+1.175*math.cos(4*_p)
boxes={'Inner Sunset':(37.764,-122.480,37.748,-122.462),'Potrero':(37.768,-122.408,37.752,-122.396),'Mission':(37.766,-122.424,37.750,-122.412),'Richmond':(37.784,-122.482,37.774,-122.466)}
allr=[]
for nm,(n0,w0,s0,e0) in boxes.items():
    segs=[];off=0
    while True:
        u='https://data.sf.gov/resource/emxt-b6yg.json?'+urllib.parse.urlencode({'$select':'the_geom','$where':f'intersects(the_geom,"POLYGON(({w0} {s0},{e0} {s0},{e0} {n0},{w0} {n0},{w0} {s0}))")','$limit':5000,'$offset':off})
        try: r=json.loads(urllib.request.urlopen(u,timeout=60).read())
        except urllib.error.HTTPError as e: print(nm,e.read()[:300]); break
        for x in r:
            g=x.get('the_geom') or {}; 
            def rings(c): 
                if c and isinstance(c[0][0],(int,float)): yield c
                else:
                    for q in c: yield from rings(q)
            for q in rings(g.get('coordinates',[])) if g else []:
                q=np.array([p[:2] for p in q],float); segs.append(np.c_[(q[:,0]+122.4376)*KX,-(q[:,1]-37.77)*KZ])
        off+=len(r)
        if len(r)<5000: break
    if not segs: continue
    a_=np.vstack([s[:-1] for s in segs]);b_=np.vstack([s[1:] for s in segs])
    rows=[]
    x0,x1=(w0+122.4376)*KX+40,(e0+122.4376)*KX-40; z0,z1=-(n0-37.77)*KZ+40,-(s0-37.77)*KZ-40
    for e in np.flatnonzero(ok&(qm[:,0]>x0)&(qm[:,0]<x1)&(qm[:,1]>z0)&(qm[:,1]<z1)):
        c=qm[e];nrm=np.array([-di[e][1],di[e][0]]); d1=b_-a_; den=d1[:,0]*nrm[1]-d1[:,1]*nrm[0]; den=np.where(abs(den)<1e-9,1e-9,den); w_=c-a_; t=(w_[:,0]*nrm[1]-w_[:,1]*nrm[0])/den; s=(w_[:,0]*d1[:,1]-w_[:,1]*d1[:,0])/den; h_=s[(t>=0)&(t<=1)&(abs(s)<25)]
        if (h_>0).any() and (h_<0).any(): rows.append((ours[e],th[e],h_[h_>0].min()-h_[h_<0].max()))
    q=np.array(rows); allr.append(q); print(nm,len(q),'real median',np.median(q[:,2]).round(1),'| ours: median error',np.median(q[:,0]-q[:,2]).round(2),'off>2m',(abs(q[:,0]-q[:,2])>2).mean().round(2),'| theirs:',np.median(q[:,1]-q[:,2]).round(2),(abs(q[:,1]-q[:,2])>2).mean().round(2))
q=np.vstack(allr); print('all',len(q),'ours >1 m',(abs(q[:,0]-q[:,2])>1).mean().round(2),'>2',(abs(q[:,0]-q[:,2])>2).mean().round(2),'narrower >2',((q[:,0]-q[:,2])<-2).mean().round(2),'theirs >1',(abs(q[:,1]-q[:,2])>1).mean().round(2),'>2',(abs(q[:,1]-q[:,2])>2).mean().round(2))
