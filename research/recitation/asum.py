import json,glob
R=[v for f in glob.glob('ama/out_*.json') for v in json.load(open(f))]
for l in('correct','in_correct'):
    X=[v for v in R if v['l']==l]; n=sum(v['n'] for v in X); print(l,'clips',len(X),'words',n,'followed %.1f%%'%(100*sum(v['got'] for v in X)/n),'flagged %.1f%%'%(100*sum(len(v['flags']) for v in X)/n),'clips flagged %.0f%%'%(100*sum(bool(v['flags']) for v in X)/len(X)),'reached end %.0f%%'%(100*sum(v['pos']>=v['n'] for v in X)/len(X)))
print([(v['i'],v['t'][:40],v['flags'],v['got'],v['n']) for v in R if v['l']=='correct' and (v['flags'] or v['got']<v['n'])][:16])
