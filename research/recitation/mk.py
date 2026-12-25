# /// script
# dependencies=["numpy","onnxruntime","kaldi-native-fbank"]
# ///
# cut short passages (6 words before, 8 after) with one mistake each: a look-alike swap or a skipped word
import json,random,os,sys,numpy as np
from concurrent.futures import ProcessPoolExecutor
from splice import *
def ctx(k,i,n,lx,sx): a=max(0,i-6); b=min(len(W[k]),i+n+8); return a,b,cut(sx,a,b-a,len(lx))
def mk(a):
    kind,r,j,p=a
    try:
        if kind=='swap':
            k,i,n,q,at,m=p['k'],p['i'],p['n'],p['r'],p['at'],p['m']; x,z=load(f'aud/{r}_{f(k)}.mp3'),load(f'aud/{r}_{f(q)}.mp3'); lx,lz=(np.load(f'lp/{r}_{f(v)}.npy') for v in (k,q)); sx,sz=align(lx,W[k]),align(lz,W[q]); a0,a1=cut(sx,i,n,len(lx)); b0,b1=cut(sz,at,m,len(lz)); mid=z[b0:b1]
            mine,his=' '.join(W[k][i:i+n]),' '.join(W[q][at:at+m]); one=abs(len(mine)-len(his))<=1 and werr([mine.replace(' ','')],[his.replace(' ','')])[0]*len(mine.replace(' ',''))<=1.01
        else:
            k,i=p; n=1; x=load(f'aud/{r}_{f(k)}.mp3'); lx=np.load(f'lp/{r}_{f(k)}.npy'); sx=align(lx,W[k]); a0,a1=cut(sx,i,1,len(lx)); mid=x[:0]; mine,his,one=W[k][i],'',False
        a,b,(c0,c1)=ctx(k,i,n,lx,sx); y=join(*[v for v in (x[c0:a0],mid,x[a1:c1]) if len(v)])
    except KeyError: return None
    fn=f'mk/{kind}_{r}_{j}.f32'; y.astype(np.float32).tofile(fn); return dict(f=fn,kind=kind,r=r,k=k,i=i,n=n,a=a,b=b,one=bool(one),mine=mine,his=his)
if __name__=='__main__':
    os.makedirs('mk',exist_ok=True); random.seed(4); ks=[k for k in W if len(W[k])>6]; J=[]
    for r in('Hani','Mins'):
        J+=[('swap',r,j,p) for j,p in enumerate(D['pairs'])]; J+=[('skip',r,j,(k,random.randrange(2,len(W[k])-2))) for j,k in enumerate(ks)]
    with ProcessPoolExecutor(12) as x: R=[v for v in x.map(mk,J,chunksize=3) if v]
    json.dump(R,open('mk/list.json','w'),ensure_ascii=False); print(len(R))
