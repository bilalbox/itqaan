# /// script
# dependencies=["numpy"]
# ///
import json,numpy as np,sys,os,collections
from concurrent.futures import ProcessPoolExecutor
F={"أ":"ا","إ":"ا","آ":"ا","ٱ":"ا","ى":"ي","ئ":"ي","ؤ":"و","ة":"ه"}; TOK={l.split()[0]:int(l.split()[1]) for l in open('m/tokens.txt',encoding='utf8')}; INV={v:k for k,v in TOK.items()}
LET=set("ءابتثجحخدذرزسشصضطظعغفقكلمنهوي")
def L(w): return ''.join(c for c in (F.get(x,x) for x in w) if c in LET)
D=json.load(open('pairs.json')); W={k:[L(w) for w in v] for k,v in D['W'].items()}
def greedy(lp):
    a=lp.argmax(1); a=a[np.insert(a[1:]!=a[:-1],0,True)]; return ''.join(INV[i] for i in a if i).replace('▁',' ').split()
def ctc(lp,words):
    ids=[]
    for w in words: ids+= [TOK['▁']]+[TOK[c] for c in w]
    if not hasattr(ctc,'lead'): pass
    y=[0]
    for t in ids: y+=[t,0]
    y=np.array(y); n=len(y); a=np.full(n,-np.inf); a[0]=lp[0,0]; a[1]=lp[0,y[1]]
    skip=np.zeros(n,bool); skip[2:]=(y[2:]!=0)&(y[2:]!=y[:-2])
    for t in range(1,len(lp)):
        b=np.logaddexp(a,np.concatenate(([-np.inf],a[:-1]))); c=np.concatenate(([-np.inf]*2,a[:-2])); b=np.where(skip,np.logaddexp(b,c),b); a=b+lp[t,y]
    return np.logaddexp(a[-1],a[-2])
def werr(exp,hyp):
    """align characters, return per expected word: edits / length, words in window"""
    A=[(c,i) for i,w in enumerate(exp) for c in w]; B=[c for w in hyp for c in w]; n,m=len(A),len(B)
    d=np.zeros((n+1,m+1),int); d[:,0]=range(n+1); d[0]=range(m+1)
    for i in range(1,n+1):
        for j in range(1,m+1): d[i,j]=min(d[i-1,j]+1,d[i,j-1]+1,d[i-1,j-1]+(A[i-1][0]!=B[j-1]))
    e=[0]*len(exp); i,j=n,m
    while i or j:
        if i and j and d[i,j]==d[i-1,j-1]+(A[i-1][0]!=B[j-1]): e[A[i-1][1]]+=A[i-1][0]!=B[j-1]; i-=1;j-=1
        elif i and d[i,j]==d[i-1,j]+1: e[A[i-1][1]]+=1; i-=1
        else:
            if 0<i<n: e[A[i-1][1]]+=1
            j-=1
    return [x/max(1,len(w)) for x,w in zip(e,exp)]
def f(k): s,a=k.split(':'); return f'{int(s):03d}{int(a):03d}'
def full(a):
    tag,r,k=a; lp=np.load(f'lp{tag}/{r}_{f(k)}.npy'); h=greedy(lp); return tag,r,k,werr(W[k],h)
def pair(a):
    tag,r,p=a; k,i,n,q,at,m=p['k'],p['i'],p['n'],p['r'],p['at'],p['m']; A,B=W[k],W[q]; mine,his=A[i:i+n],B[at:at+m]
    if ''.join(mine)==''.join(his): return tag,r,'same',k,q
    out=[]
    for (key,own,alt) in ((k,A,A[:i]+his+A[i+n:]),(q,B,B[:at]+mine+B[at+m:])):
        lp=np.load(f'lp{tag}/{r}_{f(key)}.npy'); d=ctc(lp,own)-ctc(lp,alt)
        # what the app sees: reader says `own`, app expects `alt`
        s=slice(i,i+n) if key==k else slice(at,at+m); e=werr(alt,greedy(lp)); s2=slice(s.start,s.start+(m if key==k else n)); out.append((key,float(d),max(e[s2] or [0]),max(werr(own,greedy(lp))[s])))
    return tag,r,'diff',k,q,out,' '.join(mine),' '.join(his)
if __name__=='__main__':
    print('starts',INV[int(np.load('lp/Hani_002060.npy').argmax(1)[np.load('lp/Hani_002060.npy').argmax(1)>0][0])]," ".join(greedy(np.load('lp/Hani_002060.npy')))[:120])
    P=D['pairs']; J=[(t,r,k) for t in ('','_ph') for r in ('Hani','Mins') for k in W]; Q=[(t,r,p) for t in ('','_ph') for r in ('Hani','Mins') for p in P]
    with ProcessPoolExecutor(12) as x: R=list(x.map(full,J,chunksize=4)); S=list(x.map(pair,Q,chunksize=4))
    for t in ('','_ph'):
        for r in ('Hani','Mins'):
            e=[v for a in R if a[0]==t and a[1]==r for v in a[3]]; s=[a for a in S if a[0]==t and a[1]==r and a[2]=='diff']; ds=[o for a in s for o in a[5]]
            print(t or 'clean',r,'words',len(e),'| false alarm at >=.34: %.2f%%  >=.5: %.2f%%'%(100*np.mean([v>=.34 for v in e]),100*np.mean([v>=.5 for v in e])),'| swapped wording',len(ds),'text flags >=.34: %.1f%% >=.5: %.1f%%'%(100*np.mean([o[2]>=.34 for o in ds]),100*np.mean([o[2]>=.5 for o in ds])),'| choosing between the two wordings right: %.1f%%'%(100*np.mean([o[1]>0 for o in ds])))
    n=[a for a in S if a[0]=='' and a[1]=='Hani']; print('pairs that differ only in vowels:',sum(a[2]=='same' for a in n),'of',len(n))
    print('wrong choices',[(a[0] or 'clean',a[1],a[6],'/',a[7],o[0],round(o[1],1)) for a in S if a[2]=='diff' for o in a[5] if o[1]<=0][:14])
