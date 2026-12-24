"""Spike, run from the worktree root: aerial photo of a square from the USGS NAIP image service (0.6 m, 2022)."""
import sys,json,urllib.request,urllib.parse
B='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer'
X0,Y0=540100,4171500
import numpy as np
for t in ('alamo',):
    b=np.load(f'../../data/spikes/pointcloud/{t}/grids.npz')['box']
    q=dict(bbox=f'{b[0]+X0},{b[1]+Y0},{b[2]+X0},{b[3]+Y0}',bboxSR=32610,imageSR=32610,size='1000,1000',format='png',f='image')
    d=urllib.request.urlopen(B+'/exportImage?'+urllib.parse.urlencode(q),timeout=60).read(); open(f'../../data/spikes/pointcloud/{t}/naip.png','wb').write(d); print(t,len(d))
q=dict(geometry=json.dumps({'x':550000,'y':4181000,'spatialReference':{'wkid':32610}}),geometryType='esriGeometryPoint',returnGeometry='false',f='json')
r=json.loads(urllib.request.urlopen(B+'/identify?'+urllib.parse.urlencode(q),timeout=60).read())
for f in r.get('catalogItems',{}).get('features',[])[:3]: print({k:v for k,v in f['attributes'].items() if v is not None})
