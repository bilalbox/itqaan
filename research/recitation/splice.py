# /// script
# dependencies=["numpy","onnxruntime","kaldi-native-fbank"]
# ///
import json,random,numpy as np
from concurrent.futures import ProcessPoolExecutor
from score import *; from dec import load,logp
SR=16000
def align(lp,words):
    y=[0]; own=[-1]
    for wi,w in enumerate(words):
        for t in [TOK['▁']]+[TOK[c] for c in w]: y+=[t,0]; own+=[wi if t!=TOK['▁'] else -1,-1]
    y=np.array(y); n=len(y); T=len(lp); a=np.full(n,-np.inf); a[0]=lp[0,0]; a[1]=lp[0,y[1]]; bp=np.zeros((T,n),np.int8)
    sk=np.zeros(n,bool); sk[2:]=(y[2:]!=0)&(y[2:]!=y[:-2])
    for t in range(1,T):
        c=np.stack([a,np.concatenate(([-np.inf],a[:-1])),np.where(sk,np.concatenate(([-np.inf]*2,a[:-2])),-np.inf)]); k=c.argmax(0); bp[t]=k; a=c[k,range(n)]+lp[t,y]
    s=n-1 if a[-1]>a[-2] else n-2; st=[0]*T
    for t in range(T-1,-1,-1): st[t]=s; s-=int(bp[t,s])
    sp={}
    for t,s in enumerate(st):
        if own[s]>=0: b=sp.setdefault(own[s],[t,t]); b[1]=t
    return sp
def cut(sp,i,n,T): # sample range of words i..i+n
    a=0 if i==0 else (sp[i-1][1]+sp[i][0]+1)/2; b=T if i+n not in sp else (sp[i+n-1][1]+sp[i+n][0]+1)/2; return int(a*.04*SR),int(b*.04*SR)
def join(*xs):
    out=xs[0].copy(); f=240
    for x in xs[1:]:
        if len(out)>f and len(x)>f: r=np.linspace(0,1,f,dtype=np.float32); out=np.concatenate([out[:-f],out[-f:]*(1-r)+x[:f]*r,x[f:]])
        else: out=np.concatenate([out,x])
    return out
def swap(a):
    r,p=a; k,i,n,q,at,m=p['k'],p['i'],p['n'],p['r'],p['at'],p['m']; A,B=W[k],W[q]; mine,his=A[i:i+n],B[at:at+m]
    x,z=load(f'aud/{r}_{f(k)}.mp3'),load(f'aud/{r}_{f(q)}.mp3'); lx,lz=(np.load(f'lp/{r}_{f(v)}.npy') for v in (k,q))
    try: sx,sz=align(lx,A),align(lz,B); a0,a1=cut(sx,i,n,len(lx)); b0,b1=cut(sz,at,m,len(lz))
    except KeyError: return None
    bad=A[:i]+his+A[i+n:]; y=join(x[:a0],z[b0:b1],x[a1:]); lp=logp(y); g=greedy(lp)
    e=werr(A,g); return dict(kind='swap',r=r,k=k,mine=' '.join(mine),his=' '.join(his),llr=float(ctc(lp,bad)-ctc(lp,A)),txt=max(e[i:i+n]),auto=' '.join(A)in' '.join(g))
def drop(a):
    r,k,i=a; A=W[k]; x=load(f'aud/{r}_{f(k)}.mp3'); lx=np.load(f'lp/{r}_{f(k)}.npy'); sx=align(lx,A); a0,a1=cut(sx,i,1,len(lx)); lp=logp(join(x[:a0],x[a1:])); g=greedy(lp); e=werr(A,g)
    return dict(kind='drop',r=r,k=k,mine=A[i],llr=float(ctc(lp,A[:i]+A[i+1:])-ctc(lp,A)),txt=e[i],auto=' '.join(A)in' '.join(g))
if __name__=='__main__':
    random.seed(4); ks=[k for k in W if len(W[k])>6]
    P=[(r,p) for r in('Hani','Mins') for p in D['pairs']]; Q=[(r,k,random.randrange(2,len(W[k])-2)) for r in('Hani','Mins') for k in ks]
    with ProcessPoolExecutor(12) as x: S=[v for v in x.map(swap,P,chunksize=3) if v]; O=list(x.map(drop,Q,chunksize=3))
    one=lambda v:abs(len(v['mine'])-len(v['his']))<=1 and werr([v['mine'].replace(' ','')],[v['his'].replace(' ','')])[0]*len(v['mine'].replace(' ',''))<=1.01
    for n,X in(('swapped wording spliced in',S),(' of which one letter apart',[v for v in S if one(v)]),(' of which larger',[v for v in S if not one(v)]),('one word cut out',O)):
        print(n,len(X),'| heard as the mistake (scoring): %.1f%%'%(100*np.mean([v['llr']>0 for v in X])),'| transcript differs at that word: %.1f%%'%(100*np.mean([v['txt']>0 for v in X])),'| silently corrected to the right ayah: %.1f%%'%(100*np.mean([v['auto'] for v in X])))
    for n,X in(('swap',S),('swap, one letter',[v for v in S if one(v)]),('skip',O)): print(n,len(X),*['| margin %d: caught %.1f%%'%(m,100*np.mean([v['llr']>m for v in X])) for m in (0,5,10)])
    print([(v['mine'],v['his'],round(v['llr'],1)) for v in S if v['llr']<=0][:14])
