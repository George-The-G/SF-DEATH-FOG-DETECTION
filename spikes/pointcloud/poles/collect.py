"""Every file of the USGS survey (EPT, CA_SanFrancisco_1_B23) -> the points 2.3 to 22 m above a street and outside houses.

  python collect.py <part> <parts>     9.3 billion points read, about 35 minutes with 4 parts on 4 cores. Safe to stop and start again.
"""
from paths import WORK
import sys,os,io,pickle,time,numpy as np,laspy,urllib3,concurrent.futures as cf
import fetch
from pyproj import Transformer
me,of=int(sys.argv[1]),int(sys.argv[2]);X0,Y0,NX,NY=1000,0,15000,15000;DX,DY=-1.17,.55
G=np.load(f'{WORK}/ground.npy',mmap_mode='r');T=np.load(f'{WORK}/top.npy',mmap_mode='r')
os.makedirs(f'{WORK}/s1',exist_ok=True)
root,nodes=pickle.load(open(f'{WORK}/nodes.pkl','rb'))
back=Transformer.from_crs(3857,32610,always_xy=True)
B=np.array([fetch.node_box(root,tuple(map(int,k.split('-')))) for k,_ in nodes])
ax,ay=back.transform(B[:,0],B[:,1]);bx,by=back.transform(B[:,2],B[:,3])
i0,i1=[(v-540100-X0).astype(int) for v in(ax,bx)];j0,j1=[(v-4171500-Y0).astype(int) for v in(ay,by)]
dep=np.array([int(k.split('-')[0]) for k,_ in nodes])
S=np.load(f'{WORK}/near32.npy')  # coarse: any street in 16 m cell
def touch(k):
    a,b,c,d=(max(0,i0[k]//16),i1[k]//16+1,max(0,j0[k]//16),j1[k]//16+1);return S[a:b,c:d].any()
use=[k for k in range(len(nodes)) if (dep[k]<7 or touch(k))]
if me==0:print(len(use),'of',len(nodes),sum(nodes[k][1] for k in use)/1e9,'G points',flush=True)
use=use[me::of]
h=urllib3.ProxyManager(os.environ['HTTPS_PROXY'],maxsize=48,ca_certs='/root/.ccr/ca-bundle.crt',retries=urllib3.Retry(5,backoff_factor=.5,status_forcelist=[500,502,503,504]))
def get(k):
    r=h.request('GET',f'{fetch.BASE}/ept-data/{nodes[k][0]}.laz')
    if r.status!=200: raise OSError(r.status)
    return r.data
def cut(b):
    p=laspy.read(io.BytesIO(b));x,y=back.transform(np.asarray(p.x),np.asarray(p.y));x=x-540100+DX;y=y-4171500+DY;z=np.asarray(p.z);c=np.asarray(p.classification)
    i=(x-X0).astype(int);j=(y-Y0).astype(int);m=np.where((i>=0)&(i<NX)&(j>=0)&(j<NY)&(c==1))[0]
    hh=z[m]-G[i[m],j[m]];q=(hh>2.3)&(hh<22);m=m[q];m=m[~T[i[m],j[m]]]
    return np.column_stack([np.round(x[m]*100),np.round(y[m]*100),np.round(z[m]*100),np.asarray(p.number_of_returns)[m]]).astype('i4')
t=time.time();CH=1500
with cf.ThreadPoolExecutor(32) as ex:
    for c in range(0,len(use),CH):
        f=f'{WORK}/s1/{me}_{c}.npy'
        if os.path.exists(f): continue
        out=[];w=use[c:c+CH];futs=[ex.submit(get,k) for k in w]
        for u in futs: out.append(cut(u.result()))
        a=np.concatenate(out);np.save(f+'.tmp.npy',a);os.replace(f+'.tmp.npy',f)
        print(me,c+len(w),'/',len(use),len(a),round(time.time()-t),flush=True)
print(me,'DONE',flush=True)
