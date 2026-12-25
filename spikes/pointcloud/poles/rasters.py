"""Two 1 m maps of the city: the height of the nearest street, and where houses stand. Then a coarse map of where streets are, and the list of survey files.
"""
from paths import WORK
import numpy as np,time
from scipy.spatial import cKDTree
L=lambda k:np.fromfile(f'{WORK}/g_{k}.f64')
X0,Y0,NX,NY=1000,0,15000,15000
px,py,pz=L('px'),L('py'),L('pz');off=L('polyOff').astype(int);hw=L('edgeHalfW');fl=L('edgeFlags').astype(int)
S=[]
for e in range(len(hw)):
    a,b=off[e],off[e+1];x,y,n=px[a:b],py[a:b],-pz[a:b];d=np.r_[0,np.cumsum(np.hypot(np.diff(x),np.diff(n)))]
    t=np.linspace(0,d[-1],max(2,int(d[-1]/2)+1));S.append(np.column_stack([np.interp(t,d,x),np.interp(t,d,n),np.interp(t,d,y),0*t+hw[e]]))
S=np.concatenate(S);print(len(S));T=cKDTree(S[:,:2])
ground=np.lib.format.open_memmap(f'{WORK}/ground.npy','w+','f4',(NX,NY));ground[:]=np.nan
for i in range(0,NX,500):
    gx,gy=np.meshgrid(X0+np.arange(i,i+500)+.5,Y0+np.arange(NY)+.5,indexing='ij');d,j=T.query(np.column_stack([gx.ravel(),gy.ravel()]),distance_upper_bound=26,workers=4)
    ok=np.isfinite(d);j=np.where(ok,j,0);ok&=d<np.maximum(13,S[j,3]+7);ground[i:i+500]=np.where(ok,S[j,2],np.nan).reshape(500,NY)
print('share',np.isfinite(ground).mean())
P=L('parts').reshape(-1,6);top=np.lib.format.open_memmap(f'{WORK}/top.npy','w+','bool',(NX,NY));top[:]=0
# building footprints, eroded .2 m... mask is a yes/no at cell centres
import numba as nb
@nb.njit
def paint(P,top,X0,Y0,NX,NY,pad):
    for k in range(len(P)):
        x,z,a,w,d,h=P[k];y=-z;c,s=np.cos(a),np.sin(a);r=np.hypot(w,d)/2+1
        if h<2: continue
        for i in range(max(0,int(x-r-X0)),min(NX,int(x+r-X0)+1)):
            for j in range(max(0,int(y-r-Y0)),min(NY,int(y+r-Y0)+1)):
                dx,dy=X0+i+.5-x,Y0+j+.5-y;u,v=dx*c+dy*s,-dx*s+dy*c
                if abs(u)<=w/2+pad and abs(v)<=d/2+pad: top[i,j]=True
paint(P,top,X0,Y0,NX,NY,.3);print('built',top.mean())

N=NX//16+1;p=np.zeros((N*16,N*16),bool);p[:NX,:NY]=np.isfinite(ground);np.save(f'{WORK}/near32.npy',p.reshape(N,16,N,16).any((1,3)))
import json,pickle,fetch
from pyproj import Transformer
root=json.loads(fetch.get('ept.json'))['bounds'];to=Transformer.from_crs(32610,3857,always_xy=True);c=[to.transform(540100+x,4171500+y) for x in(1500,15500) for y in(300,14500)]
pickle.dump((root,fetch.walk(root,(min(q[0] for q in c),min(q[1] for q in c),max(q[0] for q in c),max(q[1] for q in c)))),open(f'{WORK}/nodes.pkl','wb'))
