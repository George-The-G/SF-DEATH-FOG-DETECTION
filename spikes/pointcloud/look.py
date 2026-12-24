import sys, numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from common import footprints
d=Path(sys.argv[1]); g=np.load(d/'grids.npz'); C=float(g['cell']); box=g['box']; h=g['solid']-g['gnd']
gx,gy=np.gradient(g['solid'],C); sh=np.clip(.75-.35*gx/np.sqrt(1+gx**2+gy**2)+.35*gy/np.sqrt(1+gx**2+gy**2),0,1)
def im(a): return np.flipud(a.T)
rgb=np.stack([sh*200+30*(g['leaf']<.25),sh*230,sh*200],-1); rgb[h<1]*=[.7,.75,.9]; rgb[g['leaf']>.35]*=[.6,1,.6]
I=Image.fromarray(np.stack([im(rgb[...,k]) for k in range(3)],-1).clip(0,255).astype('u1')); D=ImageDraw.Draw(I); n=I.size[1]
for b in footprints(box): D.line([((x-box[0])/C,n-(y-box[1])/C) for x,y in b['ring']],fill=(255,40,40),width=1)
I.save(d/'look.png'); I.crop((700,600,1500,1400)).resize((1200,1200)).save(d/'look_crop.png')
