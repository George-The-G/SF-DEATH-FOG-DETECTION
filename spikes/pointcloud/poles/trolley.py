"""Streets with trolley wire in OpenStreetMap -> points on them with their direction.

  python trolley.py <osm_city.json>
"""
from paths import WORK
import json,sys,numpy as np
from streets import *
from pyproj import Transformer
from scipy.spatial import cKDTree
el=json.load(open(sys.argv[1]))['elements'];N={e['id']:(e['lon'],e['lat']) for e in el if e['type']=='node'};t=Transformer.from_crs(4326,32610,always_xy=True)
S=[]
for e in el:
    g=e.get('tags',{})
    if e['type']=='way' and g.get('trolley_wire')=='yes':
        p=[N[n] for n in e['nodes'] if n in N]
        if len(p)<2:continue
        x,y=t.transform(*zip(*p));x=np.array(x)-540100;y=np.array(y)-4171500;d=np.r_[0,np.cumsum(np.hypot(np.diff(x),np.diff(y)))];u=np.arange(0,d[-1],2.)
        X=np.interp(u,d,x);Y=np.interp(u,d,y);i=np.searchsorted(d,u,side='right').clip(1,len(d)-1);dx=(x[i]-x[i-1]);dy=(y[i]-y[i-1]);L=np.hypot(dx,dy)+1e-9
        S+=list(zip(X,Y,dx/L,dy/L,[1 if g.get('oneway')=='yes' else 0]*len(u)))
S=np.array(S);np.save(f'{WORK}/trolley.npy',S);T=cKDTree(S[:,:2]);C=[Chain(c) for c in chains()];km=0;w=[]
for c in C:
    q,k=T.query(c.xy,distance_upper_bound=4);ok=np.isfinite(q);k=np.where(ok,k,0);ok&=np.abs((S[k,2:4]*c.t).sum(1))>.9;km+=ok.sum()/1000;w+=list(np.round(c.w[ok],1))
print(len(S)*2/1000,'km OSM',km,'km of chains');print(np.unique(w,return_counts=True))
