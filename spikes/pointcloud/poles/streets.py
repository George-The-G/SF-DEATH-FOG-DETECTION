"""The streets of the game as long straight runs, sampled every meter (from the files export.mjs writes)."""
from paths import WORK
import numpy as np,json
L=lambda k:np.fromfile(f'{WORK}/g_{k}.f64')
names=json.load(open(f'{WORK}/streets.json'))
px,pn,py=L('px'),-L('pz'),L('py');off=L('polyOff').astype(int);HW=L('edgeHalfW');FL=L('edgeFlags').astype(int);CL=L('edgeClass').astype(int);EA=L('edgeA').astype(int);EB=L('edgeB').astype(int);ST=L('edgeStreet').astype(int)
def chains():
    ends={}  # node -> [(edge, end, direction out of the node)]
    for e in range(len(HW)):
        if FL[e]&2: continue
        a,b=off[e],off[e+1]
        for end,n,i,j in((0,EA[e],a,a+1),(1,EB[e],b-1,b-2)):
            q=j
            while abs(px[q]-px[i])+abs(pn[q]-pn[i])<4 and a<=q+(1 if end==0 else -1)<b: q+=1 if end==0 else -1
            d=np.array([px[q]-px[i],pn[q]-pn[i]]);ends.setdefault(n,[]).append((e,end,d/(np.hypot(*d)+1e-9)))
    link={}
    for n,l in ends.items():
        c=sorted(((u[2]@v[2]-(.05 if ST[u[0]]==ST[v[0]] else 0)),i,j) for i,u in enumerate(l) for j,v in enumerate(l) if i<j and u[0]!=v[0]);used=set()
        for k,i,j in c:
            if k<-.93 and i not in used and j not in used: used|={i,j};link[l[i][:2]]=l[j][:2];link[l[j][:2]]=l[i][:2]
    done=set();out=[]
    for start in [(e,s) for e in range(len(HW)) if not FL[e]&2 for s in(0,1) if (e,s) not in link]+[(e,0) for e in range(len(HW)) if not FL[e]&2]:
        if start[0] in done: continue
        c=[];cur=start
        while cur and cur[0] not in done: done.add(cur[0]);c.append(cur);cur=link.get((cur[0],1-cur[1]))
        out.append(c)
    return out
class Chain:
    def __init__(s,c):
        x,n,z,w,E=[],[],[],[],[]
        for e,st in c:
            i=np.arange(off[e],off[e+1]);i=i if st==0 else i[::-1];k=1 if x else 0;x+=list(px[i[k:]]);n+=list(pn[i[k:]]);z+=list(py[i[k:]]);w+=[HW[e]]*(len(i)-k);E+=[e]*(len(i)-k)
        x,n=np.array(x),np.array(n);d=np.r_[0,np.cumsum(np.hypot(np.diff(x),np.diff(n)))];s.len=d[-1];t=np.arange(0,d[-1]+1e-6,1.);
        ker=np.ones(9)/9;f=lambda v:np.convolve(np.pad(np.interp(t,d,v),4,mode='edge'),ker,'valid')
        s.xy=np.column_stack([np.interp(t,d,x),np.interp(t,d,n)]);s.z=np.interp(t,d,z);s.w=np.interp(t,d,w);s.e=np.array(E)[np.searchsorted(d,t,side='left').clip(0,len(d)-1)]
        g=np.column_stack([f(x),f(n)]);T=np.gradient(g,axis=0) if len(t)>1 else np.array([[1.,0]]*len(t));T/=np.linalg.norm(T,axis=1)[:,None]+1e-9;s.t=T;s.nrm=np.column_stack([-T[:,1],T[:,0]]);s.edges=[e for e,_ in c]
if __name__=='__main__':
    C=chains();print(len(C),'chains of',len(HW));l=[Chain(c).len for c in C];print(np.percentile(l,[10,50,90,99]),sum(l)/1000);print('class',np.bincount(CL),'flags',np.bincount(FL))
