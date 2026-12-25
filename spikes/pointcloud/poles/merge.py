"""The streets of everywhere.py -> network.json: one list of poles, wires between them, and wires that hang elsewhere.
"""
from paths import WORK
import pickle,glob,json,numpy as np
from scipy.spatial import cKDTree
from streets import *
RAIL={'Judah Street','Irving Street','Carl Street','Duboce Avenue','Taraval Street','Ulloa Street','Vicente Street','Wawona Street','46th Avenue','47th Avenue','48th Avenue','West Portal Avenue','Ocean Avenue','San Jose Avenue','Broad Street','Randolph Street','Orizaba Avenue','Plymouth Avenue','19th Avenue','Church Street','30th Street','3rd Street','Third Street','4th Street','King Street','The Embarcadero','Jefferson Street','Beach Street','Jones Street','17th Street','Market Street','9th Avenue','Arguello Boulevard','Bayshore Boulevard','Don Chee Way','Noe Street','Steuart Street'}  # streets on Muni's rail lines (E, F, J, K, L, M, N, T); elsewhere a row of lamp arms can look like hangers
CH=[Chain(c) for c in chains()]
A=dict(conductor=0,cable=1,drop=2,contact=3,span=4);ADD=8
poles=[];spans=[];free=[];km=dict(seen=0.,added=0.);muni=0.;grid={}
def pole(x,y,z0,top,steel,ang,arms,seen):
    k=(int(x//3),int(y//3))
    for a in(-1,0,1):
        for b in(-1,0,1):
            for i in grid.get((k[0]+a,k[1]+b),[]):
                p=poles[i]
                if np.hypot(p[0]-x,p[1]-y)<(1.6 if seen and p[7] else 2.5):
                    if not steel and p[4]: p[4]=0;p[5]=ang;p[6]=arms
                    p[3]=max(p[3],top);p[7]=max(p[7],seen);return i
    poles.append([x,y,z0,top,steel,ang,arms,seen]);grid.setdefault(k,[]).append(len(poles)-1);return len(poles)-1
done={}
def span(a,b,oA,oB,hA,hB,sag,kind,seen):
    if a==b:return
    key=(min(a,b),max(a,b));l=done.setdefault(key,[])
    if any(abs(h-(hA+hB)/2)<.3 and abs(o-(oA+oB)/2)<.3 for h,o in l) or (len(l)>=9):return
    l.append(((hA+hB)/2,(oA+oB)/2));spans.append([a,b,oA,oB,hA,hB,sag,kind+(0 if seen else ADD)])
def sound(c,r,S):
    """Is a row of poles one? House fronts and tree trunks can line up too, but they carry no crossarms, wander sideways, stand far from the kerb or reach up without end."""
    w=np.array([c.w[int(min(max(p['s'],0),len(c.w)-1))] for p in r]);lat=np.array([p['lat'] for p in r]);out=np.abs(lat)-w;m=np.median(lat);mad=np.median(np.abs(lat-m));L=sum(s['L'] for s in S)
    q=min(np.mean([len(p['arms']) for p in r]),2.5)+(1 if mad<.3 else 0 if mad<.6 else -1)-max(0,np.mean([p['clut'] for p in r])-.3)*4-2*(np.median(out)>3.2)-2*(np.mean([p['top']>=17 for p in r])>.3)-(sum(v[0]*s['L'] for s in S for v in s['W'])/L>3)
    return q-(.5 if len(r)<3 else 0)
files=sorted(glob.glob((sys.argv[1] if len(sys.argv)>1 else f'{WORK}/out')+'/*.pkl'));O=[pickle.load(open(f,'rb')) for f in files]
rows=[];used={}  # a pair of poles belongs to the first street that saw it: two carriageways see the same row
for ci,(R,D,M) in enumerate(O):
    ch=CH[int(files[ci].split('/')[-1][:-4])]
    for (r,S,W),dr in zip(R,D):
        q=sound(ch,r,S);rows.append((q,len(r),names[ST[ch.e[int(min(r[0]['s'],len(ch.e)-1))]]],[p['xy'].tolist() for p in r]))
        if q<1.2:continue
        ids=[pole(*p['xy'],p['z0'],p['z0']+p['top'],0,float(np.arctan2(p['dir'][1],p['dir'][0])),[(p['top']-h,e/2+.12) for h,e in p['arms']],1) for p in r]
        for i,w in enumerate(W):
            a,b=ids[i],ids[i+1];key=(min(a,b),max(a,b))
            if used.setdefault(key,(ci,id(r)))!=(ci,id(r)):continue
            for oA,oB,hA,hB,sag,seen in w:
                top=min(r[i]['top']-hA,r[i+1]['top']-hB);kind=1 if (hA+hB)/2<8.2 else 0
                span(a,b,oA,oB,r[i]['z0']+hA,r[i+1]['z0']+hB,sag,kind,seen);km['seen' if seen else 'added']+=S[i]['L']/1000
        for d in dr: free.append([*d[1:4],*d[4:7],d[7],2])
for f,(R,D,M) in zip(files,O):
    ch=CH[int(f.split('/')[-1][:-4])]
    for m in M:
        prev=None
        if not m['pair'] and names[ST[ch.e[(m['a']+m['b'])//2]]] not in RAIL: continue
        for t in m['st']:
            nr=np.array(t['nrm']);I=[pole(p[0],p[1],p[2],p[2]+p[3],1,0.,[],p[4]) for p in t['poles']];ad=0 if t['seen'] else ADD
            c=sorted(t['xy'],key=lambda q:np.dot(q[:2],nr));P0,P1=poles[I[0]],poles[I[1]];hang=[[q[0],q[1],q[2]+.35] for q in c]
            z0=min(P0[3]-.4,P0[2]+7.4,hang[0][2]+1.4);z1=min(P1[3]-.4,P1[2]+7.4,hang[-1][2]+1.4);line=[[P0[0],P0[1],z0],*hang,[P1[0],P1[1],z1]]
            for a,b in zip(line,line[1:]): free.append([*a,*b,0.,4+ad])
            cur=[[np.array([*(np.array(q[:2])+nr*o),q[2]]) for o in((-.3,.3) if m['pair'] else (0.,))] for q in t['xy']]
            if prev is not None and len(prev)==len(cur):
                for a,b in zip(prev,cur):
                    for u,v in zip(a,b): L=np.hypot(*(u-v)[:2]);free.append([*u,*v,.1 if L>15 else 0.,3+(0 if t['seen'] else ADD)])
                    muni+=L/1000
            prev=cur
# the same line seen from two streets
F=np.array(free);mid=np.column_stack([(F[:,0]+F[:,3])/2,(F[:,1]+F[:,4])/2,(F[:,2]+F[:,5])/2]);keep=np.ones(len(F),bool);dr=np.where(F[:,7]==2)[0]
for i,j in cKDTree(mid[dr]).query_pairs(.8): keep[max(dr[i],dr[j])]=False
free=F[keep].tolist()
N=np.array([p[7] for p in poles]);st=np.array([p[4] for p in poles])
print(len(files),'streets;',len(poles),'poles,',int(((st==0)).sum()),'utility,',int((st==1).sum()),'Muni of which seen',int(N[st==1].sum()),';',len(spans),'spans',{k:round(v) for k,v in km.items()},'km;',int((F[keep][:,7]==2).sum()),'to houses; Muni contact',round(muni),'km')
print('rows',len(rows),'left out',sum(r[0]<1.2 for r in rows),'with poles',sum(r[1] for r in rows if r[0]<1.2));json.dump(rows,open(f'{WORK}/rows.json','w'))
json.dump(dict(poles=[[round(float(v),3) if not isinstance(v,list) else v for v in p] for p in poles],spans=spans,free=free),open(f'{WORK}/network.json','w'),default=float)
