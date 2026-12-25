"""The files of collect.py -> one file per 250 m tile. It removes the files it has sorted.
"""
from paths import WORK
import numpy as np,glob,os,sys
from concurrent.futures import ProcessPoolExecutor
os.makedirs(f'{WORK}/t',exist_ok=True)
def one(f):
    a=np.load(f);k=(a[:,0]//25000)*1000+a[:,1]//25000;o=np.argsort(k,kind='stable');a=a[o];k=k[o];u,s=np.unique(k,return_index=True)
    for t,p in zip(u,np.split(a[:,:3],s[1:])): p.astype('i4').tofile(f'{WORK}/t/{t}.{os.path.basename(f)}')
    os.remove(f);return len(a)
if __name__=='__main__':
    n=0
    fs=[f for f in glob.glob(f'{WORK}/s1/*.npy') if '.tmp.' not in f]
    with ProcessPoolExecutor(3) as ex:
        for v in ex.map(one,fs): n+=v
    print(n/1e6,'M points',len(fs),'files')
