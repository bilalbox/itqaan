# /// script
# dependencies=["numpy","onnxruntime","kaldi-native-fbank"]
# ///
import json,os,urllib.request,collections,numpy as np,concurrent.futures as cf
def g(o):
    for _ in range(3):
        try: return json.load(urllib.request.urlopen(f'https://datasets-server.huggingface.co/rows?dataset=RetaSy%2Fquranic_audio_dataset&config=default&split=train&offset={o}&length=100',timeout=25))['rows']
        except Exception as e: err=e
    return []
def get(r):
    u=r['audio'][0]['src']; p=f"ama/{r['i']}.wav"
    if not os.path.exists(p):
        try: open(p,'wb').write(urllib.request.urlopen(u,timeout=30).read())
        except Exception: return None
    return p
def ev(a):
    from score import L,greedy,werr; from dec import load,logp
    p,t=a; x=load(p); 
    if len(x)<8000: return None
    A=[w for w in (L(w) for w in t.split()) if w]; return werr(A,greedy(logp(x)))
if __name__=='__main__':
    rows=[]
    with cf.ThreadPoolExecutor(6) as x:
        for r in x.map(g,range(200,6800,300)): rows+=[dict(q['row'],i=q['row_idx']) for q in r]
    c=collections.Counter(r['final_label'] for r in rows); print(len(rows),c)
    ok=[r for r in rows if r['final_label']=='correct'][:260]; bad=[r for r in rows if r['final_label']=='in_correct'][:120]
    with cf.ThreadPoolExecutor(12) as x: po=list(x.map(get,ok)); pb=list(x.map(get,bad))
    with cf.ProcessPoolExecutor(8) as x: 
        for n,rs,ps in(('labelled correct',ok,po),('labelled incorrect',bad,pb)):
            E=[e for e in x.map(ev,[(p,r['Aya']) for r,p in zip(rs,ps) if p],chunksize=4) if e]; w=[v for e in E for v in e]
            print(n,'clips',len(E),'words',len(w),'| words flagged >=.34: %.1f%% >=.5: %.1f%% any letter: %.1f%%'%tuple(100*np.mean([v>=t for v in w]) for t in(.34,.5,.01)),'| clips with no flag >=.5: %.0f%%'%(100*np.mean([max(e)<.5 for e in E])))
    print('readers',len({r['reciter_id'] for r in ok}),collections.Counter(r['reciter_country'] for r in ok).most_common(6))
