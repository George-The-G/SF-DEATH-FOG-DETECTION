"""One street and its laser points -> rows of poles with crossarms, wires (seen, or added by a rule), connections to houses. How it works: docs/journal/city/poles.md.
"""
from paths import WORK
import numpy as np,numba as nb
from streets import *
from scipy.spatial import cKDTree
from scipy import ndimage as nd
rng=np.random.default_rng(1)

@nb.njit(cache=True)
def strand(Q,B,S0,nS,Lm,nL,nH,cell):
    """Q: s,lat,h of points. B[s,lat,h] occupied voxels (1 m x .15 x .15). For each point the best line along the street: metres (of 17) that hold a point, less what lines beside it hold."""
    E=np.zeros((nS,nL+1,nH+1),np.bool_)  # one cell of E looks at 2 x 2 of B
    for u in range(nS):
        for p in range(nL):
            for q in range(nH):
                if B[u,p,q]: E[u,p,q]=E[u,p+1,q]=E[u,p,q+1]=E[u,p+1,q+1]=True
    out=np.full(len(Q),-9.,np.float32);sl=np.zeros(len(Q),np.float32)
    DL=np.array([-.05,-.025,0,.025,.05]);DH=np.array([-.12,-.09,-.06,-.03,0,.03,.06,.09,.12])
    OL=np.array([0.,.6,-.6,0,0,.6,-.6]);OH=np.array([0.,0,0,.6,-.6,.6,-.6]);c=np.zeros(7)
    for i in range(len(Q)):
        s,l,h=Q[i];best=-9.;f=int(s)+.5-s
        for a in DL:
            for b in DH:
                for o in range(7):
                    n=0;x0=(l+OL[o]+a*f-Lm)/cell+.5;y0=(h+OH[o]+b*f)/cell+.5
                    for d in range(-8,9):
                        u=int(s)+d
                        if o==0 and n+9-d<6: break
                        if u<0 or u>=nS: continue
                        x=int(x0+a*d/cell);y=int(y0+b*d/cell)
                        if 0<=x<=nL and 0<=y<=nH and E[u,x,y]: n+=1
                    c[o]=n
                    if o==0 and (n<6 or n<=best): break
                if c[0]<6 or c[0]<=best: continue
                v=c[0]-1.2*np.sort(c[1:])[3]
                if v>best: best=v;sl[i]=a
        out[i]=best
    return out,sl

def coords(c,P,reach=15):
    """points -> those near the chain: s, lateral, height over the smoothed street, index"""
    T=cKDTree(c.xy);q,k=T.query(P[:,:2],distance_upper_bound=reach);o=np.where(np.isfinite(q))[0];k=k[o];d=P[o,:2]-c.xy[k]
    s=k+(d*c.t[k]).sum(1);lat=(d*c.nrm[k]).sum(1);ok=(np.abs((d*c.t[k]).sum(1))<1.5)
    return np.column_stack([s,lat,P[o,2]-c.gz[k]])[ok],o[ok]

def poles_at(Q,R):
    """narrow upright stacks. Q: s,lat,h. -> s, lat, top, share of half metres filled, clutter, crossarm"""
    out=[];
    out_=np.abs(Q[:,1])-R.w[Q[:,0].astype(int).clip(0,len(R.w)-1)];m=(Q[:,2]<18)&(out_>-4)&(out_<7);Q=Q[m]  # the rest of the street needs no look
    if len(Q)<10:return np.zeros((0,6))
    c=np.floor(Q[:,:2]/.3).astype(int);u,lab,n=np.unique(c,axis=0,return_inverse=True,return_counts=True);lab=lab.ravel()
    hb=np.unique(np.column_stack([lab,(Q[:,2]*2).astype(int)]),axis=0);full=np.bincount(hb[:,0],minlength=len(u));top=np.zeros(len(u));np.maximum.at(top,lab,Q[:,2])
    T=cKDTree(Q[:,:2]);mid_=(u+.5)*.3;o2=np.abs(mid_[:,1])-R.w[mid_[:,0].astype(int).clip(0,len(R.w)-1)];cand=np.where((full>=5)&(top>6.2)&(o2>-2)&(o2<5))[0]
    for i in cand[np.argsort(-full[cand],kind='stable')]:
        mid=(u[i]+.5)*.3;k=np.array(T.query_ball_point(mid,2.2))
        for _ in range(2):
            d=np.linalg.norm(Q[k,:2]-mid,axis=1);co=k[d<.32]
            if len(co)<4:break
            mid=np.median(Q[co,:2],0)
        d=np.linalg.norm(Q[k,:2]-mid,axis=1);H=Q[k,2];core=d<.32
        if core.sum()<6: continue
        hs=np.unique((H[core]*2).astype(int));
        # highest level reached without a gap over 1.5 m
        g=np.where(np.diff(hs)>4)[0];tp=(hs[g[0]] if len(g) else hs[-1])/2+.5
        lo=hs[0]/2
        if tp<6.2 or lo>4.5: continue
        fill=(hs<tp*2).sum()/((tp-2.3)*2)
        low=(H<tp-2.5);a=(low&core).sum();b=(low&(d>.6)&(d<1.5)).sum();clut=b/max(a,1)/6.  # density ratio per area approx
        dl=Q[k]-np.r_[mid,0];arm=0
        near=(np.abs(dl[:,0])<.5)&(np.abs(dl[:,1])<1.6)&(H>5.5)
        if near.any():
            z=(H[near]*4).astype(int);l=(dl[near,1]*4).astype(int)
            for zz in np.unique(z):
                w=np.unique(l[(z==zz)|(z==zz+1)]);arm=max(arm,len(w))
        out.append((*mid,tp,fill,clut,arm))
    out=np.array(out).reshape(-1,6);keep=[]
    if not len(out):return out
    sc=out[:,3]*out[:,2]/10-out[:,4]*1.2+out[:,5]/12
    for i in np.argsort(-sc):
        if sc[i]>0.1 and all((out[i,0]-out[j,0])**2+(out[i,1]-out[j,1])**2>2.2**2 for j in keep):keep.append(i)
    return out[keep]

def prepare(c):
    if not hasattr(c,'gz'):
        n=min(31,len(c.z)//2*2-1);c.gz=nd.uniform_filter1d(c.z,31,mode='nearest') if len(c.z)>3 else c.z
    return c

def evidence(c,P):
    prepare(c);Q,idx=coords(c,P)
    if len(Q)<30:return None
    o_=np.abs(Q[:,1])-c.w[Q[:,0].astype(int).clip(0,len(c.w)-1)];w=(Q[:,2]>4.7)&(o_>-4)&(o_<6);Q2=Q[w]
    if len(Q2)<10:return None
    cell=.15;Lm=-15.;nL=int(30/cell);nH=int(24/cell);nS=len(c.z)+2
    B=np.zeros((nS,nL,nH),bool);v=np.column_stack([Q2[:,0].clip(0,nS-1),(Q2[:,1]-Lm)/cell,Q2[:,2]/cell]).astype(int);ok=(v[:,1]>=0)&(v[:,1]<nL)&(v[:,2]<nH)&(v[:,2]>=0);Q2,v=Q2[ok],v[ok];B[tuple(v.T)]=True
    # leaves and roofs are dense clumps
    U=np.unique(np.column_stack([v[:,0],v[:,1]//4,v[:,2]//4]),axis=0);occ=np.zeros((nS,nL//4+1,nH//4+1),np.float32);occ[tuple(U.T)]=1
    dens=nd.uniform_filter(occ,(3,5,5),mode='constant')*75;t=dens[v[:,0],v[:,1]//4,v[:,2]//4]<30
    Q2=Q2[t];sc,sl=strand(Q2.astype('f8'),B,0,nS,Lm,nL,nH,cell)
    return Q,Q2,sc,idx

Tp=np.load(f'{WORK}/top.npy',mmap_mode='r');Gr=np.load(f'{WORK}/ground.npy',mmap_mode='r')
def built(x,y,r):
    """is there a house within r metres"""
    i,j=int(x-1000),int(y);R=int(np.ceil(r))+1;w=np.asarray(Tp[max(0,i-R):i+R+1,max(0,j-R):j+R+1]);a,b=np.nonzero(w)
    if not len(a):return 99.
    return float(np.sqrt(((a+max(0,i-R)+1000.5-x)**2+(b+max(0,j-R)+.5-y)**2).min()))

@nb.njit(cache=True)
def fit(t,o,z,L,zlo,zhi,oA,oB,it,seed):
    """most supported hanging wire between two poles: off = a+b t, z = zA+(zB-zA)t-4 sag t(1-t). -> hits (metres), oA,oB,zA,zB,sag"""
    np.random.seed(seed);n=len(t);nb_=int(L)+1;best=np.zeros(6);seen=np.zeros(nb_,np.int64)
    for k in range(it):
        i,j,m=np.random.randint(n),np.random.randint(n),np.random.randint(n)
        if abs(t[i]-t[j])<.25: continue
        b=(o[j]-o[i])/(t[j]-t[i]);a=o[i]-b*t[i]
        if abs(a)>1.9 or abs(a+b)>1.9 or abs(b)>1.6: continue
        if abs(a+b*t[m]-o[m])>.2: continue
        # z: three unknowns
        if min(abs(t[m]-t[i]),abs(t[m]-t[j]))<.12:
            sag=.012*L;zi=z[i]+4*sag*t[i]*(1-t[i]);zj=z[j]+4*sag*t[j]*(1-t[j]);s=(zj-zi)/(t[j]-t[i]);zA=zi-s*t[i]
        else:
            # Lagrange through i,j,m
            A=((z[m]-z[i])/(t[m]-t[i])-(z[j]-z[i])/(t[j]-t[i]))/(t[m]-t[j]);sag=A/4
            s1=(z[j]-z[i])/(t[j]-t[i])-A*(t[j]+t[i]);zA=z[i]-s1*t[i]-A*t[i]*t[i];s=s1+A
        if sag<0.02 or sag>.045*L: continue
        zB=zA+s
        if not(zlo[0]<zA<zhi[0] and zlo[1]<zB<zhi[1]): continue
        c=0
        for q in range(n):
            if abs(o[q]-a-b*t[q])<.17 and abs(z[q]-(zA+s*t[q]-4*sag*t[q]*(1-t[q])))<.13:
                u=int(t[q]*L)
                if seen[u]!=k+1: seen[u]=k+1;c+=1
        if c>best[0]: best[0]=c;best[1]=a;best[2]=a+b;best[3]=zA;best[4]=zB;best[5]=sag
    return best

def path(p,cov):
    """best rows of poles: p sorted by s; cov[i,j] metres of wire seen minus what is asked"""
    left=list(range(len(p)));rows=[]
    while True:
        S={};B={}
        for j in left:
            w=p[j,6];S[j]=w;B[j]=-1
            for i in left:
                if (i,j) in cov and S[i]+cov[i,j]+w>S[j]: S[j]=S[i]+cov[i,j]+w;B[j]=i
        if not S:break
        j=max(S,key=S.get)
        if S[j]<11:break
        r=[]
        while j>=0:r.append(j);j=B[j]
        rows.append(r[::-1]);a,b=p[r[-1],0],p[r[0],0]
        left=[k for k in left if not(a<=p[k,0]<=b)]
    return rows

def lines(c,P):
    """one street: rows of utility poles and what the laser saw between them"""
    ev=evidence(c,P)
    if ev is None:return [],None
    Q,Q2,sc,_=ev;C=poles_at(Q,c);m=sc>5;W=Q2[m];rows=[]
    n=len(c.xy);xy=lambda s,l:(lambda i,f:c.xy[i]+f*c.t[i]+l*c.nrm[i])(int(min(max(s,0),n-1)),s-int(min(max(s,0),n-1)))
    for side in(-1,1):
        p=np.array([q for q in C if q[1]*side>0 and q[2]>=7 and -1.6<abs(q[1])-c.w[int(min(max(q[0],0),n-1))]<4.2 and built(*xy(q[0],q[1]),2)>.8]).reshape(-1,6)
        if len(p)<2:continue
        p=p[np.argsort(p[:,0])];qual=np.clip(p[:,3],0,1)*3-np.minimum(p[:,4],1.5)*2.+np.where(p[:,5]>=6,1,0)-2.5;p=np.column_stack([p,qual]);cov={}
        w=W[W[:,1]*side>-1];
        for i in range(len(p)):
            for j in range(i+1,len(p)):
                L=p[j,0]-p[i,0]
                if L>80:break
                if L<9 or abs(p[j,1]-p[i,1])>.8+.05*L:continue
                q=w[(w[:,0]>p[i,0]+1)&(w[:,0]<p[j,0]-1)];l=p[i,1]+(q[:,0]-p[i,0])/L*(p[j,1]-p[i,1]);hi=max(p[i,2],p[j,2])+.8;q=q[(np.abs(q[:,1]-l)<1.4)&(q[:,2]<hi)]
                f=len(np.unique(q[:,0].astype(int)))/(L-2)
                if f<.3:continue
                cov[i,j]=min(L,45)*(f-.3)-(2 if L<18 else 0)-(L>55)*(L-55)*.3
        rr=[r for r in path(p,cov) if len(r)>1];rr.sort(key=lambda r:p[r[0],0]);got=[]
        for r in rr:
            if got:
                i,j=got[-1][-1],r[0];L=p[j,0]-p[i,0]
                if L<9 and abs(p[j,1]-p[i,1])<1.2: got[-1]+=r[1:];continue
                if L<75 and abs(p[j,1]-p[i,1])<1.0+.05*L and len(got[-1])+len(r)>4: got[-1]+=r;continue
            got.append(list(r))
        for r in got:
            if len(r)>1:rows.append([dict(xy=xy(p[k,0],p[k,1]),top=p[k,2],z0=np.interp(p[k,0],np.arange(n),c.gz),fill=p[k,3],clut=p[k,4],arm=p[k,5],s=p[k,0],lat=p[k,1],seen=1) for k in r])
    return rows,(Q2,sc)
def spans(row,T,P):
    """wires between neighbours of a row"""
    out=[]
    for a,b in zip(row,row[1:]):
        A,B=a['xy'],b['xy'];d=B-A;L=np.hypot(*d);u=d/L;k=np.array(T.query_ball_point((A+B)/2,L/2+1),int);q=P[k,:2]-A;t=(q@u)/L;o=q@np.array([-u[1],u[0]]);z=P[k,2]
        lo=np.array([a['z0']+5.2,b['z0']+5.2]);hi=np.array([a['top']+a['z0']+.7,b['top']+b['z0']+.7]);m=(t>1.2/L)&(t<1-1.2/L)&(np.abs(o)<1.9)&(z>a['z0']+(b['z0']-a['z0'])*t+3.8);t,o,z=t[m],o[m],z[m]
        W=[]
        for r in range(9):
            if len(t)<10:break
            f=fit(t,o,z,L,lo,hi,0.,0.,6000,r)
            if f[0]<max(7,.22*L):break
            W.append(f);e=(np.abs(o-(f[1]+(f[2]-f[1])*t))<.25)&(np.abs(z-(f[3]+(f[4]-f[3])*t-4*f[5]*t*(1-t)))<.22);t,o,z=t[~e],o[~e],z[~e]
        out.append((L,np.array(W).reshape(-1,6)))
    return out

@nb.njit(cache=True)
def hold(t,o,z,L,f):
    """metres of a span with a point on the wire, and the 2nd most on six curves beside it"""
    c=np.zeros(7);O=np.array([0.,.45,-.45,0,0,.45,-.45]);H=np.array([0.,0,0,.45,-.45,.45,-.45]);n=int(L)+1
    for k in range(7):
        s=np.zeros(n,np.bool_)
        for q in range(len(t)):
            if abs(o[q]-O[k]-f[1]-(f[2]-f[1])*t[q])<.17 and abs(z[q]-H[k]-(f[3]+(f[4]-f[3])*t[q]-4*f[5]*t[q]*(1-t[q])))<.13: s[int(t[q]*L)]=True
        c[k]=s.sum()
    r=np.sort(c[1:]);return c[0],r[3]
def arms(p,P,T,dirn):
    """heights of the crossarms: points in a level row across the pole, none in front or behind"""
    k=np.array(T.query_ball_point(p['xy'],1.7),int);d=P[k,:2]-p['xy'];a=d@dirn;o=d@np.array([-dirn[1],dirn[0]]);h=P[k,2]-p['z0'];on=(np.abs(a)<.3);out=[]
    for x in np.arange(6,p['top']+.6,.2):
        q=np.abs(h-x)<.17;m=o[q&on];b=o[q&~on&(np.abs(a)>.45)]
        if len(m)<4:continue
        w=len(np.unique((m/.25).astype(int)));e=np.percentile(m,95)-np.percentile(m,5)
        if e>.9 and w>=4 and len(np.unique((b/.25).astype(int)))<=w*.6: out.append((x,e,w))
    r=[]
    for v in sorted(out,key=lambda v:-v[2]):
        if all(abs(v[0]-u[0])>.55 for u in r):r.append(v)
    return sorted([(round(float(v[0]),2),round(float(min(2.6,v[1])),2)) for v in r],reverse=True)[:3]
def measure(row,T,P):
    for i,a in enumerate(row):
        u=row[min(i+1,len(row)-1)]['xy']-row[max(i-1,0)]['xy'];a['dir']=u/np.linalg.norm(u);a['arms']=arms(a,P,T,a['dir'])
    out=[]
    for a,b in zip(row,row[1:]):
        A,B=a['xy'],b['xy'];d=B-A;L=np.hypot(*d);u=d/L;k=np.array(T.query_ball_point((A+B)/2,L/2+1),int);q=P[k,:2]-A;t=(q@u)/L;o=q@np.array([-u[1],u[0]]);z=P[k,2]
        m=(t>1.2/L)&(t<1-1.2/L)&(np.abs(o)<2.4)&(z>a['z0']+(b['z0']-a['z0'])*t+3.6);t,o,z=t[m],o[m],z[m];rel=z-a['z0']-(b['z0']-a['z0'])*t
        if len(t):  # leave out leaves
            v=np.column_stack([t*L,(o+3)*2,rel*2]).astype(int);g=np.zeros(v.max(0)+1,np.float32);
            f=np.unique(np.column_stack([(t*L*2).astype(int),((o+3)*4).astype(int),(rel*4).astype(int)]),axis=0);np.add.at(g,(f[:,0]//2,f[:,1]//2,f[:,2]//2),1.)
            dn=nd.uniform_filter(g,3,mode='constant')*27;ok=dn[tuple(v.T)]<34;t0,o0,z0=t[ok],o[ok],z[ok]
        else:t0,o0,z0=t,o,z
        lo=np.array([a['z0']+5.2,b['z0']+5.2]);hi=np.array([a['top']+a['z0']+.6,b['top']+b['z0']+.6]);W=[];t,o,z=t0,o0,z0;miss=0
        for r in range(12):
            if len(t)<10 or miss>2:break
            f=fit(t,o,z,L,lo,hi,0.,0.,3500,r)
            if f[0]<max(6,.17*L):break
            c,x=hold(t0,o0,z0,L,f);e=(np.abs(o-(f[1]+(f[2]-f[1])*t))<.25)&(np.abs(z-(f[3]+(f[4]-f[3])*t-4*f[5]*t*(1-t)))<.22);t,o,z=t[~e],o[~e],z[~e]
            if c>=1.7*x+4 : W.append((c/L,f[1],f[2],f[3]-a['z0'],f[4]-b['z0'],f[5]))
            else: miss+=1
        out.append(dict(L=L,W=W))
    return out
def complete(row,S):
    """attachment heights that neighbouring spans agree on, and wires that the arms and the neighbours call for. -> per span [offA,offB,hA,hB,sag,seen]"""
    good=[bool(s['W']) for s in S]
    if sum(s['L'] for s,g in zip(S,good) if g)<.4*sum(s['L'] for s in S): return None
    if max((w[0]*s['L'] for s in S for w in s['W']),default=0)<14 and sum(w[0]*s['L'] for s in S for w in s['W'])<22: return None
    # attachments: cluster what ends at each pole
    ends=[[] for _ in row]
    for i,s in enumerate(S):
        for w in s['W']: ends[i].append((w[3],w[1],w[0]*s['L']));ends[i+1].append((w[4],w[2],w[0]*s['L']))
    def snap(i,h,o):
        n=[e for e in ends[i] if abs(e[0]-h)<.4 and abs(e[1]-o)<.45]
        if not n:return h,o
        q=np.array(n);return float(np.average(q[:,0],weights=q[:,2])),float(np.average(q[:,1],weights=q[:,2]))
    low=[w[3] for s in S for w in s['W'] if w[3]<8.2]+[w[4] for s in S for w in s['W'] if w[4]<8.2];low=float(np.median(low)) if low else 6.4
    out=[]
    for i,s in enumerate(S):
        L=s['L'];r=[];a,b=row[i],row[i+1];typ=.014*L
        for w in s['W']:
            hA,oA=snap(i,w[3],w[1]);hB,oB=snap(i+1,w[4],w[2]);r.append([oA,oB,hA,hB,min(w[5],.035*L),1])
        def add(oA,oB,hA,hB,k=1.):
            if hA>a['top']+.3 or hB>b['top']+.3:return
            if all(abs((hA+hB)/2-(q[2]+q[3])/2)+.6*abs((oA+oB)/2-(q[0]+q[1])/2)>.5 for q in r): r.append([oA,oB,hA,hB,typ*k,0])
        # the cable everybody hangs on to: telephone and television
        if not any((q[2]+q[3])/2<8.2 for q in r):
            add(.15,.15,min(low,a['top']-.6),min(low,b['top']-.6))
        # what comes in on one side and leaves on the other runs through
        if 0<i<len(S)-1:
            for w in S[i-1]['W']:
                for v in S[i+1]['W']:
                    if abs(w[2]-v[1])<.6 and abs(w[4]-v[3])<1.0: add(w[2],v[1],w[4],v[3])
        # an arm at both ends carries conductors
        for (h,e) in a['arms']:
            m=[(abs(h-x),x,y) for x,y in b['arms'] if abs(h-x)<1.6]
            if m:
                _,x,y=min(m);
                for f in(-.45,.12,.45): add(f*e,f*y,h+.15,x+.15,.8)
        out.append(r)
    return out

@nb.njit(cache=True)
def tally(x,y,z,ux,uy,e,za,s,c,R):
    m=np.zeros(64);
    for q in range(len(x)):
        w=x[q]*ux+y[q]*uy
        if 1.0<w<R and abs(-x[q]*uy+y[q]*ux-e)<.16 and abs(z[q]-(za+s*w+c*w*w))<.13: m[int(w/.7)]=1
    return m
@nb.njit(cache=True)
def ray(x,y,z,lo,hi,it,seed):
    """best hanging wire from a pole outwards, fixed up to 1 m beside its middle. -> score, ux, uy, beside, za, slope, curve, reach, hits, bins"""
    np.random.seed(seed);n=len(x);best=np.zeros(10);best[0]=-1
    for k in range(it):
        i=np.random.randint(n);j=np.random.randint(n);dx,dy=x[i]-x[j],y[i]-y[j];L=np.sqrt(dx*dx+dy*dy)
        if L<2.: continue
        ux,uy=dx/L,dy/L;wj=x[j]*ux+y[j]*uy;wi=wj+L
        if wj<1.: continue
        e=-x[j]*uy+y[j]*ux
        if abs(e)>.9: continue
        if abs(z[i]-z[j])>.9*L+.2: continue
        for g in range(4):
            za=lo+np.random.random()*(hi-lo);c=((z[i]-za)/wi-(z[j]-za)/wj)/(wi-wj);s=(z[i]-za)/wi-c*wi
            if c<0.0005 or c>.014 or s>.15 or s<-.8: continue
            m=tally(x,y,z,ux,uy,e,za,s,c,40.);run=0.;bs=-1.;br=0;h=0;bh=0
            for b in range(2,58):
                run+=1. if m[b] else -.8;h+=int(m[b])
                if run>bs: bs=run;br=b;bh=h
            if bs>best[0]:
                best[:]=np.array([bs,ux,uy,e,za,s,c,(br+1)*.7,bh,br-1])
    return best
def drops(row,span,T,P,others,near=None):
    """thin lines that leave a pole for a house or another pole -> [pole, x,y,z abs of the start, x,y,z abs of the end, sag, other pole or -1]"""
    out=[]
    for i,a in enumerate(row):
        k=np.array(T.query_ball_point(a['xy'],27),int)
        if len(k)<20:continue
        d=P[k,:2]-a['xy'];r=np.hypot(*d.T);z=P[k,2]-a['z0'];w=d@a['dir'];lat=np.abs(d@np.array([-a['dir'][1],a['dir'][0]]))
        m=(r>.9)&(z>3.)&(z<a['top']+1.)&~((lat<1.5)&(np.abs(w)>1.2));d,r,z=d[m],r[m],z[m]
        if len(r)<12:continue
        c=np.floor(np.column_stack([d,z])*2).astype(int);c-=c.min(0);g=np.zeros(c.max(0)+1,np.float32);g[tuple(c.T)]=1;dn=nd.uniform_filter(g,5,mode='constant')*125;t=dn[tuple(c.T)]<16;d,r,z=d[t],r[t],z[t];x,y=d.T;miss=0
        for q in range(14):
            if len(x)<8 or miss>3:break
            f=ray(x,y,z,5.2,max(6.,min(a['top'],10.)),9000,q)
            if f[8]<5 or f[8]<.45*f[9]:break
            _,ux,uy,e,za,s,c2,R,h,_b=f;W=x*ux+y*uy;E=-x*uy+y*ux;rest=~((W>0)&(W<R+1)&(np.abs(E-e)<.28)&(np.abs(z-(za+s*W+c2*W*W))<.25))
            b=sorted(tally(x,y,z,ux*np.cos(v)-uy*np.sin(v),uy*np.cos(v)+ux*np.sin(v),e+de,za+dz,s,c2,R).sum() for v,de,dz in((.08,0,0),(-.08,0,0),(0,.5,0),(0,-.5,0),(0,0,.5),(0,0,-.5)))[3];x,y,z=x[rest],y[rest],z[rest]
            if h<1.7*b+3: miss+=1;continue
            u=np.array([ux,uy]);S0=a['xy']+e*np.array([-uy,ux]);hit=None
            for v in np.arange(max(3.,R-.7),R+6,.25):
                F=S0+u*v
                if len(others):
                    j=np.hypot(*(others[:,:2]-F).T).argmin()
                    if np.hypot(*(others[j,:2]-F))<1.2 and np.hypot(*(others[j,:2]-a['xy']))>8: hit=(v,int(j));break
                if built(*F,1.)<.45: hit=(v,-1);break
            if hit is None: continue
            v,j=hit;F=S0+u*v;hh=za+s*v+c2*v*v
            if hh<2.8: continue
            out.append([i,*map(float,S0),float(za+a['z0']),*map(float,F),float(hh+a['z0']),float(min(c2*v*v/4,.06*v+.1)),j])
    return out
def street(c,P,T):
    R,ev=lines(c,P);out=[]
    for r in R:
        S=measure(r,T,P);W=complete(r,S)
        if W is not None: out.append((r,S,W))
    return out,ev

