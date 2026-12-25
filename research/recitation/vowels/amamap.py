import json,re,sys,glob,collections
def sk(t):
    t=re.sub(r'[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]','',t); t=re.sub('[أإآٱا]','',t); t=t.replace('ى','ي').replace('ئ','ي').replace('ؤ','و').replace('ء','').replace('ة','ه'); return re.sub(r'[^\u0621-\u064a]','',t).replace('ي','').replace('و','')
Q=json.load(open(sys.argv[1])); by=collections.defaultdict(list)
for k,t in Q.items(): by[sk(t)].append(k)
L=json.load(open('asr/ama/lab.json')); n=0; out=[]
for v in L:
    ks=by.get(sk(v['t'])) or by.get(re.sub('^'+sk('بسم الله الرحمن الرحيم'),'',sk(v['t'])))
    if ks and len(ks)==1: v['k']=ks[0]; out.append(v)
print(len(L),'mapped',len(out),collections.Counter(v['l'] for v in out),collections.Counter(v['k'].split(':')[0] for v in out).most_common(12)); json.dump(out,open('qlab/ama_map.json','w'))
