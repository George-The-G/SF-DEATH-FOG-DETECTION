"""find.py and the Muni wires for every street of the city -> out/<street>.pkl, one per street; a street that is done is skipped.

  python everywhere.py <part> <parts> [street names]
"""
from paths import WORK
from find import *
import glob,os,pickle,time,functools
TS=np.load(f'{WORK}/trolley.npy');TT=cKDTree(TS[:,:2])
FILES={}
for f in glob.glob(os.environ.get('TDIR',f'{WORK}/t')+'/*.npy'): FILES.setdefault(int(os.path.basename(f).split('.')[0]),[]).append(f)
@functools.lru_cache(maxsize=60)
def tile(k): return np.concatenate([np.fromfile(f,'i4').reshape(-1,3) for f in FILES.get(k,[])]+[np.zeros((0,3),'i4')])
def points(c,reach=27):
    s=c.xy[::20];K=set()
    for a in(-reach,0,reach):
        for b in(-reach,0,reach): K|=set((((s[:,0]+a)//250).astype(int)*1000+((s[:,1]+b)//250).astype(int)).tolist())
    P=np.concatenate([tile(k) for k in K]).astype('f8')/100
    if len(P)<50:return P
    lo,hi=c.xy.min(0)-reach,c.xy.max(0)+reach;P=P[((P[:,:2]>lo)&(P[:,:2]<hi)).all(1)]
    if len(P)<50:return P
    # raster of the street, 4 m
    o=lo-8;n=((hi-lo)//4+6).astype(int);R=np.zeros(n,bool);R[tuple(((c.xy-o)//4).astype(int).T)]=1;R=nd.distance_transform_edt(~R)*4<reach+4;return P[R[tuple(((P[:,:2]-o)//4).astype(int).T)]]
def stations(c,P):
    """places where something crosses the lanes 5 to 7 m up: the hangers and cross wires of Muni -> s, points in the lanes"""
    prepare(c);Q,_=coords(c,P,13);w=c.w[Q[:,0].astype(int).clip(0,len(c.w)-1)];q=Q[(np.abs(Q[:,1])<w-.4)&(Q[:,2]>5)&(Q[:,2]<6.9)]
    if len(q)<8:return np.zeros(0),q
    n=np.bincount((q[:,0]*2).astype(int).clip(0),minlength=len(c.z)*2+12).astype(float);a=np.convolve(n,np.ones(3),'same');b=np.convolve(n,np.ones(15),'same')-np.convolve(n,np.ones(5),'same');S=[]
    for i in np.argsort(-a):
        if a[i]<4:break
        if b[i]<.35*a[i] and all(abs(i/2-s)>9 for s in S): S.append(i/2+.25)
    return np.sort(np.array(S)),q
def muni(c,P,known):
    """trolley streets: contact wires, cross wires, their poles. Also streets the map does not mark but where hangers follow each other (streetcars)."""
    d,k=TT.query(c.xy,distance_upper_bound=4);on=np.isfinite(d);k=np.where(on,k,0);on&=np.abs((TS[k,2:4]*c.t).sum(1))>.9
    S,q=stations(c,P);kind=np.where(on,2,0)
    if len(S)>=7:  # streetcars: at least 7 in a row, 15 to 50 m apart
        g=np.diff(S);i=0
        while i<len(g):
            j=i
            while j<len(g) and 14<g[j]<52:j+=1
            if j-i>=6 and S[j]-S[i]>200: a,b=int(S[i]),int(S[j]);seg=kind[a:b+1];seg[seg==0]=1
            i=max(j,i+1)
    out=[];n=len(c.z)
    # close small gaps, such as crossings
    m=kind>0;m=nd.binary_closing(np.pad(m,30),iterations=25)[30:-30] if m.any() else m;lab,cnt=nd.label(m);
    Cd=None
    for r in range(1,cnt+1):
        ii=np.where(lab==r)[0];a,b=ii[0],ii[-1]
        if b-a<40:continue
        pair=(kind[a:b+1]==2).sum()>(kind[a:b+1]==1).sum();w=c.w
        s=[x for x in S if a+3<=x<=b-3];gaps=[a+4]+s+[b-4];full=[]
        for u,v in zip(gaps,gaps[1:]):
            m_=int(np.ceil((v-u)/40)) if v-u>48 else 1
            full+=[(u+(v-u)*x/m_,0) for x in range(1,m_)]
        full=sorted(full+[(x,1) for x in s]);
        if not full:continue
        near=q[np.isin((q[:,0]).astype(int),[int(x)+z for x in s for z in(-1,0,1)])] if s else q[:0]
        one=TS[k[a:b+1],4].mean()>.5 and pair;way=np.sign((TS[k[a:b+1],2:4]*c.t[a:b+1]).sum(1).mean()) or 1
        side=[-way] if one else [-1,1]
        def centre(x,z):
            W=w[int(x)];df=1.75 if W<6.5 else W-3.6 if pair else 1.75
            h=near[(np.abs(near[:,0]-x)<75)&(near[:,1]*z>(-2 if one else .3))&(np.abs(near[:,1])<W-.9)];
            if len(h)<12:return z*df,5.7,0
            H=np.histogram(h[:,1],bins=np.arange(-14,14.1,.5))[0].astype(float);H=np.convolve(H,np.ones(3),'same');j=H.argmax();l=-14+.5*j+.25;g=h[np.abs(h[:,1]-l)<.9];return float(np.median(g[:,1])),float(np.median(g[:,2])),1
        if Cd is None: Q,_i=coords(c,P,17);Cd=poles_at(Q,c)
        st=[]
        for x,seen in full:
            i=int(min(max(x,0),n-1));E=[]
            for z in(-1,1):
                g=[v for v in Cd if v[1]*z>0 and abs(v[0]-x)<4.5 and v[2]>=6.5 and v[3]>.6 and v[4]<1.2 and -1.2<abs(v[1])-w[i]<4.5]
                if g: v=min(g,key=lambda v:abs(v[0]-x)+v[4]);j=int(min(max(v[0],0),n-1));E.append([*(c.xy[j]+v[1]*c.nrm[j]),c.gz[j],min(v[2],12.),1])
                else: E.append([*(c.xy[i]+z*(w[i]+.6)*c.nrm[i]),c.gz[i],8.,0])
            st.append(dict(s=x,i=i,seen=seen,poles=E,c=[centre(x,z) for z in side]))
        # smooth the line of the contact wires
        for z in range(len(side)):
            L=np.array([t['c'][z][0] for t in st]);H=np.array([t['c'][z][1] for t in st]);L=nd.median_filter(L,3,mode='nearest');H=nd.median_filter(H,5,mode='nearest')
            for t,l,h in zip(st,L,H): t.setdefault('at',[]).append((float(l),float(h)))
        for t in st: t['xy']=[(c.xy[t['i']]+l*c.nrm[t['i']]).tolist()+[c.gz[t['i']]+h] for l,h in t['at']];t['nrm']=c.nrm[t['i']].tolist()
        out.append(dict(pair=bool(pair),st=st,a=int(a),b=int(b)))
    return out
if __name__=='__main__':
    me,of=int(sys.argv[1]),int(sys.argv[2]);only=sys.argv[3:]
    C=[Chain(c) for c in chains()];OUT=os.environ.get('ODIR',f'{WORK}/out');os.makedirs(OUT,exist_ok=True)
    # neighbours one after the other, so that tiles are read once
    ids=[i for i,c in enumerate(C) if c.len>=35 and np.mean(CL[c.edges]>=4)<.5];ids.sort(key=lambda i:(C[i].xy[0][0]//1500,C[i].xy[0][1]));n=len(ids);ids=ids[n*me//of:n*(me+1)//of] if not only else [i for i in ids if any(names[ST[e]] in only for e in C[i].edges)]
    ids=ids[::-1] if os.environ.get('REV') else ids;t0=time.time()
    for q,i in enumerate(ids):
        f=f'{OUT}/{i}.pkl'
        if os.path.exists(f) and not only: continue
        c=C[i];P=points(c)
        if len(P)<50: pickle.dump(([],[],[]),open(f,'wb'));continue
        T=cKDTree(P[:,:2]);R,_=street(c,P,T);al=np.array([[*p['xy'],p['top']] for r,_,_ in R for p in r]).reshape(-1,3)
        D=[drops(r,W,T,P,al) for r,S,W in R];M=muni(c,P,al);pickle.dump((R,D,M),open(f,'wb'))
        if q%25==0 or only: print(me,q,len(ids),names[ST[c.edges[len(c.edges)//2]]],round(c.len),'rows',len(R),'poles',len(al),'drops',sum(map(len,D)),'muni',[(m['pair'],len(m['st']),sum(s['seen'] for s in m['st'])) for m in M],round(time.time()-t0),flush=True)
    print(me,'DONE',flush=True)
