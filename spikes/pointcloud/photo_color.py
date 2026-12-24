"""Spike, run from the worktree root: middle color of every roof from the aerial photo that naip.py fetched, and freeway decks (class 17)."""
import sys
import json, numpy as np, shapely
from PIL import Image, ImageDraw
from common import footprints
D='../../data/spikes/pointcloud/'
im=np.asarray(Image.open(D+'alamo/naip.png').convert('RGB')).astype('f4'); g=np.load(D+'alamo/grids.npz'); box=g['box']; n=1000
ids={r['id'] for r in json.load(open(D+'alamo/trees.json')) if 'gone' not in r}; leaf=np.flipud(g['leaf'][::2,::2].T); hh=np.flipud((g['top']-g['gnd'])[::2,::2].T)
a=(np.arange(n)+.5)*.5; X,Y=np.meshgrid(box[0]+a,box[3]-a); out=Image.fromarray((im*.35+160).clip(0,255).astype('u1')); dr=ImageDraw.Draw(out); cols=[]
for b in footprints(box):
    if b['id'] not in ids: continue
    m=shapely.contains_xy(shapely.make_valid(shapely.Polygon(b['ring'])),X,Y)&(leaf<.25)
    if m.sum()<30: continue
    c=np.median(im[m],0); cols.append(c); dr.polygon([((x-box[0])*2,(box[3]-y)*2) for x,y in b['ring']],fill=tuple(int(v) for v in c),outline=(40,40,40))
cols=np.array(cols); br=cols.mean(1); print(len(cols),'roofs; brightness p10/50/90',np.percentile(br,[10,50,90]).round(), 'colourful share',((cols.max(1)-cols.min(1))>25).mean().round(2))
A=Image.fromarray(im.astype('u1')).crop((450,350,950,850)).resize((700,700)); B=out.crop((450,350,950,850)).resize((700,700))
p=np.load(D+'maze/points.npz'); q=np.load(D+'maze/grids.npz'); bx=q['box']; gx,gy=np.gradient(q['solid'],.25); sh=(170-60*gx/np.sqrt(1+gx**2+gy**2)+60*gy/np.sqrt(1+gx**2+gy**2)).clip(0,255); R=np.stack([sh]*3,-1).astype('u1')
z=p['xyz'][p['att'][:,0]==17]; i,j=((z[:,:2]-bx[:2])/.25).astype(int).T; k=((z[:,2]-z[:,2].min())/np.ptp(z[:,2]))
for di in(-1,0,1):
    for dj in(-1,0,1): R[np.clip(i+di,0,len(R)-1),np.clip(j+dj,0,len(R)-1)]=np.stack([80+175*k,130-20*k,230-190*k],-1)
C=Image.fromarray(np.flipud(R.transpose(1,0,2))).resize((700,700)); o=Image.new('RGB',(2120,700),'white')
for t,x in enumerate((A,B,C)): o.paste(x,(t*710,0))
o.save(sys.argv[1])
