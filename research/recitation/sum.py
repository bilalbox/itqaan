import json,glob,sys
R=[v for f in glob.glob(f'mk/out_{sys.argv[1]}_*.json') for v in json.load(open(f))]
def s(n,X):
    if X: print(sys.argv[1],n,len(X),'caught %.1f%%'%(100*sum(v['hit'] for v in X)/len(X)),'named the other wording %.1f%%'%(100*sum(v['named'] for v in X)/len(X)),'false flags elsewhere %d in %d words'%(sum(v['extra'] for v in X),sum(v['words']-v['n'] for v in X)),'reached end %.0f%%'%(100*sum(v['end'] for v in X)/len(X)))
S=[v for v in R if v['kind']=='swap']; s('swap',S); s('  one letter',[v for v in S if v['one']]); s('  larger',[v for v in S if not v['one']]); s('skip',[v for v in R if v['kind']=='skip'])
for v in R:
    if not v['hit'] or v['extra']: print('  ',v['kind'],v['k'],v['i']-v['a'],v['mine'],'/',v['his'],'MISS' if not v['hit'] else 'extra',[(e['type'],e.get('i',e.get('from')),e.get('alt',e.get('to',''))) for e in v['ev']])
