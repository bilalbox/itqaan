import json,glob
D='/home/bilal/mycode/itqaan/prototype/data/'; out=[]; need=set()
W={}
for f in glob.glob(D+'p*.json'):
    d=json.load(open(f))
    for k,v in d['v'].items(): W[k]=[w['t'] for w in v['w']]
for p in range(1,23):
    d=json.load(open(f'{D}p{p}.json'))
    for k,v in d['v'].items():
        for m in v['mt']:
            if not m['n']: continue
            for t in m['there'][:2]:
                r=f"{t['s']}:{t['a']}"
                if r in W and t['mid'] and len(W[r])<45 and len(W[k])<60: out.append(dict(k=k,i=m['i'],n=m['n'],r=r,at=t['at'],m=len(t['mid']))); need|={k,r}
json.dump(dict(pairs=out,W={k:W[k] for k in need}),open('pairs.json','w'),ensure_ascii=False); print(len(out),'pairs',len(need),'ayat')
