# /// script
# dependencies=["numpy","onnxruntime","kaldi-native-fbank"]
# ///
# ordinary readers, clips labelled correct: how often does "this word was skipped" outscore the true text?
import json,glob,os,urllib.request,numpy as np,concurrent.futures as cf
from ama import g
def ev(a):
    from score import L,ctc; from dec import load,logp
    p,t=a; x=load(p)
    if len(x)<8000: return []
    A=[w for w in (L(w) for w in t.split()) if w]
    if len(A)<3: return []
    lp=logp(x); own=ctc(lp,A); return [float(ctc(lp,A[:i]+A[i+1:])-own) for i in range(len(A))]
if __name__=='__main__':
    rows=[]
    with cf.ThreadPoolExecutor(6) as x:
        for r in x.map(g,range(200,6800,300)): rows+=[dict(q['row'],i=q['row_idx']) for q in r]
    J=[(f"ama/{r['i']}.wav",r['Aya']) for r in rows if r['final_label']=='correct' and os.path.exists(f"ama/{r['i']}.wav")]
    with cf.ProcessPoolExecutor(6) as x: E=[e for e in x.map(ev,J,chunksize=4) if e]
    v=np.array([d for e in E for d in e]); v=v[np.isfinite(v)]
    print('clips',len(E),'words',len(v),*['| margin %d: false "skipped" %.1f%% of words'%(m,100*np.mean(v>m)) for m in (0,5,10)])
