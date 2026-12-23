"""Spike, run from the worktree root: height step in the ground points along the curb lines of DataSF emxt-b6yg."""
import sys
import json, urllib.request, urllib.parse, numpy as np
from pyproj import Transformer
from scipy import ndimage as nd
def j(u): return json.loads(urllib.request.urlopen(u,timeout=40).read())
ids=[]
for q in ('Curbs and Islands','curbs islands'):
    r=j('https://data.sfgov.org/api/catalog/v1?'+urllib.parse.urlencode({'q':q,'limit':8,'search_context':'data.sfgov.org','domains':'data.sfgov.org'}))
    for x in r['results']:
        x=x['resource']; print(x['id'],x['name'],x['type'])
        if x['name'].lower().startswith('curbs') : ids.append(x['id'])
g=np.load('../../data/spikes/pointcloud/alamo/points.npz'); box=g['box']; m=g['att'][:,0]==2; P=g['xyz'][m]
n=2000; c=((P[:,0]-box[0])/.25).astype(int).clip(0,n-1)*n+((P[:,1]-box[1])/.25).astype(int).clip(0,n-1)
cnt=np.bincount(c,minlength=n*n); H=np.bincount(c,P[:,2]-0.,n*n)/np.maximum(cnt,1); H[cnt==0]=np.nan; H=H.reshape(n,n)
tf=Transformer.from_crs(4326,32610,always_xy=True); inv=Transformer.from_crs(32610,4326,always_xy=True)
lo=inv.transform(box[0]+540100,box[1]+4171500); hi=inv.transform(box[2]+540100,box[3]+4171500)
for i in dict.fromkeys(ids):
    try:
        cols=j(f'https://data.sfgov.org/api/views/{i}.json'); geo=[k['fieldName'] for k in cols['columns'] if k['dataTypeName'] in('multipolygon','polygon','multiline','line','multilinestring')][0]
        f=j(f'https://data.sfgov.org/resource/{i}.geojson?'+urllib.parse.urlencode({'$limit':5000,'$where':f'within_box({geo},{hi[1]},{lo[0]},{lo[1]},{hi[0]})'}))['features']
    except Exception as e: print(i,'failed',e); continue
    print(i,geo,len(f),'shapes', f[0]['geometry']['type'] if f else '')
    st=[]
    def rings(co):
        if isinstance(co[0][0],(int,float)): yield co
        else:
            for k in co: yield from rings(k)
    for a in f:
        for r in rings(a['geometry']['coordinates']):
            r=np.array(r)[:,:2]; x,y=tf.transform(r[:,0],r[:,1]); q=np.column_stack([x-540100-box[0],y-4171500-box[1]])
            for a0,b0 in zip(q[:-1],q[1:]):
                L=np.hypot(*(b0-a0))
                if L<8: continue
                t=(b0-a0)/L; nn=np.array([-t[1],t[0]]); s=np.arange(1,L-1,.25)
                off=np.arange(-2,2.01,.125); pr=[]
                for o in off:
                    w=((a0+np.outer(s,t)+nn*o)/.25).astype(int); ok=((w>=0)&(w<n)).all(1); v=np.full(len(s),np.nan); v[ok]=H[w[ok,0],w[ok,1]]; pr.append(v)
                pr=np.array(pr)
                if np.isfinite(pr).mean()<.5: continue
                p=np.nanmedian(pr-np.nanmean(pr,0),1)
                if not np.isfinite(p).all(): continue
                best=max((abs((p[k+2:k+7].mean()-p[k-7:k-2].mean())-(p[k+2:k+7].mean()-p[k+2]+p[k-3]-p[k-7:k-2].mean())),abs(off[k])) for k in range(7,len(off)-7)); st.append((L,*best))
    st=np.array(st)
    if len(st): print('curb runs',len(st),'metres',st[:,0].sum().round(),'median step cm',(np.median(st[:,1])*100).round(1),'share of length with step 7-25 cm',(st[(st[:,1]>.07)&(st[:,1]<.25),0].sum()/st[:,0].sum()).round(2),'offset from map m',np.median(st[:,2]).round(2))
