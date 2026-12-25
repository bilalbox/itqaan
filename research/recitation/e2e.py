# /// script
# dependencies=["numpy","onnxruntime","kaldi-native-fbank"]
# ///
import json,numpy as np,wave; from splice import align,cut,join,L; from dec import load,logp
D='/home/bilal/mycode/itqaan/prototype/data/'; V={**json.load(open(D+'p171.json'))['v'],**json.load(open(D+'p9.json'))['v']}
def au(k): s,a=map(int,k.split(':')); x=load(f'long/Abdu_{s:03d}{a:03d}.mp3'); w=[L(q['t']) for q in V[k]['w']]; lp=logp(x); return x,lp,align(lp,w)
def save(n,x):
    w=wave.open(f'e2e/{n}.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes((np.clip(x,-1,1)*32000).astype('<i2').tobytes()); w.close(); print(n,len(x)/16000)
a,la,sa=au('2:58'); b,lb,sb=au('2:59'); c,lc,sc=au('2:60'); z,lz,sz=au('7:160')
i0,i1=cut(sb,2,1,len(lb)); print('skip',V['2:59']['w'][2]['t']); b2=join(b[:i0],b[i1:])
at=[i for i,w in enumerate(V['7:160']['w']) if 'بَجَ' in w['t']][0]; j0,j1=cut(sc,8,1,len(lc)); q0,q1=cut(sz,at,1,len(lz)); print('swap',V['2:60']['w'][8]['t'],V['7:160']['w'][at]['t'])
c2=join(c[:j0],z[q0:q1],c[j1:]); _,e=cut(sc,0,14,len(lc)); save('slips',np.concatenate([np.zeros(16000,np.float32),b2,c2[:e]]))
x=load('long/Abdu_002061.mp3'); w=[L(q['t']) for q in V['2:61']['w']]; s=align(logp(x),w); k,_=cut(s,40,1,int(len(x)/640)); save('turn',np.concatenate([x[k:],load('long/Abdu_002062.mp3')]))
