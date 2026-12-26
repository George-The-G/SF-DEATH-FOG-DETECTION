import sys,json,math,gzip,struct
import numpy as np
sys.path.append('/dev/null')
# theirs
d=gzip.decompress(open('/tmp/ext/ras/public/world/graph.bin','rb').read()); n=int.from_bytes(d[:4],'little'); h=json.loads(d[4:4+n])
A={k:np.frombuffer(d,t,c,4+n+o) for k,(t,o,c) in h['arrays'].items()}; M=h['meta']
print({k:(v.dtype,len(v)) for k,v in A.items() if k.startswith('e_')})
# ours
b=open('/tmp/sp/app/site/v3/game/data/roads.bin','rb').read(); hl=struct.unpack('<I',b[4:8])[0]; H=json.loads(b[8:8+hl]); print({k:v for k,v in H.items() if k!='arrays' and len(str(v))<300}); print([a[0] for a in H['arrays']])
from scipy.spatial import cKDTree
T={a[0]:a for a in H['arrays']}; DT={'i4':'<i4','u4':'<u4','u2':'<u2','i2':'<i2','u1':'u1','i1':'i1'}
R=lambda k:np.frombuffer(b,DT[T[k][1]],T[k][3],8+hl+T[k][2])
ox,oz=R('nodeX')*.01,R('nodeZ')*.01; O=np.c_[ox,oz]
tn=np.c_[A['n_pos'][::2],A['n_pos'][1::2]]/10. if 'n_pos' in A else None
# start: Sutro Tower and the Pyramid in both
X=O-[8099,-7299]+[-1339,1644]; P=np.c_[X,np.ones(len(X))]; tr=cKDTree(tn); q=X
for r in (40,20,10,6,4,4):
    dd,i=tr.query(q); ok=dd<r; C,_,_,_=np.linalg.lstsq(P[ok],tn[i[ok]],rcond=None); q=P@C
dd,i=tr.query(q); print('nodes',len(q),'matched<4m',(dd<4).mean().round(3),'median',np.median(dd).round(2))
# our edges: middle point, width
pc=R('edgePts').astype(int); off=np.r_[0,np.cumsum(pc)]; a=R('edgeA'); dx,dz=R('dx')*.01,R('dz')*.01; mid=np.zeros((len(pc),2)); L=np.zeros(len(pc)); o=0
di=np.zeros((len(pc),2))
for e,n_ in enumerate(pc):
    m=n_-1; xs=ox[a[e]]+np.r_[0,np.cumsum(dx[o:o+m])]; zs=oz[a[e]]+np.r_[0,np.cumsum(dz[o:o+m])]; o+=m
    s=np.r_[0,np.cumsum(np.hypot(np.diff(xs),np.diff(zs)))]; L[e]=s[-1]; mid[e]=np.interp(L[e]/2,s,xs),np.interp(L[e]/2,s,zs); di[e]=np.interp(L[e]/2+2,s,xs)-np.interp(L[e]/2-2,s,xs),np.interp(L[e]/2+2,s,zs)-np.interp(L[e]/2-2,s,zs)
qm=np.c_[mid-[8099,-7299]+[-1339,1644],np.ones(len(mid))]@C; di/=np.maximum(1e-6,np.hypot(*di.T))[:,None]
hwq=[x for x in H if 'w' in x.lower()]; hw=R('edgeHalfW'); print('edgeHalfW raw',hw.dtype,np.percentile(hw,[5,50,95]))
# their edges as short pieces
en=A['e_n'].astype(int); ep=A['e_pts'].reshape(-1,2)/10.; eo=np.r_[0,np.cumsum(en)]; S=[];SD=[];SE=[]
for e in range(len(en)):
    p=ep[eo[e]:eo[e+1]]
    for u,v in zip(p[:-1],p[1:]):
        l=np.hypot(*(v-u)); k=max(1,int(l/3)); 
        if l<.1: continue
        t=(np.arange(k)+.5)/k; S.append(u+np.outer(t,v-u)); SD+= [(v-u)/l]*k; SE+=[e]*k
S=np.vstack(S);SD=np.array(SD);SE=np.array(SE); t2=cKDTree(S); dist,j=t2.query(qm)
cl=np.array(M['classes'])[A['e_cls']]; W=(A['e_wl'].astype(float)+A['e_wr'])/10
ok=(dist<3)&(abs((SD[j]*di).sum(1))>.97)&(L>30); ours=hw*2*float(sys.argv[1]); th=W[SE[j]]; d_=ours-th
ow=(A['e_flag'][SE[j]]&6)==0; ok&=ow
w=L[ok]; print('streets compared',ok.sum(),'km',round(w.sum()/1000)); x=d_[ok]
print('ours median',np.median(ours[ok]),'theirs',np.median(th[ok]),'median abs diff',np.median(abs(x)).round(2),'mean diff',np.average(x,weights=w).round(2))
for t in (1,2,3,4): print(f'off by more than {t} m:',round(100*w[abs(x)>t].sum()/w.sum(),1),'% of length; ours narrower',round(100*w[x<-t].sum()/w.sum(),1))
